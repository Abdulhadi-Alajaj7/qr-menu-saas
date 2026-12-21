// Interactive operator-only command. No password flags, default credentials,
// password environment variables or plaintext password logging.
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { getConfig } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { provisionAdmin } from '../src/services/admin-provision.service.js';

async function promptForAccount() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Run this command in an interactive terminal');
  let hidden = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!hidden) process.stdout.write(chunk, encoding);
      callback();
    }
  });
  output.columns = process.stdout.columns;
  output.isTTY = true;
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  const abort = new AbortController();
  rl.on('SIGINT', () => abort.abort());
  rl.on('close', () => abort.abort());
  async function secret(label) {
    process.stdout.write(label);
    hidden = true;
    try { return await rl.question('', { signal: abort.signal }); }
    finally { hidden = false; process.stdout.write('\n'); }
  }
  try {
    const name = await rl.question('Admin name: ', { signal: abort.signal });
    const email = await rl.question('Admin email (new account): ', { signal: abort.signal });
    const password = await secret('Admin password (15-128 characters, hidden): ');
    const confirmation = await secret('Confirm password (hidden): ');
    if (password !== confirmation) throw new Error('Passwords do not match');
    return { name, email, password };
  } finally { rl.close(); }
}

let connected = false;
try {
  const config = getConfig();
  const input = await promptForAccount();
  await connectDatabase(config);
  connected = true;
  await provisionAdmin(input);
  console.log('Administrator created. Use the normal login endpoint with the new account.');
} catch (error) {
  // Print only expected user-input errors, never raw driver errors or secrets.
  const safe = ['EMAIL_IN_USE', 'VALIDATION_ERROR'].includes(error?.code) ||
    ['Run this command in an interactive terminal', 'Passwords do not match'].includes(error?.message);
  console.error(safe ? error.message : 'Administrator setup failed or was cancelled; check configuration and try again.');
  process.exitCode = 1;
} finally {
  if (connected) await disconnectDatabase();
}
