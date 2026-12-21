import {api} from '../../auth/client.js';
import {parsePlans} from '../../landing/plans.js';

export const planCodes=['free','basic','pro'];
export const paidCodes=['basic','pro'];
const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
const validDate=v=>v===null||typeof v==='string'&&Number.isFinite(Date.parse(v));
export function normalizeSubscription(s){
 if(!s||!planCodes.includes(s.planCode)||!planCodes.includes(s.effectivePlanCode)||!['free','active','expired'].includes(s.status)||
 !['free','mock','admin'].includes(s.activationSource)||!validDate(s.periodStart)||!validDate(s.periodEnd)||typeof s.cancelAtPeriodEnd!=='boolean'||
 (s.status==='active'?(s.planCode==='free'||s.effectivePlanCode!==s.planCode||!s.periodEnd):s.effectivePlanCode!=='free'))throw Error('Invalid subscription');
 return s;
}
export function normalizeMine(data){
 const subscription=normalizeSubscription(data?.subscription),plan=data?.plan,usage=data?.usage?.restaurants;
 if(plan?.code!==subscription.effectivePlanCode||!['restaurants','categoriesPerRestaurant','productsPerRestaurant'].every(k=>nonnegative(plan.limits?.[k]))||
 !usage||!['used','limit','remaining'].every(k=>nonnegative(usage[k]))||usage.limit!==plan.limits.restaurants||usage.remaining!==Math.max(0,usage.limit-usage.used))throw Error('Invalid usage');
 return {subscription,plan,usage};
}
export function normalizeCatalog(data){
 const plans=parsePlans(data);
 if(data.billingMode!=='mock'||typeof data.mockCheckoutEnabled!=='boolean')throw Error('Invalid billing mode');
 return {plans,enabled:data.mockCheckoutEnabled};
}
export async function loadSubscription(signal){
 const [mine,catalog]=await Promise.all([api.get('/subscriptions/me',{signal}),api.get('/subscriptions/plans',{signal})]);
 return {...normalizeMine(mine.data),...normalizeCatalog(catalog.data)};
}
export function validPending(p){return !!p&&paidCodes.includes(p.planCode)&&typeof p.idempotencyKey==='string'&&/^[A-Za-z0-9_-]{8,128}$/.test(p.idempotencyKey);}
const pendingKey=id=>'qr-menu.checkout.pending.'+id;
export function readPending(id){try{const value=JSON.parse(localStorage.getItem(pendingKey(id)));return validPending(value)?value:null;}catch{return null;}}
export function persistPending(id,value){try{if(value)localStorage.setItem(pendingKey(id),JSON.stringify(value));else localStorage.removeItem(pendingKey(id));}catch{/* Storage can be blocked; the in-memory reference is retained. */}}
export function createPending(planCode){
 if(!paidCodes.includes(planCode))throw Error('Invalid checkout plan');
 // A random reference, not a session or payment credential.
 const idempotencyKey=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 return {planCode,idempotencyKey};
}
export async function mockCheckout(pending){
 if(!validPending(pending))throw Error('Invalid request');
 const {data}=await api.post('/subscriptions/mock-checkout',pending);
 const p=data?.payment;normalizeSubscription(data?.subscription);
 if(!p||p.planCode!==pending.planCode||p.idempotencyKey!==pending.idempotencyKey||p.mode!=='mock'||p.status!=='simulated_success'||typeof p.id!=='string'||!nonnegative(p.demoAmountMinor)||p.demoCurrency!=='TRY'||!validDate(p.periodEnd)||!p.periodEnd)throw Error('Invalid receipt');
 return p;
}
export async function endSubscription(){return normalizeSubscription((await api.post('/subscriptions/cancel',{})).data?.subscription);}
export function actionError(error){
 const status=error?.response?.status,code=error?.response?.data?.error?.code;
 if(code==='MOCK_PAYMENTS_DISABLED')return 'unavailable';
 if(code==='IDEMPOTENCY_KEY_REUSED')return 'conflict';
 return status===400||status===403?'invalid':status===429?'rate':'mutationFailed';
}
