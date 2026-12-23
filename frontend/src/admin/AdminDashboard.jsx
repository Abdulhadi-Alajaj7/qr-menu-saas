import {useEffect,useState} from 'react';
import {useSelector} from 'react-redux';
import {Link,NavLink,Navigate,Route,Routes,useLocation} from 'react-router-dom';
import {m,AnimatePresence} from 'motion/react';
import {Gift,LayoutDashboard,Users,CreditCard,Bell,History,Settings,LogOut,ArrowUpRight,ShieldCheck,Menu,X} from 'lucide-react';
import {LanguageControl,RequireRole} from '../auth/AuthPages.jsx';
import {selectAuth} from '../auth/store.js';
import {logout} from '../auth/client.js';
import {useAdmin,Button,Feedback} from './ui.jsx';
import Overview from './Overview.jsx';
import Merchants from './Merchants.jsx';
import Commercial from './Commercial.jsx';
import {Audit,Reminders} from './Activity.jsx';
import './admin.css';
const items=[['overview','/admin',LayoutDashboard],['merchants','/admin/merchants',Users],['billing','/admin/billing',CreditCard],['reminders','/admin/reminders',Bell],['audit','/admin/audit',History],['settings','/admin/settings',Settings]];
function AdminShell(){
 const {user}=useSelector(selectAuth),{c}=useAdmin(),location=useLocation(),[busy,setBusy]=useState(false),[error,setError]=useState(null),[open,setOpen]=useState(false);
 const current=items.find(([,path])=>path===location.pathname)?.[0]??'overview';
 useEffect(()=>{document.title='Vefa · '+c[current];setOpen(false);},[location.pathname,c,current]);
 async function signout(){if(busy)return;setBusy(true);setError(null);try{await logout();}catch{setError(c.failed);}finally{setBusy(false);}}
 function nav(){return items.map(([key,path,Icon])=><NavLink key={key} end={key==='overview'} to={path} className={({isActive})=>'va-nav-link'+(isActive?' active':'')}><Icon size={20}/><span>{c[key]}</span></NavLink>);}
 return <div className="va-shell"><a href="#va-main" className="skip-link">{c.menu}</a>
 <aside className="va-sidebar"><Link to="/admin" className="va-brand"><span><Gift size={25}/></span><b dir="ltr">Vefa<span>.</span></b></Link><div className="va-role"><ShieldCheck size={15}/><span>{c.panel}</span></div><nav aria-label={c.menu}>{nav()}</nav><div className="va-sidebar-bottom"><Link to="/" className="va-nav-link"><ArrowUpRight size={19}/>{c.goToSite}</Link><div className="va-admin-user"><div className="va-avatar">{user.name.slice(0,2).toUpperCase()}</div><div><strong>{user.name}</strong><small dir="ltr">{user.email}</small></div></div><Button variant="sidebar" disabled={busy} onClick={signout}><LogOut size={18}/>{c.logout}</Button></div></aside>
 <div className="va-main-shell"><header className="va-topbar"><div className="va-top-title"><button className="va-mobile-toggle va-icon-button" aria-label={c.menu} aria-expanded={open} onClick={()=>setOpen(x=>!x)}>{open?<X/>:<Menu/>}</button><span>{c.panel}</span><b>{c[current]}</b></div><div className="va-top-actions"><LanguageControl/><Button variant="secondary" className="va-mobile-logout" disabled={busy} onClick={signout}><LogOut size={17}/>{c.logout}</Button></div></header>
 <AnimatePresence>{open&&<m.nav className="va-mobile-nav" aria-label={c.menu} initial={{opacity:0,y:-10}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-10}}>{nav()}</m.nav>}</AnimatePresence>
 <main id="va-main" className="va-content"><Feedback error message={error}/><Routes><Route index element={<Overview user={user}/>}/><Route path="merchants" element={<Merchants/>}/><Route path="billing" element={<Commercial key="billing" section="billing"/>}/><Route path="reminders" element={<Reminders/>}/><Route path="audit" element={<Audit/>}/><Route path="settings" element={<Commercial key="settings" section="settings"/>}/><Route path="commercial" element={<Navigate to="/admin/billing" replace/>}/><Route path="*" element={<Navigate to="/admin" replace/>}/></Routes></main></div></div>;
}
export default function AdminDashboard(){return <RequireRole role="super_admin"><AdminShell/></RequireRole>;}
