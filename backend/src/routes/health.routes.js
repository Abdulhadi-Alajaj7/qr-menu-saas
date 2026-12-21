import { Router } from 'express';
import { databaseIsReady } from '../config/database.js';

export function createHealthRoutes(checkDatabase = databaseIsReady) {
  const router = Router();
  router.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

  // Liveness: confirms the HTTP process responds, even during database failure.
  router.get('/', (_req, res) => res.json({ status: 'ok' }));

  // Readiness: the database must respond to an actual ping.
  router.get('/ready', async (_req, res) => {
    let ready = false;
    try {
      ready = await checkDatabase();
    } catch {
      // A failed database probe is unavailable, not an unhandled HTTP error.
    }
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'unavailable',
      database: ready ? 'connected' : 'unavailable'
    });
  });

  return router;
}
