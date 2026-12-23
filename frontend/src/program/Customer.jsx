import {useEffect,useRef,useState} from 'react';
import {useParams,Link} from 'react-router-dom';
import {Gift,RefreshCw,Check,ArrowUpRight} from 'lucide-react';
import axios from 'axios';
import {CustomerNotifications} from '../marketing/CustomerNotifications.jsx';
import {LanguageControl} from '../auth/AuthPages.jsx';
import {useProgram,Notice,QR,CardArt,message} from './ui.jsx';
const publicApi=axios.create({baseURL:'/api/v1/program/public',timeout:10000});
const key=slug=>'vefa-card-v1.'+slug;
function getSecret(slug){try{const v=localStorage.getItem(key(slug));return /^[a-f0-9]{64}$/.test(v??'')?v:null;}catch{return null;}}
function newSecret(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');}
function CustomerPage({slug}){
 const {c}=useProgram(),[program,setProgram]=useState(null),[available,setAvailable]=useState(false),[card,setCard]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(null),[storageError,setStorageError]=useState(false),[missing,setMissing]=useState(false);
 const secret=useRef(getSecret(slug)),live=useRef(true),request=useRef(0),joining=useRef(false);
 function accept(data){setProgram(data.program);setAvailable(data.available);if(data.card)setCard(data.card);}
 async function load({quiet=false}={}){
  if(joining.current)return;
  const job=++request.current;
  if(!quiet){setLoading(true);setError(null);}
  try{
   const {data}=await publicApi.get('/'+slug);if(!live.current||request.current!==job)return;accept(data);
   if(secret.current){try{const result=await publicApi.post('/'+slug+'/card',{secret:secret.current,create:false});if(live.current&&request.current===job){accept(result.data);setMissing(false);setError(null);}}catch(e){if(!live.current||request.current!==job)return;if(e.response?.status===404){setMissing(true);setCard(null);}else throw e;}}
  }catch(e){if(live.current&&request.current===job)setError(message(e,c));}finally{if(live.current&&request.current===job)setLoading(false);}
 }
 useEffect(()=>{const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='/api/v1/program/public/'+slug+'/manifest';document.head.appendChild(manifest);return()=>manifest.remove();},[slug]);
 useEffect(()=>{live.current=true;load();let timer=setInterval(()=>{if(!document.hidden&&!joining.current&&secret.current)load({quiet:true});},20000);return()=>{live.current=false;request.current++;clearInterval(timer);};},[slug]); // page is keyed by slug
 async function join(){
  if(joining.current)return;joining.current=true;setBusy(true);setError(null);const job=++request.current;
  try{if(!secret.current){secret.current=newSecret();try{localStorage.setItem(key(slug),secret.current);}catch{setStorageError(true);}}
   const {data}=await publicApi.post('/'+slug+'/card',{secret:secret.current,create:true});if(live.current&&job===request.current){accept(data);setMissing(false);}
  }catch(e){if(live.current&&job===request.current)setError(message(e,c));}finally{joining.current=false;if(live.current)setBusy(false);}
 }
 return <div className="vp-customer"><header><Link to="/" className="vp-brand"><Gift size={23}/> <b dir="ltr">Vefa<span>.</span></b></Link><LanguageControl/></header><main className="vp-customer-main">
 {loading&&!program?<div className="vp-panel vp-state" role="status">{c.loading}</div>:!program?<div className="vp-panel vp-state"><Notice error>{error??c.cardMissing}</Notice><button className="vp-btn secondary" onClick={()=>load()}>{c.retry}</button></div>:<>
 <div className="vp-customer-intro"><span>{program.logo?<img src={program.logo} alt=""/>:<Gift size={30}/>}</span><h1>{program.name}</h1><p>{c.customerWelcome}</p></div>
 <CardArt program={program} card={card}/>
 {!available&&<Notice error>{c.customerPaused}</Notice>}
 <Notice error>{error}</Notice>
 {card?<section className="vp-panel vp-customer-code"><div className="vp-section-head"><h2>{c.customerCard}</h2><button className="vp-btn secondary" disabled={loading||busy} onClick={()=>load()}><RefreshCw size={16}/>{c.refresh}</button></div><QR value={card.qr} size={218}/><span className="vp-code-label">{c.cardCode}</span><strong className="vp-code-value" dir="ltr">{card.code.slice(0,4)} {card.code.slice(4)}</strong><p>{c.viewHint}</p></section>:<section className="vp-panel vp-join"><h2>{c.join}</h2><p>{c.joinIntro}</p>{missing&&<Notice error>{c.cardMissing}</Notice>}<button className="vp-btn primary" disabled={!available||busy||loading} onClick={join}>{busy?c.loading:c.join}<ArrowUpRight size={18}/></button></section>}
 {card&&secret.current&&<CustomerNotifications slug={slug} secret={secret.current} available={available}/>}
 {storageError&&<Notice error>{c.storageFailed}</Notice>}<p className="vp-storage-note">{c.storage}</p>
 </>}
 </main><footer>{c.publicHome}</footer></div>;
}
export default function Customer(){const {slug}=useParams();return <CustomerPage key={slug} slug={slug}/>;}
