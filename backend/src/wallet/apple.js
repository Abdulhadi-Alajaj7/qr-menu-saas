import {readFileSync} from 'node:fs';
import {createPrivateKey,createPublicKey,X509Certificate,createHmac,timingSafeEqual} from 'node:crypto';
import {PKPass} from 'passkit-generator';
import {appleFields} from './payload.js';
import {appleIcons} from './icons.js';

export function appleConfig(env=process.env){
 if(env.APPLE_WALLET_ENABLED!=='true')return {enabled:false};
 try{
  const passTypeId=env.APPLE_WALLET_PASS_TYPE_ID,teamId=env.APPLE_WALLET_TEAM_ID;
  if(!/^pass\.[A-Za-z0-9][A-Za-z0-9.-]{2,180}$/.test(passTypeId??'')||!/^[A-Z0-9]{10}$/.test(teamId??''))throw Error();
  const u=new URL(env.WALLET_PUBLIC_ORIGIN);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error();
  const secret=env.APPLE_WALLET_AUTH_SECRET;
  if(!/^[A-Za-z0-9_-]{43,128}$/.test(secret??''))throw Error();
  const authSecret=Buffer.from(secret,'base64url');
  if(authSecret.length<32||authSecret.toString('base64url')!==secret)throw Error();
  const read=(name)=>env[name+'_PEM']?Buffer.from(env[name+'_PEM'].replace(/\\n/g,'\n')):readFileSync(env[name+'_FILE']);
  const signerCert=read('APPLE_WALLET_CERT'),wwdr=read('APPLE_WALLET_WWDR'),keyBytes=read('APPLE_WALLET_KEY');
  const cert=new X509Certificate(signerCert),intermediate=new X509Certificate(wwdr);
  const key=createPrivateKey({key:keyBytes,passphrase:env.APPLE_WALLET_KEY_PASSPHRASE||undefined});
  const subject=Object.fromEntries(cert.subject.split('\n').map(line=>{const i=line.indexOf('=');return [line.slice(0,i),line.slice(i+1)];}));
  const now=Date.now();
  if(subject.UID!==passTypeId||subject.OU!==teamId||!cert.checkIssued(intermediate)||!cert.verify(intermediate.publicKey)||
    [cert,intermediate].some(c=>Date.parse(c.validFrom)>now||Date.parse(c.validTo)<=now)||
    key.asymmetricKeyType!=='rsa'||!cert.publicKey.export({type:'spki',format:'der'}).equals(createPublicKey(key).export({type:'spki',format:'der'})))throw Error();
  const signerKey=Buffer.from(key.export({type:'pkcs1',format:'pem'}));
  return {enabled:true,origin:u.origin,passTypeId,teamId,authSecret,certificates:{wwdr,signerCert,signerKey}};
 }catch{throw Error('Invalid Apple Wallet configuration: matching valid Pass Type ID certificate, key, WWDR, Team ID, HTTPS origin and stable auth secret required');}
}
// This per-pass credential is intentionally distinct from the browser card
// recovery secret. Keep APPLE_WALLET_AUTH_SECRET stable across deployments.
export function appleToken(config,serial){
 return createHmac('sha256',config.authSecret).update(config.passTypeId+'\n'+serial).digest('base64url');
}
export function validAppleToken(config,serial,header){
 if(typeof header!=='string'||!/^ApplePass [A-Za-z0-9_-]{43}$/.test(header))return false;
 return timingSafeEqual(Buffer.from(header.slice(10)),Buffer.from(appleToken(config,serial)));
}
export function createAppleSigner(config){
 return ({program,card,location,locale='en'})=>{
  const payload={formatVersion:1,passTypeIdentifier:config.passTypeId,teamIdentifier:config.teamId,
   webServiceURL:config.origin+'/api/v1/wallet/apple',authenticationToken:appleToken(config,String(card._id)),
   ...appleFields(program,card,location,locale)};
  // Passkit-generator builds the manifest and its detached PKCS#7 signature.
  // Only our own icon assets are embedded; no private credentials in the ZIP.
  const pass=new PKPass({...appleIcons,'pass.json':Buffer.from(JSON.stringify(payload))},config.certificates);
  return pass.getAsBuffer();
 };
}
