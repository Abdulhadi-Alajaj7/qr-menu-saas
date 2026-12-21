import {api} from '../../auth/client.js';
import {isObjectId,isExternalImage,isManagedImage,fetchCategories,fetchProducts,localizedName} from '../menu/data.js';
import {isColor,managedImage} from '../../public-menu/presentation.js';

export const designKeys=['template','fontStyle','primaryColor','accentColor','backgroundColor','textColor','showProductImages','showDescriptions','showPrices','showUnavailableProducts'];
export const colorKeys=['primaryColor','accentColor','backgroundColor','textColor'];
export const visibilityKeys=['showProductImages','showDescriptions','showPrices','showUnavailableProducts'];
const urls=['logoUrl','coverImageUrl'];
function restaurantPath(id){if(!isObjectId(id))throw Error('Invalid restaurant ID');return '/restaurants/'+id;}
const path=id=>restaurantPath(id)+'/publishing';
export function validateSettings(settings){
 return !!settings&&['modern','classic','minimal'].includes(settings.template)&&['sans','serif'].includes(settings.fontStyle)&&
 colorKeys.every(k=>isColor(settings[k]))&&visibilityKeys.every(k=>typeof settings[k]==='boolean')&&urls.every(k=>settings[k]===null||isManagedImage(settings[k])||isExternalImage(settings[k]));
}
export function publicLink(url){
 try{const u=new URL(url);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&/^\/m\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(u.pathname)&&!u.search&&!u.hash?u.href:null;}catch{return null;}
}
export function localLink(url){try{return ['localhost','127.0.0.1','[::1]','0.0.0.0'].includes(new URL(url).hostname);}catch{return false;}}
export function normalizePublishing(data){
 if(!data||!validateSettings(data.settings)||typeof data.isPublished!=='boolean'||typeof data.publiclyAvailable!=='boolean'||!publicLink(data.publicUrl))throw Error('Invalid publishing response');
 return {...data,publicUrl:publicLink(data.publicUrl)};
}
export function designPatch(saved,draft){
 const result={};
 for(const key of designKeys){
  const value=colorKeys.includes(key)?draft[key].toLowerCase():draft[key];
  if(value!==saved[key])result[key]=value;
 }
 return result;
}
export async function getPublishing(id,signal){return normalizePublishing((await api.get(path(id),{signal})).data);}
export async function saveDesign(id,settings){return normalizePublishing((await api.patch(path(id)+'/settings',settings)).data);}
export async function changePublication(id,publish){return normalizePublishing((await api.post(path(id)+(publish?'/publish':'/unpublish'),{})).data);}
export async function getQr(id,signal){
 const {data}=await api.get(path(id)+'/qr',{signal,responseType:'blob',headers:{Accept:'image/png'}});
 if(!(data instanceof Blob)||data.type!=='image/png'||!data.size)throw Error('Invalid QR image');
 return data;
}
export function validFile(file){return !!file&&['image/jpeg','image/png','image/webp'].includes(file.type)&&file.size>0&&file.size<=5*1024*1024;}
export async function uploadImage(id,kind,file,targetId){
 if(!validFile(file)||!['logo','cover','product'].includes(kind)||kind==='product'&&!isObjectId(targetId))throw Error('Invalid image');
 const {data}=await api.put(restaurantPath(id)+'/media/'+(kind==='product'?'products/'+targetId:kind),file,{headers:{'Content-Type':file.type},timeout:30000});
 const image=data?.image;
 if(!isObjectId(image?.id)||image.restaurantId!==id||image.kind!==kind||image.targetId!==(kind==='product'?targetId:id)||image.imageUrl!=='/api/v1/public/media/'+image.id)throw Error('Invalid media response');
 return image;
}
export async function removeImage(id,kind,current,targetId){
 const asset=managedImage.exec(current??'');
 if(asset){await api.delete('/media/'+asset[1]);return;}
 if(kind==='product'&&isObjectId(targetId)){await api.patch(restaurantPath(id)+'/menu/products/'+targetId,{imageUrl:null});return;}
 if(['logo','cover'].includes(kind)){await saveDesign(id,{[kind==='logo'?'logoUrl':'coverImageUrl']:null});return;}
 throw Error('Invalid media target');
}
export function publishingError(err){
 const s=err?.response?.status,c=err?.response?.data?.error?.code;
 if(s===409)return ({MENU_NOT_READY:'notReady',RESTAURANT_INACTIVE:'inactive',RESTAURANT_PLATFORM_SUSPENDED:'suspended',MENU_CAPACITY_EXCEEDED:'capacity',MENU_CHANGED:'changed',MEDIA_LIMIT_REACHED:'mediaLimit'})[c]??'errorUnknown';
 if(s===413)return 'bigImage';if(s===415||c==='INVALID_IMAGE')return 'invalidImage';
 if(s===400)return 'errorInvalid';if(s===403)return 'errorForbidden';if(s===404)return 'errorMissing';if(s===429)return 'errorRate';
 if(!err?.response||s>=500)return 'errorNetwork';return 'errorUnknown';
}
// Owner preview deliberately uses only private, authenticated menu reads.
// It visits visible products in server order up to six, never calls the public analytics route.
export async function loadPreview(id,signal){
 const categories=(await fetchCategories(id,signal)).filter(x=>x.isActive);
 // A bounded page scan avoids two requests per category on menus with many empty sections.
 const byId=new Map(categories.map(category=>[category.id,{category,all:[],available:[]}]));
 if(!byId.size)return [];
 let page=1,totalPages=1;
 do {
  const data=await fetchProducts(id,{page,limit:100,signal});totalPages=data.pagination.totalPages;
  for(const product of data.products){
   const group=byId.get(product.categoryId);if(!group)continue;
   if(group.all.length<6)group.all.push(product);
   if(product.isAvailable&&group.available.length<6)group.available.push(product);
  }
  page++;
  // Once the first category alone supplies both previews no later category can change them.
  const first=byId.values().next().value;
  if(first.all.length>=6&&first.available.length>=6)break;
 }while(page<=totalPages);
 return [...byId.values()].filter(g=>g.all.length);
}
export function previewCategories(groups,settings,locale,defaultLocale){
 let count=0;
 return groups.flatMap(({category,all,available})=>{
  const products=(settings.showUnavailableProducts?all:available).slice(0,Math.max(0,6-count));count+=products.length;
  return products.length?[{id:category.id,name:localizedName(category.name,locale,defaultLocale),products:products.map(p=>({...p,name:localizedName(p.name,locale,defaultLocale),description:p.description?localizedName(p.description,locale,defaultLocale):null}))}]:[];
 });
}
