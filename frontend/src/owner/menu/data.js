import {api} from '../../auth/client.js';
import {menuLocales} from '../data.js';

const objectId=/^[a-f0-9]{24}$/i;
const managedPath=/^\/api\/v1\/public\/media\/([a-f0-9]{24})$/;
export const isObjectId=value=>typeof value==='string'&&objectId.test(value);
export const isManagedImage=value=>typeof value==='string'&&managedPath.test(value);
export function isExternalImage(value){
 if(typeof value!=='string'||value.length>2048||!/^https:\/\//i.test(value))return false;
 try{const url=new URL(value);return url.protocol==='https:'&&!!url.hostname&&!url.username&&!url.password&&!/^\/api\/v1\/public\/media(?:\/|$)/i.test(url.pathname);}catch{return false;}
}
export function fractionDigits(currency){return new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;}
function ascii(value){return String(value).replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-0x660)).replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-0x6f0)).replace(/٫/g,'.');}
export function parsePrice(value,currency){
 const digits=fractionDigits(currency), normalized=ascii(value).trim();
 if(!/^\d+(?:[.,]\d+)?$/.test(normalized)||normalized.length>40)return null;
 const [whole,fraction='']=normalized.split(/[.,]/);
 if(fraction.length>digits)return null;
 const minor=BigInt(whole)*10n**BigInt(digits)+BigInt(fraction.padEnd(digits,'0')||'0');
 return minor<=100000000000n?Number(minor):null;
}
export function inputPrice(minor,currency){
 const digits=fractionDigits(currency), raw=String(minor).padStart(digits+1,'0');
 return digits?raw.slice(0,-digits)+'.'+raw.slice(-digits):raw;
}
export function displayPrice(minor,currency,locale){return new Intl.NumberFormat(locale,{style:'currency',currency}).format(minor/10**fractionDigits(currency));}
export function localizedName(name,locale,defaultLocale){
 return name?.[locale]||name?.[defaultLocale]||menuLocales.map(l=>name?.[l]).find(Boolean)||'—';
}
const blankTranslations=source=>Object.fromEntries(menuLocales.map(l=>[l,source?.[l]??'']));
export function initialMenuDraft(kind,restaurant,record,categoryId=''){
 return {name:blankTranslations(record?.name),description:blankTranslations(record?.description),
   categoryId:record?.categoryId??categoryId,price:record?kind==='products'?inputPrice(record.priceMinor,restaurant.currency):'':'',
   imageUrl:isManagedImage(record?.imageUrl)?'':record?.imageUrl??'',sortOrder:String(record?.sortOrder??0),
   enabled:record?(kind==='categories'?record.isActive:record.isAvailable):true};
}
function normalizedTranslations(translations){return Object.fromEntries(menuLocales.map(l=>[l,translations[l].trim()||null]));}
function translationPatch(next,previous){return Object.fromEntries(menuLocales.filter(l=>(next[l]??null)!==(previous[l]??null)).map(l=>[l,next[l]]));}
export function validateMenuDraft(kind,draft,restaurant,categories,original=null){
 const errors={};
 if(!menuLocales.some(l=>draft.name[l].trim())||menuLocales.some(l=>draft.name[l].trim().length>120))errors.name='translationNameError';
 if(!/^\d+$/.test(ascii(draft.sortOrder).trim())||Number(ascii(draft.sortOrder))>100000)errors.sortOrder='sortError';
 if(kind==='products'){
  if(!categories.some(c=>c.id===draft.categoryId)&&original?.categoryId!==draft.categoryId)errors.categoryId='categoryError';
  if(!isObjectId(draft.categoryId))errors.categoryId='categoryError';
  if(parsePrice(draft.price,restaurant.currency)===null)errors.price='priceError';
  if(menuLocales.some(l=>draft.description[l].trim().length>2000))errors.description='translationDescError';
  if(!isManagedImage(original?.imageUrl)&&draft.imageUrl.trim()&&!isExternalImage(draft.imageUrl.trim()))errors.imageUrl='imageError';
 }
 return errors;
}
export function menuPayload(kind,draft,restaurant,original=null){
 const name=normalizedTranslations(draft.name);
 const payload={
  name:original?translationPatch(name,normalizedTranslations(blankTranslations(original.name))):Object.fromEntries(Object.entries(name).filter(([,v])=>v!==null)),
  sortOrder:Number(ascii(draft.sortOrder).trim()),
  [kind==='categories'?'isActive':'isAvailable']:draft.enabled
 };
 if(kind==='products'){
  const description=normalizedTranslations(draft.description);
  const descriptions=original?translationPatch(description,normalizedTranslations(blankTranslations(original.description))):Object.fromEntries(Object.entries(description).filter(([,v])=>v!==null));
  payload.categoryId=draft.categoryId;
  payload.priceMinor=parsePrice(draft.price,restaurant.currency);
  if(Object.keys(descriptions).length)payload.description=descriptions;
  if(!isManagedImage(original?.imageUrl))payload.imageUrl=draft.imageUrl.trim()||null;
 }
 if(original){
   if(!Object.keys(payload.name).length)delete payload.name;
   for(const key of ['sortOrder','isActive','isAvailable','categoryId','priceMinor','imageUrl']){
    if(Object.hasOwn(payload,key)&&payload[key]===(original[key]??null))delete payload[key];
   }
 }
 return payload;
}
export function menuError(error){
 const status=error?.response?.status,code=error?.response?.data?.error?.code;
 if(status===409)return code==='PLAN_LIMIT_REACHED'?'errorQuota':code?.endsWith('_CHANGED')?'errorChanged':'errorUnknown';
 if(status===404)return 'errorMissing';if(status===403)return 'errorForbidden';if(status===400)return 'errorInvalid';if(status===429)return 'errorRate';
 if(!error?.response||status>=500)return 'errorNetwork';return 'errorUnknown';
}
function endpoint(restaurantId,kind,id){
 if(!isObjectId(restaurantId)||!['categories','products'].includes(kind)||id!==undefined&&!isObjectId(id))throw new Error('Invalid menu resource');
 return '/restaurants/'+restaurantId+'/menu/'+kind+(id?'/'+id:'');
}
async function list(restaurantId,kind,params,signal){
 const {data}=await api.get(endpoint(restaurantId,kind),{params,signal});
 if(!Array.isArray(data?.[kind])||!Number.isSafeInteger(data?.pagination?.total)||!Number.isSafeInteger(data.pagination.totalPages))throw Error('Invalid menu list');
 return data;
}
export async function fetchCategories(restaurantId,signal){
 const first=await list(restaurantId,'categories',{page:1,limit:100},signal);
 const categories=[...first.categories];
 for(let page=2;page<=first.pagination.totalPages;page++){
  const next=await list(restaurantId,'categories',{page,limit:100},signal);categories.push(...next.categories);
 }
 return [...new Map(categories.map(x=>[x.id,x])).values()];
}
export function fetchProducts(restaurantId,{page=1,limit=12,categoryId='all',status='all',signal}={}){
 return list(restaurantId,'products',{page,limit,...(categoryId!=='all'?{categoryId}:{}),...(status!=='all'?{isAvailable:status==='available'}:{})},signal);
}
export async function fetchMenuUsage(restaurantId,signal){
 if(!isObjectId(restaurantId))throw Error('Invalid restaurant');
 const {data}=await api.get('/subscriptions/usage/'+restaurantId,{signal});
 if(!['categories','products'].every(k=>['used','limit','remaining'].every(v=>Number.isSafeInteger(data?.usage?.[k]?.[v])&&data.usage[k][v]>=0)))throw Error('Invalid menu quota');
 return data.usage;
}
export async function getMenuItem(restaurantId,kind,id,signal){
 const {data}=await api.get(endpoint(restaurantId,kind,id),{signal});return data[kind==='categories'?'category':'product'];
}
export async function writeMenuItem(restaurantId,kind,id,payload){
 const path=endpoint(restaurantId,kind,id??undefined);
 const {data}=id?await api.patch(path,payload):await api.post(path,payload);return data[kind==='categories'?'category':'product'];
}
export async function archiveMenuItem(restaurantId,kind,id){await api.delete(endpoint(restaurantId,kind,id));}
export async function loadManagedPreview(path,signal){
 const match=managedPath.exec(path??'');if(!match)return null;
 const {data}=await api.get('/media/'+match[1],{responseType:'blob',signal});
 if(!(data instanceof Blob)||!['image/webp','image/png','image/jpeg'].includes(data.type))throw Error('Invalid image response');
 return data;
}
