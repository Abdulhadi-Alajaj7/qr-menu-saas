import {useEffect,useRef,useState} from 'react';
import {m} from 'motion/react';
import {RefreshCw,X,AlertCircle,Inbox,CheckCircle2,Copy} from 'lucide-react';
import {useLocale} from '../design-system/locale.jsx';
import {useAnimation} from '../design-system/motion.jsx';
import {api} from '../auth/client.js';
import {adminCopy} from './strings.js';
export function useAdmin(){const l=useLocale();return {...l,c:adminCopy[l.locale]};}
export function useResource(path,params={},revision=0){
 const [state,setState]=useState({loading:true,data:null,error:null});
 const key=JSON.stringify(params);
 useEffect(()=>{
  const ctrl=new AbortController();setState(s=>({...s,loading:true,error:null}));
  api.get(path,{params:JSON.parse(key),signal:ctrl.signal}).then(({data})=>{if(!ctrl.signal.aborted)setState({loading:false,data,error:null});}).catch(e=>{if(!ctrl.signal.aborted)setState({loading:false,data:null,error:e});});
  return()=>ctrl.abort();
 },[path,key,revision]);
 return state;
}
export function errorText(e,c){const status=e?.response?.status,code=e?.response?.data?.error?.code;return code==='PHONE_IN_USE'?c.duplicate:status===409?c.conflict:status===403?c.denied:status===400?c.invalid:c.failed+' '+c.review;}
export function fmtDate(v,locale){return v?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(v)):'—';}
export function factor(currency){return 10**new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;}
export function money(v,currency,locale){if(v==null)return '—';return new Intl.NumberFormat(locale,{style:'currency',currency}).format(v/factor(currency));}
export function localDate(v){if(!v)return '';const d=new Date(v);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
export function Heading({title,subtitle,children}){return <div className="va-heading"><div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div>{children&&<div className="va-heading-actions">{children}</div>}</div>;}
export function Panel({children,className=''}){const {reveal}=useAnimation();return <m.section {...reveal(.04)} className={'va-panel '+className}>{children}</m.section>;}
export function Button({children,variant='primary',className='',...props}){const {press}=useAnimation();return <m.button {...press} type="button" className={'va-btn va-'+variant+' '+className} {...props}>{children}</m.button>;}
export function Field({label,children,...props}){return <label className="va-field"><span>{label}</span>{children??<input {...props}/>}</label>;}
export function Check({label,...props}){return <label className="va-check"><input type="checkbox" {...props}/><span>{label}</span></label>;}
export function Feedback({message,error=false}){return message?<div className={'va-feedback '+(error?'error':'success')} role={error?'alert':'status'}>{error?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{message}</span></div>:null;}
export function State({resource,refresh,children}){const {c}=useAdmin();if(resource.loading&&!resource.data)return <div className="va-skeleton" role="status" aria-label={c.loading}><span/><span/><span/></div>;if(resource.error)return <Panel><Feedback error message={errorText(resource.error,c)}/><Button variant="secondary" onClick={refresh}><RefreshCw size={16}/>{c.refresh}</Button></Panel>;return children;}
export function Empty({title,children}){return <div className="va-empty"><div><Inbox size={28}/></div><h3>{title}</h3>{children}</div>;}
export function Status({merchant}){const {c}=useAdmin();const status=merchant.accountStatus==='inactive'?'suspended':merchant.status;return <span className={'va-pill '+status}><i/>{c[status]??status}</span>;}
export function Pages({p,onPage}){const {c,locale}=useAdmin();if(!p)return null;return <div className="va-pagination"><span>{new Intl.NumberFormat(locale).format(p.total)} {c.records}</span><div><Button variant="secondary" disabled={p.page<=1} onClick={()=>onPage(p.page-1)}>{c.prev}</Button><span>{p.page} / {Math.max(1,p.totalPages)}</span><Button variant="secondary" disabled={p.page>=p.totalPages} onClick={()=>onPage(p.page+1)}>{c.next}</Button></div></div>;}
export function Modal({title,children,onClose,busy=false}){const ref=useRef(null),{c}=useAdmin();useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close();},[]);return <dialog ref={ref} className="va-dialog" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}><div className="va-dialog-head"><h2>{title}</h2><button className="va-icon-button" aria-label={c.close} disabled={busy} onClick={onClose}><X/></button></div><div className="va-dialog-body">{children}</div></dialog>;}
export function Credentials({value,onClose}){const {c}=useAdmin();const [copied,setCopied]=useState(false);if(!value)return null;return <div className="va-credentials"><h3>{c.credentials}</h3><p>{c.tempWarning}</p><dl><div><dt>{c.phone}</dt><dd dir="ltr">+{value.phone}</dd></div><div><dt>{c.temporary}</dt><dd dir="ltr"><code>{value.password}</code></dd></div></dl><div className="va-inline"><Button variant="secondary" onClick={async()=>{try{await navigator.clipboard.writeText('+'+value.phone+'\n'+value.password);setCopied(true);}catch{setCopied(false);}}}><Copy size={16}/>{copied?c.copied:c.copy}</Button><Button onClick={onClose}>{c.close}</Button></div></div>;}
