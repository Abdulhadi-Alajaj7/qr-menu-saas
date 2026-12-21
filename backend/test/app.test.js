import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { getConfig } from '../src/config/env.js';
import { databaseIsReady } from '../src/config/database.js';

const JWT_ACCESS_SECRET = 'ab'.repeat(32);
const config = { nodeEnv: 'test', jwtAccessSecret: JWT_ACCESS_SECRET };

async function withServer(app, run) {
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test('HTTP foundation', async () => {
  await withServer(createApp({ config }), async base => {
    const health = await fetch(`${base}/api/v1/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');

    const missing = await fetch(`${base}/missing`);
    assert.equal(missing.status, 404);
    assert.deepEqual(await missing.json(), { error: { code: 'NOT_FOUND' } });
  });
});

test('database readiness returns 200 only when the probe succeeds', async () => {
  await withServer(createApp({ config, checkDatabase: async () => true }), async base => {
    const readiness = await fetch(`${base}/api/v1/health/ready`);
    assert.equal(readiness.status, 200);
    assert.equal(readiness.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await readiness.json(), { status: 'ok', database: 'connected' });
  });
});

test('database readiness returns 503 when disconnected or the probe fails', async () => {
  for (const checkDatabase of [undefined, async () => false, async () => { throw new Error('private'); }]) {
    await withServer(createApp({ config, checkDatabase }), async base => {
      const readiness = await fetch(`${base}/api/v1/health/ready`);
      assert.equal(readiness.status, 503);
      assert.deepEqual(await readiness.json(), { status: 'unavailable', database: 'unavailable' });
    });
  }
  assert.equal(await databaseIsReady(), false);
});

test('configuration defaults and validation', () => {
  const mongoUri = 'mongodb://127.0.0.1:27017/';
  assert.deepEqual(getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET }), {
    port: 5000, mongoUri, mongoDbName: 'qr_menu_saas', nodeEnv: 'development', jwtAccessSecret: JWT_ACCESS_SECRET, publicMenuBaseUrl: 'http://localhost:5173', mockPaymentsEnabled: true, trustProxyHops: 0
  });
  assert.equal(getConfig({ PORT: '6000', MONGODB_URI: mongoUri, MONGODB_DB_NAME: 'dev_db', JWT_ACCESS_SECRET }).mongoDbName, 'dev_db');
  for (const PORT of ['invalid', '0', '65536', '2.5']) {
    assert.throws(() => getConfig({ PORT, MONGODB_URI: mongoUri, JWT_ACCESS_SECRET }), /Invalid PORT/);
  }
  assert.throws(() => getConfig({}), /MONGODB_URI/);
  assert.throws(() => getConfig({ MONGODB_URI: 'https://example.com' }), /MONGODB_URI/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, MONGODB_DB_NAME: 'invalid.db', JWT_ACCESS_SECRET }), /MONGODB_DB_NAME/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri }), /JWT_ACCESS_SECRET/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET: 'short' }), /JWT_ACCESS_SECRET/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, NODE_ENV: 'invalid' }), /NODE_ENV/);
  assert.equal(getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, PUBLIC_MENU_BASE_URL: 'https://menus.example.com/' }).publicMenuBaseUrl, 'https://menus.example.com');
  for (const PUBLIC_MENU_BASE_URL of ['javascript:alert(1)', 'https://user:pass@example.com', 'https://example.com/path', 'https://example.com/?x=1']) {
    assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, PUBLIC_MENU_BASE_URL }), /PUBLIC_MENU_BASE_URL/);
  }
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, NODE_ENV: 'production' }), /PUBLIC_MENU_BASE_URL/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, NODE_ENV: 'production', PUBLIC_MENU_BASE_URL: 'http://example.com' }), /PUBLIC_MENU_BASE_URL/);
  assert.equal(getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, NODE_ENV: 'production', PUBLIC_MENU_BASE_URL: 'https://example.com' }).mockPaymentsEnabled, false);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, NODE_ENV: 'production', PUBLIC_MENU_BASE_URL: 'https://example.com', MOCK_PAYMENTS_ENABLED: 'true' }), /MOCK_PAYMENTS_ENABLED/);
  assert.throws(() => getConfig({ MONGODB_URI: mongoUri, JWT_ACCESS_SECRET, MOCK_PAYMENTS_ENABLED: 'yes' }), /MOCK_PAYMENTS_ENABLED/);
});
