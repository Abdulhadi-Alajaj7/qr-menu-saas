import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {requireAuth,requireRoles} from '../middleware/auth.js';
import {requireJson} from '../middleware/auth-validation.js';
import {createProgramService} from './service.js';
const limit=n=>rateLimit({windowMs:60000,limit:n,standardHeaders:'draft-7',legacyHeaders:false});
export function createProgramRoutes({authService,programService=createProgramService()}){
 const r=Router(),s=programService;
 r.use((_req,res,next)=>{res.set('Cache-Control','no-store');next();},limit(300));
 const owner=[requireAuth(authService),requireRoles('owner')],cashier=[requireAuth(authService),requireRoles('owner','cashier')];
 r.get('/public/:slug/manifest',async(req,res)=>{
  const {program}=await s.publicProgram(req.params.slug);
  const path='/card/'+program.slug;
  res.type('application/manifest+json').json({id:path,name:program.name+' · Vefa',short_name:program.name.slice(0,24),start_url:path,scope:'/',display:'standalone',theme_color:program.color,background_color:'#f4f6f0',icons:[{src:'/icons/vefa-192.png',sizes:'192x192',type:'image/png'},{src:'/icons/vefa-512.png',sizes:'512x512',type:'image/png'}]});
 });
 r.get('/public/:slug',async(req,res)=>res.json(await s.publicProgram(req.params.slug)));
 r.post('/public/:slug/card',requireJson,limit(180),async(req,res)=>res.json(await s.publicCard(req.params.slug,req.body)));
 r.post('/public/:slug/recovery/key',requireJson,limit(10),async(req,res)=>res.json(await s.setRecoveryKey(req.params.slug,req.body)));
 r.post('/public/:slug/recovery/restore',requireJson,limit(10),async(req,res)=>res.json(await s.restoreCard(req.params.slug,req.body)));
 r.get('/owner/analytics',...owner,limit(30),async(req,res)=>res.json(await s.analytics(req.auth,req.query)));
 r.get('/owner/overview',...owner,async(req,res)=>res.json(await s.overview(req.auth)));
 r.put('/owner/program',...owner,requireJson,async(req,res)=>res.json(await s.saveProgram(req.auth,req.body)));
 r.get('/owner/cards',...owner,async(req,res)=>res.json(await s.records(req.auth,req.query,'cards')));
 r.get('/owner/events',...owner,async(req,res)=>res.json(await s.records(req.auth,req.query,'events')));
 r.get('/owner/staff',...owner,async(req,res)=>res.json(await s.staff(req.auth)));
 r.post('/owner/staff',...owner,requireJson,limit(20),async(req,res)=>res.status(201).json(await s.createStaff(req.auth,req.body)));
 r.patch('/owner/staff/:id',...owner,requireJson,async(req,res)=>res.json(await s.updateStaff(req.auth,req.params.id,req.body)));
 r.post('/owner/staff/:id/password',...owner,requireJson,limit(20),async(req,res)=>res.json(await s.updateStaff(req.auth,req.params.id,req.body,true)));
 r.get('/cashier/status',...cashier,async(req,res)=>res.json(await s.cashierStatus(req.auth)));
 r.post('/cashier/lookup',...cashier,requireJson,async(req,res)=>res.json(await s.lookup(req.auth,req.body)));
 r.post('/cashier/cards/:id/operate',...cashier,requireJson,async(req,res)=>res.json(await s.operate(req.auth,req.params.id,req.body)));
 r.post('/cashier/password',requireAuth(authService),requireRoles('cashier'),requireJson,limit(10),async(req,res)=>res.json(await s.changeCashierPassword(req.auth,req.body)));
 return r;
}
