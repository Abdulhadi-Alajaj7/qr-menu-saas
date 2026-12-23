import {readFileSync} from 'node:fs';
import {createPrivateKey} from 'node:crypto';
import jwt from 'jsonwebtoken';
const TOKEN='https://oauth2.googleapis.com/token',API='https://walletobjects.googleapis.com/walletobjects/v1/';
export function googleConfig(env=process.env){
 if(env.GOOGLE_WALLET_ENABLED!=='true')return {enabled:false};
 try{
  const issuerId=env.GOOGLE_WALLET_ISSUER_ID;
  if(!/^\d{8,30}$/.test(issuerId??''))throw Error();
  const u=new URL(env.WALLET_PUBLIC_ORIGIN);
  if(u.protocol!=='https:'||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error();
  const raw=env.GOOGLE_WALLET_SERVICE_ACCOUNT_JSON||readFileSync(env.GOOGLE_WALLET_SERVICE_ACCOUNT_FILE,'utf8');
  const account=JSON.parse(raw);if(account.type!=='service_account'||!/^[-\w.]+@[-\w.]+\.gserviceaccount\.com$/.test(account.client_email??''))throw Error();
  const key=createPrivateKey(account.private_key);if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048)throw Error();
  return {enabled:true,issuerId,origin:u.origin,email:account.client_email,key};
 }catch{throw Error('Invalid Google Wallet configuration: issuer ID, HTTPS public origin and service-account credentials required');}
}
export function createGoogleWallet(config,{request=fetch,clock=()=>Date.now()}={}){
 let cached=null,tokenPending=null;
 async function obtainToken(){
  if(cached&&cached.until>clock())return cached.value;
  if(tokenPending)return tokenPending;
  tokenPending=(async()=>{
   const assertion=jwt.sign({scope:'https://www.googleapis.com/auth/wallet_object.issuer'},config.key,{algorithm:'RS256',issuer:config.email,audience:TOKEN,expiresIn:3600});
   const response=await request(TOKEN,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
   if(!response.ok)throw Error('Wallet authorization failed');
   const data=await response.json();if(typeof data.access_token!=='string'||!Number.isFinite(data.expires_in))throw Error('Wallet authorization failed');
   cached={value:data.access_token,until:clock()+Math.max(0,data.expires_in-60)*1000};return cached.value;
  })();
  try{return await tokenPending;}finally{tokenPending=null;}
 }
 async function call(path,method,body){
  const token=await obtainToken();
  const response=await request(API+path,{method,redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(response.status===401)cached=null;
  return response;
 }
 async function upsert(resource,data){
  const path=resource+'/'+encodeURIComponent(data.id);
  const {id,reviewStatus,...patch}=data;
  let result=await call(path,'PATCH',patch);
  if(result.status===404){
   result=await call(resource,'POST',data);
   if(result.status===409)result=await call(path,'PATCH',patch);
  }
  if(!result.ok)throw Error('Wallet provider rejected '+resource+' ('+result.status+')');
 }
 return {
  async sync({classData,objectData}){await upsert('loyaltyClass',classData);await upsert('loyaltyObject',objectData);},
  saveUrl(objectId){
   const token=jwt.sign({typ:'savetowallet',origins:[new URL(config.origin).host],payload:{loyaltyObjects:[{id:objectId}]}},config.key,{algorithm:'RS256',issuer:config.email,audience:'google'});
   return 'https://pay.google.com/gp/v/save/'+token;
  }
 };
}
