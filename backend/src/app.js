import express from 'express';
import helmet from 'helmet';
import { createHealthRoutes } from './routes/health.routes.js';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createAuthService } from './services/auth.service.js';
import { createRestaurantRoutes } from './routes/restaurant.routes.js';
import { createRestaurantService } from './services/restaurant.service.js';
import { createMenuRoutes } from './routes/menu.routes.js';
import { createMenuService } from './services/menu.service.js';
import { createPublishingRoutes, createPublicMenuRoutes } from './routes/publishing.routes.js';
import { createPublishingService } from './services/publishing.service.js';
import { createSubscriptionRoutes } from './routes/subscription.routes.js';
import { createSubscriptionService } from './services/subscription.service.js';
import { createAnalyticsRoutes } from './routes/analytics.routes.js';
import { createAnalyticsService } from './services/analytics.service.js';
import { createMediaUploadRoutes, createOwnedMediaRoutes, createPublicMediaRoutes } from './routes/media.routes.js';
import { createMediaService } from './services/media.service.js';
import { createAdminRoutes } from './routes/admin.routes.js';
import { createAdminService } from './services/admin.service.js';
import { createLoyaltyRoutes } from './loyalty/routes.js';
import { notFound, errorHandler } from './middleware/errors.js';

export function createApp({ config, checkDatabase, authService, restaurantService, menuService, publishingService, subscriptionService, analyticsService, mediaService, adminService } = {}) {
  if (!config) throw new Error('App configuration is required');
  const service = authService ?? createAuthService({ secret: config.jwtAccessSecret });
  const restaurants = restaurantService ?? createRestaurantService();
  const publishing = publishingService ?? createPublishingService({ publicMenuBaseUrl: config.publicMenuBaseUrl });
  const subscriptions = subscriptionService ?? createSubscriptionService({
    mockPaymentsEnabled: config.nodeEnv !== 'production' && (config.mockPaymentsEnabled ?? true)
  });
  const analytics = analyticsService ?? createAnalyticsService();
  const media = mediaService ?? createMediaService();
  const admin = adminService ?? createAdminService();
  const app = express();
  app.disable('x-powered-by');
  // Never trust forwarded IP headers by default. Configure only for a fixed
  // number of trusted reverse proxies with direct API access blocked.
  app.set('trust proxy', config.trustProxyHops || false);
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', createHealthRoutes(checkDatabase));
  app.use('/api/v1/auth', createAuthRoutes({
    service,
    production: config.nodeEnv === 'production'
  }));
  app.use('/api/v1/loyalty', createLoyaltyRoutes({authService:service}));
  // Prevent newly provisioned loyalty merchants from using legacy menu and mock-checkout APIs.
  app.use(['/api/v1/restaurants','/api/v1/media','/api/v1/subscriptions'], async (req,res,next)=>{
    const token=req.get('authorization');
    if(token?.startsWith('Bearer ')){
      const auth=await service.authenticate(token.slice(7));
      if(auth.user.merchant) return res.status(403).json({error:{code:'LEGACY_MODULE_UNAVAILABLE'}});
    }
    next();
  });
  app.use('/api/v1/admin', createAdminRoutes({ authService: service, adminService: admin }));
  app.use('/api/v1/subscriptions', createSubscriptionRoutes({ authService: service, subscriptionService: subscriptions }));
  app.use('/api/v1/media', createOwnedMediaRoutes({ authService: service, mediaService: media }));
  app.use('/api/v1/public/media', createPublicMediaRoutes({ mediaService: media }));
  app.use('/api/v1/restaurants/:restaurantId/media', createMediaUploadRoutes({
    authService: service, restaurantService: restaurants, mediaService: media
  }));
  app.use('/api/v1/public/menus', createPublicMenuRoutes({ publishingService: publishing, analyticsService: analytics }));
  app.use('/api/v1/restaurants/:restaurantId/analytics', createAnalyticsRoutes({
    authService: service, restaurantService: restaurants, analyticsService: analytics
  }));
  app.use('/api/v1/restaurants/:restaurantId/publishing', createPublishingRoutes({
    authService: service, restaurantService: restaurants, publishingService: publishing
  }));
  app.use('/api/v1/restaurants/:restaurantId/menu', createMenuRoutes({
    authService: service,
    restaurantService: restaurants,
    menuService: menuService ?? createMenuService(),
    subscriptionService: subscriptions
  }));
  app.use('/api/v1/restaurants', createRestaurantRoutes({
    authService: service,
    restaurantService: restaurants,
    subscriptionService: subscriptions
  }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
