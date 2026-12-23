import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';

export const ACCESS_TOKEN_SECONDS = 15 * 60;
export const REFRESH_TOKEN_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_REFRESH_ROTATIONS = 1000;
const ISSUER = 'vefa-loyalty';
const AUDIENCE = 'vefa-loyalty-api';
const ID = /^[a-f0-9]{24}$/;

export function newSessionId() {
  return randomBytes(12).toString('hex');
}

export function newRefreshToken(sessionId) {
  return `${sessionId}.${randomBytes(32).toString('base64url')}`;
}

export function parseRefreshToken(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  return { id: value.slice(0, 24), hash: createHash('sha256').update(value).digest('hex') };
}

export function signAccessToken(userId, sessionId, secret, now) {
  return jwt.sign({
    sid: sessionId,
    type: 'access',
    iat: Math.floor(now / 1000)
  }, Buffer.from(secret, 'hex'), {
    algorithm: 'HS256',
    issuer: ISSUER,
    audience: AUDIENCE,
    subject: userId,
    jwtid: randomUUID(),
    expiresIn: ACCESS_TOKEN_SECONDS
  });
}

export function verifyAccessToken(token, secret, now) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  try {
    const claims = jwt.verify(token, Buffer.from(secret, 'hex'), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      clockTimestamp: Math.floor(now / 1000)
    });
    if (
      typeof claims !== 'object' ||
      claims.type !== 'access' ||
      typeof claims.sub !== 'string' || !ID.test(claims.sub) ||
      typeof claims.sid !== 'string' || !ID.test(claims.sid) ||
      !Number.isSafeInteger(claims.exp) ||
      !Number.isSafeInteger(claims.iat) ||
      claims.iat > Math.floor(now / 1000) + 5 ||
      claims.exp <= claims.iat ||
      claims.exp - claims.iat > ACCESS_TOKEN_SECONDS
    ) return null;
    return { userId: claims.sub, sessionId: claims.sid };
  } catch {
    return null;
  }
}
