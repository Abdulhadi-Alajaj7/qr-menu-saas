import {useEffect,useRef,useState} from 'react';
import {m} from 'motion/react';
import {BadgeCheck,Check,Clock,Building2,Layers3,Utensils,Wallet,Info,RefreshCw,CreditCard,ShieldCheck,Sparkles} from 'lucide-react';
import {useLocale} from '../../design-system/locale.jsx';
import {useAnimation} from '../../design-system/motion.jsx';
import {Button,Skeleton,Status,Toast} from '../../design-system/primitives.jsx';
import {Modal} from '../RestaurantDialog.jsx';
import {money} from '../../landing/plans.js';
import {subscriptionCopy} from './copy.js';
import {loadSubscription,readPending,persistPending,createPending,mockCheckout,endSubscription,actionError} from './data.js';
import './subscriptions.css';

const initial={loading:true,data:null,error:false};
const quotaKeys=[['restaurants','restaurants',Building2],['categoriesPerRestaurant','categories',Layers3],['productsPerRestaurant','products',Utensils]];
function useCopy(){const l=useLocale();return {...l,c:subscriptionCopy[l.locale]};}
function date(value,locale){return value?new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)):'—';}
function CurrentPlan({data,onCancel}){
 const {c,locale}=useCopy(),{reveal,reduced}=useAnimation(),s=data.subscription,u=data.usage,fmt=new Intl.NumberFormat(locale);
 return <div className="sub-current-grid">
  <m.section className="sub-current" {...reveal(.04)}>
   <div className="sub-card-heading"><span className="sub-current-icon"><BadgeCheck size={25} aria-hidden/></span><Status tone={s.status==='expired'?'warning':'success'}>{s.cancelAtPeriodEnd&&s.status==='active'?c.cancelled:c[s.status]}</Status></div>
   <p>{c.current}</p><h2>{c[s.effectivePlanCode]}</h2>
   {s.status==='expired'&&<p>{c[s.planCode]} · {c.expired}</p>}
   <dl><div><dt>{c.source}</dt><dd>{c[s.activationSource]}</dd></div><div><dt>{c.start}</dt><dd>{date(s.periodStart,locale)}</dd></div><div><dt>{c.end}</dt><dd>{date(s.periodEnd,locale)}</dd></div></dl>
   {s.status==='active'&&!s.cancelAtPeriodEnd&&<Button variant="light" icon={Clock} onClick={onCancel}>{c.cancel}</Button>}
  </m.section>
  <m.section className="sub-usage" {...reveal(.1)}>
   <div className="sub-card-heading"><div className="sub-icon"><Building2 size={23} aria-hidden/></div><span>{c.usage}</span></div>
   <strong>{fmt.format(u.used)} <small>/ {fmt.format(u.limit)}</small></strong>
   <div className="sub-progress" role="meter" aria-label={c.usage} aria-valuemin={0} aria-valuemax={Math.max(1,u.limit)} aria-valuenow={Math.min(u.used,u.limit)} aria-valuetext={fmt.format(u.used)+' / '+fmt.format(u.limit)}><m.span initial={reduced?false:{scaleX:0}} animate={{scaleX:1}} transition={{duration:reduced?0:.7,ease:[.22,1,.36,1]}} style={{width:Math.min(100,u.used/Math.max(1,u.limit)*100)+'%'}}/></div>
   <div className="sub-remaining"><span>{c.remaining}</span><b>{fmt.format(u.remaining)}</b></div>
   <div className="sub-quota"><h3>{c.quota}</h3>{quotaKeys.slice(1).map(([key,label,Icon])=><div key={key}><Icon size={17} aria-hidden/><span>{c[label]}</span><strong>{fmt.format(data.plan.limits[key])}</strong></div>)}</div>
   {u.used>u.limit&&<p className="sub-warning"><Info size={17} aria-hidden/>{c.overLimit}</p>}
  </m.section>
 </div>;
}
function Plans({data,pending,onChoose}){
 const {c,locale}=useCopy(),{reveal}=useAnimation(),fmt=new Intl.NumberFormat(locale),s=data.subscription;
 return <section className="sub-comparison"><div className="sub-section-heading"><h2>{c.compare}</h2><p>{c.demo}</p></div>
  <div className="sub-plans">{data.plans.map((plan,i)=>{
   const current=plan.code===s.effectivePlanCode,Icon=[Wallet,Layers3,Sparkles][i];
   return <m.article className={'sub-plan'+(current?' current':'')} key={plan.code} {...reveal(.12+i*.08)}>
    <div className="sub-card-heading"><div className="sub-icon"><Icon size={23} aria-hidden/></div>{current&&<Status>{c.currentLabel}</Status>}</div>
    <h3>{c[plan.code]}</h3><div className="sub-price"><strong dir="auto">{money(plan.demoPriceMinor,locale)}</strong>{plan.billingDays&&<span> / {fmt.format(plan.billingDays)} {c.day}</span>}</div>
    <p className="sub-plan-price-label">{c.demo}</p>
    <ul>{quotaKeys.map(([key,label])=><li key={key}><Check size={17} aria-hidden/><span>{c[label]}</span><b>{fmt.format(plan.limits[key])}</b></li>)}</ul>
    {plan.code==='free'?<div className="sub-free-note">{current?c.currentLabel:c.free}</div>:<Button variant={current?'secondary':'primary'} disabled={!data.enabled||!!pending} onClick={()=>onChoose(plan.code)}>{current?c.renew:s.status==='active'?c.switchPlan:c.choose}</Button>}
   </m.article>;
  })}</div>
 </section>;
}
function ActionDialog({action,data,pending,busy,error,onClose,onConfirm}){
 const {c,locale}=useCopy(),cancel=action.type==='cancel',plan=data.plans.find(p=>p.code===action.planCode),same=data.subscription.effectivePlanCode===action.planCode;
 return <Modal compact icon={cancel?Clock:CreditCard} title={cancel?c.cancelTitle:c.confirmTitle} busy={busy} onClose={onClose}>
  <div className="sub-dialog-content"><p>{cancel?c.cancelHelp:c.confirmHelp}</p>
   {!cancel&&<><div className="sub-confirm-plan"><div><span>{c[plan.code]}</span><strong>{money(plan.demoPriceMinor,locale)}</strong></div><span>{plan.billingDays} {c.day}</span></div>{data.subscription.status==='active'&&<p>{same?c.extendHelp:c.replaceHelp}</p>}{pending&&<p className="sub-warning">{c.pendingHelp}</p>}</>}
   {cancel&&<p><b>{c.end}:</b> {date(data.subscription.periodEnd,locale)}</p>}
   {error&&<p className="auth-alert" role="alert">{c[error]}</p>}
  </div>
  <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={onClose}>{c.close}</Button><Button loading={busy} onClick={onConfirm}>{cancel?c.confirmCancel:c.confirm}</Button></div>
 </Modal>;
}
export default function SubscriptionWorkspace({ownerId}){
 const {c,locale}=useCopy(),{reveal}=useAnimation();
 const [revision,setRevision]=useState(0),[state,setState]=useState(initial),[pending,setPending]=useState(()=>readPending(ownerId)),[action,setAction]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(null),[receipt,setReceipt]=useState(null),[toast,setToast]=useState(null);
 const inFlight=useRef(false),live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{
  const controller=new AbortController();setState(initial);
  loadSubscription(controller.signal).then(data=>{if(!controller.signal.aborted)setState({loading:false,data,error:false});}).catch(()=>{if(!controller.signal.aborted)setState({loading:false,data:null,error:true});});
  return()=>controller.abort();
 },[revision]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),4200);return()=>clearTimeout(timer);},[toast]);
 const refresh=()=>setRevision(n=>n+1);
 function open(next){setError(null);setAction(next);}
 async function mutate(){
  if(inFlight.current)return;inFlight.current=true;setBusy(true);setError(null);
  const cancel=action.type==='cancel';
  let logicalRequest;
  try{
   if(cancel)await endSubscription();
   else{
    logicalRequest=readPending(ownerId)??pending??createPending(action.planCode);
    if(logicalRequest.planCode!==action.planCode){setPending(logicalRequest);setError('conflict');return;}
    persistPending(ownerId,logicalRequest);setPending(logicalRequest);
    const result=await mockCheckout(logicalRequest);
    // Do not erase a newer request from another tab.
    if(readPending(ownerId)?.idempotencyKey===logicalRequest.idempotencyKey)persistPending(ownerId,null);
    if(live.current){setPending(null);setReceipt(result);}
   }
   if(live.current){setAction(null);setToast(cancel?'cancelSaved':'saved');refresh();}
  }catch(err){
   const key=actionError(err);
   if(!cancel&&key==='conflict'&&logicalRequest){if(readPending(ownerId)?.idempotencyKey===logicalRequest.idempotencyKey)persistPending(ownerId,null);if(live.current)setPending(null);}
   if(live.current)setError(key);
  }finally{inFlight.current=false;if(live.current)setBusy(false);}
 }
 const data=state.data;
 return <>
  <m.div className="owner-page-heading" {...reveal()}><div><h1>{c.title}</h1><p>{c.subtitle}</p></div><Button variant="secondary" icon={RefreshCw} disabled={state.loading||busy} onClick={refresh}>{c.refresh}</Button></m.div>
  {state.loading?<div className="sub-loading" role="status" aria-label={c.loading}><Skeleton/><Skeleton/><span>{c.loading}</span></div>:state.error?<div className="owner-load-error"><p role="alert">{c.failed}</p><Button icon={RefreshCw} variant="secondary" onClick={refresh}>{c.retry}</Button></div>:<>
   <CurrentPlan data={data} onCancel={()=>open({type:'cancel'})}/>
   <div className="sub-info"><ShieldCheck size={23} aria-hidden/><div><strong>{c.demo}</strong><p>{data.enabled?c.demoHelp:c.disabled}</p></div></div>
   {pending&&<div className="sub-pending"><div><strong>{c.pending}</strong><p>{data.enabled?c.pendingHelp:c.pendingDisabled}</p></div><Button disabled={!data.enabled} onClick={()=>open({type:'checkout',planCode:pending.planCode})}>{c.resume}</Button></div>}
   {receipt&&<m.section className="sub-receipt" {...reveal()}><div className="sub-icon"><BadgeCheck size={23} aria-hidden/></div><div><h2>{c.receipt}</h2><p>{c.receiptHelp}</p><dl><div><dt>{c.reference}</dt><dd dir="ltr">{receipt.id}</dd></div><div><dt>{c.amount}</dt><dd>{money(receipt.demoAmountMinor,locale)}</dd></div><div><dt>{c.receiptEnd}</dt><dd>{date(receipt.periodEnd,locale)}</dd></div></dl></div></m.section>}
   <Plans data={data} pending={pending} onChoose={planCode=>open({type:'checkout',planCode})}/>
  </>}
  {action&&data&&<ActionDialog {...{action,data,pending,busy,error}} onClose={()=>setAction(null)} onConfirm={mutate}/>}
  <Toast message={toast?{text:c[toast],tone:'success'}:null} onDismiss={()=>setToast(null)}/>
 </>;
}
