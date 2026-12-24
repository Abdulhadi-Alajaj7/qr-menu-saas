import {useEffect,useState} from 'react';
import axios from 'axios';
import {Bell,BellOff,Wallet,ArrowUpRight,Smartphone} from 'lucide-react';
import {useLocale} from '../design-system/locale.jsx';
import {Notice} from '../program/ui.jsx';
import {marketingCopy} from './copy.js';
const walletApi=axios.create({baseURL:'/api/v1/wallet/public',timeout:10000});
function WalletActions({slug,secret,c,locale,available,apple,google}){
 const [busy,setBusy]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('');
 async function issue(provider){
  if(busy)return;setBusy(provider);setError('');
  try{
   if(provider==='apple'){
    const {data}=await walletApi.post('/'+slug+'/apple-link',{secret,locale});
    // A short-lived same-origin server download lets Safari hand the actual
    // signed pass to Wallet; the private recovery secret never enters a URL.
    if(typeof data.url!=='string'||!/^\/api\/v1\/wallet\/apple\/download\/[A-Za-z0-9_-]{43}$/.test(data.url))throw Error('Invalid pass link');
    window.location.assign(data.url);return;
   }
   const {data}=await walletApi.post('/'+slug+'/google',{secret});
   if(data.state==='pending'){setPending(true);return;}
   const url=new URL(data.url);
   if(data.state!=='ready'||url.origin!=='https://pay.google.com'||!url.pathname.startsWith('/gp/v/save/'))throw Error('Invalid save link');
   window.location.assign(url.href);
  }catch{setError(c.walletError);}finally{setBusy('');}
 }
 return <section className="vp-panel vm-customer vm-wallet-customer">
  <div className="vm-wallet-customer-head"><span className="vp-event-icon"><Wallet size={23}/></span><div><h2>{c.walletLaunch}</h2><p>{c.walletHelp}</p></div></div>
  <Notice error>{error}</Notice>{pending&&<p role="status">{c.walletPreparing}</p>}
  <div className="vm-wallet-buttons">
   {apple&&<button className="vm-wallet-save apple" disabled={!available||Boolean(busy)} onClick={()=>issue('apple')}><Smartphone size={20}/><span>{busy==='apple'?c.appleOpening:c.appleSave}</span><ArrowUpRight size={17}/></button>}
   {google&&<button className="vm-wallet-save google" disabled={!available||Boolean(busy)} onClick={()=>issue('google')}><Wallet size={20}/><span>{busy==='google'?c.processing:pending?c.checkWallet:c.saveWallet}</span><ArrowUpRight size={17}/></button>}
  </div>{apple&&<small>{c.appleHint}</small>}
 </section>;
}
const api=axios.create({baseURL:'/api/v1/marketing/public',timeout:10000});
const supported=()=>Boolean(window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
async function currentSub(){if(!supported())return null;const reg=await navigator.serviceWorker.getRegistration('/');return reg?.pushManager.getSubscription()??null;}
function bytes(key){const raw=atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4));return Uint8Array.from(raw,x=>x.charCodeAt(0));}
export function CustomerNotifications({slug,secret,available}){
 const {locale}=useLocale(),c=marketingCopy[locale],[state,setState]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let active=true;(async()=>{try{const sub=await currentSub().catch(()=>null);const {data}=await api.post('/'+slug+'/status',{secret,endpoint:sub?.endpoint??null});if(active)setState(data);}catch{if(active)setState({configured:false,subscribed:false});}})();
  return()=>{active=false;};
 },[slug,secret]);
 async function optIn(){
  if(busy||!state?.configured||!supported())return;setBusy(true);setError('');
  try{
   // Permission must be requested from the customer's explicit click.
   const permission=await Notification.requestPermission();
   if(permission!=='granted'){setError(c.denied);return;}
   await navigator.serviceWorker.register('/vefa-sw.js',{scope:'/'});
   const registration=await navigator.serviceWorker.ready;
   let sub=await registration.pushManager.getSubscription();
   if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes(state.publicKey)});
   await api.post('/'+slug+'/subscribe',{secret,subscription:sub.toJSON(),locale});setState(s=>({...s,subscribed:true}));
  }catch{setError(c.permissionError);}finally{setBusy(false);}
 }
 async function optOut(){
  if(busy)return;setBusy(true);setError('');
  try{const sub=await currentSub();await api.post('/'+slug+'/unsubscribe',{secret,endpoint:sub?.endpoint??null});setState(s=>({...s,subscribed:false}));}
  catch{setError(c.error);}finally{setBusy(false);}
 }
 if(!state)return null;
 return <><section className="vp-panel vm-customer"><span className="vp-event-icon"><Bell size={22}/></span><h2>{c.notifications}</h2><p>{c.customerIntro}</p><Notice error>{error}</Notice>
 {state.subscribed?<><p role="status">{c.subscribed}</p><button className="vp-btn secondary" disabled={busy} onClick={optOut}><BellOff size={17}/>{c.optOut}</button></>:
 !state.configured?<p>{c.unavailable}</p>:!supported()?<p>{c.unsupported}</p>:<><p>{c.notSubscribed}</p><button className="vp-btn primary" disabled={!available||busy} onClick={optIn}><Bell size={17}/>{busy?c.processing:c.optIn}</button></>}
 </section>{(state.googleWalletConfigured||state.appleWalletConfigured)&&<WalletActions slug={slug} secret={secret} c={c} locale={locale} available={available} apple={state.appleWalletConfigured} google={state.googleWalletConfigured}/>}</>;
}
