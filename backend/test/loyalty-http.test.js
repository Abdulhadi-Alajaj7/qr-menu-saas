import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';
import { User } from '../src/models/index.js';
import { LoyaltySettings } from '../src/models/loyalty-settings.model.js';
import { createAuthService } from '../src/services/auth.service.js';
import { hashPassword,verifyPassword } from '../src/utils/password.js';
import { loginInput } from '../src/middleware/auth-validation.js';
import { unauthorized } from '../src/utils/api-error.js';
const adminId='1234567890abcdef12345678';
const merchantId='1234567890abcdef12345679';
const phone='905551234567';
test('closed registration + super-admin role checks + verified merchant provisioning (database boundary stubbed)',async t=>{
 const authService={authenticate:async token=>{
   if(token==='admin.token.test')return {user:{id:adminId,role:'super_admin'},sessionId:'1234567890abcdef12345670'};
   if(token==='merchant.token.test')return {user:{id:merchantId,role:'owner',merchant:true},sessionId:'1234567890abcdef12345671'};
   throw unauthorized();
 }};
 let created;
 t.mock.method(LoyaltySettings,'findById',()=>({lean:async()=>null}));
 t.mock.method(User,'create',async data=>{created=new User(data);await created.validate();return created;});
 const app=createApp({config:{nodeEnv:'test',jwtAccessSecret:randomBytes(32).toString('hex'),publicMenuBaseUrl:'http://localhost:5173'},authService});
 const server=app.listen(0,'127.0.0.1');await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
 function req(path,method='GET',body,token){return fetch(origin+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 assert.equal((await req('/auth/register','POST',{name:'No public signup'})).status,403);
 assert.equal((await req('/loyalty/admin/merchants')).status,401);
 assert.equal((await req('/loyalty/admin/merchants','GET',null,'merchant.token.test')).status,403);
 assert.equal((await req('/restaurants','GET',null,'merchant.token.test')).status,403);
 const settings=await (await req('/loyalty/settings')).json();
 assert.deepEqual(settings.plans.map(p=>p.term),['monthly','semiannual','annual']);
 const input={name:'Example Owner',businessName:'Example Cafe',phone:'+'+phone,locale:'en',verified:false,reminderConsent:false};
 assert.equal((await req('/loyalty/admin/merchants','POST',input,'admin.token.test')).status,400);
 const response=await req('/loyalty/admin/merchants','POST',{...input,verified:true},'admin.token.test');
 assert.equal(response.status,201);
 const data=await response.json();
 assert.equal(data.merchant.phone,phone);assert.equal(data.merchant.status,'trial');
 assert.equal(Date.parse(data.merchant.periodEnd)-Date.parse(data.merchant.periodStart),7*86400000);
 assert.equal(data.merchant.reminderConsent,false);assert.equal(data.merchant.mustChangePassword,true);
 assert.equal(await verifyPassword(data.temporaryPassword,created.passwordHash),true);
 assert.equal(JSON.stringify(data).includes(created.passwordHash),false);
});
test('verified phone login and existing admin email login issue sessions; synthetic merchant email rejected',async()=>{
 const password='test-only password with length';
 const passwordHash=await hashPassword(password);
 let sessions=0;
 const merchant={_id:merchantId,name:'Merchant',email:'merchant-'+phone+'@accounts.invalid',phone,passwordHash,role:'owner',status:'active',loyalty:{phoneVerifiedAt:new Date()}};
 const admin={_id:adminId,name:'Admin',email:'admin@example.com',passwordHash,role:'super_admin',status:'active'};
 const service=createAuthService({secret:randomBytes(32).toString('hex'),store:{
   findUserByPhone:async number=>number===phone?merchant:null,
   findUserByEmail:async email=>email===admin.email?admin:email===merchant.email?merchant:null,
   createSession:async()=>{sessions++;}
 }});
 const logged=await service.login(loginInput({email:'+90 555 123 4567',password}));
 assert.equal(logged.user.merchant,true);assert.equal(logged.user.phone,phone);
 assert.equal((await service.login({email:admin.email,password})).user.role,'super_admin');
 await assert.rejects(service.login({email:merchant.email,password}),e=>e.status===401);
 assert.equal(sessions,2);
});
