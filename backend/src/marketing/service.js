import mongoose from 'mongoose';
import {User,LoyaltyProgram,LoyaltyCard,MarketingSettings,PushSubscriber,Campaign,Delivery,WalletBinding,AppleRegistration} from '../models/index.js';
import {gate,currentOwner} from '../program/service.js';
import {isSlug,isSecret,isId,digest,fields,unavailable,notFound} from '../program/rules.js';
import {ApiError} from '../utils/api-error.js';
import {invalid,DAY} from '../loyalty/rules.js';
import {defaultMarketing,marketingInput,settingsDto,campaignInput,subscriberInput,endpointInput,MAX_CAMPAIGNS_PER_DAY} from './rules.js';
const missing=()=>new ApiError(404,'NOT_FOUND','Not found');
const stale=()=>new ApiError(409,'CONCURRENT_CHANGE','Reload settings');
const disabled=()=>new ApiError(503,'PUSH_NOT_CONFIGURED','Web Push has not been configured');
const scope=(ownerId)=>({ownerId,active:true});
export async function cardIdentity(slug,secret){
 if(!isSlug(slug)||!isSecret(secret))throw notFound();
 const program=await LoyaltyProgram.findOne({slug}).lean();
 if(!program)throw notFound();
 const card=await LoyaltyCard.findOne({ownerId:program.ownerId,programId:program._id,secretHash:digest(secret)}).lean();
 if(!card)throw notFound();
 return {program,card};
}
function campaignDto(c,counts={}){
 return {id:String(c._id),title:c.title,body:c.body,audience:c.audience,days:c.days,state:c.state,scheduledAt:c.scheduledAt,createdAt:c.createdAt,finishedAt:c.finishedAt,counts:{accepted:0,failed:0,attempted:0,skipped:0,...counts}};
}
export function createMarketingService(config={enabled:false,publicKey:''}){
 return {
  async overview(auth){
   const {ownerId,owner}=await gate(auth,null,{ownerOnly:true});
   const [settings,program,subscribers,campaigns,automatic,walletRows,appleDevices,applePending]=await Promise.all([
    MarketingSettings.findOne({ownerId}).lean(),LoyaltyProgram.findOne({ownerId}).lean(),PushSubscriber.countDocuments(scope(ownerId)),Campaign.find({ownerId}).sort({createdAt:-1}).limit(30).lean(),
    Delivery.aggregate([{$match:{ownerId,source:'automatic'}},{$group:{_id:'$status',count:{$sum:1}}}]),
    WalletBinding.aggregate([{$match:{ownerId}},{$group:{_id:'$provider',ready:{$sum:{$cond:['$ready',1,0]}},pending:{$sum:{$cond:['$dirty',1,0]}}}}]),AppleRegistration.countDocuments({ownerId}),AppleRegistration.countDocuments({ownerId,pending:true})
   ]);
   const groups=await Delivery.aggregate([{$match:{ownerId,campaignId:{$in:campaigns.map(c=>c._id)}}},{$group:{_id:{campaign:'$campaignId',status:'$status'},count:{$sum:1}}}]);
   const counts={};for(const g of groups){const id=String(g._id.campaign);(counts[id]??={})[g._id.status]=g.count;}
   return {settings:settingsDto(settings??defaultMarketing(owner.loyalty.locale)),programEnabled:Boolean(program?.enabled),pushConfigured:config.enabled,subscribers,campaigns:campaigns.map(c=>campaignDto(c,counts[String(c._id)])),automatic:Object.fromEntries(automatic.map(g=>[g._id,g.count])),wallet:{apple:config.appleEnabled?'configured':'setup_required',google:config.googleEnabled?'configured':'setup_required'},walletStats:{apple:{ready:0,pending:0,...walletRows.find(x=>x._id==='apple'),devices:appleDevices,pendingDevices:applePending},google:{ready:0,pending:0,...walletRows.find(x=>x._id==='google')}}};
  },
  async saveSettings(auth,body){
   const {revision,...data}=marketingInput(body);
   return mongoose.connection.transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    const existing=await MarketingSettings.findOne({ownerId}).session(session).lean();
    if(!existing){if(revision!==0)throw stale();const [s]=await MarketingSettings.create([{ownerId,...data,revision:1}],{session});await WalletBinding.updateMany({ownerId},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}},{session});return {settings:settingsDto(s)};}
    const result=await MarketingSettings.findOneAndUpdate({ownerId,revision},{$set:data,$inc:{revision:1}},{session,returnDocument:'after',runValidators:true}).lean();
    if(!result)throw stale();await WalletBinding.updateMany({ownerId},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}},{session});return {settings:settingsDto(result)};
   });
  },
  async createCampaign(auth,body){
   if(!config.enabled)throw disabled();
   const data=campaignInput(body);
   return mongoose.connection.transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    const previous=await Campaign.findOne({ownerId,requestId:data.requestId}).session(session).lean();
    if(previous){if(previous.title!==data.title||previous.body!==data.body||previous.audience!==data.audience||previous.days!==data.days||(body.scheduledAt!==null&&+previous.scheduledAt!==+data.scheduledAt))throw stale();return {campaign:campaignDto(previous)};}
    if(!await LoyaltyProgram.exists({ownerId,enabled:true}).session(session))throw unavailable();
    if(await Campaign.countDocuments({ownerId,createdAt:{$gte:new Date(Date.now()-DAY)}}).session(session)>=MAX_CAMPAIGNS_PER_DAY)throw new ApiError(429,'CAMPAIGN_LIMIT','Three campaigns per 24 hours');
    const [c]=await Campaign.create([{ownerId,...data}],{session});return {campaign:campaignDto(c)};
   });
  },
  async cancelCampaign(auth,id){
   if(!isId(id))throw missing();
   return mongoose.connection.transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    const c=await Campaign.findOneAndUpdate({_id:id,ownerId,state:{$in:['queued','sending']}},{$set:{state:'cancelled',finishedAt:new Date()}},{session,returnDocument:'after'}).lean();
    if(!c)throw missing();return {campaign:campaignDto(c)};
   });
  },
  async publicStatus(slug,body){
   fields(body,['secret','endpoint']);const {card,program}=await cardIdentity(slug,body.secret);
   const endpointHash=body.endpoint?endpointInput(body.endpoint).endpointHash:null;
   const subscribed=endpointHash?Boolean(await PushSubscriber.exists({cardId:card._id,ownerId:program.ownerId,endpointHash,active:true})):false;
   return {configured:config.enabled,publicKey:config.publicKey,googleWalletConfigured:Boolean(config.googleEnabled),appleWalletConfigured:Boolean(config.appleEnabled),subscribed};
  },
  async subscribe(slug,body){
   if(!config.enabled)throw disabled();
   const input=subscriberInput(body),{program,card}=await cardIdentity(slug,body.secret);
   const owner=await User.findById(program.ownerId).lean();
   if(!program.enabled||!currentOwner(owner))throw unavailable();
   // The browser subscription can be shared by many shops. Within one shop
   // the endpoint is bound to only one card, without exposing prior identity.
   await PushSubscriber.findOneAndUpdate({ownerId:program.ownerId,endpointHash:input.endpointHash},{$set:{cardId:card._id,programId:program._id,endpoint:input.endpoint,keys:input.keys,locale:input.locale,consentedAt:new Date(),active:true},$setOnInsert:{ownerId:program.ownerId,endpointHash:input.endpointHash}},{upsert:true,runValidators:true});
   return {subscribed:true};
  },
  async unsubscribe(slug,body){
   fields(body,['secret','endpoint']);const {program,card}=await cardIdentity(slug,body.secret);
   const f={ownerId:program.ownerId,cardId:card._id,active:true,...(body.endpoint?{endpointHash:endpointInput(body.endpoint).endpointHash}:{})};
   await PushSubscriber.updateMany(f,{$set:{active:false}});return {subscribed:false};
  }
 };
}
