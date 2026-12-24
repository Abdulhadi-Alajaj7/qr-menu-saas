import {useEffect,useRef,useState} from 'react';
import {useParams,Link} from 'react-router-dom';
import {Gift,RefreshCw,Check,ArrowUpRight,ShieldCheck,KeyRound} from 'lucide-react';
import axios from 'axios';
import {CustomerNotifications} from '../marketing/CustomerNotifications.jsx';
import {LanguageControl} from '../auth/AuthPages.jsx';
import {useProgram,Notice,QR,CardArt,message,CopyButton} from './ui.jsx';
const publicApi=axios.create({baseURL:'/api/v1/program/public',timeout:10000});
import {recoveryCopy} from './recoveryCopy.js';
const pendingKey=slug=>'vefa-restore-v1.'+slug;
const formatKey=v=>v.match(/.{1,4}/g)?.join('-')??v;
const normalizeKey=v=>v.trim().toLowerCase().replace(/[\s-]/g,'');
function savedPending(slug){try{const p=JSON.parse(localStorage.getItem(pendingKey(slug)));return /^[a-f0-9]{64}$/.test(p?.secret??'')&&/^[a-f0-9]{32}$/.test(p?.nextRecoveryKey??'')&&/^[a-f0-9]{32}$/.test(p?.recoveryKey??'')?p:null;}catch{return null;}}
const key=slug=>'vefa-card-v1.'+slug;
function getSecret(slug){try{const v=localStorage.getItem(key(slug));return /^[a-f0-9]{64}$/.test(v??'')?v:null;}catch{return null;}}
function newSecret(bytes=32){return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
function CustomerPage({slug}){
 const {c,locale}=useProgram(),rc=recoveryCopy[locale]??recoveryCopy.en,[program,setProgram]=useState(null),[available,setAvailable]=useState(false),[card,setCard]=useState(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(null),[storageError,setStorageError]=useState(false),[missing,setMissing]=useState(false);
 const [showRestore,setShowRestore]=useState(false),[recoveryInput,setRecoveryInput]=useState(''),[shownKey,setShownKey]=useState(null),[recoveryNote,setRecoveryNote]=useState(null),[restored,setRestored]=useState(false),[pending,setPending]=useState(()=>savedPending(slug));
 const proposedKey=useRef(null);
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
  if(joining.current||pending)return;joining.current=true;setBusy(true);setError(null);const job=++request.current;
  try{
   if(!secret.current){secret.current=newSecret();try{localStorage.setItem(key(slug),secret.current);}catch{setStorageError(true);}}
   const {data}=await publicApi.post('/'+slug+'/card',{secret:secret.current,create:true});if(live.current&&job===request.current){accept(data);setMissing(false);}
  }catch(e){if(live.current&&job===request.current)setError(message(e,c));}finally{joining.current=false;if(live.current)setBusy(false);}
 }
 async function createRecovery(){
  if(joining.current||!secret.current)return;
  if(card.recoveryConfigured&&!proposedKey.current&&!window.confirm(rc.confirm))return;
  joining.current=true;setBusy(true);setRecoveryNote(null);const job=++request.current;
  try{
   const recoveryKey=proposedKey.current??newSecret(16);proposedKey.current=recoveryKey;
   const {data}=await publicApi.post('/'+slug+'/recovery/key',{secret:secret.current,recoveryKey});
   if(live.current&&request.current===job){accept(data);setShownKey(recoveryKey);setRestored(false);proposedKey.current=null;}
  }catch(e){if(live.current)setRecoveryNote({text:message(e,c),error:true});}
  finally{joining.current=false;if(live.current)setBusy(false);}
 }
 async function restore(e){
  e?.preventDefault();if(joining.current)return;
  const recoveryKey=normalizeKey(recoveryInput);
  if(!pending&&!/^[a-f0-9]{32}$/.test(recoveryKey)){setRecoveryNote({text:rc.invalid,error:true});return;}
  const attempt=pending??{recoveryKey,secret:newSecret(),nextRecoveryKey:newSecret(16)};
  // Persist the transfer before the API call so a lost response/reload cannot
  // strand the customer between old and new browser credentials.
  try{localStorage.setItem(pendingKey(slug),JSON.stringify(attempt));}catch{setRecoveryNote({text:rc.storage,error:true});return;}
  setPending(attempt);joining.current=true;setBusy(true);setRecoveryNote(null);setError(null);++request.current;
  try{
   const {data}=await publicApi.post('/'+slug+'/recovery/restore',attempt);
   if(!data.card)throw Error('Invalid restore response');
   localStorage.setItem(key(slug),attempt.secret);localStorage.removeItem(pendingKey(slug));
   if(live.current){secret.current=attempt.secret;accept(data);setMissing(false);setPending(null);setRecoveryInput('');setShowRestore(false);setRestored(true);setShownKey(attempt.nextRecoveryKey);}
  }catch(err){
   if(!live.current)return;
   if(err.response?.status===404||err.response?.status===400){
    try{localStorage.removeItem(pendingKey(slug));}catch{}setPending(null);setRecoveryNote({text:err.response.status===404?rc.notFound:rc.invalid,error:true});
   }else setRecoveryNote({text:rc.retry,error:true});
  }finally{joining.current=false;if(live.current)setBusy(false);}
 }
 return <div className="vp-customer"><header><Link to="/" className="vp-brand"><Gift size={23}/> <b dir="ltr">Vefa<span>.</span></b></Link><LanguageControl/></header><main className="vp-customer-main">
 {loading&&!program?<div className="vp-panel vp-state" role="status">{c.loading}</div>:!program?<div className="vp-panel vp-state"><Notice error>{error??c.cardMissing}</Notice><button className="vp-btn secondary" onClick={()=>load()}>{c.retry}</button></div>:<>
 <div className="vp-customer-intro"><span>{program.logo?<img src={program.logo} alt=""/>:<Gift size={30}/>}</span><h1>{program.name}</h1><p>{c.customerWelcome}</p></div>
 <CardArt program={program} card={card}/>
 {!available&&<Notice error>{c.customerPaused}</Notice>}
 <Notice error>{error}</Notice>
 {card?<section className="vp-panel vp-customer-code"><div className="vp-section-head"><h2>{c.customerCard}</h2><button className="vp-btn secondary" disabled={loading||busy} onClick={()=>load()}><RefreshCw size={16}/>{c.refresh}</button></div><QR value={card.qr} size={218}/><span className="vp-code-label">{c.cardCode}</span><strong className="vp-code-value" dir="ltr">{card.code.slice(0,4)} {card.code.slice(4)}</strong><p>{c.viewHint}</p></section>:<section className="vp-panel vp-join"><h2>{c.join}</h2><p>{c.joinIntro}</p>{missing&&<Notice error>{c.cardMissing}</Notice>}<button className="vp-btn primary" disabled={!available||busy||loading||Boolean(pending)} onClick={join}>{busy?c.loading:c.join}<ArrowUpRight size={18}/></button></section>}
 {card&&!pending&&<section className="vp-panel vp-recovery"><div className="vp-section-head"><h2><ShieldCheck size={22}/>{rc.title}</h2>{card.recoveryConfigured&&!shownKey&&<span className="vp-recovery-tag"><Check size={14}/>{rc.configured}</span>}</div><p>{rc.intro}</p>
 {shownKey?<div className="vp-recovery-key"><strong>{restored?rc.restored:rc.ready}</strong><code dir="ltr">{formatKey(shownKey)}</code><p>{rc.warning}</p>{restored&&<p>{rc.replaced}</p>}<div className="vp-actions"><CopyButton value={formatKey(shownKey)} label={rc.save}/><button className="vp-btn primary" onClick={()=>{setShownKey(null);setRestored(false);}}>{rc.done}</button></div></div>:<button className="vp-btn secondary" disabled={busy||loading} onClick={createRecovery}><KeyRound size={17}/>{card.recoveryConfigured?rc.replace:rc.create}</button>}
 <Notice error={recoveryNote?.error}>{recoveryNote?.text}</Notice></section>}
 {(!card||pending)&&<section className="vp-panel vp-recovery"><h2><KeyRound size={21}/>{rc.restore}</h2><p>{rc.restoreIntro}</p>{pending?<><Notice error>{rc.retry}</Notice><button className="vp-btn primary" disabled={busy} onClick={restore}>{rc.resume}</button></>:showRestore?<form className="vp-form" onSubmit={restore}><label>{rc.label}<input type="password" dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={60} value={recoveryInput} onChange={e=>setRecoveryInput(e.target.value)}/></label><button className="vp-btn primary" disabled={busy||loading||!recoveryInput}>{rc.submit}</button><small>{rc.noCode}</small></form>:<button className="vp-btn secondary" disabled={busy} onClick={()=>setShowRestore(true)}>{rc.restore}</button>}<Notice error={recoveryNote?.error}>{recoveryNote?.text}</Notice></section>}
 {card&&secret.current&&!pending&&<CustomerNotifications key={secret.current} slug={slug} secret={secret.current} available={available}/>}
 {storageError&&<Notice error>{c.storageFailed}</Notice>}<p className="vp-storage-note">{c.storage}</p>
 </>}
 </main><footer>{c.publicHome}</footer></div>;
}
export default function Customer(){const {slug}=useParams();return <CustomerPage key={slug} slug={slug}/>;}
