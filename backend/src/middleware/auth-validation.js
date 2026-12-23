import { phoneNumber } from '../loyalty/rules.js';
import { ApiError } from '../utils/api-error.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalid = message => new ApiError(400, 'VALIDATION_ERROR', message);

export function requireJson(req, _res, next) {
  if (!req.is('application/json')) {
    throw new ApiError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Use application/json');
  }
  next();
}

// A non-simple header cannot be added by a cross-origin HTML form. Combined
// with strict same-site cookies and no cross-origin CORS grant, this protects
// the cookie-based refresh/logout endpoints against CSRF.
export function requireCookieActionHeader(req, _res, next) {
  if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
    throw new ApiError(403, 'CSRF_CHECK_FAILED', 'Missing required request header');
  }
  next();
}

function fields(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).some(key => !allowed.includes(key))) {
    throw invalid('Unexpected or invalid request fields');
  }
}

function email(value) {
  if (typeof value !== 'string') throw invalid('A valid email is required');
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 254 || !EMAIL.test(normalized)) throw invalid('A valid email is required');
  return normalized;
}

function password(value, minimum) {
  if (typeof value !== 'string' || [...value].length < minimum || [...value].length > 128) {
    throw invalid(`Password must contain ${minimum}-128 characters`);
  }
  return value;
}

export function registerInput(body) {
  fields(body, ['name', 'email', 'password']);
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) {
    throw invalid('Name must contain 1-120 characters');
  }
  return { name: body.name.trim(), email: email(body.email), password: password(body.password, 15) };
}

export function loginInput(body) {
  fields(body, ['email', 'password']);
  return { email: typeof body.email === "string" && !body.email.includes("@") ? phoneNumber(body.email) : email(body.email), password: password(body.password, 1) };
}
