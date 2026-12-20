// Real Atlas transaction verification, restricted to a disposable development owner.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User, RefreshSession, Restaurant, Category, Product, Subscription, MockPayment } from '../src/models/index.js';
import { PLANS } from '../src/config/plans.js';

const unique = randomBytes(12).toString('hex');
const email = `subscription-check+${unique}@example.invalid`;
const name = 'Disposable subscription verification';
const slugs = [0, 1, 2, 3].map(i => `subscription-check-${unique}-${i}`);
let server;
let connected = false;
let checkpoint = 'configuration and database connection';

async function verify() {
  const config = getConfig();
  if (config.nodeEnv === 'production' || !config.mockPaymentsEnabled) {
    throw new Error('Requires a non-production environment with simulated payments enabled');
  }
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

  checkpoint = 'disposable owner and free-plan transaction concurrency';
  const registration = await request('POST', '/auth/register', { name, email, password: randomBytes(24).toString('base64url') });
  assert.equal(registration.status, 201);
  const registered = await registration.json();
  token = registered.accessToken;
  const ownerId = registered.user.id;
  const free = await (await request('GET', '/subscriptions/me')).json();
  assert.equal(free.subscription.effectivePlanCode, 'free');

  const attempts = await Promise.all(slugs.slice(0, 2).map(slug => request('POST', '/restaurants', {
    name, slug, currency: 'TRY'
  })));
  assert.deepEqual(attempts.map(response => response.status).sort(), [201, 409]);
  const restaurant = (await attempts.find(response => response.status === 201).json()).restaurant;
  assert.equal(await Restaurant.countDocuments({ ownerId, archivedAt: null }), 1);
  assert.equal(await Subscription.countDocuments({ ownerId }), 1);
  console.log('PASS: real transaction serializes competing restaurant creations');

  checkpoint = 'category and product usage limits';
  const root = '/restaurants/' + restaurant.id + '/menu';
  // Seed only disposable records near the boundaries, then issue actual
  // concurrent HTTP mutations through the transaction-based quota guard.
  await Category.insertMany(Array.from({ length: PLANS.free.limits.categoriesPerRestaurant - 1 }, (_, i) => ({
    restaurantId: restaurant.id, name: { en: 'Disposable category ' + i }
  })));
  const categories = await Promise.all([1, 2].map(i => request('POST', root + '/categories', { name: { en: 'Concurrent category ' + i } })));
  assert.deepEqual(categories.map(response => response.status).sort(), [201, 409]);
  const category = (await categories.find(response => response.status === 201).json()).category;
  await Product.insertMany(Array.from({ length: PLANS.free.limits.productsPerRestaurant - 1 }, (_, i) => ({
    restaurantId: restaurant.id, categoryId: category.id, name: { en: 'Disposable product ' + i }, priceMinor: 100
  })));
  const products = await Promise.all([1, 2].map(i => request('POST', root + '/products', {
    categoryId: category.id, name: { en: 'Concurrent product ' + i }, priceMinor: 200
  })));
  assert.deepEqual(products.map(response => response.status).sort(), [201, 409]);
  const counts = await (await request('GET', '/subscriptions/usage/' + restaurant.id)).json();
  assert.equal(counts.usage.categories.used, PLANS.free.limits.categoriesPerRestaurant);
  assert.equal(counts.usage.products.used, PLANS.free.limits.productsPerRestaurant);
  console.log('PASS: actual category and product quota transaction checks');

  checkpoint = 'simulated checkout idempotency, paid entitlement, cancellation and expiry';
  const checkoutBody = { planCode: 'basic', idempotencyKey: 'verification-' + unique };
  const receipts = await Promise.all([1, 2].map(() => request('POST', '/subscriptions/mock-checkout', checkoutBody)));
  assert.deepEqual(receipts.map(response => response.status).sort(), [200, 201]);
  const payments = await Promise.all(receipts.map(response => response.json()));
  assert.equal(payments[0].payment.id, payments[1].payment.id);
  assert.equal(payments[0].payment.mode, 'mock');
  assert.equal(await MockPayment.countDocuments({ ownerId }), 1);
  assert.equal((await request('POST', '/restaurants', { name, slug: slugs[2], currency: 'TRY' })).status, 201);
  const cancelled = await (await request('POST', '/subscriptions/cancel', {})).json();
  assert.equal(cancelled.subscription.cancelAtPeriodEnd, true);
  assert.equal(cancelled.subscription.status, 'active');
  // Explicitly expire only the disposable owner's subscription to exercise
  // date-dependent behavior without waiting 30 days.
  await Subscription.updateOne({ ownerId }, { $set: { periodEnd: new Date(Date.now() - 1000) } });
  const expired = await (await request('GET', '/subscriptions/me')).json();
  assert.equal(expired.subscription.effectivePlanCode, 'free');
  assert.equal(expired.subscription.status, 'expired');
  assert.equal((await request('POST', '/restaurants', { name, slug: slugs[3], currency: 'TRY' })).status, 409);
  assert.equal((await request('GET', '/restaurants/' + restaurant.id)).status, 200);
  console.log('PASS: mock payment idempotency, plan change, cancellation and expiry without data loss');
}

try {
  await verify();
} catch {
  console.error('Subscription verification failed during ' + checkpoint);
  process.exitCode = 1;
} finally {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    if (connected) {
      const owner = await User.findOne({ email, name }).select('_id').lean();
      if (owner) {
        const restaurants = await Restaurant.find({ ownerId: owner._id, slug: { $in: slugs } }).select('_id').lean();
        const ids = restaurants.map(restaurant => restaurant._id);
        if (ids.length) {
          await Product.deleteMany({ restaurantId: { $in: ids } });
          await Category.deleteMany({ restaurantId: { $in: ids } });
          await Restaurant.deleteMany({ _id: { $in: ids }, ownerId: owner._id });
        }
        await MockPayment.deleteMany({ ownerId: owner._id });
        await Subscription.deleteOne({ ownerId: owner._id });
        await RefreshSession.deleteMany({ userId: owner._id });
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
if (!process.exitCode) console.log('SUBSCRIPTION VERIFICATION PASSED');
