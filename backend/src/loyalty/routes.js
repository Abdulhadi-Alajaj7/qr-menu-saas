import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { User, RefreshSession } from '../models/index.js';
import { LoyaltySettings } from '../models/loyalty-settings.model.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireJson } from '../middleware/auth-validation.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { ApiError } from '../utils/api-error.js';
import { DAY, LOCALES, TERMS, phoneNumber, text, invalid, termEnd, membershipStatus, defaultSettings, settingsInput, publicSettings } from './rules.js';

const noCache = (_req,res,next) => {res.set('Cache-Control','no-store');next();};
const limit = () => rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-7',legacyHeaders:false});
const missing = () => new ApiError(404,'MERCHANT_NOT_FOUND','Merchant not found');
const merchant = u => ({
  id:String(u._id), name:u.name, phone:u.phone, accountStatus:u.status,
  businessName:u.loyalty.businessName, locale:u.loyalty.locale,
  reminderConsent:u.loyalty.reminderConsent, phoneVerifiedAt:u.loyalty.phoneVerifiedAt,
  term:u.loyalty.term, periodStart:u.loyalty.periodStart, periodEnd:u.loyalty.periodEnd,
  status:membershipStatus(u.loyalty), mustChangePassword:u.loyalty.mustChangePassword,
  notices:Object.fromEntries(Object.entries(u.loyalty.notices??{}).map(([k,v])=>[k,{state:v.state,at:v.at}]))
});
const find = async id => {
  if (!/^[a-f0-9]{24}$/i.test(id)) throw missing();
  const user = await User.findOne({_id:id,role:'owner',loyalty:{$exists:true}}).lean();
  if (!user) throw missing();
  return user;
};
async function settings() {
  const saved = await LoyaltySettings.findById('commercial').lean();
  if (saved) return {contactPhone:saved.contactPhone,plans:saved.plans};
  let fallback = '';
  try { fallback = phoneNumber(process.env.LOYALTY_CONTACT_PHONE); } catch {}
  return defaultSettings(fallback);
}
export function createLoyaltyRoutes({authService}) {
  const router=Router();
  router.use(noCache,limit());
  router.get('/settings',async (_req,res)=>res.json(publicSettings(await settings())));
  router.get('/me',requireAuth(authService),requireRoles('owner'),async (req,res)=>res.json({merchant:merchant(await find(req.auth.user.id))}));
  router.patch('/me/consent',requireAuth(authService),requireRoles('owner'),requireJson,async(req,res)=>{
    if(typeof req.body?.reminderConsent !== 'boolean') throw invalid('Consent must be explicit');
    const u=await find(req.auth.user.id);
    await User.updateOne({_id:u._id},{$set:{'loyalty.reminderConsent':req.body.reminderConsent}});
    res.json({merchant:merchant(await find(req.auth.user.id))});
  });
  router.post('/me/password',requireAuth(authService),requireRoles('owner'),requireJson,limit(),async(req,res)=>{
    const {currentPassword,newPassword}=req.body??{};
    if(typeof currentPassword!=='string'||currentPassword.length>256||typeof newPassword!=='string'||[...newPassword].length<15||[...newPassword].length>128||currentPassword===newPassword) throw invalid('Choose a different password with 15–128 characters');
    await find(req.auth.user.id);
    const u=await User.findById(req.auth.user.id).select('+passwordHash').lean();
    if(!await verifyPassword(currentPassword,u.passwordHash)) throw new ApiError(403,'INVALID_PASSWORD','Current password is incorrect');
    const passwordHash=await hashPassword(newPassword);
    await mongoose.connection.transaction(async session=>{
      const result=await User.updateOne({_id:u._id,passwordHash:u.passwordHash},{$set:{passwordHash,'loyalty.mustChangePassword':false}},{session});
      if(!result.modifiedCount) throw new ApiError(409,'CONCURRENT_CHANGE','Password changed; reload');
      await RefreshSession.updateMany({userId:u._id,_id:{$ne:req.auth.sessionId},revokedAt:null},{$set:{revokedAt:new Date()}},{session});
    });
    res.json({merchant:merchant(await find(req.auth.user.id))});
  });
  router.use('/admin',requireAuth(authService),requireRoles('super_admin'));
  router.get('/admin/settings',async (_req,res)=>res.json(await settings()));
  router.put('/admin/settings',requireJson,async(req,res)=>{
    const payload=settingsInput(req.body);
    await LoyaltySettings.findOneAndUpdate({_id:'commercial'},{$set:{...payload,updatedBy:req.auth.user.id}},{upsert:true,runValidators:true});
    res.json(await settings());
  });
  router.get('/admin/merchants',async(req,res)=>{
    const page=Number(req.query.page??1);
    if(!Number.isSafeInteger(page)||page<1||page>100000) throw invalid('Invalid page');
    const filter={role:'owner',loyalty:{$exists:true}};
    const [users,total]=await Promise.all([User.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*30).limit(30).lean(),User.countDocuments(filter)]);
    res.json({merchants:users.map(merchant),page,total});
  });
  router.post('/admin/merchants',requireJson,async(req,res)=>{
    const b=req.body??{}, phone=phoneNumber(b.phone), name=text(b.name,120), businessName=text(b.businessName,120);
    if(b.verified!==true||!LOCALES.includes(b.locale)||typeof b.reminderConsent!=='boolean') throw invalid('Confirm the WhatsApp number manually and choose language and consent');
    const now=new Date(), temporaryPassword=randomBytes(18).toString('base64url');
    try {
      const user=await User.create({name,phone,email:'merchant-'+phone+'@accounts.invalid',passwordHash:await hashPassword(temporaryPassword),role:'owner',status:'active',
        loyalty:{businessName,locale:b.locale,phoneVerifiedAt:now,verifiedBy:req.auth.user.id,reminderConsent:b.reminderConsent,term:'trial',periodStart:now,periodEnd:new Date(+now+7*DAY),mustChangePassword:true,notices:{},updatedBy:req.auth.user.id}});
      res.status(201).json({merchant:merchant(user),temporaryPassword});
    } catch(e) { if(e.code===11000) throw new ApiError(409,'PHONE_IN_USE','Phone already registered');throw e; }
  });
  router.patch('/admin/merchants/:id/term',requireJson,async(req,res)=>{
    const {term,expectedPeriodEnd}=req.body??{};
    if(typeof expectedPeriodEnd!=='string'||!Number.isFinite(Date.parse(expectedPeriodEnd))) throw invalid('Refresh the subscription before updating');
    if(!Object.hasOwn(TERMS,term)) throw invalid('Choose a paid term');
    const u=await find(req.params.id), now=new Date();
    if(+u.loyalty.periodEnd!==Date.parse(expectedPeriodEnd)) throw new ApiError(409,'CONCURRENT_CHANGE','Refresh before extending again');
    // Existing paid time is preserved. A trial converts immediately on payment.
    const start=u.loyalty.term!=='trial'&&+u.loyalty.periodEnd>+now?u.loyalty.periodEnd:now;
    const updated=await User.findOneAndUpdate({_id:u._id,'loyalty.periodEnd':u.loyalty.periodEnd},{$set:{'loyalty.term':term,'loyalty.periodStart':now,'loyalty.periodEnd':termEnd(start,term),'loyalty.notices':{},'loyalty.updatedBy':req.auth.user.id}},{returnDocument:'after',runValidators:true});
    if(!updated) throw new ApiError(409,'CONCURRENT_CHANGE','Refresh before extending again');
    res.json({merchant:merchant(updated)});
  });
  return router;
}
