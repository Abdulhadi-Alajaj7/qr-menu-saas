// Optional real Atlas verification with uniquely named disposable accounts.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { provisionAdmin } from '../src/services/admin-provision.service.js';
import { AdminAudit, User, RefreshSession, Restaurant, Category, Product, Subscription, MockPayment, MediaAsset, MenuViewDaily } from '../src/models/index.js';

const nonce = randomBytes(16).toString('hex');
const adminEmail = 'admin-check+' + nonce + '@example.invalid';
const ownerEmail = 'owner-check+' + nonce + '@example.invalid';
const adminName = 'Disposable admin verification';
const ownerName = 'Disposable owner verification';
const slug = 'admin-check-' + nonce;
const password = randomBytes(32).toString('base64url');
let connected = false, server, checkpoint = 'configuration';
let adminId, ownerId;

async function verify() {
  const config = getConfig();
  if (config.nodeEnv === 'production') throw new Error('Do not verify against production');
  await connectDatabase(config);
  connected = true;
  checkpoint = 'disposable administrator and owner';
  const administrator = await provisionAdmin({ name: adminName, email: adminEmail, password });
  adminId = administrator.id;
  server = createApp({ config }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const base = origin + '/api/v1';
  const call = (token, method, path, body) => fetch(base + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  async function result(token, method, path, body, status = 200) {
    const response = await call(token, method, path, body);
    assert.equal(response.status, status);
    return response.json();
  }
  const adminSession = await result(null, 'POST', '/auth/login', { email: adminEmail, password });
  const ownerSession = await result(null, 'POST', '/auth/register', { name: ownerName, email: ownerEmail, password }, 201);
  ownerId = ownerSession.user.id;
  const adminToken = adminSession.accessToken;
  let ownerToken = ownerSession.accessToken;
  assert.equal(adminSession.user.role, 'super_admin');
  assert.equal((await call(ownerToken, 'GET', '/admin/overview')).status, 403);
  const ownerPath = '/admin/owners/' + ownerId;

  checkpoint = 'manual grant and disposable restaurant';
  const grant = await result(adminToken, 'PATCH', ownerPath + '/subscription', { planCode: 'basic', days: 30, reason: 'Disposable verification' });
  assert.equal(grant.subscription.activationSource, 'admin');
  assert.equal(grant.subscription.effectivePlanCode, 'basic');
  assert.equal(await MockPayment.countDocuments({ ownerId }), 0);
  const { restaurant } = await result(ownerToken, 'POST', '/restaurants', { name: ownerName, slug, currency: 'TRY' }, 201);
  const shop = '/restaurants/' + restaurant.id;
  const { category } = await result(ownerToken, 'POST', shop + '/menu/categories', { name: { en: 'Tea' } }, 201);
  await result(ownerToken, 'POST', shop + '/menu/products', { categoryId: category.id, name: { en: 'Tea' }, priceMinor: 2500 }, 201);
  const imageBytes = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#4673aa' } }).png().toBuffer();
  const upload = await fetch(base + shop + '/media/logo', { method: 'PUT', headers: { Authorization: 'Bearer ' + ownerToken, 'Content-Type': 'image/png' }, body: imageBytes });
  assert.equal(upload.status, 201);
  const { image } = await upload.json();
  await result(ownerToken, 'POST', shop + '/publishing/publish', {});
  const publicPath = '/public/menus/' + slug;
  assert.equal((await call(null, 'GET', publicPath)).status, 200);
  assert.equal((await fetch(origin + image.imageUrl)).status, 200);

  checkpoint = 'moderation and public visibility';
  const moderation = '/admin/restaurants/' + restaurant.id + '/moderation';
  await result(adminToken, 'PATCH', moderation, { suspended: true, reason: 'Disposable verification' });
  assert.equal((await call(null, 'GET', publicPath)).status, 404);
  assert.equal((await fetch(origin + image.imageUrl)).status, 404);
  assert.equal((await call(ownerToken, 'PATCH', shop, { platformSuspendedAt: null })).status, 400);
  await result(adminToken, 'PATCH', moderation, { suspended: false, reason: 'Disposable verification' });
  assert.equal((await call(null, 'GET', publicPath)).status, 200);

  checkpoint = 'session revocation, account suspension and reactivation';
  await result(adminToken, 'PATCH', ownerPath + '/status', { status: 'inactive', reason: 'Disposable verification' });
  assert.equal((await call(ownerToken, 'GET', '/auth/me')).status, 401);
  assert.equal(await RefreshSession.countDocuments({ userId: ownerId, revokedAt: null }), 0);
  assert.equal((await call(null, 'GET', publicPath)).status, 404);
  assert.equal((await fetch(origin + image.imageUrl)).status, 404);
  await result(adminToken, 'PATCH', ownerPath + '/status', { status: 'active', reason: 'Disposable verification' });
  assert.equal((await call(ownerToken, 'GET', '/auth/me')).status, 401);
  assert.equal((await call(null, 'GET', publicPath)).status, 200);
  ownerToken = (await result(null, 'POST', '/auth/login', { email: ownerEmail, password })).accessToken;
  assert.equal((await call(ownerToken, 'GET', '/auth/me')).status, 200);
  checkpoint = 'audit and persisted entitlement';
  const ownerAudit = await result(adminToken, 'GET', '/admin/audit?targetId=' + ownerId);
  assert.equal(ownerAudit.events.length, 3);
  const restaurantAudit = await result(adminToken, 'GET', '/admin/audit?targetId=' + restaurant.id);
  assert.equal(restaurantAudit.events.length, 2);
  assert.equal(await AdminAudit.countDocuments({ actorId: adminId }), 5);
  assert.equal((await Subscription.findOne({ ownerId }).lean()).activationSource, 'admin');
  assert.equal((await User.findById(ownerId).lean()).status, 'active');
  assert.equal((await Restaurant.findById(restaurant.id).lean()).platformSuspendedAt, null);
  console.log('PASS: real administrator permissions, manual entitlement, moderation, session revocation and audit');
}

try { await verify(); }
catch { console.error('Admin verification failed during ' + checkpoint); process.exitCode = 1; }
finally {
  try {
    if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    if (connected) {
      const owner = await User.findOne({ email: ownerEmail, name: ownerName, role: 'owner' }).select('_id').lean();
      const admin = await User.findOne({ email: adminEmail, name: adminName, role: 'super_admin' }).select('_id').lean();
      if (admin) await AdminAudit.deleteMany({ actorId: admin._id });
      if (owner) {
        const shop = await Restaurant.findOne({ ownerId: owner._id, slug }).select('_id').lean();
        if (shop) {
          await MediaAsset.deleteMany({ ownerId: owner._id, restaurantId: shop._id });
          await MenuViewDaily.deleteMany({ restaurantId: shop._id });
          await Product.deleteMany({ restaurantId: shop._id });
          await Category.deleteMany({ restaurantId: shop._id });
          await Restaurant.deleteOne({ _id: shop._id, ownerId: owner._id, slug });
        }
        await RefreshSession.deleteMany({ userId: owner._id });
        await MockPayment.deleteMany({ ownerId: owner._id });
        await Subscription.deleteOne({ ownerId: owner._id });
        await User.deleteOne({ _id: owner._id, email: ownerEmail, role: 'owner' });
      }
      if (admin) {
        await RefreshSession.deleteMany({ userId: admin._id });
        await User.deleteOne({ _id: admin._id, email: adminEmail, role: 'super_admin' });
      }
      console.log('Disposable admin verification records cleaned up');
    }
  } catch { console.error('Admin verification cleanup failed; inspect disposable emails ' + adminEmail + ' and ' + ownerEmail); process.exitCode = 1; }
  finally { if (connected) await disconnectDatabase(); }
}
if (!process.exitCode) console.log('ADMIN VERIFICATION PASSED');
