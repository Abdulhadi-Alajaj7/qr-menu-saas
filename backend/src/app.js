import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createReminderWebhook } from './loyalty/reminder-webhook.js';
import helmet from 'helmet';
import { createHealthRoutes } from './routes/health.routes.js';
import { createAuthRoutes } from './routes/auth.routes.js';
import { createAuthService } from './services/auth.service.js';
import { createLoyaltyRoutes } from './loyalty/routes.js';
import { createAdminService } from './loyalty/admin.service.js';
import { createProgramRoutes } from './program/routes.js';
import { createAppleRoutes } from './wallet/apple-routes.js';
import { createWalletRoutes } from './wallet/routes.js';
import { createMarketingRoutes } from './marketing/routes.js';
import { notFound, errorHandler } from './middleware/errors.js';

export function createApp({ config, checkDatabase, authService, adminService, programService, marketingConfig, marketingService, walletConfig, walletService, appleWalletConfig, appleWalletService, reminderConfig, frontendDir } = {}) {
  if (!config) throw new Error('App configuration is required');
  const service=authService??createAuthService({secret:config.jwtAccessSecret});
  const admin=adminService??createAdminService();
  const app=express();
  app.disable('x-powered-by');
  app.set('trust proxy',config.trustProxyHops||false);
  app.use(helmet());
  app.use('/api/v1/loyalty/whatsapp/webhook', createReminderWebhook(reminderConfig));
  app.use(express.json({limit:'100kb'}));
  app.use('/api/v1/health',createHealthRoutes(checkDatabase));
  app.use('/api/v1/auth',createAuthRoutes({service,production:config.nodeEnv==='production'}));
  app.use('/api/v1/loyalty',createLoyaltyRoutes({authService:service,adminService:admin,reminderConfig}));
  app.use('/api/v1/program',createProgramRoutes({authService:service,programService}));
  app.use('/api/v1/marketing',createMarketingRoutes({authService:service,config:marketingConfig,marketingService}));
  app.use('/api/v1/wallet',createAppleRoutes({config:appleWalletConfig,service:appleWalletService}));
  app.use('/api/v1/wallet',createWalletRoutes({config:walletConfig,service:walletService}));
  // Keep every unknown API route JSON-only; never fall through to SPA HTML.
  app.use('/api',notFound);
  if(config.serveFrontend){
    const root=frontendDir??fileURLToPath(new URL('../../frontend/dist/',import.meta.url));
    const index=path.join(root,'index.html');
    if(!existsSync(index))throw new Error('Frontend build missing. Run npm run build in frontend.');
    app.use(express.static(root,{index:false,redirect:false,dotfiles:'deny',setHeaders(res,file){
      const rel=path.relative(root,file);
      res.setHeader('Cache-Control',rel.startsWith('assets'+path.sep)?'public, max-age=31536000, immutable':'no-cache');
    }}));
    app.get(/.*/, (req,res,next)=>{
      if(!req.accepts('html')||path.extname(req.path)||req.path.split('/').some(segment=>segment.startsWith('.')))return next();
      res.set('Cache-Control','no-store').sendFile(index);
    });
  }
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
