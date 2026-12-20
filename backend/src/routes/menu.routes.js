import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { requireOwnedRestaurant } from '../middleware/restaurant-access.js';
import {
  createCategoryInput, updateCategoryInput, listCategoryInput,
  createProductInput, updateProductInput, listProductInput
} from '../middleware/menu-validation.js';

export function createMenuRoutes({ authService, restaurantService, menuService, subscriptionService }) {
  const router = Router({ mergeParams: true });
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(requireAuth(authService), requireRoles('owner'), requireOwnedRestaurant(restaurantService));

  router.post('/categories', requireJson, async (req, res) => {
    const input = createCategoryInput(req.body);
    const category = await subscriptionService.withQuota(
      { ownerId: req.auth.user.id, restaurantId: req.restaurant.id, resource: 'categories' },
      session => menuService.createCategory(req.restaurant, input, { session })
    );
    res.status(201).json({ category });
  });
  router.get('/categories', async (req, res) => {
    res.json(await menuService.listCategories(req.restaurant, listCategoryInput(req.query)));
  });
  router.get('/categories/:categoryId', async (req, res) => {
    res.json({ category: await menuService.getCategory(req.restaurant, req.params.categoryId) });
  });
  router.patch('/categories/:categoryId', requireJson, async (req, res) => {
    res.json({ category: await menuService.updateCategory(req.restaurant, req.params.categoryId, updateCategoryInput(req.body)) });
  });
  router.delete('/categories/:categoryId', async (req, res) => {
    await menuService.archiveCategory(req.restaurant, req.params.categoryId);
    res.status(204).end();
  });

  router.post('/products', requireJson, async (req, res) => {
    const input = createProductInput(req.body);
    const product = await subscriptionService.withQuota(
      { ownerId: req.auth.user.id, restaurantId: req.restaurant.id, resource: 'products' },
      session => menuService.createProduct(req.restaurant, input, { session })
    );
    res.status(201).json({ product });
  });
  router.get('/products', async (req, res) => {
    res.json(await menuService.listProducts(req.restaurant, listProductInput(req.query)));
  });
  router.get('/products/:productId', async (req, res) => {
    res.json({ product: await menuService.getProduct(req.restaurant, req.params.productId) });
  });
  router.patch('/products/:productId', requireJson, async (req, res) => {
    res.json({ product: await menuService.updateProduct(req.restaurant, req.params.productId, updateProductInput(req.body)) });
  });
  router.delete('/products/:productId', async (req, res) => {
    await menuService.archiveProduct(req.restaurant, req.params.productId);
    res.status(204).end();
  });

  return router;
}
