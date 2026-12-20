import { ApiError, unauthorized } from '../utils/api-error.js';

export function bearerToken(req) {
  const header = req.get('authorization');
  if (typeof header !== 'string') return null;
  return /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header)?.[1] ?? null;
}

export function requireAuth(service) {
  return async (req, _res, next) => {
    const token = bearerToken(req);
    if (!token) throw unauthorized();
    req.auth = await service.authenticate(token);
    next();
  };
}

export function requireRoles(...roles) {
  return (req, _res, next) => {
    if (!req.auth) throw unauthorized();
    if (!roles.includes(req.auth.user.role)) {
      throw new ApiError(403, 'FORBIDDEN', 'Insufficient permissions');
    }
    next();
  };
}
