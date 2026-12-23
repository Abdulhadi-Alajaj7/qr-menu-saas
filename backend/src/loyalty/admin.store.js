import mongoose from 'mongoose';
import { User, RefreshSession, LoyaltySettings, AdminAudit } from '../models/index.js';
import { DAY } from './rules.js';

const scope={role:'owner',loyalty:{$exists:true}};
const atRevision=(rev,path='loyalty.revision')=>rev===0?{$or:[{[path]:0},{[path]:{$exists:false}}]}:{[path]:rev};
const withSession=(q,s)=>s?q.session(s):q;
const regex=v=>new RegExp(v.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');
const filterFor=(query,now)=>{
 const f={...scope};
 if(query.search){const r=regex(query.search);f.$or=[{name:r},{phone:r},{'loyalty.businessName':r}];}
 if(query.status==='suspended')f.status='inactive';
 if(['trial','active','expired','due'].includes(query.status)){f.status='active';f['loyalty.periodEnd']=query.status==='expired'?{$lte:now}:query.status==='due'?{$gt:now,$lte:new Date(+now+2*DAY)}:{$gt:now};if(query.status==='trial')f['loyalty.term']='trial';if(query.status==='active')f['loyalty.term']={$ne:'trial'};}
 return f;
};
export function createMongoAdminStore(){
 return {
  transaction:fn=>mongoose.connection.transaction(s=>fn(s)),
  findMerchant:(id,s)=>withSession(User.findOne({...scope,_id:id}),s).lean(),
  findAdmin:(id,s)=>withSession(User.findOne({_id:id,role:'super_admin',status:'active'}).select('+passwordHash'),s).lean(),
  async createMerchant(data,s){const [u]=await User.create([data],{session:s});return u.toObject();},
  updateMerchant:(id,rev,patch,s)=>User.findOneAndUpdate({...scope,_id:id,...atRevision(rev)},{$set:patch,$inc:{'loyalty.revision':1}},{session:s,returnDocument:'after',runValidators:true}).lean(),
  updateAdminPassword:(id,oldHash,passwordHash,s)=>User.updateOne({_id:id,role:'super_admin',passwordHash:oldHash,status:'active'},{$set:{passwordHash},$inc:{authEpoch:1}},{session:s}),
  advanceSessionEpoch:(id,sessionId,epoch,s)=>RefreshSession.updateOne({_id:sessionId,userId:id,revokedAt:null},{$set:{authEpoch:epoch}},{session:s}),
  revokeSessions:(id,s,except)=>RefreshSession.updateMany({userId:id,revokedAt:null,...(except?{_id:{$ne:except}}:{})},{$set:{revokedAt:new Date()}},{session:s}),
  async audit(data,s){const [a]=await AdminAudit.create([data],{session:s});return a.toObject();},
  getSettings:s=>withSession(LoyaltySettings.findById('commercial'),s).lean(),
  async saveSettings(payload,revision,s){
   const before=await withSession(LoyaltySettings.findById('commercial'),s).lean();
   if(!before&&revision===0){const [saved]=await LoyaltySettings.create([{_id:'commercial',...payload,revision:1}],{session:s});return saved.toObject();}
   if(!before||(before.revision??0)!==revision)return null;
   return LoyaltySettings.findOneAndUpdate({_id:'commercial',...atRevision(revision,'revision')},{$set:payload,$inc:{revision:1}},{session:s,returnDocument:'after',runValidators:true}).lean();
  },
  async listMerchants(query,now){
   const f=filterFor(query,now),sort=query.sort==='expiry'?{'loyalty.periodEnd':1,_id:1}:{createdAt:-1,_id:-1};
   const [items,total]=await Promise.all([User.find(f).sort(sort).skip((query.page-1)*query.limit).limit(query.limit).lean(),User.countDocuments(f)]);
   return {items,total};
  },
  async overview(now){
   const [total,trial,active,expired,suspended,due,optedIn,recent,payments]=await Promise.all([
    User.countDocuments(scope),...['trial','active','expired','suspended','due'].map(status=>User.countDocuments(filterFor({status},now))),
    User.countDocuments({...scope,status:'active','loyalty.reminderConsent':true}),
    User.find(scope).sort({createdAt:-1,_id:-1}).limit(5).lean(),
    AdminAudit.aggregate([{$match:{action:'subscription_activated','detail.amountMinor':{$type:'number'}}},{$group:{_id:'$detail.currency',amountMinor:{$sum:'$detail.amountMinor'},count:{$sum:1}}},{$sort:{_id:1}}])
   ]);
   return {total,trial,active,expired,suspended,due,optedIn,recent,payments:payments.map(p=>({currency:p._id,amountMinor:p.amountMinor,count:p.count}))};
  },
  async listAudit(query){
   const f={...(query.action?{action:query.action}:{}),...(query.targetId?{targetId:query.targetId}:{})};
   const [items,total]=await Promise.all([AdminAudit.find(f).sort({createdAt:-1,_id:-1}).skip((query.page-1)*query.limit).limit(query.limit).lean(),AdminAudit.countDocuments(f)]);
   return {items,total};
  }
 };
}
