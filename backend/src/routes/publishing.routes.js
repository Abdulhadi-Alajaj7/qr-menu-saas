import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { requireOwnedRestaurant } from '../middleware/restaurant-access.js';
import { menuSettingsInput, publicMenuInput, emptyPublicationInput } from '../middleware/publishing-validation.js';

export function createPublishingRoutes({ authService, restaurantService, publishingService }) {
  const router = Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireAuth(authService), requireRoles('owner'), requireOwnedRestaurant(restaurantService));

  router.get('/', async (req, res) => {
    res.json(await publishingService.getSettings(req.auth.user.id, req.restaurant.id));
  });
  router.patch('/settings', requireJson, async (req, res) => {
    res.json(await publishingService.updateSettings(
      req.auth.user.id, req.restaurant.id, menuSettingsInput(req.body)
    ));
  });
  router.post('/publish', requireJson, async (req, res) => {
    emptyPublicationInput(req.body);
    res.json(await publishingService.publish(req.auth.user.id, req.restaurant.id));
  });
  router.post('/unpublish', requireJson, async (req, res) => {
    emptyPublicationInput(req.body);
    res.json(await publishingService.unpublish(req.auth.user.id, req.restaurant.id));
  });
  router.get('/qr', async (req, res) => {
    const { png, filename } = await publishingService.qrCode(req.auth.user.id, req.restaurant.id);
    res.type('png').attachment(filename).send(png);
  });
  return router;
}

export function createPublicMenuRoutes({ publishingService, analyticsService }) {
  const router = Router();
  router.use((_req, res, next) => {
    // Publication, visibility and price changes take effect without shared cache.
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(rateLimit({
    windowMs: 60 * 1000,
    limit: 600,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' } }
  }));
  router.get('/:slug', async (req, res) => {
    // Express also dispatches HEAD to GET handlers; only GET counts.
    const onView = req.method === 'GET' ? view => analyticsService.recordView(view) : undefined;
    res.json(await publishingService.getPublicMenu(req.params.slug, publicMenuInput(req.query), { onView }));
  });
  return router;
}
