import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMongoRestaurantStore } from '../src/services/restaurant.store.js';
import { Restaurant } from '../src/models/restaurant.model.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memorySubscriptionStore } from '../test-support/subscription-memory.js';
import { createSubscriptionService } from '../src/services/subscription.service.js';

const jwtAccessSecret = randomBytes(32).toString('hex');
const config = { nodeEnv: 'test', jwtAccessSecret };
const password = 'long fixture Password 123!';
const input = {
  name: '  Şehir Café  ', slug: 'Sehir-Cafe', currency: 'try',
  enabledLocales: ['tr', 'ar'], defaultLocale: 'tr',
  description: 'A cafe', phone: '+90 555 123 45 67', address: 'Konya'
};

async function fixture(run) {
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: jwtAccessSecret, store: authStore });
  const store = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store });
  const first = await authService.register({ name: 'Owner A', email: 'a@example.com', password });
  const second = await authService.register({ name: 'Owner B', email: 'b@example.com', password });
  const subscriptionStore = memorySubscriptionStore(store.restaurants);
  subscriptionStore.seedPaid(first.user.id);
  subscriptionStore.seedPaid(second.user.id);
  const subscriptionService = createSubscriptionService({ store: subscriptionStore });
  const server = createApp({ config, authService, restaurantService, subscriptionService }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/restaurants`;
    async function request(user, method, route = '', body) {
      const headers = {};
      if (user) headers.Authorization = 'Bearer ' + user.accessToken;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return fetch(base + route, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    }
    await run({ first, second, request, authStore, store, restaurantService });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function create(request, user, data = input) {
  const response = await request(user, 'POST', '', data);
  assert.equal(response.status, 201);
  return (await response.json()).restaurant;
}

test('authenticated owner creates and retrieves a normalized restaurant; tenants cannot inject ownership or roles', async () => {
  await fixture(async ({ request, first, second, store, authStore }) => {
    assert.equal((await request(null, 'GET')).status, 401);
    assert.equal((await request(null, 'POST', '', input)).status, 401);
    assert.equal((await request(first, 'POST', '', { ...input, ownerId: second.user.id })).status, 400);
    assert.equal((await request(first, 'POST', '', { ...input, status: 'inactive' })).status, 400);
    assert.equal((await request(first, 'POST', '', { ...input, archivedAt: new Date() })).status, 400);
    const restaurant = await create(request, first);
    assert.equal(restaurant.name, 'Şehir Café');
    assert.equal(restaurant.slug, 'sehir-cafe');
    assert.equal(restaurant.currency, 'TRY');
    assert.equal(restaurant.status, 'active');
    assert.equal(store.restaurants.get(restaurant.id).ownerId, first.user.id);
    assert.ok(!('ownerId' in restaurant));
    assert.ok(!('__v' in restaurant));
    assert.equal((await request(first, 'GET', '/' + restaurant.id)).status, 200);

    authStore.users.get(second.user.id).role = 'super_admin';
    assert.equal((await request(second, 'GET')).status, 403);
    assert.equal((await request(second, 'POST', '', { ...input, slug: 'admin-cafe' })).status, 403);
  });
});

test('tenant isolation: list, read, update and archive never expose another owner restaurant', async () => {
  await fixture(async ({ request, first, second, store }) => {
    const a = await create(request, first);
    const b = await create(request, second, { ...input, slug: 'second-cafe' });
    const listA = await (await request(first, 'GET')).json();
    const listB = await (await request(second, 'GET')).json();
    assert.deepEqual(listA.restaurants.map(item => item.id), [a.id]);
    assert.deepEqual(listB.restaurants.map(item => item.id), [b.id]);
    assert.equal(listA.pagination.total, 1);
    assert.equal(listB.pagination.total, 1);
    const own = await request(first, 'PATCH', '/' + a.id, { name: 'New name' });
    assert.equal(own.status, 200);
    assert.equal((await own.json()).restaurant.name, 'New name');

    for (const [method, body] of [['GET', undefined], ['PATCH', { name: 'Stolen' }], ['DELETE', undefined]]) {
      const foreign = await request(second, method, '/' + a.id, body);
      const missing = await request(second, method, '/' + randomBytes(12).toString('hex'), body);
      assert.equal(foreign.status, 404);
      assert.deepEqual(await foreign.json(), await missing.json());
    }
    assert.equal((await request(second, 'GET', '/invalid-id')).status, 404);
    assert.equal(store.restaurants.get(a.id).name, 'New name');
    assert.equal(store.restaurants.get(a.id).archivedAt, null);
  });
});

test('restaurant validation, global slug uniqueness, stable slug/currency and locale-pair updates', async () => {
  await fixture(async ({ request, first, second }) => {
    for (const invalid of [
      { ...input, slug: 'bad slug' }, { ...input, currency: 'ZZZ' },
      { ...input, enabledLocales: ['ar', 'ar'] }, { ...input, defaultLocale: 'en' },
      { ...input, enabledLocales: ['fr'] }, { ...input, name: ' ' },
      { ...input, name: { $ne: 'name' } }, { ...input, phone: 123 }
    ]) assert.equal((await request(first, 'POST', '', invalid)).status, 400);

    const restaurant = await create(request, first);
    const route = '/' + restaurant.id;
    assert.equal((await request(second, 'POST', '', { ...input, slug: 'sehir-cafe' })).status, 409);
    for (const invalid of [
      {}, { slug: 'renamed-cafe' }, { currency: 'EUR' }, { ownerId: second.user.id },
      { $set: { ownerId: second.user.id } }, { archivedAt: new Date() },
      { enabledLocales: ['ar'] }, { defaultLocale: 'en' }, { status: 'deleted' }
    ]) assert.equal((await request(first, 'PATCH', route, invalid)).status, 400);
    const updated = await request(first, 'PATCH', route, {
      enabledLocales: ['ar', 'en'], defaultLocale: 'ar', phone: null, description: ''
    });
    assert.equal(updated.status, 200);
    const body = (await updated.json()).restaurant;
    assert.deepEqual(body.enabledLocales, ['ar', 'en']);
    assert.equal(body.defaultLocale, 'ar');
    assert.equal(body.phone, null);
    assert.equal(body.description, null);
    const defaults = await create(request, first, { name: 'Other', slug: 'other-cafe', currency: 'SYP', enabledLocales: ['ar', 'tr'] });
    assert.equal(defaults.defaultLocale, 'ar');
  });
});

test('list pagination and status filters are bounded; archival keeps the slug reserved and removes owner access', async () => {
  await fixture(async ({ request, first, second, store }) => {
    const a = await create(request, first);
    const b = await create(request, first, { ...input, slug: 'another-cafe' });
    await create(request, second, { ...input, slug: 'foreign-cafe' });
    assert.equal((await request(first, 'PATCH', '/' + b.id, { status: 'inactive' })).status, 200);
    const firstPage = await (await request(first, 'GET', '?page=1&limit=1')).json();
    const secondPage = await (await request(first, 'GET', '?page=2&limit=1')).json();
    assert.equal(firstPage.pagination.total, 2);
    assert.equal(firstPage.pagination.totalPages, 2);
    assert.notEqual(firstPage.restaurants[0].id, secondPage.restaurants[0].id);
    const inactive = await (await request(first, 'GET', '?status=inactive')).json();
    assert.deepEqual(inactive.restaurants.map(item => item.id), [b.id]);
    for (const query of ['?page=0', '?page=1.5', '?limit=51', '?status=deleted', '?status=active&status=inactive', '?ownerId=x']) {
      assert.equal((await request(first, 'GET', query)).status, 400);
    }
    assert.equal((await request(first, 'DELETE', '/' + a.id)).status, 204);
    assert.equal(store.restaurants.get(a.id).status, 'inactive');
    assert.ok(store.restaurants.get(a.id).archivedAt instanceof Date);
    assert.equal((await request(first, 'GET', '/' + a.id)).status, 404);
    assert.equal((await request(first, 'PATCH', '/' + a.id, { status: 'active' })).status, 404);
    assert.equal((await request(first, 'DELETE', '/' + a.id)).status, 404);
    assert.equal((await request(first, 'POST', '', input)).status, 409);
    const list = await (await request(first, 'GET')).json();
    assert.deepEqual(list.restaurants.map(item => item.id), [b.id]);
  });
});

test('optimistic update guard refuses stale changes rather than overwriting newer state', async () => {
  await fixture(async ({ request, first, store }) => {
    const restaurant = await create(request, first);
    const update = store.updateOwned;
    store.updateOwned = args => {
      store.restaurants.get(args.id).__v++;
      return update(args);
    };
    const response = await request(first, 'PATCH', '/' + restaurant.id, { name: 'Stale' });
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'RESTAURANT_CHANGED');
    assert.equal(store.restaurants.get(restaurant.id).name, 'Şehir Café');
  });
});

test('Mongo repository builds owner-scoped read, write, archive and count filters', async () => {
  const calls = [];
  const chain = { lean: () => Promise.resolve(null), sort: () => chain, skip: () => chain, limit: () => chain };
  const model = {
    find: filter => { calls.push(['find', filter]); return chain; },
    countDocuments: filter => { calls.push(['count', filter]); return Promise.resolve(0); },
    findOne: filter => { calls.push(['findOne', filter]); return chain; },
    findOneAndUpdate: (filter, changes, options) => { calls.push(['update', filter, changes, options]); return chain; }
  };
  const store = createMongoRestaurantStore(model);
  const ownerId = randomBytes(12).toString('hex');
  const id = randomBytes(12).toString('hex');
  const now = new Date();
  const scope = { _id: id, ownerId, archivedAt: null };
  await store.listOwned({ ownerId, page: 1, limit: 20, status: 'active' });
  await store.findOwned({ ownerId, id });
  await store.updateOwned({ ownerId, id, version: 3, patch: { name: 'Updated' } });
  await store.archiveOwned({ ownerId, id, now });
  assert.deepEqual(calls[0], ['find', { ownerId, archivedAt: null, status: 'active' }]);
  assert.deepEqual(calls[1], ['count', { ownerId, archivedAt: null, status: 'active' }]);
  assert.deepEqual(calls[2], ['findOne', scope]);
  assert.deepEqual(calls[3][1], { ...scope, __v: 3 });
  assert.deepEqual(calls[3][2], { $set: { name: 'Updated' }, $inc: { __v: 1 } });
  assert.equal(calls[3][3].runValidators, true);
  assert.deepEqual(calls[4][1], scope);
  assert.deepEqual(calls[4][2], { $set: { status: 'inactive', archivedAt: now }, $inc: { __v: 1 } });
  assert.throws(() => store.findOwned({ id }), /Verified restaurant owner scope/);
  await assert.rejects(store.listOwned({ page: 1, limit: 20 }), /Verified restaurant owner scope/);
});

test('restaurant schema has stable ownership, slug, currency and tenant list index', async () => {
  assert.equal(Restaurant.schema.path('ownerId').options.immutable, true);
  assert.equal(Restaurant.schema.path('slug').options.immutable, true);
  assert.equal(Restaurant.schema.path('currency').options.immutable, true);
  assert.ok(Restaurant.schema.indexes().some(([keys]) => keys.ownerId === 1 && keys.archivedAt === 1 && keys.createdAt === -1 && keys._id === -1));
  const good = Restaurant.findOneAndUpdate({}, { $set: { defaultLocale: 'tr', enabledLocales: ['tr'] } }, { runValidators: true });
  await good.validate(good.getUpdate(), good.getOptions(), false);
  const bad = Restaurant.findOneAndUpdate({}, { $set: { defaultLocale: 'en', enabledLocales: ['tr'] } }, { runValidators: true });
  await assert.rejects(bad.validate(bad.getUpdate(), bad.getOptions(), false), error => Boolean(error.errors?.defaultLocale));
});
