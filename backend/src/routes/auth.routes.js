import { Router } from 'express';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import { bearerToken, requireAuth } from '../middleware/auth.js';
import { loginInput, requireJson, requireCookieActionHeader } from '../middleware/auth-validation.js';

export const REFRESH_COOKIE = 'vefa_refresh';

function authLimiter(limit) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' } }
  });
}

export function createAuthRoutes({ service, production }) {
  const router = Router();
  const credentialLimiter = authLimiter(15);
  const sessionLimiter = authLimiter(120);
  const cookieOptions = {
    httpOnly: true,
    secure: production,
    sameSite: 'strict',
    path: '/api/v1/auth'
  };

  router.use(cookieParser());
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  function sendSession(res, session, status = 200) {
    const { refreshToken, refreshExpiresAt, ...publicSession } = session;
    res.cookie(REFRESH_COOKIE, refreshToken, { ...cookieOptions, expires: refreshExpiresAt });
    res.status(status).json(publicSession);
  }

  router.post('/register', credentialLimiter, requireJson, async (req, res) => {
    res.status(403).json({error:{code:'REGISTRATION_CLOSED',message:'Request an account via WhatsApp'}});
  });

  router.post('/login', credentialLimiter, requireJson, async (req, res) => {
    sendSession(res, await service.login(loginInput(req.body)));
  });

  router.post('/refresh', sessionLimiter, requireJson, requireCookieActionHeader, async (req, res) => {
    try {
      sendSession(res, await service.refresh(req.cookies[REFRESH_COOKIE]));
    } catch (error) {
      if (error?.status === 401) res.clearCookie(REFRESH_COOKIE, cookieOptions);
      throw error;
    }
  });

  router.post('/logout', sessionLimiter, requireJson, requireCookieActionHeader, async (req, res) => {
    await service.logout(req.cookies[REFRESH_COOKIE], bearerToken(req));
    res.clearCookie(REFRESH_COOKIE, cookieOptions);
    res.status(204).end();
  });

  router.get('/me', requireAuth(service), (req, res) => {
    res.json({ user: req.auth.user });
  });

  return router;
}
