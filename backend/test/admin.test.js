import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createRestaurantService } from '../src/services/restaurant.service.js';
import { createMenuService } from '../src/services/menu.service.js';
import { createPublishingService } from '../src/services/publishing.service.js';
import { createMongoPublishingStore } from '../src/services/publishing.store.js';
import { createMediaService } from '../src/services/media.service.js';
import { createMongoMediaStore } from '../src/services/media.store.js';
import { createAnalyticsService } from '../src/services/analytics.service.js';
import { createSubscriptionService } from '../src/services/subscription.service.js';
import { createAdminService } from '../src/services/admin.service.js';
import { createMongoAdminStore } from '../src/services/admin.store.js';
import { provisionAdmin } from '../src/services/admin-provision.service.js';
import { verifyPassword } from '../src/utils/password.js';
import { AdminAudit, models, Subscription, Restaurant } from '../src/models/index.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';
import { memoryRestaurantStore } from '../test-support/restaurant-memory.js';
import { memoryMenuStore } from '../test-support/menu-memory.js';
import { memoryPublishingStore } from '../test-support/publishing-memory.js';
import { memorySubscriptionStore } from '../test-support/subscription-memory.js';
import { memoryMediaStore } from '../test-support/media-memory.js';
import { memoryAnalyticsStore } from '../test-support/analytics-memory.js';
import { memoryAdminStore } from '../test-support/admin-memory.js';

const password = 'long separate Admin Test Password!';
const config = { nodeEnv: 'test', jwtAccessSecret: randomBytes(32).toString('hex'), mockPaymentsEnabled: false };
const day = 86400000;
const png = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#aabbcc' } }).png().toBuffer();

async function fixture(run) {
  let now = Date.now();
  const authStore = memoryAuthStore();
  const authService = createAuthService({ secret: config.jwtAccessSecret, store: authStore, clock: () => now });
  const restaurants = memoryRestaurantStore();
  const restaurantService = createRestaurantService({ store: restaurants });
  const menu = memoryMenuStore();
  const menuService = createMenuService({ store: menu });
  const publishingService = createPublishingService({ store: memoryPublishingStore(restaurants.restaurants, menu.categoryRecords, menu.productRecords, authStore.users) });
  const subscriptionStore = memorySubscriptionStore(restaurants.restaurants, menu.categoryRecords, menu.productRecords);
  const subscriptionService = createSubscriptionService({ store: subscriptionStore, clock: () => now, mockPaymentsEnabled: false });
  const mediaService = createMediaService({ store: memoryMediaStore(restaurants.restaurants, menu.categoryRecords, menu.productRecords, authStore.users) });
  const analyticsService = createAnalyticsService({ store: memoryAnalyticsStore() });
  const store = memoryAdminStore(authStore, restaurants.restaurants, subscriptionStore);
  const adminService = createAdminService({ store, clock: () => now });
  const a = await authService.register({ name: 'Owner A', email: 'a@example.test', password });
  const b = await authService.register({ name: 'Owner B', email: 'b@example.test', password });
  const adminUser = await provisionAdmin({ name: 'Administrator', email: 'admin@example.test', password }, { store: authStore });
  const admin = await authService.login({ email: adminUser.email, password });
  async function setup(owner, slug) {
    const restaurant = await restaurantService.create(owner.user.id, { name: 'Cafe ' + slug, slug, currency: 'TRY' });
    const category = await menuService.createCategory(restaurant, { name: { en: 'Menu' } });
    await menuService.createProduct(restaurant, { categoryId: category.id, name: { en: 'Tea' }, priceMinor: 250 });
    const image = await mediaService.upload(owner.user.id, restaurant.id, 'logo', restaurant.id, png, 'image/png');
    await publishingService.publish(owner.user.id, restaurant.id);
    return { restaurant, image, root: '/restaurants/' + restaurant.id, publicPath: '/public/menus/' + slug };
  }
  const A = await setup(a, 'cafe-a'), B = await setup(b, 'cafe-b');
  const server = createApp({ config, authService, restaurantService, menuService, publishingService, subscriptionService, mediaService, analyticsService, adminService })
    .listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
    const base = 'http://127.0.0.1:' + server.address().port + '/api/v1';
    function call(owner, method, path, body) {
      return fetch(base + path, { method, headers: {
        ...(owner ? { Authorization: 'Bearer ' + owner.accessToken } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
      }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    }
    const json = async response => (await response).json();
    const read = (owner, path) => call(owner, 'GET', path);
    const adminOwner = owner => '/admin/owners/' + owner.user.id;
    const setStatus = (owner, status) => call(admin, 'PATCH', adminOwner(owner) + '/status', { status, reason: 'Account review' });
    const moderation = (shop, suspended) => call(admin, 'PATCH', '/admin' + shop.root + '/moderation', { suspended, reason: 'Menu review' });
    const plan = (owner, planCode, days) => call(admin, 'PATCH', adminOwner(owner) + '/subscription', { planCode, days, reason: 'Manual entitlement' });
    await run({ admin, a, b, A, B, adminUser, authStore, authService, store, restaurants, subscriptionStore,
      call, read, json, setStatus, moderation, plan, adminOwner, advance: ms => { now += ms; } });
  } finally { await new Promise(resolve => server.close(resolve)); }
}

test('only current super admins can access administration and safe paginated customer/restaurant views', async () => {
  await fixture(async ({ admin, a, A, b, adminOwner, call, read, json, authStore }) => {
    assert.equal((await read(null, '/admin/overview')).status, 401);
    assert.equal((await read(a, '/admin/overview')).status, 403);
    assert.equal((await call(a, 'PATCH', adminOwner(b) + '/status', { status: 'inactive', reason: 'attack' })).status, 403);
    assert.equal((await call(null, 'POST', '/auth/register', { name: 'Attempt', email: 'x@example.test', password, role: 'super_admin' })).status, 400);
    const response = await read(admin, '/admin/owners?limit=1&search=Owner');
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.equal(body.owners.length, 1);
    assert.equal(body.pagination.total, 2);
    for (const forbidden of ['passwordHash', 'tokenHash', 'usedTokenHashes', '__v', 'revision']) assert.ok(!JSON.stringify(body).includes(forbidden));
    assert.equal((await json(read(admin, '/admin/owners?search=.*'))).pagination.total, 0);
    const detail = await json(read(admin, adminOwner(a)));
    assert.equal(detail.owner.id, a.user.id);
    assert.equal(detail.owner.subscription.effectivePlanCode, 'free');
    assert.equal(detail.restaurantCount, 1);
    assert.equal((await read(admin, adminOwner(admin))).status, 404);
    assert.equal((await read(admin, '/admin/owners/invalid')).status, 404);
    const shops = await json(read(admin, '/admin/restaurants?ownerId=' + a.user.id));
    assert.equal(shops.pagination.total, 1);
    assert.equal(shops.restaurants[0].id, A.restaurant.id);
    const overview = await json(read(admin, '/admin/overview'));
    assert.deepEqual(overview.owners, { total: 2, active: 2, inactive: 0 });
    assert.equal(overview.restaurants.markedPublished, 2);
    for (const path of ['/admin/owners?role=super_admin', '/admin/owners?limit=101', '/admin/owners?status=bad',
      '/admin/restaurants?ownerId=invalid', '/admin/restaurants?archived=maybe', '/admin/audit?targetId=bad',
      '/admin/owners?search=a&search=b']) assert.equal((await read(admin, path)).status, 400);
    authStore.users.get(admin.user.id).role = 'owner';
    assert.equal((await read(admin, '/admin/overview')).status, 403);
  });
});

test('owner suspension revokes sessions, hides public menus and media, and reactivation does not revive old tokens', async () => {
  await fixture(async ({ admin, a, b, A, B, setStatus, read, json, authService, authStore, adminOwner, call }) => {
    const extra = await authService.login({ email: a.user.email, password });
    assert.equal((await read(null, A.publicPath)).status, 200);
    assert.equal((await read(null, '/public/media/' + A.image.id)).status, 200);
    const disabled = await json(setStatus(a, 'inactive'));
    assert.equal(disabled.owner.status, 'inactive');
    assert.equal(disabled.changed, true);
    assert.ok(disabled.auditId);
    assert.ok([...authStore.sessions.values()].filter(s => s.userId === a.user.id).every(s => s.revokedAt));
    assert.equal((await read(a, '/auth/me')).status, 401);
    assert.equal((await read(extra, '/auth/me')).status, 401);
    await assert.rejects(authService.refresh(a.refreshToken), { status: 401 });
    await assert.rejects(authService.login({ email: a.user.email, password }), { status: 401 });
    assert.equal((await read(null, A.publicPath)).status, 404);
    assert.equal((await read(null, '/public/media/' + A.image.id)).status, 404);
    assert.equal((await read(null, B.publicPath)).status, 200);
    assert.equal((await read(b, '/auth/me')).status, 200);
    assert.equal((await json(setStatus(a, 'inactive'))).changed, false);
    assert.equal((await json(setStatus(a, 'active'))).owner.status, 'active');
    assert.equal((await read(a, '/auth/me')).status, 401);
    await assert.rejects(authService.refresh(extra.refreshToken), { status: 401 });
    assert.equal((await read(null, A.publicPath)).status, 200);
    assert.equal((await read(null, '/public/media/' + A.image.id)).status, 200);
    const fresh = await authService.login({ email: a.user.email, password });
    assert.equal((await read(fresh, '/auth/me')).status, 200);
    const audit = await json(read(admin, '/admin/audit?targetId=' + a.user.id));
    assert.equal(audit.events.length, 2);
    assert.equal(audit.events[0].actorId, admin.user.id);
    assert.deepEqual(audit.events[1].before, { status: 'active' });
    assert.deepEqual(audit.events[1].after, { status: 'inactive' });
    assert.equal((await call(admin, 'PATCH', adminOwner(admin) + '/status', { status: 'inactive', reason: 'invalid target' })).status, 404);
  });
});

test('restaurant moderation is independent of owner status/publication, and cannot be bypassed by the owner', async () => {
  await fixture(async ({ admin, a, A, B, moderation, call, read, json, restaurants }) => {
    const suspended = await json(moderation(A, true));
    assert.ok(suspended.restaurant.platformSuspendedAt);
    assert.equal(suspended.restaurant.status, 'active');
    assert.ok(suspended.restaurant.publishedAt);
    assert.equal((await read(null, A.publicPath)).status, 404);
    assert.equal((await read(null, '/public/media/' + A.image.id)).status, 404);
    assert.equal((await read(null, B.publicPath)).status, 200);
    assert.equal((await json(read(a, A.root + '/publishing'))).publiclyAvailable, false);
    assert.equal((await call(a, 'PATCH', A.root, { platformSuspendedAt: null })).status, 400);
    assert.equal((await call(a, 'PATCH', A.root, { status: 'inactive' })).status, 200);
    assert.equal((await call(a, 'PATCH', A.root, { status: 'active' })).status, 200);
    assert.equal((await call(a, 'POST', A.root + '/publishing/publish', {})).status, 409);
    assert.equal((await read(null, A.publicPath)).status, 404);
    assert.equal((await json(moderation(A, false))).restaurant.platformSuspendedAt, null);
    assert.equal((await read(null, A.publicPath)).status, 200);
    await call(a, 'POST', A.root + '/publishing/unpublish', {});
    await moderation(A, true);
    await moderation(A, false);
    assert.equal((await read(null, A.publicPath)).status, 404);
    restaurants.restaurants.get(A.restaurant.id).archivedAt = new Date();
    assert.equal((await moderation(A, true)).status, 404);
    assert.equal((await json(read(admin, '/admin/restaurants?archived=true'))).pagination.total, 1);
  });
});

test('manual plan grants change owner entitlements without any payment record, and validate duration and target', async () => {
  await fixture(async ({ admin, a, b, A, plan, call, read, json, adminOwner, subscriptionStore, advance }) => {
    for (const body of [{ planCode: 'pro', days: 0, reason: 'test' }, { planCode: 'free', days: 1, reason: 'test' },
      { planCode: 'pro', days: 366, reason: 'test' }, { planCode: 'basic', days: '30', reason: 'test' },
      { planCode: 'basic', days: 30, reason: 'x' }, { planCode: 'basic', days: 30, reason: 'test', amount: 1 }]) {
      assert.equal((await call(admin, 'PATCH', adminOwner(a) + '/subscription', body)).status, 400);
    }
    assert.equal((await plan(admin, 'pro', 30)).status, 404);
    const granted = await json(plan(a, 'pro', 2));
    assert.equal(granted.subscription.activationSource, 'admin');
    assert.equal(granted.subscription.effectivePlanCode, 'pro');
    assert.equal(new Date(granted.subscription.periodEnd) - new Date(granted.subscription.periodStart), 2 * day);
    assert.equal(subscriptionStore.payments.size, 0);
    assert.equal((await json(read(a, '/subscriptions/me'))).subscription.effectivePlanCode, 'pro');
    assert.equal((await call(a, 'POST', '/restaurants', { name: 'Second Cafe', slug: 'second-cafe', currency: 'TRY' })).status, 201);
    assert.equal((await json(read(b, '/subscriptions/me'))).subscription.effectivePlanCode, 'free');
    assert.equal((await json(plan(a, 'free'))).subscription.effectivePlanCode, 'free');
    assert.equal((await call(a, 'POST', '/restaurants', { name: 'Third', slug: 'third-cafe', currency: 'TRY' })).status, 409);
    assert.equal((await read(a, A.root)).status, 200);
    assert.equal((await json(plan(a, 'basic', 1))).subscription.effectivePlanCode, 'basic');
    // Advance subscription time then inspect the administrative service via a fresh login.
    advance(day + 100);
    const renewed = await json(call(null, 'POST', '/auth/login', { email: admin.user.email, password }));
    assert.equal((await json(read(renewed, adminOwner(a)))).owner.subscription.effectivePlanCode, 'free');
    assert.equal(subscriptionStore.payments.size, 0);
    const audit = await json(read(renewed, '/admin/audit?action=subscription_assigned'));
    assert.equal(audit.events.length, 3);
    assert.equal(audit.events[0].after.activationSource, 'admin');
  });
});

test('an audit failure rolls back account, sessions, plan and moderation changes', async () => {
  await fixture(async ({ admin, a, A, setStatus, moderation, plan, read, store, authStore, subscriptionStore }) => {
    const prior = store.createAudit;
    store.createAudit = async () => { throw new Error('Audit store failure'); };
    assert.equal((await setStatus(a, 'inactive')).status, 500);
    assert.equal(authStore.users.get(a.user.id).status, 'active');
    assert.equal((await read(a, '/auth/me')).status, 200);
    assert.equal((await moderation(A, true)).status, 500);
    assert.equal((await read(null, A.publicPath)).status, 200);
    assert.equal((await plan(a, 'pro', 30)).status, 500);
    assert.equal(subscriptionStore.accounts.get(a.user.id), undefined);
    store.createAudit = prior;
    assert.equal((await setStatus(a, 'inactive')).status, 200);
    assert.equal(store.events.size, 1);
    assert.equal((await read(admin, '/admin/audit')).status, 200);
  });
});

test('operator provisioning hashes password, never promotes existing accounts, and cannot accept role input', async () => {
  const store = memoryAuthStore();
  const user = await provisionAdmin({ name: '  Administrator  ', email: ' ADMIN@EXAMPLE.TEST ', password }, { store });
  assert.equal(user.role, 'super_admin');
  assert.equal(user.email, 'admin@example.test');
  assert.ok(!Object.hasOwn(user, 'passwordHash'));
  const saved = store.users.get(user.id);
  assert.notEqual(saved.passwordHash, password);
  assert.equal(await verifyPassword(password, saved.passwordHash), true);
  await assert.rejects(provisionAdmin({ name: 'Duplicate', email: user.email, password }, { store }), { code: 'EMAIL_IN_USE' });
  const owner = await store.createUser({ name: 'Owner', email: 'owner@example.test', passwordHash: 'test', role: 'owner', status: 'active' });
  await assert.rejects(provisionAdmin({ name: 'Promote', email: owner.email, password }, { store }), { code: 'EMAIL_IN_USE' });
  assert.equal(store.users.get(owner._id).role, 'owner');
  await assert.rejects(provisionAdmin({ name: 'Bad', email: 'bad@example.test', password, role: 'super_admin' }, { store }), { status: 400 });
  await assert.rejects(provisionAdmin({ name: 'Bad', email: 'bad@example.test', password: 'short' }, { store }), { status: 400 });
});

test('Mongo admin repository scopes owners, escapes literal search, and passes one transaction session to all mutations and audit', async () => {
  const actorId = 'a'.repeat(24), ownerId = 'b'.repeat(24), restaurantId = 'c'.repeat(24);
  const now = new Date(), session = { test: true }, calls = [];
  const chain = value => ({
    select(fields) { calls.push(['select', fields]); return this; },
    sort(value) { calls.push(['sort', value]); return this; },
    skip(value) { calls.push(['skip', value]); return this; },
    limit(value) { calls.push(['limit', value]); return this; },
    session(value) { calls.push(['session', value]); return this; },
    lean: async () => value
  });
  const model = {
    find(filter) { calls.push(['find', filter]); return chain([]); },
    findOne(filter) { calls.push(['findOne', filter]); return chain({ _id: ownerId, role: 'owner' }); },
    countDocuments: async filter => { calls.push(['count', filter]); return 0; },
    findOneAndUpdate(filter, changes, options) { calls.push(['update', filter, changes, options]); return chain({ _id: ownerId }); },
    async updateMany(filter, changes, options) { calls.push(['sessions', filter, changes, options]); },
    async create(data, options) { calls.push(['audit', data, options]); return data; }
  };
  const sub = {
    runOwnerTransaction: async (id, fn) => { assert.equal(id, ownerId); return fn({ session, account: { planCode: 'free' } }); },
    async updateAccount(input) { calls.push(['subscription', input]); return {}; }
  };
  const store = createMongoAdminStore({ userModel: model, restaurantModel: model, sessionModel: model, subscriptionModel: model,
    auditModel: model, subscriptionStore: sub });
  await store.listOwners({ page: 2, limit: 10, status: 'active', search: '.*' });
  const filter = calls.find(row => row[0] === 'find')[1];
  assert.equal(filter.role, 'owner');
  assert.equal(filter.status, 'active');
  assert.equal(filter.$or[0].name.test('anything'), false);
  assert.equal(filter.$or[0].name.test('.* literal'), true);
  assert.ok(calls.some(row => row[0] === 'skip' && row[1] === 10));
  assert.ok(calls.filter(row => row[0] === 'select').every(row => !row[1].includes('passwordHash')));
  await store.transaction(ownerId, async (activeSession, account) => {
    assert.equal(activeSession, session);
    assert.equal(account.planCode, 'free');
    await store.findOwner(ownerId, activeSession);
    await store.updateOwnerStatus({ ownerId, previousStatus: 'active', status: 'inactive', session: activeSession });
    await store.revokeAllSessions({ ownerId, now, session: activeSession });
    await store.updateModeration({ restaurantId, ownerId, platformSuspendedAt: now, session: activeSession });
    await store.updateSubscription({ ownerId, patch: { planCode: 'pro' }, session: activeSession });
    await store.createAudit({ actorId, targetId: ownerId, action: 'owner_status_changed' }, activeSession);
  });
  const updates = calls.filter(row => row[0] === 'update');
  assert.deepEqual(updates[0][1], { _id: ownerId, role: 'owner', status: 'active' });
  assert.deepEqual(updates[1][1], { _id: restaurantId, ownerId, archivedAt: null });
  assert.equal(updates[1][2].$set.platformSuspendedAt, now);
  assert.ok(updates.every(row => row[3].session === session));
  assert.deepEqual(calls.find(row => row[0] === 'sessions')[1], { userId: ownerId, revokedAt: null });
  assert.equal(calls.find(row => row[0] === 'sessions')[3].session, session);
  assert.equal(calls.find(row => row[0] === 'subscription')[1].session, session);
  assert.equal(calls.find(row => row[0] === 'audit')[2].session, session);
  await store.listRestaurants({ page: 1, limit: 30, ownerId, archived: false, moderation: 'suspended' });
  assert.deepEqual(calls.filter(row => row[0] === 'find').at(-1)[1], { archivedAt: null, ownerId, platformSuspendedAt: { $type: 'date' } });
});

test('public Mongo queries require an active owner, published live restaurant and no platform suspension', async () => {
  const restaurantId = 'a'.repeat(24), ownerId = 'b'.repeat(24), assetId = 'c'.repeat(24);
  const calls = [];
  let ownerActive = true;
  const userModel = { async exists(filter) { calls.push(['user', filter]); return ownerActive ? { _id: ownerId } : null; } };
  const restaurantModel = { findOne(filter) { calls.push(['restaurant', filter]); return {
    select() { return this; }, lean: async () => ({ _id: restaurantId, ownerId, menuSettings: { logoUrl: '/api/v1/public/media/' + assetId } })
  }; } };
  const publishing = createMongoPublishingStore({ restaurantModel, userModel });
  assert.ok(await publishing.findPublished('cafe'));
  assert.deepEqual(calls[0][1], { slug: 'cafe', status: 'active', archivedAt: null, platformSuspendedAt: null, publishedAt: { $type: 'date' } });
  assert.deepEqual(calls[1][1], { _id: ownerId, role: 'owner', status: 'active' });
  const media = createMongoMediaStore({ restaurantModel, userModel });
  const asset = { _id: assetId, ownerId, restaurantId, targetId: restaurantId, kind: 'logo' };
  assert.equal(await media.isPublic(asset), true);
  assert.equal(calls[2][1].platformSuspendedAt, null);
  ownerActive = false;
  assert.equal(await publishing.findPublished('cafe'), null);
  assert.equal(await media.isPublic(asset), false);
});

test('audit schema accepts explicit before/after state and excludes arbitrary secret properties', async () => {
  const actorId = 'a'.repeat(24), targetId = 'b'.repeat(24);
  const valid = { actorId, targetId, targetType: 'owner', action: 'owner_status_changed', reason: 'Account review',
    before: { status: 'active' }, after: { status: 'inactive' } };
  await new AdminAudit(valid).validate();
  await assert.rejects(new AdminAudit({ ...valid, reason: 'x' }).validate());
  await assert.rejects(new AdminAudit({ ...valid, before: { passwordHash: 'not allowed' } }).validate());
  assert.ok(models.includes(AdminAudit));
  assert.ok(AdminAudit.schema.indexes().some(([key]) => key.targetId === 1 && key.createdAt === -1));
  assert.ok(Restaurant.schema.path('platformSuspendedAt'));
  assert.ok(Subscription.schema.path('activationSource').enumValues.includes('admin'));
});
