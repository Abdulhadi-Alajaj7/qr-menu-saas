import AdminCommercial, {commercialTitle} from '../loyalty/AdminCommercial.jsx';
import {useEffect,useId,useRef,useState} from 'react';
import {useSelector} from 'react-redux';
import {Link,NavLink,Navigate,useLocation,useSearchParams,matchPath} from 'react-router-dom';
import {m} from 'motion/react';
import {LayoutDashboard,Users,Store,History,ShieldCheck,LogOut,ArrowLeft,ArrowRight,CreditCard,ShieldAlert,Search,RefreshCw,CheckCircle2,Info,ClipboardList} from 'lucide-react';
import {Brand,LanguageControl,RequireRole} from '../auth/AuthPages.jsx';
import {authCopy} from '../auth/copy.js';
import {logout} from '../auth/client.js';
import {selectAuth} from '../auth/store.js';
import {useLocale} from '../design-system/locale.jsx';
import {useAnimation} from '../design-system/motion.jsx';
import {Button,Skeleton,Status,Toast} from '../design-system/primitives.jsx';
import {FormField,Modal} from '../owner/RestaurantDialog.jsx';
import {adminCopy} from './copy.js';
import {actions,isId,getOverview,getList,getDetail,mutationBody,changeRecord,requestError} from './data.js';
import '../owner/owner.css';
import './admin.css';

const initial={loading:true,data:null,error:null};
function useCopy(){const l=useLocale();return {...l,c:{...adminCopy[l.locale],commercial:commercialTitle(l.locale)},auth:authCopy[l.locale]};}
function date(value,locale){return value?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'—';}
function useResource(key,load){
 const [revision,setRevision]=useState(0),[result,setResult]=useState(null),stamp=key+':'+revision;
 useEffect(()=>{
  const ctrl=new AbortController();
  Promise.resolve().then(()=>load(ctrl.signal)).then(data=>{if(!ctrl.signal.aborted)setResult({stamp,data,loading:false,error:null});}).catch(err=>{if(!ctrl.signal.aborted)setResult({stamp,data:null,loading:false,error:requestError(err)});});
  return()=>ctrl.abort();
 },[stamp]); // key represents the complete request; a revision forces revalidation.
 return {...(result?.stamp===stamp?result:initial),refresh:()=>setRevision(n=>n+1)};
}
function ResourceState({resource,children}){
 const {c}=useCopy();
 return resource.loading?<div className="admin-loading" role="status" aria-label={c.loading}><Skeleton/><Skeleton/><Skeleton/><span>{c.loading}</span></div>:resource.error?<div className="owner-load-error"><p role="alert">{c[resource.error]}</p><Button variant="secondary" icon={RefreshCw} onClick={resource.refresh}>{c.refresh}</Button></div>:children;
}
function PageHeading({title,subtitle,refresh,loading,children}){
 const {c}=useCopy(),{reveal}=useAnimation();
 return <m.div className="owner-page-heading admin-heading" {...reveal()}><div><h1 dir="auto">{title}</h1>{subtitle&&<p>{subtitle}</p>}</div><div className="admin-heading-actions">{children}{refresh&&<Button variant="secondary" icon={RefreshCw} disabled={loading} onClick={refresh}>{c.refresh}</Button>}</div></m.div>;
}
function StatusChip({value}){const {c}=useCopy();return <Status tone={['active','normal'].includes(value)?'success':['inactive','suspended','expired'].includes(value)?'warning':'neutral'}>{c[value]}</Status>;}
function Overview({user}){
 const {c,locale}=useCopy(),{reveal,reduced}=useAnimation(),res=useResource('overview',getOverview),d=res.data,fmt=new Intl.NumberFormat(locale);
 return <>
  <PageHeading title={c.welcome+(locale==='ar'?'، ':', ')+user.name} subtitle={c.intro} refresh={res.refresh} loading={res.loading}/>
  <ResourceState resource={res}>{d&&<>
   <section className="admin-metrics" aria-label={c.overview}>
    {[[c.totalOwners,d.owners.total,Users,'/admin/owners'],[c.liveRestaurants,d.restaurants.total,Store,'/admin/restaurants'],[c.paidPlans,d.subscriptions.basicActive+d.subscriptions.proActive,CreditCard,'/admin/owners'],[c.restricted,d.restaurants.moderated,ShieldAlert,'/admin/restaurants?moderation=suspended']].map(([label,num,Icon,to],i)=><m.article className={'admin-metric'+(i===0?' primary':'')} {...reveal(.06+i*.07)} key={label}><span className="admin-icon"><Icon size={23} aria-hidden/></span><p>{label}</p><strong>{fmt.format(num)}</strong><Link to={to} aria-label={c.open+': '+label}>{c.open}<ArrowRight size={15} aria-hidden/></Link></m.article>)}
   </section>
   <div className="admin-overview-grid">
    {[[c.accountActivity,[[c.active,d.owners.active],[c.inactive,d.owners.inactive]],d.owners.total],[c.restaurantActivity,[[c.active,d.restaurants.active],[c.inactive,d.restaurants.inactive]],d.restaurants.total],[c.planActivity,[[c.basic,d.subscriptions.basicActive],[c.pro,d.subscriptions.proActive]],d.subscriptions.basicActive+d.subscriptions.proActive]].map(([label,rows,total],index)=><m.section className="admin-panel" {...reveal(.15+index*.07)} key={label}><h2>{label}</h2><div className="admin-bars">{rows.map(([label,value],i)=><div key={label}><div><span>{label}</span><strong>{fmt.format(value)}</strong></div><div className="admin-track" aria-hidden><m.span className={i?'secondary':''} style={{width:(total?value/total*100:0)+'%'}} initial={reduced?false:{scaleX:0}} animate={{scaleX:1}} transition={{duration:reduced?0:.7,delay:reduced?0:i*.09}}/></div></div>)}</div>
     {index===1&&<div className="admin-extra"><span>{c.markedPublished}</span><strong>{fmt.format(d.restaurants.markedPublished)}</strong><span>{c.archived}</span><strong>{fmt.format(d.restaurants.archived)}</strong><p>{c.publishedHelp}</p></div>}
    </m.section>)}
   </div>
  </>}</ResourceState>
 </>;
}
function Pagination({data,onPage}){
 const {c,locale}=useCopy(),p=data.pagination,f=new Intl.NumberFormat(locale);
 return <div className="admin-pagination"><span>{f.format(p.total)} {c.records}</span><div><Button variant="secondary" disabled={p.page<=1} onClick={()=>onPage(p.page-1)}>{c.prev}</Button><span>{c.page} {f.format(p.page)} / {f.format(Math.max(1,p.totalPages))}</span><Button variant="secondary" disabled={p.page>=p.totalPages} onClick={()=>onPage(p.page+1)}>{c.next}</Button></div></div>;
}
function FilterSelect({label,value,options,onChange}){
 const id=useId();
 return <div className="admin-filter"><label htmlFor={id}>{label}</label><select id={id} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></div>;
}
function RecordList({kind}){
 const {c,locale}=useCopy(),{reveal}=useAnimation(),[params,setParams]=useSearchParams(),ownerID=isId(params.get('ownerId'))?params.get('ownerId'):undefined,targetID=isId(params.get('targetId'))?params.get('targetId'):undefined;
 const [draft,setDraft]=useState(''),[search,setSearch]=useState(''),[status,setStatus]=useState(''),[moderation,setModeration]=useState(['normal','suspended'].includes(params.get('moderation'))?params.get('moderation'):''),[archived,setArchived]=useState('false'),[action,setAction]=useState(''),[page,setPage]=useState(1);
 const isAudit=kind==='audit',isOwner=kind==='owners',query={page,limit:12,...(!isAudit&&status?{status}:{}),...(!isAudit&&search?{search}:{}),...(kind==='restaurants'?{archived,...(moderation?{moderation}:{}),...(ownerID?{ownerId:ownerID}:{})}:{}),...(isAudit?{...(action?{action}:{}),...(targetID?{targetId:targetID}:{})}:{})};
 const resource=useResource(kind+JSON.stringify(query),signal=>getList(kind,query,signal));
 useEffect(()=>{const total=resource.data?.pagination.totalPages;if(total!==undefined&&page>Math.max(1,total))setPage(Math.max(1,total));},[resource.data,page]);
 function update(setter,value){setter(value);setPage(1);}
 function clear(){setDraft('');setSearch('');setStatus('');setModeration('');setArchived('false');setAction('');setPage(1);setParams({});}
 return <>
  <PageHeading title={c[kind]} refresh={resource.refresh} loading={resource.loading}/>
  <section className="admin-filters" aria-label={c.clear}>
   {!isAudit&&<form className="admin-search" onSubmit={e=>{e.preventDefault();update(setSearch,draft.trim());}}><label><span>{isOwner?c.search:c.restaurantSearch}</span><span className="admin-search-input"><Search size={19} aria-hidden/><input aria-label={isOwner?c.search:c.restaurantSearch} type="search" value={draft} maxLength={100} onChange={e=>setDraft(e.target.value)}/></span></label><Button type="submit" variant="secondary">{c.searchButton}</Button></form>}
   {!isAudit&&<FilterSelect label={c.status} value={status} options={['','active','inactive'].map(k=>[k,c[k||'all']])} onChange={v=>update(setStatus,v)}/>}
   {kind==='restaurants'&&<><FilterSelect label={c.moderation} value={moderation} options={['','normal','suspended'].map(k=>[k,c[k||'all']])} onChange={v=>update(setModeration,v)}/><FilterSelect label={c.scope} value={archived} options={[['false',c.live],['true',c.archived]]} onChange={v=>update(setArchived,v)}/></>}
   {isAudit&&<FilterSelect label={c.action} value={action} options={['',...actions].map(k=>[k,c[k||'all']])} onChange={v=>update(setAction,v)}/>}
   <Button variant="ghost" onClick={clear}>{c.clear}</Button>
   {(ownerID||targetID)&&<p className="admin-filtered">{ownerID?c.filteredOwner:c.filteredTarget}: <b dir="ltr">{ownerID||targetID}</b></p>}
  </section>
  <ResourceState resource={resource}>{resource.data&&<>
   {!resource.data.items.length?<div className="owner-empty"><div className="owner-empty-art"><Search size={34} aria-hidden/></div><h2>{c.empty}</h2><Button variant="secondary" onClick={clear}>{c.clear}</Button></div>:
    <div className={'admin-records'+(isAudit?' audit-records':'')}>{resource.data.items.map((record,index)=><m.article key={record.id} className="admin-record" {...reveal(Math.min(index,6)*.035)}>{isAudit?<AuditRecord event={record}/>:<RecordRow kind={kind} record={record}/>}</m.article>)}</div>}
   <Pagination data={resource.data} onPage={setPage}/>
  </>}</ResourceState>
 </>;
}
function RecordRow({kind,record:r}){
 const {c,locale}=useCopy(),Icon=kind==='owners'?Users:Store;
 return <><span className="admin-icon"><Icon size={23} aria-hidden/></span><div className="admin-record-identity"><h2 dir="auto">{r.name}</h2><p dir="ltr">{kind==='owners'?r.email:'/m/'+r.slug}</p></div>
  <div className="admin-record-meta"><StatusChip value={r.status}/>{kind==='owners'?<span className="admin-pill">{c[r.subscription.effectivePlanCode]}</span>:<><StatusChip value={r.platformSuspendedAt?'suspended':'normal'}/>{r.archivedAt&&<StatusChip value="archived"/>}</>}</div>
  <span className="admin-record-date" dir="auto">{date(r.createdAt,locale)}</span>
  <Link className="button button--secondary anchor-button" to={'/admin/'+kind+'/'+r.id}>{c.open}<ArrowRight size={17} aria-hidden/></Link></>;
}
function AuditValue({name,value}){
 const {c,locale}=useCopy();let rendered=value;
 if(value===null||value===undefined)rendered=c.notSet;
 else if(typeof value==='boolean')rendered=c[value?'yes':'no'];
 else if(['platformSuspendedAt','periodStart','periodEnd'].includes(name))rendered=date(value,locale);
 else if(Object.hasOwn(c,value))rendered=c[value];
 return <span dir="auto">{rendered}</span>;
}
function AuditRecord({event:e}){
 const {c,locale}=useCopy(),keys=[...new Set([...Object.keys(e.before),...Object.keys(e.after)])];
 return <div className="admin-audit-record">
  <div className="admin-audit-head"><span className="admin-icon"><History size={23} aria-hidden/></span><div><h2>{c[e.action]}</h2><time dateTime={e.createdAt}>{date(e.createdAt,locale)}</time></div></div>
  <p className="admin-audit-reason" dir="auto">{e.reason}</p>
  <dl><div><dt>{c.target}</dt><dd>{c[e.targetType]} · <b dir="ltr">{e.targetId}</b></dd></div><div><dt>{c.actor}</dt><dd dir="ltr">{e.actorId}</dd></div></dl>
  <details><summary>{c.changeDetails}</summary><div className="admin-change-table"><table><thead><tr><th scope="col">{c.action}</th><th scope="col">{c.before}</th><th scope="col">{c.after}</th></tr></thead><tbody>{keys.map(k=><tr key={k}><th scope="row">{c[k]}</th><td><AuditValue name={k} value={e.before[k]}/></td><td><AuditValue name={k} value={e.after[k]}/></td></tr>)}</tbody></table></div></details>
  <Link className="admin-inline-link" to={'/admin/'+(e.targetType==='restaurant'?'restaurants':'owners')+'/'+e.targetId}>{c.viewTarget}<ArrowRight size={16} aria-hidden/></Link>
 </div>;
}
function DetailFields({values}){
 return <dl className="admin-detail-fields">{values.map(([label,value,dir])=><div key={label}><dt>{label}</dt><dd dir={dir??'auto'}>{value}</dd></div>)}</dl>;
}
function ChangeDialog({type,record,onClose,onDone}){
 const {c}=useCopy(),initialStatus=record.status==='active'?'inactive':'active',suspended=!record.platformSuspendedAt;
 const [draft,setDraft]=useState({reason:'',status:initialStatus,suspended,planCode:record.subscription?.effectivePlanCode??'free',days:'30'}),[submitted,setSubmitted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(null),pending=useRef(false);
 const assignment=type==='assignment',ownerStatus=type==='ownerStatus';
 const title=assignment?c.assign:ownerStatus?c[initialStatus==='inactive'?'suspendOwner':'activateOwner']:c[suspended?'restrict':'restore'];
 const help=assignment?c.assignHelp:ownerStatus?c[initialStatus==='inactive'?'ownerSuspendHelp':'ownerActivateHelp']:c[suspended?'restrictHelp':'restoreHelp'];
 const reasonError=submitted&&(draft.reason.trim().length<3||draft.reason.trim().length>240)?c.reasonError:null;
 const daysError=submitted&&assignment&&draft.planCode!=='free'&&(!/^[1-9]\d*$/.test(draft.days)||Number(draft.days)>365)?c.daysError:null;
 function update(key,value){setDraft(d=>({...d,[key]:value}));setError(null);}
 async function submit(e){
  e.preventDefault();setSubmitted(true);if(pending.current||error==='uncertain')return;
  let payload;try{payload=mutationBody(type,draft);}catch{return;}
  pending.current=true;setBusy(true);setError(null);
  try{const result=await changeRecord(type,record.id,payload);onDone(result.changed?'done':'unchanged');}
  catch(err){setError(requestError(err,true));}
  finally{pending.current=false;setBusy(false);}
 }
 return <Modal compact title={title} icon={assignment?CreditCard:ShieldAlert} busy={busy} onClose={()=>onClose(error==='uncertain')}>
  <form className="admin-action-form" noValidate onSubmit={submit}>
   <div className="admin-target"><small>{c.targetLabel}</small><strong dir="auto">{record.name}</strong><span dir="ltr">{record.id}</span></div><p>{help}</p>
   {assignment&&<><FormField label={c.plan}>{props=><select {...props} disabled={busy||error==='uncertain'} value={draft.planCode} onChange={e=>update('planCode',e.target.value)}>{['free','basic','pro'].map(k=><option value={k} key={k}>{c[k]}</option>)}</select>}</FormField>
    {draft.planCode!=='free'&&<FormField label={c.days} error={daysError}>{props=><input {...props} type="number" inputMode="numeric" min={1} max={365} step={1} value={draft.days} disabled={busy||error==='uncertain'} onChange={e=>update('days',e.target.value)} required/>}</FormField>}</>}
   <FormField label={c.reason} hint={c.reasonHelp} error={reasonError}>{props=><textarea {...props} rows={3} maxLength={240} required disabled={busy||error==='uncertain'} value={draft.reason} onChange={e=>update('reason',e.target.value)}/>}</FormField>
   {error&&<p className="auth-alert" role="alert">{c[error]}</p>}
   <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={()=>onClose(error==='uncertain')}>{error==='uncertain'?c.closeRefresh:c.cancel}</Button><Button type="submit" loading={busy} disabled={error==='uncertain'} className={!assignment&&(ownerStatus?initialStatus==='inactive':suspended)?'owner-danger-button':undefined}>{c.confirm}</Button></div>
  </form>
 </Modal>;
}
function RecordDetail({kind,id}){
 const {c,locale,direction}=useCopy(),{reveal}=useAnimation(),res=useResource(kind+':'+id,signal=>getDetail(kind,id,signal)),isOwner=kind==='owners',r=res.data?.record,Arrow=direction==='rtl'?ArrowRight:ArrowLeft;
 const [dialog,setDialog]=useState(null),[toast,setToast]=useState(null);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),4200);return()=>clearTimeout(timer);},[toast]);
 function finish(key){setDialog(null);setToast(key);res.refresh();}
 return <>
  <Link className="admin-inline-link" to={'/admin/'+kind}><Arrow size={17} aria-hidden/>{c[isOwner?'backOwners':'backRestaurants']}</Link>
  <PageHeading title={r?.name??c[isOwner?'owner':'restaurant']} subtitle={r?(isOwner?r.email:'/m/'+r.slug):undefined} refresh={res.refresh} loading={res.loading}/>
  <ResourceState resource={res}>{r&&<>
   <div className="admin-detail-grid">
    <m.section className="admin-panel" {...reveal(.05)}><div className="admin-detail-head"><span className="admin-icon">{isOwner?<Users size={23} aria-hidden/>:<Store size={23} aria-hidden/>}</span><StatusChip value={r.status}/>{!isOwner&&<StatusChip value={r.platformSuspendedAt?'suspended':'normal'}/>}</div><h2>{c[isOwner?'owner':'restaurant']}</h2>
     <DetailFields values={isOwner?[[c.id,r.id,'ltr'],[c.email,r.email,'ltr'],[c.registered,date(r.createdAt,locale)],[c.restaurantCount,new Intl.NumberFormat(locale).format(res.data.restaurantCount)]]:[[c.id,r.id,'ltr'],[c.owner,<Link className="admin-inline-link" to={'/admin/owners/'+r.ownerId}>{r.ownerId}</Link>,'ltr'],[c.registered,date(r.createdAt,locale)],[c.markedPublished,date(r.publishedAt,locale)],[c.platformSuspendedAt,date(r.platformSuspendedAt,locale)],[c.archived,date(r.archivedAt,locale)]]}/>
     {!isOwner&&r.archivedAt?<p className="admin-note">{c.archivedHelp}</p>:<Button variant="secondary" icon={ShieldAlert} onClick={()=>setDialog(isOwner?'ownerStatus':'moderation')}>{isOwner?c[r.status==='active'?'suspendOwner':'activateOwner']:c[r.platformSuspendedAt?'restore':'restrict']}</Button>}
    </m.section>
    {isOwner?<m.section className="admin-panel" {...reveal(.13)}><div className="admin-detail-head"><span className="admin-icon"><CreditCard size={23} aria-hidden/></span><StatusChip value={r.subscription.status}/></div><h2>{c.subscription}</h2><DetailFields values={[[c.effective,c[r.subscription.effectivePlanCode]],[c.assigned,c[r.subscription.planCode]],[c.source,c[r.subscription.activationSource]],[c.starts,date(r.subscription.periodStart,locale)],[c.ends,date(r.subscription.periodEnd,locale)],[c.cancelAtEnd,c[r.subscription.cancelAtPeriodEnd?'yes':'no']]]}/><Button icon={CreditCard} onClick={()=>setDialog('assignment')}>{c.assign}</Button></m.section>:<m.section className="admin-panel" {...reveal(.13)}><span className="admin-icon"><Info size={23} aria-hidden/></span><h2>{c.moderation}</h2><p>{c.publishedHelp}</p><p>{r.platformSuspendedAt?c.restoreHelp:c.restrictHelp}</p><Link className="button button--secondary anchor-button" to={'/admin/owners/'+r.ownerId}>{c.owner}</Link></m.section>}
   </div>
   <div className="admin-detail-actions">{isOwner&&<Link className="button button--secondary anchor-button" to={'/admin/restaurants?ownerId='+r.id}><Store size={17} aria-hidden/>{c.viewRestaurants}</Link>}<Link className="button button--secondary anchor-button" to={'/admin/audit?targetId='+r.id}><History size={17} aria-hidden/>{c.viewAudit}</Link></div>
  </>}</ResourceState>
  {dialog&&r&&<ChangeDialog key={dialog} type={dialog} record={r} onClose={refresh=>{setDialog(null);if(refresh)res.refresh();}} onDone={finish}/>}
  <Toast message={toast?{text:c[toast],tone:'success'}:null} onDismiss={()=>setToast(null)}/>
 </>;
}
function AdminShell({user}){
 const {c,auth,direction}=useCopy(),{press}=useAnimation(),loc=useLocation(),path=loc.pathname,ownerMatch=matchPath('/admin/owners/:id',path),restaurantMatch=matchPath('/admin/restaurants/:id',path),kind=ownerMatch?'owners':restaurantMatch?'restaurants':path==='/admin'||path==='/admin/'?'overview':path==='/admin/owners'?'owners':path==='/admin/restaurants'?'restaurants':path==='/admin/audit'?'audit':path==='/admin/commercial'?'commercial':null;
 const [signingOut,setSigningOut]=useState(false),[error,setError]=useState(false),busy=useRef(false),main=useRef(null),previous=useRef(path);
 const items=[['overview','/admin',LayoutDashboard],['commercial','/admin/commercial',CreditCard],['owners','/admin/owners',Users],['restaurants','/admin/restaurants',Store],['audit','/admin/audit',History]],Arrow=direction==='rtl'?ArrowLeft:ArrowRight;
 useEffect(()=>{if(kind)document.title='Vefa · '+c[kind];if(previous.current!==path){main.current?.focus();previous.current=path;}},[kind,c,path]);
 async function signOut(){if(busy.current)return;busy.current=true;setSigningOut(true);setError(false);try{await logout();}catch{setError(true);}finally{busy.current=false;setSigningOut(false);}}
 if(!kind)return <Navigate to="/admin" replace/>;
 return <div className="owner-layout admin-layout">
  <a className="skip-link" href="#admin-main">{c.skip}</a>
  <aside className="owner-sidebar"><div className="owner-sidebar-brand"><Brand/><p>{c.panel}</p></div><nav className="owner-navigation" aria-label={c.nav}>{items.map(([key,to,Icon])=><m.div {...press} key={key}><NavLink to={to} end={key==='overview'} className={({isActive})=>'owner-nav-link'+(isActive?' current':'')}><Icon size={20} aria-hidden/><span>{c[key]}</span></NavLink></m.div>)}</nav>
   <div className="owner-sidebar-profile"><span className="owner-avatar"><ShieldCheck size={21} aria-hidden/></span><div><strong>{user.name}</strong><span>{user.email}</span><small>{c.admin}</small></div></div>
  </aside>
  <div className="owner-body">
   <header className="owner-topbar"><div className="owner-mobile-brand"><Brand/></div><div className="owner-breadcrumb"><span>{c.panel}</span><Arrow size={15} aria-hidden/><strong>{c[kind]}</strong></div><div className="owner-header-actions"><LanguageControl/><Button variant="secondary" icon={LogOut} loading={signingOut} onClick={signOut}>{signingOut?auth.loggingOut:auth.logout}</Button></div></header>
   <main id="admin-main" ref={main} tabIndex={-1} className="owner-main">{error&&<p className="auth-alert" role="alert">{c.logoutError}</p>}
    {kind==='commercial'?<AdminCommercial/>:kind==='overview'?<Overview user={user}/>:ownerMatch||restaurantMatch?<RecordDetail key={path} kind={kind} id={(ownerMatch??restaurantMatch).params.id}/>:<RecordList key={path+loc.search} kind={kind}/>}
   </main>
  </div>
 </div>;
}
function Connected(){const {user}=useSelector(selectAuth);return <AdminShell key={user.id} user={user}/>;}
export default function AdminDashboard(){return <RequireRole role="super_admin"><Connected/></RequireRole>;}
