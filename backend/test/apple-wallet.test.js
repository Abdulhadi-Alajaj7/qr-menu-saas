import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import {EventEmitter} from 'node:events';
import {appleConfig,appleToken,validAppleToken,createAppleSigner} from '../src/wallet/apple.js';
import {createApplePushSender,applePushToken} from '../src/wallet/apns.js';
import {appleFields} from '../src/wallet/payload.js';
function unzip(buffer){
 const files={};let i=0;
 while(buffer.readUInt32LE(i)===0x04034b50){
  const method=buffer.readUInt16LE(i+8),size=buffer.readUInt32LE(i+18),nameLen=buffer.readUInt16LE(i+26),extraLen=buffer.readUInt16LE(i+28);
  const name=buffer.subarray(i+30,i+30+nameLen).toString(),start=i+30+nameLen+extraLen,bytes=buffer.subarray(start,start+size);
  assert.ok([0,8].includes(method));files[name]=method===8?inflateRawSync(bytes):bytes;i=start+size;
 }
 return files;
}
const p={name:'Cafe Vefa',color:'#173b30',enabled:true,slug:'A123456789012345678901',_id:'1234567890abcdef12345678'};
const card={_id:'1234567890abcdef12345670',code:'00123456',scanToken:'B123456789012345678901',reward:'Free Coffee',stamps:1,target:3,redeemed:0,secretHash:'NEVER_EXPOSE'};
const location={latitude:39.9,longitude:32.8,label:'Cafe',nearbyText:'Come collect your coffee'};
test('Apple Wallet produces genuinely signed ZIP passes with a local test certificate chain',()=>{
 const dir=mkdtempSync(join(tmpdir(),'vefa-pass-test-'));
 const run=(...args)=>execFileSync('openssl',args,{cwd:dir,stdio:'pipe'});
 try{
  run('req','-new','-x509','-newkey','rsa:2048','-nodes','-keyout','ca.key','-out','ca.pem','-days','2','-subj','/CN=Test WWDR/O=Vefa Test');
  run('req','-new','-newkey','rsa:2048','-nodes','-keyout','signer.key','-out','req.csr','-subj','/CN=Vefa Test Pass/UID=pass.example.vefa/OU=ABC123DE45/O=Vefa Test');
  run('x509','-req','-in','req.csr','-CA','ca.pem','-CAkey','ca.key','-CAcreateserial','-out','signer.pem','-days','2');
  const env={APPLE_WALLET_ENABLED:'true',APPLE_WALLET_PASS_TYPE_ID:'pass.example.vefa',APPLE_WALLET_TEAM_ID:'ABC123DE45',APPLE_WALLET_AUTH_SECRET:randomBytes(32).toString('base64url'),WALLET_PUBLIC_ORIGIN:'https://example.invalid',APPLE_WALLET_CERT_FILE:join(dir,'signer.pem'),APPLE_WALLET_KEY_FILE:join(dir,'signer.key'),APPLE_WALLET_WWDR_FILE:join(dir,'ca.pem')};
  const config=appleConfig(env);assert.equal(config.enabled,true);
  assert.throws(()=>appleConfig({...env,APPLE_WALLET_TEAM_ID:'ZZZ123DE45'}));assert.throws(()=>appleConfig({...env,APPLE_WALLET_KEY_FILE:join(dir,'ca.key')}));
  assert.throws(()=>appleConfig({...env,WALLET_PUBLIC_ORIGIN:'http://localhost:5173'}));assert.equal(appleConfig({}).enabled,false);
  const token=appleToken(config,card._id);assert.equal(validAppleToken(config,card._id,'ApplePass '+token),true);assert.equal(validAppleToken(config,'wrong','ApplePass '+token),false);assert.equal(validAppleToken(config,card._id,'Bearer '+token),false);
  const signer=createAppleSigner(config),zip=signer({program:p,card,location,locale:'tr'}),files=unzip(zip);
  for(const name of ['pass.json','manifest.json','signature','icon.png','icon@2x.png','icon@3x.png'])assert.ok(files[name],name);
  const payload=JSON.parse(files['pass.json']),manifest=JSON.parse(files['manifest.json']);
  assert.equal(payload.formatVersion,1);assert.equal(payload.passTypeIdentifier,config.passTypeId);assert.equal(payload.teamIdentifier,config.teamId);
  assert.equal(payload.webServiceURL,'https://example.invalid/api/v1/wallet/apple');assert.equal(payload.authenticationToken,token);
  assert.equal(payload.storeCard.primaryFields[0].value,'1 / 3');assert.equal(payload.storeCard.primaryFields[0].label,'Damgalar');assert.match(payload.storeCard.primaryFields[0].changeMessage,/%@/);
  assert.equal(payload.barcodes[0].message,'vefa:card:'+card.scanToken);assert.equal(payload.barcodes[0].altText,card.code);
  assert.equal(payload.locations[0].relevantText,location.nearbyText);assert.ok(!JSON.stringify(payload).includes('NEVER_EXPOSE'));
  for(const [name,digest] of Object.entries(manifest))assert.equal(createHash('sha1').update(files[name]).digest('hex'),digest);
  writeFileSync(join(dir,'manifest.json'),files['manifest.json']);writeFileSync(join(dir,'signature'),files.signature);
  // Verifies the DER detached CMS signature cryptographically. This is a
  // generated test chain, not an Apple-issued certificate or a live pass.
  run('cms','-verify','-binary','-inform','DER','-noverify','-in','signature','-content','manifest.json','-out','verified.json');
  assert.deepEqual(readFileSync(join(dir,'verified.json')),files['manifest.json']);
  const updated=JSON.parse(unzip(signer({program:{...p,enabled:false},card:{...card,stamps:3},location,locale:'ar'}))['pass.json']);
  assert.equal(updated.serialNumber,payload.serialNumber);assert.equal(updated.authenticationToken,token);assert.equal(updated.voided,true);assert.equal(updated.locations?.length??0,0);assert.equal(updated.storeCard.primaryFields[0].value,'3 / 3');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('Apple APNs uses certificate, production HTTP/2 pass topic and empty refresh payload',async()=>{
 let endpoint,options,headers,payload;
 const client=new EventEmitter();client.closed=false;client.destroyed=false;client.close=()=>{client.closed=true;};client.destroy=()=>{client.destroyed=true;};
 client.request=h=>{headers=h;const stream=new EventEmitter();stream.end=b=>{payload=b;queueMicrotask(()=>{stream.emit('response',{':status':200});stream.emit('end');stream.emit('close');});};stream.close=()=>{};return stream;};
 const config={passTypeId:'pass.example.vefa',certificates:{signerCert:Buffer.from('cert'),wwdr:Buffer.from('intermediate'),signerKey:Buffer.from('private-key')}};
 const send=createApplePushSender(config,{open:(url,opts)=>{endpoint=url;options=opts;return client;}});
 const token=randomBytes(32).toString('hex');assert.equal(applePushToken(token.toUpperCase()),token);
 assert.deepEqual(await send(token),{status:200,reason:''});assert.equal(endpoint,'https://api.push.apple.com');assert.equal(options.rejectUnauthorized,true);
 assert.equal(headers[':path'],'/3/device/'+token);assert.equal(headers['apns-topic'],config.passTypeId);assert.equal(headers['apns-push-type'],'background');assert.equal(payload,'{}');
 await assert.rejects(send('arbitrary-url'));send.close();
});
test('Apple proximity and voided fields respect merchant active state without tracking customers',()=>{
 const active=appleFields(p,{...card,stamps:3},location,'en');assert.equal(active.storeCard.auxiliaryFields[0].value,'Reward ready');
 const disabled=appleFields({...p,enabled:false},card,location,'en');assert.equal(disabled.voided,true);assert.deepEqual(disabled.locations,[]);
 assert.equal(appleFields(p,card,{...location,nearbyText:''}).locations[0].relevantText,'Cafe');
});
