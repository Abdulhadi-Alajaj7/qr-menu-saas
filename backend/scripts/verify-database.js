import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, databaseIsReady, disconnectDatabase, supportsTransactions } from '../src/config/database.js';
import { models } from '../src/models/index.js';
import { createApp } from '../src/app.js';

let connected = false;
let server;
try {
  const config = getConfig();
  if (config.nodeEnv === 'production') throw new Error('Do not run verification on production');
  await connectDatabase(config);
  connected = true;
  assert.equal(await databaseIsReady(), true);
  assert.equal(supportsTransactions(await mongoose.connection.db.command({ hello: 1 })), true);
  // Model.init() must have completed the declared indexes, including unique
  // and TTL indexes used by auth, quota, media and analytics.
  for (const model of models) {
    const actual = await model.listIndexes();
    for (const [keys, options] of model.schema.indexes()) {
      assert.ok(actual.some(index =>
        JSON.stringify(index.key) === JSON.stringify(keys) &&
        (!options.unique || index.unique === true) &&
        (options.expireAfterSeconds === undefined || index.expireAfterSeconds === options.expireAfterSeconds)
      ), 'Missing required index on ' + model.modelName);
    }
  }
  server = createApp({ config }).listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => { server.once('listening', resolve); server.once('error', reject); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const health = await fetch(origin + '/api/v1/health');
  assert.deepEqual(await health.json(), { status: 'ok' });
  const ready = await fetch(origin + '/api/v1/health/ready');
  assert.equal(ready.status, 200);
  assert.deepEqual(await ready.json(), { status: 'ok', database: 'connected' });
  // The HTTP process remains available while the database becomes unavailable.
  await disconnectDatabase();
  connected = false;
  const unavailable = await fetch(origin + '/api/v1/health/ready');
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await unavailable.json(), { status: 'unavailable', database: 'unavailable' });
  assert.equal((await fetch(origin + '/api/v1/health')).status, 200);
  console.log('DATABASE VERIFICATION PASSED: readiness transitions, transaction topology and declared indexes');
} catch {
  console.error('Database verification failed. Check database permissions, replica-set topology, connectivity and indexes.');
  process.exitCode = 1;
} finally {
  try { if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
  finally { if (connected) await disconnectDatabase(); }
}
