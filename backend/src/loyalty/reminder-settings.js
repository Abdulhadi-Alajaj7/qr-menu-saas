import mongoose from 'mongoose';
import { ReminderSettings, ReminderDelivery, AdminAudit, User } from '../models/index.js';
import { REMINDER_STATES } from '../models/reminder.model.js';
import { DAY, LOCALES, invalid } from './rules.js';
import { ApiError } from '../utils/api-error.js';
export const KINDS=['expiring','expired'];
export const LANG={ar:'ar',tr:'tr',en:'en_US'};
const manual={
 expiring:{ar:'مرحباً {name}، اشتراك {business} في Vefa ينتهي بتاريخ {expiry}. يرجى التواصل معنا للتجديد.',tr:'Merhaba {name}, {business} Vefa aboneliğiniz {expiry} tarihinde sona erecek. Yenilemek için bize ulaşın.',en:'Hello {name}, your {business} Vefa subscription expires on {expiry}. Contact us to renew.'},
 expired:{ar:'مرحباً {name}، اشتراك {business} في Vefa انتهى بتاريخ {expiry}. يرجى التواصل معنا للتجديد.',tr:'Merhaba {name}, {business} Vefa aboneliğiniz {expiry} tarihinde sona erdi. Yenilemek için bize ulaşın.',en:'Hello {name}, your {business} Vefa subscription expired on {expiry}. Contact us to renew.'}
};
const templateName=v=>typeof v==='string'&&/^[a-z0-9_]{1,512}$/.test(v);
export function defaultReminderSettings(env=process.env){
 return {revision:0,enabled:false,leadDays:2,expiredDays:30,kinds:{expiring:true,expired:true},templates:Object.fromEntries(KINDS.map(k=>[k,Object.fromEntries(LOCALES.map(l=>[l,templateName(env['WHATSAPP_'+k.toUpperCase()+'_TEMPLATE'])?env['WHATSAPP_'+k.toUpperCase()+'_TEMPLATE']:'']))])),manual:structuredClone(manual)};
}
export function validateReminderSettings(b){
 if(!b||typeof b.enabled!=='boolean'||!Number.isSafeInteger(b.revision)||b.revision<0||!Number.isInteger(b.leadDays)||b.leadDays<1||b.leadDays>14||!Number.isInteger(b.expiredDays)||b.expiredDays<1||b.expiredDays>90)throw invalid('Invalid reminder settings');
 const result={enabled:b.enabled,leadDays:b.leadDays,expiredDays:b.expiredDays,kinds:{},templates:{},manual:{}};
 for(const k of KINDS){
  if(typeof b.kinds?.[k]!=='boolean')throw invalid('Invalid reminder kind');
  result.kinds[k]=b.kinds[k];result.templates[k]={};result.manual[k]={};
  for(const l of LOCALES){
   const name=b.templates?.[k]?.[l],message=b.manual?.[k]?.[l];
   if(name!==''&&!templateName(name))throw invalid('Invalid approved template name');
   if(typeof message!=='string'||!message.trim()||message.length>1000||/\{[^}]*\}/g.test(message.replace(/\{(?:name|business|expiry)\}/g,'')))throw invalid('Invalid manual reminder text');
   if(b.enabled&&result.kinds[k]&&!name)throw invalid('Approved templates required in each language');
   result.templates[k][l]=name;result.manual[k][l]=message.trim();
  }
 }
 if(b.enabled&&!KINDS.some(k=>result.kinds[k]))throw invalid('Choose at least one reminder');
 return result;
}
export async function getReminderSettings(session){
 const query=ReminderSettings.findById('subscription');if(session)query.session(session);
 const row=await query.lean();if(!row)return defaultReminderSettings();
 const {_id,...settings}=row;return settings;
}
export function dueFilter(kind,settings,now){
 const end=kind==='expiring'?{$gt:now,$lte:new Date(+now+settings.leadDays*DAY)}:{$lte:now,$gte:new Date(+now-settings.expiredDays*DAY)};
 return {role:'owner',status:'active','loyalty.reminderConsent':true,'loyalty.phoneVerifiedAt':{$type:'date'},'loyalty.periodEnd':end,['loyalty.notices.'+kind]:{$exists:false}};
}
export function eligible(user,kind,settings,now){
 const remaining=+new Date(user?.loyalty?.periodEnd)-+now;
 return Boolean(user?.status==='active'&&user.role==='owner'&&user.loyalty?.reminderConsent&&user.loyalty?.phoneVerifiedAt&&settings.kinds[kind]&&
 (kind==='expiring'?remaining>0&&remaining<=settings.leadDays*DAY:remaining<=0&&remaining>=-settings.expiredDays*DAY));
}
export const providerInfo=config=>({configured:Boolean(config),webhookConfigured:Boolean(config?.appSecret&&config?.verifyToken)});
export async function reminderOverview(config){
 const settings=await getReminderSettings(),now=new Date();
 const [counts,expiring,expired]=await Promise.all([ReminderDelivery.aggregate([{$group:{_id:'$state',count:{$sum:1}}}]),...KINDS.map(k=>User.countDocuments(dueFilter(k,settings,now)))]);
 return {settings,provider:providerInfo(config),counts:Object.fromEntries(counts.map(c=>[c._id,c.count])),pending:{expiring,expired},effective:Boolean(config&&settings.enabled)};
}
export async function saveReminders(actor,b,config){
 const payload=validateReminderSettings(b);
 if(payload.enabled&&!config)throw invalid('Configure WhatsApp Business credentials and webhook first');
 try{
  await mongoose.connection.transaction(async session=>{
   const old=await getReminderSettings(session);
   if(old.revision!==b.revision)throw new ApiError(409,'CONCURRENT_CHANGE','Reload reminder settings');
   if(old.revision===0){await ReminderSettings.create([{_id:'subscription',...payload,revision:1}],{session});}
   else {const r=await ReminderSettings.updateOne({_id:'subscription',revision:b.revision},{$set:payload,$inc:{revision:1}},{session});if(!r.modifiedCount)throw new ApiError(409,'CONCURRENT_CHANGE','Reload reminder settings');}
   await AdminAudit.create([{actorId:actor,targetLabel:'WhatsApp reminders',action:'reminder_settings_updated',reason:'Reminder automation configuration',detail:{enabled:payload.enabled,leadDays:payload.leadDays,expiredDays:payload.expiredDays,kinds:payload.kinds}}],{session});
  });
 }catch(e){if(e.code===11000)throw new ApiError(409,'CONCURRENT_CHANGE','Reload reminder settings');throw e;}
 return reminderOverview(config);
}
export async function reminderLog(q){
 const page=Number(q.page??1),state=q.state??'';
 if(!Number.isSafeInteger(page)||page<1||page>100000||state!==''&&!REMINDER_STATES.includes(state))throw invalid('Invalid reminder log filter');
 const f=state?{state}:{},limit=20;
 const [rows,total]=await Promise.all([ReminderDelivery.find(f).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),ReminderDelivery.countDocuments(f)]);
 return {items:rows.map(({_id,ownerId,providerId,...d})=>({id:String(_id),ownerId:String(ownerId),...d})),pagination:{page,total,totalPages:Math.ceil(total/limit)}};
}
export async function reminderCandidates(q){
 const page=Number(q.page??1),kind=q.kind??'expiring';
 if(!Number.isSafeInteger(page)||page<1||page>100000||!KINDS.includes(kind))throw invalid('Invalid reminder candidate filter');
 const settings=await getReminderSettings(),now=new Date(),limit=20;
 const f=dueFilter(kind,settings,now);
 delete f['loyalty.notices.'+kind];delete f['loyalty.reminderConsent'];delete f['loyalty.phoneVerifiedAt'];
 const [rows,total]=await Promise.all([User.find(f).sort({'loyalty.periodEnd':1,_id:1}).skip((page-1)*limit).limit(limit).lean(),User.countDocuments(f)]);
 return {merchants:rows.map(u=>({id:String(u._id),name:u.name,phone:u.phone,businessName:u.loyalty.businessName,locale:u.loyalty.locale,periodEnd:u.loyalty.periodEnd,reminderConsent:Boolean(u.loyalty.reminderConsent&&u.loyalty.phoneVerifiedAt),status:kind==='expired'?'expired':u.loyalty.term==='trial'?'trial':'active',notices:u.loyalty.notices??{}})),pagination:{page,total,totalPages:Math.ceil(total/limit)}};
}
