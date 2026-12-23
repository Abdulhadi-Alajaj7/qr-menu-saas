import { ApiError, unauthorized } from '../utils/api-error.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import {
  ACCESS_TOKEN_SECONDS, REFRESH_TOKEN_MS, newSessionId, newRefreshToken,
  parseRefreshToken, signAccessToken, verifyAccessToken
} from '../utils/auth-tokens.js';
import { createMongoAuthStore } from './auth.store.js';

const conflict = () => new ApiError(409, 'EMAIL_IN_USE', 'Email already registered');
const invalidCredentials = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    ...(user.loyalty ? { merchant: true, phone: user.phone } : {})
  };
}

export function createAuthService({ secret, store = createMongoAuthStore(), clock = Date.now }) {
  function response(user, sessionId, refreshToken, expiresAt, time) {
    return {
      user: publicUser(user),
      accessToken: signAccessToken(String(user._id), sessionId, secret, time),
      expiresIn: ACCESS_TOKEN_SECONDS,
      refreshToken,
      refreshExpiresAt: new Date(expiresAt)
    };
  }

  async function issueSession(user) {
    const time = clock();
    const id = newSessionId();
    const refreshToken = newRefreshToken(id);
    const expiresAt = new Date(time + REFRESH_TOKEN_MS);
    await store.createSession({
      id, userId: String(user._id), tokenHash: parseRefreshToken(refreshToken).hash, expiresAt
    });
    return response(user, id, refreshToken, expiresAt, time);
  }

  return {
    async register({ name, email, password }) {
      if (await store.findUserByEmail(email)) throw conflict();
      const passwordHash = await hashPassword(password);
      let user;
      try {
        // Public registration can never select a privileged role.
        user = await store.createUser({ name, email, passwordHash, role: 'owner', status: 'active' });
      } catch (error) {
        if (error?.code === 11000) throw conflict();
        throw error;
      }
      return issueSession(user);
    },

    async login({ email, password }) {
      const user = await (email.includes("@") ? store.findUserByEmail(email) : store.findUserByPhone?.(email));
      const valid = await verifyPassword(password, user?.passwordHash);
      if (!user || !valid || user.status !== 'active' || (user.loyalty && email.includes('@'))) throw invalidCredentials();
      return issueSession(user);
    },

    async refresh(refreshToken) {
      const parsed = parseRefreshToken(refreshToken);
      if (!parsed) throw unauthorized();
      const time = clock();
      const now = new Date(time);
      const nextToken = newRefreshToken(parsed.id);
      const nextHash = parseRefreshToken(nextToken).hash;
      const session = await store.rotateSession({
        ...parsed, newHash: nextHash, now
      });
      if (!session) {
        // Known replay of an already-consumed token revokes the entire session.
        // Unknown tokens never revoke a session based on its public identifier.
        await store.revokeReusedOrExhaustedSession({ ...parsed, now });
        throw unauthorized();
      }
      const user = await store.findUserById(String(session.userId));
      if (!user || user.status !== 'active') {
        await store.revokeById({ id: parsed.id, userId: String(session.userId), now });
        throw unauthorized();
      }
      return response(user, parsed.id, nextToken, session.expiresAt, time);
    },

    async authenticate(accessToken) {
      const time = clock();
      const claims = verifyAccessToken(accessToken, secret, time);
      if (!claims) throw unauthorized();
      const [session, user] = await Promise.all([
        store.findActiveSession({ id: claims.sessionId, userId: claims.userId, now: new Date(time) }),
        store.findUserById(claims.userId)
      ]);
      if (!session || !user || user.status !== 'active') throw unauthorized();
      return { user: publicUser(user), sessionId: claims.sessionId };
    },

    async logout(refreshToken, accessToken) {
      const time = clock();
      const now = new Date(time);
      const parsed = parseRefreshToken(refreshToken);
      if (parsed) {
        await store.revokeWithRefreshToken({ ...parsed, now });
      }
      // Also supports logout when the browser cookie is missing but a valid
      // signed access token still identifies the current session.
      const claims = verifyAccessToken(accessToken, secret, time);
      if (claims && (!parsed || parsed.id === claims.sessionId)) {
        await store.revokeById({ id: claims.sessionId, userId: claims.userId, now });
      }
    }
  };
}
