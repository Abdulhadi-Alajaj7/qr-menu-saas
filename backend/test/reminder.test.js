import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import express from 'express';
import { defaultReminderSettings,validateReminderSettings,eligible } from '../src/loyalty/reminder-settings.js';
import { reminderConfig,sendWhatsApp,nextStatus } from '../src/loyalty/reminders.js';
import { validSignature,parseStatuses,createReminderWebhook } from '../src/loyalty/reminder-webhook.js';
const config={version:'v25.0',phoneId:'12345',token:'fixture',appSecret:'fixture-secret',verifyToken:'fixture-verify'};
const id='123456789012345678901234';
test('settings default paused, validates bounds, locale templates and manual variables',()=>{
 const s=defaultReminderSettings({});assert.equal(s.enabled,false);
 assert.equal(validateReminderSettings(s).leadDays,2);
 assert.throws(()=>validateReminderSettings({...s,enabled:true}));
 assert.throws(()=>validateReminderSettings({...s,leadDays:0}));
 assert.throws(()=>validateReminderSettings({...s,manual:{...s.manual,expired:{...s.manual.expired,en:'{other}'}}}));
 const valid=defaultReminderSettings({WHATSAPP_EXPIRING_TEMPLATE:'before',WHATSAPP_EXPIRED_TEMPLATE:'after'});
 assert.equal(validateReminderSettings({...valid,enabled:true}).templates.expired.tr,'after');
 assert.equal(reminderConfig({}),null);
});
test('eligibility requires consent, verification, active account and current window',()=>{
 const now=new Date('2026-12-24T00:00:00Z'),settings=defaultReminderSettings({}),u={role:'owner',status:'active',loyalty:{periodEnd:new Date('2026-12-25T00:00:00Z'),phoneVerifiedAt:now,reminderConsent:true}};
 assert.equal(eligible(u,'expiring',settings,now),true);
 assert.equal(eligible(u,'expired',settings,now),false);
 u.loyalty.reminderConsent=false;assert.equal(eligible(u,'expiring',settings,now),false);
 u.loyalty.reminderConsent=true;u.loyalty.periodEnd=new Date('2026-10-01');assert.equal(eligible(u,'expired',settings,now),false);
});
test('Meta transport uses approved localized template, correlates callback and distinguishes failures',async()=>{
 const d={_id:id,phone:'905551234567',locale:'tr',template:'before',name:'Test',periodEnd:new Date('2026-12-25')};
 const accepted=await sendWhatsApp(config,d,async(url,options)=>{
  assert.equal(url,'https://graph.facebook.com/v25.0/12345/messages');
  const payload=JSON.parse(options.body);assert.equal(payload.biz_opaque_callback_data,id);assert.equal(payload.template.language.code,'tr');assert.equal(payload.template.components[0].parameters[1].text,'2026-12-25');
  return new Response(JSON.stringify({messages:[{id:'wamid.test'}]}),{status:200});
 });assert.deepEqual(accepted,{state:'accepted',providerId:'wamid.test'});
 assert.equal((await sendWhatsApp(config,d,async()=>new Response('{}',{status:400}))).state,'failed');
 assert.equal((await sendWhatsApp(config,d,async()=>new Response('{}',{status:503}))).state,'unknown');
 assert.equal((await sendWhatsApp(config,d,async()=>{throw Error('timeout');})).state,'unknown');
});
test('delivery states never regress; signed delivery can resolve uncertainty',()=>{
 const sent={state:'sent',providerId:'wamid.test',providerAt:new Date(1000)},delivered={...sent,state:'delivered',providerAt:new Date(2000)};
 assert.equal(nextStatus(delivered,{state:'accepted'}),null);
 assert.equal(nextStatus(delivered,{...sent,state:'failed'}),null);
 assert.equal(nextStatus(delivered,delivered),null);
 assert.equal(nextStatus({state:'unknown'},delivered).state,'delivered');
 assert.equal(nextStatus({state:'failed'},delivered).state,'delivered');
 assert.equal(nextStatus(delivered,{...delivered,providerId:'other',state:'read'}),null);
});
const webhookPayload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:config.phoneId},statuses:[{id:'wamid.test',recipient_id:'905551234567',status:'delivered',timestamp:'1798070400',biz_opaque_callback_data:id}]}}]}]};
test('webhook verifies raw HMAC, sender, recipient and callback correlation',async()=>{
 const body=Buffer.from(JSON.stringify(webhookPayload)),signature='sha256='+createHmac('sha256',config.appSecret).update(body).digest('hex');
 assert.equal(validSignature(body,signature,config.appSecret),true);assert.equal(validSignature(Buffer.concat([body,Buffer.from(' ')]),signature,config.appSecret),false);
 assert.equal(parseStatuses(webhookPayload,'999').length,0);
 const [event]=parseStatuses(webhookPayload,config.phoneId);assert.equal(event.filter._id,id);assert.equal(event.event.state,'delivered');
 const applied=[],app=express();app.use('/hook',createReminderWebhook(config,async(...args)=>applied.push(args)));const server=app.listen(0,'127.0.0.1');
 try{
  await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/hook';
  assert.equal(await (await fetch(base+'?hub.mode=subscribe&hub.verify_token=fixture-verify&hub.challenge=123')).text(),'123');
  assert.equal((await fetch(base+'?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=123')).status,403);
  const post=s=>fetch(base,{method:'POST',headers:{'content-type':'application/json','x-hub-signature-256':s},body});
  assert.equal((await post('sha256=bad')).status,403);assert.equal(applied.length,0);
  assert.equal((await post(signature)).status,200);assert.equal(applied.length,1);
 }finally{await new Promise(r=>server.close(r));}
});
