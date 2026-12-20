import express from 'express';
import helmet from 'helmet';
import { createHealthRoutes } from './routes/health.routes.js';
import { notFound, errorHandler } from './middleware/errors.js';

export function createApp({ checkDatabase } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use('/api/v1/health', createHealthRoutes(checkDatabase));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
