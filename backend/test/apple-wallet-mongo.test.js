import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {randomBytes,randomUUID} from 'node:crypto';
import {connectDatabase,disconnectDatabase} from '../src/config/database.js';
import {createAdminService} from '../src/loyalty/admin.service.js';
import {createAuthService} from '../src/services/auth.service.js';
import {createApp} from '../src/app.js';
import {provisionAdmin} from '../src/services/admin-provision.service.js';
import {User,WalletBinding,AppleRegistration,WalletDownload} from '../src/models/index.js';
import {createAppleService,createAppleWorker} from '../src/wallet/apple-service.js';
import {appleToken} from '../src/wallet/apple.js';
import {appleFields} from '../src/wallet/payload.js';
import {createWalletService} from '../src/wallet/service.js';
const enabled=process.env.LOYALTY_MONGO_INTEGRATION==='true';
test('isolated MongoDB: Apple pass issuance, private downloads, authenticated registration, versioned updates, APNs retry, provider isolation and expiry',{skip:!enabled,timeout:90000},async()=>{
 const uri=process.env.MONGODB_URI??'';assert.match(uri,/^mongodb:\/\/(127\.0\.0\.1|localhost):27017\/\?/);
 const mongoDbName='vefa_loyalty_ci_'+randomBytes(5).toString('hex');await connectDatabase({mongoUri:uri,mongoDbName});let server;
 try{
  const secret=randomBytes(32).toString('hex'),authService=createAuthService({secret}),adminService=createAdminService({env:{}});
  const admin=await provisionAdmin({name:'Admin',email:'admin@example.invalid',password:'strong admin test password'});
  const create=async(name,phone)=>adminService.createMerchant(admin.id,{name,businessName:name+' Cafe',phone,verified:true,locale:'en',reminderConsent:false});
  const m1=await create('First','905551234560'),m2=await create('Second','905551234561');
  const login=async m=>authService.login({email:m.merchant.phone,password:m.temporaryPassword});
  const owner=await login(m1),other=await login(m2);
  let now=new Date(),reply={status:200,reason:''};const pushes=[];
  const appleWalletConfig={enabled:true,passTypeId:'pass.example.vefa',teamId:'ABC123DE45',origin:'https://example.invalid',authSecret:randomBytes(32)};
  const appleWalletService=createAppleService(appleWalletConfig,{clock:()=>now,sign:({program,card,location,locale})=>Buffer.from(JSON.stringify(appleFields(program,card,location,locale)))});
  const worker=createAppleWorker({config:appleWalletConfig,clock:()=>now,send:async token=>{pushes.push(token);return reply;}});
  const walletConfig={enabled:true,issuerId:'123456789',origin:'https://example.invalid'},google=[];
  const walletService=createWalletService(walletConfig,{provider:{sync:async x=>{google.push(x);},saveUrl:id=>'https://pay.google.com/gp/v/save/'+id}});
  server=createApp({config:{nodeEnv:'test',jwtAccessSecret:secret},authService,adminService,marketingConfig:{enabled:false,publicKey:'',appleEnabled:true,googleEnabled:true},appleWalletConfig,appleWalletService,walletConfig,walletService}).listen(0,'127.0.0.1');
  await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
  const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  const req=async(path,method='GET',body,session,authorization)=>{
   const r=await fetch(origin+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(session?{Authorization:'Bearer '+session.accessToken}:{}),...(authorization?{Authorization:authorization}:{})},...(body?{body:JSON.stringify(body)}:{})});
   const bytes=Buffer.from(await r.arrayBuffer());let data;try{data=JSON.parse(bytes.toString());}catch{}
   return {status:r.status,data,bytes,headers:r.headers};
  };
  const ok=async(...args)=>{const r=await req(...args);assert.ok([200,201].includes(r.status),JSON.stringify({status:r.status,data:r.data,path:args[0]}));return r.data;};
  const P='/program',M='/marketing',W='/wallet',A=W+'/apple/v1',type=appleWalletConfig.passTypeId,form={name:'First Cafe',reward:'Coffee',target:2,color:'#194433',logo:'',enabled:true,revision:0};
  for(const [m,s] of [[m1,owner],[m2,other]])await ok('/loyalty/me/password','POST',{currentPassword:m.temporaryPassword,newPassword:'owner test password changed'},s);
  const {program}=await ok(P+'/owner/program','PUT',form,owner),second=(await ok(P+'/owner/program','PUT',{...form,name:'Second Cafe'},other)).program;
  async function newCard(p){const secret=randomBytes(32).toString('hex');return {secret,card:(await ok(P+'/public/'+p.slug+'/card','POST',{secret,create:true})).card};}
  const a=await newCard(program),b=await newCard(second);
  const settings=(await ok(M+'/owner','GET',null,owner)).settings;
  settings.location={latitude:39.9,longitude:32.8,label:'First Cafe',nearbyText:'Your coffee awaits'};await ok(M+'/owner/settings','PUT',settings,owner);
  const browser=async p=>W+'/public/'+p.slug;
  const firstPath=await browser(program),secondPath=await browser(second);
  assert.equal((await req(firstPath+'/apple-link','POST',{secret:b.secret})).status,404);
  const link=await ok(firstPath+'/apple-link','POST',{secret:a.secret,locale:'tr'});
  assert.match(link.url,/^\/api\/v1\/wallet\/apple\/download\/[A-Za-z0-9_-]{43}$/);assert.ok(!link.url.includes(a.secret));
  const download=link.url.replace('/api/v1','');assert.equal((await req(download,'HEAD')).status,200);
  const issued=await req(download);assert.equal(issued.status,200);assert.match(issued.headers.get('content-type'),/application\/vnd.apple.pkpass/);
  assert.equal(issued.data.storeCard.primaryFields[0].label,'Damgalar');assert.equal(issued.data.locations[0].relevantText,'Your coffee awaits');
  assert.ok(!JSON.stringify(issued.data).includes(a.secret));const ticket=await WalletDownload.findOne({cardId:a.card.id}).lean();assert.equal(ticket.uses,1);
  now=new Date(Date.now()+121000);assert.equal((await req(download)).status,401);now=new Date();
  await ok(secondPath+'/apple','POST',{secret:b.secret});
  const status=await ok(M+'/public/'+program.slug+'/status','POST',{secret:a.secret,endpoint:null});assert.equal(status.appleWalletConfigured,true);assert.equal(status.configured,false);
  const authA='ApplePass '+appleToken(appleWalletConfig,a.card.id),authB='ApplePass '+appleToken(appleWalletConfig,b.card.id);
  const dev1='device-identifier-one',dev2='device-identifier-two';
  const list=(d)=>A+'/devices/'+d+'/registrations/'+type;
  const reg=(d,id)=>list(d)+'/'+id;
  const get=(id)=>A+'/passes/'+type+'/'+id;
  const t1=randomBytes(32).toString('hex'),t2=randomBytes(32).toString('hex');
  assert.equal((await req(reg(dev1,a.card.id),'POST',{pushToken:t1},null,authB)).status,401);
  assert.equal((await req(reg(dev1,a.card.id),'POST',{pushToken:t1},null,authA)).status,201);
  assert.equal((await req(reg(dev1,a.card.id),'POST',{pushToken:t1},null,authA)).status,200);
  assert.equal((await req(reg(dev2,b.card.id),'POST',{pushToken:t2},null,authB)).status,201);
  assert.equal((await req(get(a.card.id),'GET',null,null,authB)).status,401);
  // Google may share the same card but not the Apple job or device queue.
  await ok(firstPath+'/google','POST',{secret:a.secret});await walletService.tick();assert.equal(google.length,1);
  assert.equal((await WalletBinding.findOne({provider:'apple',cardId:a.card.id}).lean()).dirty,true);
  await worker.publish();await worker.publish();
  const initial=await ok(list(dev1));assert.deepEqual(initial.serialNumbers,[a.card.id]);assert.ok(Number(initial.lastUpdated)>0);
  assert.deepEqual((await ok(list(dev2))).serialNumbers,[b.card.id]);
  assert.equal((await req(list(dev1)+'?passesUpdatedSince='+initial.lastUpdated)).status,204);
  assert.equal((await req(list('unknown-device'))).status,204);
  now=new Date(Date.now()+1000);await worker.sendNext();await worker.sendNext();assert.deepEqual(new Set(pushes),new Set([t1,t2]));
  const op=P+'/cashier/cards/'+a.card.id+'/operate';await ok(op,'POST',{kind:'stamp',revision:0,requestId:randomUUID()},owner);
  await worker.publish();const after=await ok(list(dev1)+'?passesUpdatedSince='+initial.lastUpdated);assert.ok(Number(after.lastUpdated)>Number(initial.lastUpdated));
  const newPass=await req(get(a.card.id),'GET',null,null,authA);assert.equal(newPass.data.storeCard.primaryFields[0].value,'1 / 2');
  // This device has already read a newer version of its first pass. Adding
  // an older pass from a different shop must still produce a newer cursor.
  assert.equal((await req(reg(dev1,b.card.id),'POST',{pushToken:t1},null,authB)).status,201);
  const newlyRegistered=await ok(list(dev1)+'?passesUpdatedSince='+after.lastUpdated);
  assert.deepEqual(newlyRegistered.serialNumbers,[b.card.id]);assert.ok(Number(newlyRegistered.lastUpdated)>Number(after.lastUpdated));
  assert.equal((await req(reg(dev1,b.card.id),'DELETE',null,null,authB)).status,200);

  // A failed APNs refresh remains durable and can be retried.
  reply={status:503,reason:'ServiceUnavailable'};await worker.sendNext();const retry=await AppleRegistration.findOne({deviceHash:{$exists:true},ownerId:m1.merchant.id}).lean();assert.equal(retry.pending,true);assert.equal(retry.attempts,1);
  now=new Date(+now+20000);reply={status:200,reason:''};await worker.sendNext();assert.equal((await AppleRegistration.findById(retry._id).lean()).pending,false);
  // Two rapid writes advance the cursor, and Google also receives its own job.
  await ok(op,'POST',{kind:'stamp',revision:1,requestId:randomUUID()},owner);await worker.publish();
  const ready=await req(get(a.card.id),'GET',null,null,authA);assert.equal(ready.data.storeCard.primaryFields[0].value,'2 / 2');await walletService.tick();assert.equal(google.at(-1).objectData.loyaltyPoints.balance.int,2);
  const counts=(await ok(M+'/owner','GET',null,owner)).walletStats;assert.equal(counts.apple.ready,1);assert.equal(counts.apple.devices,1);assert.equal((await ok(M+'/owner','GET',null,other)).walletStats.apple.devices,1);
  await ok(op,'POST',{kind:'redeem',revision:2,requestId:randomUUID()},owner);await worker.publish();
  const redeemed=await req(get(a.card.id),'GET',null,null,authA);assert.equal(redeemed.data.storeCard.primaryFields[0].value,'0 / 2');
  reply={status:410,reason:'Unregistered'};await worker.sendNext();assert.equal(await AppleRegistration.countDocuments({ownerId:m1.merchant.id}),0);
  assert.equal((await req(list(dev1))).status,204);
  assert.equal((await req(reg(dev2,b.card.id),'DELETE',null,null,authB)).status,200);assert.equal((await req(list(dev2))).status,204);
  await User.updateOne({_id:m1.merchant.id},{$set:{'loyalty.periodEnd':new Date(Date.now()-1000)}});
  await worker.reconcile();await worker.publish();assert.equal((await req(firstPath+'/apple-link','POST',{secret:a.secret})).status,403);
  const paused=await req(get(a.card.id),'GET',null,null,authA);assert.equal(paused.data.voided,true);assert.deepEqual(paused.data.locations,[]);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  if(mongoose.connection.name===mongoDbName&&mongoDbName.startsWith('vefa_loyalty_ci_'))await mongoose.connection.dropDatabase();
  await disconnectDatabase();
 }
});
