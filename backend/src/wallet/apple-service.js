import mongoose from 'mongoose';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {WalletBinding,AppleRegistration,WalletCounter,WalletDownload,User,LoyaltyCard,LoyaltyProgram,MarketingSettings} from '../models/index.js';
import {cardIdentity} from '../marketing/service.js';
import {currentOwner} from '../program/service.js';
import {fields,isId,unavailable} from '../program/rules.js';
import {invalid} from '../loyalty/rules.js';
import {ApiError} from '../utils/api-error.js';
import {createAppleSigner,validAppleToken} from './apple.js';
import {applePushToken,createApplePushSender} from './apns.js';

const unauth=()=>new ApiError(401,'WALLET_UNAUTHORIZED','Invalid pass authorization');
const disabled=()=>new ApiError(503,'WALLET_NOT_CONFIGURED','Apple Wallet not configured');
const tx=fn=>mongoose.connection.transaction(fn);
const deviceHash=id=>{
 if(typeof id!=='string'||!/^[A-Za-z0-9_.~-]{8,512}$/.test(id))throw invalid('Invalid device identifier');
 return createHash('sha256').update(id).digest('hex');
};
function cursor(v){
 if(v===undefined)return -1;
 if(typeof v!=='string'||!/^\d{1,16}$/.test(v)||!Number.isSafeInteger(Number(v)))throw invalid('Invalid update tag');
 return Number(v);
}
async function nextTag(session){
 const counter=await WalletCounter.findOneAndUpdate({_id:'apple-updates'},{$inc:{value:1}},{upsert:true,returnDocument:'after',session,setDefaultsOnInsert:false}).lean();
 if(!Number.isSafeInteger(counter.value))throw Error('Apple update sequence exhausted');
 return counter.value;
}
const localeValue=v=>{if(v!==undefined&&!['en','ar','tr'].includes(v))throw invalid('Invalid language');return v;};
export function createAppleService(config={enabled:false},{sign=config.enabled?createAppleSigner(config):null,clock=()=>new Date()}={}){
 function ensure(){if(!config.enabled)throw disabled();}
 function checkType(type){ensure();if(type!==config.passTypeId)throw unauth();}
 async function authorize(type,serial,header,session){
  checkType(type);if(!isId(serial)||!validAppleToken(config,serial,header))throw unauth();
  const query=WalletBinding.findOne({cardId:serial,provider:'apple',ready:true});
  if(session)query.session(session);
  const b=await query.lean();if(!b)throw unauth();return b;
 }
 async function load(b){
  const [card,program,settings,owner]=await Promise.all([
   LoyaltyCard.findOne({_id:b.cardId,ownerId:b.ownerId,programId:b.programId}).lean(),
   LoyaltyProgram.findOne({_id:b.programId,ownerId:b.ownerId}).lean(),
   MarketingSettings.findOne({ownerId:b.ownerId}).lean(),User.findById(b.ownerId).lean()
  ]);
  if(!card||!program||!owner)throw unauth();
  return {card,program:{...program,enabled:Boolean(program.enabled&&currentOwner(owner))},location:settings?.location??null,locale:b.locale??owner.loyalty?.locale??'en'};
 }
 async function signNew(program,card,locale){
  const owner=await User.findById(program.ownerId).lean();
  if(!program.enabled||!currentOwner(owner))throw unavailable();
  const existing=await WalletBinding.findOne({cardId:card._id,provider:'apple'}).lean();
  const settings=await MarketingSettings.findOne({ownerId:program.ownerId}).lean();
  const lang=existing?.locale??locale??owner.loyalty?.locale??'en';
  const buffer=sign({program,card,location:settings?.location??null,locale:lang});
  try{await WalletBinding.findOneAndUpdate({cardId:card._id,provider:'apple'},{$setOnInsert:{ownerId:program.ownerId,programId:program._id,cardId:card._id,provider:'apple',locale:lang,ready:true,syncedActive:true}},{upsert:true,setDefaultsOnInsert:true});}
  catch(e){if(e.code!==11000)throw e;}
  return buffer;
 }
 return {
  async issue(slug,body){
   ensure();fields(body,['secret','locale']);const locale=localeValue(body.locale);
   const {program,card}=await cardIdentity(slug,body.secret);
   return signNew(program,card,locale);
  },
  async createLink(slug,body){
   ensure();fields(body,['secret','locale']);const locale=localeValue(body.locale);
   const {program,card}=await cardIdentity(slug,body.secret),owner=await User.findById(program.ownerId).lean();
   if(!program.enabled||!currentOwner(owner))throw unavailable();
   const ticket=randomBytes(32).toString('base64url');
   await WalletDownload.create({tokenHash:createHash('sha256').update(ticket).digest('hex'),ownerId:program.ownerId,programId:program._id,cardId:card._id,locale:locale??owner.loyalty?.locale??'en',expiresAt:new Date(+clock()+120000)});
   return {url:'/api/v1/wallet/apple/download/'+ticket,expiresIn:120};
  },
  async download(ticket,{head=false}={}){
   ensure();if(typeof ticket!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(ticket))throw unauth();
   const filter={tokenHash:createHash('sha256').update(ticket).digest('hex'),expiresAt:{$gt:clock()},uses:{$lt:3}};
   const row=head?await WalletDownload.findOne(filter).lean():await WalletDownload.findOneAndUpdate(filter,{$inc:{uses:1}},{returnDocument:'after'}).lean();
   if(!row)throw unauth();
   const program=await LoyaltyProgram.findOne({_id:row.programId,ownerId:row.ownerId}).lean();
   const card=await LoyaltyCard.findOne({_id:row.cardId,programId:row.programId,ownerId:row.ownerId}).lean();
   if(!program||!card)throw unauth();
   if(head){if(!program.enabled||!currentOwner(await User.findById(row.ownerId).lean()))throw unavailable();return null;}
   return signNew(program,card,row.locale);
  },
  async register(device,type,serial,header,body){
   ensure();const hash=deviceHash(device);fields(body,['pushToken']);const token=applePushToken(body.pushToken);if(!token)throw invalid('Invalid device push token');
   return tx(async session=>{
    const b=await authorize(type,serial,header,session);
    // Serialize registration with publishing so a subscriber can't miss the
    // pass version published concurrently with their registration.
    const old=await AppleRegistration.findOne({bindingId:b._id,deviceHash:hash}).select('+pushToken').session(session).lean();
    if(old&&old.pushToken===token)return false;
    // A device may already hold a higher cursor for unrelated passes. Give a
    // newly registered pass a fresh global tag so even an older downloaded
    // copy is eligible for refresh, without changing serial/authentication.
    const tag=await nextTag(session);
    await WalletBinding.updateOne({_id:b._id},{$inc:{registrationFence:1},$set:{updateTag:tag}},{session,timestamps:false});
    await AppleRegistration.updateOne({bindingId:b._id,deviceHash:hash},{$set:{pushToken:token,pending:true,pendingTag:tag,nextAttemptAt:clock(),attempts:0,leaseToken:null,leaseUntil:null},$setOnInsert:{ownerId:b.ownerId,bindingId:b._id,deviceHash:hash}},{upsert:true,session,runValidators:true});
    return !old;
   });
  },
  async unregister(device,type,serial,header){
   ensure();const hash=deviceHash(device);
   await tx(async session=>{
    const b=await authorize(type,serial,header,session);
    await WalletBinding.updateOne({_id:b._id},{$inc:{registrationFence:1}},{session,timestamps:false});
    await AppleRegistration.deleteOne({bindingId:b._id,deviceHash:hash},{session});
   });
  },
  async list(device,type,sinceValue){
   checkType(type);const hash=deviceHash(device),since=cursor(sinceValue);
   // The protocol uses the opaque device identifier, NOT pass auth, for this
   // endpoint. Only that device's registered serials are returned. A global
   // transactional sequence avoids equal-timestamp missed updates.
   const rows=await mongoose.connection.transaction(session=>AppleRegistration.aggregate([
    {$match:{deviceHash:hash}},
    {$lookup:{from:WalletBinding.collection.name,localField:'bindingId',foreignField:'_id',as:'binding'}},
    {$unwind:'$binding'},{$match:{'binding.provider':'apple','binding.ready':true,'binding.updateTag':{$gt:since}}},
    {$sort:{'binding.updateTag':1}},{$project:{_id:0,serial:'$binding.cardId',tag:'$binding.updateTag'}}
   ]).session(session),{readConcern:{level:'snapshot'}});
   if(!rows.length)return null;
   return {serialNumbers:rows.map(r=>String(r.serial)),lastUpdated:String(rows.at(-1).tag)};
  },
  async updated(type,serial,header){
   const b=await authorize(type,serial,header);const data=await load(b);
   // Always respond with a fresh signed pass: no second-resolution
   // If-Modified-Since shortcut that could miss multiple rapid stamps.
   return {buffer:sign(data),updatedAt:b.updatedAt};
  }
 };
}
export function createAppleWorker({config,send=config.enabled?createApplePushSender(config):null,clock=()=>new Date()}){
 async function publish(){
  return tx(async session=>{
   const b=await WalletBinding.findOne({provider:'apple',ready:true,dirty:true}).sort({updatedAt:1,_id:1}).session(session).lean();
   if(!b)return false;
   const owner=await User.findById(b.ownerId).session(session).lean(),program=await LoyaltyProgram.findOne({_id:b.programId,ownerId:b.ownerId}).session(session).lean();
   const active=Boolean(program?.enabled&&currentOwner(owner));
   const tag=await nextTag(session);
   const changed=await WalletBinding.updateOne({_id:b._id,version:b.version},{$set:{updateTag:tag,syncedVersion:b.version,syncedActive:active,dirty:false,attempts:0}},{session});
   if(!changed.modifiedCount)throw Error('Concurrent pass update');
   await AppleRegistration.updateMany({bindingId:b._id},{$set:{pending:true,pendingTag:tag,nextAttemptAt:clock(),attempts:0}},{session});
   return true;
  });
 }
 async function sendNext(){
  const now=clock(),leaseToken=randomUUID();
  const row=await AppleRegistration.findOneAndUpdate({pending:true,nextAttemptAt:{$lte:now},$or:[{leaseUntil:null},{leaseUntil:{$lte:now}}]},{$set:{leaseToken,leaseUntil:new Date(+now+30000)}},{sort:{nextAttemptAt:1,_id:1},returnDocument:'after'}).select('+pushToken').lean();
  if(!row)return false;
  const lease={_id:row._id,leaseToken},old={...lease,pendingTag:row.pendingTag};
  try{
   if(!await AppleRegistration.exists(lease))return true;
   const result=await send(row.pushToken);
   if(result.status===410||result.reason==='BadDeviceToken'||result.reason==='Unregistered'){
    // Do not remove a newly registered token if it changed in flight.
    await AppleRegistration.deleteOne({...lease,pushToken:row.pushToken});
   }else if(result.status===200){
    await AppleRegistration.updateOne(old,{$set:{pending:false,attempts:0,acceptedAt:clock(),leaseToken:null,leaseUntil:null}});
   }else throw Error('APNs rejected update');
  }catch{
   const backoff=Math.min(3600000,15000*2**Math.min(row.attempts??0,8));
   await AppleRegistration.updateOne(old,{$set:{nextAttemptAt:new Date(+clock()+backoff),leaseToken:null,leaseUntil:null},$inc:{attempts:1}});
  }finally{
   // A newer update published while the old notification was in flight
   // stays pending; release only this old lease.
   await AppleRegistration.updateOne(lease,{$set:{leaseToken:null,leaseUntil:null}});
  }
  return true;
 }
 async function reconcile(){
  const owners=await WalletBinding.distinct('ownerId',{provider:'apple',ready:true,dirty:false});
  for(const ownerId of owners){
   const [owner,program]=await Promise.all([User.findById(ownerId).lean(),LoyaltyProgram.findOne({ownerId}).lean()]);
   const active=Boolean(program?.enabled&&currentOwner(owner));
   await WalletBinding.updateMany({ownerId,provider:'apple',ready:true,dirty:false,syncedActive:{$ne:active}},{$inc:{version:1},$set:{dirty:true}});
  }
 }
 let lastReconcile=0;
 return {publish,sendNext,reconcile,async tick(){
  if(!config.enabled)return;
  if(+clock()-lastReconcile>=60000){await reconcile();lastReconcile=+clock();}
  // Bound work per tick. Repeated refresh signals are safe; there is no
  // user-visible message in APNs itself.
  for(let i=0;i<20;i++)if(!await publish())break;
  for(let i=0;i<5;i++)if(!await sendNext())break;
 },close:()=>send?.close?.()};
}
export function startAppleWorker(config){
 if(!config.enabled)return ()=>{};
 const worker=createAppleWorker({config});let running=false,stopped=false;
 async function tick(){if(stopped||running)return;running=true;try{await worker.tick();}catch{console.error('Apple Wallet refresh worker will retry');}finally{running=false;}}
 const timer=setInterval(tick,10000);timer.unref?.();void tick();
 return ()=>{stopped=true;clearInterval(timer);worker.close();};
}
