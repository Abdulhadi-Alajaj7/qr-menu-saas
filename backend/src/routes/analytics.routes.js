import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireOwnedRestaurant } from '../middleware/restaurant-access.js';
import { ApiError } from '../utils/api-error.js';

function rangeInput(query) {
  if (Object.keys(query).some(key => key !== 'days') ||
      (query.days !== undefined && (typeof query.days !== 'string' || !/^(?:[1-9]|[1-8][0-9]|90)$/.test(query.days)))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'days must be an integer from 1 to 90');
  }
  return { days: query.days === undefined ? 30 : Number(query.days) };
}

export function createAnalyticsRoutes({ authService, restaurantService, analyticsService }) {
  const router = Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireAuth(authService), requireRoles('owner'), requireOwnedRestaurant(restaurantService));
  router.get('/', async (req, res) => {
    res.json(await analyticsService.getOverview(req.restaurant.id, rangeInput(req.query)));
  });
  return router;
}
