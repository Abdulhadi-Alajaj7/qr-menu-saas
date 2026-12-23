import { useEffect,useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import { useLocale } from '../design-system/locale.jsx';
import { api } from '../auth/client.js';
import { commercialCopy } from './copy.js';
import './commercial.css';
export function useCommercial(){const l=useLocale();return {...l,c:commercialCopy[l.locale]};}
export function waLink(number,message){
  return /^[1-9]\d{7,14}$/.test(number??'')?'https://wa.me/'+number+'?text='+encodeURIComponent(message):null;
}
export function usePublicSettings(){
  const [settings,setSettings]=useState(null);
  useEffect(()=>{
    const ctrl=new AbortController();
    api.get('/loyalty/settings',{signal:ctrl.signal}).then(({data})=>{if(!ctrl.signal.aborted)setSettings(data);}).catch(()=>{
      if(!ctrl.signal.aborted)setSettings({contactPhone:'',plans:[]});
    });
    return()=>ctrl.abort();
  },[]);
  return settings;
}
function money(price,currency,locale){
  try{const format=new Intl.NumberFormat(locale,{style:'currency',currency});return format.format(price/10**format.resolvedOptions().maximumFractionDigits);}catch{return '—';}
}
export function Plans(){
  const {c,locale}=useCommercial(),data=usePublicSettings();
  const plans=['monthly','semiannual','annual'].map(term=>data?.plans?.find(p=>p.term===term)??{term});
  return <section id="plans" className="lo-section lo-shell"><div className="lo-section-head"><h2>{c.plans}</h2><p>{c.plansIntro}</p></div><div className="commercial-plans">{plans.map(p=><article key={p.term} className="commercial-plan"><h3>{c[p.term]}</h3>{p.offer&&<small className="commercial-offer">{c.offer} · {new Date(p.offer.end).toLocaleDateString(locale)}</small>}<strong>{p.priceMinor==null?c.contactPrice:money(p.offer?.priceMinor??p.priceMinor,p.currency,locale)}</strong>{p.offer&&<s>{money(p.priceMinor,p.currency,locale)}</s>}<Link className="lo-btn lo-secondary" to={'/register?plan='+p.term}>{c.choose}</Link></article>)}</div></section>;
}
export function RegistrationForm(){
  const {c,locale}=useCommercial(),data=usePublicSettings();
  const [name,setName]=useState(''),[business,setBusiness]=useState(''),[phone,setPhone]=useState('');
  const plan=new URLSearchParams(window.location.search).get('plan');
  const chosen=['monthly','semiannual','annual'].includes(plan)?c[plan]:'';
  const number=phone.trim().replace(/[\s()-]/g,'').replace(/^\+/,'');
  const message=[c.message,c.name+': '+name.trim(),c.business+': '+business.trim(),c.phone+': +'+number,c.language+': '+locale,chosen?c.term+': '+chosen:''].filter(Boolean).join('\n');
  const href=waLink(data?.contactPhone,message);
  return <div className="auth-form-card commercial-register"><h1>{c.request}</h1><p>{c.intro}</p><form onSubmit={e=>{e.preventDefault();if(href&&/^[1-9]\d{7,14}$/.test(number)&&name.trim()&&business.trim())window.location.assign(href);}}>
    <label>{c.name}<input required maxLength={120} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>{c.business}<input required maxLength={120} autoComplete="organization" value={business} onChange={e=>setBusiness(e.target.value)}/></label>
    <label>{c.phone}<input required type="tel" dir="ltr" autoComplete="tel" placeholder="+90…" maxLength={24} value={phone} onChange={e=>setPhone(e.target.value)}/></label>
    <button className="button button--primary" disabled={!href||!/^[1-9]\d{7,14}$/.test(number)} type="submit"><MessageCircle size={20}/>{c.send}</button>
    {!data?<p role="status">{c.loading}</p>:!href?<p role="status">{c.unavailable}</p>:null}
  </form><Link to="/login">{commercialCopy[locale].account}</Link></div>;
}
