import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import webpush from 'web-push';
import jwt from 'jsonwebtoken';
import {defaultMarketing,marketingInput,campaignInput,endpointInput,subscriberInput,matches,automaticKey,withinHours} from '../src/marketing/rules.js';
import {pushConfig} from '../src/marketing/push.js';
import {googlePayload,appleFields} from '../src/wallet/payload.js';
import {googleConfig,createGoogleWallet} from '../src/wallet/google.js';
test('marketing validation: explicit opt-in, safe push endpoints, valid schedule and coordinates',()=>{
 const now=new Date('2026-12-24T10:00:00Z'),body={title:'Offer',body:'Visit us',audience:'all',days:10,scheduledAt:null,requestId:randomUUID(),confirmed:true};
 assert.equal(+campaignInput(body,now).scheduledAt,+now);
 for(const bad of [{confirmed:false},{title:''},{audience:'other'},{scheduledAt:'2026-12-23T00:00:00Z'},{scheduledAt:'2027-02-24T12:00:00Z'}])assert.throws(()=>campaignInput({...body,...bad},now));
 const settings=defaultMarketing('ar');assert.equal(marketingInput(settings).rules.length,3);
 assert.throws(()=>marketingInput({...settings,location:{latitude:91,longitude:0,label:'Shop'}}));
 assert.throws(()=>marketingInput({...settings,timezone:'bad'}));
 for(const url of ['http://fcm.googleapis.com/fcm/send/1','https://localhost/api','https://fcm.googleapis.com.evil.invalid/1','https://a.push.apple.com:8080/1','https://user@web.push.apple.com/1'])assert.throws(()=>endpointInput(url));
 assert.equal(endpointInput('https://fcm.googleapis.com/fcm/send/1').endpointHash.length,64);
 const keys=webpush.generateVAPIDKeys();
 const sub={secret:'x',locale:'tr',subscription:{endpoint:'https://web.push.apple.com/1',keys:{p256dh:keys.publicKey,auth:Buffer.alloc(16).toString('base64url')},expirationTime:null}};
 assert.equal(subscriberInput(sub).locale,'tr');assert.throws(()=>subscriberInput({...sub,subscription:{...sub.subscription,keys:{p256dh:'a',auth:'b'}}}));
 assert.equal(pushConfig({}).enabled,false);
 assert.equal(pushConfig({LOYALTY_PUSH_ENABLED:'true',VAPID_SUBJECT:'mailto:admin@example.invalid',VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey}).publicKey,keys.publicKey);
 assert.throws(()=>pushConfig({LOYALTY_PUSH_ENABLED:'true'}));
});
test('automatic messages are targeted and use stable reward cycle/absence keys',()=>{
 const now=new Date('2026-12-24T10:00:00Z'),card={_id:'card',stamps:3,target:4,redeemed:0,createdAt:new Date('2026-12-01')};
 assert.equal(matches(card,'one_left'),true);assert.equal(matches(card,'ready'),false);assert.equal(matches(card,'inactive',10,now),true);
 assert.notEqual(automaticKey(card,'one_left'),automaticKey({...card,redeemed:1},'one_left'));
 assert.notEqual(automaticKey(card,'inactive'),automaticKey({...card,lastVisit:now},'inactive'));
 assert.equal(withinHours('Europe/Istanbul',now),true);assert.equal(withinHours('Europe/Istanbul',new Date('2026-12-24T00:00:00Z')),false);
});
test('Wallet payloads preserve snapshot reward, code, progress and optional proximity without secrets',()=>{
 const p={_id:'program123',slug:'slug',name:'Cafe',color:'#194433',enabled:true},card={_id:'card123',code:'00123456',scanToken:'scan',target:8,reward:'Coffee',stamps:7,secretHash:'private'};
 const location={latitude:39.9,longitude:32.8,label:'Cafe nearby'};
 const g=googlePayload({issuerId:'123456789',origin:'https://example.invalid',locale:'tr'},p,card,location);
 assert.equal(g.objectData.loyaltyPoints.balance.int,7);assert.equal(g.objectData.barcode.alternateText,'00123456');assert.equal(g.objectData.barcode.value,'vefa:card:scan');
 assert.deepEqual(g.objectData.merchantLocations,[{latitude:39.9,longitude:32.8}]);assert.equal(g.objectData.textModulesData[1].body,'7 / 8');
 assert.equal(googlePayload({issuerId:'1',origin:'https://example.invalid'},p,card,null).objectData.merchantLocations.length,0);
 const a=appleFields(p,card,location);assert.equal(a.locations[0].relevantText,'Cafe nearby');assert.equal(a.barcodes[0].altText,'00123456');
 assert.ok(!JSON.stringify({g,a}).includes('private'));
});
test('Google Wallet adapter signs OAuth and save JWT, uses provider upsert, does not leak credentials',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const config=googleConfig({GOOGLE_WALLET_ENABLED:'true',GOOGLE_WALLET_ISSUER_ID:'123456789',WALLET_PUBLIC_ORIGIN:'https://example.invalid',GOOGLE_WALLET_SERVICE_ACCOUNT_JSON:JSON.stringify({type:'service_account',client_email:'wallet@project.iam.gserviceaccount.com',private_key:privateKey.export({type:'pkcs8',format:'pem'})})});
 const log=[];const request=async(url,options)=>{
  log.push({url,method:options.method,body:options.body});
  if(url==='https://oauth2.googleapis.com/token'){
   const decoded=jwt.verify(options.body.get('assertion'),publicKey,{algorithms:['RS256'],audience:url});assert.equal(decoded.scope,'https://www.googleapis.com/auth/wallet_object.issuer');
   return Response.json({access_token:'mock-token',expires_in:3600});
  }
  assert.equal(options.headers.Authorization,'Bearer mock-token');assert.equal(options.redirect,'error');
  return new Response(null,{status:options.method==='PATCH'&&!log.some(x=>x.method==='POST'&&x.url===url.split('/').slice(0,-1).join('/'))?404:200});
 };
 const adapter=createGoogleWallet(config,{request});
 const classData={id:'123456789.class',reviewStatus:'UNDER_REVIEW',programName:'Cafe'},objectData={id:'123456789.card',classId:classData.id,state:'ACTIVE'};
 await adapter.sync({classData,objectData});await adapter.sync({classData,objectData});
 assert.equal(log.filter(x=>x.url.includes('oauth2')).length,1);
 assert.equal(log.filter(x=>x.method==='POST'&&x.url.includes('walletobjects')).length,2);
 assert.ok(log.filter(x=>x.method==='PATCH').every(x=>!('reviewStatus' in JSON.parse(x.body))));
 const save=adapter.saveUrl(objectData.id),claims=jwt.verify(save.split('/').at(-1),publicKey,{algorithms:['RS256'],audience:'google'});
 assert.equal(claims.typ,'savetowallet');assert.deepEqual(claims.payload.loyaltyObjects,[{id:objectData.id}]);assert.equal(claims.iss,config.email);
 assert.equal(googleConfig({}).enabled,false);assert.throws(()=>googleConfig({GOOGLE_WALLET_ENABLED:'true'}));
});
