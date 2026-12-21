import { api } from '../auth/client.js';

export const menuLocales = ['ar','tr','en'];
export const menuLocaleNames = { ar:'العربية', tr:'Türkçe', en:'English' };
const currencyCodes = Intl.supportedValuesOf('currency');
export const currencies = [...new Set(['TRY','USD','EUR','SYP', ...currencyCodes])].filter(code=>currencyCodes.includes(code));

export function slugFromName(name) {
  return name.toLowerCase().replace(/ı/g,'i').normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-$/,'');
}

export function initialRestaurant(locale, restaurant) {
  return restaurant ? {name:restaurant.name,slug:restaurant.slug,currency:restaurant.currency,
    defaultLocale:restaurant.defaultLocale,enabledLocales:[...restaurant.enabledLocales],
    description:restaurant.description??'',phone:restaurant.phone??'',address:restaurant.address??'',status:restaurant.status} :
    {name:'',slug:'',currency:'',
      defaultLocale:locale,enabledLocales:[locale],description:'',phone:'',address:'',status:'active'};
}
export function validateRestaurant(values, editing) {
  const errors={};
  if(!values.name.trim()||values.name.trim().length>120) errors.name='nameError';
  if(!editing && !/^(?=.{3,80}$)[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.slug.trim())) errors.slug='slugError';
  if(!editing&&!currencies.includes(values.currency)) errors.currency='currencyError';
  if(!menuLocales.includes(values.defaultLocale)||!values.enabledLocales.includes(values.defaultLocale)||
    !values.enabledLocales.every(l=>menuLocales.includes(l))||new Set(values.enabledLocales).size!==values.enabledLocales.length)errors.enabledLocales='localeError';
  for(const [key,max] of [['description',1000],['phone',40],['address',300]])if(values[key].trim().length>max)errors[key]='fieldLength';
  return errors;
}
export function restaurantPayload(v, editing) {
  const payload={name:v.name.trim(),description:v.description.trim()||null,phone:v.phone.trim()||null,
    address:v.address.trim()||null,defaultLocale:v.defaultLocale,enabledLocales:[...v.enabledLocales]};
  return editing?{...payload,status:v.status}:{...payload,slug:v.slug.trim(),currency:v.currency};
}
export function restaurantError(error) {
  const status=error?.response?.status, code=error?.response?.data?.error?.code;
  if(status===409) return ({SLUG_IN_USE:'errorConflict',PLAN_LIMIT_REACHED:'errorQuota',RESTAURANT_CHANGED:'errorChanged'})[code]??'errorUnknown';
  if(status===404)return 'errorMissing';
  if(status===403)return 'errorForbidden';
  if(status===400)return 'errorInvalid';
  if(status===429)return 'errorRate';
  if(!error?.response||status>=500)return 'errorNetwork';
  return 'errorUnknown';
}
export async function fetchRestaurants({page=1,limit=12,status='all',signal}={}) {
  const params={page,limit,...(status!=='all'?{status}:{})};
  const {data}=await api.get('/restaurants',{params,signal});
  if(!Array.isArray(data?.restaurants)||!Number.isSafeInteger(data?.pagination?.total)||
    !Number.isSafeInteger(data.pagination.totalPages))throw new Error('Invalid restaurant list');
  return data;
}
export async function fetchSubscription(signal) {
  const {data}=await api.get('/subscriptions/me',{signal});
  const usage=data?.usage?.restaurants, plan=data?.subscription?.effectivePlanCode;
  if(!usage||!['free','basic','pro'].includes(plan)||!['used','limit','remaining'].every(k=>Number.isSafeInteger(usage[k])&&usage[k]>=0))
    throw new Error('Invalid subscription');
  return {usage,plan};
}
export async function readRestaurant(id,signal) {
  const {data}=await api.get('/restaurants/'+encodeURIComponent(id),{signal});
  return data.restaurant;
}
export async function saveRestaurant({id,values}) {
  const payload=restaurantPayload(values,!!id);
  const {data}=id?await api.patch('/restaurants/'+encodeURIComponent(id),payload):await api.post('/restaurants',payload);
  return data.restaurant;
}
export async function archiveRestaurant(id) {
  await api.delete('/restaurants/'+encodeURIComponent(id));
}
