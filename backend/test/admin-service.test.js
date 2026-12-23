import test from 'node:test';
import assert from 'node:assert/strict';
import { createAdminService } from '../src/loyalty/admin.service.js';
import { memoryLoyaltyStore } from '../test-support/loyalty-memory.js';
import { getConfig } from '../src/config/env.js';
import { defaultSettings,DAY } from '../src/loyalty/rules.js';
const actor='1234567890abcdef12345678',phone='905551234567';
function setup(){
 let clock=Date.parse('2026-12-23T12:00:00Z'),counter=0;const store=memoryLoyaltyStore();
 const service=createAdminService({store,clock:()=>clock,env:{},makePassword:()=>('temp-password-'+(++counter)).padEnd(20,'x'),hash:async s=>'hash:'+s,verify:async (p,h)=>h==='hash:'+p});
 return {store,service,advance:ms=>clock+=ms,clock:()=>clock};
}
const input={name:'Example Owner',businessName:'Cafe',phone,locale:'ar',verified:true,reminderConsent:true};
const payment={term:'monthly',currency:'USD',amountMinor:1000,confirmed:true,reason:'Payment received'};
test('safe database config defaults to new DB, blocks explicit old database',()=>{
 const env={MONGODB_URI:'mongodb+srv://example.invalid/vefa_loyalty',JWT_ACCESS_SECRET:'a'.repeat(64)};
 assert.equal(getConfig(env).mongoDbName,'vefa_loyalty');assert.throws(()=>getConfig({...env,MONGODB_DB_NAME:'qr_menu_saas'}));assert.equal(getConfig({...env,MONGODB_DB_NAME:'vefa_test'}).mongoDbName,'vefa_test');
});
test('create accounts once, seven-day trial, verified phone and secrets excluded from audit/DTO',async()=>{
 const {store,service,clock}=setup();await assert.rejects(service.createMerchant(actor,{...input,verified:false}),e=>e.status===400);
 const {merchant,temporaryPassword}=await service.createMerchant(actor,input);assert.equal(+new Date(merchant.periodEnd),clock()+7*DAY);assert.equal(merchant.revision,0);assert.equal(merchant.status,'trial');assert.equal(store.users.size,1);assert.equal(store.events.length,1);
 assert.ok(!JSON.stringify(store.events).includes(temporaryPassword));assert.ok(!JSON.stringify(merchant).includes('passwordHash'));
 await assert.rejects(service.createMerchant(actor,input),e=>e.code==='PHONE_IN_USE');assert.equal(store.users.size,1);
});
test('search, trial count, expiry filter and page validation',async()=>{
 const {service,advance}=setup();await service.createMerchant(actor,input);await service.createMerchant(actor,{...input,name:'Other',phone:'905551234568',businessName:'Salon'});assert.equal((await service.listMerchants({search:'cAfE'})).pagination.total,1);
 assert.equal((await service.overview()).trial,2);advance(6*DAY);assert.equal((await service.listMerchants({status:'due'})).pagination.total,2);advance(2*DAY);assert.equal((await service.overview()).expired,2);
 await assert.rejects(service.listMerchants({page:0}),e=>e.status===400);await assert.rejects(service.listMerchants({status:'all-forbidden'}),e=>e.status===400);
});
test('manual payment needs explicit confirmation and actual amount; repeats fail stale revision',async()=>{
 const {store,service,clock}=setup();const {merchant:m}=await service.createMerchant(actor,input);
 await assert.rejects(async()=>service.activate(actor,m.id,{...payment,revision:0,confirmed:false}),e=>e.status===400);
 const first=await service.activate(actor,m.id,{...payment,revision:0});assert.equal(first.merchant.term,'monthly');assert.equal(first.merchant.status,'active');
 await assert.rejects(service.activate(actor,m.id,{...payment,revision:0}),e=>e.status===409);
 const renewed=await service.activate(actor,m.id,{...payment,revision:1,term:'annual',currency:'TRY',amountMinor:20000});
 assert.ok(+new Date(renewed.merchant.periodEnd)>+new Date(first.merchant.periodEnd));
 const totals=(await service.overview()).payments;assert.deepEqual(totals.map(x=>x.currency).sort(),['TRY','USD']);assert.equal(store.events.filter(x=>x.action==='subscription_activated').length,2);
});
test('suspend, reactivate, password reset and verified phone change revoke sessions + increment auth epoch',async()=>{
 const {store,service}=setup();const {merchant:m}=await service.createMerchant(actor,input);store.sessions.push({id:'old1',userId:m.id,revoked:false});
 const suspended=await service.setStatus(actor,m.id,{status:'inactive',revision:0,reason:'Owner requested suspension'});assert.equal(suspended.merchant.accountStatus,'inactive');assert.equal(store.sessions[0].revoked,true);assert.equal(store.users.get(m.id).authEpoch,1);
 const resumed=await service.setStatus(actor,m.id,{status:'active',revision:1,reason:'Owner requested activation'});assert.equal(resumed.merchant.accountStatus,'active');
 store.sessions.push({id:'old2',userId:m.id,revoked:false});const reset=await service.resetPassword(actor,m.id,{revision:2,reason:'Credential recovery'});assert.ok(reset.temporaryPassword);assert.equal(store.sessions[1].revoked,true);
 await assert.rejects(service.editMerchant(actor,m.id,{...input,phone:'905551234568',verified:false,revision:3,reason:'Number change'}),e=>e.status===400);
 const changed=await service.editMerchant(actor,m.id,{...input,phone:'905551234568',verified:true,reminderConsent:false,revision:3,reason:'New number verified'});assert.equal(changed.merchant.phone,'905551234568');assert.ok(changed.temporaryPassword);assert.equal(changed.merchant.reminderConsent,false);assert.equal(store.users.get(m.id).authEpoch,4);
});
test('manual expiry correction and immediate end are audited without new payment',async()=>{
 const {service,clock,store}=setup();const {merchant:m}=await service.createMerchant(actor,input);const end=new Date(clock()+12*DAY).toISOString();
 const corrected=await service.correctSubscription(actor,m.id,{revision:0,reason:'Correct expiry',term:'trial',periodEnd:end});assert.equal(corrected.merchant.periodEnd,end);
 const ended=await service.endSubscription(actor,m.id,{revision:1,reason:'End at request'});assert.equal(ended.merchant.status,'expired');assert.equal((await service.overview()).payments.length,0);assert.equal(store.events.at(-1).action,'subscription_ended');
});
test('settings revision, public filtering and timed discount, support email; no secrets',async()=>{
 const {service,clock,advance}=setup();const settings=defaultSettings(phone);settings.supportEmail='support@example.com';settings.plans[0]={term:'monthly',currency:'USD',priceMinor:3000,offer:{priceMinor:2000,start:new Date(clock()-DAY).toISOString(),end:new Date(clock()+DAY).toISOString()}};
 const saved=await service.saveSettings(actor,settings);assert.equal(saved.revision,1);assert.equal((await service.publicSettings()).supportEmail,'support@example.com');assert.equal((await service.publicSettings()).plans[0].offer.priceMinor,2000);
 await assert.rejects(service.saveSettings(actor,settings),e=>e.status===409);advance(DAY);assert.equal((await service.publicSettings()).plans[0].offer,null);
});
test('audit failure rolls back provision and sensitive mutation',async()=>{
 const {service,store}=setup();store.failAudit(true);await assert.rejects(service.createMerchant(actor,input));assert.equal(store.users.size,0);store.failAudit(false);
 const {merchant:m}=await service.createMerchant(actor,input);store.failAudit(true);await assert.rejects(service.activate(actor,m.id,{...payment,revision:0}));assert.equal(store.users.get(m.id).loyalty.term,'trial');assert.equal(store.events.length,1);
});
test('admin password changes preserve current session epoch and revoke other sessions',async()=>{
 const {service,store}=setup();store.users.set(actor,{_id:actor,role:'super_admin',status:'active',passwordHash:'hash:old password',authEpoch:0});
 store.sessions.push({id:'session1',userId:actor,authEpoch:0},{id:'session2',userId:actor,authEpoch:0});
 await service.changeAdminPassword(actor,'session1',{currentPassword:'old password',newPassword:'a brand new password'});
 assert.equal(store.sessions[0].authEpoch,1);assert.equal(store.sessions[1].revoked,true);assert.equal(store.events.at(-1).action,'admin_password_changed');
});
