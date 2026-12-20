import { randomBytes } from 'node:crypto';
import { MAX_REFRESH_ROTATIONS } from '../src/utils/auth-tokens.js';

// This deterministic repository substitute models the persistence contract.
// It never contacts Atlas and is not used by the running application.
export function memoryAuthStore() {
  const users = new Map();
  const sessions = new Map();
  const active = (session, now) => Boolean(session && !session.revokedAt && session.expiresAt > now);

  return {
    users, sessions,
    async findUserByEmail(email) {
      return [...users.values()].find(user => user.email === email) ?? null;
    },
    async findUserById(id) {
      return users.get(id) ?? null;
    },
    async createUser(data) {
      if ([...users.values()].some(user => user.email === data.email)) {
        throw Object.assign(new Error('Duplicate'), { code: 11000 });
      }
      const user = { ...data, _id: randomBytes(12).toString('hex') };
      users.set(user._id, user);
      return user;
    },
    async createSession(data) {
      sessions.set(data.id, { ...data, usedTokenHashes: [], rotationCount: 0, revokedAt: null });
    },
    async rotateSession({ id, hash, newHash, now }) {
      const session = sessions.get(id);
      if (!active(session, now) || session.tokenHash !== hash || session.rotationCount >= MAX_REFRESH_ROTATIONS) return null;
      session.usedTokenHashes.push(hash);
      session.tokenHash = newHash;
      session.rotationCount++;
      return session;
    },
    async revokeReusedOrExhaustedSession({ id, hash, now }) {
      const session = sessions.get(id);
      if (session && (session.usedTokenHashes.includes(hash) ||
        (session.tokenHash === hash && session.rotationCount >= MAX_REFRESH_ROTATIONS))) session.revokedAt = now;
    },
    async revokeWithRefreshToken({ id, hash, now }) {
      const session = sessions.get(id);
      if (session && (session.tokenHash === hash || session.usedTokenHashes.includes(hash))) session.revokedAt = now;
    },
    async revokeById({ id, userId, now }) {
      const session = sessions.get(id);
      if (session && session.userId === userId) session.revokedAt = now;
    },
    async findActiveSession({ id, userId, now }) {
      const session = sessions.get(id);
      return active(session, now) && session.userId === userId ? session : null;
    }
  };
}
