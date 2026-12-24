import {createHash,randomBytes,randomInt} from 'node:crypto';
import {ApiError} from '../utils/api-error.js';
import {invalid,text} from '../loyalty/rules.js';
export const conflict=()=>new ApiError(409,'STALE_CARD','Card changed. Refresh before another operation.');
export const notFound=()=>new ApiError(404,'CARD_NOT_FOUND','Card not found');
export const unavailable=()=>new ApiError(403,'LOYALTY_UNAVAILABLE','Loyalty service is not available');
export const passwordRequired=()=>new ApiError(403,'PASSWORD_REQUIRED','Change the temporary password first');
export const token=()=>randomBytes(16).toString('base64url');
export const code=()=>String(randomInt(0,100000000)).padStart(8,'0');
export const digest=value=>createHash('sha256').update(value).digest('hex');
export const isId=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
export const isSlug=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{22}$/.test(v);
export const isSecret=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export const isRecoveryKey=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
export const recoveryDigest=v=>digest('vefa-card-recovery-v1:'+v);
export const isRequest=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(v);
export function revision(v){if(!Number.isSafeInteger(v)||v<0)throw invalid('Invalid revision');return v;}
export function fields(body,allowed){if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).some(k=>!allowed.includes(k)))throw invalid('Invalid fields');return body;}
export function logoValue(v){
 if(v==='')return v;
 if(typeof v!=='string'||v.length>65000)throw invalid('Logo is too large');
 const m=/^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(v);
 if(!m)throw invalid('Use a PNG, JPG or WebP logo');
 const b=Buffer.from(m[2],'base64');
 if(b.toString('base64')!==m[2]||b.length<12||b.length>48000)throw invalid('Invalid logo image');
 const ok=m[1]==='png'?b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):m[1]==='jpeg'?b.subarray(0,3).equals(Buffer.from('ffd8ff','hex')):b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
 if(!ok)throw invalid('Invalid logo image');
 return v;
}
export function programInput(body){
 fields(body,['name','reward','target','color','logo','enabled','revision']);
 if(!Number.isInteger(body.target)||body.target<2||body.target>30||typeof body.enabled!=='boolean'||typeof body.color!=='string'||!/^#[0-9a-f]{6}$/i.test(body.color))throw invalid('Invalid card settings');
 return {name:text(body.name,80),reward:text(body.reward,120),target:body.target,color:body.color.toLowerCase(),logo:logoValue(body.logo??''),enabled:body.enabled,revision:revision(body.revision)};
}
export function lookupValue(v){
 if(typeof v!=='string'||v.length>100)throw invalid('Invalid code');
 const compact=v.trim().replace(/[\s-]/g,'');
 if(/^\d{8}$/.test(compact))return {code:compact};
 const match=/^vefa:card:([a-zA-Z0-9_-]{22})$/.exec(v.trim());
 if(!match)throw invalid('Invalid QR or manual code');
 return {scanToken:match[1]};
}
export function operationInput(body){
 fields(body,['kind','revision','requestId']);
 if(!['stamp','redeem'].includes(body.kind)||!isRequest(body.requestId))throw invalid('Invalid operation');
 return {kind:body.kind,revision:revision(body.revision),requestId:body.requestId.toLowerCase()};
}
export function applyOperation(card,kind,now=new Date()){
 if(kind==='stamp'){
  if(card.stamps>=card.target)throw new ApiError(409,'REWARD_READY','Redeem the reward before adding another stamp');
  return {stamps:card.stamps+1,visits:card.visits+1,lastVisit:now,revision:card.revision+1};
 }
 if(card.stamps!==card.target)throw new ApiError(409,'REWARD_NOT_READY','Reward is not ready');
 return {stamps:0,redeemed:card.redeemed+1,revision:card.revision+1};
}
export function programDto(p){return p?{name:p.name,reward:p.reward,target:p.target,color:p.color,logo:p.logo,slug:p.slug,enabled:p.enabled,revision:p.revision}:null;}
export function cardDto(c,{customer=false}={}){return {id:String(c._id),code:c.code,...(customer?{qr:'vefa:card:'+c.scanToken,recoveryConfigured:Boolean(c.recoveryConfigured)}:{}),target:c.target,reward:c.reward,stamps:c.stamps,visits:c.visits,redeemed:c.redeemed,revision:c.revision,ready:c.stamps===c.target,createdAt:c.createdAt,lastVisit:c.lastVisit};}
