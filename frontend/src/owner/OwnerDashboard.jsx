import MerchantWorkspace from '../loyalty/MerchantWorkspace.jsx';
import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link, NavLink, Navigate, useLocation, matchPath } from 'react-router-dom';
import { AnimatePresence, m } from 'motion/react';
import { Archive, ArrowLeft, ArrowRight, Building2, CircleCheck, Gauge, LayoutDashboard, LogOut, MapPin, Pencil, Plus, RefreshCw, ShieldCheck, Store, UserRound, Wallet, Utensils, QrCode, BarChart3, CreditCard } from 'lucide-react';
import { useLocale } from '../design-system/locale.jsx';
import { useAnimation } from '../design-system/motion.jsx';
import { Button, Skeleton, Status, Toast } from '../design-system/primitives.jsx';
import { Brand, LanguageControl, RequireRole } from '../auth/AuthPages.jsx';
import { authCopy } from '../auth/copy.js';
import { logout, verifyProfile, labelError } from '../auth/client.js';
import { selectAuth } from '../auth/store.js';
import { ownerCopy } from './copy.js';
import { fetchRestaurants, fetchSubscription, menuLocaleNames, restaurantError } from './data.js';
import { ArchiveDialog, RestaurantEditor } from './RestaurantDialog.jsx';
import './owner.css';
import MenuWorkspace from './menu/MenuWorkspace.jsx';
import {menuCopy} from './menu/copy.js';
import PublishingWorkspace from './publishing/PublishingWorkspace.jsx';
import {publishingCopy} from './publishing/copy.js';
import AnalyticsWorkspace from './analytics/AnalyticsWorkspace.jsx';
import {analyticsCopy} from './analytics/copy.js';
import SubscriptionWorkspace from './subscriptions/SubscriptionWorkspace.jsx';
import {subscriptionCopy} from './subscriptions/copy.js';

function useOwnerCopy(){const l=useLocale();return {...l,c:ownerCopy[l.locale],a:authCopy[l.locale]};}

function Sidebar({user}) {
  const {c,a,locale}=useOwnerCopy(),{press}=useAnimation();
  const items=[['/dashboard',c.overview,LayoutDashboard],['/dashboard/restaurants',c.restaurants,Store],['/dashboard/subscription',subscriptionCopy[locale].nav,CreditCard],['/dashboard/account',c.account,UserRound]];
  const initials=user.name.trim().split(/\s+/u).slice(0,2).map(s=>[...s][0]).join('').toLocaleUpperCase();
  return <aside className="owner-sidebar">
    <div className="owner-sidebar-brand"><Brand/><p>{c.panel}</p></div>
    <nav aria-label={c.navigation} className="owner-navigation">
      {items.map(([path,label,Icon])=><m.div key={path} {...press}><NavLink to={path} end={path!=='/dashboard/restaurants'} className={({isActive})=>'owner-nav-link'+(isActive?' current':'')}><Icon size={20} aria-hidden/><span>{label}</span></NavLink></m.div>)}
    </nav>
    <div className="owner-sidebar-profile">
      <span className="owner-avatar" aria-hidden>{initials}</span>
      <div><strong>{user.name}</strong><span>{user.email}</span><small>{a.owner}</small></div>
    </div>
  </aside>;
}

function OverviewHero({hasRestaurants,onAdd,full}) {
  const {c}=useOwnerCopy(),{reveal,reduced}=useAnimation();
  return <m.section className="owner-hero" {...reveal(.04)}>
    <m.div className="owner-hero-photo" initial={reduced?false:{scale:1.1,opacity:.45}} animate={{scale:1,opacity:1}} transition={{duration:reduced?0:1.15}} aria-hidden/>
    <div className="owner-hero-content">
      <h2>{hasRestaurants?c.heroReady:c.heroTitle}</h2>
      <p>{hasRestaurants?c.heroReadyText:c.heroText}</p>
      {hasRestaurants?<Link className="button button--light anchor-button" to="/dashboard/restaurants"><Store size={17}/><span>{c.viewAll}</span></Link>:
      <Button variant="light" icon={Plus} onClick={onAdd} disabled={full}>{c.add}</Button>}
    </div>
  </m.section>;
}
function Metrics({subscription,listTotal,loading,error,onRetry}) {
  const {c,locale}=useOwnerCopy(),{reveal,reduced}=useAnimation();
  const usage=subscription?.usage,fmt=n=>n===undefined?'—':new Intl.NumberFormat(locale).format(n);
  const entries=[[c.total,usage?.used??listTotal,Building2],[c.capacity,usage?.limit,Gauge],[c.remaining,usage?.remaining,Wallet]];
  return <section className="owner-metrics" aria-label={c.used}>
    {entries.map(([label,value,Icon],i)=><m.article className="owner-metric" key={label} {...reveal(.08+i*.07)}>
      <div className="owner-metric-icon"><Icon size={21} aria-hidden/></div>
      <p>{label}</p>{value===undefined&&loading?<Skeleton className="owner-number-skeleton"/>:<strong>{fmt(value)}</strong>}
      {i===1&&subscription&&<span className="owner-plan-label">{c.plan}: {c[subscription.plan]}</span>}
      {i===2&&usage&&<div className="owner-quota-track" role="meter" aria-label={c.used} aria-valuemin={0} aria-valuemax={Math.max(usage.limit,1)} aria-valuenow={Math.min(usage.used,usage.limit)} aria-valuetext={usage.used+' / '+usage.limit}>
        <m.span initial={reduced?false:{width:0}} animate={{width:Math.min(100,usage.used/Math.max(1,usage.limit)*100)+'%'}} transition={{duration:reduced?0:.75,ease:[.22,1,.36,1]}}/></div>}
      {i===2&&error&&<button type="button" className="owner-inline-retry" onClick={onRetry}>{c.quotaUnavailable} · {c.refresh}</button>}
    </m.article>)}
  </section>;
}

function RestaurantCard({restaurant,onEdit,onArchive,index}) {
  const {c,locale}=useOwnerCopy(),{reveal,press}=useAnimation();
  return <m.article className="owner-restaurant-card" {...reveal(Math.min(index,.8)*.075)}>
    <div className="owner-restaurant-top"><div className="owner-restaurant-icon"><Store size={25} strokeWidth={1.65} aria-hidden/></div><Status tone={restaurant.status==='active'?'success':'neutral'}>{c[restaurant.status]}</Status></div>
    <h3>{restaurant.name}</h3>
    <p className="owner-restaurant-address"><MapPin size={15} aria-hidden/>{restaurant.address||c.noAddress}</p>
    {restaurant.platformSuspendedAt&&<div className="owner-suspended"><Status tone="danger">{c.suspended}</Status></div>}
    <dl className="owner-restaurant-details"><div><dt>{c.slug}</dt><dd dir="ltr" className="owner-slug">/m/{restaurant.slug}</dd></div>
      <div><dt>{c.currency}</dt><dd dir="ltr">{restaurant.currency}</dd></div><div><dt>{c.languages}</dt><dd className="owner-lang-tags">{restaurant.enabledLocales.map(lang=><span key={lang} title={lang===restaurant.defaultLocale?c.defaultLanguage:undefined}>{menuLocaleNames[lang]}{lang===restaurant.defaultLocale&&<CircleCheck size={12} aria-label={c.defaultLanguage}/>}</span>)}</dd></div></dl>
    <Link className="button button--primary anchor-button owner-restaurant-menu-link" to={'/dashboard/restaurants/'+restaurant.id+'/menu'}><Utensils size={17} aria-hidden/><span>{menuCopy[locale].manage}</span></Link>
    <Link className="button button--secondary anchor-button owner-publishing-link" to={'/dashboard/restaurants/'+restaurant.id+'/publishing'}><QrCode size={17} aria-hidden/><span>{publishingCopy[locale].manage}</span></Link>
    <Link className="button button--secondary anchor-button owner-analytics-link" to={'/dashboard/restaurants/'+restaurant.id+'/analytics'}><BarChart3 size={17} aria-hidden/><span>{analyticsCopy[locale].manage}</span></Link>
    <div className="owner-restaurant-actions"><Button variant="secondary" icon={Pencil} onClick={()=>onEdit(restaurant.id)}>{c.edit}</Button>
      <m.button type="button" className="owner-archive-button" {...press} aria-label={c.archive+' '+restaurant.name} onClick={()=>onArchive(restaurant)}><Archive size={17} aria-hidden/><span>{c.archive}</span></m.button></div>
  </m.article>;
}
function EmptyRestaurants({filtered,onAdd,onReset,full}) {
  const {c}=useOwnerCopy(),{reveal}=useAnimation();
  return <m.div className="owner-empty" {...reveal()}>
    <div className="owner-empty-art" aria-hidden><span/><Store size={42} strokeWidth={1.45}/></div>
    <h3>{filtered?c.emptyFilter:c.emptyTitle}</h3><p>{filtered?c.emptyFilterText:c.emptyText}</p>
    {filtered?<Button variant="secondary" onClick={onReset}>{c.all}</Button>:<Button icon={Plus} onClick={onAdd} disabled={full}>{c.add}</Button>}
  </m.div>;
}

function Account({user}) {
  const {c,a}=useOwnerCopy(),{reveal}=useAnimation();
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(null);
  const pending=useRef(false);
  async function verify(){
    if(pending.current)return;pending.current=true;setBusy(true);setMessage(null);
    try{await verifyProfile();setMessage({key:'verified',error:false});}catch(err){setMessage({key:labelError(err),error:true});}
    finally{pending.current=false;setBusy(false);}
  }
  return <m.section className="owner-account-card account-profile" {...reveal(.08)}>
    <div className="account-profile-top"><h2>{c.profile}</h2><Status>{a.active}</Status></div>
    <dl><div><dt>{a.name}</dt><dd>{user.name}</dd></div><div><dt>{a.email}</dt><dd dir="ltr">{user.email}</dd></div><div><dt>{a.account}</dt><dd>{a.owner}</dd></div></dl>
    <Button variant="secondary" icon={ShieldCheck} onClick={verify} loading={busy}>{busy?a.verifying:a.verify}</Button>
    {message&&<p role={message.error?'alert':'status'} className={message.error?'auth-alert':'account-message'}>{a[message.key]}</p>}
  </m.section>;
}

function DashboardShell({user}) {
  const {c,a,locale,direction}=useOwnerCopy(),{reveal,press}=useAnimation();
  const {pathname}=useLocation();
  const menuRoute=matchPath('/dashboard/restaurants/:restaurantId/menu',pathname);
  const publishingRoute=matchPath('/dashboard/restaurants/:restaurantId/publishing',pathname);
  const analyticsRoute=matchPath('/dashboard/restaurants/:restaurantId/analytics',pathname);
  const view=analyticsRoute?'analytics':publishingRoute?'publishing':menuRoute?'menu':pathname==='/dashboard'||pathname==='/dashboard/'?'overview':pathname==='/dashboard/restaurants'?'restaurants':pathname==='/dashboard/account'?'account':pathname==='/dashboard/subscription'?'subscription':null;
  const viewLabel=view==='subscription'?subscriptionCopy[locale].title:view==='analytics'?analyticsCopy[locale].title:view==='publishing'?publishingCopy[locale].title:view==='menu'?menuCopy[locale].title:c[view];
  const [filter,setFilter]=useState('all'),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
  const [list,setList]=useState({loading:true,data:null,error:null});
  const [subscription,setSubscription]=useState({loading:true,data:null,error:null});
  const [dialog,setDialog]=useState(null),[toast,setToast]=useState(null);
  const [signingOut,setSigningOut]=useState(false),[logoutError,setLogoutError]=useState(false);
  const signOutPending=useRef(false),mainRef=useRef(null),lastView=useRef(view);
  const queryPage=view==='overview'?1:page,queryLimit=view==='overview'?3:12,queryFilter=view==='overview'?'all':filter;

  useEffect(()=>{
    if(!view)return;
    document.title='Vefa · '+viewLabel;
    if(lastView.current!==view){mainRef.current?.focus();lastView.current=view;}
  },[view,viewLabel]);
  useEffect(()=>{
    if(!['overview','restaurants'].includes(view))return;
    const control=new AbortController();
    setList({loading:true,data:null,error:null});
    fetchRestaurants({page:queryPage,limit:queryLimit,status:queryFilter,signal:control.signal}).then(data=>{
      if(control.signal.aborted)return;
      if(queryPage>Math.max(data.pagination.totalPages,1)){setPage(Math.max(data.pagination.totalPages,1));return;}
      setList({loading:false,data,error:null});
    }).catch(error=>{if(!control.signal.aborted)setList({loading:false,data:null,error:restaurantError(error)});});
    return ()=>control.abort();
  },[view,queryPage,queryLimit,queryFilter,revision]);
  useEffect(()=>{
    if(!['overview','restaurants'].includes(view))return;
    const control=new AbortController();
    setSubscription({loading:true,data:null,error:null});
    fetchSubscription(control.signal).then(data=>{if(!control.signal.aborted)setSubscription({loading:false,data,error:null});})
      .catch(err=>{if(!control.signal.aborted)setSubscription({loading:false,data:null,error:restaurantError(err)});});
    return ()=>control.abort();
  },[view,revision]);
  useEffect(()=>{
    if(!toast)return;
    const timer=setTimeout(()=>setToast(null),4200);
    return ()=>clearTimeout(timer);
  },[toast]);

  function changeFilter(next){setFilter(next);setPage(1);}
  function refresh(){setRevision(r=>r+1);}
  function onDone(key){setDialog(null);setToast({key});refresh();}
  async function signOut(){
    if(signOutPending.current)return;signOutPending.current=true;setSigningOut(true);setLogoutError(false);
    try{await logout();}catch{setLogoutError(true);}
    finally{signOutPending.current=false;setSigningOut(false);}
  }
  if(!view)return <Navigate to="/dashboard" replace/>;
  const full=subscription.data?.usage.remaining===0;
  const pagination=list.data?.pagination,restaurants=list.data?.restaurants??[];
  const onAdd=()=>setDialog({type:'edit',id:null}),onEdit=id=>setDialog({type:'edit',id}),onArchive=restaurant=>setDialog({type:'archive',restaurant});
  const Arrow=direction==='rtl'?ArrowLeft:ArrowRight;
  const fmt=n=>new Intl.NumberFormat(locale).format(n);
  return <div className="owner-layout">
    <a className="skip-link" href="#owner-main">{c.skip}</a>
    <Sidebar user={user}/>
    <div className="owner-body">
      <header className="owner-topbar"><div className="owner-mobile-brand"><Brand/></div><div className="owner-breadcrumb"><span>{c.panel}</span><Arrow size={15} aria-hidden/><strong>{viewLabel}</strong></div>
        <div className="owner-header-actions"><LanguageControl/><Button variant="secondary" icon={LogOut} loading={signingOut} onClick={signOut}>{signingOut?a.loggingOut:a.logout}</Button></div>
      </header>
      <main id="owner-main" tabIndex={-1} ref={mainRef} className="owner-main">
        {logoutError&&<div role="alert" className="auth-alert">{a.logoutError}</div>}
        {!['menu','publishing','analytics','subscription'].includes(view)&&<m.div className="owner-page-heading" key={view} {...reveal()}>
          <div><h1>{view==='overview'?c.welcome+(locale==='ar'?'، ':', ')+user.name:c[view]}</h1><p>{view==='overview'?c.intro:view==='restaurants'?c.listSubtitle:a.signedIn}</p></div>
          {view!=='account'&&<Button icon={Plus} disabled={full} onClick={onAdd}>{c.add}</Button>}
        </m.div>}
        {view==='overview'&&<>
          <OverviewHero hasRestaurants={(subscription.data?.usage.used??pagination?.total??0)>0} onAdd={onAdd} full={full}/>
          <Metrics subscription={subscription.data} listTotal={pagination?.total} loading={subscription.loading||list.loading} error={subscription.error} onRetry={refresh}/>
        </>}
        {['overview','restaurants'].includes(view)&&<>
          {view==='restaurants'&&subscription.error&&<div className="owner-quota-note"><span>{c.quotaUnavailable}</span><button className="owner-inline-retry" onClick={refresh}>{c.refresh}</button></div>}
          {full&&<div className="owner-quota-note" role="status"><Gauge size={19} aria-hidden/><span>{c.quotaFull}</span></div>}
          <section className="owner-list-section" aria-busy={list.loading}>
            <div className="owner-list-header">
              <div>{view==='overview'&&<h2>{c.recent}</h2>}{pagination&&<p>{fmt(pagination.total)} {c.records}</p>}</div>
              <div className="owner-list-tools">
                {view==='restaurants'&&<select aria-label={c.filter} value={filter} onChange={e=>changeFilter(e.target.value)}>{['all','active','inactive'].map(s=><option value={s} key={s}>{c[s]}</option>)}</select>}
                <m.button type="button" className="owner-icon-button owner-refresh" aria-label={c.refresh} disabled={list.loading} {...press} onClick={refresh}><RefreshCw size={18} aria-hidden/></m.button>
                {view==='overview'&&<Link className="owner-view-all" to="/dashboard/restaurants">{c.viewAll}<Arrow size={17} aria-hidden/></Link>}
              </div>
            </div>
            {list.loading?<div className="owner-loading-grid" role="status" aria-label={c.loading}>{[0,1,2].map(n=><div key={n} className="owner-restaurant-card owner-skeleton-card"><Skeleton/><Skeleton/><Skeleton/></div>)}</div>:
            list.error?<div className="owner-load-error"><p role="alert">{c.errorList} {c[list.error]}</p><Button variant="secondary" icon={RefreshCw} onClick={refresh}>{c.refresh}</Button></div>:
            restaurants.length===0?<EmptyRestaurants filtered={queryFilter!=='all'} onAdd={onAdd} onReset={()=>changeFilter('all')} full={full}/>:<div className="owner-restaurant-grid">{restaurants.map((restaurant,index)=><RestaurantCard key={restaurant.id} restaurant={restaurant} index={index} onEdit={onEdit} onArchive={onArchive}/>)}</div>}
            {view==='restaurants'&&pagination?.totalPages>1&&<div className="owner-pagination"><Button variant="secondary" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>{c.prev}</Button><span>{c.page} {fmt(page)} / {fmt(pagination.totalPages)}</span><Button variant="secondary" disabled={page>=pagination.totalPages} onClick={()=>setPage(p=>p+1)}>{c.next}</Button></div>}
          </section>
        </>}
        {view==='account'&&<Account user={user}/>}
        {view==='subscription'&&<SubscriptionWorkspace ownerId={user.id}/>}
        {view==='menu'&&<MenuWorkspace key={menuRoute.params.restaurantId} restaurantId={menuRoute.params.restaurantId}/>}
        {view==='publishing'&&<PublishingWorkspace key={publishingRoute.params.restaurantId} restaurantId={publishingRoute.params.restaurantId}/>}
        {view==='analytics'&&<AnalyticsWorkspace key={analyticsRoute.params.restaurantId} restaurantId={analyticsRoute.params.restaurantId}/>}
      </main>
    </div>
    {dialog?.type==='edit'&&<RestaurantEditor key={dialog.id??'new'} restaurantId={dialog.id} onClose={()=>setDialog(null)} onDone={onDone}/>}
    {dialog?.type==='archive'&&<ArchiveDialog restaurant={dialog.restaurant} onClose={()=>setDialog(null)} onDone={onDone}/>}
    <Toast message={toast?{text:c[toast.key],tone:'success'}:null} onDismiss={()=>setToast(null)}/>
  </div>;
}

function OwnedDashboard(){const {user}=useSelector(selectAuth);return user.merchant?<MerchantWorkspace key={user.id}/>:<DashboardShell key={user.id} user={user}/>;}
export default function OwnerDashboard(){return <RequireRole role="owner"><OwnedDashboard/></RequireRole>;}
