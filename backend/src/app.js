import express from 'express';
import helmet from 'helmet';
import { createHealthRoutes } from './routes/health.routes.js';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createAuthService } from './services/auth.service.js';
import { createRestaurantRoutes } from './routes/restaurant.routes.js';
import { createRestaurantService } from './services/restaurant.service.js';
import { notFound, errorHandler } from './middleware/errors.js';

export function createApp({ config, checkDatabase, authService, restaurantService } = {}) {
  if (!config) throw new Error('App configuration is required');
  const service = authService ?? createAuthService({ secret: config.jwtAccessSecret });
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', createHealthRoutes(checkDatabase));
  app.use('/api/v1/auth', createAuthRoutes({
    service,
    production: config.nodeEnv === 'production'
  }));
  app.use('/api/v1/restaurants', createRestaurantRoutes({
    authService: service,
    restaurantService: restaurantService ?? createRestaurantService()
  }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
