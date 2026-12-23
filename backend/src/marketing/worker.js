import {randomUUID} from 'node:crypto';
import {User,LoyaltyProgram,LoyaltyCard,MarketingSettings,PushSubscriber,Campaign,Delivery} from '../models/index.js';
import {currentOwner} from '../program/service.js';
import {matches,automaticKey,withinHours,KINDS} from './rules.js';
import {DAY} from '../loyalty/rules.js';
import {createPushSender} from './push.js';
const BATCH=20,LEASE=5*60000;
const duplicate=e=>e?.code===11000;
async function activeProgram(ownerId){
 const [u,p]=await Promise.all([User.findById(ownerId).lean(),LoyaltyProgram.findOne({ownerId,enabled:true}).lean()]);
 return currentOwner(u)&&p?p:null;
}
async function page(ownerId,cursor){
 return PushSubscriber.find({ownerId,active:true,...(cursor?{_id:{$gt:cursor}}:{})}).sort({_id:1}).limit(BATCH).lean();
}
async function getEligible(sub,p,audience,days){
 const fresh=await PushSubscriber.findOne({_id:sub._id,ownerId:p.ownerId,programId:p._id,active:true}).select('+endpoint +keys').lean();
 if(!fresh)return null;
 const card=await LoyaltyCard.findOne({_id:fresh.cardId,ownerId:p.ownerId,programId:p._id}).lean();
 if(!card||!matches(card,audience,days))return null;
 return {sub:fresh,card};
}
// Reserve delivery BEFORE contacting the external push service. Unique key
// prevents duplicate attempts across workers and on restarts. A crash/timeout
// after sending remains "attempted" (unknown), not blindly retried.
async function deliver({sub,card,p,source,key,campaignId,title,body,send}){
 let row;
 try{row=await Delivery.create({ownerId:p.ownerId,subscriberId:sub._id,cardId:card._id,source,key,campaignId});}catch(e){if(duplicate(e))return false;throw e;}
 // Recheck current consent and shop status immediately before handing off.
 if(!await PushSubscriber.exists({_id:sub._id,cardId:card._id,ownerId:p.ownerId,active:true,consentedAt:sub.consentedAt})||!await activeProgram(p.ownerId)){
  await Delivery.updateOne({_id:row._id},{$set:{status:'skipped',finishedAt:new Date()}});return false;
 }
 if(campaignId&&!await Campaign.exists({_id:campaignId,state:'sending'})){
  await Delivery.updateOne({_id:row._id},{$set:{status:'skipped',finishedAt:new Date()}});return false;
 }
 try{
  await send(sub,{title,body,path:'/card/'+p.slug,tag:'vefa-'+String(row._id)});
  await Delivery.updateOne({_id:row._id},{$set:{status:'accepted',finishedAt:new Date()}});return true;
 }catch(e){
  if([404,410].includes(e?.statusCode))await PushSubscriber.updateOne({_id:sub._id,consentedAt:sub.consentedAt,cardId:card._id},{$set:{active:false}});
  // A definite provider rejection is a failure. Transport ambiguity stays attempted.
  if(Number.isInteger(e?.statusCode))await Delivery.updateOne({_id:row._id},{$set:{status:'failed',finishedAt:new Date()}});
  return false;
 }
}
export function createMarketingWorker({config,send=createPushSender(config),clock=()=>new Date()}){
 let automaticCursor=null;
 async function campaignTick(){
  const now=clock(),leaseToken=randomUUID();
  const c=await Campaign.findOneAndUpdate({scheduledAt:{$lte:now},$or:[{state:'queued'},{state:'sending',leaseUntil:{$lte:now}}]},{$set:{state:'sending',leaseToken,leaseUntil:new Date(+now+LEASE)}},{sort:{scheduledAt:1,_id:1},returnDocument:'after'}).lean();
  if(!c)return false;
  const lease={_id:c._id,state:'sending',leaseToken};
  const p=await activeProgram(c.ownerId);
  if(!p){await Campaign.updateOne(lease,{$set:{state:'cancelled',finishedAt:clock(),leaseToken:null,leaseUntil:null}});return true;}
  const batch=await page(c.ownerId,c.cursor);
  for(const item of batch){
   if(!await Campaign.exists({...lease,leaseUntil:{$gt:clock()}}))return true;
   if(!await activeProgram(c.ownerId)){await Campaign.updateOne(lease,{$set:{state:'cancelled',finishedAt:clock(),leaseToken:null,leaseUntil:null}});return true;}
   const eligible=await getEligible(item,p,c.audience,c.days);
   if(eligible)await deliver({...eligible,p,source:'campaign',key:'campaign:'+c._id,campaignId:c._id,title:c.title,body:c.body,send});
  }
  if(batch.length<BATCH)await Campaign.updateOne(lease,{$set:{state:'completed',finishedAt:clock(),leaseToken:null,leaseUntil:null}});
  else await Campaign.updateOne(lease,{$set:{cursor:batch.at(-1)._id,leaseToken:null,leaseUntil:clock()}});
  return true;
 }
 async function automaticTick(){
  // Iterate merchants fairly; maintain per-shop cursor across process restarts.
  let s=await MarketingSettings.findOne({'rules.enabled':true,...(automaticCursor?{_id:{$gt:automaticCursor}}:{})}).sort({_id:1}).lean();
  if(!s&&automaticCursor){automaticCursor=null;s=await MarketingSettings.findOne({'rules.enabled':true}).sort({_id:1}).lean();}
  if(!s)return false;automaticCursor=s._id;
  const p=await activeProgram(s.ownerId);if(!p||!withinHours(s.timezone,clock()))return true;
  const batch=await page(s.ownerId,s.autoCursor);
  for(const item of batch){
   if(!await activeProgram(s.ownerId))break;
   const eligible=await getEligible(item,p,'all',10);
   if(!eligible)continue;
   const {sub,card}=eligible;
   if(await Delivery.exists({subscriberId:sub._id,source:'automatic',createdAt:{$gte:new Date(+clock()-DAY)}}))continue;
   // Rules customized by the merchant, deterministic priority, once per cycle
   // (or absence period). Do not let already-reserved rules block other rules forever.
   for(const kind of KINDS){
    const rule=s.rules.find(r=>r.kind===kind&&r.enabled);
    if(!rule||!matches(card,kind,rule.days,clock()))continue;
    const key=automaticKey(card,kind);
    if(await Delivery.exists({ownerId:s.ownerId,subscriberId:sub._id,key}))continue;
    const stillEnabled=await MarketingSettings.exists({_id:s._id,revision:s.revision,rules:{$elemMatch:{kind,enabled:true}}});
    if(stillEnabled)await deliver({sub,card,p,source:'automatic',key,title:rule.title,body:rule.body,send});
    break;
   }
  }
  const cursor=batch.length===BATCH?batch.at(-1)._id:null;
  await MarketingSettings.updateOne({_id:s._id,autoCursor:s.autoCursor??null},{$set:{autoCursor:cursor}},{timestamps:false});
  return true;
 }
 return {async tick(){if(!config.enabled)return;await campaignTick();await automaticTick();},campaignTick,automaticTick};
}
export function startMarketingWorker(config){
 if(!config.enabled)return ()=>{};
 const worker=createMarketingWorker({config});let running=false,stopped=false;
 async function tick(){if(stopped||running)return;running=true;try{await worker.tick();}catch{console.error('Marketing worker failed; will resume safely');}finally{running=false;}}
 const timer=setInterval(tick,15000);timer.unref?.();void tick();return ()=>{stopped=true;clearInterval(timer);};
}
