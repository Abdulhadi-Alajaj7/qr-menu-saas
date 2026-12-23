import { randomBytes } from 'node:crypto';
import { ApiError } from '../utils/api-error.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { ADMIN_ACTIONS } from '../models/admin-audit.model.js';
import { createMongoAdminStore } from './admin.store.js';
import { DAY, LOCALES, TERMS, phoneNumber, text, invalid, termEnd, membershipStatus, defaultSettings, settingsInput, publicSettings } from './rules.js';

const ID=/^[a-f0-9]{24}$/i;
const currencies=['USD','TRY','SYP','EUR','SAR','JOD','EGP'];
const missing=()=>new ApiError(404,'MERCHANT_NOT_FOUND','Merchant not found');
const conflict=()=>new ApiError(409,'CONCURRENT_CHANGE','The record changed; refresh before trying again');
const phoneConflict=()=>new ApiError(409,'PHONE_IN_USE','This phone number is already registered');
const revision=v=>{if(!Number.isSafeInteger(v)||v<0)throw invalid('Expected revision is required');return v;};
const reason=v=>{const r=text(v,240);if(r.length<3)throw invalid('Enter a reason');return r;};
const date=v=>{if(typeof v!=='string'||!Number.isFinite(Date.parse(v))||!/^\d{4}-\d\d-\d\dT/.test(v))throw invalid('Invalid date');return new Date(v);};
const id=v=>{if(typeof v!=='string'||!ID.test(v))throw missing();return v.toLowerCase();};
const pageQuery=q=>{
 const page=Number(q.page??1), limit=Number(q.limit??20);
 if(!Number.isSafeInteger(page)||page<1||page>100000||!Number.isSafeInteger(limit)||limit<1||limit>50)throw invalid('Invalid pagination');
 return {page,limit};
};
const pagination=(query,total)=>({page:query.page,limit:query.limit,total,totalPages:Math.ceil(total/query.limit)});
const secret=()=>randomBytes(18).toString('base64url');
export function merchantDto(u,now=Date.now()){
 const l=u.loyalty;
 return {id:String(u._id),name:u.name,phone:u.phone,businessName:l.businessName,locale:l.locale,accountStatus:u.status,
  reminderConsent:Boolean(l.reminderConsent),phoneVerifiedAt:l.phoneVerifiedAt,term:l.term,periodStart:l.periodStart,periodEnd:l.periodEnd,
  status:membershipStatus(l,now),mustChangePassword:Boolean(l.mustChangePassword),revision:l.revision??0,createdAt:u.createdAt??null,
  notices:Object.fromEntries(Object.entries(l.notices??{}).map(([k,v])=>[k,{state:v.state,at:v.at}]))};
}
function profile(b){
 if(!b||!LOCALES.includes(b.locale)||typeof b.reminderConsent!=='boolean')throw invalid('Choose language and reminder consent');
 return {name:text(b.name,120),phone:phoneNumber(b.phone),businessName:text(b.businessName,120),locale:b.locale,reminderConsent:b.reminderConsent};
}
function auditDto(a){return {id:String(a._id),actorId:String(a.actorId),targetId:a.targetId?String(a.targetId):null,targetLabel:a.targetLabel,action:a.action,reason:a.reason,detail:a.detail??{},createdAt:a.createdAt};}
export function createAdminService({store=createMongoAdminStore(),clock=Date.now,env=process.env,makePassword=secret,hash=hashPassword,verify=verifyPassword}={}){
 const now=()=>new Date(clock());
 const find=async(target,s)=>{const u=await store.findMerchant(id(target),s);if(!u)throw missing();return u;};
 const audit=(actor,target,action,why,detail,s)=>store.audit({actorId:actor,targetId:target?String(target._id):null,targetLabel:target?.loyalty?.businessName??'Platform',action,reason:why,detail,createdAt:now()},s);
 const publicConfig=async s=>{
  const saved=await store.getSettings(s);
  if(saved)return {contactPhone:saved.contactPhone,supportEmail:saved.supportEmail??'',plans:saved.plans,revision:saved.revision??0};
  let fallback='';try{fallback=phoneNumber(env.LOYALTY_CONTACT_PHONE);}catch{}
  return defaultSettings(fallback);
 };
 const mutate=async(actor,target,body,operation)=>{
  const rev=revision(body?.revision),why=reason(body?.reason);
  try{return await store.transaction(async s=>{
   const u=await find(target,s);
   if((u.loyalty.revision??0)!==rev)throw conflict();
   const result=await operation(u,s,why);
   if(!result)return {merchant:merchantDto(u,clock()),changed:false};
   const updated=await store.updateMerchant(String(u._id),rev,{...result.patch,'loyalty.updatedBy':actor,...(result.revoke?{authEpoch:(u.authEpoch??0)+1}:{})},s);
   if(!updated)throw conflict();
   if(result.revoke)await store.revokeSessions(String(u._id),s);
   await audit(actor,updated,result.action,why,result.detail??{},s);
   return {merchant:merchantDto(updated,clock()),changed:true,...(result.temporaryPassword?{temporaryPassword:result.temporaryPassword}:{})};
  });}catch(e){if(e.code===11000)throw phoneConflict();throw e;}
 };
 return {
  publicSettings:async()=>publicSettings(await publicConfig(),clock()),
  settings:publicConfig,
  async saveSettings(actor,b){
   const payload=settingsInput(b),rev=revision(b.revision);
   try{return await store.transaction(async s=>{
    const before=await publicConfig(s);
    if(before.revision!==rev)throw conflict();
    const updated=await store.saveSettings({...payload,updatedBy:actor},rev,s);
    if(!updated)throw conflict();
    await audit(actor,null,'settings_updated',reason(b.reason??'Commercial settings updated'),{contactChanged:before.contactPhone!==payload.contactPhone,emailChanged:before.supportEmail!==payload.supportEmail,plans:payload.plans.map(p=>({term:p.term,currency:p.currency,priceMinor:p.priceMinor,offer:p.offer}))},s);
    return {contactPhone:updated.contactPhone,supportEmail:updated.supportEmail??'',plans:updated.plans,revision:updated.revision};
   });}catch(e){if(e.code===11000)throw conflict();throw e;}
  },
  async overview(){
   const summary=await store.overview(now());
   return {...summary,recent:summary.recent.map(u=>merchantDto(u,clock())),remindersEnabled:env.LOYALTY_REMINDERS_ENABLED==='true'};
  },
  async listMerchants(q){
   const paging=pageQuery(q),search=typeof q.search==='string'?q.search.trim():'',status=q.status??'',sort=q.sort??'recent';
   if(search.length>80||!['','trial','active','expired','suspended','due'].includes(status)||!['recent','expiry'].includes(sort))throw invalid('Invalid merchant filter');
   const {items,total}=await store.listMerchants({...paging,search,status,sort},now());
   return {merchants:items.map(u=>merchantDto(u,clock())),pagination:pagination(paging,total)};
  },
  async merchant(target){return {merchant:merchantDto(await find(target),clock())};},
  async createMerchant(actor,b){
   const p=profile(b);
   if(b.verified!==true)throw invalid('Confirm the WhatsApp number manually');
   const temporaryPassword=makePassword(),passwordHash=await hash(temporaryPassword),start=now();
   try{return await store.transaction(async s=>{
    const u=await store.createMerchant({name:p.name,phone:p.phone,email:'merchant-'+p.phone+'@accounts.invalid',passwordHash,role:'owner',status:'active',
     loyalty:{businessName:p.businessName,locale:p.locale,reminderConsent:p.reminderConsent,phoneVerifiedAt:start,verifiedBy:actor,term:'trial',periodStart:start,periodEnd:new Date(+start+7*DAY),updatedBy:actor,mustChangePassword:true,notices:{},revision:0}},s);
    await audit(actor,u,'merchant_created','WhatsApp number manually verified',{term:'trial',expiry:u.loyalty.periodEnd,consent:p.reminderConsent},s);
    return {merchant:merchantDto(u,clock()),temporaryPassword};
   });}catch(e){if(e.code===11000)throw phoneConflict();throw e;}
  },
  editMerchant(actor,target,b){
   const p=profile(b);
   return mutate(actor,target,b,async u=>{
    const changedPhone=p.phone!==u.phone;
    if(changedPhone&&b.verified!==true)throw invalid('Verify the new WhatsApp number');
    const patch={name:p.name,'loyalty.businessName':p.businessName,'loyalty.locale':p.locale,'loyalty.reminderConsent':p.reminderConsent};
    let temporaryPassword;
    if(changedPhone){
     temporaryPassword=makePassword();
     Object.assign(patch,{phone:p.phone,email:'merchant-'+p.phone+'@accounts.invalid',passwordHash:await hash(temporaryPassword),'loyalty.phoneVerifiedAt':now(),'loyalty.verifiedBy':actor,'loyalty.mustChangePassword':true,'loyalty.notices':{}});
    }
    return {action:'merchant_edited',patch,revoke:changedPhone,temporaryPassword,detail:{phoneChanged:changedPhone,consent:p.reminderConsent}};
   });
  },
  setStatus(actor,target,b){
   if(!['active','inactive'].includes(b?.status))throw invalid('Invalid account status');
   return mutate(actor,target,b,async u=>u.status===b.status?null:{action:b.status==='inactive'?'merchant_suspended':'merchant_reactivated',patch:{status:b.status},revoke:true,detail:{from:u.status,to:b.status}});
  },
  resetPassword(actor,target,b){
   return mutate(actor,target,b,async()=>{
    const temporaryPassword=makePassword();
    return {action:'password_reset',patch:{passwordHash:await hash(temporaryPassword),'loyalty.mustChangePassword':true},revoke:true,temporaryPassword};
   });
  },
  activate(actor,target,b){
   if(!Object.hasOwn(TERMS,b?.term)||b.confirmed!==true||!currencies.includes(b.currency)||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<=0||b.amountMinor>100000000000)throw invalid('Confirm the received payment, term, currency and actual amount');
   return mutate(actor,target,b,async u=>{
    const start=now(),l=u.loyalty,base=l.term!=='trial'&&+new Date(l.periodEnd)>+start?new Date(l.periodEnd):start;
    const end=termEnd(base,b.term);
    return {action:'subscription_activated',patch:{'loyalty.term':b.term,'loyalty.periodStart':start,'loyalty.periodEnd':end,'loyalty.notices':{}},detail:{term:b.term,previousEnd:l.periodEnd,expiry:end,amountMinor:b.amountMinor,currency:b.currency}};
   });
  },
  correctSubscription(actor,target,b){
   if(!['trial',...Object.keys(TERMS)].includes(b?.term))throw invalid('Invalid subscription term');
   const end=date(b.periodEnd);
   if(+end<=clock()||+end>clock()+5*366*DAY)throw invalid('Choose a future expiry within five years');
   return mutate(actor,target,b,async u=>({action:'subscription_corrected',patch:{'loyalty.term':b.term,'loyalty.periodStart':now(),'loyalty.periodEnd':end,'loyalty.notices':{}},detail:{term:b.term,previousEnd:u.loyalty.periodEnd,expiry:end}}));
  },
  endSubscription(actor,target,b){
   return mutate(actor,target,b,async u=>+new Date(u.loyalty.periodEnd)<=clock()?null:{action:'subscription_ended',patch:{'loyalty.periodEnd':now(),'loyalty.notices':{}},detail:{previousEnd:u.loyalty.periodEnd}});
  },
  async audit(q){
   const paging=pageQuery(q),action=q.action??'',targetId=q.targetId? id(q.targetId):null;
   if(action&&!ADMIN_ACTIONS.includes(action))throw invalid('Invalid audit action');
   const {items,total}=await store.listAudit({...paging,action,targetId});
   return {events:items.map(auditDto),pagination:pagination(paging,total)};
  },
  async changeAdminPassword(actor,sessionId,b){
   const {currentPassword,newPassword}=b??{};
   if(typeof currentPassword!=='string'||currentPassword.length>256||typeof newPassword!=='string'||[...newPassword].length<15||[...newPassword].length>128||newPassword===currentPassword)throw invalid('Use a different 15–128 character password');
   const u=await store.findAdmin(actor);
   if(!u||!await verify(currentPassword,u.passwordHash))throw new ApiError(403,'INVALID_PASSWORD','Current password is incorrect');
   const next=await hash(newPassword);
   return store.transaction(async s=>{
    const result=await store.updateAdminPassword(actor,u.passwordHash,next,s);
    if(!result.modifiedCount)throw conflict();
    await store.revokeSessions(actor,s,sessionId);
    await store.advanceSessionEpoch(actor,sessionId,(u.authEpoch??0)+1,s);
    await audit(actor,null,'admin_password_changed','Administrator changed own password',{},s);
    return {changed:true};
   });
  }
 };
}
