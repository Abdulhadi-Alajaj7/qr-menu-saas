import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { mockCheckoutInput, cancelInput } from '../middleware/subscription-validation.js';

export function createSubscriptionRoutes({ authService, subscriptionService }) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Plan information is intended for the public sales/landing page.
  router.get('/plans', (_req, res) => res.json(subscriptionService.listPlans()));

  router.use(requireAuth(authService), requireRoles('owner'));

  router.get('/me', async (req, res) => res.json(await subscriptionService.getMine(req.auth.user.id)));
  router.get('/usage/:restaurantId', async (req, res) => {
    res.json(await subscriptionService.getRestaurantUsage(req.auth.user.id, req.params.restaurantId));
  });

  const checkoutLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' } }
  });

  router.post('/mock-checkout', checkoutLimiter, requireJson, async (req, res) => {
    const result = await subscriptionService.mockCheckout(req.auth.user.id, mockCheckoutInput(req.body));
    res.status(result.replayed ? 200 : 201).json(result);
  });

  router.post('/cancel', requireJson, async (req, res) => {
    cancelInput(req.body);
    res.json(await subscriptionService.cancel(req.auth.user.id));
  });

  return router;
}
