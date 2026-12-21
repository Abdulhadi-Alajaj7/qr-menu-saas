import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { ownerListInput, restaurantListInput, auditListInput } from '../middleware/admin-validation.js';

export function createAdminRoutes({ authService, adminService }) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.use(requireAuth(authService), requireRoles('super_admin'));
  router.use(rateLimit({
    windowMs: 60000, limit: 180, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many administration requests, try again later' } }
  }));

  router.get('/overview', async (_req, res) => res.json(await adminService.overview()));
  router.get('/owners', async (req, res) => res.json(await adminService.listOwners(ownerListInput(req.query))));
  router.get('/owners/:ownerId', async (req, res) => res.json(await adminService.getOwner(req.params.ownerId)));
  router.patch('/owners/:ownerId/status', requireJson, async (req, res) =>
    res.json(await adminService.setOwnerStatus(req.auth.user.id, req.params.ownerId, req.body)));
  router.patch('/owners/:ownerId/subscription', requireJson, async (req, res) =>
    res.json(await adminService.assignSubscription(req.auth.user.id, req.params.ownerId, req.body)));
  router.get('/restaurants', async (req, res) => res.json(await adminService.listRestaurants(restaurantListInput(req.query))));
  router.get('/restaurants/:restaurantId', async (req, res) => res.json(await adminService.getRestaurant(req.params.restaurantId)));
  router.patch('/restaurants/:restaurantId/moderation', requireJson, async (req, res) =>
    res.json(await adminService.setRestaurantModeration(req.auth.user.id, req.params.restaurantId, req.body)));
  router.get('/audit', async (req, res) => res.json(await adminService.listAudit(auditListInput(req.query))));
  return router;
}
