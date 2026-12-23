import {useEffect,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {Search,Plus,RefreshCw,ArrowUpRight,UserRound,Phone,ShieldCheck,MessageCircle,KeyRound,CreditCard,CalendarDays,MoreHorizontal} from 'lucide-react';
import {api} from '../auth/client.js';
import {waLink} from '../loyalty/public.jsx';
import {useAdmin,useResource,Heading,Panel,Button,Field,Check,Feedback,State,Empty,Status,Pages,Modal,Credentials,fmtDate,localDate,factor,errorText} from './ui.jsx';
const blank={name:'',businessName:'',phone:'',locale:'ar',verified:false,reminderConsent:false};
const terms=['monthly','semiannual','annual'],currencies=['USD','TRY','SYP','EUR','SAR','JOD','EGP'];
function ProfileFields({draft,setDraft,c,editing=false,oldPhone}){
 const update=(k,v)=>setDraft(d=>({...d,[k]:v}));
 const changed=editing&&draft.phone.replace(/[\s()+-]/g,'')!==oldPhone;
 return <><div className="va-form-grid"><Field label={c.name} required maxLength={120} value={draft.name} onChange={e=>update('name',e.target.value)}/><Field label={c.business} required maxLength={120} value={draft.businessName} onChange={e=>update('businessName',e.target.value)}/><Field label={c.phone} type="tel" required dir="ltr" maxLength={24} placeholder="+90…" value={draft.phone} onChange={e=>{setDraft(d=>({...d,phone:e.target.value,verified:false,reminderConsent:false}));}}/><Field label={c.language}><select value={draft.locale} onChange={e=>update('locale',e.target.value)}><option value="ar">العربية</option><option value="tr">Türkçe</option><option value="en">English</option></select></Field></div>{(!editing||changed)&&<><Check label={c.verified} required checked={draft.verified} onChange={e=>update('verified',e.target.checked)}/>{changed&&<p className="va-muted">{c.phoneChange}</p>}</>}<Check label={c.consent} checked={draft.reminderConsent} onChange={e=>update('reminderConsent',e.target.checked)}/></>;
}
function CreateMerchant({close,done}){
 const {c,locale}=useAdmin(),[draft,setDraft]=useState({...blank,locale}),[busy,setBusy]=useState(false),[error,setError]=useState(null),[cred,setCred]=useState(null);
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError(null);try{const {data}=await api.post('/loyalty/admin/merchants',draft);setCred({phone:data.merchant.phone,password:data.temporaryPassword});done();}catch(e){setError(e);}finally{setBusy(false);}}
 return <Modal title={c.createTitle} onClose={close} busy={busy}>{cred?<Credentials value={cred} onClose={close}/>:<form className="va-form" onSubmit={submit}><p className="va-muted">{c.trialHelp}</p><ProfileFields draft={draft} setDraft={setDraft} c={c}/><Feedback error message={error&&errorText(error,c)}/><div className="va-inline"><Button type="submit" disabled={busy||!draft.verified}><Plus size={18}/>{busy?c.saving:c.create}</Button><Button variant="secondary" onClick={close}>{c.close}</Button></div></form>}</Modal>;
}
function DetailForm({m,action,done,onCancel,onBusy}){
 const {c}=useAdmin(),[draft,setDraft]=useState({...blank,name:m.name,businessName:m.businessName,phone:m.phone,locale:m.locale,reminderConsent:m.reminderConsent}),[reason,setReason]=useState(''),[term,setTerm]=useState(m.term==='trial'?'monthly':m.term),[amount,setAmount]=useState(''),[currency,setCurrency]=useState('USD'),[end,setEnd]=useState(localDate(m.periodEnd)),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(null),[credential,setCredential]=useState(null);
 const title={profile:c.edit,term:c.activate,correct:c.correct,end:c.endNow,status:m.accountStatus==='inactive'?c.reactivate:c.suspend,password:c.resetPassword}[action];
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);onBusy(true);setError(null);let payload={revision:m.revision,reason:reason.trim()};
  try{
   if(action==='profile')payload={...payload,...draft};
   if(action==='term')payload={...payload,term,amountMinor:Math.round(Number(amount)*factor(currency)),currency,confirmed};
   if(action==='correct')payload={...payload,term,periodEnd:new Date(end).toISOString()};
   if(action==='status')payload={...payload,status:m.accountStatus==='inactive'?'active':'inactive'};
   const {data}=await api[action==='password'?'post':'patch']('/loyalty/admin/merchants/'+m.id+'/'+action,payload);
   if(data.temporaryPassword){setCredential({phone:data.merchant.phone,password:data.temporaryPassword});done(data.merchant,true);}
   else done(data.merchant,false);
  }catch(e){setError(e);}finally{setBusy(false);onBusy(false);}
 }
 if(credential)return <Credentials value={credential} onClose={onCancel}/>;
 return <form className="va-form va-action-form" onSubmit={submit}><h3>{title}</h3>
 {action==='profile'&&<ProfileFields draft={draft} setDraft={setDraft} c={c} editing oldPhone={m.phone}/>}
 {action==='term'&&<><div className="va-form-grid"><Field label={c.term}><select value={term} onChange={e=>setTerm(e.target.value)}>{terms.map(t=><option key={t} value={t}>{c[t]}</option>)}</select></Field><Field label={c.currency}><select value={currency} onChange={e=>setCurrency(e.target.value)}>{currencies.map(v=><option key={v}>{v}</option>)}</select></Field><Field label={c.amount} required type="number" min={1/factor(currency)} step={1/factor(currency)} value={amount} onChange={e=>setAmount(e.target.value)}/></div><Check label={c.received} required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/></>}
 {action==='correct'&&<><p className="va-muted">{c.correctHelp}</p><div className="va-form-grid"><Field label={c.term}><select value={term} onChange={e=>setTerm(e.target.value)}>{['trial',...terms].map(t=><option value={t} key={t}>{c[t]}</option>)}</select></Field><Field label={c.expiryDate} type="datetime-local" required value={end} onChange={e=>setEnd(e.target.value)}/></div></>}
 {action==='password'&&<p className="va-muted">{c.resetHelp}</p>}
 {['end','status','password','correct'].includes(action)&&<Check label={c.confirmAction} required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>}
 <Field label={c.reason}><textarea value={reason} onChange={e=>setReason(e.target.value)} required minLength={3} maxLength={240} rows={2} placeholder={c.reasonHint}/></Field>
 <Feedback error message={error&&errorText(error,c)}/><div className="va-inline"><Button type="submit" disabled={busy||reason.trim().length<3}>{busy?c.saving:c.save}</Button><Button variant="secondary" disabled={busy} onClick={onCancel}>{c.close}</Button></div>
 </form>;
}
function MerchantDetail({id,close,changed}){
 const {c,locale}=useAdmin(),[rev,setRev]=useState(0),r=useResource('/loyalty/admin/merchants/'+id,{},rev),[m,setM]=useState(null),[action,setAction]=useState(null),[notice,setNotice]=useState(''),[operating,setOperating]=useState(false);const data=r.data?.merchant;
 useEffect(()=>{if(data)setM(data);},[data]);
 function done(updated,secret){setM(updated);setNotice(c.saved);if(!secret)setAction(null);changed();}
 return <Modal title={c.merchantDetail} onClose={close} busy={operating}><State resource={r} refresh={()=>setRev(n=>n+1)}>{m&&<><div className="va-detail-banner"><span className="va-avatar large">{m.businessName.slice(0,2).toUpperCase()}</span><div><h2>{m.businessName}</h2><p>{m.name} · <span dir="ltr">+{m.phone}</span></p></div><Status merchant={m}/></div><div className="va-detail-grid"><div><span>{c.term}</span><b>{c[m.term]}</b></div><div><span>{c.ends}</span><b>{fmtDate(m.periodEnd,locale)}</b></div><div><span>{c.verification}</span><b><ShieldCheck size={16}/>{fmtDate(m.phoneVerifiedAt,locale)}</b></div><div><span>{c.reminders}</span><b>{m.reminderConsent?c.enabled:c.disabled}</b></div></div><Feedback message={notice}/>
 {!action?<div className="va-actions-grid">{[['profile',UserRound,c.edit],['term',CreditCard,c.activate],['correct',CalendarDays,c.correct],['password',KeyRound,c.resetPassword],['status',ShieldCheck,m.accountStatus==='inactive'?c.reactivate:c.suspend],['end',ClockIcon,c.endNow]].map(([key,Icon,label])=><Button key={key} variant={['end','status'].includes(key)?'danger':'secondary'} onClick={()=>{setAction(key);setNotice('');}}><Icon size={17}/>{label}</Button>)}</div>:<DetailForm key={action} m={m} action={action} done={done} onCancel={()=>setAction(null)} onBusy={setOperating}/>}</>}</State></Modal>;
}
const ClockIcon=CalendarDays;
export default function Merchants(){
 const {c,locale}=useAdmin(),[params,setParams]=useSearchParams(),[input,setInput]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[sort,setSort]=useState('recent'),[page,setPage]=useState(1),[rev,setRev]=useState(0),r=useResource('/loyalty/admin/merchants',{page,search,status,sort},rev),refresh=()=>setRev(x=>x+1);
 const close=()=>setParams({}),isCreate=params.get('create')==='1',selected=params.get('merchant');
 return <><Heading title={c.merchants} subtitle={c.trialHelp}><Button variant="secondary" onClick={refresh}><RefreshCw size={17}/>{c.refresh}</Button><Button onClick={()=>setParams({create:'1'})}><Plus size={19}/>{c.createTitle}</Button></Heading>
 <Panel><form className="va-filters" onSubmit={e=>{e.preventDefault();setPage(1);setSearch(input.trim());}}><label className="va-search"><Search size={19}/><input aria-label={c.search} placeholder={c.search} value={input} maxLength={80} onChange={e=>setInput(e.target.value)}/></label><Field label={c.status}><select value={status} onChange={e=>{setPage(1);setStatus(e.target.value);}}>{[['',c.all],['trial',c.trial],['active',c.active],['expired',c.expired],['suspended',c.suspended],['due',c.due]].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></Field><Field label={c.sort}><select value={sort} onChange={e=>{setPage(1);setSort(e.target.value);}}><option value="recent">{c.newest}</option><option value="expiry">{c.expiry}</option></select></Field><Button type="submit" variant="secondary">{c.searchButton}</Button><Button variant="ghost" onClick={()=>{setInput('');setSearch('');setStatus('');setSort('recent');setPage(1);}}>{c.clear}</Button></form>
 <State resource={r} refresh={refresh}>{r.data&&<>{r.data.merchants.length?<div className="va-table-wrap"><table className="va-table"><thead><tr><th>{c.business}</th><th>{c.status}</th><th>{c.term}</th><th>{c.ends}</th><th>{c.action}</th></tr></thead><tbody>{r.data.merchants.map(m=><tr key={m.id}><td><div className="va-identity"><span className="va-avatar">{m.businessName.slice(0,2).toUpperCase()}</span><div><strong>{m.businessName}</strong><small>{m.name} · <span dir="ltr">+{m.phone}</span></small></div></div></td><td><Status merchant={m}/></td><td>{c[m.term]}</td><td>{fmtDate(m.periodEnd,locale)}</td><td><Button variant="secondary" onClick={()=>setParams({merchant:m.id})}>{c.details}<ArrowUpRight size={15}/></Button></td></tr>)}</tbody></table></div>:<Empty title={c.none}><p>{c.emptyHelp}</p></Empty>}<Pages p={r.data.pagination} onPage={setPage}/></>}</State></Panel>
 {isCreate&&<CreateMerchant close={close} done={refresh}/>}
 {selected&&/^[a-f0-9]{24}$/i.test(selected)&&<MerchantDetail key={selected} id={selected} close={close} changed={refresh}/>}</>;
}
