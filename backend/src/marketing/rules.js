import {invalid,text,DAY} from '../loyalty/rules.js';
import {fields,isRequest,revision,digest} from '../program/rules.js';
export const KINDS=['ready','one_left','inactive'];
export const AUDIENCES=['all',...KINDS];
export const MAX_CAMPAIGNS_PER_DAY=3;
const defaults={
 en:[['Reward ready!','Come collect your reward.'],['One stamp left!','Visit us again to complete your card.'],['We miss you!','Come back and continue collecting stamps.']],
 tr:[['Ödülünüz hazır!','Ödülünüzü almaya gelin.'],['Bir damga kaldı!','Kartınızı tamamlamak için tekrar uğrayın.'],['Sizi özledik!','Damga toplamaya devam etmek için bekliyoruz.']],
 ar:[['مكافأتك جاهزة!','تفضل لاستلام مكافأتك.'],['بقي ختم واحد!','زرنا مجدداً لتكمل بطاقتك.'],['اشتقنالك!','زورنا مجدداً وتابع جمع الأختام.']]
};
export const defaultMarketing=locale=>({revision:0,timezone:'Europe/Istanbul',location:null,rules:KINDS.map((kind,i)=>({kind,enabled:false,title:(defaults[locale]??defaults.en)[i][0],body:(defaults[locale]??defaults.en)[i][1],days:10}))});
function days(v){if(!Number.isInteger(v)||v<1||v>90)throw invalid('Days must be 1–90');return v;}
function message(v){return {title:text(v.title,80),body:text(v.body,220)};}
export function locationInput(v){
 if(v===null)return null;fields(v,['latitude','longitude','label','nearbyText']);
 if(typeof v.latitude!=='number'||typeof v.longitude!=='number'||!Number.isFinite(v.latitude)||!Number.isFinite(v.longitude)||Math.abs(v.latitude)>90||Math.abs(v.longitude)>180)throw invalid('Invalid merchant coordinates');
 return {latitude:v.latitude,longitude:v.longitude,label:text(v.label,100),...(v.nearbyText!==undefined&&v.nearbyText!==''?{nearbyText:text(v.nearbyText,160)}:{})};
}
export function marketingInput(body){
 fields(body,['revision','timezone','location','rules']);
 if(typeof body.timezone!=='string'||body.timezone.length>80)throw invalid('Invalid timezone');
 try{new Intl.DateTimeFormat('en',{timeZone:body.timezone}).format();}catch{throw invalid('Invalid timezone');}
 if(!Array.isArray(body.rules)||body.rules.length!==3)throw invalid('Three rules required');
 const rules=body.rules.map(r=>{fields(r,['kind','enabled','title','body','days']);if(!KINDS.includes(r.kind)||typeof r.enabled!=='boolean')throw invalid('Invalid rule');return {kind:r.kind,enabled:r.enabled,...message(r),days:days(r.days)};});
 if(new Set(rules.map(r=>r.kind)).size!==3)throw invalid('Duplicate rule');
 return {timezone:body.timezone,location:locationInput(body.location),rules,revision:revision(body.revision)};
}
export function campaignInput(body,now=new Date()){
 fields(body,['title','body','audience','days','scheduledAt','requestId','confirmed']);
 if(!AUDIENCES.includes(body.audience)||!isRequest(body.requestId)||body.confirmed!==true)throw invalid('Explicit confirmation required');
 const scheduledAt=body.scheduledAt===null?now:typeof body.scheduledAt==='string'&&/^\d{4}-\d\d-\d\dT/.test(body.scheduledAt)?new Date(body.scheduledAt):new Date(NaN);
 if(!Number.isFinite(+scheduledAt)||+scheduledAt<+now-60000||+scheduledAt>+now+30*DAY)throw invalid('Schedule within the next 30 days');
 return {...message(body),audience:body.audience,days:days(body.days),requestId:body.requestId.toLowerCase(),scheduledAt};
}
// Strict push-service allowlist: never accept arbitrary SSRF destinations,
// userinfo, explicit ports, HTTP, IP literals, or lookalike hostnames.
export function endpointInput(value){
 if(typeof value!=='string'||value.length>2048)throw invalid('Invalid push endpoint');
 let url;try{url=new URL(value);}catch{throw invalid('Invalid push endpoint');}
 const host=url.hostname;
 const trusted=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='web.push.apple.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com');
 if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash||!trusted||url.pathname==='/')throw invalid('Unsupported push provider');
 return {endpoint:url.href,endpointHash:digest(url.href)};
}
function key(v,len){if(typeof v!=='string'||!/^[A-Za-z0-9_-]+$/.test(v))throw invalid('Invalid push key');const b=Buffer.from(v,'base64url');if(b.length!==len||b.toString('base64url')!==v||(len===65&&b[0]!==4))throw invalid('Invalid push key');return v;}
export function subscriberInput(body){
 fields(body,['secret','subscription','locale']);if(!['ar','tr','en'].includes(body.locale))throw invalid('Invalid language');
 const sub=body.subscription;fields(sub,['endpoint','keys','expirationTime']);fields(sub.keys,['p256dh','auth']);
 return {...endpointInput(sub.endpoint),keys:{p256dh:key(sub.keys.p256dh,65),auth:key(sub.keys.auth,16)},locale:body.locale};
}
export function matches(card,audience,daysValue=10,now=Date.now()){
 if(audience==='all')return true;
 if(audience==='ready')return card.stamps===card.target;
 if(audience==='one_left')return card.stamps===card.target-1&&card.stamps>0;
 if(audience==='inactive')return Number(new Date(card.lastVisit??card.createdAt))<=Number(now)-daysValue*DAY;
 return false;
}
export function automaticKey(card,kind){
 return 'auto:'+String(card._id)+':'+kind+':'+(kind==='inactive'?+new Date(card.lastVisit??card.createdAt):card.redeemed);
}
export function withinHours(timezone,now=new Date()){
 const hour=Number(new Intl.DateTimeFormat('en',{timeZone:timezone,hour:'2-digit',hourCycle:'h23'}).format(now));
 return hour>=9&&hour<21;
}
export function settingsDto(doc){return {revision:doc.revision??0,timezone:doc.timezone,location:doc.location?{latitude:doc.location.latitude,longitude:doc.location.longitude,label:doc.location.label,...(doc.location.nearbyText?{nearbyText:doc.location.nearbyText}:{})}:null,rules:doc.rules.map(({kind,enabled,title,body,days})=>({kind,enabled,title,body,days}))};}
