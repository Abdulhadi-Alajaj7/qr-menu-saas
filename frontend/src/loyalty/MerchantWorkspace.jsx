import {useEffect,useState} from 'react';
import { Link, NavLink, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import {LayoutDashboard,Gift,Users,History,ChartNoAxesCombined,UserRoundCog,ScanLine,Settings,Menu,Bell,LockKeyhole} from 'lucide-react';
import {Overview,ProgramEditor,Records,Staff} from '../program/OwnerPages.jsx';
import Analytics,{analyticsCopy} from '../program/Analytics.jsx';
import {CashierScreen} from '../program/Cashier.jsx';
import Marketing from '../marketing/Marketing.jsx';
import {marketingCopy} from '../marketing/copy.js';
import {useProgram,useResource,Loading,Notice} from '../program/ui.jsx';
import {api,logout} from '../auth/client.js';
import { LanguageControl,RequireRole } from '../auth/AuthPages.jsx';
import {useCommercial,usePublicSettings,waLink} from './public.jsx';

function Account({merchant,onChanged}){
 const {c,locale}=useCommercial(),m=marketingCopy[locale],settings=usePublicSettings();
 const [note,setNote]=useState(null),[busy,setBusy]=useState(false),[currentPassword,setCurrent]=useState(''),[newPassword,setNew]=useState(''),[confirmation,setConfirmation]=useState('');
 const href=waLink(settings?.contactPhone,c.renewMessage);
 async function change(e){
  e.preventDefault();if(busy)return;setNote(null);
  const count=[...newPassword].length;
  if(count<15||count>128){setNote({text:m.passwordLength,error:true});return;}
  if(currentPassword===newPassword){setNote({text:m.passwordSame,error:true});return;}
  if(newPassword!==confirmation){setNote({text:m.passwordMismatch,error:true});return;}
  setBusy(true);
  try{
   const {data}=await api.post('/loyalty/me/password',{currentPassword,newPassword});
   if(!data.merchant||data.merchant.mustChangePassword!==false)throw Error('Invalid response');
   setCurrent('');setNew('');setConfirmation('');setNote({text:m.passwordChanged});
   onChanged(data.merchant,true);
  }catch(err){
   const code=err.response?.data?.error?.code;
   setNote({text:code==='INVALID_PASSWORD'?m.passwordWrong:code==='VALIDATION_ERROR'?m.passwordLength:code==='CONCURRENT_CHANGE'?m.error:c.failed,error:true});
  }finally{setBusy(false);}
 }
 async function consent(){if(busy)return;setBusy(true);setNote(null);try{const {data}=await api.patch('/loyalty/me/consent',{reminderConsent:!merchant.reminderConsent});onChanged(data.merchant,false);setNote({text:c.saved});}catch{setNote({text:c.failed,error:true});}finally{setBusy(false);}}
 return <div className="vp-account"><h1>{c.account}</h1>{merchant.mustChangePassword&&<div className="vp-panel vm-lock"><span className="vp-event-icon"><LockKeyhole size={24}/></span><strong>{m.passwordLocked}</strong></div>}<Notice error={note?.error}>{note?.text}</Notice>
 <section className="commercial-panel"><h2>{merchant.businessName}</h2><p>{merchant.name} · <span dir="ltr">+{merchant.phone}</span></p><h3>{c.manage}: {c[merchant.term]}{merchant.status!==merchant.term?' · '+c[merchant.status]:''}</h3><p>{c.ends}: {new Date(merchant.periodEnd).toLocaleString(locale)}</p><p>{Math.max(0,Math.ceil((new Date(merchant.periodEnd)-Date.now())/86400000))} {c.days}</p>{merchant.status==='expired'?<p role="alert">{c.expiredNote}</p>:null}{href&&<a className="vp-btn secondary" href={href} target="_blank" rel="noreferrer">{c.renew}</a>}</section>
 <section className="commercial-panel"><h2>{c.changePassword}</h2>{merchant.mustChangePassword&&<p>{c.passwordHint}</p>}<form className="vp-form" onSubmit={change} noValidate><label>{c.current}<input type="password" autoComplete="current-password" required value={currentPassword} onChange={e=>setCurrent(e.target.value)}/></label><label>{c.newPassword}<input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={newPassword} onChange={e=>setNew(e.target.value)}/></label><label>{m.confirmPassword}<input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label><button disabled={busy||!currentPassword||!newPassword||!confirmation} className="vp-btn primary" type="submit">{busy?m.processing:c.save}</button></form></section>
 <section className="commercial-panel"><button disabled={busy} className="vp-btn secondary" onClick={consent}>{merchant.reminderConsent?c.optOut:c.optIn}</button></section><Link to="/">{c.back}</Link></div>;
}
const links=[['overview','',LayoutDashboard],['analytics','/analytics',ChartNoAxesCombined],['program','/program',Gift],['customers','/customers',Users],['activity','/activity',History],['marketing','/marketing',Bell],['staff','/staff',UserRoundCog],['cashier','/cashier',ScanLine],['account','/account',Settings]];
function LockedContent({merchant,onChanged}){
 const path=useLocation().pathname;
 if(path!=='/dashboard/account')return <Navigate to="/dashboard/account" replace/>;
 return <Account merchant={merchant} onChanged={onChanged}/>;
}
function MerchantWorkspace(){
 const {c,locale}=useProgram(),m=marketingCopy[locale],r=useResource('/loyalty/me'),[menu,setMenu]=useState(false),[error,setError]=useState(false),[override,setOverride]=useState(null),[unlocked,setUnlocked]=useState(false);
 const navigate=useNavigate(),merchant=override??r.data?.merchant;
 const locked=Boolean(merchant&&(merchant.status==='expired'||merchant.mustChangePassword||merchant.accountStatus==='inactive'));
 const visible=locked?links.filter(([key])=>key==='account'):merchant?links:[];
 function changed(updated,passwordChanged){
  setOverride(updated);
  if(passwordChanged&&!updated.mustChangePassword&&updated.status!=='expired'&&updated.accountStatus!=='inactive'){setUnlocked(true);navigate('/dashboard',{replace:true});}
 }
 const navigation=visible.map(([key,path,Icon])=><NavLink key={key} end={!path} to={'/dashboard'+path} onClick={()=>setMenu(false)}><Icon size={20}/>{key==='marketing'?m.marketing:key==='analytics'?analyticsCopy[locale].title:c[key]}</NavLink>);
 return <div className="vp-shell"><aside className="vp-sidebar"><Link to="/" className="vp-brand"><Gift size={24}/><b dir="ltr">Vefa<span>.</span></b></Link><p>{c.merchant}</p><nav>{navigation}</nav><button className="vp-btn outline-light vp-logout" onClick={()=>logout().catch(()=>setError(true))}>{c.logout}</button></aside><div className="vp-main"><header className="vp-top"><button className="vp-mobile-menu vp-btn secondary" aria-label={c.menu} onClick={()=>setMenu(v=>!v)}><Menu size={22}/></button><strong>{merchant?.businessName??c.merchant}</strong><div className="vp-actions"><LanguageControl/><button className="vp-btn secondary vp-mobile-menu" onClick={()=>logout().catch(()=>setError(true))}>{c.logout}</button></div></header>{menu&&<nav className="vp-mobile-nav">{navigation}</nav>}<main className="vp-content"><Notice error>{error?c.error:null}</Notice>{unlocked&&<Notice>{m.passwordChanged}</Notice>}
 {merchant?(locked?<LockedContent merchant={merchant} onChanged={changed}/>:<Routes><Route index element={<Overview merchant={merchant}/>}/><Route path="analytics" element={<Analytics/>}/><Route path="program" element={<ProgramEditor merchant={merchant}/>}/><Route path="customers" element={<Records key="cards" kind="cards"/>}/><Route path="activity" element={<Records key="events" kind="events"/>}/><Route path="marketing" element={<Marketing/>}/><Route path="staff" element={<Staff/>}/><Route path="cashier" element={<CashierScreen/>}/><Route path="account" element={<Account merchant={merchant} onChanged={changed}/>}/><Route path="*" element={<Navigate to="/dashboard" replace/>}/></Routes>):<Loading resource={r}>{()=>null}</Loading>}
 </main></div></div>;
}
export default MerchantWorkspace;
export function ProtectedMerchantWorkspace(){return <RequireRole role="owner"><MerchantWorkspace/></RequireRole>;}
