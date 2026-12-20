// Optional real-Atlas verification with two isolated disposable owners and two restaurants.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User, RefreshSession, Restaurant, Category, Product, Subscription, MockPayment } from '../src/models/index.js';

const unique = randomBytes(12).toString('hex');
const emails = [`menu-check+${unique}-a@example.invalid`, `menu-check+${unique}-b@example.invalid`];
const slugs = [`menu-check-${unique}-a`, `menu-check-${unique}-b`];
const name = 'Disposable menu verification';
let server;
let connected = false;
let checkpoint = 'configuration and database connection';

async function verify() {
  const config = getConfig();
  if (config.nodeEnv === 'production') throw new Error('Do not run verification on a production environment');
  await connectDatabase(config);
  connected = true;
  server = createApp({ config }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });

  const base = `http://127.0.0.1:${server.address().port}/api/v1`;
  let token;
  async function request(method, path, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }
  async function created(path, body, key) {
    const response = await request('POST', path, body);
    assert.equal(response.status, 201);
    return (await response.json())[key];
  }

  checkpoint = 'disposable owner, restaurants and categories';
  const tokens = [];
  const restaurants = [];
  const roots = [];
  for (let i = 0; i < slugs.length; i++) {
    token = undefined;
    const registration = await request('POST', '/auth/register', {
      name, email: emails[i], password: randomBytes(24).toString('base64url')
    });
    assert.equal(registration.status, 201);
    token = (await registration.json()).accessToken;
    tokens.push(token);
    const restaurant = await created('/restaurants', {
      name, slug: slugs[i], currency: 'TRY', enabledLocales: ['ar', 'tr', 'en'], defaultLocale: 'ar'
    }, 'restaurant');
    restaurants.push(restaurant);
    roots.push('/restaurants/' + restaurant.id + '/menu');
  }
  token = tokens[0];
  const first = await created(roots[0] + '/categories', { name: { ar: 'مشروبات', tr: 'İçecekler' } }, 'category');
  token = tokens[1];
  const other = await created(roots[1] + '/categories', { name: { en: 'Other' } }, 'category');
  token = tokens[0];
  const second = await created(roots[0] + '/categories', { name: { en: 'Hot drinks' }, sortOrder: 1 }, 'category');

  checkpoint = 'product persistence and isolation';
  const input = { categoryId: first.id, name: { ar: 'شاي', tr: 'Çay' }, priceMinor: 2500,
    description: { en: 'Hot tea' }, imageUrl: 'https://example.com/tea.jpg' };
  const product = await created(roots[0] + '/products', input, 'product');
  const saved = await Product.findById(product.id).lean();
  assert.equal(String(saved.restaurantId), restaurants[0].id);
  assert.equal(String(saved.categoryId), first.id);
  assert.equal(saved.priceMinor, 2500);
  token = tokens[1];
  assert.equal((await request('POST', roots[1] + '/products', input)).status, 404);
  assert.equal((await request('GET', roots[1] + '/products/' + product.id)).status, 404);
  assert.equal((await request('PATCH', roots[1] + '/products/' + product.id, { priceMinor: 1 })).status, 404);
  assert.equal((await request('DELETE', roots[1] + '/products/' + product.id)).status, 404);
  token = tokens[0];
  assert.equal((await request('PATCH', roots[0] + '/products/' + product.id, { categoryId: other.id })).status, 404);
  console.log('PASS: category/product persistence and restaurant isolation');

  checkpoint = 'translations, availability, price and category archive';
  const changed = await request('PATCH', roots[0] + '/products/' + product.id, {
    name: { en: 'Tea', tr: null }, priceMinor: 3000, isAvailable: false
  });
  assert.equal(changed.status, 200);
  const updated = (await changed.json()).product;
  assert.deepEqual(updated.name, { ar: 'شاي', en: 'Tea' });
  assert.equal(updated.priceMinor, 3000);
  assert.equal(updated.isAvailable, false);
  assert.equal((await request('DELETE', roots[0] + '/categories/' + first.id)).status, 204);
  const archivedParent = await request('GET', roots[0] + '/products/' + product.id);
  assert.equal(archivedParent.status, 200);
  assert.equal((await archivedParent.json()).product.categoryStatus, 'archived');
  assert.equal((await request('POST', roots[0] + '/products', input)).status, 404);
  const moved = await request('PATCH', roots[0] + '/products/' + product.id, { categoryId: second.id });
  assert.equal(moved.status, 200);
  assert.equal((await moved.json()).product.categoryStatus, 'active');
  assert.equal((await request('DELETE', roots[0] + '/products/' + product.id)).status, 204);
  assert.equal((await request('GET', roots[0] + '/products/' + product.id)).status, 404);
  const archived = await Product.findById(product.id).lean();
  assert.ok(archived.archivedAt);
  assert.equal(archived.priceMinor, 3000);
  console.log('PASS: translation preservation, price, availability, reassignment and soft archive');
}

try {
  await verify();
} catch {
  console.error('Menu verification failed during ' + checkpoint);
  process.exitCode = 1;
} finally {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    if (connected) {
      for (const email of emails) {
        const owner = await User.findOne({ email, name }).select('_id').lean();
        if (!owner) continue;
        const restaurants = await Restaurant.find({ ownerId: owner._id, slug: { $in: slugs } }).select('_id').lean();
        const ids = restaurants.map(restaurant => restaurant._id);
        if (ids.length) {
          await Product.deleteMany({ restaurantId: { $in: ids } });
          await Category.deleteMany({ restaurantId: { $in: ids } });
          await Restaurant.deleteMany({ _id: { $in: ids }, ownerId: owner._id });
        }
        await RefreshSession.deleteMany({ userId: owner._id });
        await MockPayment.deleteMany({ ownerId: owner._id });
        await Subscription.deleteOne({ ownerId: owner._id });
        await User.deleteOne({ _id: owner._id, email, name });
      }
      console.log('Disposable test records cleaned up');
    }
  } catch {
    console.error('Test record cleanup failed; check the disposable accounts: ' + emails.join(', '));
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

if (!process.exitCode) console.log('MENU VERIFICATION PASSED');
