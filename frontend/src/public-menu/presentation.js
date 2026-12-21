export const menuLanguages={tr:'Türkçe',ar:'العربية',en:'English'};
export const customerCopy={
 tr:{menu:'Menü',language:'Menü dili',empty:'Menüye henüz ürün eklenmedi.',unavailable:'Şu anda mevcut değil',notFound:'Bu menü şu anda açık değil.',notFoundHelp:'Restoran menüsünü henüz yayınlamamış veya geçici olarak kapatmış olabilir.',failed:'Menü yüklenemedi.',retry:'Tekrar dene',loading:'Menü yükleniyor…',contact:'İletişim',categories:'Kategoriler',skip:'Menüye geç',powered:'QR Menu ile sunulur'},
 en:{menu:'Menu',language:'Menu language',empty:'No dishes are listed yet.',unavailable:'Currently unavailable',notFound:'This menu is not available right now.',notFoundHelp:'The restaurant may not have published it yet, or may have temporarily closed it.',failed:'Could not load the menu.',retry:'Try again',loading:'Loading menu…',contact:'Contact',categories:'Categories',skip:'Skip to menu',powered:'Served with QR Menu'},
 ar:{menu:'المنيو',language:'لغة المنيو',empty:'لم تُضف أصناف إلى المنيو بعد.',unavailable:'غير متاح حالياً',notFound:'هذا المنيو غير متاح حالياً.',notFoundHelp:'قد يكون المطعم لم ينشر المنيو بعد أو أغلقه مؤقتاً.',failed:'تعذّر تحميل المنيو.',retry:'حاول مجدداً',loading:'جارٍ تحميل المنيو…',contact:'التواصل',categories:'الأقسام',skip:'الانتقال إلى المنيو',powered:'يعمل بواسطة QR Menu'}
};
export const managedImage=/^\/api\/v1\/public\/media\/([a-f0-9]{24})$/;
export function validImage(path){
 if(typeof path!=='string'||path.length>2048)return false;
 if(managedImage.test(path))return true;
 try{const u=new URL(path);return /^https:\/\//i.test(path)&&u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password&&!/^\/api\/v1\/public\/media(?:\/|$)/i.test(u.pathname);}catch{return false;}
}
const hex=/^#[\da-f]{6}$/i;
export const isColor=value=>typeof value==='string'&&hex.test(value);
function luminance(hexColor){
 const rgb=hexColor.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(s=>s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
export function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function readableInk(background){return contrast(background,'#ffffff')>=contrast(background,'#000000')?'#ffffff':'#000000';}
export function menuPalette(s){
 const bg=isColor(s.backgroundColor)?s.backgroundColor:'#ffffff';
 const chosen=isColor(s.textColor)?s.textColor:'#111827';
 const primary=isColor(s.primaryColor)?s.primaryColor:'#1f2937';
 const accent=isColor(s.accentColor)?s.accentColor:'#0f766e';
 const text=contrast(bg,chosen)>=4.5?chosen:readableInk(bg);
 return {'--cm-bg':bg,'--cm-ink':text,'--cm-primary':primary,'--cm-primary-ink':readableInk(primary),'--cm-accent':accent,'--cm-accent-ink':readableInk(accent),'--cm-accent-text':contrast(bg,accent)>=4.5?accent:text};
}
export function currencyPrice(minor,currency,locale){
 const f=new Intl.NumberFormat(locale,{style:'currency',currency});
 return f.format(minor/10**f.resolvedOptions().maximumFractionDigits);
}
