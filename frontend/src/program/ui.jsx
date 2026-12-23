import {useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {Check,Gift,RefreshCw,AlertCircle,Copy} from 'lucide-react';
import {useLocale} from '../design-system/locale.jsx';
import {programCopy} from './copy.js';
import {api} from '../auth/client.js';
export function useProgram(){const l=useLocale();return {...l,c:programCopy[l.locale]};}
const errors={LOYALTY_UNAVAILABLE:'unavailable',PASSWORD_REQUIRED:'passwordRequired',CONCURRENT_CHANGE:'stale',STALE_CARD:'stale',CARD_NOT_FOUND:'notFound',REWARD_NOT_READY:'notReady',REWARD_READY:'alreadyReady',EMAIL_IN_USE:'emailUsed',VALIDATION_ERROR:'invalid'};
export function message(error,c){return c[errors[error?.response?.data?.error?.code]??(error?.response?.status===429?'limit':'error')];}
export function useResource(path){
 const [state,setState]=useState({data:null,error:null,loading:true}),[version,setVersion]=useState(0);
 useEffect(()=>{const ctrl=new AbortController();setState({data:null,error:null,loading:true});
 api.get(path,{signal:ctrl.signal}).then(({data})=>{if(!ctrl.signal.aborted)setState({data,error:null,loading:false});}).catch(error=>{if(!ctrl.signal.aborted)setState({data:null,error,loading:false});});return()=>ctrl.abort();},[path,version]);
 return {...state,reload:()=>setVersion(v=>v+1)};
}
export function Notice({children,error=false}){return children?<div className={'vp-notice '+(error?'error':'')} role={error?'alert':'status'}>{error?<AlertCircle size={18}/>:<Check size={18}/>}<span>{children}</span></div>:null;}
export function Loading({resource,children}){const {c}=useProgram();if(resource.loading)return <div className="vp-panel vp-state" role="status"><span className="vp-spin"/>{c.loading}</div>;if(resource.error)return <div className="vp-panel vp-state"><Notice error>{message(resource.error,c)}</Notice><button className="vp-btn secondary" onClick={resource.reload}><RefreshCw size={17}/>{c.retry}</button></div>;return children(resource.data);}
export function Head({title,description,actions}){return <div className="vp-heading"><div><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="vp-actions">{actions}</div>}</div>;}
export function formatDate(value,locale){return value?new Date(value).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'}):'—';}
export function CardArt({program,card,preview=false}){
 const {c}=useProgram(),target=card?.target??program.target??6,stamps=card?.stamps??(preview?Math.min(3,target):0),color=/^#[0-9a-f]{6}$/i.test(program.color)?program.color:'#183a30';
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 const ink=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.37?'#172d26':'#ffffff';
 return <div className="vp-card-art" style={{'--card-color':color,'--card-ink':ink}}><div className="vp-card-brand"><div>{program.logo?<img src={program.logo} alt=""/>:<Gift size={28}/>}</div><div><small>{c.customerCard}</small><strong>{program.name||c.brandExample}</strong></div></div><h2>{card?.reward||program.reward||c.rewardExample}</h2><div className="vp-stamps" aria-label={stamps+' / '+target+' '+c.progress}>{Array.from({length:target},(_,i)=><span key={i} className={i<stamps?'filled':''}>{i<stamps?<Check size={19}/>:i===target-1?<Gift size={17}/>:<span>{i+1}</span>}</span>)}</div><div className="vp-card-foot"><span>{stamps===target?c.rewardReady:(target-stamps)+' '+c.remaining}</span><strong dir="ltr">{stamps} / {target}</strong></div></div>;
}
export function QR({value,size=240}){
 const [src,setSrc]=useState('');useEffect(()=>{let active=true;setSrc('');if(value)QRCode.toDataURL(value,{width:size*2,margin:3,errorCorrectionLevel:'M'}).then(data=>{if(active)setSrc(data);}).catch(()=>{});return()=>{active=false;};},[value,size]);
 return src?<img className="vp-qr" src={src} alt="QR" width={size} height={size}/>:<div className="vp-qr-placeholder" style={{width:size,height:size}}/>;
}
export async function downloadQR(value){const data=await QRCode.toDataURL(value,{width:1000,margin:4,errorCorrectionLevel:'M'});const a=document.createElement('a');a.href=data;a.download='vefa-shop-qr.png';a.click();}
export function CopyButton({value,label}){const {c}=useProgram(),[notice,setNotice]=useState('');return <><button className="vp-btn secondary" onClick={async()=>{try{await navigator.clipboard.writeText(value);setNotice(c.copySuccess);}catch{setNotice(c.copyFailed);}}}><Copy size={16}/>{label??c.copy}</button>{notice&&<small role="status">{notice}</small>}</>;}
export function Events({items}){const {c,locale}=useProgram();return !items.length?<p className="vp-empty">{c.none}</p>:<div className="vp-list">{items.map(e=><article key={e.id}><span className={'vp-event-icon '+e.kind}>{e.kind==='redeem'?<Gift size={20}/>:<Check size={20}/>}</span><div><strong>{e.kind==='stamp'?c.stampEvent:c.redeemEvent}</strong><small>{e.actorName} • <span dir="ltr">{e.code}</span></small></div><time>{formatDate(e.createdAt,locale)}</time></article>)}</div>;}
export function PageNav({pagination,onPage}){const {c}=useProgram();return <div className="vp-page-nav"><button className="vp-btn secondary" disabled={pagination.page===1} onClick={()=>onPage(pagination.page-1)}>{c.prev}</button><span>{c.page} {pagination.page} / {pagination.totalPages} · {c.total} {pagination.total}</span><button className="vp-btn secondary" disabled={pagination.page>=pagination.totalPages} onClick={()=>onPage(pagination.page+1)}>{c.next}</button></div>;}
