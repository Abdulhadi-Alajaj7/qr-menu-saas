import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { User, RefreshSession } from '../models/index.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { ApiError } from '../utils/api-error.js';
import { invalid } from './rules.js';
import { merchantDto } from './admin.service.js';
import { reminderOverview, saveReminders, reminderLog, reminderCandidates } from './reminder-settings.js';

const noCache=(_req,res,next)=>{res.set('Cache-Control','no-store');next();};
const limit=()=>rateLimit({windowMs:60000,limit:120,standardHeaders:'draft-7',legacyHeaders:false});
const missing=()=>new ApiError(404,'MERCHANT_NOT_FOUND','Merchant not found');
const find=async id=>{
 if(!/^[a-f0-9]{24}$/i.test(id))throw missing();
 const u=await User.findOne({_id:id,role:'owner',loyalty:{$exists:true}}).lean();
 if(!u)throw missing();
 return u;
};
export function createLoyaltyRoutes({authService,adminService,reminderConfig}) {
  const router=Router();
  router.use(noCache,limit());
  router.get('/settings',async (_req,res)=>res.json(await adminService.publicSettings()));
  router.get('/me',requireAuth(authService),requireRoles('owner'),async (req,res)=>res.json({merchant:merchantDto(await find(req.auth.user.id))}));
  router.patch('/me/consent',requireAuth(authService),requireRoles('owner'),requireJson,async(req,res)=>{
    if(typeof req.body?.reminderConsent !== 'boolean') throw invalid('Consent must be explicit');
    const u=await find(req.auth.user.id);
    await User.updateOne({_id:u._id},{$set:{'loyalty.reminderConsent':req.body.reminderConsent},$inc:{'loyalty.revision':1}});
    res.json({merchant:merchantDto(await find(req.auth.user.id))});
  });
  router.post('/me/password',requireAuth(authService),requireRoles('owner'),requireJson,limit(),async(req,res)=>{
    const {currentPassword,newPassword}=req.body??{};
    if(typeof currentPassword!=='string'||currentPassword.length>256||typeof newPassword!=='string'||[...newPassword].length<15||[...newPassword].length>128||currentPassword===newPassword) throw invalid('Choose a different password with 15–128 characters');
    await find(req.auth.user.id);
    const u=await User.findById(req.auth.user.id).select('+passwordHash').lean();
    if(!await verifyPassword(currentPassword,u.passwordHash)) throw new ApiError(403,'INVALID_PASSWORD','Current password is incorrect');
    const passwordHash=await hashPassword(newPassword);
    await mongoose.connection.transaction(async session=>{
      const result=await User.updateOne({_id:u._id,passwordHash:u.passwordHash},{$set:{passwordHash,'loyalty.mustChangePassword':false},$inc:{'loyalty.revision':1,authEpoch:1}},{session});
      if(!result.modifiedCount) throw new ApiError(409,'CONCURRENT_CHANGE','Password changed; reload');
      await RefreshSession.updateMany({userId:u._id,_id:{$ne:req.auth.sessionId},revokedAt:null},{$set:{revokedAt:new Date()}},{session});
      await RefreshSession.updateOne({_id:req.auth.sessionId,userId:u._id,revokedAt:null},{$set:{authEpoch:(u.authEpoch??0)+1}},{session});
    });
    res.json({merchant:merchantDto(await find(req.auth.user.id))});
  });
  router.use('/admin',requireAuth(authService),requireRoles('super_admin'));
  const actor=req=>req.auth.user.id;
  router.get('/admin/reminder-settings',async(_req,res)=>res.json(await reminderOverview(reminderConfig)));
  router.put('/admin/reminder-settings',requireJson,async(req,res)=>res.json(await saveReminders(actor(req),req.body,reminderConfig)));
  router.get('/admin/reminder-candidates',async(req,res)=>res.json(await reminderCandidates(req.query)));
  router.get('/admin/reminder-log',async(req,res)=>res.json(await reminderLog(req.query)));
  router.get('/admin/overview',async(_req,res)=>res.json(await adminService.overview()));
  router.get('/admin/settings',async(_req,res)=>res.json(await adminService.settings()));
  router.put('/admin/settings',requireJson,async(req,res)=>res.json(await adminService.saveSettings(actor(req),req.body)));
  router.get('/admin/merchants',async(req,res)=>res.json(await adminService.listMerchants(req.query)));
  router.get('/admin/merchants/:id',async(req,res)=>res.json(await adminService.merchant(req.params.id)));
  router.post('/admin/merchants',requireJson,async(req,res)=>res.status(201).json(await adminService.createMerchant(actor(req),req.body)));
  router.patch('/admin/merchants/:id/profile',requireJson,async(req,res)=>res.json(await adminService.editMerchant(actor(req),req.params.id,req.body)));
  router.patch('/admin/merchants/:id/status',requireJson,async(req,res)=>res.json(await adminService.setStatus(actor(req),req.params.id,req.body)));
  router.post('/admin/merchants/:id/password',requireJson,async(req,res)=>res.json(await adminService.resetPassword(actor(req),req.params.id,req.body)));
  router.patch('/admin/merchants/:id/term',requireJson,async(req,res)=>res.json(await adminService.activate(actor(req),req.params.id,req.body)));
  router.patch('/admin/merchants/:id/correct',requireJson,async(req,res)=>res.json(await adminService.correctSubscription(actor(req),req.params.id,req.body)));
  router.patch('/admin/merchants/:id/end',requireJson,async(req,res)=>res.json(await adminService.endSubscription(actor(req),req.params.id,req.body)));
  router.get('/admin/audit',async(req,res)=>res.json(await adminService.audit(req.query)));
  router.post('/admin/password',requireJson,async(req,res)=>res.json(await adminService.changeAdminPassword(actor(req),req.auth.sessionId,req.body)));
  return router;
}
