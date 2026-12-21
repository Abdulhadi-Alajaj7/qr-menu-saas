import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificationConfig, runPlan, stages } from '../scripts/verification-plan.js';
import { supportsTransactions } from '../src/config/database.js';
import { getConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';

const env = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/?replicaSet=rs0', MONGODB_DB_NAME: 'development',
  JWT_ACCESS_SECRET: 'ab'.repeat(32), NODE_ENV: 'development', MOCK_PAYMENTS_ENABLED: 'false',
  PUBLIC_MENU_BASE_URL: 'https://example.test', TRUST_PROXY_HOPS: '1'
};

test('verification defaults to a separate database and isolated temporary signing/config settings', () => {
  const plan = verificationConfig(env);
  assert.equal(plan.database, 'development_verify');
  assert.equal(plan.useConfigured, false);
  assert.equal(plan.env.MONGODB_URI, env.MONGODB_URI);
  assert.equal(plan.env.MONGODB_DB_NAME, plan.database);
  assert.equal(plan.env.NODE_ENV, 'test');
  assert.equal(plan.env.MOCK_PAYMENTS_ENABLED, 'true');
  assert.equal(plan.env.PUBLIC_MENU_BASE_URL, 'http://localhost:5173');
  assert.equal(plan.env.TRUST_PROXY_HOPS, '0');
  assert.match(plan.env.JWT_ACCESS_SECRET, /^[a-f0-9]{64}$/);
  assert.notEqual(plan.env.JWT_ACCESS_SECRET, env.JWT_ACCESS_SECRET);
  assert.equal(env.MONGODB_DB_NAME, 'development');
  assert.equal(env.NODE_ENV, 'development');
  assert.equal(env.MOCK_PAYMENTS_ENABLED, 'false');
  assert.equal(verificationConfig({ ...env, MONGODB_DB_NAME: 'x'.repeat(63) }).database.length, 62);
  const edge = 'x'.repeat(55) + '_verify';
  assert.notEqual(verificationConfig({ ...env, MONGODB_DB_NAME: edge }).database, edge);
});

test('verification rejects production, invalid arguments and missing database config; configured dev DB requires explicit switch', () => {
  assert.throws(() => verificationConfig({ ...env, NODE_ENV: 'production' }), /Refusing verification/);
  assert.throws(() => verificationConfig({ ...env, NODE_ENV: 'production' }, ['--configured-dev-db']), /Refusing verification/);
  assert.throws(() => verificationConfig(env, ['--production']), /Usage/);
  assert.throws(() => verificationConfig(env, ['--configured-dev-db', '--extra']), /Usage/);
  assert.throws(() => verificationConfig({ ...env, MONGODB_URI: '' }), /MONGODB_URI/);
  const plan = verificationConfig(env, ['--configured-dev-db']);
  assert.equal(plan.database, 'development');
  assert.equal(plan.useConfigured, true);
  assert.equal(plan.env.NODE_ENV, 'test');
  assert.notEqual(plan.env.JWT_ACCESS_SECRET, env.JWT_ACCESS_SECRET);
});

test('integration plan covers every module sequentially and stops on failure without logging raw errors or secrets', async () => {
  const plan = verificationConfig(env);
  const calls = [], logs = [];
  const done = await runPlan(plan, {
    run: async (args, settings) => { assert.equal(settings, plan.env); calls.push(args); },
    log: message => logs.push(message)
  });
  assert.equal(done, 8);
  assert.deepEqual(calls, stages.map(stage => stage.args));
  assert.equal(calls[0][0], '--test');
  assert.deepEqual(calls.slice(1).map(args => args[0]), [
    'scripts/verify-database.js', 'scripts/verify-auth.js', 'scripts/verify-restaurants.js',
    'scripts/verify-menu.js', 'scripts/verify-publishing.js', 'scripts/verify-subscriptions.js', 'scripts/verify-admin.js'
  ]);
  let attempts = 0;
  await assert.rejects(runPlan(plan, {
    run: async () => { attempts++; if (attempts === 3) throw new Error('sensitive credentials'); },
    log: message => logs.push(message)
  }), error => /Authentication and sessions failed; 2\/8/.test(error.message) && !error.message.includes('sensitive'));
  assert.equal(attempts, 3);
  assert.ok(logs.every(line => !line.includes(plan.env.MONGODB_URI) && !line.includes(plan.env.JWT_ACCESS_SECRET)));
});

test('database startup requires a replica set or sharded server with logical sessions', () => {
  assert.equal(supportsTransactions({ setName: 'rs0', logicalSessionTimeoutMinutes: 30 }), true);
  assert.equal(supportsTransactions({ msg: 'isdbgrid', logicalSessionTimeoutMinutes: 30 }), true);
  for (const value of [null, {}, { logicalSessionTimeoutMinutes: 30 }, { setName: 'rs0' },
    { setName: 'rs0', logicalSessionTimeoutMinutes: null }, { setName: '', logicalSessionTimeoutMinutes: 30 }]) {
    assert.equal(supportsTransactions(value), false);
  }
});

test('reverse proxy trust is opt-in and limited to a bounded hop count', () => {
  const direct = getConfig({ ...env, TRUST_PROXY_HOPS: '0' });
  assert.equal(createApp({ config: direct }).get('trust proxy'), false);
  const proxied = getConfig(env);
  assert.equal(proxied.trustProxyHops, 1);
  assert.equal(createApp({ config: proxied }).get('trust proxy'), 1);
  for (const candidate of ['true', 'false', '-1', '4', '1.5', '01', 'all', '']) {
    assert.throws(() => getConfig({ ...env, TRUST_PROXY_HOPS: candidate }), /TRUST_PROXY_HOPS/);
  }
});
