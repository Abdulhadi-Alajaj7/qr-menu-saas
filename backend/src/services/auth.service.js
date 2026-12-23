import { ApiError, unauthorized } from '../utils/api-error.js';
import { verifyPassword } from '../utils/password.js';
import {
  ACCESS_TOKEN_SECONDS, REFRESH_TOKEN_MS, newSessionId, newRefreshToken,
  parseRefreshToken, signAccessToken, verifyAccessToken
} from '../utils/auth-tokens.js';
import { createMongoAuthStore } from './auth.store.js';

const usable = user => user && user.status==='active' && (user.role!=='owner'||user.loyalty) && (user.role!=='cashier'||user.staff);
const invalidCredentials = () => new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

function publicUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    ...(user.loyalty ? { merchant: true, phone: user.phone } : {}),
    ...(user.role==='cashier' && user.staff ? {cashier:true} : {})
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
      id, userId: String(user._id), authEpoch:user.authEpoch??0, tokenHash: parseRefreshToken(refreshToken).hash, expiresAt
    });
    return response(user, id, refreshToken, expiresAt, time);
  }

  return {
    async login({ email, password }) {
      const user = await (email.includes("@") ? store.findUserByEmail(email) : store.findUserByPhone?.(email));
      const valid = await verifyPassword(password, user?.passwordHash);
      if (!usable(user) || !valid || (user.role==='owner' && email.includes('@'))) throw invalidCredentials();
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
      if (!usable(user) || (session.authEpoch??0)!==(user.authEpoch??0)) {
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
      if (!session || !usable(user) || (session.authEpoch??0)!==(user.authEpoch??0)) throw unauthorized();
      return { user: publicUser(user), sessionId: claims.sessionId, authEpoch:user.authEpoch??0 };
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
