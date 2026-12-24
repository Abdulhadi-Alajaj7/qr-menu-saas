import mongoose from 'mongoose';
import { User, ReminderDelivery } from '../models/index.js';
import { dueFilter, eligible, getReminderSettings, KINDS, LANG } from './reminder-settings.js';

export function reminderConfig(env=process.env) {
 if(env.LOYALTY_REMINDERS_ENABLED!=='true')return null;
 const {WHATSAPP_GRAPH_VERSION:version,WHATSAPP_PHONE_NUMBER_ID:phoneId,WHATSAPP_ACCESS_TOKEN:token,WHATSAPP_APP_SECRET:appSecret,WHATSAPP_WEBHOOK_VERIFY_TOKEN:verifyToken}=env;
 // Fail closed, without preventing the rest of the platform from starting.
 if(!/^v\d+\.\d+$/.test(version??'')||!/^\d+$/.test(phoneId??'')||!token||!appSecret||!verifyToken){console.warn('WhatsApp reminder integration disabled: incomplete configuration');return null;}
 return {version,phoneId,token,appSecret,verifyToken};
}
export async function sendWhatsApp(config,d,fetcher=fetch) {
 try {
  const response=await fetcher('https://graph.facebook.com/'+config.version+'/'+config.phoneId+'/messages',{
   method:'POST',redirect:'error',headers:{Authorization:'Bearer '+config.token,'Content-Type':'application/json'},
   body:JSON.stringify({messaging_product:'whatsapp',to:d.phone,type:'template',biz_opaque_callback_data:String(d._id),template:{
    name:d.template,language:{code:LANG[d.locale]},
    components:[{type:'body',parameters:[{type:'text',text:d.name},{type:'text',text:new Date(d.periodEnd).toISOString().slice(0,10)}]}]
   }}),signal:AbortSignal.timeout(15000)
  });
  const body=await response.json().catch(()=>null);
  if(!response.ok){
   const errorCode=Number.isSafeInteger(body?.error?.code)?String(body.error.code):'HTTP_'+response.status;
   return {state:response.status>=400&&response.status<500&&response.status!==408? 'failed':'unknown',errorCode};
  }
  const id=body?.messages?.[0]?.id;
  return typeof id==='string'&&id.length>0&&id.length<=512?{state:'accepted',providerId:id}:{state:'unknown'};
 }catch{return {state:'unknown'};}
}
const rank={sending:0,unknown:0,accepted:1,sent:2,failed:2.5,delivered:3,read:4,skipped:5};
export function nextStatus(old,event){
 if(old.providerAt&&!event.providerAt)return null;
 if(old.state==='skipped'||event.providerId&&old.providerId&&old.providerId!==event.providerId)return null;
 if(event.state==='failed'&&['delivered','read'].includes(old.state))return null;
 if(event.state==='sent'&&old.state==='failed')return null;
 if(rank[event.state]<rank[old.state])return null;
 if(event.state===old.state&&(!event.providerAt||old.providerAt&&+event.providerAt<=+old.providerAt))return null;
 return {state:event.state,statusAt:new Date(),...(event.providerId?{providerId:event.providerId}:{}),...(event.providerAt?{providerAt:event.providerAt}:{}),errorCode:event.errorCode??null};
}
export async function applyReminderStatus(filter,event){
 await mongoose.connection.transaction(async session=>{
  const old=await ReminderDelivery.findOne(filter).session(session).lean();if(!old)return;
  const patch=nextStatus(old,event);if(!patch)return;
  await ReminderDelivery.updateOne({_id:old._id},{$set:patch},{session});
  const key='loyalty.notices.'+old.kind;
  await User.updateOne({_id:old.ownerId,'loyalty.periodEnd':old.periodEnd,[key+'.deliveryId']:String(old._id)},{$set:{[key]:{state:patch.state,at:patch.statusAt,deliveryId:String(old._id)}}},{session});
 });
}
async function claim(user,kind,settings,now){
 try {
  return await mongoose.connection.transaction(async session=>{
   const current=await getReminderSettings(session);
   if(!current.enabled||current.revision!==settings.revision)return null;
   const id=new mongoose.Types.ObjectId();
   const key='loyalty.notices.'+kind;
   // A corrected subscription may restore a previously processed expiry.
   // Reattach its historical claim instead of sending or repeatedly attempting it.
   const prior=await ReminderDelivery.findOne({ownerId:user._id,periodEnd:user.loyalty.periodEnd,kind}).session(session).lean();
   if(prior){
    await User.updateOne({...dueFilter(kind,current,now),_id:user._id,'loyalty.periodEnd':user.loyalty.periodEnd},{$set:{[key]:{state:prior.state,at:prior.statusAt,deliveryId:String(prior._id)}}},{session});
    return null;
   }
   const u=await User.findOneAndUpdate({...dueFilter(kind,current,now),_id:user._id,'loyalty.periodEnd':user.loyalty.periodEnd},{$set:{[key]:{state:'sending',at:now,deliveryId:String(id)}}},{session,returnDocument:'after'}).lean();
   if(!u)return null;
   const locale=u.loyalty.locale,template=current.templates[kind][locale];
   if(!template||!/^[1-9]\d{7,14}$/.test(u.phone??''))throw new Error('Invalid recipient configuration');
   const [d]=await ReminderDelivery.create([{_id:id,ownerId:u._id,name:u.name,businessName:u.loyalty.businessName,phone:u.phone,periodEnd:u.loyalty.periodEnd,kind,locale,template,state:'sending',statusAt:now,createdAt:now}],{session});
   return d.toObject();
  });
 }catch(e){if(e.code===11000)return null;throw e;}
}
export function createReminderWorker({config,send=sendWhatsApp,clock=()=>new Date()}={}){
 let busy=false,stopped=false;
 async function tick(){
  if(!config||busy||stopped)return;
  busy=true;
  try{
   const now=new Date(clock()),settings=await getReminderSettings();
   // A crashed/timeout claim may already have reached Meta. Never resend it.
   for(const d of await ReminderDelivery.find({state:'sending',statusAt:{$lt:new Date(+now-5*60*1000)}}).limit(100).lean())await applyReminderStatus({_id:d._id,state:'sending'},{state:'unknown'});
   if(!settings.enabled)return;
   for(const kind of KINDS){
    if(!settings.kinds[kind])continue;
    const users=await User.find({...dueFilter(kind,settings,now),phone:{$regex:/^[1-9]\d{7,14}$/},'loyalty.locale':{$in:Object.keys(LANG)}}).sort({'loyalty.periodEnd':-1,_id:1}).limit(20).lean();
    for(const u of users){
     if(stopped)return;
     const d=await claim(u,kind,settings,now);if(!d)continue;
     const [fresh,latest]=await Promise.all([User.findById(d.ownerId).lean(),getReminderSettings()]);
     if(stopped||!latest.enabled||latest.revision!==settings.revision||!eligible(fresh,kind,latest,new Date(clock()))||fresh.phone!==d.phone||+new Date(fresh.loyalty.periodEnd)!==+d.periodEnd){
      await applyReminderStatus({_id:d._id,state:'sending'},{state:'skipped'});continue;
     }
     let result;try{result=await send(config,d);}catch{result={state:'unknown'};}
     await applyReminderStatus({_id:d._id},result);
    }
   }
  }finally{busy=false;}
 }
 return {tick,stop:()=>{stopped=true;}};
}
export function startReminderWorker(config){
 if(!config)return ()=>{};
 const worker=createReminderWorker({config}),tick=()=>worker.tick().catch(()=>console.error('Loyalty reminder worker: processing failed'));
 void tick();const timer=setInterval(()=>void tick(),60000);timer.unref();
 return ()=>{worker.stop();clearInterval(timer);};
}
