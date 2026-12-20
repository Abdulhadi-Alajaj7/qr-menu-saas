import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const PARAMETERS = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const KEY_BYTES = 64;
const FORMAT = /^scrypt-v1\$([a-f0-9]{32})\$([a-f0-9]{128})$/;

// A missing account performs the same expensive derivation as a real account.
const DUMMY_HASH = `scrypt-v1$${'0'.repeat(32)}$${'0'.repeat(128)}`;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEY_BYTES, PARAMETERS);
  return `scrypt-v1$${salt.toString('hex')}$${key.toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  const match = FORMAT.exec(typeof storedHash === 'string' ? storedHash : '');
  const [, saltHex, keyHex] = match ?? FORMAT.exec(DUMMY_HASH);
  const key = await scrypt(password, Buffer.from(saltHex, 'hex'), KEY_BYTES, PARAMETERS);
  const equal = timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
  return Boolean(match) && equal;
}
