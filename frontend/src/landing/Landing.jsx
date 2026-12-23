import {Plans,useCommercial} from '../loyalty/public.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { ArrowDown, ArrowUpRight, Bell, Check, ChevronDown, CircleCheck, Coffee, Gift, Globe2, Menu, QrCode, ScanLine, Smartphone, Store, Wallet, X, ChartNoAxesCombined, CarFront, MessageCircle } from 'lucide-react';
import { selectAuth, workspacePath } from '../auth/store.js';
import { useLocale } from '../design-system/locale.jsx';
import { languages } from '../design-system/messages.js';
import { landingCopy } from './copy.js';
import './landing.css';

const brand = 'Vefa'; // Working name; finalize with the product owner.
const featureIcons = [Wallet, ScanLine, Bell, ChartNoAxesCombined];
const stepIcons = [QrCode, Smartphone, Gift];
function useCopy() {
  const context = useLocale();
  return { ...context, c: landingCopy[context.locale] };
}
function Brand() {
  return <Link to="/" className="lo-brand" aria-label={brand}><span className="lo-brand-mark"><Gift size={23} strokeWidth={2.2}/></span><span dir="ltr">{brand}<b>.</b></span></Link>;
}
function Header() {
  const { c, locale, setLocale } = useCopy();
  const {c:commercial}=useCommercial();
  const auth = useSelector(selectAuth);
  const [open,setOpen] = useState(false);
  const nav = [[c.navFeatures,'#features'],[c.navDemo,'#demo'],[commercial.plans,'#plans'],[c.navFaq,'#faq']];
  useEffect(() => {
    if (!open) return;
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown',onKey);
    return () => window.removeEventListener('keydown',onKey);
  },[open]);
  return <header className="lo-header"><div className="lo-shell lo-header-inner">
    <Brand/>
    <nav className="lo-nav">{nav.map(([label,href])=><a key={href} href={href}>{label}</a>)}</nav>
    <div className="lo-actions">
      <div className="lo-language"><Globe2 size={17} aria-hidden/><select id="landing-language" aria-label={c.language} value={locale} onChange={e=>{setLocale(e.target.value);setOpen(false);}}>{languages.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={14} aria-hidden/></div>
      <Link className="lo-login" to={auth.phase==='authenticated'?workspacePath(auth.user.role):'/login'}>{auth.phase==='authenticated'?c.workspace:c.login}</Link>
      <button className="lo-menu-toggle" type="button" aria-label={open?c.closeMenu:c.openMenu} aria-expanded={open} aria-controls="lo-mobile-nav" onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button>
    </div>
    {open&&<nav id="lo-mobile-nav" className="lo-mobile-nav">{nav.map(([label,href])=><a key={href} href={href} onClick={()=>setOpen(false)}>{label}</a>)}<Link to="/register" onClick={()=>setOpen(false)}>{c.trial}</Link></nav>}
  </div></header>;
}
function StampCard({count=4,mode='stamp'}) {
  const {c} = useCopy();
  const isStamp=mode==='stamp';
  return <div className={'lo-card '+(isStamp?'':'lo-balance-card')}>
    <div className="lo-card-top"><span className="lo-card-mark">{isStamp?<Coffee size={25}/>:<CarFront size={25}/>}</span><div><small>{c.cardLabel}</small><strong dir="ltr">{isStamp?c.brand:'MOLA WASH'}</strong></div></div>
    <p className="lo-card-reward">{isStamp?c.reward:c.balanceReward}</p>
    {isStamp?<div className="lo-stamps" role="img" aria-label={count+' / 6 '+c.stamps}>{Array.from({length:6},(_,i)=><span key={i} className={i<count?'filled':''}>{i<count?<Check size={21}/>:<Coffee size={21}/>}</span>)}</div>:
      <div className="lo-balance"><strong>{count}<small> / 10</small></strong><div className="lo-balance-track"><span style={{width:count*10+'%'}}/></div></div>}
    <div className="lo-card-bottom"><span>{isStamp?c.stamps:c.balance}</span>{isStamp&&<strong dir="ltr">{count} / 6</strong>}<span className="commercial-card-code"><QrCode size={34} aria-hidden/><span className="commercial-manual-code" dir="ltr">5839 2741</span></span></div>
  </div>;
}
function Hero() {
  const {c}=useCopy();
  return <section className="lo-hero lo-shell">
    <div className="lo-hero-content">
      <h1>{c.heroLine1}<span>{c.heroLine2}</span></h1>
      <p>{c.heroDescription}</p>
      <div className="lo-hero-actions"><Link className="lo-btn lo-primary" to="/register">{c.trial}<ArrowUpRight size={19} aria-hidden/></Link><a className="lo-btn lo-secondary" href="#demo">{c.explore}<ArrowDown size={17} aria-hidden/></a></div>
      <div className="lo-benefits">{[c.noApp,c.noCard,c.noDevice].map(label=><span key={label}><CircleCheck size={16} aria-hidden/>{label}</span>)}</div>
    </div>
    <div className="lo-hero-visual">
      <div className="lo-photo"><img src="/images/menu-hero.webp" alt={c.heroPhotoAlt}/></div>
      <div className="lo-card-float"><StampCard count={4}/></div>
      <div className="lo-note"><div className="lo-note-icon"><Bell size={20}/></div><div><strong>{c.notification}</strong><p>{c.notificationText}</p></div></div>
      <small className="lo-example">{c.sample}</small>
    </div>
  </section>;
}
function Features() {
  const {c}=useCopy();
  return <section id="features" className="lo-section lo-shell"><div className="lo-section-head"><h2>{c.featureTitle}</h2><p>{c.featureIntro}</p></div><div className="lo-features">{c.features.map(([title,body],i)=>{const Icon=featureIcons[i];return <article key={i} className="lo-feature"><Icon size={28} strokeWidth={1.8} aria-hidden/><h3>{title}</h3><p>{body}</p></article>;})}</div></section>;
}
function Workflow() {
  const {c}=useCopy();
  return <section className="lo-section lo-shell lo-workflow"><h2>{c.workflowTitle}</h2><div className="lo-steps">{c.steps.map(([title,body],i)=>{const Icon=stepIcons[i];return <article className="lo-step" key={i}><span className="lo-step-icon"><Icon size={25} aria-hidden/></span><h3>{title}</h3><p>{body}</p></article>;})}</div></section>;
}
function Demo() {
  const {c}=useCopy();
  const {c:commercial}=useCommercial();
  const [mode,setMode]=useState('stamp');
  const [stamps,setStamps]=useState(4);
  const [balance,setBalance]=useState(7);
  const [message,setMessage]=useState(false);
  const count=mode==='stamp'?stamps:balance;
  const terminal=mode==='stamp'?stamps===6:balance===0;
  function advance(){
    setMessage(false);
    if(mode==='stamp'){
      if(terminal){setStamps(0);setMessage(true);} else setStamps(s=>Math.min(6,s+1));
    } else if(terminal){setBalance(10);} else setBalance(b=>Math.max(0,b-1));
  }
  function reset(){setStamps(4);setBalance(7);setMessage(false);}
  return <section id="demo" className="lo-demo"><div className="lo-shell lo-demo-grid">
    <div><h2>{c.demoTitle}</h2><p>{c.demoDescription}</p><div role="group" aria-label={c.customer} className="lo-modes"><button type="button" aria-pressed={mode==='stamp'} onClick={()=>{setMode('stamp');setMessage(false);}}>{c.modeStamp}</button><button type="button" aria-pressed={mode==='balance'} onClick={()=>{setMode('balance');setMessage(false);}}>{c.modeBalance}</button></div><div className="lo-cashier"><strong><ScanLine size={20} aria-hidden/> {c.cashier}</strong><p role="status">{message?c.used:terminal?(mode==='stamp'?c.ready:c.depleted):(mode==='stamp'?(6-stamps)+' '+c.remaining:balance+' / 10 '+c.balance)}</p><button className="lo-btn lo-primary" type="button" onClick={advance}>{mode==='stamp'?(terminal?c.redeem:c.add):(terminal?c.refill:c.deduct)}<Check size={18}/></button><button className="lo-reset" type="button" onClick={reset}>{c.reset}</button></div></div>
    <div className="lo-demo-card"><StampCard count={count} mode={mode}/><small>{c.sample} · {commercial.codeHint}</small></div>
  </div></section>;
}
function FAQ() {
  const {c}=useCopy();
  return <section id="faq" className="lo-section lo-shell lo-faq"><h2>{c.faqTitle}</h2><div>{c.faq.map(([question,answer])=><details key={question}><summary>{question}<ChevronDown size={20} aria-hidden/></summary><p>{answer}</p></details>)}</div></section>;
}
function Contact() {
  const {c}=useCopy();
  const {c:commercial}=useCommercial();
  return <section id="contact" className="lo-contact lo-shell"><div><h2>{c.contactTitle}</h2><p>{c.contactText}</p></div><div><Link className="lo-btn lo-primary" to="/register"><MessageCircle size={20}/>{commercial.register}</Link></div></section>;
}
export default function Landing() {
  const {c}=useCopy();
  useEffect(()=>{document.title=brand+' · '+c.heroLine2;document.querySelector('meta[name="description"]')?.setAttribute('content',c.heroDescription);},[c]);
  return <div className="lo-landing"><a className="skip-link" href="#lo-main">{c.skip}</a><Header/><main id="lo-main"><Hero/><Features/><Workflow/><Demo/><Plans/><FAQ/><Contact/></main><footer className="lo-footer lo-shell"><Brand/><div><strong>{c.footer}</strong><small>{c.previewNotice}</small></div><Link to="/login">{c.login}</Link></footer></div>;
}
export function NotFound() {
  const {c}=useCopy();
  return <main className="lo-landing lo-not-found"><Brand/><h1>{c.notFound}</h1><Link className="lo-btn lo-primary" to="/">{c.backHome}</Link></main>;
}
