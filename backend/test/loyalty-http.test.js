import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { createAuthService } from '../src/services/auth.service.js';
import { createAdminService } from '../src/loyalty/admin.service.js';
import { memoryLoyaltyStore } from '../test-support/loyalty-memory.js';
import { hashPassword,verifyPassword } from '../src/utils/password.js';
import { loginInput } from '../src/middleware/auth-validation.js';
import { unauthorized } from '../src/utils/api-error.js';
const adminId='1234567890abcdef12345678';
const merchantId='1234567890abcdef12345679';
const phone='905551234567';
test('HTTP: closed signup, removed legacy APIs, role authorization and verified merchant creation',async t=>{
 const authService={authenticate:async token=>{
   if(token==='admin.token.test')return {user:{id:adminId,role:'super_admin'},sessionId:'1234567890abcdef12345670'};
   if(token==='merchant.token.test')return {user:{id:merchantId,role:'owner',merchant:true},sessionId:'1234567890abcdef12345671'};
   throw unauthorized();
 }};
 const store=memoryLoyaltyStore(),adminService=createAdminService({store});
 const app=createApp({config:{nodeEnv:'test',jwtAccessSecret:randomBytes(32).toString('hex')},authService,adminService});
 const server=app.listen(0,'127.0.0.1');await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
 function req(path,method='GET',body,token){return fetch(origin+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 assert.equal((await req('/auth/register','POST',{name:'No public signup'})).status,403);
 assert.equal((await req('/loyalty/admin/merchants')).status,401);
 assert.equal((await req('/loyalty/admin/merchants','GET',null,'merchant.token.test')).status,403);
 assert.equal((await req('/restaurants','GET',null,'merchant.token.test')).status,404);
 assert.equal((await req('/subscriptions/plans')).status,404);
 assert.deepEqual((await (await req('/loyalty/settings')).json()).plans.map(p=>p.term),['monthly','semiannual','annual']);
 const input={name:'Example Owner',businessName:'Example Cafe',phone:'+'+phone,locale:'en',verified:false,reminderConsent:false};
 assert.equal((await req('/loyalty/admin/merchants','POST',input,'admin.token.test')).status,400);
 const response=await req('/loyalty/admin/merchants','POST',{...input,verified:true},'admin.token.test');assert.equal(response.status,201);
 const data=await response.json();assert.equal(data.merchant.phone,phone);assert.equal(data.merchant.status,'trial');
 assert.equal(Date.parse(data.merchant.periodEnd)-Date.parse(data.merchant.periodStart),7*86400000);
 const created=store.users.get(data.merchant.id);assert.equal(await verifyPassword(data.temporaryPassword,created.passwordHash),true);assert.ok(!JSON.stringify(data).includes(created.passwordHash));
 const owner=await req('/loyalty/admin/merchants/'+data.merchant.id+'/status','PATCH',{revision:0,reason:'test',status:'inactive'},'merchant.token.test');assert.equal(owner.status,403);
 const overview=await (await req('/loyalty/admin/overview','GET',null,'admin.token.test')).json();assert.equal(overview.total,1);assert.equal(overview.trial,1);
});
test('verified phone login, admin email login, old credential epoch rejected',async()=>{
 const password='test-only password with length',passwordHash=await hashPassword(password);
 const merchant={_id:merchantId,name:'Merchant',email:'merchant-'+phone+'@accounts.invalid',phone,passwordHash,role:'owner',status:'active',authEpoch:0,loyalty:{phoneVerifiedAt:new Date()}};
 const admin={_id:adminId,name:'Admin',email:'admin@example.com',passwordHash,role:'super_admin',status:'active',authEpoch:0};let session;
 const service=createAuthService({secret:randomBytes(32).toString('hex'),store:{
  findUserByPhone:async number=>number===phone?merchant:null,findUserByEmail:async email=>email===admin.email?admin:email===merchant.email?merchant:null,
  findUserById:async id=>id===merchantId?merchant:admin,createSession:async data=>{session=data;},findActiveSession:async()=>session
 }});
 const logged=await service.login(loginInput({email:'+90 555 123 4567',password}));assert.equal(logged.user.merchant,true);
 await service.authenticate(logged.accessToken);
 merchant.authEpoch=1;await assert.rejects(service.authenticate(logged.accessToken),e=>e.status===401);
 assert.equal((await service.login({email:admin.email,password})).user.role,'super_admin');await assert.rejects(service.login({email:merchant.email,password}),e=>e.status===401);
});
