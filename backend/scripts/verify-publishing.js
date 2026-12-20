// Optional live Atlas check. No configured public website is contacted.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User, RefreshSession, Restaurant, Category, Product, Subscription, MockPayment, MenuViewDaily } from '../src/models/index.js';

const unique = randomBytes(12).toString('hex');
const email = `publishing-check+${unique}@example.invalid`;
const slug = `publishing-check-${unique}`;
const name = 'Disposable publication verification';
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
  async function request(method, path, body, authenticated = true) {
    const headers = {};
    if (authenticated && token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }
  async function create(path, body, key) {
    const response = await request('POST', path, body);
    assert.equal(response.status, 201);
    return (await response.json())[key];
  }

  checkpoint = 'disposable owner and menu setup';
  const registration = await request('POST', '/auth/register', {
    name, email, password: randomBytes(24).toString('base64url')
  });
  assert.equal(registration.status, 201);
  token = (await registration.json()).accessToken;
  const restaurant = await create('/restaurants', {
    name, slug, currency: 'TRY', enabledLocales: ['ar', 'tr'], defaultLocale: 'ar'
  }, 'restaurant');
  const shop = '/restaurants/' + restaurant.id;
  const publishing = shop + '/publishing';
  const publicPath = '/public/menus/' + slug;
  assert.equal((await request('GET', publicPath, undefined, false)).status, 404);
  assert.equal((await request('POST', publishing + '/publish', {})).status, 409);
  const category = await create(shop + '/menu/categories', {
    name: { ar: 'مشروبات', tr: 'İçecekler' }
  }, 'category');
  const product = await create(shop + '/menu/products', {
    categoryId: category.id,
    name: { ar: 'شاي', tr: 'Çay' },
    priceMinor: 2500,
    description: { ar: 'شاي ساخن' }
  }, 'product');

  checkpoint = 'owner settings, publication and localized public response';
  const settings = await request('PATCH', publishing + '/settings', {
    template: 'classic', primaryColor: '#123456', showPrices: false
  });
  assert.equal(settings.status, 200);
  const stored = await Restaurant.findById(restaurant.id).lean();
  assert.equal(stored.menuSettings.primaryColor, '#123456');
  const published = await request('POST', publishing + '/publish', {});
  assert.equal(published.status, 200);
  const info = await published.json();
  assert.equal(info.isPublished, true);
  assert.equal(info.publicUrl, new URL('/m/' + slug, config.publicMenuBaseUrl).href);
  checkpoint = 'concurrent daily analytics counters';
  const visits = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    request('GET', publicPath + (i % 2 ? '?lang=tr' : '?lang=en'), undefined, false)));
  assert.ok(visits.every(response => response.status === 200));
  await Promise.all(visits.map(response => response.json()));
  assert.equal((await request('HEAD', publicPath, undefined, false)).status, 200);
  assert.equal((await request('GET', publicPath + '?lang=fr', undefined, false)).status, 400);
  assert.equal((await request('GET', shop + '/analytics', undefined, false)).status, 401);
  const concurrentStats = await (await request('GET', shop + '/analytics?days=2')).json();
  assert.equal(concurrentStats.totalViews, 12);
  assert.deepEqual(concurrentStats.byLocale, [
    { locale: 'ar', views: 6 }, { locale: 'tr', views: 6 }, { locale: 'en', views: 0 }
  ]);
  const counters = await MenuViewDaily.find({ restaurantId: restaurant.id }).lean();
  assert.equal(counters.reduce((sum, row) => sum + row.views, 0), 12);
  console.log('PASS: concurrent daily analytics, locale fallback and HTTP exclusions');
  checkpoint = 'localized public response';
  const publicResponse = await request('GET', publicPath + '?lang=tr', undefined, false);
  assert.equal(publicResponse.status, 200);
  const menu = await publicResponse.json();
  assert.equal(menu.locale, 'tr');
  assert.equal(menu.categories[0].name, 'İçecekler');
  assert.equal(menu.categories[0].products[0].name, 'Çay');
  assert.equal(menu.categories[0].products[0].priceMinor, null);
  assert.equal((await request('PATCH', publishing + '/settings', { showPrices: true })).status, 200);
  const visible = await (await request('GET', publicPath, undefined, false)).json();
  assert.equal(visible.categories[0].products[0].priceMinor, 2500);
  console.log('PASS: draft guard, settings persistence, publication, localization and privacy');

  checkpoint = 'real QR PNG decoding, product archive and unpublish';
  const qr = await request('GET', publishing + '/qr');
  assert.equal(qr.status, 200);
  const png = PNG.sync.read(Buffer.from(await qr.arrayBuffer()));
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  assert.equal(decoded?.data, info.publicUrl);
  assert.equal((await request('DELETE', shop + '/menu/products/' + product.id)).status, 204);
  assert.deepEqual((await (await request('GET', publicPath, undefined, false)).json()).categories, []);
  assert.equal((await request('POST', publishing + '/unpublish', {})).status, 200);
  assert.equal((await request('GET', publicPath, undefined, false)).status, 404);
  const finalStats = await (await request('GET', shop + '/analytics?days=2')).json();
  assert.equal(finalStats.totalViews, 15);
  assert.deepEqual(finalStats.byLocale, [
    { locale: 'ar', views: 8 }, { locale: 'tr', views: 7 }, { locale: 'en', views: 0 }
  ]);
  console.log('PASS: QR content, archived product exclusion, unpublish and historical analytics');
}

try {
  await verify();
} catch {
  console.error('Publishing verification failed during ' + checkpoint);
  process.exitCode = 1;
} finally {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    if (connected) {
      const owner = await User.findOne({ email, name }).select('_id').lean();
      if (owner) {
        const restaurant = await Restaurant.findOne({ ownerId: owner._id, slug }).select('_id').lean();
        if (restaurant) {
          await MenuViewDaily.deleteMany({ restaurantId: restaurant._id });
          await Product.deleteMany({ restaurantId: restaurant._id });
          await Category.deleteMany({ restaurantId: restaurant._id });
          await Restaurant.deleteOne({ _id: restaurant._id, ownerId: owner._id, slug });
        }
        await RefreshSession.deleteMany({ userId: owner._id });
        await MockPayment.deleteMany({ ownerId: owner._id });
        await Subscription.deleteOne({ ownerId: owner._id });
        await User.deleteOne({ _id: owner._id, email, name });
      }
      console.log('Disposable test records cleaned up');
    }
  } catch {
    console.error('Test record cleanup failed; check the disposable account: ' + email);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

if (!process.exitCode) console.log('PUBLISHING VERIFICATION PASSED');
