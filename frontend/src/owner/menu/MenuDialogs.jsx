import {useEffect,useRef,useState} from 'react';
import {Archive,Check,Layers3,LoaderCircle,Utensils} from 'lucide-react';
import {m} from 'motion/react';
import {Button} from '../../design-system/primitives.jsx';
import {useAnimation} from '../../design-system/motion.jsx';
import {useLocale} from '../../design-system/locale.jsx';
import {menuLocales,menuLocaleNames} from '../data.js';
import {Modal,FormField} from '../RestaurantDialog.jsx';
import {menuCopy} from './copy.js';
import {archiveMenuItem,fractionDigits,getMenuItem,initialMenuDraft,isManagedImage,localizedName,menuError,menuPayload,validateMenuDraft,writeMenuItem} from './data.js';

const categoryStateKey={archived:'archivedCategory',missing:'missingCategory',inactive:'hiddenCategory'};
export function MenuEditor({restaurant,kind,itemId,categories,categoryId,onClose,onDone}){
 const {locale}=useLocale(),c=menuCopy[locale],{press,reveal}=useAnimation();
 const product=kind==='products',editing=!!itemId;
 const [original,setOriginal]=useState(null),[draft,setDraft]=useState(()=>initialMenuDraft(kind,restaurant,null,categoryId));
 const [language,setLanguage]=useState(restaurant.defaultLocale),[loading,setLoading]=useState(editing),[loadError,setLoadError]=useState(null),[attempt,setAttempt]=useState(0);
 const [submitted,setSubmitted]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(null);
 const pending=useRef(false),formRef=useRef(null);
 useEffect(()=>{
  if(!editing)return;
  const controller=new AbortController();setLoading(true);setLoadError(null);
  getMenuItem(restaurant.id,kind,itemId,controller.signal).then(record=>{
   if(controller.signal.aborted)return;
   setOriginal(record);setDraft(initialMenuDraft(kind,restaurant,record));setLoading(false);
  }).catch(err=>{if(!controller.signal.aborted){setLoadError(menuError(err));setLoading(false);}});
  return ()=>controller.abort();
 },[restaurant.id,kind,itemId,attempt]);
 const errors=submitted?validateMenuDraft(kind,draft,restaurant,categories,original):{};
 const set=(field,value)=>{setError(null);setDraft(d=>({...d,[field]:value}));};
 const translate=(field,value)=>{setError(null);setDraft(d=>({...d,[field]:{...d[field],[language]:value}}));};
 const langOrder=[restaurant.defaultLocale,...menuLocales.filter(l=>l!==restaurant.defaultLocale)];
 const missing=original?.categoryId&&!categories.some(x=>x.id===original.categoryId);
 const managed=isManagedImage(original?.imageUrl);
 async function submit(event){
  event.preventDefault();if(pending.current)return;setSubmitted(true);setError(null);
  const invalid=validateMenuDraft(kind,draft,restaurant,categories,original);
  if(Object.keys(invalid).length){
   const first=Object.keys(invalid)[0];
   formRef.current?.querySelector('[name="'+(['name','description'].includes(first)?first+'-'+language:first)+'"]')?.focus();return;
  }
  const payload=menuPayload(kind,draft,restaurant,original);
  if(editing&&!Object.keys(payload).length){onDone('noChanges');return;}
  pending.current=true;setBusy(true);
  try{await writeMenuItem(restaurant.id,kind,itemId,payload);onDone(product?(editing?'productUpdated':'productCreated'):(editing?'categoryUpdated':'categoryCreated'));}
  catch(err){setError(menuError(err));}
  finally{pending.current=false;setBusy(false);}
 }
 const title=product?(editing?c.editProduct:c.newProduct):(editing?c.editCategory:c.newCategory);
 return <Modal title={title} icon={product?Utensils:Layers3} busy={busy} onClose={onClose}>
  {loading?<div className="owner-loading" role="status"><LoaderCircle className="spinner" size={24}/>{c.loading}</div>:
   loadError?<div className="owner-dialog-error"><p role="alert">{c[loadError]}</p><Button variant="secondary" onClick={()=>setAttempt(x=>x+1)}>{c.refresh}</Button></div>:
   <form className="owner-form menu-editor" ref={formRef} noValidate onSubmit={submit}>
    <fieldset disabled={busy}>
     {product&&<div className="owner-form-grid">
      <FormField label={c.category} error={c[errors.categoryId]} hint={missing?c.categoryStateHelp:undefined}>{props=><select {...props} name="categoryId" value={draft.categoryId} required onChange={e=>set('categoryId',e.target.value)}>
        <option value="" disabled>{c.chooseCategory}</option>
        {missing&&<option value={original.categoryId}>{localizedName(original.categoryName,locale,restaurant.defaultLocale)} · {c[categoryStateKey[original.categoryStatus]??'missingCategory']}</option>}
        {categories.map(category=><option value={category.id} key={category.id}>{localizedName(category.name,locale,restaurant.defaultLocale)}{!category.isActive?' · '+c.inactive:''}</option>)}
      </select>}</FormField>
      <FormField label={c.price+' ('+restaurant.currency+')'} error={c[errors.price]} hint={fractionDigits(restaurant.currency)?c.priceHelp:c.priceWhole}>{props=><input {...props} required name="price" dir="ltr" inputMode="decimal" maxLength={40} placeholder={fractionDigits(restaurant.currency)?'0.00':'0'} value={draft.price} onChange={e=>set('price',e.target.value)}/>}</FormField>
     </div>}
     <section className="menu-translation-block" aria-label={c.translations}>
      <div className="menu-translation-head"><h3>{c.translations}</h3><span>{menuLocales.filter(l=>draft.name[l].trim()).length} / 3</span></div>
      <p className="owner-hint">{c.translationsHelp}</p>
      <div className="menu-language-tabs" role="group" aria-label={c.translations}>
       {langOrder.map(lang=><m.button type="button" key={lang} {...press} disabled={busy} aria-pressed={language===lang} onClick={()=>setLanguage(lang)}><span>{menuLocaleNames[lang]}</span>{draft.name[lang].trim()&&<Check aria-hidden size={14}/>}</m.button>)}
      </div>
      <m.div key={language} className="menu-language-fields" {...reveal()}>
       <p className="menu-lang-context">{language===restaurant.defaultLocale?c.defaultLanguage:!restaurant.enabledLocales.includes(language)?c.translationNotEnabled:menuLocaleNames[language]}</p>
       <FormField label={(product?c.productName:c.categoryName)+' · '+menuLocaleNames[language]} error={c[errors.name]}>{props=><input {...props} name={'name-'+language} dir={language==='ar'?'rtl':'ltr'} value={draft.name[language]} maxLength={120} onChange={e=>translate('name',e.target.value)}/>}</FormField>
       {product&&<FormField label={c.description+' · '+menuLocaleNames[language]} error={c[errors.description]}>{props=><textarea {...props} name={'description-'+language} dir={language==='ar'?'rtl':'ltr'} rows={3} maxLength={2000} value={draft.description[language]} onChange={e=>translate('description',e.target.value)}/>}</FormField>}
      </m.div>
     </section>
     {product&&(managed?<p className="owner-hint">{c.managedImage}</p>:<FormField label={c.image} hint={c.imageHelp} error={c[errors.imageUrl]}>{props=><input {...props} name="imageUrl" dir="ltr" type="url" maxLength={2048} placeholder="https://…" value={draft.imageUrl} onChange={e=>set('imageUrl',e.target.value)}/>}</FormField>)}
     <div className="owner-form-grid">
      <FormField label={c.sort} hint={c.sortHelp} error={c[errors.sortOrder]}>{props=><input {...props} name="sortOrder" dir="ltr" inputMode="numeric" maxLength={7} value={draft.sortOrder} onChange={e=>set('sortOrder',e.target.value)}/>}</FormField>
      <FormField label={c.status} hint={product?c.productStatusHelp:c.categoryStatusHelp}>{props=><select {...props} name="enabled" value={draft.enabled?'true':'false'} onChange={e=>set('enabled',e.target.value==='true')}><option value="true">{product?c.available:c.active}</option><option value="false">{product?c.unavailable:c.inactive}</option></select>}</FormField>
     </div>
    </fieldset>
    {error&&<div role="alert" className="auth-alert">{c[error]}</div>}
    <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={onClose}>{c.cancel}</Button><Button type="submit" loading={busy}>{busy?c.saving:editing?c.save:product?c.createProduct:c.createCategory}</Button></div>
   </form>}
 </Modal>;
}

export function MenuArchive({restaurant,kind,item,onClose,onDone}){
 const {locale}=useLocale(),c=menuCopy[locale],product=kind==='products';
 const [busy,setBusy]=useState(false),[error,setError]=useState(null),pending=useRef(false);
 async function confirm(){
  if(pending.current)return;pending.current=true;setBusy(true);setError(null);
  try{await archiveMenuItem(restaurant.id,kind,item.id);onDone(product?'productArchived':'categoryArchived');}
  catch(err){setError(menuError(err));}finally{pending.current=false;setBusy(false);}
 }
 return <Modal title={product?c.archiveProduct:c.archiveCategory} icon={Archive} busy={busy} onClose={onClose} compact>
  <strong className="owner-archive-name" dir="auto">{localizedName(item.name,locale,restaurant.defaultLocale)}</strong>
  <p className="owner-dialog-intro">{product?c.productArchiveHelp:c.categoryArchiveHelp}</p>
  {error&&<p className="auth-alert" role="alert">{c[error]}</p>}
  <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={onClose}>{c.cancel}</Button><Button className="owner-danger-button" loading={busy} onClick={confirm}>{busy?c.archiving:c.confirmArchive}</Button></div>
 </Modal>;
}
