import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMenuService } from '../src/services/menu.service.js';
import { createMongoMenuStore } from '../src/services/menu.store.js';
import { Category, Product } from '../src/models/index.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memoryMenuStore } from '../test-support/menu-memory.js';
import { memorySubscriptionStore } from '../test-support/subscription-memory.js';
import { createSubscriptionService } from '../src/services/subscription.service.js';

const jwtAccessSecret = randomBytes(32).toString('hex');
const config = { nodeEnv: 'test', jwtAccessSecret };
const password = 'long fixture Password 123!';

async function fixture(run) {
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: jwtAccessSecret, store: authStore });
  const restaurantStore = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store: restaurantStore });
  const store = memoryMenuStore();
  const menuService = createMenuService({ store });
  const ownerA = await authService.register({ name: 'Owner A', email: 'a@example.com', password });
  const ownerB = await authService.register({ name: 'Owner B', email: 'b@example.com', password });
  const defaults = { name: 'Cafe', currency: 'TRY', defaultLocale: 'ar', enabledLocales: ['ar', 'tr', 'en'] };
  const restaurantA = await restaurantService.create(ownerA.user.id, { ...defaults, slug: 'cafe-a' });
  const restaurantA2 = await restaurantService.create(ownerA.user.id, { ...defaults, slug: 'cafe-a2' });
  const restaurantB = await restaurantService.create(ownerB.user.id, { ...defaults, slug: 'cafe-b' });
  const subscriptionStore = memorySubscriptionStore(restaurantStore.restaurants, store.categoryRecords, store.productRecords);
  subscriptionStore.seedPaid(ownerA.user.id);
  subscriptionStore.seedPaid(ownerB.user.id);
  const subscriptionService = createSubscriptionService({ store: subscriptionStore });
  const server = createApp({ config, authService, restaurantService, menuService, subscriptionService }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/restaurants/`;
    async function request(owner, restaurant, method, path, body) {
      const headers = {};
      if (owner) headers.Authorization = 'Bearer ' + owner.accessToken;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return fetch(base + restaurant.id + '/menu' + path, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    }
    async function createCategory(owner, restaurant, data = { name: { ar: 'مشروبات', tr: 'İçecekler' } }) {
      const result = await request(owner, restaurant, 'POST', '/categories', data);
      assert.equal(result.status, 201);
      return (await result.json()).category;
    }
    async function createProduct(owner, restaurant, category, data = {}) {
      const result = await request(owner, restaurant, 'POST', '/products', {
        categoryId: category.id, name: { ar: 'شاي', tr: 'Çay' }, priceMinor: 2500, ...data
      });
      assert.equal(result.status, 201);
      return (await result.json()).product;
    }
    await run({ ownerA, ownerB, restaurantA, restaurantA2, restaurantB, authStore,
      restaurantStore, store, request, createCategory, createProduct });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('category CRUD validates localized names and merges individual translations without losing others', async () => {
  await fixture(async ({ ownerA, restaurantA, request, createCategory, store }) => {
    for (const invalid of [
      {}, { name: {} }, { name: { ar: ' ' } }, { name: { fr: 'Boissons' } },
      { name: { ar: { $ne: 'x' } } }, { name: { ar: 'Drinks' }, sortOrder: -1 },
      { name: { ar: 'Drinks' }, isActive: 'false' }, { name: { ar: 'Drinks' }, restaurantId: restaurantA.id }
    ]) assert.equal((await request(ownerA, restaurantA, 'POST', '/categories', invalid)).status, 400);
    const category = await createCategory(ownerA, restaurantA, { name: { ar: ' مشروبات ', tr: 'İçecekler' }, sortOrder: 5 });
    assert.deepEqual(category.name, { ar: 'مشروبات', tr: 'İçecekler' });
    assert.equal(category.sortOrder, 5);
    assert.equal(store.categoryRecords.get(category.id).restaurantId, restaurantA.id);
    const route = '/categories/' + category.id;
    assert.equal((await request(ownerA, restaurantA, 'GET', route)).status, 200);

    const updated = await request(ownerA, restaurantA, 'PATCH', route, { name: { en: 'Drinks', tr: null }, isActive: false });
    assert.equal(updated.status, 200);
    const data = (await updated.json()).category;
    assert.deepEqual(data.name, { ar: 'مشروبات', en: 'Drinks' });
    assert.equal(data.isActive, false);
    assert.equal((await request(ownerA, restaurantA, 'PATCH', route, { name: { ar: null, en: null } })).status, 400);
    assert.equal((await request(ownerA, restaurantA, 'PATCH', route, { name: { tr: 'İçecekler' } })).status, 200);
    assert.equal((await request(ownerA, restaurantA, 'DELETE', route)).status, 204);
    assert.ok(store.categoryRecords.get(category.id).archivedAt);
    assert.equal((await request(ownerA, restaurantA, 'GET', route)).status, 404);
    assert.equal((await request(ownerA, restaurantA, 'PATCH', route, { isActive: true })).status, 404);
    assert.equal((await request(ownerA, restaurantA, 'DELETE', route)).status, 404);
  });
});

test('products support price minor units, translations, HTTPS image reference, category move, availability and archival', async () => {
  await fixture(async ({ ownerA, restaurantA, request, createCategory, createProduct, store }) => {
    const category = await createCategory(ownerA, restaurantA);
    const second = await createCategory(ownerA, restaurantA, { name: { en: 'Hot drinks' }, isActive: false });
    const product = await createProduct(ownerA, restaurantA, category, {
      description: { ar: 'شاي ساخن', en: 'Hot tea' },
      imageUrl: 'https://images.example.com/tea.jpg'
    });
    assert.equal(product.categoryId, category.id);
    assert.deepEqual(product.categoryName, category.name);
    assert.equal(product.categoryStatus, 'active');
    assert.equal(product.priceMinor, 2500);
    assert.equal(product.currency, 'TRY');
    assert.equal(product.imageUrl, 'https://images.example.com/tea.jpg');
    assert.equal(store.productRecords.get(product.id).restaurantId, restaurantA.id);

    const path = '/products/' + product.id;
    const updated = await request(ownerA, restaurantA, 'PATCH', path, {
      categoryId: second.id, name: { en: 'Tea' }, description: { en: null, tr: 'Sıcak çay' },
      priceMinor: 3000, isAvailable: false, imageUrl: null, sortOrder: 10
    });
    assert.equal(updated.status, 200);
    const item = (await updated.json()).product;
    assert.equal(item.categoryId, second.id);
    assert.equal(item.categoryStatus, 'inactive');
    assert.deepEqual(item.name, { ar: 'شاي', tr: 'Çay', en: 'Tea' });
    assert.deepEqual(item.description, { ar: 'شاي ساخن', tr: 'Sıcak çay' });
    assert.equal(item.priceMinor, 3000);
    assert.equal(item.isAvailable, false);
    assert.equal(item.imageUrl, null);
    assert.equal(item.sortOrder, 10);
    assert.equal((await request(ownerA, restaurantA, 'GET', path)).status, 200);
    const filtered = await (await request(ownerA, restaurantA, 'GET', '/products?isAvailable=false&categoryId=' + second.id)).json();
    assert.deepEqual(filtered.products.map(item => item.id), [product.id]);
    const cleared = await request(ownerA, restaurantA, 'PATCH', path, { description: null });
    assert.equal((await cleared.json()).product.description, null);
    assert.equal((await request(ownerA, restaurantA, 'DELETE', path)).status, 204);
    assert.equal((await request(ownerA, restaurantA, 'GET', path)).status, 404);
    assert.equal((await request(ownerA, restaurantA, 'PATCH', path, { isAvailable: true })).status, 404);
    assert.equal(store.productRecords.get(product.id).isAvailable, false);
  });
});

test('multi-tenant menu ownership: no cross-owner or same-owner cross-restaurant access or category assignment', async () => {
  await fixture(async ({ ownerA, ownerB, restaurantA, restaurantA2, restaurantB, request, createCategory, createProduct, store }) => {
    const a = await createCategory(ownerA, restaurantA);
    const a2 = await createCategory(ownerA, restaurantA2);
    const b = await createCategory(ownerB, restaurantB);
    const product = await createProduct(ownerA, restaurantA, a);

    assert.equal((await request(null, restaurantA, 'GET', '/categories')).status, 401);
    assert.equal((await request(ownerB, restaurantA, 'GET', '/products')).status, 404);
    for (const [owner, restaurant] of [[ownerA, restaurantA2], [ownerB, restaurantB]]) {
      for (const [entity, patch] of [
        ['/categories/' + a.id, { name: { en: 'Stolen' } }],
        ['/products/' + product.id, { priceMinor: 1 }]
      ]) {
        assert.equal((await request(owner, restaurant, 'GET', entity)).status, 404);
        assert.equal((await request(owner, restaurant, 'PATCH', entity, patch)).status, 404);
        assert.equal((await request(owner, restaurant, 'DELETE', entity)).status, 404);
      }
      assert.equal((await request(owner, restaurant, 'POST', '/products', {
        categoryId: a.id, name: { en: 'Wrong tenant' }, priceMinor: 100
      })).status, 404);
      const list = await (await request(owner, restaurant, 'GET', '/products')).json();
      assert.equal(list.pagination.total, 0);
    }
    for (const foreign of [a2.id, b.id]) {
      assert.equal((await request(ownerA, restaurantA, 'PATCH', '/products/' + product.id, { categoryId: foreign })).status, 404);
    }
    assert.equal(store.productRecords.get(product.id).categoryId, a.id);
    assert.equal(store.productRecords.get(product.id).priceMinor, 2500);
    assert.ok(!store.productRecords.get(product.id).archivedAt);
  });
});

test('product validation rejects negative/fractional/unsafe prices, unsafe images and unexpected fields', async () => {
  await fixture(async ({ ownerA, restaurantA, request, createCategory }) => {
    const category = await createCategory(ownerA, restaurantA);
    const data = { categoryId: category.id, name: { en: 'Tea' }, priceMinor: 100 };
    for (const invalid of [
      { priceMinor: -1 }, { priceMinor: 20.5 }, { priceMinor: '100' },
      { priceMinor: 100000000001 }, { priceMinor: null },
      { imageUrl: 'javascript:alert(1)' }, { imageUrl: 'http://example.com/tea.jpg' },
      { imageUrl: 'https://user:pass@example.com/image' }, { imageUrl: {} },
      { categoryId: { $ne: '' } }, { categoryId: 'invalid' }, { restaurantId: restaurantA.id },
      { description: { fr: 'Thé' } }, { sortOrder: -1 }, { name: { en: '' } }
    ]) assert.equal((await request(ownerA, restaurantA, 'POST', '/products', { ...data, ...invalid })).status, 400);
    const response = await request(ownerA, restaurantA, 'POST', '/products', { ...data, priceMinor: 0 });
    assert.equal(response.status, 201);
    const product = (await response.json()).product;
    assert.equal(product.priceMinor, 0);
    assert.equal((await request(ownerA, restaurantA, 'PATCH', '/products/' + product.id, { name: { en: null } })).status, 400);
  });
});

test('category archive does not destroy products: owner can recover and reassign them; sorted lists and filters stay scoped', async () => {
  await fixture(async ({ ownerA, restaurantA, request, createCategory, createProduct }) => {
    const first = await createCategory(ownerA, restaurantA, { name: { en: 'First' }, sortOrder: 10 });
    const second = await createCategory(ownerA, restaurantA, { name: { en: 'Second' }, sortOrder: 1 });
    const p1 = await createProduct(ownerA, restaurantA, first, { sortOrder: 3 });
    const p2 = await createProduct(ownerA, restaurantA, second, { sortOrder: 1 });
    const paginated = await (await request(ownerA, restaurantA, 'GET', '/categories?limit=1&page=1')).json();
    assert.deepEqual(paginated.categories.map(item => item.id), [second.id]);
    assert.equal(paginated.pagination.total, 2);
    const products = await (await request(ownerA, restaurantA, 'GET', '/products')).json();
    assert.deepEqual(products.products.map(item => item.id), [p2.id, p1.id]);
    for (const query of ['?page=0', '?limit=101', '?isAvailable=foo', '?categoryId=bad', '?restaurantId=x']) {
      assert.equal((await request(ownerA, restaurantA, 'GET', '/products' + query)).status, 400);
    }
    assert.equal((await request(ownerA, restaurantA, 'DELETE', '/categories/' + first.id)).status, 204);
    const archived = await (await request(ownerA, restaurantA, 'GET', '/products/' + p1.id)).json();
    assert.equal(archived.product.categoryStatus, 'archived');
    assert.equal((await request(ownerA, restaurantA, 'POST', '/products', {
      categoryId: first.id, name: { en: 'New' }, priceMinor: 30
    })).status, 404);
    const moved = await request(ownerA, restaurantA, 'PATCH', '/products/' + p1.id, { categoryId: second.id });
    assert.equal(moved.status, 200);
    assert.equal((await moved.json()).product.categoryStatus, 'active');
    const visibleCategories = await (await request(ownerA, restaurantA, 'GET', '/categories')).json();
    assert.deepEqual(visibleCategories.categories.map(category => category.id), [second.id]);
  });
});

test('optimistic concurrency rejects stale menu updates and archived restaurant denies all management access', async () => {
  await fixture(async ({ ownerA, restaurantA, request, createCategory, createProduct, store, restaurantStore }) => {
    const category = await createCategory(ownerA, restaurantA);
    const product = await createProduct(ownerA, restaurantA, category);
    const update = store.products.update;
    store.products.update = args => {
      store.productRecords.get(args.id).__v++;
      return update(args);
    };
    const conflict = await request(ownerA, restaurantA, 'PATCH', '/products/' + product.id, { priceMinor: 10 });
    assert.equal(conflict.status, 409);
    assert.equal((await conflict.json()).error.code, 'PRODUCT_CHANGED');
    assert.equal(store.productRecords.get(product.id).priceMinor, 2500);

    restaurantStore.restaurants.get(restaurantA.id).archivedAt = new Date();
    assert.equal((await request(ownerA, restaurantA, 'GET', '/categories')).status, 404);
    assert.equal((await request(ownerA, restaurantA, 'GET', '/products/' + product.id)).status, 404);
  });
});

test('Mongo menu repositories include tenant in all reads, lists, writes and category reference lookups', async () => {
  const calls = [];
  function model(kind) {
    const chain = { lean: () => Promise.resolve(null), select: () => chain, sort: () => chain, skip: () => chain, limit: () => chain };
    return {
      create: data => { calls.push([kind, 'create', data]); return Promise.resolve(null); },
      find: filter => { calls.push([kind, 'find', filter]); return chain; },
      countDocuments: filter => { calls.push([kind, 'count', filter]); return Promise.resolve(0); },
      findOne: filter => { calls.push([kind, 'findOne', filter]); return chain; },
      findOneAndUpdate: (filter, changes, options) => { calls.push([kind, 'update', filter, changes, options]); return chain; }
    };
  }
  const restaurantId = randomBytes(12).toString('hex');
  const id = randomBytes(12).toString('hex');
  const store = createMongoMenuStore({ categoryModel: model('category'), productModel: model('product') });
  for (const collection of [store.categories, store.products]) {
    await collection.create(restaurantId, { name: { en: 'Test' }, restaurantId: randomBytes(12).toString('hex') });
    await collection.list({ restaurantId, page: 1, limit: 20 });
    await collection.find({ restaurantId, id });
    await collection.update({ restaurantId, id, version: 0, patch: { sortOrder: 1 } });
    await collection.archive({ restaurantId, id, now: new Date() });
    assert.throws(() => collection.find({ id }), /Verified restaurant tenant scope/);
  }
  await store.findCategoryReferences({ restaurantId, ids: [id] });
  assert.equal(calls.length, 13);
  for (const [kind, operation, filter, changes, options] of calls.slice(0, -1)) {
    assert.equal(filter.restaurantId, restaurantId, kind + ' ' + operation + ' must be scoped');
    assert.equal(filter.archivedAt, null);
    if (operation === 'update') {
      assert.equal(options.runValidators, true);
      assert.equal(changes.$inc.__v, 1);
    }
  }
  assert.deepEqual(calls.at(-1), ['category', 'find', { restaurantId, _id: { $in: [id] } }]);
});

test('models validate localized update payloads and HTTPS images; indexes include archival and tenant key', async () => {
  const restaurantId = randomBytes(12).toString('hex');
  const categoryId = randomBytes(12).toString('hex');
  const data = { restaurantId, categoryId, name: { en: 'Tea' }, priceMinor: 100 };
  await new Product({ ...data, imageUrl: 'https://example.com/tea.jpg' }).validate();
  await assert.rejects(new Product({ ...data, imageUrl: 'data:image/png,abc' }).validate(), error => Boolean(error.errors?.imageUrl));
  for (const model of [Category, Product]) {
    assert.equal(model.schema.path('restaurantId').options.immutable, true);
    assert.ok(model.schema.indexes().some(([keys]) => keys.restaurantId === 1 && keys.archivedAt === 1 && keys.sortOrder === 1));
    const good = model.findOneAndUpdate({}, { $set: { name: { en: 'Coffee' } } }, { runValidators: true });
    await good.validate(good.getUpdate(), good.getOptions(), false);
    const bad = model.findOneAndUpdate({}, { $set: { name: {} } }, { runValidators: true });
    await assert.rejects(bad.validate(bad.getUpdate(), bad.getOptions(), false), error => Boolean(error.errors?.name));
  }
});
