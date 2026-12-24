import mongoose from 'mongoose';
import {analyticsInput,merchantAnalytics} from './analytics.js';
import {randomBytes} from 'node:crypto';
import {User,RefreshSession,LoyaltyProgram,LoyaltyCard,LoyaltyEvent,WalletBinding,PushSubscriber,WalletDownload} from '../models/index.js';
import {hashPassword,verifyPassword} from '../utils/password.js';
import {ApiError,unauthorized} from '../utils/api-error.js';
import {invalid,text,membershipStatus} from '../loyalty/rules.js';
import {fields,isId,isSecret,isRecoveryKey,recoveryDigest,isSlug,programInput,operationInput,lookupValue,applyOperation,revision,programDto,cardDto,token,code,digest,conflict,notFound,unavailable,passwordRequired} from './rules.js';

const transaction=fn=>mongoose.connection.transaction(fn);
const q=(query,session)=>session?query.session(session):query;
export const currentOwner=u=>u?.role==='owner'&&u.status==='active'&&membershipStatus(u.loyalty)!=='expired';
const staffDto=u=>({id:String(u._id),name:u.name,email:u.email,status:u.status,revision:u.staff.revision??0,mustChangePassword:u.staff.mustChangePassword,createdAt:u.createdAt});
const auditDto=e=>({id:String(e._id),kind:e.kind,code:e.code,actorName:e.actorName,stamps:e.stamps,reward:e.reward,createdAt:e.createdAt});
const stale=()=>new ApiError(409,'CONCURRENT_CHANGE','Reload the latest version');
const missing=()=>new ApiError(404,'NOT_FOUND','Not found');
const duplicate=err=>err?.code===11000;
const password=()=>randomBytes(18).toString('base64url');
const epochFilter=auth=>auth.authEpoch===0?{$or:[{authEpoch:0},{authEpoch:{$exists:false}}]}:{authEpoch:auth.authEpoch};

/** Every write serializes on the owning account. A concurrent suspension,
 * renewal, password reset, card operation or staff action cannot race the gate. */
export async function gate(auth,session,{ownerOnly=false}={}){
 const {user}=auth;
 if(!['owner','cashier'].includes(user.role)||(ownerOnly&&user.role!=='owner'))throw unavailable();
 const actor=await q(User.findOne({_id:user.id,role:user.role,status:'active',...epochFilter(auth)}),session).lean();
 if(!actor)throw unauthorized();
 const ownerId=actor.role==='owner'?actor._id:actor.staff?.ownerId;
 if(!ownerId)throw unavailable();
 if(actor.role==='owner'?actor.loyalty?.mustChangePassword:actor.staff?.mustChangePassword)throw passwordRequired();
 const owner=actor.role==='owner'?actor:await q(User.findOne({_id:ownerId,role:'owner'}),session).lean();
 if(!currentOwner(owner))throw unavailable();
 if(session){
  const fence=await User.updateOne({_id:ownerId,role:'owner',status:'active','loyalty.periodEnd':{$gt:new Date()}},{$inc:{loyaltyWriteVersion:1}},{session,timestamps:false});
  if(fence.modifiedCount!==1)throw unavailable();
  if(actor.role==='cashier'){
   const employee=await User.updateOne({_id:actor._id,status:'active',...epochFilter(auth)},{$inc:{loyaltyWriteVersion:1}},{session,timestamps:false});
   if(employee.modifiedCount!==1)throw unauthorized();
  }
 }
 return {actor,ownerId,owner};
}
async function enabledProgram(ownerId,session){
 const p=await q(LoyaltyProgram.findOne({ownerId,enabled:true}),session).lean();
 if(!p)throw unavailable();return p;
}
async function lookupProgram(slug,session){
 if(!isSlug(slug))throw missing();
 const p=await q(LoyaltyProgram.findOne({slug}),session).lean();if(!p)throw missing();
 const owner=await q(User.findOne({_id:p.ownerId,role:'owner'}),session).lean();
 return {p,available:Boolean(p.enabled&&currentOwner(owner))};
}
function pageValue(v){if(v===undefined)return 1;if(typeof v!=='string'||!/^\d{1,4}$/.test(v)||Number(v)<1||Number(v)>1000)throw invalid('Invalid page');return Number(v);}
export function createProgramService(){
 return {
  async overview(auth){
   const {ownerId}=await gate(auth,null,{ownerOnly:true});
   const [program,counts,events]=await Promise.all([
    LoyaltyProgram.findOne({ownerId}).lean(),
    LoyaltyCard.aggregate([{$match:{ownerId}},{$group:{_id:null,customers:{$sum:1},visits:{$sum:'$visits'},redeemed:{$sum:'$redeemed'},returning:{$sum:{$cond:[{$gte:['$visits',2]},1,0]}},ready:{$sum:{$cond:[{$eq:['$stamps','$target']},1,0]}}}}]),
    LoyaltyEvent.find({ownerId}).sort({createdAt:-1,_id:-1}).limit(6).lean()
   ]);
   const {customers=0,visits=0,redeemed=0,returning=0,ready=0}=counts[0]??{};
   return {program:programDto(program),stats:{customers,visits,redeemed,returning,ready},recent:events.map(auditDto)};
  },
  async saveProgram(auth,body){
   const {revision:expected,...data}=programInput(body);
   return transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    const existing=await LoyaltyProgram.findOne({ownerId}).session(session).lean();
    if(!existing){
     if(expected!==0)throw stale();
     const [p]=await LoyaltyProgram.create([{ownerId,slug:token(),...data,revision:1}],{session});return {program:programDto(p)};
    }
    const p=await LoyaltyProgram.findOneAndUpdate({ownerId,revision:expected},{$set:data,$inc:{revision:1}},{session,runValidators:true,returnDocument:'after'}).lean();
    if(!p)throw stale();
    await WalletBinding.updateMany({ownerId},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}},{session});
    return {program:programDto(p)};
   });
  },
  async publicProgram(slug){const {p,available}=await lookupProgram(slug);return {program:programDto(p),available};},
  async publicCard(slug,body){
   fields(body,['secret','create']);if(!isSecret(body.secret)||typeof body.create!=='boolean')throw invalid('Invalid card request');
   const secretHash=digest(body.secret);
   const existing=async(p,session)=>q(LoyaltyCard.findOne({programId:p._id,ownerId:p.ownerId,secretHash}),session).lean();
   if(!body.create){
    const {p,available}=await lookupProgram(slug);const card=await existing(p);
    if(!card)throw notFound();return {program:programDto(p),available,card:cardDto(card,{customer:true})};
   }
   // Collision retry is bounded; idempotent issuance recovers the same card
   // if a response is lost, using the browser-generated private secret.
   for(let i=0;i<5;i++)try{
    return await transaction(async session=>{
     const {p,available}=await lookupProgram(slug,session);
     const old=await existing(p,session);
     if(old)return {program:programDto(p),available,card:cardDto(old,{customer:true})};
     if(!available)throw unavailable();
     const f=await User.updateOne({_id:p.ownerId,role:'owner',status:'active','loyalty.periodEnd':{$gt:new Date()}},{$inc:{loyaltyWriteVersion:1}},{session,timestamps:false});
     if(f.modifiedCount!==1)throw unavailable();
     const [card]=await LoyaltyCard.create([{ownerId:p.ownerId,programId:p._id,secretHash,scanToken:token(),code:code(),target:p.target,reward:p.reward}],{session});
     return {program:programDto(p),available:true,card:cardDto(card,{customer:true})};
    });
   }catch(e){if(!duplicate(e)||i===4)throw e;}
  },
  async setRecoveryKey(slug,body){
   fields(body,['secret','recoveryKey']);
   if(!isSecret(body.secret)||!isRecoveryKey(body.recoveryKey))throw invalid('Invalid recovery request');
   const {p,available}=await lookupProgram(slug);
   try{
    const card=await LoyaltyCard.findOneAndUpdate({ownerId:p.ownerId,programId:p._id,secretHash:digest(body.secret)},{$set:{recoveryHash:recoveryDigest(body.recoveryKey),recoveryConfigured:true}},{returnDocument:'after'}).lean();
    if(!card)throw notFound();
    return {program:programDto(p),available,card:cardDto(card,{customer:true})};
   }catch(e){if(duplicate(e))throw invalid('Generate another recovery key');throw e;}
  },
  async restoreCard(slug,body){
   fields(body,['recoveryKey','secret','nextRecoveryKey']);
   if(!isSecret(body.secret)||!isRecoveryKey(body.recoveryKey)||!isRecoveryKey(body.nextRecoveryKey)||body.recoveryKey===body.nextRecoveryKey)throw invalid('Invalid recovery request');
   const secretHash=digest(body.secret),recoveryHash=recoveryDigest(body.nextRecoveryKey),priorHash=recoveryDigest(body.recoveryKey);
   for(let i=0;i<5;i++)try{
    return await transaction(async session=>{
     const {p,available}=await lookupProgram(slug,session),scope={programId:p._id,ownerId:p.ownerId};
     // A lost HTTP response can be retried with the same new credentials.
     const replay=await LoyaltyCard.findOne({...scope,secretHash,recoveryHash}).session(session).lean();
     if(replay)return {program:programDto(p),available,card:cardDto(replay,{customer:true})};
     const before=await LoyaltyCard.findOne({...scope,recoveryHash:priorHash}).session(session).lean();
     if(!before)throw notFound();
     let nextCode=code();while(nextCode===before.code)nextCode=code();
     let nextToken=token();while(nextToken===before.scanToken)nextToken=token();
     const card=await LoyaltyCard.findOneAndUpdate({...scope,_id:before._id,recoveryHash:priorHash},{$set:{secretHash,recoveryHash,recoveryConfigured:true,scanToken:nextToken,code:nextCode},$inc:{revision:1}},{session,returnDocument:'after',runValidators:true}).lean();
     if(!card)throw notFound();
     // Rotate static cashier codes, detach prior browser push endpoints and expire
     // pending pass downloads; installed Wallet passes are separately managed.
     await PushSubscriber.updateMany({ownerId:p.ownerId,cardId:card._id,active:true},{$set:{active:false}},{session});
     await WalletDownload.deleteMany({ownerId:p.ownerId,cardId:card._id},{session});
     await WalletBinding.updateMany({ownerId:p.ownerId,cardId:card._id},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}},{session});
     return {program:programDto(p),available,card:cardDto(card,{customer:true})};
    });
   }catch(e){if(!duplicate(e)||i===4){if(duplicate(e))throw invalid('Generate new recovery credentials');throw e;}}
  },
  async analytics(auth,query){
   const input=analyticsInput(query);
   const {ownerId}=await gate(auth,null,{ownerOnly:true});
   return merchantAnalytics(ownerId,input);
  },
  async cashierStatus(auth){
   const actor=await User.findOne({_id:auth.user.id,role:auth.user.role,status:'active',...epochFilter(auth)}).lean();
   if(!actor)throw unauthorized();
   const owner=actor.role==='owner'?actor:await User.findOne({_id:actor.staff?.ownerId,role:'owner'}).lean();
   const p=owner?await LoyaltyProgram.findOne({ownerId:owner._id}).lean():null;
   return {businessName:owner?.loyalty?.businessName??'',available:Boolean(currentOwner(owner)&&p?.enabled),subscriptionActive:Boolean(currentOwner(owner)),mustChangePassword:Boolean(actor.role==='owner'?actor.loyalty?.mustChangePassword:actor.staff?.mustChangePassword),program:programDto(p)};
  },
  async lookup(auth,body){
   fields(body,['value']);const filter=lookupValue(body.value);const {ownerId}=await gate(auth);
   const p=await enabledProgram(ownerId);const card=await LoyaltyCard.findOne({ownerId,programId:p._id,...filter}).lean();
   if(!card)throw notFound();return {card:cardDto(card)};
  },
  async operate(auth,id,body){
   if(!isId(id))throw notFound();const input=operationInput(body);
   return transaction(async session=>{
    const {ownerId,actor}=await gate(auth,session);const p=await enabledProgram(ownerId,session);
    const old=await LoyaltyEvent.findOne({ownerId,requestId:input.requestId}).session(session).lean();
    const card=await LoyaltyCard.findOne({_id:id,ownerId,programId:p._id}).session(session).lean();
    if(!card)throw notFound();
    if(old){
     if(String(old.cardId)!==id||String(old.actorId)!==String(actor._id)||old.kind!==input.kind||old.beforeRevision!==input.revision)throw conflict();
     return {card:cardDto(card),replayed:true,event:auditDto(old)};
    }
    if(card.revision!==input.revision)throw conflict();
    const patch=applyOperation(card,input.kind);
    const changed=await LoyaltyCard.findOneAndUpdate({_id:card._id,ownerId,revision:input.revision},{$set:patch},{session,returnDocument:'after',runValidators:true}).lean();
    if(!changed)throw conflict();
    const [event]=await LoyaltyEvent.create([{ownerId,programId:p._id,cardId:card._id,actorId:actor._id,actorName:actor.name,kind:input.kind,requestId:input.requestId,beforeRevision:card.revision,afterRevision:changed.revision,stamps:changed.stamps,reward:card.reward,code:card.code}],{session});
    await WalletBinding.updateMany({ownerId,cardId:card._id},{$inc:{version:1},$set:{dirty:true,nextAttemptAt:new Date()}},{session});
    return {card:cardDto(changed),replayed:false,event:auditDto(event)};
   });
  },
  async records(auth,query,kind){
   const {ownerId}=await gate(auth,null,{ownerOnly:true});const page=pageValue(query.page),limit=25;
   const model=kind==='events'?LoyaltyEvent:LoyaltyCard;
   const sort=kind==='events'?{createdAt:-1,_id:-1}:{lastVisit:-1,_id:-1};
   const criteria={ownerId};
   if(kind==='cards'&&query.code!==undefined){if(typeof query.code!=='string'||!/^\d{1,8}$/.test(query.code))throw invalid('Invalid code');criteria.code={$regex:'^'+query.code};}
   const [items,total]=await Promise.all([model.find(criteria).sort(sort).skip((page-1)*limit).limit(limit).lean(),model.countDocuments(criteria)]);
   return {items:items.map(kind==='events'?auditDto:c=>cardDto(c)),pagination:{page,total,totalPages:Math.max(1,Math.ceil(total/limit))}};
  },
  async staff(auth){
   const {ownerId}=await gate(auth,null,{ownerOnly:true});const users=await User.find({role:'cashier','staff.ownerId':ownerId}).sort({createdAt:-1}).limit(50).lean();return {staff:users.map(staffDto)};
  },
  async createStaff(auth,body){
   fields(body,['name','email']);const name=text(body.name,120),email=text(body.email,254).toLowerCase();
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.endsWith('@accounts.invalid'))throw invalid('Invalid email');
   const temporaryPassword=password(),passwordHash=await hashPassword(temporaryPassword);
   try{return await transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    if(await User.countDocuments({role:'cashier','staff.ownerId':ownerId}).session(session)>=50)throw invalid('Staff limit reached');
    const [u]=await User.create([{name,email,passwordHash,role:'cashier',staff:{ownerId,mustChangePassword:true}}],{session});return {staff:staffDto(u),temporaryPassword};
   });}catch(e){if(duplicate(e))throw new ApiError(409,'EMAIL_IN_USE','Email is already in use');throw e;}
  },
  async updateStaff(auth,id,body,reset=false){
   if(!isId(id))throw missing();fields(body,reset?['revision']:['status','revision']);const expected=revision(body.revision);
   if(!reset&&!['active','inactive'].includes(body.status))throw invalid('Invalid status');
   const temporaryPassword=reset?password():null,passwordHash=reset?await hashPassword(temporaryPassword):null;
   return transaction(async session=>{
    const {ownerId}=await gate(auth,session,{ownerOnly:true});
    const match={_id:id,role:'cashier','staff.ownerId':ownerId,'staff.revision':expected};
    const u=await User.findOneAndUpdate(match,{$set:reset?{passwordHash,'staff.mustChangePassword':true}:{status:body.status},$inc:{authEpoch:1,'staff.revision':1}},{session,returnDocument:'after'}).lean();
    if(!u){if(!await User.exists({_id:id,role:'cashier','staff.ownerId':ownerId}).session(session))throw missing();throw stale();}
    await RefreshSession.updateMany({userId:id,revokedAt:null},{$set:{revokedAt:new Date()}},{session});
    return {staff:staffDto(u),...(reset?{temporaryPassword}:{})};
   });
  },
  async changeCashierPassword(auth,body){
   fields(body,['currentPassword','newPassword']);const {currentPassword,newPassword}=body;
   if(typeof currentPassword!=='string'||currentPassword.length>256||typeof newPassword!=='string'||[...newPassword].length<15||[...newPassword].length>128||currentPassword===newPassword)throw invalid('Choose a different password with 15–128 characters');
   const u=await User.findOne({_id:auth.user.id,role:'cashier',status:'active',...epochFilter(auth)}).select('+passwordHash').lean();
   if(!u||!await verifyPassword(currentPassword,u.passwordHash))throw new ApiError(403,'INVALID_PASSWORD','Current password is incorrect');
   const passwordHash=await hashPassword(newPassword);
   await transaction(async session=>{
    const update=await User.updateOne({_id:u._id,passwordHash:u.passwordHash,status:'active',...epochFilter(auth)},{$set:{passwordHash,'staff.mustChangePassword':false},$inc:{authEpoch:1,'staff.revision':1}},{session});
    if(update.modifiedCount!==1)throw stale();
    await RefreshSession.updateMany({userId:u._id,_id:{$ne:auth.sessionId},revokedAt:null},{$set:{revokedAt:new Date()}},{session});
    await RefreshSession.updateOne({_id:auth.sessionId,userId:u._id,revokedAt:null},{$set:{authEpoch:(u.authEpoch??0)+1}},{session});
   });
   return {changed:true};
  }
 };
}
