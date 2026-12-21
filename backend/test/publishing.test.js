import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMenuService } from '../src/services/menu.service.js';
import { createAnalyticsService } from '../src/services/analytics.service.js';
import { memoryAnalyticsStore } from '../test-support/analytics-memory.js';
import { createPublishingService } from '../src/services/publishing.service.js';
import { createMongoPublishingStore, MAX_PUBLIC_CATEGORIES, MAX_PUBLIC_PRODUCTS } from '../src/services/publishing.store.js';
import { Restaurant } from '../src/models/index.js';
import { DEFAULT_MENU_SETTINGS } from '../src/models/menu-settings.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memoryMenuStore } from '../test-support/menu-memory.js';
import { memoryPublishingStore } from '../test-support/publishing-memory.js';

const publicMenuBaseUrl = 'https://menus.example.test';
const config = { nodeEnv: 'test', jwtAccessSecret: randomBytes(32).toString('hex'), publicMenuBaseUrl };
const password = 'long fixture Password 123!';

async function fixture(run, { failAnalytics = false } = {}) {
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: config.jwtAccessSecret, store: authStore });
  const restaurantStore = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store: restaurantStore });
  const menuStore = memoryMenuStore();
  const menuService = createMenuService({ store: menuStore });
  const store = memoryPublishingStore(restaurantStore.restaurants, menuStore.categoryRecords, menuStore.productRecords);
  const analyticsStore = memoryAnalyticsStore();
  if (failAnalytics) analyticsStore.increment = async () => { throw new Error('private database error'); };
  let now = Date.UTC(2026, 0, 5, 23, 59, 59);
  let warnings = 0;
  const analyticsService = createAnalyticsService({ store: analyticsStore, clock: () => now, warn: () => { warnings++; } });
  const publishingService = createPublishingService({ publicMenuBaseUrl, store });
  const ownerA = await authService.register({ name: 'Owner A', email: 'a@example.com', password });
  const ownerB = await authService.register({ name: 'Owner B', email: 'b@example.com', password });
  const profile = { name: 'Cafe', currency: 'TRY', defaultLocale: 'ar', enabledLocales: ['ar', 'tr'], phone: '+90 555 000 00 00' };
  const restaurantA = await restaurantService.create(ownerA.user.id, { ...profile, slug: 'cafe-a' });
  const restaurantB = await restaurantService.create(ownerB.user.id, { ...profile, slug: 'cafe-b' });

  const server = createApp({ config, authService, restaurantService, menuService, publishingService, analyticsService }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1`;
    async function ownerRequest(owner, restaurant, method, path = '', body) {
      const headers = {};
      if (owner) headers.Authorization = 'Bearer ' + owner.accessToken;
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return fetch(base + '/restaurants/' + restaurant.id + '/publishing' + path, {
        method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
    }
    const publicRequest = (slug, query = '', method = 'GET') => fetch(base + '/public/menus/' + slug + query, { method });
    const analyticsRequest = (owner, restaurant, query = '') => fetch(base + '/restaurants/' + restaurant.id + '/analytics' + query, {
      headers: owner ? { Authorization: 'Bearer ' + owner.accessToken } : {}
    });
    const createCategory = (restaurant, data = {}) => menuService.createCategory(restaurant, {
      name: { ar: 'مشروبات', tr: 'İçecekler' }, ...data
    });
    const createProduct = (restaurant, category, data = {}) => menuService.createProduct(restaurant, {
      categoryId: category.id,
      name: { ar: 'شاي', tr: 'Çay' },
      description: { ar: 'شاي ساخن', tr: 'Sıcak çay' },
      priceMinor: 2500,
      imageUrl: 'https://example.com/tea.png',
      ...data
    });
    await run({
      ownerA, ownerB, restaurantA, restaurantB, ownerRequest, publicRequest, createCategory, createProduct,
      restaurantStore, menuStore, store, menuService, publishingService, analyticsRequest,
      analyticsStore, authStore, advance: ms => { now += ms; }, warningCount: () => warnings
    });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('drafts are private; publication requires visible available products, is idempotent and can be disabled or archived', async () => {
  await fixture(async ({ ownerA, restaurantA, ownerRequest, publicRequest, createCategory, createProduct, restaurantStore }) => {
    const initial = await (await ownerRequest(ownerA, restaurantA, 'GET')).json();
    assert.equal(initial.isPublished, false);
    assert.equal(initial.publiclyAvailable, false);
    assert.equal(initial.publicUrl, publicMenuBaseUrl + '/m/cafe-a');
    assert.deepEqual(initial.settings, DEFAULT_MENU_SETTINGS);
    assert.equal((await publicRequest('cafe-a')).status, 404);
    assert.equal((await ownerRequest(ownerA, restaurantA, 'POST', '/publish', { ownerId: ownerA.user.id })).status, 400);
    const empty = await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    assert.equal(empty.status, 409);
    assert.equal((await empty.json()).error.code, 'MENU_NOT_READY');

    const category = await createCategory(restaurantA);
    await createProduct(restaurantA, category, { isAvailable: false });
    assert.equal((await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {})).status, 409);
    await createProduct(restaurantA, category);
    const published = await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    assert.equal(published.status, 200);
    const info = await published.json();
    assert.equal(info.isPublished, true);
    assert.equal(info.publiclyAvailable, true);
    assert.ok(info.publishedAt);
    const repeat = await (await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {})).json();
    assert.equal(repeat.publishedAt, info.publishedAt);
    assert.equal((await publicRequest('cafe-a')).status, 200);

    const saved = restaurantStore.restaurants.get(restaurantA.id);
    saved.status = 'inactive';
    assert.equal((await publicRequest('cafe-a')).status, 404);
    assert.equal((await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {})).status, 409);
    assert.equal((await (await ownerRequest(ownerA, restaurantA, 'GET')).json()).publiclyAvailable, false);
    saved.status = 'active';
    assert.equal((await publicRequest('cafe-a')).status, 200);
    const unpublished = await (await ownerRequest(ownerA, restaurantA, 'POST', '/unpublish', {})).json();
    assert.equal(unpublished.isPublished, false);
    assert.equal((await publicRequest('cafe-a')).status, 404);
    await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    saved.archivedAt = new Date();
    assert.equal((await publicRequest('cafe-a')).status, 404);
    assert.equal((await ownerRequest(ownerA, restaurantA, 'GET')).status, 404);
  });
});

test('owner settings are validated, scoped and partial; public data honours privacy and locale choices', async () => {
  await fixture(async ({ ownerA, ownerB, restaurantA, ownerRequest, publicRequest, createCategory, createProduct }) => {
    assert.equal((await ownerRequest(null, restaurantA, 'GET')).status, 401);
    for (const [method, path, body] of [
      ['GET', '', undefined], ['PATCH', '/settings', { template: 'classic' }],
      ['POST', '/publish', {}], ['POST', '/unpublish', {}], ['GET', '/qr', undefined]
    ]) assert.equal((await ownerRequest(ownerB, restaurantA, method, path, body)).status, 404);
    for (const payload of [
      {}, { template: '<script>' }, { fontStyle: 'untrusted.css' }, { primaryColor: 'red' },
      { logoUrl: 'javascript:alert(1)' }, { coverImageUrl: 'http://example.com/a.jpg' },
      { showPrices: 'false' }, { ownerId: ownerB.user.id }, { publishedAt: new Date() },
      { 'x.y': true }
    ]) assert.equal((await ownerRequest(ownerA, restaurantA, 'PATCH', '/settings', payload)).status, 400);

    const result = await ownerRequest(ownerA, restaurantA, 'PATCH', '/settings', {
      template: 'classic', primaryColor: '#AAFF11', fontStyle: 'serif',
      logoUrl: 'https://example.com/logo.png', showPrices: false, showProductImages: false, showDescriptions: false
    });
    assert.equal(result.status, 200);
    const settings = (await result.json()).settings;
    assert.equal(settings.primaryColor, '#aaff11');
    assert.equal(settings.accentColor, DEFAULT_MENU_SETTINGS.accentColor);
    assert.equal(settings.fontStyle, 'serif');

    const category = await createCategory(restaurantA);
    await createProduct(restaurantA, category, { name: { ar: 'شاي' } });
    await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    const translatedResponse = await publicRequest('cafe-a', '?lang=tr');
    assert.equal(translatedResponse.headers.get('cache-control'), 'no-store');
    const translated = await translatedResponse.json();
    assert.equal(translated.locale, 'tr');
    assert.equal(translated.categories[0].name, 'İçecekler');
    const product = translated.categories[0].products[0];
    assert.equal(product.name, 'شاي');
    assert.equal(product.priceMinor, null);
    assert.equal(product.imageUrl, null);
    assert.equal(product.description, null);
    assert.equal(translated.settings.logoUrl, 'https://example.com/logo.png');
    assert.equal((await (await publicRequest('cafe-a', '?lang=en')).json()).locale, 'ar');
    assert.equal((await publicRequest('cafe-a', '?lang=fr')).status, 400);
    assert.equal((await publicRequest('cafe-a', '?lang=ar&lang=tr')).status, 400);
    const publicText = JSON.stringify(translated);
    for (const privateKey of ['ownerId', 'restaurantId', 'passwordHash', 'tokenHash', '__v', 'archivedAt']) {
      assert.ok(!publicText.includes('"' + privateKey + '"'));
    }

    const patched = await (await ownerRequest(ownerA, restaurantA, 'PATCH', '/settings', { showPrices: true, logoUrl: null })).json();
    assert.equal(patched.settings.template, 'classic');
    assert.equal(patched.settings.logoUrl, null);
    assert.equal((await (await publicRequest('cafe-a')).json()).categories[0].products[0].priceMinor, 2500);
  });
});

test('public menu excludes foreign, inactive, archived and empty categories/products; optional sold-out display is safe', async () => {
  await fixture(async ({ ownerA, restaurantA, restaurantB, ownerRequest, publicRequest, createCategory, createProduct, menuStore, menuService }) => {
    const visible = await createCategory(restaurantA, { name: { en: 'Visible' }, sortOrder: 2 });
    const empty = await createCategory(restaurantA, { name: { en: 'Empty' }, sortOrder: 0 });
    const inactive = await createCategory(restaurantA, { name: { en: 'Inactive' }, isActive: false });
    const archived = await createCategory(restaurantA, { name: { en: 'Archived' } });
    const other = await createCategory(restaurantB, { name: { en: 'Other tenant' } });
    const first = await createProduct(restaurantA, visible, { name: { en: 'First' }, sortOrder: 2 });
    const second = await createProduct(restaurantA, visible, { name: { en: 'Second' }, sortOrder: 1 });
    const soldOut = await createProduct(restaurantA, visible, { name: { en: 'Sold out' }, isAvailable: false });
    const removed = await createProduct(restaurantA, visible, { name: { en: 'Removed' } });
    await menuService.archiveProduct(restaurantA, removed.id);
    await createProduct(restaurantA, inactive, { name: { en: 'Inactive product' } });
    await createProduct(restaurantA, archived, { name: { en: 'Archived category product' } });
    await menuService.archiveCategory(restaurantA, archived.id);
    const foreign = await createProduct(restaurantB, other, { name: { en: 'Foreign product' } });
    // Simulate corrupt out-of-band data: even a foreign product pointing to a
    // valid local category and vice versa may never leak into the public menu.
    menuStore.productRecords.get(foreign.id).categoryId = visible.id;
    const wrongParent = await createProduct(restaurantA, visible, { name: { en: 'Wrong parent' } });
    menuStore.productRecords.get(wrongParent.id).categoryId = other.id;

    assert.equal((await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {})).status, 200);
    const response = await (await publicRequest('cafe-a')).json();
    assert.deepEqual(response.categories.map(category => category.id), [visible.id]);
    assert.deepEqual(response.categories[0].products.map(product => product.id), [second.id, first.id]);
    assert.ok(!response.categories.some(category => category.id === empty.id));
    await ownerRequest(ownerA, restaurantA, 'PATCH', '/settings', { showUnavailableProducts: true });
    const expanded = await (await publicRequest('cafe-a')).json();
    assert.equal(expanded.categories[0].products.length, 3);
    assert.equal(expanded.categories[0].products.find(product => product.id === soldOut.id).isAvailable, false);
    assert.equal((await publicRequest('cafe-b')).status, 404);
  });
});

test('downloaded PNG decodes to stable configured public URL, even before publication', async () => {
  await fixture(async ({ ownerA, restaurantA, ownerRequest, createCategory, createProduct }) => {
    async function decode(response) {
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^image\/png/);
      assert.match(response.headers.get('content-disposition'), /cafe-a-qr\.png/);
      const png = PNG.sync.read(Buffer.from(await response.arrayBuffer()));
      assert.equal(png.width, 512);
      assert.equal(png.height, 512);
      const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
      assert.ok(decoded);
      return decoded.data;
    }
    const draftLink = await decode(await ownerRequest(ownerA, restaurantA, 'GET', '/qr'));
    assert.equal(draftLink, publicMenuBaseUrl + '/m/cafe-a');
    const category = await createCategory(restaurantA);
    await createProduct(restaurantA, category);
    await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    assert.equal(await decode(await ownerRequest(ownerA, restaurantA, 'GET', '/qr')), draftLink);
    await ownerRequest(ownerA, restaurantA, 'POST', '/unpublish', {});
    assert.equal(await decode(await ownerRequest(ownerA, restaurantA, 'GET', '/qr')), draftLink);
  });
});

test('public response capacity is bounded rather than silently truncated', async () => {
  const restaurant = {
    _id: 'a'.repeat(24), slug: 'cafe-a', name: 'Cafe', currency: 'TRY', status: 'active',
    enabledLocales: ['ar'], defaultLocale: 'ar'
  };
  const category = { _id: 'b'.repeat(24), name: { ar: 'مشروبات' }, sortOrder: 0 };
  const product = { _id: 'c'.repeat(24), categoryId: category._id, name: { ar: 'شاي' }, isAvailable: true, priceMinor: 100 };
  for (const data of [
    { categories: Array(MAX_PUBLIC_CATEGORIES + 1).fill(category), products: [] },
    { categories: [category], products: Array(MAX_PUBLIC_PRODUCTS + 1).fill(product) }
  ]) {
    const service = createPublishingService({ store: {
      findOwned: async () => restaurant,
      findPublished: async () => ({ ...restaurant, publishedAt: new Date() }),
      loadVisibleMenu: async () => data
    } });
    await assert.rejects(service.publish('owner', restaurant._id), { code: 'MENU_CAPACITY_EXCEEDED' });
    await assert.rejects(service.getPublicMenu('cafe-a'), { code: 'MENU_CAPACITY_EXCEEDED' });
  }
});

test('Mongo publishing store scopes owner mutations and filters public restaurant/categories/products', async () => {
  const calls = [];
  const ownerId = 'a'.repeat(24);
  const restaurantId = 'b'.repeat(24);
  const categoryId = 'c'.repeat(24);
  const model = (kind, result) => {
    const chain = { select: () => chain, sort: () => chain, limit: limit => { calls.push([kind, 'limit', limit]); return chain; },
      lean: () => Promise.resolve(result) };
    return {
      findOne: filter => { calls.push([kind, 'findOne', filter]); return chain; },
      findOneAndUpdate: (filter, changes, options) => { calls.push([kind, 'update', filter, changes, options]); return chain; },
      find: filter => { calls.push([kind, 'find', filter]); return chain; }
    };
  };
  const store = createMongoPublishingStore({
    restaurantModel: model('restaurant', null), categoryModel: model('category', [{ _id: categoryId }]), productModel: model('product', [])
  });
  const scope = { _id: restaurantId, ownerId, archivedAt: null };
  await store.findOwned({ restaurantId, ownerId });
  await store.updateSettings({ restaurantId, ownerId, settings: { primaryColor: '#000000' } });
  await store.publish({ restaurantId, ownerId, now: new Date() });
  await store.unpublish({ restaurantId, ownerId });
  await store.findPublished('cafe-a');
  await store.loadVisibleMenu({ restaurantId, showUnavailableProducts: false });
  assert.deepEqual(calls[0][2], scope);
  assert.deepEqual(calls[1][2], scope);
  assert.deepEqual(calls[1][3].$set, { 'menuSettings.primaryColor': '#000000' });
  assert.deepEqual(calls[2][2], { ...scope, status: 'active', platformSuspendedAt: null, publishedAt: null });
  assert.deepEqual(calls[3][2], scope);
  assert.deepEqual(calls[4][2], { slug: 'cafe-a', status: 'active', archivedAt: null, platformSuspendedAt: null, publishedAt: { $type: 'date' } });
  assert.deepEqual(calls[5][2], { restaurantId, archivedAt: null, isActive: true });
  assert.deepEqual(calls[6], ['category', 'limit', MAX_PUBLIC_CATEGORIES + 1]);
  assert.deepEqual(calls[7][2], { restaurantId, archivedAt: null, categoryId: { $in: [categoryId] }, isAvailable: true });
  assert.deepEqual(calls[8], ['product', 'limit', MAX_PUBLIC_PRODUCTS + 1]);
  assert.throws(() => store.findOwned({ restaurantId }), /Verified owner and restaurant scope/);
});

test('restaurant menu settings schema defaults and dotted update validators enforce safe fields', async () => {
  const restaurant = new Restaurant({ ownerId: 'a'.repeat(24), name: 'Cafe', slug: 'cafe-a', currency: 'TRY' });
  await restaurant.validate();
  assert.equal(restaurant.publishedAt, null);
  assert.equal(restaurant.menuSettings.template, 'modern');
  assert.equal(restaurant.menuSettings.showPrices, true);
  const good = Restaurant.findOneAndUpdate({}, { $set: { 'menuSettings.accentColor': '#abcdef' } }, { runValidators: true });
  await good.validate(good.getUpdate(), good.getOptions(), false);
  const bad = Restaurant.findOneAndUpdate({}, { $set: { 'menuSettings.accentColor': 'red' } }, { runValidators: true });
  await assert.rejects(bad.validate(bad.getUpdate(), bad.getOptions(), false), error => Boolean(error.errors?.['menuSettings.accentColor']));
});

test('analytics records effective language only for resolved GET menus, groups UTC days, and excludes private/invalid menus and HEAD', async () => {
  await fixture(async ({ ownerA, ownerB, restaurantA, restaurantB, ownerRequest, publicRequest, createCategory, createProduct,
    analyticsRequest, analyticsStore, restaurantStore, advance }) => {
    const before = await analyticsRequest(ownerA, restaurantA, '?days=2');
    assert.equal(before.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await before.json(), {
      range: { from: '2026-01-04', to: '2026-01-05', days: 2, timezone: 'UTC' },
      totalViews: 0, todayViews: 0, daily: [{ date: '2026-01-04', views: 0 }, { date: '2026-01-05', views: 0 }],
      byLocale: [{ locale: 'ar', views: 0 }, { locale: 'tr', views: 0 }, { locale: 'en', views: 0 }]
    });
    assert.equal((await publicRequest('cafe-a')).status, 404);
    assert.equal((await publicRequest('non-existent')).status, 404);
    for (const [owner, restaurant] of [[ownerA, restaurantA], [ownerB, restaurantB]]) {
      const category = await createCategory(restaurant);
      await createProduct(restaurant, category);
      assert.equal((await ownerRequest(owner, restaurant, 'POST', '/publish', {})).status, 200);
    }
    assert.equal((await publicRequest('cafe-a', '?lang=fr')).status, 400);
    assert.equal((await publicRequest('cafe-a', '?lang=tr&lang=ar')).status, 400);
    assert.equal((await publicRequest('cafe-a', '?restaurantId=' + restaurantB.id)).status, 400);
    assert.equal((await publicRequest('cafe-a', '?lang=tr', 'HEAD')).status, 200);
    assert.equal((await ownerRequest(ownerA, restaurantA, 'GET', '/qr')).status, 200);
    const visits = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      publicRequest('cafe-a', i % 2 ? '?lang=tr' : '?lang=en')));
    assert.ok(visits.every(response => response.status === 200));
    await Promise.all(visits.map(response => response.json()));
    advance(2000);
    assert.equal((await (await publicRequest('cafe-a')).json()).locale, 'ar');
    assert.equal((await (await publicRequest('cafe-b', '?lang=tr')).json()).locale, 'tr');
    assert.equal((await ownerRequest(ownerA, restaurantA, 'POST', '/unpublish', {})).status, 200);
    assert.equal((await publicRequest('cafe-a')).status, 404);
    const overview = await (await analyticsRequest(ownerA, restaurantA, '?days=3')).json();
    assert.deepEqual(overview, {
      range: { from: '2026-01-04', to: '2026-01-06', days: 3, timezone: 'UTC' },
      totalViews: 13, todayViews: 1,
      daily: [{ date: '2026-01-04', views: 0 }, { date: '2026-01-05', views: 12 }, { date: '2026-01-06', views: 1 }],
      byLocale: [{ locale: 'ar', views: 7 }, { locale: 'tr', views: 6 }, { locale: 'en', views: 0 }]
    });
    assert.equal((await (await analyticsRequest(ownerA, restaurantA, '?days=1')).json()).totalViews, 1);
    const second = await (await analyticsRequest(ownerB, restaurantB, '?days=3')).json();
    assert.equal(second.totalViews, 1);
    assert.equal(second.byLocale[1].views, 1);
    assert.equal(analyticsStore.records.size, 4);
    for (const row of analyticsStore.records.values()) {
      assert.deepEqual(Object.keys(row).sort(), ['day', 'locale', 'restaurantId', 'views']);
    }
    restaurantStore.restaurants.get(restaurantB.id).archivedAt = new Date();
    assert.equal((await publicRequest('cafe-b')).status, 404);
    assert.equal((await analyticsRequest(ownerB, restaurantB)).status, 404);
  });
});

test('analytics routes require ownership and validate a bounded day range', async () => {
  await fixture(async ({ ownerA, ownerB, restaurantA, analyticsRequest, authStore }) => {
    assert.equal((await analyticsRequest(null, restaurantA)).status, 401);
    assert.equal((await analyticsRequest(ownerB, restaurantA)).status, 404);
    assert.equal((await analyticsRequest(ownerA, { id: 'invalid' })).status, 404);
    const defaultRange = await (await analyticsRequest(ownerA, restaurantA)).json();
    assert.equal(defaultRange.daily.length, 30);
    const max = await (await analyticsRequest(ownerA, restaurantA, '?days=90')).json();
    assert.equal(max.daily.length, 90);
    for (const query of [
      '?days=0', '?days=91', '?days=1.5', '?days=01', '?days=-1', '?days=', '?days=1&days=2',
      '?days[]=3', '?ownerId=' + ownerB.user.id, '?from=2026-01-01'
    ]) assert.equal((await analyticsRequest(ownerA, restaurantA, query)).status, 400);
    authStore.users.get(ownerA.user.id).role = 'super_admin';
    assert.equal((await analyticsRequest(ownerA, restaurantA)).status, 403);
  });
});

test('analytics write failure does not break public menu or leak database errors', async () => {
  await fixture(async ({ ownerA, restaurantA, ownerRequest, createCategory, createProduct, publicRequest, warningCount }) => {
    const category = await createCategory(restaurantA);
    await createProduct(restaurantA, category);
    await ownerRequest(ownerA, restaurantA, 'POST', '/publish', {});
    for (let i = 0; i < 2; i++) {
      const response = await publicRequest('cafe-a');
      assert.equal(response.status, 200);
      const body = await response.text();
      assert.ok(body.includes('cafe-a'));
      assert.ok(!body.includes('private database error'));
    }
    assert.equal(warningCount(), 1);
  }, { failAnalytics: true });
});
