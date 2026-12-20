import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { requireRoles } from '../src/middleware/auth.js';
import { hashPassword, verifyPassword } from '../src/utils/password.js';
import { parseRefreshToken, REFRESH_TOKEN_MS } from '../src/utils/auth-tokens.js';
import { RefreshSession } from '../src/models/index.js';
import { memoryAuthStore } from '../test-support/auth-memory.js';

const secret = randomBytes(32).toString('hex');
const password = 'long test Password 123!';
const registration = { name: ' Test Owner ', email: 'OWNER@example.com', password };
const config = { nodeEnv: 'test', jwtAccessSecret: secret };

function fixture() {
  const store = memoryAuthStore();
  let now = Date.now();
  const service = createAuthService({ secret, store, clock: () => now });
  return { store, service, advance: millis => { now += millis; } };
}

function cookie(response) {
  const value = response.headers.get('set-cookie');
  assert.ok(value, 'Expected a refresh cookie');
  return value.split(';')[0];
}

async function withAuthServer(f, run, nodeEnv = 'test') {
  const server = createApp({ config: { ...config, nodeEnv }, authService: f.service }).listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
    const post = (path, body = {}, headers = {}) => fetch(base + path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...headers
      },
      body: JSON.stringify(body)
    });
    const me = token => fetch(base + '/me', {
      headers: token ? { Authorization: 'Bearer ' + token } : {}
    });
    await run({ post, me, base });
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('password hashing is salted and verifies without plaintext storage', async () => {
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword('incorrect', first), false);
  assert.equal(await verifyPassword(password, undefined), false);
});

test('registration and login: normalize email, hide hashes, validate credentials and block privilege injection', async () => {
  const f = fixture();
  await withAuthServer(f, async ({ post, me }) => {
    const injected = await post('/register', { ...registration, role: 'super_admin' });
    assert.equal(injected.status, 400);
    assert.equal((await post('/register', { ...registration, password: 'short' })).status, 400);
    assert.equal((await post('/register', { ...registration, email: 'broken' })).status, 400);

    const registered = await post('/register', registration);
    assert.equal(registered.status, 201);
    assert.equal(registered.headers.get('cache-control'), 'no-store');
    const header = registered.headers.get('set-cookie');
    assert.match(header, /HttpOnly/i);
    assert.match(header, /SameSite=Strict/i);
    assert.match(header, /Path=\/api\/v1\/auth/i);
    const data = await registered.json();
    assert.equal(data.user.email, 'owner@example.com');
    assert.equal(data.user.name, 'Test Owner');
    assert.equal(data.user.role, 'owner');
    assert.equal(data.expiresIn, 900);
    assert.ok(!('refreshToken' in data));
    assert.ok(!('passwordHash' in data.user));
    const session = [...f.store.sessions.values()][0];
    assert.equal(session.tokenHash, parseRefreshToken(cookie(registered).split('=')[1]).hash);
    assert.equal(session.tokenHash.length, 64);
    assert.notEqual([...f.store.users.values()][0].passwordHash, password);
    assert.equal((await me()).status, 401);
    assert.equal((await me(data.accessToken)).status, 200);

    assert.equal((await post('/register', registration)).status, 409);
    assert.equal((await post('/login', { email: registration.email, password: 'wrong' })).status, 401);
    assert.equal((await post('/login', { email: 'unknown@example.com', password })).status, 401);
    const login = await post('/login', { email: registration.email, password });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).user.id, data.user.id);
  });
});

test('refresh rotates tokens, preserves absolute expiry and rejects replay by revoking the session', async () => {
  const f = fixture();
  await withAuthServer(f, async ({ post, me }) => {
    const registered = await post('/register', registration);
    const originalCookie = cookie(registered);
    const { accessToken } = await registered.json();
    const session = [...f.store.sessions.values()][0];
    const expiresAt = Number(session.expiresAt);

    assert.equal((await post('/refresh', {}, { Cookie: originalCookie, 'X-Requested-With': 'bad' })).status, 403);
    assert.equal((await post('/refresh', {}, { Cookie: originalCookie, 'Content-Type': 'text/plain' })).status, 415);
    const refresh = await post('/refresh', {}, { Cookie: originalCookie });
    assert.equal(refresh.status, 200);
    const nextCookie = cookie(refresh);
    assert.notEqual(nextCookie, originalCookie);
    const next = await refresh.json();
    assert.notEqual(next.accessToken, accessToken);
    assert.equal(Number(session.expiresAt), expiresAt);
    assert.equal((await me(next.accessToken)).status, 200);

    const replay = await post('/refresh', {}, { Cookie: originalCookie });
    assert.equal(replay.status, 401);
    assert.equal((await me(next.accessToken)).status, 401);
    assert.equal((await post('/refresh', {}, { Cookie: nextCookie })).status, 401);
  });
});

test('logout immediately revokes every access token for that session without revoking another login', async () => {
  const f = fixture();
  await withAuthServer(f, async ({ post, me }) => {
    const registered = await post('/register', registration);
    const firstCookie = cookie(registered);
    const first = await registered.json();
    const secondResponse = await post('/login', { email: registration.email, password });
    const second = await secondResponse.json();

    const refreshed = await post('/refresh', {}, { Cookie: firstCookie });
    const refreshedCookie = cookie(refreshed);
    const refreshedData = await refreshed.json();
    assert.equal((await me(first.accessToken)).status, 200);

    const logout = await post('/logout', {}, { Cookie: refreshedCookie });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.get('set-cookie'), /qr_refresh=;/);
    assert.equal((await me(first.accessToken)).status, 401);
    assert.equal((await me(refreshedData.accessToken)).status, 401);
    assert.equal((await me(second.accessToken)).status, 200);
    assert.equal((await post('/logout', {}, { Authorization: 'Bearer ' + second.accessToken })).status, 204);
    assert.equal((await me(second.accessToken)).status, 401);
  });
});

test('access tokens expire and reject tampering; inactive accounts and expired sessions are denied', async () => {
  const f = fixture();
  const registered = await f.service.register({ ...registration, email: 'owner@example.com' });
  const { accessToken, refreshToken, user } = registered;
  await assert.rejects(f.service.authenticate(accessToken + 'x'), { status: 401 });

  const claims = jwt.decode(accessToken);
  const wrongIssuer = jwt.sign({ sid: claims.sid, type: 'access' }, Buffer.from(secret, 'hex'), {
    algorithm: 'HS256', issuer: 'wrong', audience: claims.aud, subject: claims.sub, expiresIn: 900
  });
  await assert.rejects(f.service.authenticate(wrongIssuer), { status: 401 });
  const wrongAlgorithm = jwt.sign({ sid: claims.sid, type: 'access' }, Buffer.from(secret, 'hex'), {
    algorithm: 'HS384', issuer: claims.iss, audience: claims.aud, subject: claims.sub, expiresIn: 900
  });
  await assert.rejects(f.service.authenticate(wrongAlgorithm), { status: 401 });
  f.advance(901000);
  await assert.rejects(f.service.authenticate(accessToken), { status: 401 });
  const renewed = await f.service.refresh(refreshToken);
  f.store.users.get(user.id).status = 'inactive';
  await assert.rejects(f.service.authenticate(renewed.accessToken), { status: 401 });
  await assert.rejects(f.service.refresh(renewed.refreshToken), { status: 401 });
  await assert.rejects(f.service.login({ email: user.email, password }), { status: 401 });

  f.store.users.get(user.id).status = 'active';
  const another = await f.service.login({ email: user.email, password });
  f.advance(REFRESH_TOKEN_MS + 1);
  await assert.rejects(f.service.refresh(another.refreshToken), { status: 401 });
});

test('an invalid random refresh token cannot revoke a session, but concurrent reuse revokes it', async () => {
  const f = fixture();
  const session = await f.service.register({ ...registration, email: 'owner@example.com' });
  const id = parseRefreshToken(session.refreshToken).id;
  await assert.rejects(f.service.refresh(id + '.' + randomBytes(32).toString('base64url')), { status: 401 });
  assert.equal((await f.service.authenticate(session.accessToken)).user.role, 'owner');

  const results = await Promise.allSettled([f.service.refresh(session.refreshToken), f.service.refresh(session.refreshToken)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter(result => result.status === 'rejected').length, 1);
  await assert.rejects(f.service.authenticate(session.accessToken), { status: 401 });
});

test('production cookies are secure, and repeated credential requests are rate limited', async () => {
  const f = fixture();
  await withAuthServer(f, async ({ post }) => {
    const registered = await post('/register', registration);
    assert.match(registered.headers.get('set-cookie'), /; Secure/i);
    for (let i = 0; i < 14; i++) {
      assert.equal((await post('/login', { email: 'bad' })).status, 400);
    }
    const limited = await post('/login', { email: 'bad' });
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error.code, 'RATE_LIMITED');
  }, 'production');
});

test('role middleware protects restricted routes and session indexes expire records', () => {
  const guard = requireRoles('super_admin');
  assert.throws(() => guard({}, {}, () => {}), { status: 401 });
  assert.throws(() => guard({ auth: { user: { role: 'owner' } } }, {}, () => {}), { status: 403 });
  let nextCalled = false;
  guard({ auth: { user: { role: 'super_admin' } } }, {}, () => { nextCalled = true; });
  assert.equal(nextCalled, true);
  assert.ok(RefreshSession.schema.indexes().some(([keys, options]) => keys.expiresAt === 1 && options.expireAfterSeconds === 0));
  assert.equal(RefreshSession.schema.path('tokenHash').options.select, false);
  assert.equal(RefreshSession.schema.path('usedTokenHashes').options.select, false);
});
