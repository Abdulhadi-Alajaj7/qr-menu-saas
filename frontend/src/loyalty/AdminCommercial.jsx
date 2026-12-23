import {useEffect,useState} from 'react';
import {api} from '../auth/client.js';
import {useCommercial} from './public.jsx';
import {commercialCopy} from './copy.js';

const terms=['monthly','semiannual','annual'];
const initialMerchant={name:'',businessName:'',phone:'',locale:'ar',verified:false,reminderConsent:false};
const factor=currency=>10**new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;
const minor=(v,currency)=>v===''?null:Math.round(Number(v)*factor(currency));
const major=(v,currency)=>v==null?'':String(v/factor(currency));
// datetime-local means local browser time. Store an ISO UTC instant.
function localDate(value){if(!value)return '';const d=new Date(value);return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
function defaults(data){return {contactPhone:data.contactPhone,plans:data.plans.map(p=>({...p,price:major(p.priceMinor,p.currency),enabled:!!p.offer,offerPrice:major(p.offer?.priceMinor,p.currency),start:localDate(p.offer?.start),end:localDate(p.offer?.end)}))};}
function FormInput({label,...props}){return <label>{label}<input {...props}/></label>;}
function PlanEditor({plan:p,change,c}){
 return <article className="commercial-form-card"><h3>{c[p.term]}</h3>
  <FormInput label={c.price} type="number" step={1/factor(p.currency)} min="0" value={p.price} onChange={e=>change({price:e.target.value})}/>
  <label>{c.currency}<select value={p.currency} onChange={e=>change({currency:e.target.value})}>{['USD','TRY','SYP','EUR','SAR','JOD','EGP'].map(v=><option key={v}>{v}</option>)}</select></label>
  <label className="commercial-check"><input type="checkbox" checked={p.enabled} onChange={e=>change({enabled:e.target.checked})}/>{c.enableOffer}</label>
  {p.enabled&&<><FormInput label={c.offerPrice} type="number" step={1/factor(p.currency)} min="0" required value={p.offerPrice} onChange={e=>change({offerPrice:e.target.value})}/><FormInput label={c.start} type="datetime-local" required value={p.start} onChange={e=>change({start:e.target.value})}/><FormInput label={c.end} type="datetime-local" required value={p.end} onChange={e=>change({end:e.target.value})}/></>}
 </article>;
}
function MerchantRow({m,onRefresh,c,locale}){
 const [term,setTerm]=useState('monthly'),[busy,setBusy]=useState(false),[error,setError]=useState(false),[confirm,setConfirm]=useState(false);
 async function extend(e){e.preventDefault();if(!confirm||busy)return;setBusy(true);setError(false);setConfirm(false);try{await api.patch('/loyalty/admin/merchants/'+m.id+'/term',{term,expectedPeriodEnd:m.periodEnd});onRefresh();}catch{setError(true);}finally{setBusy(false);}}
 return <article className="commercial-merchant"><div><h3>{m.businessName}</h3><p>{m.name} · <span dir="ltr">+{m.phone}</span></p><p>{c[m.term]} · {c[m.status]} · {c.ends}: {new Date(m.periodEnd).toLocaleString(locale)}</p><small>{c.notices}: {Object.entries(m.notices??{}).map(([k,v])=>k+': '+v.state).join(' · ')||'—'}</small></div>
 <form onSubmit={extend}><label>{c.term}<select value={term} onChange={e=>{setTerm(e.target.value);setConfirm(false);}}>{terms.map(t=><option value={t} key={t}>{c[t]}</option>)}</select></label><label className="commercial-check"><input type="checkbox" checked={confirm} onChange={e=>setConfirm(e.target.checked)}/>{c.confirm}</label><button className="button button--secondary" disabled={!confirm||busy} type="submit">{c.extend}</button>{error&&<p role="alert">{c.failed}</p>}</form></article>;
}
export default function AdminCommercial(){
 const {c,locale}=useCommercial(),[settings,setSettings]=useState(null),[draft,setDraft]=useState(initialMerchant),[records,setRecords]=useState(null),[page,setPage]=useState(1),[revision,setRevision]=useState(0),[error,setError]=useState(false),[notice,setNotice]=useState(''),[temporary,setTemporary]=useState(null),[saving,setSaving]=useState(false),[creating,setCreating]=useState(false);
 const refresh=()=>setRevision(x=>x+1);
 useEffect(()=>{const ctrl=new AbortController();api.get('/loyalty/admin/settings',{signal:ctrl.signal}).then(({data})=>{if(!ctrl.signal.aborted)setSettings(defaults(data));}).catch(()=>{if(!ctrl.signal.aborted)setError(true);});return()=>ctrl.abort();},[]);
 useEffect(()=>{const ctrl=new AbortController();api.get('/loyalty/admin/merchants',{params:{page},signal:ctrl.signal}).then(({data})=>{if(!ctrl.signal.aborted)setRecords(data);}).catch(()=>{if(!ctrl.signal.aborted)setError(true);});return()=>ctrl.abort();},[page,revision]);
 async function save(e){e.preventDefault();if(saving)return;setSaving(true);setNotice('');try{const plans=settings.plans.map(p=>({term:p.term,currency:p.currency,priceMinor:minor(p.price,p.currency),offer:p.enabled?{priceMinor:minor(p.offerPrice,p.currency),start:new Date(p.start).toISOString(),end:new Date(p.end).toISOString()}:null}));const {data}=await api.put('/loyalty/admin/settings',{contactPhone:settings.contactPhone,plans});setSettings(defaults(data));setNotice(c.saved);}catch{setNotice(c.failed);}finally{setSaving(false);}}
 async function create(e){e.preventDefault();if(creating)return;setCreating(true);setTemporary(null);setNotice('');try{const {data}=await api.post('/loyalty/admin/merchants',draft);setTemporary({password:data.temporaryPassword,phone:data.merchant.phone});setDraft(initialMerchant);setPage(1);refresh();}catch{setNotice(c.failed);}finally{setCreating(false);}}
 const change=(key,value)=>setDraft(d=>({...d,[key]:value}));
 return <section className="commercial-workspace"><h1>{c.settings}</h1>{error&&<p role="alert">{c.failed} <button onClick={()=>window.location.reload()}>↻</button></p>}{notice&&<p role="status" className="commercial-notice">{notice}</p>}
 {settings?<form className="commercial-panel" onSubmit={save}><h2>{c.plans}</h2><FormInput label={c.contact} type="tel" dir="ltr" required placeholder="+90…" value={settings.contactPhone} onChange={e=>setSettings(s=>({...s,contactPhone:e.target.value}))}/><div className="commercial-plans">{settings.plans.map((p,i)=><PlanEditor key={p.term} plan={p} c={c} change={patch=>setSettings(s=>({...s,plans:s.plans.map((v,j)=>j===i?{...v,...patch}:v)}))}/>)}</div><button className="button button--primary" type="submit" disabled={saving}>{c.save}</button></form>:<p>{c.loading}</p>}
 <form className="commercial-panel" onSubmit={create}><h2>{c.create}</h2><div className="commercial-grid"><FormInput label={c.name} required maxLength={120} value={draft.name} onChange={e=>change('name',e.target.value)}/><FormInput label={c.business} required maxLength={120} value={draft.businessName} onChange={e=>change('businessName',e.target.value)}/><FormInput label={c.phone} required type="tel" dir="ltr" value={draft.phone} onChange={e=>change('phone',e.target.value)}/><label>{c.language}<select value={draft.locale} onChange={e=>change('locale',e.target.value)}><option value="ar">العربية</option><option value="tr">Türkçe</option><option value="en">English</option></select></label></div><label className="commercial-check"><input type="checkbox" required checked={draft.verified} onChange={e=>change('verified',e.target.checked)}/>{c.verified}</label><label className="commercial-check"><input type="checkbox" checked={draft.reminderConsent} onChange={e=>change('reminderConsent',e.target.checked)}/>{c.consent}</label><button className="button button--primary" disabled={!draft.verified||creating} type="submit">{c.create}</button></form>
 {temporary&&<div className="commercial-notice" role="status"><strong>{c.temporary}</strong><p dir="ltr">+{temporary.phone} · <code>{temporary.password}</code></p><button className="button button--secondary" onClick={()=>setTemporary(null)}>OK</button></div>}
 <div className="commercial-panel"><h2>{c.merchant}</h2>{records?records.merchants.length?records.merchants.map(m=><MerchantRow key={m.id+':'+m.periodEnd} m={m} onRefresh={refresh} c={c} locale={locale}/>):<p>{c.none}</p>:<p>{c.loading}</p>}{records&&<div className="commercial-pagination"><button disabled={page===1} onClick={()=>setPage(p=>p-1)}>{c.prev}</button><span>{page}</span><button disabled={page*30>=records.total} onClick={()=>setPage(p=>p+1)}>{c.next}</button></div>}</div></section>;
}
export function commercialTitle(locale){return commercialCopy[locale].settings;}
