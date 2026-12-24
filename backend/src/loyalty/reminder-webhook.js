import { Router, raw } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { applyReminderStatus } from './reminders.js';
function safeEqual(a,b){
 if(typeof a!=='string'||typeof b!=='string')return false;
 const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb);
}
export function validSignature(body,signature,secret){
 return Buffer.isBuffer(body)&&Boolean(secret)&&safeEqual(signature,'sha256='+createHmac('sha256',secret).update(body).digest('hex'));
}
export function parseStatuses(payload,phoneId){
 const events=[];
 if(payload?.object!=='whatsapp_business_account'||!Array.isArray(payload.entry))return events;
 for(const entry of payload.entry){
  if(!Array.isArray(entry?.changes))continue;
  for(const change of entry.changes){
   const value=change?.value;
   if(change?.field!=='messages'||value?.metadata?.phone_number_id!==phoneId||!Array.isArray(value.statuses))continue;
   for(const item of value.statuses){
    if(!['sent','delivered','read','failed'].includes(item?.status)||typeof item.id!=='string'||!item.id||item.id.length>512||!/^\d{1,15}$/.test(item.recipient_id??'')||!/^\d{1,12}$/.test(item.timestamp??''))continue;
    const timestamp=new Date(Number(item.timestamp)*1000);
    if(!Number.isFinite(+timestamp))continue;
    const callback=item.biz_opaque_callback_data;
    if(callback!=null&&!/^[a-f0-9]{24}$/i.test(callback))continue;
    const filter={phone:item.recipient_id,...(callback?{_id:callback,$or:[{providerId:{$exists:false}},{providerId:item.id}]}:{providerId:item.id})};
    events.push({filter,event:{state:item.status,providerId:item.id,providerAt:timestamp,...(item.status==='failed'&&Number.isSafeInteger(item.errors?.[0]?.code)?{errorCode:String(item.errors[0].code)}:{})}});
   }
  }
 }
 return events;
}
export function createReminderWebhook(config,apply=applyReminderStatus){
 const router=Router();
 router.get('/',(req,res)=>{
  if(!config)return res.sendStatus(404);
  const q=req.query;
  if(q['hub.mode']!=='subscribe'||!safeEqual(q['hub.verify_token'],config.verifyToken)||typeof q['hub.challenge']!=='string'||q['hub.challenge'].length>256)return res.sendStatus(403);
  res.type('text/plain').send(q['hub.challenge']);
 });
 router.post('/',raw({type:'application/json',limit:'256kb'}),async(req,res)=>{
  if(!config)return res.sendStatus(404);
  if(!validSignature(req.body,req.get('x-hub-signature-256'),config.appSecret))return res.sendStatus(403);
  let body;try{body=JSON.parse(req.body.toString('utf8'));}catch{return res.sendStatus(400);}
  for(const {filter,event} of parseStatuses(body,config.phoneId))await apply(filter,event);
  res.sendStatus(200);
 });
 return router;
}
