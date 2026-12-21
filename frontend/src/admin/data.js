import {api} from '../auth/client.js';
import {normalizeSubscription,planCodes} from '../owner/subscriptions/data.js';
export const isId=v=>typeof v==='string'&&/^[a-f0-9]{24}$/i.test(v);
export const actions=['owner_status_changed','restaurant_moderation_changed','subscription_assigned'];
const status=v=>['active','inactive'].includes(v);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const date=v=>v===null||typeof v==='string'&&Number.isFinite(Date.parse(v));
const str=v=>typeof v==='string';
const check=(condition)=>{if(!condition)throw Error('Invalid administration response');};
export function normalizeOverview(d){
 check(d&&['total','active','inactive'].every(k=>count(d.owners?.[k]))&&['total','active','inactive','moderated','markedPublished','archived'].every(k=>count(d.restaurants?.[k]))&&['basicActive','proActive'].every(k=>count(d.subscriptions?.[k]))&&d.owners.total===d.owners.active+d.owners.inactive&&d.restaurants.total===d.restaurants.active+d.restaurants.inactive&&d.restaurants.moderated<=d.restaurants.total&&d.restaurants.markedPublished<=d.restaurants.total);
 return d;
}
export function ownerDto(o){
 check(o&&isId(o.id)&&str(o.name)&&str(o.email)&&o.role==='owner'&&status(o.status)&&date(o.createdAt)&&date(o.updatedAt));
 return {...o,subscription:normalizeSubscription(o.subscription)};
}
export function restaurantDto(r){
 check(r&&isId(r.id)&&isId(r.ownerId)&&str(r.name)&&str(r.slug)&&str(r.currency)&&status(r.status)&&['platformSuspendedAt','archivedAt','publishedAt','createdAt','updatedAt'].every(k=>date(r[k])));
 return r;
}
const auditFields=['status','platformSuspendedAt','planCode','activationSource','periodStart','periodEnd','cancelAtPeriodEnd'];
export function auditDto(e){
 check(e&&isId(e.id)&&isId(e.actorId)&&isId(e.targetId)&&['owner','restaurant','subscription'].includes(e.targetType)&&actions.includes(e.action)&&str(e.reason)&&date(e.createdAt)&&e.createdAt!==null);
 for(const key of ['before','after']){const state=e[key];check(state&&typeof state==='object'&&!Array.isArray(state)&&Object.keys(state).every(k=>auditFields.includes(k)&&(k==='status'?status(state[k]):k==='planCode'?planCodes.includes(state[k]):k==='activationSource'?['free','mock','admin'].includes(state[k]):k==='cancelAtPeriodEnd'?typeof state[k]==='boolean':date(state[k]))));}
 return e;
}
export function normalizeList(data,kind){
 const field={owners:'owners',restaurants:'restaurants',audit:'events'}[kind],parse={owners:ownerDto,restaurants:restaurantDto,audit:auditDto}[kind],p=data?.pagination;
 check(field&&Array.isArray(data?.[field])&&p&&['page','limit','total','totalPages'].every(k=>count(p[k]))&&p.page>=1&&p.limit>=1&&p.totalPages===Math.ceil(p.total/p.limit)&&data[field].length<=p.limit);
 return {items:data[field].map(parse),pagination:p};
}
export async function getOverview(signal){return normalizeOverview((await api.get('/admin/overview',{signal})).data);}
export async function getList(kind,query,signal){
 if(!['owners','restaurants','audit'].includes(kind))throw Error('Invalid resource');
 return normalizeList((await api.get('/admin/'+kind,{params:query,signal})).data,kind);
}
export async function getDetail(kind,id,signal){
 if(!['owners','restaurants'].includes(kind)||!isId(id))throw Object.assign(Error('Missing record'),{response:{status:404}});
 const {data}=await api.get('/admin/'+kind+'/'+id,{signal});
 if(kind==='owners'){const owner=ownerDto(data?.owner);check(owner.id===id&&count(data.restaurantCount));return {record:owner,restaurantCount:data.restaurantCount};}
 const restaurant=restaurantDto(data?.restaurant);check(restaurant.id===id);return {record:restaurant};
}
export function mutationBody(type,draft){
 const reason=typeof draft.reason==='string'?draft.reason.trim():'';
 if(reason.length<3||reason.length>240)throw Error('reasonError');
 if(type==='ownerStatus'&&status(draft.status))return {status:draft.status,reason};
 if(type==='moderation'&&typeof draft.suspended==='boolean')return {suspended:draft.suspended,reason};
 if(type==='assignment'&&planCodes.includes(draft.planCode)){
  if(draft.planCode==='free')return {planCode:'free',reason};
  if(!/^[1-9]\d*$/.test(String(draft.days))||Number(draft.days)>365)throw Error('daysError');
  return {planCode:draft.planCode,days:Number(draft.days),reason};
 }
 throw Error('invalid');
}
export async function changeRecord(type,id,payload){
 const endpoint={ownerStatus:'owners/'+id+'/status',moderation:'restaurants/'+id+'/moderation',assignment:'owners/'+id+'/subscription'}[type];
 if(!endpoint||!isId(id))throw Error('Invalid action');
 const {data}=await api.patch('/admin/'+endpoint,payload);
 if(type==='assignment'){normalizeSubscription(data?.subscription);check(isId(data.auditId));return {changed:true};}
 const record=(type==='ownerStatus'?ownerDto:restaurantDto)(type==='ownerStatus'?data?.owner:data?.restaurant);
 check(record.id===id&&typeof data.changed==='boolean'&&(!data.changed||isId(data.auditId)));
 return {changed:data.changed};
}
export function requestError(e,mutation=false){
 const s=e?.response?.status;
 if(s===403)return 'forbidden';if(s===404)return 'missing';if(s===429)return 'rate';if(s===400)return 'invalid';
 return mutation?'uncertain':'failed';
}
