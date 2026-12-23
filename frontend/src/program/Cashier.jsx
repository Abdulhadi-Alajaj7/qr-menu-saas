import {useEffect,useRef,useState} from 'react';
import {Camera,ScanLine,Check,Gift,ArrowRight,RefreshCw,Keyboard,LockKeyhole} from 'lucide-react';
import {Link} from 'react-router-dom';
import {api,logout} from '../auth/client.js';
import {LanguageControl,RequireRole} from '../auth/AuthPages.jsx';
import {Head,Notice,Loading,useResource,useProgram,message,CardArt} from './ui.jsx';

function uuid(){
 if(crypto.randomUUID)return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const s=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);
}
function CameraScanner({onResult,onClose}){
 const {c}=useProgram(),video=useRef(null),callback=useRef(onResult),[error,setError]=useState(false);callback.current=onResult;
 useEffect(()=>{
  let cancelled=false,controls,done=false;
  (async()=>{try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('camera');
   const {BrowserQRCodeReader}=await import('@zxing/browser');if(cancelled)return;
   const reader=new BrowserQRCodeReader();
   controls=await reader.decodeFromConstraints({audio:false,video:{facingMode:{ideal:'environment'}}},video.current,(result,_error,scanner)=>{
    if(cancelled||done||!result)return;
    const value=result.getText();
    if(!/^vefa:card:[a-zA-Z0-9_-]{22}$/.test(value))return;
    done=true;scanner?.stop();callback.current(value);
   });
   if(cancelled||done)controls.stop();
  }catch{if(!cancelled)setError(true);}})();
  return()=>{cancelled=true;controls?.stop();const stream=video.current?.srcObject;stream?.getTracks?.().forEach(t=>t.stop());};
 },[]);
 return <div className="vp-camera"><p>{c.cameraIntro}</p>{error?<Notice error>{c.cameraError}</Notice>:<div className="vp-video"><video ref={video} muted autoPlay playsInline/><div className="vp-scan-reticle"/></div>}<button className="vp-btn secondary" onClick={onClose}>{c.stop}</button></div>;
}
function Checkout({status}){
 const {c}=useProgram(),[input,setInput]=useState(''),[camera,setCamera]=useState(false),[card,setCard]=useState(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState(null),[confirmation,setConfirmation]=useState(null),[pending,setPending]=useState(null),[receipt,setReceipt]=useState(null);
 const inflight=useRef(false);
 async function lookup(value){
  if(inflight.current)return;inflight.current=true;setBusy(true);setNotice(null);setCamera(false);setCard(null);setReceipt(null);setPending(null);setConfirmation(null);
  try{const {data}=await api.post('/program/cashier/lookup',{value});setCard(data.card);}catch(e){setNotice({text:message(e,c),error:true});}finally{inflight.current=false;setBusy(false);}
 }
 async function operate(intent){
  if(inflight.current)return;inflight.current=true;setBusy(true);setNotice(null);setPending(intent);setConfirmation(null);
  try{const {data}=await api.post('/program/cashier/cards/'+card.id+'/operate',intent);setCard(data.card);setReceipt(data.event);setPending(null);}
  catch(e){setNotice({text:message(e,c),error:true});if(e.response&&e.response.status<500&&e.response.status!==429){setPending(null);setCard(null);}}
  finally{inflight.current=false;setBusy(false);}
 }
 function next(){setInput('');setCard(null);setReceipt(null);setNotice(null);setPending(null);setConfirmation(null);}
 if(!status.available)return <div className="vp-panel vp-state"><LockKeyhole size={32}/><Notice error>{c.unavailable}</Notice><p>{c.staffLocked}</p></div>;
 return <div className="vp-checkout-grid"><section className="vp-panel vp-checkout"><h2>{c.cashierIntro}</h2>{!card&&!receipt&&<><button className="vp-scan-button" disabled={busy} onClick={()=>setCamera(v=>!v)}><span><Camera size={34}/></span><strong>{camera?c.stop:c.scan}</strong><ScanLine size={23}/></button>{camera&&<CameraScanner onResult={lookup} onClose={()=>setCamera(false)}/>}<div className="vp-or"><span/>{c.or}<span/></div><form className="vp-form" onSubmit={e=>{e.preventDefault();lookup(input);}}><label><Keyboard size={16}/>{c.manual}<input className="vp-manual" dir="ltr" inputMode="numeric" autoComplete="off" value={input} onChange={e=>setInput(e.target.value.replace(/[^0-9]/g,'').slice(0,8))} maxLength={8} placeholder="00000000" required pattern="[0-9]{8}"/><small>{c.codeHint}</small></label><button className="vp-btn primary" disabled={busy||input.length!==8}>{c.lookup}</button></form></>}
 {card&&<><div className="vp-found"><Check size={20}/>{c.cardFound} <strong dir="ltr">{card.code}</strong></div><CardArt program={status.program} card={card}/>{receipt?<div className="vp-receipt" role="status"><div><Check size={32}/></div><h2>{receipt.kind==='redeem'?c.redeemSuccess:c.stampSuccess}</h2><p>{c.receipt}</p><button className="vp-btn primary" onClick={next}>{c.nextCard}<ArrowRight size={18}/></button></div>:pending?<><button className="vp-btn primary" disabled={busy} onClick={()=>operate(pending)}>{c.retryOperation}</button></>:confirmation?<div className="vp-confirm"><p>{confirmation==='redeem'?c.redeemConfirm:c.confirmStamp}</p><div className="vp-actions"><button className="vp-btn primary" disabled={busy} onClick={()=>operate({kind:confirmation,revision:card.revision,requestId:uuid()})}>{c.confirm}</button><button className="vp-btn secondary" onClick={()=>setConfirmation(null)}>{c.cancel}</button></div></div>:<div className="vp-actions"><button className="vp-btn primary" disabled={busy} onClick={()=>setConfirmation(card.ready?'redeem':'stamp')}>{card.ready?<Gift size={20}/>:<Check size={20}/>}{card.ready?c.redeem:c.stamp}</button><button className="vp-btn secondary" disabled={busy} onClick={next}>{c.nextCard}</button></div>}</>}
 <Notice error={notice?.error}>{notice?.text}</Notice>{busy&&<p role="status">{c.loading}</p>}</section><aside className="vp-panel vp-checkout-aside"><div className="vp-event-icon"><Gift size={26}/></div><h2>{status.businessName}</h2><p>{status.program.name}</p><strong>{status.program.target} · {status.program.reward}</strong><p className="vp-muted">{c.viewHint}</p></aside></div>;
}
function ChangePassword({onDone}){
 const {c}=useProgram(),[currentPassword,setCurrent]=useState(''),[newPassword,setNew]=useState(''),[busy,setBusy]=useState(false),[note,setNote]=useState(null);
 return <form className="vp-panel vp-form" onSubmit={async e=>{e.preventDefault();setBusy(true);setNote(null);try{await api.post('/program/cashier/password',{currentPassword,newPassword});setCurrent('');setNew('');onDone();}catch(err){setNote(message(err,c));}finally{setBusy(false);}}}><h2>{c.changePassword}</h2><label>{c.currentPassword}<input required type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrent(e.target.value)}/></label><label>{c.newPassword}<input required minLength={15} maxLength={128} type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNew(e.target.value)}/></label><Notice error>{note}</Notice><button className="vp-btn primary" disabled={busy}>{c.save}</button></form>;
}
export function CashierScreen({employee=false}){
 const {c}=useProgram(),r=useResource('/program/cashier/status'),[password,setPassword]=useState(false);
 return <><Head title={c.cashier} description={c.cashierIntro} actions={<><button className="vp-btn secondary" onClick={r.reload}><RefreshCw size={16}/>{c.refresh}</button>{employee&&<button className="vp-btn secondary" onClick={()=>setPassword(v=>!v)}>{c.changePassword}</button>}</>}/><Loading resource={r}>{status=>status.mustChangePassword||password?<>{status.mustChangePassword&&<Notice error>{c.passwordRequired}</Notice>}{employee?<ChangePassword onDone={()=>{setPassword(false);r.reload();}}/>:<Link to="/dashboard/account" className="vp-btn primary">{c.changePassword}</Link>}</>:<Checkout status={status}/>}</Loading></>;
}
export function CashierWorkspace(){const {c}=useProgram(),[error,setError]=useState(false);return <RequireRole role="cashier"><div className="vp-cashier-shell"><header className="vp-cashier-header"><Link to="/" className="vp-brand"><Gift size={23}/> <b dir="ltr">Vefa<span>.</span></b></Link><div className="vp-actions"><LanguageControl/><button className="vp-btn secondary" onClick={()=>logout().catch(()=>setError(true))}>{c.logout}</button></div></header><main className="vp-content"><Notice error>{error?c.error:null}</Notice><CashierScreen employee/></main></div></RequireRole>;}
