// Opt-in end-to-end test using your own MongoDB development configuration.
// Creates a unique disposable test owner and removes only that owner's records.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User, RefreshSession, Subscription, MockPayment } from '../src/models/index.js';
import { parseRefreshToken } from '../src/utils/auth-tokens.js';

const email = `auth-check+${randomBytes(16).toString('hex')}@example.invalid`;
const name = 'Disposable auth verification';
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

  const base = `http://127.0.0.1:${server.address().port}/api/v1/auth`;
  const post = (path, body = {}, headers = {}) => fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', ...headers },
    body: JSON.stringify(body)
  });
  const me = accessToken => fetch(base + '/me', { headers: { Authorization: 'Bearer ' + accessToken } });
  function refreshCookie(response) {
    const header = response.headers.get('set-cookie');
    assert.ok(header?.includes('HttpOnly'), 'Expected HttpOnly refresh cookie');
    return header.split(';')[0];
  }

  checkpoint = 'registration and protected profile';
  const registered = await post('/register', { name, email, password });
  assert.equal(registered.status, 201, 'Registration failed');
  const firstCookie = refreshCookie(registered);
  const first = await registered.json();
  assert.equal(first.user.role, 'owner');
  assert.ok(!('passwordHash' in first.user));
  assert.ok(!('refreshToken' in first));
  assert.equal((await me(first.accessToken)).status, 200, 'Access token verification failed');
  const savedUser = await User.findOne({ email }).select('+passwordHash').lean();
  assert.ok(savedUser?.passwordHash?.startsWith('scrypt-v1$'), 'Password was not hashed');
  const savedSession = await RefreshSession.findOne({ userId: savedUser._id }).select('+tokenHash').lean();
  assert.equal(savedSession?.tokenHash, parseRefreshToken(firstCookie.split('=')[1]).hash, 'Refresh token hash mismatch');
  assert.equal((await post('/register', { name, email, password })).status, 409, 'Duplicate account was not rejected');
  console.log('PASS: registration, hashed credentials, unique email and protected profile');

  checkpoint = 'refresh rotation and replay protection';
  const rotated = await post('/refresh', {}, { Cookie: firstCookie });
  assert.equal(rotated.status, 200, 'Refresh failed');
  const rotatedCookie = refreshCookie(rotated);
  assert.notEqual(rotatedCookie, firstCookie, 'Refresh token did not rotate');
  const next = await rotated.json();
  assert.equal((await me(next.accessToken)).status, 200);
  assert.equal((await post('/refresh', {}, { Cookie: firstCookie })).status, 401, 'Refresh replay was not blocked');
  assert.equal((await me(next.accessToken)).status, 401, 'Replayed session was not revoked');
  console.log('PASS: refresh rotation and replay protection');

  checkpoint = 'login, logout and session index';
  assert.equal((await post('/login', { email, password: 'incorrect' })).status, 401);
  const loggedIn = await post('/login', { email, password });
  assert.equal(loggedIn.status, 200, 'Login failed');
  const loggedInCookie = refreshCookie(loggedIn);
  const login = await loggedIn.json();
  assert.equal((await me(login.accessToken)).status, 200);
  assert.equal((await post('/logout', {}, { Cookie: loggedInCookie })).status, 204, 'Logout failed');
  assert.equal((await me(login.accessToken)).status, 401, 'Access token remained usable after logout');
  assert.equal((await post('/refresh', {}, { Cookie: loggedInCookie })).status, 401, 'Refresh token remained usable after logout');
  assert.ok((await RefreshSession.listIndexes()).some(index => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
  console.log('PASS: login, logout, token revocation and session TTL index');
}

try {
  await verify();
} catch {
  // Do not expose credentials, cookies, tokens or raw database errors.
  console.error('Authentication verification failed during ' + checkpoint);
  process.exitCode = 1;
} finally {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
    if (connected) {
      const disposable = await User.findOne({ email, name }).select('_id').lean();
      if (disposable) {
        await RefreshSession.deleteMany({ userId: disposable._id });
        await MockPayment.deleteMany({ ownerId: disposable._id });
        await Subscription.deleteOne({ ownerId: disposable._id });
        await User.deleteOne({ _id: disposable._id, email, name });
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

if (!process.exitCode) console.log('AUTH VERIFICATION PASSED');
