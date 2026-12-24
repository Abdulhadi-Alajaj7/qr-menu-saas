import {useState} from 'react';
export { default as Reminders } from './Reminders.jsx';
import {RefreshCw,MessageCircle,ShieldCheck,History,Clock3,ArrowUpRight} from 'lucide-react';
import {Link} from 'react-router-dom';
import {useAdmin,useResource,Heading,Panel,Button,Field,State,Empty,Status,Pages,fmtDate,money} from './ui.jsx';
const actions=['merchant_created','merchant_edited','merchant_suspended','merchant_reactivated','password_reset','subscription_activated','subscription_corrected','subscription_ended','settings_updated','admin_password_changed','reminder_settings_updated'];
export function Audit(){
 const {c,locale}=useAdmin(),[page,setPage]=useState(1),[action,setAction]=useState(''),[rev,setRev]=useState(0),r=useResource('/loyalty/admin/audit',{page,action},rev),refresh=()=>setRev(x=>x+1);
 return <><Heading title={c.audit} subtitle={c.auditIntro}><Button variant="secondary" onClick={refresh}><RefreshCw size={17}/>{c.refresh}</Button></Heading><Panel><div className="va-filter-row"><Field label={c.action}><select value={action} onChange={e=>{setAction(e.target.value);setPage(1);}}><option value="">{c.all}</option>{actions.map(x=><option key={x} value={x}>{c[x]}</option>)}</select></Field></div><State resource={r} refresh={refresh}>{r.data&&<>{r.data.events.length?<div className="va-audit-list">{r.data.events.map(e=><article key={e.id}><div className="va-audit-icon"><History size={19}/></div><div><strong>{c[e.action]??e.action}</strong><p>{e.targetLabel} · {e.reason}</p><small>{c.actor}: <span dir="ltr">{e.actorId}</span></small>{e.detail?.amountMinor!=null&&<p>{c.actual}: {money(e.detail.amountMinor,e.detail.currency,locale)}</p>}</div><div className="va-audit-time"><time>{fmtDate(e.createdAt,locale)}</time>{e.targetId&&<Link to={'/admin/merchants?merchant='+e.targetId}>{c.details}<ArrowUpRight size={15}/></Link>}</div></article>)}</div>:<Empty title={c.auditEmpty}/>}<Pages p={r.data.pagination} onPage={setPage}/></>}</State></Panel></>;
}
