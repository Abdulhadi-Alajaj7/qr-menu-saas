import {RegistrationForm} from '../loyalty/public.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { m, AnimatePresence } from 'motion/react';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Eye, EyeOff, Globe2, Languages, LoaderCircle, LogOut, ScanLine, ShieldCheck, Smartphone, Zap } from 'lucide-react';
import { useLocale } from '../design-system/locale.jsx';
import { languages } from '../design-system/messages.js';
import { useAnimation, curves } from '../design-system/motion.jsx';
import { Button, Status } from '../design-system/primitives.jsx';
import { authCopy } from './copy.js';
import { authenticate, labelError, logout, retrySession, verifyProfile } from './client.js';
import { selectAuth, workspacePath } from './store.js';
import { validateAuth } from './validation.js';
import './auth.css';

export function useAuthCopy() {
  const locale = useLocale();
  return { ...locale, copy: authCopy[locale.locale] };
}

export function Brand() {
  return <Link to="/" className="brand auth-brand">
    <span className="brand-mark" aria-hidden><ScanLine size={23} strokeWidth={2.2}/><span/></span>
    <span dir="ltr" className="brand-name">Vefa<span className="brand-dot">.</span></span>
  </Link>;
}

export function LanguageControl() {
  const { copy: c, locale, setLocale } = useAuthCopy();
  return <div className="language-control auth-language"><Globe2 size={17} aria-hidden/>
    <select aria-label={c.language} value={locale} onChange={(event)=>setLocale(event.target.value)}>
      {languages.map(({value,label})=><option key={value} value={value}>{label}</option>)}
    </select>
    <ChevronDown size={15} aria-hidden className="select-chevron"/>
  </div>;
}

function BackLink() {
  const { copy:c,direction }=useAuthCopy();
  const Arrow=direction==='rtl'?ArrowRight:ArrowLeft;
  return <Link to="/" className="auth-back"><Arrow size={17} aria-hidden/>{c.back}</Link>;
}

function AuthVisual() {
  const { copy:c }=useAuthCopy();
  const { reduced }=useAnimation();
  const icons=[Zap,Languages,Smartphone];
  return <aside className="auth-visual">
    <m.img src="/images/loyalty-hero.webp" width="1200" height="900" alt="" fetchPriority="high"
      initial={reduced?false:{scale:1.13,opacity:0.4}} animate={{scale:1,opacity:1}}
      transition={{duration:reduced?0:1.25,ease:curves.standard}}/>
    <div className="auth-visual-shade" aria-hidden/>
    <div className="auth-visual-content">
      <m.div initial={reduced?false:{opacity:0,y:28}} animate={{opacity:1,y:0}}
        transition={{duration:reduced?0:.85,delay:reduced?0:.18,ease:curves.standard}}>
        <span className="auth-visual-mark"><ScanLine size={34} strokeWidth={1.7} aria-hidden/></span>
        <h2>{c.visualTitle}</h2><p>{c.visualSubtitle}</p>
      </m.div>
      <div className="auth-visual-features">
        {c.visualPoints.map((text,index)=>{
          const Icon=icons[index];
          return <m.div key={index} initial={reduced?false:{opacity:0,y:22}} animate={{opacity:1,y:0}}
            transition={{duration:reduced?0:.68,delay:reduced?0:.4+.14*index,ease:curves.standard}}>
            <Icon size={17} aria-hidden/><span>{text}</span>
          </m.div>;
        })}
      </div>
    </div>
  </aside>;
}

function AuthField({ name, label, placeholder, value, onChange, error, hint, type='text', autoComplete, password=false, confirmation=false, busy }) {
  const { copy:c }=useAuthCopy();
  const { reduced }=useAnimation();
  const [visible,setVisible]=useState(false);
  const id='auth-'+name;
  const description=id+'-description';
  const ToggleIcon=visible?EyeOff:Eye;
  const descriptionText=error||hint;
  return <div className="auth-field">
    <label htmlFor={id}>{label}</label>
    <div className={`auth-input-wrap ${error?'auth-input-error':''} ${password?'with-password':''}`}>
      <input id={id} name={name} value={value} onChange={onChange} type={password?(visible?'text':'password'):type}
        placeholder={placeholder} autoComplete={autoComplete} required disabled={busy}
        aria-invalid={error?true:undefined} aria-describedby={descriptionText?description:undefined}
        dir={password||type==='email'?'ltr':undefined} spellCheck={password||type==='email'?false:undefined}
        maxLength={name==='name'?120:name==='email'?254:256}/>
      {password&&<button type="button" className="password-toggle" aria-pressed={visible}
        aria-label={confirmation?(visible?c.confirmHide:c.confirmShow):(visible?c.hide:c.show)}
        onClick={()=>setVisible(v=>!v)}><ToggleIcon size={19} aria-hidden/></button>}
    </div>
    <AnimatePresence initial={false}>
      {descriptionText&&<m.p key={description} id={description} className={error?'auth-field-error':'auth-field-hint'}
        initial={reduced?false:{opacity:0,y:-4}} animate={{opacity:1,y:0}} exit={{opacity:reduced?1:0}}
        transition={{duration:reduced?0:.18}}>{descriptionText}</m.p>}
    </AnimatePresence>
  </div>;
}

function AuthForm({ mode }) {
  const { copy:c }=useAuthCopy();
  const auth=useSelector(selectAuth);
  const { reduced, reveal }=useAnimation();
  const isRegister=mode==='register';
  const [values,setValues]=useState({name:'',email:'',password:'',confirmPassword:''});
  const [submitted,setSubmitted]=useState(false);
  const [busy,setBusy]=useState(false);
  const [serverError,setServerError]=useState(null);
  const pending=useRef(false);
  const formRef=useRef(null);
  const errors=submitted?validateAuth(mode,values):{};
  const count=[...values.password].length;
  const edit=(name)=>(e)=>{setValues(prev=>({...prev,[name]:e.target.value}));setServerError(null);};
  async function submit(event) {
    event.preventDefault();
    if(pending.current || ['idle','checking'].includes(auth.phase)) return;
    setSubmitted(true);
    setServerError(null);
    const invalid=validateAuth(mode,values);
    if(Object.keys(invalid).length) {
      formRef.current?.elements.namedItem(Object.keys(invalid)[0])?.focus();
      return;
    }
    pending.current=true;
    setBusy(true);
    try { await authenticate(mode,values); }
    catch(error){ setServerError(labelError(error)); }
    finally{ pending.current=false;setBusy(false); }
  }
  if(auth.phase==='authenticated') return <Navigate to={workspacePath(auth.user.role)} replace/>;
  return <m.div className="auth-form-card" {...reveal(.08)}>
    <div className="auth-title">
      <p className="auth-section-label">{isRegister?c.register:c.login}</p>
      <h1>{isRegister?c.registerTitle:c.loginTitle}</h1>
      <p>{isRegister?c.registerSubtitle:c.loginSubtitle}</p>
    </div>
    <form ref={formRef} noValidate onSubmit={submit}>
      {isRegister&&<AuthField name="name" label={c.name} placeholder={c.namePlaceholder} value={values.name} onChange={edit('name')}
        error={errors.name?c[errors.name]:undefined} autoComplete="name" busy={busy}/>}
      <AuthField name="email" label={c.email} placeholder={c.emailPlaceholder} type="text" value={values.email} onChange={edit('email')}
        error={errors.email?c[errors.email]:undefined} autoComplete="username" busy={busy}/>
      <AuthField name="password" label={c.password} placeholder={isRegister?c.newPasswordPlaceholder:c.passwordPlaceholder}
        value={values.password} onChange={edit('password')} error={errors.password?c[errors.password]:undefined}
        hint={isRegister?c.passwordHint:undefined} autoComplete={isRegister?'new-password':'current-password'} password busy={busy}/>
      {isRegister&&<>
        <div className="password-length" aria-hidden><span className={count>=15&&count<=128?'length-good':''} style={{width:Math.min(count/15,1)*100+'%'}}/></div>
        <AuthField name="confirmPassword" label={c.confirmPassword} placeholder={c.confirmPassword} value={values.confirmPassword} onChange={edit('confirmPassword')}
          error={errors.confirmPassword?c[errors.confirmPassword]:undefined} autoComplete="new-password" password confirmation busy={busy}/>
      </>}
      <AnimatePresence initial={false}>
        {serverError&&<m.div className="auth-alert" role="alert" initial={reduced?false:{opacity:0,y:-7}}
          animate={{opacity:1,y:0}} exit={{opacity:reduced?1:0}} transition={{duration:reduced?0:.2}}>{c[serverError]}</m.div>}
      </AnimatePresence>
      <Button className="auth-submit" type="submit" loading={busy}
        disabled={['idle','checking'].includes(auth.phase)}>{busy?(isRegister?c.busyRegister:c.busyLogin):(isRegister?c.register:c.login)}</Button>
      {['idle','checking'].includes(auth.phase)&&<p className="auth-session-hint" role="status"><LoaderCircle className="spinner" size={15} aria-hidden/>{c.checking}</p>}
      {auth.phase==='unavailable'&&!serverError&&<p className="auth-session-hint auth-session-unavailable" role="status">{c.connection}</p>}
    </form>
    <div className="auth-switch-page">{isRegister?c.already:c.newAccount}{' '}
      {isRegister?<Link to="/login">{c.login}</Link>:<Link to="/register">{c.contact}</Link>}
    </div>
  </m.div>;
}

export function AuthPage({ mode }) {
  const { copy:c }=useAuthCopy();
  useEffect(()=>{
    document.title='Vefa · '+(mode==='register'?c.register:c.login);
    document.querySelector('meta[name=description]')?.setAttribute('content',mode==='register'?c.registerSubtitle:c.loginSubtitle);
  },[c,mode]);
  return <main className="auth-layout">
    <div className="auth-main">
      <header className="auth-header"><Brand/><LanguageControl/></header>
      <div className="auth-area"><BackLink/>{mode==='register'?<RegistrationForm/>:<AuthForm key={mode} mode={mode}/>}</div>
    </div>
    <AuthVisual/>
  </main>;
}

function SessionScreen() {
  const { copy:c }=useAuthCopy();
  const {phase}=useSelector(selectAuth);
  const unavailable=phase==='unavailable';
  return <main className="session-shell">
    <div className="session-card">
      <Brand/>
      {!unavailable&&<LoaderCircle size={32} className="spinner session-icon" aria-hidden/>}
      <h1>{unavailable?c.sessionError:c.checking}</h1>
      {unavailable&&<><p>{c.connection}</p><Button onClick={()=>retrySession().catch(()=>{})}>{c.retry}</Button><Link to="/login" className="auth-text-link">{c.login}</Link></>}
    </div>
  </main>;
}

export function RequireRole({ role, children }) {
  const auth=useSelector(selectAuth);
  if(auth.phase==='idle'||auth.phase==='checking'||auth.phase==='unavailable') return <SessionScreen/>;
  if(auth.phase!=='authenticated') return <Navigate to="/login" replace/>;
  if(auth.user.role!==role) return <Navigate to={workspacePath(auth.user.role)} replace/>;
  return children;
}

export function Workspace({ admin=false }) {
  const { copy:c, locale }=useAuthCopy();
  const {user}=useSelector(selectAuth);
  const {reveal}=useAnimation();
  const [signingOut,setSigningOut]=useState(false);
  const [verifying,setVerifying]=useState(false);
  const [message,setMessage]=useState(null);
  const logoutPending=useRef(false);
  const verifyPending=useRef(false);
  useEffect(()=>{document.title='Vefa · '+(admin?c.adminDashboard:c.dashboard);},[admin,c]);
  async function signOut(){
    if(logoutPending.current)return;
    logoutPending.current=true;
    setSigningOut(true);setMessage(null);
    try{await logout();}catch{setMessage({error:true,key:'logoutError'});}
    finally{logoutPending.current=false;setSigningOut(false);}
  }
  async function verify(){
    if(verifyPending.current)return;
    verifyPending.current=true;setVerifying(true);setMessage(null);
    try{await verifyProfile();setMessage({key:'verified',error:false});}
    catch(error){setMessage({key:labelError(error),error:true});}
    finally{verifyPending.current=false;setVerifying(false);}
  }
  return <main className="account-page">
    <header className="account-header"><Brand/><div><LanguageControl/><Button icon={LogOut} variant="secondary" onClick={signOut} loading={signingOut}>{signingOut?c.loggingOut:c.logout}</Button></div></header>
    <div className="account-shell">
      <BackLink/>
      <m.section className="account-hero" {...reveal()}>
        <div className="account-hero-content">
          <span className="account-role"><ShieldCheck size={17} aria-hidden/>{admin?c.admin:c.owner}</span>
          <h1>{c.welcome}{locale==="ar"?"، ":", "}{user.name}</h1>
          <p>{c.signedInHelp}</p>
        </div>
        <span className="account-success"><CheckCircle2 size={30} aria-hidden/><span>{c.signedIn}</span></span>
      </m.section>
      <m.section className="account-profile" {...reveal(.15)}>
        <div className="account-profile-top"><h2>{c.profileTitle}</h2><Status>{c.active}</Status></div>
        <dl><div><dt>{c.name}</dt><dd>{user.name}</dd></div><div><dt>{c.email}</dt><dd dir="ltr">{user.email}</dd></div><div><dt>{c.account}</dt><dd>{admin?c.admin:c.owner}</dd></div></dl>
        <Button variant="secondary" icon={ShieldCheck} onClick={verify} loading={verifying}>{verifying?c.verifying:c.verify}</Button>
        {message&&<p role={message.error?'alert':'status'} className={message.error?'auth-alert':'account-message'}>{c[message.key]}</p>}
      </m.section>
    </div>
  </main>;
}

export function AdminWorkspace() { return <RequireRole role="super_admin"><Workspace admin/></RequireRole>; }
