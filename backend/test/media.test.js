import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMenuService } from '../src/services/menu.service.js';
import { createPublishingService } from '../src/services/publishing.service.js';
import { createAnalyticsService } from '../src/services/analytics.service.js';
import { createMediaService } from '../src/services/media.service.js';
import { createMongoMediaStore } from '../src/services/media.store.js';
import { normalizeImage } from '../src/utils/normalize-image.js';
import { MediaAsset, Product, Restaurant, models } from '../src/models/index.js';
import { MAX_IMAGE_BYTES, MAX_UPLOAD_BYTES } from '../src/config/media.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memoryMenuStore } from '../test-support/menu-memory.js';
import { memoryPublishingStore } from '../test-support/publishing-memory.js';
import { memoryAnalyticsStore } from '../test-support/analytics-memory.js';
import { memoryMediaStore } from '../test-support/media-memory.js';

const picture = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#694831' } })
  .withMetadata({ orientation: 6 }).jpeg().toBuffer();
const oid = 'a'.repeat(24);
const config = { nodeEnv: 'test', jwtAccessSecret: randomBytes(32).toString('hex') };

async function fixture(run, limits = {}) {
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: config.jwtAccessSecret, store: authStore });
  const restaurants = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store: restaurants });
  const menu = memoryMenuStore();
  const menuService = createMenuService({ store: menu });
  const publishingService = createPublishingService({
    store: memoryPublishingStore(restaurants.restaurants, menu.categoryRecords, menu.productRecords)
  });
  const analyticsService = createAnalyticsService({ store: memoryAnalyticsStore() });
  const store = memoryMediaStore(restaurants.restaurants, menu.categoryRecords, menu.productRecords);
  const mediaService = createMediaService({ store, ...limits });
  const password = 'long test Password 123!';
  const a = await authService.register({ name: 'Owner A', email: 'a@example.com', password });
  const b = await authService.register({ name: 'Owner B', email: 'b@example.com', password });
  async function setup(owner, slug) {
    const restaurant = await restaurantService.create(owner.user.id, { name: 'Cafe', slug, currency: 'TRY' });
    const category = await menuService.createCategory(restaurant, { name: { ar: 'طعام' } });
    const product = await menuService.createProduct(restaurant, { categoryId: category.id, name: { ar: 'حلوى' }, priceMinor: 200 });
    return { restaurant, category, product, root: '/api/v1/restaurants/' + restaurant.id };
  }
  const A = await setup(a, 'cafe-a'), B = await setup(b, 'cafe-b');
  const server = createApp({ config, authService, restaurantService, menuService, publishingService, analyticsService, mediaService })
    .listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const origin = 'http://127.0.0.1:' + server.address().port;
    function call(owner, method, path, body, contentType = 'application/json', extra = {}) {
      return fetch(origin + path, { method, headers: {
        ...(owner ? { Authorization: 'Bearer ' + owner.accessToken } : {}),
        ...(body !== undefined ? { 'Content-Type': contentType } : {}), ...extra
      }, ...(body === undefined ? {} : { body: contentType === 'application/json' ? JSON.stringify(body) : body }) });
    }
    const upload = (owner, root, suffix, data = picture, type = 'image/jpeg') => call(owner, 'PUT', root + '/media/' + suffix, data, type);
    const publish = (owner, root) => call(owner, 'POST', root + '/publishing/publish', {});
    const json = async response => (await response).json();
    const read = (owner, path) => call(owner, 'GET', path);
    async function image(owner, root, suffix) {
      const response = await upload(owner, root, suffix);
      assert.equal(response.status, 201);
      return (await response.json()).image;
    }
    await run({ a, b, A, B, call, upload, publish, image, json, read, store, restaurants, menu, authStore });
  } finally { await new Promise(resolve => server.close(resolve)); }
}

test('managed logo, cover and product images attach, remain private until published, and follow public visibility', async () => {
  await fixture(async ({ a, A, call, publish, image, json, read, restaurants }) => {
    const logo = await image(a, A.root, 'logo');
    const cover = await image(a, A.root, 'cover');
    const product = await image(a, A.root, 'products/' + A.product.id);
    assert.equal(logo.contentType, 'image/webp');
    assert.ok(logo.height <= 512);
    for (const item of [logo, cover, product]) {
      assert.ok(item.byteLength <= MAX_IMAGE_BYTES);
      assert.equal((await read(null, item.imageUrl)).status, 404);
      const preview = await read(a, item.previewUrl);
      assert.equal(preview.status, 200);
      assert.equal(preview.headers.get('content-type'), 'image/webp');
      assert.equal(preview.headers.get('cache-control'), 'no-store');
      const decoded = await sharp(Buffer.from(await preview.arrayBuffer())).metadata();
      assert.equal(decoded.format, 'webp');
      assert.equal(decoded.exif, undefined);
      assert.equal(decoded.width, item.width);
      assert.equal(decoded.height, item.height);
    }
    assert.equal((await publish(a, A.root)).status, 200);
    const publicMenu = await json(read(null, '/api/v1/public/menus/cafe-a'));
    assert.equal(publicMenu.settings.logoUrl, logo.imageUrl);
    assert.equal(publicMenu.settings.coverImageUrl, cover.imageUrl);
    assert.equal(publicMenu.categories[0].products[0].imageUrl, product.imageUrl);
    for (const item of [logo, cover, product]) {
      const response = await read(null, item.imageUrl);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cross-origin-resource-policy'), 'cross-origin');
      await response.arrayBuffer();
    }
    const list = await json(read(a, '/api/v1/media'));
    assert.equal(list.total, 3);
    assert.equal(list.usage.bytes, logo.byteLength + cover.byteLength + product.byteLength);
    for (const row of list.images) {
      assert.ok(!Object.hasOwn(row, 'data') && !Object.hasOwn(row, 'ownerId'));
    }
    const settings = A.root + '/publishing/settings';
    assert.equal((await call(a, 'PATCH', settings, { showProductImages: false })).status, 200);
    assert.equal((await read(null, product.imageUrl)).status, 404);
    assert.equal((await call(a, 'PATCH', settings, { showProductImages: true })).status, 200);
    const productPath = A.root + '/menu/products/' + A.product.id;
    assert.equal((await call(a, 'PATCH', productPath, { isAvailable: false })).status, 200);
    assert.equal((await read(null, product.imageUrl)).status, 404);
    assert.equal((await call(a, 'PATCH', settings, { showUnavailableProducts: true })).status, 200);
    assert.equal((await read(null, product.imageUrl)).status, 200);
    assert.equal((await call(a, 'DELETE', A.root + '/menu/categories/' + A.category.id)).status, 204);
    assert.equal((await read(null, product.imageUrl)).status, 404);
    assert.equal((await call(a, 'POST', A.root + '/publishing/unpublish', {})).status, 200);
    assert.equal((await read(null, logo.imageUrl)).status, 404);
    assert.equal((await read(a, logo.previewUrl)).status, 200);
    restaurants.restaurants.get(A.restaurant.id).archivedAt = new Date();
    assert.equal((await call(a, 'DELETE', logo.previewUrl)).status, 204);
    assert.equal((await read(a, logo.previewUrl)).status, 404);
  });
});

test('ownership and external URL validation prevent attaching or reading another tenant private image', async () => {
  await fixture(async ({ a, b, A, B, call, image, upload, read, json, authStore }) => {
    const item = await image(a, A.root, 'products/' + A.product.id);
    assert.equal((await upload(null, A.root, 'logo')).status, 401);
    assert.equal((await upload(b, A.root, 'logo')).status, 404);
    assert.equal((await upload(b, B.root, 'products/' + A.product.id)).status, 404);
    assert.equal((await read(null, item.previewUrl)).status, 401);
    assert.equal((await read(b, item.previewUrl)).status, 404);
    assert.equal((await call(b, 'DELETE', item.previewUrl)).status, 404);
    assert.equal((await json(read(b, '/api/v1/media'))).total, 0);
    for (const value of [item.imageUrl, 'https://other.test' + item.imageUrl, 'data:image/webp;base64,test']) {
      assert.equal((await call(b, 'PATCH', B.root + '/menu/products/' + B.product.id, { imageUrl: value })).status, 400);
      assert.equal((await call(b, 'PATCH', B.root + '/publishing/settings', { logoUrl: value })).status, 400);
    }
    assert.equal((await read(a, '/api/v1/media?limit=101')).status, 400);
    assert.equal((await read(a, '/api/v1/media?ownerId=' + b.user.id)).status, 400);
    assert.equal((await read(a, '/api/v1/media?limit=1')).status, 200);
    authStore.users.get(a.user.id).role = 'super_admin';
    assert.equal((await read(a, item.previewUrl)).status, 403);
  });
});

test('replacement is atomic, deletion clears only its own reference, and external updates hide retained assets', async () => {
  await fixture(async ({ a, A, call, image, publish, read, json, store }) => {
    const first = await image(a, A.root, 'logo');
    const second = await image(a, A.root, 'logo');
    assert.notEqual(first.id, second.id);
    assert.equal((await read(a, first.previewUrl)).status, 404);
    assert.equal((await json(read(a, '/api/v1/media'))).total, 1);
    assert.equal((await publish(a, A.root)).status, 200);
    assert.equal((await read(null, second.imageUrl)).status, 200);
    assert.equal((await call(a, 'PATCH', A.root + '/publishing/settings', { logoUrl: 'https://example.test/logo.png' })).status, 200);
    assert.equal((await read(null, second.imageUrl)).status, 404);
    assert.equal((await call(a, 'DELETE', second.previewUrl)).status, 204);
    assert.equal((await json(read(a, A.root + '/publishing'))).settings.logoUrl, 'https://example.test/logo.png');
    const third = await image(a, A.root, 'cover');
    const attach = store.attach;
    store.attach = async () => false;
    assert.equal((await call(a, 'PUT', A.root + '/media/cover', picture, 'image/jpeg')).status, 404);
    store.attach = attach;
    assert.equal((await read(a, third.previewUrl)).status, 200);
    assert.equal((await json(read(a, A.root + '/publishing'))).settings.coverImageUrl, third.imageUrl);
    assert.equal((await call(a, 'DELETE', third.previewUrl)).status, 204);
    assert.equal((await json(read(a, A.root + '/publishing'))).settings.coverImageUrl, null);
    assert.equal((await json(read(a, '/api/v1/media'))).total, 0);
  });
});

test('concurrent uploads cannot exceed owner quota; replacing or deleting frees quota', async () => {
  await fixture(async ({ a, b, A, B, upload, read, json, call }) => {
    const responses = await Promise.all([upload(a, A.root, 'logo'), upload(a, A.root, 'cover')]);
    assert.deepEqual(responses.map(res => res.status).sort(), [201, 409]);
    const item = (await responses.find(res => res.status === 201).json()).image;
    assert.equal((await json(read(a, '/api/v1/media'))).total, 1);
    const replacement = await upload(a, A.root, item.kind);
    assert.equal(replacement.status, 201);
    const newer = (await replacement.json()).image;
    assert.equal((await upload(b, B.root, 'logo')).status, 201);
    assert.equal((await call(a, 'DELETE', newer.previewUrl)).status, 204);
    assert.equal((await upload(a, A.root, item.kind === 'logo' ? 'cover' : 'logo')).status, 201);
  }, { maxImages: 1 });
  await fixture(async ({ a, A, upload, json, read }) => {
    const fail = await upload(a, A.root, 'logo');
    assert.equal(fail.status, 409);
    assert.equal((await fail.json()).error.code, 'MEDIA_LIMIT_REACHED');
    assert.equal((await json(read(a, '/api/v1/media'))).total, 0);
  }, { maxBytes: 1 });
});

test('upload rejects spoofed, corrupt, compressed, unsupported and oversized bodies', async () => {
  await fixture(async ({ a, A, call, upload, read, json }) => {
    assert.equal((await upload(a, A.root, 'logo', picture, 'image/png')).status, 400);
    assert.equal((await upload(a, A.root, 'logo', Buffer.from([255,216,255]), 'image/jpeg')).status, 400);
    assert.equal((await upload(a, A.root, 'logo', Buffer.from('<svg/>'), 'image/svg+xml')).status, 415);
    assert.equal((await upload(a, A.root, 'logo', Buffer.alloc(MAX_UPLOAD_BYTES + 1), 'image/png')).status, 413);
    assert.equal((await call(a, 'PUT', A.root + '/media/logo', picture, 'image/jpeg', { 'Content-Encoding': 'gzip' })).status, 415);
    assert.equal((await json(read(a, '/api/v1/media'))).total, 0);
  });
  const png = await sharp({ create: { width: 4000, height: 4000, channels: 3, background: 'white' } }).png().toBuffer();
  await assert.rejects(normalizeImage(png, 'image/png', 'cover'), { code: 'INVALID_IMAGE' });
  const png2 = await sharp({ create: { width: 200, height: 100, channels: 4, background: '#22334488' } }).png().toBuffer();
  const decoded = await normalizeImage(png2, 'image/png', 'logo');
  assert.equal((await sharp(decoded.data).metadata()).hasAlpha, true);
  const webp = await normalizeImage(decoded.data, 'image/webp', 'cover');
  assert.equal(webp.contentType, 'image/webp');
});

test('media schema validates sizes and indexes, hides binary, and accepts only server-generated managed paths', async () => {
  const img = await normalizeImage(picture, 'image/jpeg', 'logo');
  const valid = { ownerId: oid, restaurantId: oid, targetId: oid, kind: 'logo', ...img };
  await new MediaAsset(valid).validate();
  await assert.rejects(new MediaAsset({ ...valid, byteLength: img.byteLength + 1 }).validate());
  await assert.rejects(new MediaAsset({ ...valid, contentType: 'image/svg+xml' }).validate());
  assert.equal(MediaAsset.schema.path('data').options.select, false);
  assert.ok(models.includes(MediaAsset));
  assert.ok(MediaAsset.schema.indexes().some(([key, options]) => key.restaurantId === 1 && key.kind === 1 && key.targetId === 1 && options.unique));
  const url = '/api/v1/public/media/' + oid;
  await new Product({ restaurantId: oid, categoryId: oid, name: { en: 'Tea' }, priceMinor: 1, imageUrl: url }).validate();
  await new Restaurant({ ownerId: oid, name: 'Cafe', slug: 'cafe', currency: 'TRY', menuSettings: { logoUrl: url } }).validate();
  await assert.rejects(new Product({ restaurantId: oid, categoryId: oid, name: { en: 'Tea' }, priceMinor: 1, imageUrl: '/evil' }).validate());
});

test('Mongo media repository scopes updates/deletes and shares transaction session', async () => {
  const session = { transaction: true }, ownerId = 'a'.repeat(24), restaurantId = 'b'.repeat(24), targetId = 'c'.repeat(24), assetId = 'd'.repeat(24);
  const slot = { ownerId, restaurantId, targetId, kind: 'product' };
  const calls = [];
  const model = {
    findOne(filter) { calls.push(['find', filter]); return { select() { return this; }, session(value) { calls.push(['session', value]); return this; },
      lean: async () => ({ _id: assetId }) }; },
    async updateOne(filter, patch, options) { calls.push(['update', filter, patch, options]); return { matchedCount: 1 }; },
    async deleteOne(filter, options) { calls.push(['delete', filter, options]); return { deletedCount: 1 }; },
    async create(data, options) { calls.push(['create', data, options]); return data; },
    aggregate(pipeline) { calls.push(['aggregate', pipeline]); return { session(value) { calls.push(['session', value]); return Promise.resolve([{ bytes: 5, count: 1 }]); } }; }
  };
  const store = createMongoMediaStore({ mediaModel: model, restaurantModel: model, productModel: model, categoryModel: model,
    subscriptionStore: { runOwnerTransaction: async (owner, cb) => { assert.equal(owner, ownerId); return cb({ session }); } } });
  await store.transaction(ownerId, async s => {
    assert.equal(s, session);
    await store.findOwnedRestaurant({ ...slot, session: s });
    await store.findTarget(slot, s);
    await store.findSlot(slot, s);
    assert.deepEqual(await store.usage(ownerId, s), { bytes: 5, count: 1 });
    await store.remove(ownerId, assetId, s);
    await store.create({ ...slot, _id: assetId }, s);
    await store.attach(slot, '/api/v1/public/media/' + assetId, s);
    await store.detach({ ...slot, _id: assetId }, s);
  });
  const updates = calls.filter(call => call[0] === 'update');
  assert.deepEqual(updates[0][1], { _id: targetId, restaurantId, archivedAt: null });
  assert.equal(updates[0][2].$set.imageUrl, '/api/v1/public/media/' + assetId);
  assert.deepEqual(updates[1][1], { _id: targetId, restaurantId, imageUrl: '/api/v1/public/media/' + assetId });
  assert.equal(updates[1][2].$set.imageUrl, null);
  for (const update of updates) assert.equal(update[3].session, session);
  assert.deepEqual(calls.find(c => c[0] === 'delete')[1], { _id: assetId, ownerId });
  assert.equal(calls.find(c => c[0] === 'create')[2].session, session);
  assert.equal(calls.find(c => c[0] === 'aggregate')[1][0].$match.ownerId.toHexString(), ownerId);
  assert.ok(calls.filter(c => c[0] === 'session').every(c => c[1] === session));
});

test('actual Mongoose product and restaurant update casting accepts managed attachments with validators', async () => {
  const originalProduct = Product.collection.updateOne;
  const originalRestaurant = Restaurant.collection.updateOne;
  const ownerId = 'a'.repeat(24), restaurantId = 'b'.repeat(24), targetId = 'c'.repeat(24);
  const path = '/api/v1/public/media/' + 'd'.repeat(24);
  const calls = [];
  Product.collection.updateOne = async (...args) => { calls.push(args); return { matchedCount: 1 }; };
  Restaurant.collection.updateOne = async (...args) => { calls.push(args); return { matchedCount: 1 }; };
  try {
    const store = createMongoMediaStore();
    assert.equal(await store.attach({ ownerId, restaurantId, targetId, kind: 'product' }, path, null), true);
    assert.equal(await store.attach({ ownerId, restaurantId, targetId: restaurantId, kind: 'logo' }, path, null), true);
    assert.equal(calls[0][0].restaurantId.toHexString(), restaurantId);
    assert.equal(calls[0][1].$set.imageUrl, path);
    assert.equal(calls[1][0].ownerId.toHexString(), ownerId);
    assert.equal(calls[1][1].$set['menuSettings.logoUrl'], path);
  } finally {
    Product.collection.updateOne = originalProduct;
    Restaurant.collection.updateOne = originalRestaurant;
  }
});

test('Mongo public image lookup requires current attachment and same-tenant published visible records before binary read', async () => {
  const ownerId = 'a'.repeat(24), restaurantId = 'b'.repeat(24), targetId = 'c'.repeat(24), assetId = 'd'.repeat(24), categoryId = 'e'.repeat(24);
  const path = '/api/v1/public/media/' + assetId;
  const asset = { ownerId, restaurantId, targetId, kind: 'product', _id: assetId };
  const calls = [];
  let settings = { showProductImages: true, showUnavailableProducts: false };
  const chain = value => ({ select() { return this; }, lean: async () => value });
  const store = createMongoMediaStore({
    restaurantModel: { findOne(filter) { calls.push(['restaurant', filter]); return chain({ menuSettings: settings }); } },
    userModel: { exists: async () => ({ _id: ownerId }) },
    productModel: { findOne(filter) { calls.push(['product', filter]); return chain({ categoryId }); } },
    categoryModel: { exists(filter) { calls.push(['category', filter]); return Promise.resolve({ _id: categoryId }); } },
    mediaModel: { findOne(filter) { calls.push(['media', filter]); return { select: async () => ({ data: Buffer.from('bytes') }) }; } }
  });
  assert.equal(await store.isPublic(asset), true);
  assert.deepEqual(calls[0][1], { _id: restaurantId, ownerId, archivedAt: null, status: 'active', platformSuspendedAt: null, publishedAt: { $type: 'date' } });
  assert.deepEqual(calls[1][1], { _id: targetId, restaurantId, archivedAt: null, imageUrl: path, isAvailable: true });
  assert.deepEqual(calls[2][1], { _id: categoryId, restaurantId, archivedAt: null, isActive: true });
  assert.deepEqual(await store.readBytes(asset), Buffer.from('bytes'));
  assert.deepEqual(calls[3][1], { _id: assetId, ownerId, restaurantId });
  settings = { showProductImages: false };
  assert.equal(await store.isPublic(asset), false);
  assert.equal(calls.length, 5);
  settings = { logoUrl: path };
  assert.equal(await store.isPublic({ ...asset, kind: 'logo', targetId: restaurantId }), true);
  settings = { logoUrl: 'https://example.test/logo.jpg' };
  assert.equal(await store.isPublic({ ...asset, kind: 'logo', targetId: restaurantId }), false);
});
