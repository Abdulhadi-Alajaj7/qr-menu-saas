import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { requireOwnedRestaurant } from '../middleware/restaurant-access.js';
import { createRestaurantInput, listRestaurantInput, updateRestaurantInput } from '../middleware/restaurant-validation.js';

export function createRestaurantRoutes({ authService, restaurantService, subscriptionService }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireAuth(authService), requireRoles('owner'));

  router.post('/', requireJson, async (req, res) => {
    const input = createRestaurantInput(req.body);
    const ownerId = req.auth.user.id;
    const restaurant = await subscriptionService.withQuota(
      { ownerId, resource: 'restaurants' },
      session => restaurantService.create(ownerId, input, { session })
    );
    res.status(201).json({ restaurant });
  });

  router.get('/', async (req, res) => {
    res.json(await restaurantService.listOwned(req.auth.user.id, listRestaurantInput(req.query)));
  });

  router.get('/:restaurantId', requireOwnedRestaurant(restaurantService), (req, res) => {
    res.json({ restaurant: req.restaurant });
  });

  router.patch('/:restaurantId', requireJson, async (req, res) => {
    const restaurant = await restaurantService.updateOwned(
      req.auth.user.id, req.params.restaurantId, updateRestaurantInput(req.body)
    );
    res.json({ restaurant });
  });

  router.delete('/:restaurantId', async (req, res) => {
    await restaurantService.archiveOwned(req.auth.user.id, req.params.restaurantId);
    res.status(204).end();
  });

  return router;
}
