import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMenuService } from '../src/services/menu.service.js';
import { createSubscriptionService } from '../src/services/subscription.service.js';
import { createMongoSubscriptionStore } from '../src/services/subscription.store.js';
import { createMongoRestaurantStore } from '../src/services/restaurant.store.js';
import { createMongoMenuStore } from '../src/services/menu.store.js';
import { PLANS } from '../src/config/plans.js';
import { MockPayment, Subscription } from '../src/models/index.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memoryMenuStore } from '../test-support/menu-memory.js';
import { memorySubscriptionStore } from '../test-support/subscription-memory.js';

const day = 86400000;
const jwtAccessSecret = randomBytes(32).toString('hex');
const password = 'long fixture Password 123!';

async function fixture(run, { mockPaymentsEnabled = true } = {}) {
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: jwtAccessSecret, store: authStore });
  const restaurantStore = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store: restaurantStore });
  const menuStore = memoryMenuStore();
  const menuService = createMenuService({ store: menuStore });
  const store = memorySubscriptionStore(restaurantStore.restaurants, menuStore.categoryRecords, menuStore.productRecords);
  let now = Date.now();
  const subscriptionService = createSubscriptionService({ store, mockPaymentsEnabled, clock: () => now });
  const ownerA = await authService.register({ name: 'Owner A', email: 'a@example.com', password });
  const ownerB = await authService.register({ name: 'Owner B', email: 'b@example.com', password });
  const server = createApp({
    config: { nodeEnv: 'test', jwtAccessSecret, mockPaymentsEnabled },
    authService, restaurantService, menuService, subscriptionService
  }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    async function request(owner, method, path, body) {
      const headers = {};
      if (owner) headers.Authorization = 'Bearer ' + owner.accessToken;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return fetch(base + path, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    }
    const restaurantInput = slug => ({ name: 'Cafe', slug, currency: 'TRY' });
    const checkout = (owner, planCode, idempotencyKey) => request(owner, 'POST', '/subscriptions/mock-checkout',
      { planCode, idempotencyKey });
    async function createRestaurant(owner, slug) {
      const response = await request(owner, 'POST', '/restaurants', restaurantInput(slug));
      assert.equal(response.status, 201);
      return (await response.json()).restaurant;
    }
    await run({ ownerA, ownerB, request, checkout, restaurantInput, createRestaurant, store, authStore, restaurantStore,
      menuStore, subscriptionService, advance: ms => { now += ms; } });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('public demo plan catalog, owner account fallback and tenant usage access', async () => {
  await fixture(async ({ ownerA, ownerB, request, createRestaurant, authStore }) => {
    const plans = await (await request(null, 'GET', '/subscriptions/plans')).json();
    assert.equal(plans.billingMode, 'mock');
    assert.equal(plans.mockCheckoutEnabled, true);
    assert.deepEqual(plans.plans.map(plan => plan.code), ['free', 'basic', 'pro']);
    assert.equal((await request(null, 'GET', '/subscriptions/me')).status, 401);
    const account = await (await request(ownerA, 'GET', '/subscriptions/me')).json();
    assert.equal(account.subscription.effectivePlanCode, 'free');
    assert.deepEqual(account.usage.restaurants, { used: 0, limit: PLANS.free.limits.restaurants, remaining: 1 });
    const restaurant = await createRestaurant(ownerA, 'cafe-a');
    const mine = await (await request(ownerA, 'GET', '/subscriptions/usage/' + restaurant.id)).json();
    assert.equal(mine.effectivePlanCode, 'free');
    assert.deepEqual(mine.usage.categories, { used: 0, limit: 5, remaining: 5 });
    assert.equal((await request(ownerB, 'GET', '/subscriptions/usage/' + restaurant.id)).status, 404);
    assert.equal((await request(ownerB, 'GET', '/subscriptions/usage/invalid')).status, 404);
    authStore.users.get(ownerB.user.id).role = 'super_admin';
    assert.equal((await request(ownerB, 'GET', '/subscriptions/me')).status, 403);
  });
});

test('concurrent restaurant creations respect per-owner free quota and archive frees a slot', async () => {
  await fixture(async ({ ownerA, ownerB, request, restaurantInput, createRestaurant }) => {
    const attempts = await Promise.all([
      request(ownerA, 'POST', '/restaurants', restaurantInput('cafe-a1')),
      request(ownerA, 'POST', '/restaurants', restaurantInput('cafe-a2'))
    ]);
    const success = attempts.find(response => response.status === 201);
    const failure = attempts.find(response => response.status === 409);
    assert.ok(success && failure);
    assert.equal((await failure.json()).error.code, 'PLAN_LIMIT_REACHED');
    const restaurant = (await success.json()).restaurant;
    assert.equal((await request(ownerA, 'POST', '/restaurants', restaurantInput('cafe-a3'))).status, 409);
    await createRestaurant(ownerB, 'cafe-b');
    assert.equal((await (await request(ownerA, 'GET', '/subscriptions/me')).json()).usage.restaurants.used, 1);
    assert.equal((await request(ownerA, 'DELETE', '/restaurants/' + restaurant.id)).status, 204);
    await createRestaurant(ownerA, 'cafe-a4');
  });
});

test('category and product quotas serialize simultaneous creations, count inactive products and release archived slots', async () => {
  await fixture(async ({ ownerA, ownerB, request, createRestaurant }) => {
    const restaurant = await createRestaurant(ownerA, 'cafe-a');
    const other = await createRestaurant(ownerB, 'cafe-b');
    const base = '/restaurants/' + restaurant.id + '/menu';
    const categoryResponses = await Promise.all(Array.from({ length: 6 }, (_, i) => request(ownerA, 'POST', base + '/categories', {
      name: { en: 'Category ' + i }, isActive: i !== 0
    })));
    assert.equal(categoryResponses.filter(response => response.status === 201).length, 5);
    assert.equal(categoryResponses.filter(response => response.status === 409).length, 1);
    const cats = await Promise.all(categoryResponses.filter(response => response.status === 201).map(response => response.json()));
    const category = cats[0].category;
    const products = await Promise.all(Array.from({ length: 21 }, (_, i) => request(ownerA, 'POST', base + '/products', {
      categoryId: category.id, name: { en: 'Product ' + i }, priceMinor: i, isAvailable: false
    })));
    assert.equal(products.filter(response => response.status === 201).length, 20);
    assert.equal(products.filter(response => response.status === 409).length, 1);
    const first = (await products.find(response => response.status === 201).json()).product;
    const status = await (await request(ownerA, 'GET', '/subscriptions/usage/' + restaurant.id)).json();
    assert.equal(status.usage.categories.used, 5);
    assert.equal(status.usage.products.used, 20);
    assert.equal(status.usage.products.remaining, 0);
    assert.equal((await request(ownerA, 'DELETE', base + '/categories/' + category.id)).status, 204);
    // Archiving a category does not silently release quota for its surviving products.
    const afterCategory = await (await request(ownerA, 'GET', '/subscriptions/usage/' + restaurant.id)).json();
    assert.equal(afterCategory.usage.categories.used, 4);
    assert.equal(afterCategory.usage.products.used, 20);
    assert.equal((await request(ownerA, 'DELETE', base + '/products/' + first.id)).status, 204);
    const newCategory = await (await request(ownerA, 'POST', base + '/categories', { name: { en: 'Replacement' } })).json();
    assert.equal((await request(ownerA, 'POST', base + '/products', {
      categoryId: newCategory.category.id, name: { en: 'Replacement' }, priceMinor: 100
    })).status, 201);
    assert.equal((await request(ownerA, 'GET', '/subscriptions/usage/' + other.id)).status, 404);
  });
});

test('mock checkout uses server plan values, is idempotent under concurrency, renews and supports period-end cancellation', async () => {
  await fixture(async ({ ownerA, request, checkout, store, advance }) => {
    for (const body of [
      { planCode: 'free', idempotencyKey: 'key-00001' },
      { planCode: 'unknown', idempotencyKey: 'key-00001' },
      { planCode: 'basic', idempotencyKey: 'x' },
      { planCode: 'basic', idempotencyKey: 'key-00001', demoAmountMinor: 1 },
      { planCode: 'basic', idempotencyKey: 'key-00001', cardNumber: 'not-permitted' }
    ]) assert.equal((await request(ownerA, 'POST', '/subscriptions/mock-checkout', body)).status, 400);

    const responses = await Promise.all([
      checkout(ownerA, 'basic', 'same-key-001'),
      checkout(ownerA, 'basic', 'same-key-001')
    ]);
    assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
    const first = await responses.find(response => response.status === 201).json();
    const repeated = await responses.find(response => response.status === 200).json();
    assert.equal(first.subscription.status, 'active');
    assert.equal(first.subscription.effectivePlanCode, 'basic');
    assert.equal(first.payment.mode, 'mock');
    assert.equal(first.payment.status, 'simulated_success');
    assert.equal(first.payment.demoAmountMinor, PLANS.basic.demoPriceMinor);
    assert.equal(first.payment.demoCurrency, 'TRY');
    assert.equal(repeated.payment.id, first.payment.id);
    assert.equal(repeated.subscription.periodEnd, first.subscription.periodEnd);
    assert.equal(store.payments.size, 1);
    assert.equal((await checkout(ownerA, 'pro', 'same-key-001')).status, 409);

    const canceled = await (await request(ownerA, 'POST', '/subscriptions/cancel', {})).json();
    assert.equal(canceled.subscription.cancelAtPeriodEnd, true);
    assert.equal(canceled.subscription.status, 'active');
    advance(5 * day);
    const renewal = await (await checkout(ownerA, 'basic', 'renew-key-001')).json();
    assert.equal(new Date(renewal.subscription.periodEnd).getTime(), new Date(first.subscription.periodEnd).getTime() + 30 * day);
    assert.equal(renewal.subscription.cancelAtPeriodEnd, false);
    assert.equal(store.payments.size, 2);
    const upgrade = await (await checkout(ownerA, 'pro', 'upgrade-key-001')).json();
    assert.equal(upgrade.subscription.effectivePlanCode, 'pro');
    assert.equal(new Date(upgrade.subscription.periodEnd).getTime() - new Date(upgrade.subscription.periodStart).getTime(), 30 * day);
  });
});

test('expired paid plan falls back to free limits without deleting or preventing management of existing resources', async () => {
  await fixture(async ({ ownerA, request, checkout, createRestaurant, restaurantInput, advance }) => {
    const paid = await checkout(ownerA, 'basic', 'paid-plan-001');
    assert.equal(paid.status, 201);
    const first = await createRestaurant(ownerA, 'cafe-a1');
    const second = await createRestaurant(ownerA, 'cafe-a2');
    await createRestaurant(ownerA, 'cafe-a3');
    assert.equal((await request(ownerA, 'POST', '/restaurants', restaurantInput('cafe-a4'))).status, 409);
    advance(30 * day + 1);
    const expired = await (await request(ownerA, 'GET', '/subscriptions/me')).json();
    assert.equal(expired.subscription.status, 'expired');
    assert.equal(expired.subscription.planCode, 'basic');
    assert.equal(expired.subscription.effectivePlanCode, 'free');
    assert.deepEqual(expired.usage.restaurants, { used: 3, limit: 1, remaining: 0 });
    assert.equal((await request(ownerA, 'GET', '/restaurants/' + first.id)).status, 200);
    assert.equal((await request(ownerA, 'PATCH', '/restaurants/' + second.id, { name: 'Still editable' })).status, 200);
    assert.equal((await request(ownerA, 'POST', '/restaurants', restaurantInput('cafe-a5'))).status, 409);
    assert.equal((await checkout(ownerA, 'pro', 'paid-plan-002')).status, 201);
    await createRestaurant(ownerA, 'cafe-a5');
  });
});

test('mock billing disabled cannot self-upgrade or create receipts', async () => {
  await fixture(async ({ ownerA, request, checkout, store }) => {
    assert.equal((await (await request(null, 'GET', '/subscriptions/plans')).json()).mockCheckoutEnabled, false);
    const response = await checkout(ownerA, 'pro', 'disabled-key-1');
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'MOCK_PAYMENTS_DISABLED');
    assert.equal(store.payments.size, 0);
    assert.equal((await (await request(ownerA, 'GET', '/subscriptions/me')).json()).subscription.effectivePlanCode, 'free');
  }, { mockPaymentsEnabled: false });
});

test('Mongo repository contract forwards the same transaction session to quota, billing and resource writes', async () => {
  const calls = [];
  const ownerId = 'a'.repeat(24);
  const restaurantId = 'b'.repeat(24);
  const session = { id: 'transaction-session' };
  const account = { ownerId, planCode: 'free' };
  function chain(result) {
    return {
      select: () => chain(result),
      session(value) { calls.push(['query-session', value]); return chain(result); },
      lean: () => Promise.resolve(result),
      then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); }
    };
  }
  const subscriptionModel = {
    findOne: filter => { calls.push(['find-sub', filter]); return chain(account); },
    findOneAndUpdate: (filter, update, options) => {
      calls.push(['write-sub', filter, update, options]);
      return chain(update.$set ? { ...account, ...update.$set } : account);
    }
  };
  const restaurantModel = {
    findOne: filter => { calls.push(['find-restaurant', filter]); return chain({ _id: restaurantId }); },
    countDocuments: filter => { calls.push(['count-restaurants', filter]); return chain(0); },
    create: (data, options) => { calls.push(['create-restaurant', data, options]); return Promise.resolve(data); }
  };
  const categoryModel = {
    countDocuments: filter => { calls.push(['count-categories', filter]); return chain(0); },
    findOne: filter => { calls.push(['find-category', filter]); return chain({ _id: restaurantId }); },
    find: filter => { calls.push(['find-references', filter]); return chain([]); },
    create: (data, options) => { calls.push(['create-category', data, options]); return Promise.resolve(data); }
  };
  const productModel = {
    countDocuments: filter => { calls.push(['count-products', filter]); return chain(0); },
    create: (data, options) => { calls.push(['create-product', data, options]); return Promise.resolve(data); }
  };
  const paymentModel = {
    findOne: filter => { calls.push(['find-payment', filter]); return chain(null); },
    create: (data, options) => { calls.push(['create-payment', data, options]); return Promise.resolve([{ ...data[0], _id: 'd'.repeat(24) }]); }
  };
  const connection = {
    transaction: async (callback, options) => {
      calls.push(['transaction', options]);
      return callback(session);
    }
  };
  const store = createMongoSubscriptionStore({ connection, subscriptionModel, restaurantModel, categoryModel, productModel, paymentModel });
  const service = createSubscriptionService({ store, mockPaymentsEnabled: true });
  const restaurantStore = createMongoRestaurantStore(restaurantModel);
  const menuStore = createMongoMenuStore({ categoryModel, productModel });
  await service.withQuota({ ownerId, resource: 'restaurants' }, async activeSession => {
    assert.equal(activeSession, session);
    await restaurantStore.create({ ownerId, name: 'Cafe' }, activeSession);
  });
  await service.withQuota({ ownerId, restaurantId, resource: 'categories' }, activeSession =>
    menuStore.categories.create(restaurantId, { name: { en: 'Cafe' } }, activeSession));
  await service.withQuota({ ownerId, restaurantId, resource: 'products' }, async activeSession => {
    await menuStore.categories.find({ restaurantId, id: restaurantId, session: activeSession });
    await menuStore.products.create(restaurantId, { categoryId: restaurantId, name: { en: 'Tea' }, priceMinor: 100 }, activeSession);
    await menuStore.findCategoryReferences({ restaurantId, ids: [restaurantId], session: activeSession });
  });
  const checkout = await service.mockCheckout(ownerId, { planCode: 'basic', idempotencyKey: 'contract-test-001' });
  assert.equal(checkout.payment.mode, 'mock');
  assert.equal(checkout.subscription.effectivePlanCode, 'basic');
  const locks = calls.filter(call => call[0] === 'write-sub' && call[2].$inc);
  assert.equal(locks.length, 4);
  for (const [, filter, update, options] of locks) {
    assert.deepEqual(filter, { ownerId });
    assert.deepEqual(update, { $inc: { revision: 1 } });
    assert.equal(options.session, session);
  }
  for (const call of calls.filter(call => call[0].startsWith('create-'))) {
    assert.ok(Array.isArray(call[1]));
    assert.equal(call[2].session, session);
  }
  const billingWrite = calls.find(call => call[0] === 'write-sub' && call[2].$set);
  assert.equal(billingWrite[3].session, session);
  assert.equal(billingWrite[2].$set.planCode, 'basic');
  const receipt = calls.find(call => call[0] === 'create-payment');
  assert.equal(receipt[2].session, session);
  assert.equal(receipt[1][0].demoAmountMinor, PLANS.basic.demoPriceMinor);
  assert.ok(calls.filter(call => call[0] === 'query-session').length >= 8);
  assert.ok(calls.some(call => call[0] === 'find-restaurant' && call[1].ownerId === ownerId && call[1].archivedAt === null));
  assert.ok(calls.some(call => call[0] === 'count-products' && call[1].restaurantId === restaurantId && call[1].archivedAt === null));
});

test('subscription and mock payment schemas have unique owner and idempotency indexes', async () => {
  assert.ok(Subscription.schema.indexes().some(([keys, options]) => keys.ownerId === 1 && options.unique));
  assert.ok(MockPayment.schema.indexes().some(([keys, options]) => keys.ownerId === 1 && keys.idempotencyKey === 1 && options.unique));
  const data = { ownerId: 'a'.repeat(24), idempotencyKey: 'mock-key-123', planCode: 'basic', demoAmountMinor: 19900,
    demoCurrency: 'TRY', periodStart: new Date(), periodEnd: new Date(Date.now() + 30 * day) };
  const mock = new MockPayment(data);
  await mock.validate();
  assert.equal(mock.mode, 'mock');
  assert.equal(mock.status, 'simulated_success');
  await assert.rejects(new MockPayment({ ...data, mode: 'real' }).validate(), error => Boolean(error.errors?.mode));
  await assert.rejects(new MockPayment({ ...data, demoAmountMinor: 1.5 }).validate(), error => Boolean(error.errors?.demoAmountMinor));
});
