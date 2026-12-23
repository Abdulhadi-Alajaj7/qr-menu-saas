import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {connectDatabase,disconnectDatabase} from '../src/config/database.js';
import {createAdminService} from '../src/loyalty/admin.service.js';
import {createAuthService} from '../src/services/auth.service.js';
import {provisionAdmin} from '../src/services/admin-provision.service.js';
import {randomBytes} from 'node:crypto';
import {defaultSettings} from '../src/loyalty/rules.js';
const enabled=process.env.LOYALTY_MONGO_INTEGRATION==='true';
test('real MongoDB replica set: admin bootstrap, transactional commercial workflow and session invalidation',{skip:!enabled},async()=>{
 // Never connect this destructive integration fixture to Atlas or the user's database.
 const uri=process.env.MONGODB_URI??'';
 assert.match(uri,/^mongodb:\/\/(127\.0\.0\.1|localhost):27017\/\?/);
 const mongoDbName='vefa_loyalty_ci_'+randomBytes(5).toString('hex');
 await connectDatabase({mongoUri:uri,mongoDbName});
 try{
  const a=await provisionAdmin({name:'CI Admin',email:'admin@example.invalid',password:'test-only admin password strong'});
  const s=createAdminService({env:{}}),auth=createAuthService({secret:randomBytes(32).toString('hex')});
  const initial=await s.createMerchant(a.id,{name:'CI Owner',businessName:'CI Cafe',phone:'905551234567',verified:true,locale:'en',reminderConsent:false});
  const session=await auth.login({email:initial.merchant.phone,password:initial.temporaryPassword});assert.equal(session.user.merchant,true);
  const settings=defaultSettings('905551234568');settings.plans[0].priceMinor=1200;
  assert.equal((await s.saveSettings(a.id,settings)).revision,1);
  const renewed=await s.activate(a.id,initial.merchant.id,{revision:0,reason:'CI payment',term:'monthly',currency:'USD',amountMinor:1200,confirmed:true});assert.equal(renewed.merchant.status,'active');
  const overview=await s.overview();assert.equal(overview.total,1);assert.equal(overview.payments[0].amountMinor,1200);
  const reset=await s.resetPassword(a.id,initial.merchant.id,{revision:1,reason:'CI reset'});assert.ok(reset.temporaryPassword);
  await assert.rejects(auth.authenticate(session.accessToken),e=>e.status===401);
  await assert.rejects(auth.login({email:initial.merchant.phone,password:initial.temporaryPassword}),e=>e.status===401);
  assert.equal((await auth.login({email:initial.merchant.phone,password:reset.temporaryPassword})).user.merchant,true);
  assert.equal((await s.audit({})).pagination.total,4);
 } finally {
  // The test creates its own random local-only database. Drop only that database.
  if(mongoose.connection.name===mongoDbName&&mongoDbName.startsWith('vefa_loyalty_ci_'))await mongoose.connection.dropDatabase();
  await disconnectDatabase();
 }
});
