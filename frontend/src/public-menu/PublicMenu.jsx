import {useEffect,useState} from 'react';
import {useParams,useSearchParams} from 'react-router-dom';
import {Utensils,RefreshCw} from 'lucide-react';
import {Button,Skeleton} from '../design-system/primitives.jsx';
import {useLocale} from '../design-system/locale.jsx';
import MenuSurface from './MenuSurface.jsx';
import {customerCopy,menuLanguages} from './presentation.js';

export default function PublicMenu(){
 const {slug}=useParams(),{locale:platformLocale}=useLocale(),[params,setParams]=useSearchParams(),[revision,setRevision]=useState(0);
 const requestLang=Object.hasOwn(menuLanguages,params.get('lang'))?params.get('lang'):null;
 const [state,setState]=useState({loading:true,data:null,error:null});
 const locale=state.data?.locale??requestLang??platformLocale,c=customerCopy[locale]??customerCopy.en;
 useEffect(()=>{
  const ctrl=new AbortController();setState({loading:true,data:null,error:null});
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug??'')||slug.length<3||slug.length>80){setState({loading:false,data:null,error:'notFound'});return;}
  fetch('/api/v1/public/menus/'+encodeURIComponent(slug)+(requestLang?'?lang='+requestLang:''),{signal:ctrl.signal,credentials:'omit',cache:'no-store'}).then(async r=>{
   if(r.status===404){if(!ctrl.signal.aborted)setState({loading:false,data:null,error:'notFound'});return;}
   if(!r.ok)throw Error('Menu request failed');
   const data=await r.json();
   if(!data.restaurant||!data.settings||!Array.isArray(data.categories)||!Object.hasOwn(menuLanguages,data.locale))throw Error('Invalid menu');
   if(!ctrl.signal.aborted)setState({loading:false,data,error:null});
  }).catch(()=>{if(!ctrl.signal.aborted)setState({loading:false,data:null,error:'failed'});});
  return ()=>ctrl.abort();
 },[slug,requestLang,revision]);
 useEffect(()=>{
  const html=document.documentElement,oldLang=html.lang,oldDir=html.dir;
  html.lang=locale;html.dir=locale==='ar'?'rtl':'ltr';
  document.title=state.data?state.data.restaurant.name+' · '+c.menu:'QR Menu · '+c.menu;
  return ()=>{html.lang=oldLang;html.dir=oldDir;};
 },[locale,state.data,c.menu]);
 return <main className="customer-page" lang={locale} dir={locale==='ar'?'rtl':'ltr'}>
  {state.loading?<div className="customer-error" role="status"><Skeleton className="owner-number-skeleton"/>{c.loading}</div>:state.error?<div className="customer-error"><Utensils size={44} aria-hidden/><h1>{c[state.error]}</h1>{state.error==='notFound'&&<p>{c.notFoundHelp}</p>}<Button icon={RefreshCw} onClick={()=>setRevision(r=>r+1)}>{c.retry}</Button></div>:
   <MenuSurface {...state.data} onLocale={lang=>setParams({lang},{replace:true})}/>}
 </main>;
}
