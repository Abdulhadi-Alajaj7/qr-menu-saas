import express, { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireOwnedRestaurant } from '../middleware/restaurant-access.js';
import { ApiError } from '../utils/api-error.js';
import { IMAGE_TYPES, MAX_UPLOAD_BYTES } from '../config/media.js';

function noStore(_req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

function limiter(limit) {
  return rateLimit({ windowMs: 60000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many image requests, try again later' } } });
}

function imageType(req, _res, next) {
  const type = req.is(IMAGE_TYPES);
  if (!type) throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Upload raw JPEG, PNG or WebP bytes');
  req.imageContentType = type;
  next();
}

function sendImage(res, data, publiclyAvailable = false) {
  if (publiclyAvailable) res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.type('image/webp').set('Content-Disposition', 'inline').send(data);
}

function pagination(query) {
  if (Object.keys(query).some(key => !['page', 'limit'].includes(key))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Unexpected query fields');
  }
  function int(value, fallback, max) {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value) || Number(value) > max) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid pagination');
    }
    return Number(value);
  }
  return { page: int(query.page, 1, 1000), limit: int(query.limit, 50, 100) };
}

export function createMediaUploadRoutes({ authService, restaurantService, mediaService }) {
  const router = Router({ mergeParams: true });
  router.use(noStore, requireAuth(authService), requireRoles('owner'), requireOwnedRestaurant(restaurantService));
  const uploadLimit = limiter(30);
  const raw = express.raw({ type: IMAGE_TYPES, limit: MAX_UPLOAD_BYTES, inflate: false });

  function upload(kind, product = false) {
    return async (req, res) => {
      const image = await mediaService.upload(req.auth.user.id, req.restaurant.id, kind,
        product ? req.params.productId : req.restaurant.id, req.body, req.imageContentType);
      res.status(201).json({ image });
    };
  }
  router.put('/logo', uploadLimit, imageType, raw, upload('logo'));
  router.put('/cover', uploadLimit, imageType, raw, upload('cover'));
  router.put('/products/:productId', uploadLimit, imageType, raw, upload('product', true));
  return router;
}

export function createOwnedMediaRoutes({ authService, mediaService }) {
  const router = Router();
  router.use(noStore, requireAuth(authService), requireRoles('owner'));
  router.get('/', async (req, res) => res.json(await mediaService.list(req.auth.user.id, pagination(req.query))));
  router.get('/:assetId', async (req, res) => sendImage(res, await mediaService.preview(req.auth.user.id, req.params.assetId)));
  router.delete('/:assetId', async (req, res) => {
    await mediaService.delete(req.auth.user.id, req.params.assetId);
    res.status(204).end();
  });
  return router;
}

export function createPublicMediaRoutes({ mediaService }) {
  const router = Router();
  router.use(noStore, limiter(1800));
  router.get('/:assetId', async (req, res) => sendImage(res, await mediaService.publicImage(req.params.assetId), true));
  return router;
}
