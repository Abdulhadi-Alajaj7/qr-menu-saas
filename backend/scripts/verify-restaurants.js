// Optional real-Atlas check; only creates and removes disposable records.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User, RefreshSession, Restaurant, Subscription, MockPayment } from '../src/models/index.js';

const unique = randomBytes(12).toString('hex');
const emails = [`restaurant-check+${unique}-a@example.invalid`, `restaurant-check+${unique}-b@example.invalid`];
const slugs = [`check-${unique}-a`, `check-${unique}-b`];
const name = 'Disposable restaurant verification';
const password = randomBytes(24).toString('base64url');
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
  async function request(method, path, token, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return fetch(base + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }

  checkpoint = 'disposable owner registration and restaurant creation';
  const owners = [];
  const restaurants = [];
  for (let i = 0; i < 2; i++) {
    const registration = await request('POST', '/auth/register', null, { name, email: emails[i], password });
    assert.equal(registration.status, 201);
    const owner = await registration.json();
    owners.push(owner);
    const created = await request('POST', '/restaurants', owner.accessToken, {
      name, slug: slugs[i], currency: 'TRY', enabledLocales: ['ar', 'tr'], defaultLocale: 'ar'
    });
    assert.equal(created.status, 201);
    restaurants.push((await created.json()).restaurant);
    const saved = await Restaurant.findById(restaurants[i].id).lean();
    assert.equal(String(saved.ownerId), owner.user.id);
  }
  const [ownerA, ownerB] = owners;
  const [restaurantA, restaurantB] = restaurants;

  checkpoint = 'owner-scoped reads, mutations and uniqueness';
  const listA = await request('GET', '/restaurants', ownerA.accessToken);
  assert.equal(listA.status, 200);
  assert.deepEqual((await listA.json()).restaurants.map(item => item.id), [restaurantA.id]);
  const listB = await request('GET', '/restaurants', ownerB.accessToken);
  assert.equal(listB.status, 200);
  assert.deepEqual((await listB.json()).restaurants.map(item => item.id), [restaurantB.id]);
  for (const [method, body] of [['GET', undefined], ['PATCH', { name: 'Unauthorized' }], ['DELETE', undefined]]) {
    assert.equal((await request(method, '/restaurants/' + restaurantA.id, ownerB.accessToken, body)).status, 404);
  }
  assert.equal((await request('POST', '/restaurants', ownerB.accessToken, { name, slug: slugs[0], currency: 'TRY' })).status, 409);
  console.log('PASS: restaurant creation, unique slug and cross-tenant isolation');

  checkpoint = 'owner update, locale validation and archival';
  const updated = await request('PATCH', '/restaurants/' + restaurantA.id, ownerA.accessToken, {
    name: 'Disposable updated restaurant', defaultLocale: 'tr', enabledLocales: ['tr', 'en'], phone: '+90 555 000 00 00'
  });
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).restaurant.defaultLocale, 'tr');
  const saved = await Restaurant.findById(restaurantA.id).lean();
  assert.deepEqual(saved.enabledLocales, ['tr', 'en']);
  assert.equal(saved.name, 'Disposable updated restaurant');
  assert.equal((await request('PATCH', '/restaurants/' + restaurantA.id, ownerA.accessToken, { enabledLocales: ['ar'] })).status, 400);

  assert.equal((await request('DELETE', '/restaurants/' + restaurantA.id, ownerA.accessToken)).status, 204);
  assert.equal((await request('GET', '/restaurants/' + restaurantA.id, ownerA.accessToken)).status, 404);
  assert.equal((await request('PATCH', '/restaurants/' + restaurantA.id, ownerA.accessToken, { status: 'active' })).status, 404);
  const archived = await Restaurant.findById(restaurantA.id).lean();
  assert.ok(archived.archivedAt);
  assert.equal(archived.status, 'inactive');
  console.log('PASS: profile update, locale constraints and soft archive');
}

try {
  await verify();
} catch {
  console.error('Restaurant verification failed during ' + checkpoint);
  process.exitCode = 1;
} finally {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    if (connected) {
      for (const email of emails) {
        const disposable = await User.findOne({ email, name }).select('_id').lean();
        if (!disposable) continue;
        await Restaurant.deleteMany({ ownerId: disposable._id, slug: { $in: slugs } });
        await RefreshSession.deleteMany({ userId: disposable._id });
        await MockPayment.deleteMany({ ownerId: disposable._id });
        await Subscription.deleteOne({ ownerId: disposable._id });
        await User.deleteOne({ _id: disposable._id, email, name });
      }
      console.log('Disposable test records cleaned up');
    }
  } catch {
    console.error('Test record cleanup failed; check disposable accounts: ' + emails.join(', '));
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

if (!process.exitCode) console.log('RESTAURANT VERIFICATION PASSED');
