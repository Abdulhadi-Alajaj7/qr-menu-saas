import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { getConfig } from '../src/config/env.js';

export const stages = Object.freeze([
  { label: 'Automated API, security and model tests', args: ['--test'] },
  { label: 'Database and transaction topology', args: ['scripts/verify-database.js'] },
  { label: 'Authentication and sessions', args: ['scripts/verify-auth.js'] },
  { label: 'Restaurant isolation', args: ['scripts/verify-restaurants.js'] },
  { label: 'Menu management', args: ['scripts/verify-menu.js'] },
  { label: 'Publication, QR, media and analytics', args: ['scripts/verify-publishing.js'] },
  { label: 'Subscription transactions', args: ['scripts/verify-subscriptions.js'] },
  { label: 'Platform administration', args: ['scripts/verify-admin.js'] }
]);

export function verificationConfig(env, args = []) {
  if (env.NODE_ENV === 'production') throw new Error('Refusing verification in NODE_ENV=production');
  if (args.length > 1 || (args.length === 1 && args[0] !== '--configured-dev-db')) {
    throw new Error('Usage: npm run verify:all [-- --configured-dev-db]');
  }
  // Use the operator's configured connection string, but not their signing
  // key or data by default. Never write environment variables to disk.
  const configured = getConfig(env);
  const useConfigured = args.includes('--configured-dev-db');
  let database = useConfigured ? configured.mongoDbName : configured.mongoDbName.slice(0, 55) + '_verify';
  // A long configured name ending in _verify must still select a different database.
  if (!useConfigured && database === configured.mongoDbName) database = configured.mongoDbName.slice(0, 54) + '_verify';
  return {
    database, useConfigured,
    env: {
      ...env, NODE_ENV: 'test', MONGODB_URI: configured.mongoUri, MONGODB_DB_NAME: database,
      JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), MOCK_PAYMENTS_ENABLED: 'true',
      PUBLIC_MENU_BASE_URL: 'http://localhost:5173', TRUST_PROXY_HOPS: '0'
    }
  };
}

export function runNode(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { env, shell: false, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0 && !signal) resolve();
      else reject(new Error('Verification stage did not complete successfully'));
    });
  });
}

export async function runPlan({ env }, { run = runNode, log = console.log } = {}) {
  let completed = 0;
  for (const stage of stages) {
    log('\n[' + (completed + 1) + '/' + stages.length + '] ' + stage.label);
    try {
      await run(stage.args, env);
    } catch {
      throw new Error(stage.label + ' failed; ' + completed + '/' + stages.length + ' stages completed');
    }
    completed++;
  }
  return completed;
}
