import {useEffect,useState,useId} from 'react';
import {m} from 'motion/react';
import {Globe2,MapPin,Phone,Utensils,Store} from 'lucide-react';
import {useAnimation} from '../design-system/motion.jsx';
import {customerCopy,menuLanguages,managedImage,validImage,menuPalette,currencyPrice} from './presentation.js';
import './menu-surface.css';

function ResolvedImage({path,loadPrivate,className,fallback,alt='' }){
 const needsPrivate=!!loadPrivate&&managedImage.test(path??'');
 const [src,setSrc]=useState(()=>!needsPrivate&&validImage(path)?path:null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!needsPrivate)return;
  const controller=new AbortController();let url;
  loadPrivate(path,controller.signal).then(blob=>{
   if(blob&&!controller.signal.aborted){url=URL.createObjectURL(blob);setSrc(url);}
  }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[path,loadPrivate,needsPrivate]);
 return <div className={className}>{src&&!failed?<img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:fallback}</div>;
}
export function MenuImage(props){return <ResolvedImage key={props.path??'none'} {...props}/>;}

export default function MenuSurface({restaurant,settings,categories,locale,onLocale,loadPrivate,preview=false}){
 const c=customerCopy[locale]??customerCopy.en,{reveal}=useAnimation(),id=useId();
 const Heading=preview?'h3':'h1',CategoryHeading=preview?'h4':'h2',ProductHeading=preview?'h5':'h3';
 const theme=['modern','classic','minimal'].includes(settings.template)?settings.template:'modern';
 const font=settings.fontStyle==='serif'?'serif':'sans';
 return <section className={'customer-menu cm-'+theme+' cm-'+font+(preview?' cm-preview':' cm-public')} lang={locale} dir={locale==='ar'?'rtl':'ltr'} style={menuPalette(settings)}>
  <m.header className="cm-hero" key={"hero-"+theme} {...(preview?{}:reveal())}>
   {settings.coverImageUrl&&<MenuImage path={settings.coverImageUrl} loadPrivate={loadPrivate} className="cm-cover" fallback={null}/>}
   <div className="cm-hero-content">
    <div className="cm-top"><span className="cm-menu-tag"><Utensils size={15} aria-hidden/>{c.menu}</span>
    {onLocale&&restaurant.enabledLocales.length>1&&<label className="cm-language"><Globe2 size={15} aria-hidden/><span className="sr-only">{c.language}</span><select aria-label={c.language} value={locale} onChange={e=>onLocale(e.target.value)}>{restaurant.enabledLocales.map(l=><option key={l} value={l}>{menuLanguages[l]}</option>)}</select></label>}</div>
    <div className="cm-identity"><MenuImage path={settings.logoUrl} loadPrivate={loadPrivate} className="cm-logo" fallback={<Store size={28} aria-hidden/>}/>
     <Heading dir="auto">{restaurant.name}</Heading>
     {restaurant.description&&<p dir="auto">{restaurant.description}</p>}
    </div>
   </div>
  </m.header>
  <m.div className="cm-menu-content" key={"content-"+theme} {...(preview?{}:reveal(.05))}>
   {categories.length>0&&<nav aria-label={c.categories} className="cm-categories">{categories.map(group=><a key={group.id} href={'#'+id+'-'+group.id}>{group.name}</a>)}</nav>}
   {!categories.length&&<p className="cm-empty">{c.empty}</p>}
   {categories.map((category,i)=><section className="cm-category" id={id+'-'+category.id} key={category.id}>
    <m.div className="cm-category-heading" {...reveal(Math.min(i,3)*.05)}><CategoryHeading dir="auto">{category.name}</CategoryHeading><span aria-hidden/></m.div>
    <div className="cm-product-list">{category.products.map((product,j)=><m.article className={'cm-product'+(product.imageUrl&&settings.showProductImages?' has-image':'')} key={product.id} {...reveal(Math.min(j,6)*.035)}>
      {settings.showProductImages&&product.imageUrl&&<MenuImage path={product.imageUrl} loadPrivate={loadPrivate} className="cm-product-image" fallback={<Utensils size={22} aria-hidden/>}/>}
      <div className="cm-product-text"><ProductHeading dir="auto">{product.name}</ProductHeading>
       {settings.showDescriptions&&product.description&&<p dir="auto">{product.description}</p>}
       <div className="cm-product-bottom">{settings.showPrices&&product.priceMinor!==null&&product.priceMinor!==undefined&&<strong dir="auto">{currencyPrice(product.priceMinor,restaurant.currency,locale)}</strong>}{!product.isAvailable&&<span>{c.unavailable}</span>}</div>
      </div>
    </m.article>)}</div>
   </section>)}
   {(restaurant.address||restaurant.phone)&&<footer className="cm-contact"><h3>{c.contact}</h3>{restaurant.address&&<p dir="auto"><MapPin size={16} aria-hidden/>{restaurant.address}</p>}{restaurant.phone&&<p dir="auto"><Phone size={16} aria-hidden/>{restaurant.phone}</p>}</footer>}
   {!preview&&<div className="cm-powered">{c.powered}</div>}
  </m.div>
 </section>;
}
