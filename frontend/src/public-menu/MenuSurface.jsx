import {useEffect,useState,useId,useMemo,useRef} from 'react';
import {m} from 'motion/react';
import {Globe2,MapPin,Phone,Utensils,Store,Search,X,ChevronRight} from 'lucide-react';
import {useAnimation} from '../design-system/motion.jsx';
import {customerCopy,menuLanguages,managedImage,validImage,menuPalette,currencyPrice,indexMenu,filterMenu} from './presentation.js';
import './menu-surface.css';

function ResolvedImage({path,loadPrivate,className,fallback,alt='',eager=false}){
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
 return <div className={className}>{src&&!failed?<img src={src} alt={alt} loading={eager?'eager':'lazy'} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:fallback}</div>;
}
export function MenuImage(props){return <ResolvedImage key={props.path??'none'} {...props}/>;}

function Price({product,settings,currency,locale}){
 return settings.showPrices&&Number.isSafeInteger(product.priceMinor)?<strong dir="auto">{currencyPrice(product.priceMinor,currency,locale)}</strong>:null;
}
function Details({product,category,restaurant,settings,locale,loadPrivate,onClose}){
 const ref=useRef(null),title=useId(),c=customerCopy[locale]??customerCopy.en;
 useEffect(()=>{
  const dialog=ref.current,opener=document.activeElement;
  dialog.showModal();
  return ()=>{if(dialog.open)dialog.close();if(opener?.isConnected)opener.focus();};
 },[]);
 return <dialog className="cm-detail-dialog" ref={ref} aria-labelledby={title} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className="cm-detail-inner">
   <button type="button" className="cm-detail-close" aria-label={c.close} onClick={onClose}><X size={22} aria-hidden/></button>
   {settings.showProductImages&&validImage(product.imageUrl)&&<MenuImage path={product.imageUrl} loadPrivate={loadPrivate} className="cm-detail-image" fallback={<Utensils size={32} aria-hidden/>} eager/>}
   <div className="cm-detail-body">
    <span className="cm-detail-category" dir="auto">{category.name}</span>
    <h2 id={title} dir="auto">{product.name}</h2>
    <div className="cm-detail-meta"><Price {...{product,settings,currency:restaurant.currency,locale}}/><span className={'cm-availability'+(product.isAvailable?' available':'')}>{product.isAvailable?c.available:c.unavailable}</span></div>
    {settings.showDescriptions&&product.description&&<p dir="auto">{product.description}</p>}
   </div>
  </div>
 </dialog>;
}

export default function MenuSurface({restaurant,settings,categories,locale,onLocale,loadPrivate,preview=false}){
 const c=customerCopy[locale]??customerCopy.en,{reveal,reduced}=useAnimation(),id=useId();
 const Heading=preview?'h3':'h1',CategoryHeading=preview?'h4':'h2',ProductHeading=preview?'h5':'h3';
 const theme=['modern','classic','minimal'].includes(settings.template)?settings.template:'modern';
 const font=settings.fontStyle==='serif'?'serif':'sans';
 const [query,setQuery]=useState(''),[selected,setSelected]=useState(null),[detail,setDetail]=useState(null);
 const searchRef=useRef(null),toolbarRef=useRef(null),resultsRef=useRef(null);
 const indexed=useMemo(()=>indexMenu(categories,settings),[categories,settings]);
 const categoryId=indexed.some(g=>g.id===selected)?selected:null;
 const groups=useMemo(()=>filterMenu(indexed,query,categoryId),[indexed,query,categoryId]);
 const count=groups.reduce((n,g)=>n+g.products.length,0);
 const selection=groups.flatMap(g=>g.products.map(p=>({category:g,product:p}))).find(x=>x.product.id===detail);
 const fmt=new Intl.NumberFormat(locale);
 function selectCategory(next){
  setSelected(next);
  if(!preview&&resultsRef.current&&toolbarRef.current&&resultsRef.current.getBoundingClientRect().top<toolbarRef.current.getBoundingClientRect().bottom){
   resultsRef.current.scrollIntoView({block:'start',behavior:reduced?'instant':'smooth'});
  }
 }
 function reset(){setQuery('');setSelected(null);searchRef.current?.focus();}
 function clearSearch(){setQuery('');searchRef.current?.focus();}
 return <section className={'customer-menu cm-'+theme+' cm-'+font+(preview?' cm-preview':' cm-public')} lang={locale} dir={locale==='ar'?'rtl':'ltr'} style={menuPalette(settings)}>
  <m.header className="cm-hero" key={'hero-'+theme} {...(preview?{}:reveal())}>
   <div className="cm-hero-content">
    <div className="cm-top"><span className="cm-menu-tag"><Utensils size={16} aria-hidden/>{c.menu}</span>
    {onLocale&&restaurant.enabledLocales.length>1&&<label className="cm-language"><Globe2 size={16} aria-hidden/><span className="sr-only">{c.language}</span><select aria-label={c.language} value={locale} onChange={e=>onLocale(e.target.value)}>{restaurant.enabledLocales.map(l=><option key={l} value={l}>{menuLanguages[l]}</option>)}</select></label>}</div>
    <div className={'cm-hero-main'+(validImage(settings.coverImageUrl)?' has-cover':'')}>
     <div className="cm-identity"><MenuImage path={settings.logoUrl} loadPrivate={loadPrivate} className="cm-logo" fallback={<Store size={28} aria-hidden/>} eager/>
      <Heading dir="auto">{restaurant.name}</Heading>
      {restaurant.description&&<p dir="auto">{restaurant.description}</p>}
     </div>
     {validImage(settings.coverImageUrl)&&<MenuImage path={settings.coverImageUrl} loadPrivate={loadPrivate} className="cm-cover" fallback={null} eager/>}
    </div>
   </div>
  </m.header>
  <div className="cm-menu-content" key={'content-'+theme}>
   {indexed.length>0&&<div className="cm-discovery" ref={toolbarRef}>
    <div className="cm-search"><Search size={21} aria-hidden/><input ref={searchRef} aria-label={c.search} placeholder={c.search} type="search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={150}/>{query&&<button type="button" aria-label={c.clear} onClick={clearSearch}><X size={19} aria-hidden/></button>}</div>
    <nav aria-label={c.categories} className="cm-categories">{[{id:null,name:c.all},...indexed].map(group=><button type="button" key={group.id??'all'} aria-pressed={categoryId===group.id} onClick={()=>selectCategory(group.id)} dir="auto">{group.name}</button>)}</nav>
   </div>}
   <div className="cm-results-anchor" ref={resultsRef}>
    {indexed.length>0&&<p className="cm-result-count" role="status">{fmt.format(count)} {c.results}</p>}
    {!indexed.length?<p className="cm-empty">{c.empty}</p>:!groups.length?<div className="cm-empty"><Search size={28} aria-hidden/><p>{c.noResults}</p><button type="button" onClick={reset}>{c.reset}</button></div>:
    <div className="cm-results" key={categoryId??'all'}>
     {groups.map(category=><section className="cm-category" id={id+'-'+category.id} key={category.id}>
      <div className="cm-category-heading"><CategoryHeading dir="auto">{category.name}</CategoryHeading><span aria-hidden/></div>
      <div className="cm-product-list">{category.products.map(product=><article className={'cm-product'+(product.imageUrl&&settings.showProductImages?' has-image':'')} key={product.id}>
        {settings.showProductImages&&validImage(product.imageUrl)&&<MenuImage path={product.imageUrl} loadPrivate={loadPrivate} className="cm-product-image" fallback={<Utensils size={22} aria-hidden/>}/>}
        <div className="cm-product-text"><ProductHeading dir="auto">{product.name}</ProductHeading>
         {settings.showDescriptions&&product.description&&<p dir="auto">{product.description}</p>}
         <div className="cm-product-bottom"><Price {...{product,settings,currency:restaurant.currency,locale}}/>{!product.isAvailable&&<span>{c.unavailable}</span>}</div>
        </div>
        <button type="button" className="cm-product-open" aria-haspopup="dialog" aria-label={c.details+': '+product.name} onClick={()=>setDetail(product.id)}><ChevronRight size={18} aria-hidden/></button>
      </article>)}</div>
     </section>)}
    </div>}
   </div>
   {(restaurant.address||restaurant.phone)&&<footer className="cm-contact"><h3>{c.contact}</h3>{restaurant.address&&<p dir="auto"><MapPin size={16} aria-hidden/>{restaurant.address}</p>}{restaurant.phone&&<p dir="auto"><Phone size={16} aria-hidden/>{restaurant.phone}</p>}</footer>}
   {!preview&&<div className="cm-powered">{c.powered}</div>}
  </div>
  {selection&&<Details key={selection.product.id} {...selection} {...{restaurant,settings,locale,loadPrivate}} onClose={()=>setDetail(null)}/>}
 </section>;
}
