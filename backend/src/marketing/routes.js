import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireAuth,requireRoles} from '../middleware/auth.js';
import {requireJson} from '../middleware/auth-validation.js';
import {createMarketingService} from './service.js';
const limit=n=>rateLimit({windowMs:60000,limit:n,standardHeaders:'draft-7',legacyHeaders:false});
export function createMarketingRoutes({authService,config,marketingService=createMarketingService(config)}){
 const r=Router(),s=marketingService,owner=[requireAuth(authService),requireRoles('owner')];
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();},limit(180));
 r.get('/owner',...owner,async(req,res)=>res.json(await s.overview(req.auth)));
 r.put('/owner/settings',...owner,requireJson,async(req,res)=>res.json(await s.saveSettings(req.auth,req.body)));
 r.post('/owner/campaigns',...owner,requireJson,limit(10),async(req,res)=>res.status(201).json(await s.createCampaign(req.auth,req.body)));
 r.post('/owner/campaigns/:id/cancel',...owner,requireJson,async(req,res)=>res.json(await s.cancelCampaign(req.auth,req.params.id)));
 r.post('/public/:slug/status',requireJson,async(req,res)=>res.json(await s.publicStatus(req.params.slug,req.body)));
 r.post('/public/:slug/subscribe',requireJson,limit(30),async(req,res)=>res.json(await s.subscribe(req.params.slug,req.body)));
 r.post('/public/:slug/unsubscribe',requireJson,limit(30),async(req,res)=>res.json(await s.unsubscribe(req.params.slug,req.body)));
 return r;
}
