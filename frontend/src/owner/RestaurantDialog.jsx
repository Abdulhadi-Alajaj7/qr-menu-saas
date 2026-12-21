import { useEffect, useId, useRef, useState } from 'react';
import { Archive, Store, X, LoaderCircle } from 'lucide-react';
import { m } from 'motion/react';
import { Button } from '../design-system/primitives.jsx';
import { useAnimation } from '../design-system/motion.jsx';
import { useLocale } from '../design-system/locale.jsx';
import { ownerCopy } from './copy.js';
import { currencies, menuLocales, menuLocaleNames, initialRestaurant, slugFromName, validateRestaurant, readRestaurant, saveRestaurant, archiveRestaurant, restaurantError } from './data.js';

export function Modal({ title, children, busy, onClose, icon:Icon=Store, compact=false }) {
  const ref=useRef(null);
  const titleId=useId(), {locale}=useLocale(), c=ownerCopy[locale], {reduced}=useAnimation();
  useEffect(()=>{
    const dialog=ref.current, opener=document.activeElement;
    dialog.showModal();
    return ()=>{
      if(dialog.open)dialog.close();
      if(opener?.isConnected)opener.focus();
    };
  },[]);
  return <dialog ref={ref} className={'owner-dialog'+(compact?' compact':'')} aria-labelledby={titleId}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}
    onClick={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <m.div className="owner-dialog-inner" initial={reduced?false:{opacity:0,y:18,scale:.98}} animate={{opacity:1,y:0,scale:1}} transition={{duration:reduced?0:.32,ease:[.22,1,.36,1]}}>
      <div className="owner-dialog-head"><div className="owner-modal-icon"><Icon size={21}/></div>
        <h2 id={titleId}>{title}</h2><button type="button" className="owner-icon-button" aria-label={c.close} disabled={busy} onClick={onClose}><X size={22}/></button></div>
      {children}
    </m.div>
  </dialog>;
}

export function FormField({label,hint,error,children}) {
  const id=useId();
  return <div className="owner-field"><label htmlFor={id}>{label}</label>{children({id,'aria-invalid':error?true:undefined,'aria-describedby':hint||error?id+'-hint':undefined})}
    {(error||hint)&&<p id={id+'-hint'} className={error?'owner-field-error':'owner-hint'}>{error||hint}</p>}</div>;
}

export function RestaurantEditor({restaurantId,onClose,onDone}) {
  const {locale}=useLocale(), c=ownerCopy[locale];
  const editing=!!restaurantId;
  const [values,setValues]=useState(()=>initialRestaurant(locale));
  const [loading,setLoading]=useState(editing);
  const [loadError,setLoadError]=useState(null);
  const [attempt,setAttempt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [submitted,setSubmitted]=useState(false);
  const [error,setError]=useState(null);
  const manualSlug=useRef(false), pending=useRef(false), formRef=useRef(null);
  useEffect(()=>{
    if(!editing)return;
    const controller=new AbortController();
    setLoading(true);setLoadError(null);
    readRestaurant(restaurantId,controller.signal).then(restaurant=>{
      if(!controller.signal.aborted){setValues(initialRestaurant(locale,restaurant));setLoading(false);}
    }).catch(err=>{if(!controller.signal.aborted){setLoadError(restaurantError(err));setLoading(false);}});
    return ()=>controller.abort();
  },[restaurantId,attempt]); // Locale switching changes labels, not existing form drafts.
  const errors=submitted?validateRestaurant(values,editing):{};
  function set(name,value){
    setError(null);
    setValues(v=>{
      const next={...v,[name]:value};
      if(name==='name'&&!editing&&!manualSlug.current)next.slug=slugFromName(value);
      if(name==='defaultLocale'&&!v.enabledLocales.includes(value))next.enabledLocales=[...v.enabledLocales,value];
      return next;
    });
  }
  function toggleLanguage(lang){
    if(lang===values.defaultLocale)return;
    set('enabledLocales',values.enabledLocales.includes(lang)?values.enabledLocales.filter(x=>x!==lang):[...values.enabledLocales,lang]);
  }
  async function submit(event) {
    event.preventDefault();if(pending.current)return;
    setSubmitted(true);setError(null);
    const invalid=validateRestaurant(values,editing);
    if(Object.keys(invalid).length){formRef.current?.querySelector('[name="'+Object.keys(invalid)[0]+'"]')?.focus();return;}
    pending.current=true;setBusy(true);
    try{await saveRestaurant({id:restaurantId,values});onDone(editing?'updated':'created');}
    catch(err){setError(restaurantError(err));}
    finally{pending.current=false;setBusy(false);}
  }
  const names=new Intl.DisplayNames([locale],{type:'currency'});
  return <Modal title={editing?c.editTitle:c.createTitle} busy={busy} onClose={onClose}>
    <p className="owner-dialog-intro">{editing?c.editHelp:c.createHelp}</p>
    {loading?<div className="owner-loading" role="status"><LoaderCircle className="spinner" size={24}/>{c.loading}</div>:
      loadError?<div className="owner-dialog-error"><p role="alert">{c[loadError]}</p><Button variant="secondary" onClick={()=>setAttempt(a=>a+1)}>{c.refresh}</Button></div>:
    <form ref={formRef} noValidate onSubmit={submit} className="owner-form">
      <fieldset disabled={busy}>
        <FormField label={c.name} error={c[errors.name]}>{props=><input {...props} name="name" required autoFocus value={values.name} maxLength={120} placeholder={c.namePlaceholder} onChange={e=>set('name',e.target.value)}/>}</FormField>
        <div className="owner-form-grid">
          <FormField label={c.slug} hint={c.slugHelp} error={c[errors.slug]}>{props=><input {...props} name="slug" dir="ltr" disabled={editing} required maxLength={80} value={values.slug} placeholder={c.slugPlaceholder} onChange={e=>{manualSlug.current=true;set('slug',e.target.value.toLowerCase());}}/>}</FormField>
          <FormField label={c.currency} hint={c.currencyHelp} error={c[errors.currency]}>{props=><select {...props} name="currency" required disabled={editing} value={values.currency} onChange={e=>set('currency',e.target.value)}><option value="" disabled>{c.currencyPrompt}</option>{currencies.map(code=><option value={code} key={code}>{code} · {names.of(code)}</option>)}</select>}</FormField>
        </div>
        <FormField label={c.description+' ('+c.optional+')'} error={c[errors.description]}>{props=><textarea {...props} name="description" value={values.description} rows={3} maxLength={1000} placeholder={c.descriptionPlaceholder} onChange={e=>set('description',e.target.value)}/>}</FormField>
        <div className="owner-form-grid">
          <FormField label={c.phone+' ('+c.optional+')'} error={c[errors.phone]}>{props=><input {...props} name="phone" type="tel" dir="ltr" value={values.phone} maxLength={40} onChange={e=>set('phone',e.target.value)}/>}</FormField>
          <FormField label={c.address+' ('+c.optional+')'} error={c[errors.address]}>{props=><input {...props} name="address" value={values.address} maxLength={300} onChange={e=>set('address',e.target.value)}/>}</FormField>
        </div>
        <div className="owner-form-grid owner-languages-grid">
          <FormField label={c.defaultLanguage}>{props=><select {...props} name="defaultLocale" value={values.defaultLocale} onChange={e=>set('defaultLocale',e.target.value)}>{menuLocales.map(lang=><option value={lang} key={lang}>{menuLocaleNames[lang]}</option>)}</select>}</FormField>
          <fieldset className="owner-lang-options"><legend>{c.languages}</legend><div>{menuLocales.map(lang=><label key={lang} className="owner-lang-check"><input type="checkbox" name="enabledLocales" disabled={lang===values.defaultLocale} checked={values.enabledLocales.includes(lang)} onChange={()=>toggleLanguage(lang)}/><span>{menuLocaleNames[lang]}</span></label>)}</div><p className={errors.enabledLocales?'owner-field-error':'owner-hint'}>{c[errors.enabledLocales]||c.defaultHelp}</p></fieldset>
        </div>
        {editing&&<FormField label={c.status} hint={c.statusHelp}>{props=><select {...props} name="status" value={values.status} onChange={e=>set('status',e.target.value)}><option value="active">{c.active}</option><option value="inactive">{c.inactive}</option></select>}</FormField>}
      </fieldset>
      {error&&<div role="alert" className="auth-alert">{c[error]}</div>}
      <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={onClose}>{c.cancel}</Button><Button type="submit" loading={busy}>{busy?c.saving:editing?c.save:c.create}</Button></div>
    </form>}
  </Modal>;
}

export function ArchiveDialog({restaurant,onClose,onDone}) {
  const {locale}=useLocale(),c=ownerCopy[locale];
  const [busy,setBusy]=useState(false),[error,setError]=useState(null);
  const pending=useRef(false);
  async function confirm(){
    if(pending.current)return;pending.current=true;setBusy(true);setError(null);
    try{await archiveRestaurant(restaurant.id);onDone('archived');}
    catch(err){setError(restaurantError(err));}
    finally{pending.current=false;setBusy(false);}
  }
  return <Modal title={c.archiveTitle} busy={busy} onClose={onClose} icon={Archive} compact>
    <strong className="owner-archive-name">{restaurant.name}</strong><p className="owner-dialog-intro">{c.archiveText}</p>
    {error&&<p className="auth-alert" role="alert">{c[error]}</p>}
    <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={onClose}>{c.cancel}</Button><Button className="owner-danger-button" loading={busy} onClick={confirm}>{busy?c.archiving:c.confirmArchive}</Button></div>
  </Modal>;
}
