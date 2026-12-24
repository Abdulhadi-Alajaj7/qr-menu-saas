import {LoyaltyCard,LoyaltyEvent} from '../models/index.js';
import {invalid} from '../loyalty/rules.js';
const DAY=86400000;
export function analyticsInput(query={}){
 if(Object.keys(query).some(k=>!['days','timezone'].includes(k)))throw invalid('Invalid analytics filter');
 const days=query.days??'30',timezone=query.timezone??'Europe/Istanbul';
 if(!['7','30','90'].includes(days)||typeof timezone!=='string'||timezone.length>80||!(/^[A-Za-z0-9_+\-/]+$/.test(timezone)))throw invalid('Invalid analytics filter');
 try{new Intl.DateTimeFormat('en',{timeZone:timezone});}catch{throw invalid('Invalid timezone');}
 return {days:Number(days),timezone};
}
function localDay(date,timezone){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;
}
export function dateWindow(days,timezone,now=new Date()){
 const last=localDay(now,timezone),end=Date.parse(last+'T00:00:00Z'),start=end-(days-1)*DAY;
 const labels=Array.from({length:days},(_,i)=>new Date(start+i*DAY).toISOString().slice(0,10));
 // UTC prefilter widened by one day covers every IANA zone including DST.
 // Exact local calendar bounds are applied in the aggregation.
 return {labels,start:labels[0],end:last,from:new Date(start-DAY),until:now};
}
export async function merchantAnalytics(ownerId,{days,timezone},now=new Date()){
 const window=dateWindow(days,timezone,now),scope={ownerId,createdAt:{$gte:window.from,$lte:window.until}};
 const day={$dateToString:{date:'$createdAt',format:'%Y-%m-%d',timezone}},range={$gte:window.start,$lte:window.end};
 const events=[{$match:scope},{$project:{day,cardId:1,kind:1}},{$match:{day:range}}];
 const options={maxTimeMS:8000,allowDiskUse:true};
 const [activity,visitors,created]=await Promise.all([
  LoyaltyEvent.aggregate([...events,{$group:{_id:{day:'$day',card:'$cardId'},visits:{$sum:{$cond:[{$eq:['$kind','stamp']},1,0]}},redemptions:{$sum:{$cond:[{$eq:['$kind','redeem']},1,0]}}}},{$group:{_id:'$_id.day',visits:{$sum:'$visits'},redemptions:{$sum:'$redemptions'},visitors:{$sum:{$cond:[{$gt:['$visits',0]},1,0]}}}}]).option(options),
  LoyaltyEvent.aggregate([...events,{$match:{kind:'stamp'}},{$group:{_id:'$cardId',visits:{$sum:1}}},{$group:{_id:null,visitors:{$sum:1},returning:{$sum:{$cond:[{$gte:['$visits',2]},1,0]}}}}]).option(options),
  LoyaltyCard.aggregate([{$match:scope},{$project:{day}},{$match:{day:range}},{$group:{_id:'$day',newCards:{$sum:1}}}]).option(options)
 ]);
 return summarizeAnalytics(window,timezone,activity,visitors,created);
}
export function summarizeAnalytics(window,timezone,activity,visitors,created){
 const a=new Map(activity.map(d=>[d._id,d])),b=new Map(created.map(d=>[d._id,d.newCards]));
 const daily=window.labels.map(date=>({date,visits:a.get(date)?.visits??0,redemptions:a.get(date)?.redemptions??0,visitors:a.get(date)?.visitors??0,newCards:b.get(date)??0}));
 const totals=daily.reduce((t,d)=>({visits:t.visits+d.visits,redemptions:t.redemptions+d.redemptions,newCards:t.newCards+d.newCards}),{visits:0,redemptions:0,newCards:0});
 const unique=visitors[0]?.visitors??0,returning=visitors[0]?.returning??0;
 return {timezone,from:window.start,to:window.end,daily,totals:{...totals,visitors:unique,returning,returnRate:unique?Math.round(returning/unique*1000)/10:0}};
}
