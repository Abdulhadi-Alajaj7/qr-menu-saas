import axios from 'axios';
import { authActions, store } from './store.js';

const options = {
  baseURL: '/api/v1',
  withCredentials: true,
  timeout: 10_000,
  headers: { Accept: 'application/json' },
};
// Dedicated session transport never goes through the protected-response
// interceptor. Cookie actions require both JSON and the CSRF header.
const sessionHttp = axios.create({
  ...options,
  headers: { ...options.headers, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
});
export const api = axios.create(options);

const current = () => store.getState().auth;
const dispatch = (action) => store.dispatch(action);
const lockName = 'vefa-loyalty-auth-cookie-v1';
let queue = Promise.resolve();
let refreshPending = null;

const canLock = () => typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function';

function cookieOperation(task) {
  // One FIFO per tab plus a same-origin Web Lock across browser tabs. Rotating
  // a consumed refresh token concurrently would otherwise revoke the session.
  const operation = queue.then(() => canLock() ? navigator.locks.request(lockName, task) : task());
  queue = operation.catch(() => {});
  return operation;
}

let channel = null;
if (typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function') {
  channel = new window.BroadcastChannel('vefa-loyalty-session-v1');
  channel.onmessage = ({ data }) => {
    if (data?.type !== 'session-changed') return;
    // Never share bearer tokens, identities, or cookie values across tabs.
    // If the browser has Web Locks, discover the currently authoritative
    // cookie under that lock. Older browsers clear local state instead.
    dispatch(authActions.anonymous());
    if (canLock()) refreshSession({ checking: true }).catch(() => {});
  };
}
function publish() { channel?.postMessage({ type: 'session-changed' }); }

export function normalizeUser(user) {
  if (!user || typeof user.id !== 'string' || !user.id || typeof user.name !== 'string' ||
    typeof user.email !== 'string' || !['owner', 'super_admin', 'cashier'].includes(user.role) || user.status !== 'active') {
    throw new Error('Invalid session response');
  }
  return { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status, ...(user.merchant===true?{merchant:true,phone:user.phone}:{}) };
}

export function normalizeSession(data) {
  if (typeof data?.accessToken !== 'string' || !data.accessToken ||
      !Number.isSafeInteger(data.expiresIn) || data.expiresIn <= 0) throw new Error('Invalid session response');
  return { user: normalizeUser(data.user), accessToken: data.accessToken, expiresIn: data.expiresIn };
}

export function labelError(error) {
  const status = error?.response?.status;
  const code = error?.response?.data?.error?.code;
  if (status === 401 && code === 'INVALID_CREDENTIALS') return 'credentials';
  if (status === 409 && code === 'EMAIL_IN_USE') return 'emailInUse';
  if (status === 400) return 'invalid';
  if (status === 429) return 'rateLimited';
  if (status === 403) return 'forbidden';
  if (!error?.response || status >= 500) return 'connection';
  return 'unexpected';
}

function accept(data) {
  const session = normalizeSession(data);
  dispatch(authActions.authenticated(session));
  return session;
}

export function refreshSession({ checking = false } = {}) {
  if (refreshPending) return refreshPending;
  if (checking) dispatch(authActions.checking());
  const operation = cookieOperation(async () => {
    try {
      const response = await sessionHttp.post('/auth/refresh', {});
      return accept(response.data);
    } catch (error) {
      if (error?.response?.status === 401) {
        dispatch(authActions.anonymous());
        return null;
      }
      dispatch(authActions.unavailable());
      throw error;
    }
  });
  refreshPending = operation;
  // Use both resolution paths without leaving an unhandled rejected finally.
  operation.then(() => { if (refreshPending === operation) refreshPending = null; },
    () => { if (refreshPending === operation) refreshPending = null; });
  return operation;
}

export function ensureSession() {
  if (current().phase === 'idle') return refreshSession({ checking: true });
  return refreshPending ?? Promise.resolve(null);
}

export function retrySession() {
  return refreshSession({ checking: true });
}

export function authenticate(mode, values) {
  if (!['login', 'register'].includes(mode)) throw new Error('Invalid auth action');
  // Explicit allowlist: never send confirmPassword, client role, or UI state.
  const body = { email: values.email.trim().toLowerCase(), password: values.password };
  if (mode === 'register') body.name = values.name.trim();
  return cookieOperation(async () => {
    const response = await sessionHttp.post('/auth/' + mode, body);
    const session = accept(response.data);
    publish();
    return session.user;
  });
}

export function logout() {
  return cookieOperation(async () => {
    const token = current().accessToken;
    // A network failure must not be presented as a confirmed sign-out.
    await sessionHttp.post('/auth/logout', {}, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    dispatch(authActions.anonymous());
    publish();
  });
}

api.interceptors.request.use((config) => {
  // A private API client must not leak bearer tokens to arbitrary origins.
  if (!config.url?.startsWith('/') || config.url.startsWith('//') || config.url.includes('\\') ||
    config.baseURL !== '/api/v1') {
    throw new Error('Only same-origin API paths are allowed');
  }
  const { user, accessToken } = current();
  if (user && accessToken) {
    config.headers.set('Authorization', 'Bearer ' + accessToken);
    config._authUserId = user.id;
    config._authToken = accessToken;
  }
  return config;
});

function changedSession(config) {
  return Boolean(config?._authUserId && current().user?.id !== config._authUserId);
}
api.interceptors.response.use((response) => {
  // Never deliver an old account's response after a cross-tab identity change.
  if (changedSession(response.config)) throw new axios.CanceledError('Account changed');
  return response;
}, async (error) => {
  const config = error.config;
  if (!config?._authToken || error.response?.status !== 401 || changedSession(config)) throw error;
  if (config._retried) {
    if (current().accessToken === config._authToken) dispatch(authActions.anonymous());
    throw error;
  }
  config._retried = true;
  // Other failing requests may already have renewed the same session.
  if (current().accessToken === config._authToken) await refreshSession();
  if (changedSession(config) || !current().accessToken) throw error;
  return api.request(config);
});

export async function verifyProfile() {
  const { data } = await api.get('/auth/me');
  const user = normalizeUser(data.user);
  if (current().user?.id !== user.id) throw new axios.CanceledError('Account changed');
  dispatch(authActions.profileUpdated(user));
  return user;
}
