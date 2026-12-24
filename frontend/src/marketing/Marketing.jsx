import {useRef,useState} from 'react';
import {Bell,Send,Clock,Users,MapPin,RefreshCw,Wallet,CheckCircle2} from 'lucide-react';
import {api} from '../auth/client.js';
import {useLocale} from '../design-system/locale.jsx';
import {useProgram,useResource,Head,Loading,Notice,formatDate} from '../program/ui.jsx';
import {marketingCopy} from './copy.js';
import './marketing.css';
const kinds=['all','one_left','ready','inactive'];
const counts=['accepted','failed','attempted','skipped'];
function uuid(){const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const s=Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');return s.slice(0,8)+'-'+s.slice(8,12)+'-'+s.slice(12,16)+'-'+s.slice(16,20)+'-'+s.slice(20);}
function errorMessage(e,c,base){return e?.response?.data?.error?.code==='CAMPAIGN_LIMIT'?c.limitError:e?.response?.data?.error?.code==='PUSH_NOT_CONFIGURED'?c.notConfigured:e?.response?.data?.error?.code==='CONCURRENT_CHANGE'?base.stale:e?.response?.status===400?base.invalid:c.error;}
function Metric({label,value,Icon}){return <div className="vp-metric"><span><Icon size={22}/></span><small>{label}</small><strong>{value}</strong></div>;}
function NotificationPreview({title,body,c,shop}){return <div className="vm-preview"><div className="vm-phone"><div className="vm-phone-top"><span>9:41</span><span>● ● ▰</span></div><div className="vm-notification"><div><Bell size={16}/><strong>{shop||'Vefa'}</strong><small>{c.now}</small></div><b>{title||c.exampleTitle}</b><p>{body||c.exampleBody}</p></div></div><span>{c.preview}</span></div>;}
function CampaignComposer({data,reload}){
 const {locale}=useLocale(),c=marketingCopy[locale],{c:base}=useProgram(),[title,setTitle]=useState(''),[body,setBody]=useState(''),[audience,setAudience]=useState('all'),[days,setDays]=useState(10),[schedule,setSchedule]=useState('now'),[date,setDate]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[note,setNote]=useState(null),request=useRef(null);
 function edit(set,value){set(value);setConfirmed(false);request.current=null;}
 async function submit(e){e.preventDefault();if(busy||!confirmed)return;setBusy(true);setNote(null);try{
  request.current??=uuid();
  const scheduledAt=schedule==='later'?new Date(date).toISOString():null;
  await api.post('/marketing/owner/campaigns',{title,body,audience,days:Number(days),scheduledAt,confirmed:true,requestId:request.current});
  request.current=null;setTitle('');setBody('');setConfirmed(false);setNote({text:c.queuedSuccess});reload();
 }catch(e){setNote({text:errorMessage(e,c,base),error:true});}finally{setBusy(false);}}
 return <section className="vp-panel vm-composer"><div className="vm-section-heading"><span className="vp-event-icon"><Send size={21}/></span><div><h2>{c.newCampaign}</h2><p>{c.limits}</p></div></div><div className="vm-compose-grid"><form className="vp-form" onSubmit={submit}>
 <label>{c.title}<input required maxLength={80} value={title} onChange={e=>edit(setTitle,e.target.value)}/><small>{title.length}/80</small></label>
 <label>{c.body}<textarea required maxLength={220} rows={4} value={body} onChange={e=>edit(setBody,e.target.value)}/><small>{body.length}/220</small></label>
 <label>{c.audience}<select value={audience} onChange={e=>edit(setAudience,e.target.value)}>{kinds.map(k=><option key={k} value={k}>{c[k]}</option>)}</select></label>
 {audience==='inactive'&&<label>{c.days}<input required type="number" min={1} max={90} value={days} onChange={e=>edit(setDays,e.target.value)}/></label>}
 <label>{c.schedule}<select value={schedule} onChange={e=>edit(setSchedule,e.target.value)}><option value="now">{c.now}</option><option value="later">{c.later}</option></select></label>
 {schedule==='later'&&<label>{c.schedule}<input required type="datetime-local" value={date} onChange={e=>edit(setDate,e.target.value)}/><small>{c.localTime}</small></label>}
 <label className="vp-checkbox"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>{c.confirm}</label>
 <Notice error={note?.error}>{note?.text}</Notice><button className="vp-btn primary" disabled={busy||!confirmed||!title.trim()||!body.trim()||!data.pushConfigured||!data.programEnabled}><Send size={17}/>{busy?c.processing:c.send}</button>
 </form><NotificationPreview title={title} body={body} c={c}/></div></section>;
}
function SettingsForm({data}){
 const {locale}=useLocale(),c=marketingCopy[locale],{c:base}=useProgram(),[settings,setSettings]=useState(data.settings),[loc,setLoc]=useState(data.settings.location??{latitude:'',longitude:'',label:''}),[busy,setBusy]=useState(false),[note,setNote]=useState(null);
 function changeRule(index,key,value){setSettings(s=>({...s,rules:s.rules.map((r,i)=>i===index?{...r,[key]:value}:r)}));}
 function setCoordinate(key,value){setLoc(l=>({...l,[key]:value}));}
 async function save(e){e.preventDefault();setBusy(true);setNote(null);try{
  const hasLocation=loc.latitude!==''||loc.longitude!==''||loc.label!==''||Boolean(loc.nearbyText);
  if(hasLocation&&(loc.latitude===''||loc.longitude===''||!loc.label.trim()))throw Error('location');
  const location=hasLocation?{latitude:Number(loc.latitude),longitude:Number(loc.longitude),label:loc.label,...(loc.nearbyText?.trim()?{nearbyText:loc.nearbyText.trim()}:{})}:null;
  const {data}=await api.put('/marketing/owner/settings',{...settings,location,rules:settings.rules.map(r=>({...r,days:Number(r.days)}))});
  setSettings(data.settings);setLoc(data.settings.location??{latitude:'',longitude:'',label:''});setNote({text:c.saveSuccess});
 }catch(e){setNote({text:errorMessage(e,c,base),error:true});}finally{setBusy(false);}}
 function getLocation(){if(!navigator.geolocation){setNote({text:c.locationError,error:true});return;}navigator.geolocation.getCurrentPosition(p=>{setLoc(l=>({...l,latitude:Number(p.coords.latitude.toFixed(6)),longitude:Number(p.coords.longitude.toFixed(6))}));setNote({text:c.savedLocation});},()=>setNote({text:c.locationError,error:true}),{enableHighAccuracy:true,timeout:12000,maximumAge:0});}
 return <form className="vp-panel vp-form vm-settings" onSubmit={save}><div className="vm-section-heading"><span className="vp-event-icon"><Clock size={21}/></span><div><h2>{c.rules}</h2><p>{c.rulesIntro}</p></div></div>
 <div className="vm-rule-grid">{settings.rules.map((r,i)=><div className="vm-rule" key={r.kind}><div className="vm-rule-head"><strong>{c[r.kind]}</strong><label className="vp-checkbox"><input type="checkbox" checked={r.enabled} onChange={e=>changeRule(i,'enabled',e.target.checked)}/>{c.enabled}</label></div><label>{c.title}<input required maxLength={80} value={r.title} onChange={e=>changeRule(i,'title',e.target.value)}/></label><label>{c.body}<textarea required maxLength={220} rows={3} value={r.body} onChange={e=>changeRule(i,'body',e.target.value)}/></label>{r.kind==='inactive'&&<label>{c.days}<input required type="number" min={1} max={90} value={r.days} onChange={e=>changeRule(i,'days',e.target.value)}/></label>}</div>)}</div>
 <label>{c.timezone}<input required maxLength={80} value={settings.timezone} onChange={e=>setSettings(s=>({...s,timezone:e.target.value}))} placeholder="Europe/Istanbul" dir="ltr"/></label>
 <div className="vm-section-heading"><span className="vp-event-icon"><MapPin size={22}/></span><div><h2>{c.location}</h2><p>{c.locationIntro}</p></div></div>
 <div className="vm-location"><div className="vp-form-row"><label>{c.latitude}<input inputMode="decimal" type="number" min={-90} max={90} step="any" value={loc.latitude} onChange={e=>setCoordinate('latitude',e.target.value)}/></label><label>{c.longitude}<input inputMode="decimal" type="number" min={-180} max={180} step="any" value={loc.longitude} onChange={e=>setCoordinate('longitude',e.target.value)}/></label></div><label>{c.label}<input maxLength={100} value={loc.label} onChange={e=>setCoordinate('label',e.target.value)}/></label><label>{c.nearbyText}<input maxLength={160} value={loc.nearbyText??''} onChange={e=>setCoordinate('nearbyText',e.target.value)}/><small>{c.nearbyHint}</small></label><div className="vp-actions"><button type="button" className="vp-btn secondary" onClick={getLocation}><MapPin size={17}/>{c.useLocation}</button><button type="button" className="vp-btn secondary" onClick={()=>setLoc({latitude:'',longitude:'',label:''})}>{c.clearLocation}</button></div></div>
 <Notice error={note?.error}>{note?.text}</Notice><button className="vp-btn primary" disabled={busy}>{c.saveRules}</button>
 </form>;
}
function CampaignHistory({campaigns,reload}){
 const {locale}=useLocale(),c=marketingCopy[locale],{c:base}=useProgram(),[busy,setBusy]=useState(false),[note,setNote]=useState(null);
 return <section className="vp-panel"><div className="vp-section-head"><h2>{c.history}</h2><button className="vp-btn secondary" onClick={reload}><RefreshCw size={16}/>{base.refresh}</button></div><Notice error={note?.error}>{note?.text}</Notice>{campaigns.length?<div className="vm-history">{campaigns.map(item=><article key={item.id}><div className="vm-campaign-head"><span className="vm-status" data-state={item.state}>{c[item.state]}</span><time>{formatDate(item.scheduledAt,locale)}</time></div><h3>{item.title}</h3><p>{item.body}</p><small>{c[item.audience]}{item.audience==='inactive'?' · '+item.days:''}</small><div className="vm-counts">{counts.map(k=><div key={k}><strong>{item.counts[k]??0}</strong><span>{c[k]}</span></div>)}</div>{['queued','sending'].includes(item.state)&&<button disabled={busy} className="vp-btn secondary" onClick={async()=>{if(!window.confirm(c.cancelConfirm))return;setBusy(true);try{await api.post('/marketing/owner/campaigns/'+item.id+'/cancel',{});setNote({text:c.cancelSuccess});reload();}catch(e){setNote({text:errorMessage(e,c,base),error:true});}finally{setBusy(false);}}}>{c.cancel}</button>}</article>)}</div>:<p className="vp-empty">{c.noCampaigns}</p>}</section>;
}
function WalletStatus({data}){
 const {locale}=useLocale(),c=marketingCopy[locale],stats=data.walletStats??{};
 return <section className="vp-panel vm-wallet-panel"><div className="vm-section-heading"><span className="vp-event-icon"><Wallet size={22}/></span><div><h2>{c.walletPanel}</h2><p>{c.walletIntro}</p></div></div>
 <div className={'vm-state '+(data.settings.location?'on':'off')}><MapPin size={20}/><strong>{data.settings.location?c.locationSet:c.locationMissing}</strong></div>
 <div className="vm-wallet-grid">{['apple','google'].map(k=>{
  const configured=data.wallet?.[k]==='configured',v=stats[k]??{};
  return <article className="vm-wallet-provider" key={k}><div className="vm-provider-heading"><Wallet size={23}/><h3>{c[k]}</h3></div>
   <span className={'vm-provider-state '+(configured?'on':'off')}>{configured?(k==='apple'?c.appleConfigured:c.walletConfigured):c.setupRequired}</span>
   <p>{k==='apple'?c.appleProximity:c.googleProximity}</p>
   <div className="vm-wallet-numbers"><div><strong>{v.ready??0}</strong><span>{k==='apple'?c.appleIssued:c.googleReady}</span></div><div><strong>{v.pending??0}</strong><span>{c.walletUpdates}</span></div>{k==='apple'&&<><div><strong>{v.devices??0}</strong><span>{c.registeredDevices}</span></div><div><strong>{v.pendingDevices??0}</strong><span>{c.pendingRefresh}</span></div></>}</div>
  </article>;
 })}</div><p className="vm-wallet-note">{c.walletNote}</p></section>;
}
export default function Marketing(){
 const {locale}=useLocale(),c=marketingCopy[locale],{c:base}=useProgram(),r=useResource('/marketing/owner'),[tab,setTab]=useState('campaign');
 return <><Head title={c.marketing} description={c.intro} actions={<button className="vp-btn secondary" onClick={r.reload}><RefreshCw size={16}/>{base.refresh}</button>}/><Loading resource={r}>{data=><>
 <div className="vm-top"><div className={'vm-state '+(data.pushConfigured?'on':'off')}><Bell size={22}/><strong>{data.pushConfigured?c.configured:c.notConfigured}</strong></div>{!data.programEnabled&&<Notice error>{c.programPaused}</Notice>}</div>
 <div className="vm-metrics"><Metric Icon={Users} label={c.subscribers} value={data.subscribers}/><Metric Icon={CheckCircle2} label={c.accepted} value={data.campaigns.reduce((n,x)=>n+x.counts.accepted,0)}/><Metric Icon={Clock} label={c.automaticStats} value={data.automatic.accepted??0}/></div>
 <div className="vm-tabs" role="group" aria-label={c.marketing}><button className={tab==='campaign'?'active':''} onClick={()=>setTab('campaign')}><Send size={18}/>{c.newCampaign}</button><button className={tab==='settings'?'active':''} onClick={()=>setTab('settings')}><Clock size={18}/>{c.rules}</button><button className={tab==='wallet'?'active':''} onClick={()=>{setTab('wallet');r.reload();}}><Wallet size={18}/>{c.wallet}</button></div>
 {tab==='campaign'?<><CampaignComposer data={data} reload={r.reload}/><CampaignHistory campaigns={data.campaigns} reload={r.reload}/></>:tab==='settings'?<SettingsForm data={data}/>:<WalletStatus data={data}/>}
 </>}</Loading></>;
}
