import { User, AdminAudit, LoyaltySettings } from '../src/models/index.js';
import { randomBytes } from 'node:crypto';
const clone=structuredClone;
const hex=()=>randomBytes(12).toString('hex');
function set(object,path,value){const keys=path.split('.');let parent=object;for(const k of keys.slice(0,-1))parent=parent[k]??={};parent[keys.at(-1)]=value;}
const any=(x)=>JSON.parse(JSON.stringify(x));
export function memoryLoyaltyStore(){
 let users=new Map(),events=[],settings=null,sessions=[],failAudit=false;
 function conflict(){const e=new Error('duplicate');e.code=11000;return e;}
 function filtered(query,now){return [...users.values()].filter(u=>u.role==='owner'&&u.loyalty).filter(u=>{
  if(query.search&&!([u.name,u.phone,u.loyalty.businessName].some(v=>v.toLowerCase().includes(query.search.toLowerCase()))))return false;
  const end=Date.parse(u.loyalty.periodEnd);if(!query.status)return true;if(query.status==='suspended')return u.status==='inactive';if(u.status!=='active')return false;
  if(query.status==='expired')return end<=+now;if(query.status==='due')return end>+now&&end<=+now+172800000;return end>+now&&(query.status==='trial'?u.loyalty.term==='trial':u.loyalty.term!=='trial');
 });}
 return {
  get users(){return users;},get events(){return events;},get sessions(){return sessions;},failAudit:v=>{failAudit=v;},
  async transaction(fn){const snap=clone({users,events,settings,sessions});try{return await fn({});}catch(e){({users,events,settings,sessions}=snap);throw e;}},
  async findMerchant(id){const u=users.get(id);return u?.role==='owner'&&u.loyalty?clone(u):null;},
  async findAdmin(id){const u=users.get(id);return u?.role==='super_admin'&&u.status==='active'?clone(u):null;},
  async createMerchant(data){if([...users.values()].some(u=>u.phone===data.phone))throw conflict();const model=new User({...data,_id:hex(),createdAt:new Date()});await model.validate();const u=any(model.toObject());users.set(u._id,u);return clone(u);},
  async updateMerchant(id,rev,patch){const u=users.get(id);if(!u||u.role!=='owner'||(u.loyalty.revision??0)!==rev)return null;if(patch.phone&&[...users.values()].some(x=>x._id!==id&&x.phone===patch.phone))throw conflict();for(const [k,v] of Object.entries(patch))set(u,k,v instanceof Date?v.toISOString():v);u.loyalty.revision=rev+1;await new User(u).validate();return clone(u);},
  async updateAdminPassword(id,old,hash){const u=users.get(id);if(!u||u.passwordHash!==old)return {modifiedCount:0};u.passwordHash=hash;u.authEpoch=(u.authEpoch??0)+1;return {modifiedCount:1};},
  async revokeSessions(id,s,except){for(const row of sessions)if(row.userId===id&&row.id!==except)row.revoked=true;},
  async advanceSessionEpoch(id,sid,epoch){for(const row of sessions)if(row.userId===id&&row.id===sid)row.authEpoch=epoch;},
  async audit(data){if(failAudit)throw new Error('audit unavailable');const model=new AdminAudit({...data,_id:hex()});await model.validate();const a=any(model.toObject());events.push(a);return clone(a);},
  async getSettings(){return clone(settings);},
  async saveSettings(data,rev){if((settings?.revision??0)!==rev)return null;const model=new LoyaltySettings({...data,revision:rev+1});await model.validate();settings=any(model.toObject());return clone(settings);},
  async listMerchants(q,now){let a=filtered(q,now);if(q.sort==='expiry')a.sort((x,y)=>Date.parse(x.loyalty.periodEnd)-Date.parse(y.loyalty.periodEnd));else a.reverse();return {items:clone(a.slice((q.page-1)*q.limit,q.page*q.limit)),total:a.length};},
  async overview(now){const recent=filtered({},now).reverse().slice(0,5),payments={};for(const a of events.filter(e=>e.action==='subscription_activated')){const c=a.detail.currency,p=payments[c]??={currency:c,amountMinor:0,count:0};p.amountMinor+=a.detail.amountMinor;p.count++;}
   return {total:filtered({},now).length,...Object.fromEntries(['trial','active','expired','suspended','due'].map(status=>[status,filtered({status},now).length])),optedIn:filtered({},now).filter(u=>u.status==='active'&&u.loyalty.reminderConsent).length,recent:clone(recent),payments:Object.values(payments)};},
  async listAudit(q){const a=events.filter(x=>(!q.action||x.action===q.action)&&(!q.targetId||x.targetId===q.targetId)).reverse();return {items:clone(a.slice((q.page-1)*q.limit,q.page*q.limit)),total:a.length};}
 };
}
