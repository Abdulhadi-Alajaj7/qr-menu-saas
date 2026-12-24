import {randomUUID} from 'node:crypto';
import {WalletBinding,User,LoyaltyCard,LoyaltyProgram,MarketingSettings} from '../models/index.js';
import {cardIdentity} from '../marketing/service.js';
import {currentOwner} from '../program/service.js';
import {fields,unavailable} from '../program/rules.js';
import {ApiError} from '../utils/api-error.js';
import {googlePayload} from './payload.js';
import {createGoogleWallet} from './google.js';
const LEASE=90000;
export function createWalletService(config={enabled:false},{provider=config.enabled?createGoogleWallet(config):null}={}){
 async function sync(id){
  const now=new Date(),leaseToken=randomUUID();
  const binding=await WalletBinding.findOneAndUpdate({...(id?{_id:id}:{}),provider:'google',dirty:true,nextAttemptAt:{$lte:now},$or:[{leaseUntil:null},{leaseUntil:{$lte:now}}]},{$set:{leaseToken,leaseUntil:new Date(+now+LEASE)}},{sort:{nextAttemptAt:1},returnDocument:'after'}).lean();
  if(!binding)return false;
  const lease={_id:binding._id,leaseToken};
  try{
   const [card,program,settings,owner]=await Promise.all([
    LoyaltyCard.findOne({_id:binding.cardId,ownerId:binding.ownerId,programId:binding.programId}).lean(),
    LoyaltyProgram.findOne({_id:binding.programId,ownerId:binding.ownerId}).lean(),
    MarketingSettings.findOne({ownerId:binding.ownerId}).lean(),User.findById(binding.ownerId).lean()
   ]);
   if(!card||!program||!owner){await WalletBinding.deleteOne(lease);return false;}
   const active=Boolean(program.enabled&&currentOwner(owner));
   await provider.sync(googlePayload({...config,locale:owner.loyalty?.locale},{...program,enabled:active},card,settings?.location));
   const done=await WalletBinding.updateOne({...lease,version:binding.version},{$set:{ready:true,syncedActive:active,dirty:false,syncedVersion:binding.version,attempts:0,leaseToken:null,leaseUntil:null}});
   if(!done.modifiedCount)await WalletBinding.updateOne(lease,{$set:{ready:true,syncedActive:active,syncedVersion:binding.version,attempts:0,leaseToken:null,leaseUntil:null,nextAttemptAt:new Date()}});
   return true;
  }catch{
   const delay=Math.min(3600000,15000*2**Math.min(binding.attempts,8));
   await WalletBinding.updateOne(lease,{$inc:{attempts:1},$set:{leaseToken:null,leaseUntil:null,nextAttemptAt:new Date(Date.now()+delay)}});
   return false;
  }
 }
 let lastReconcile=0;
 async function reconcile(){
  // An expiry/renewal/suspension may occur without a card write.
  // Reconcile provider state independently, in batches of merchant IDs.
  const owners=await WalletBinding.distinct('ownerId',{provider:'google',ready:true,dirty:false});
  for(const ownerId of owners){
   const [owner,program]=await Promise.all([User.findById(ownerId).lean(),LoyaltyProgram.findOne({ownerId}).lean()]);
   const active=Boolean(program?.enabled&&currentOwner(owner));
   await WalletBinding.updateMany({ownerId,provider:'google',dirty:false,syncedActive:{$ne:active}},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}});
  }
 }
 return {
  async issue(slug,body){
   if(!config.enabled)throw new ApiError(503,'WALLET_NOT_CONFIGURED','Google Wallet not configured');
   fields(body,['secret']);const {program,card}=await cardIdentity(slug,body.secret);
   if(!program.enabled||!currentOwner(await User.findById(program.ownerId).lean()))throw unavailable();
   let binding;
   try{binding=await WalletBinding.findOneAndUpdate({cardId:card._id,provider:'google'},{$setOnInsert:{ownerId:program.ownerId,programId:program._id,cardId:card._id,provider:'google'}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:true}).lean();}
   catch(e){if(e.code!==11000)throw e;binding=await WalletBinding.findOne({cardId:card._id,provider:'google'}).lean();}
   // First-time creation is durable. External provider calls run in the worker,
   // so a slow issuer never blocks the customer card or cashier transaction.
   if(!binding.ready)return {state:'pending'};
   return {state:'ready',url:provider.saveUrl(config.issuerId+'.vefa_'+card._id)};
  },
  async tick(){if(!config.enabled)return;if(Date.now()-lastReconcile>=60000){await reconcile();lastReconcile=Date.now();}return sync();}
 };
}
export function startWalletWorker(config){
 if(!config.enabled)return ()=>{};
 const service=createWalletService(config);let running=false,stopped=false;
 async function tick(){if(stopped||running)return;running=true;try{await service.tick();}catch{console.error('Wallet synchronization will retry');}finally{running=false;}}
 const timer=setInterval(tick,10000);timer.unref?.();void tick();return ()=>{stopped=true;clearInterval(timer);};
}
