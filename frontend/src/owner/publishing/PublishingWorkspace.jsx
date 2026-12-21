import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {m} from 'motion/react';
import {ArrowLeft,ArrowRight,Check,Clipboard,Download,ExternalLink,Eye,ImagePlus,Monitor,Palette,QrCode,RefreshCw,Save,Smartphone,Store,Utensils,RadioTower,ImageIcon,BarChart3} from 'lucide-react';
import {useLocale} from '../../design-system/locale.jsx';
import {useAnimation} from '../../design-system/motion.jsx';
import {Button,Skeleton,Status,Toast} from '../../design-system/primitives.jsx';
import {readRestaurant,menuLocaleNames} from '../data.js';
import {isObjectId,loadManagedPreview} from '../menu/data.js';
import {Modal,FormField} from '../RestaurantDialog.jsx';
import MenuSurface,{MenuImage} from '../../public-menu/MenuSurface.jsx';
import {contrast,isColor} from '../../public-menu/presentation.js';
import MediaDialog from './MediaDialog.jsx';
import {publishingCopy} from './copy.js';
import {analyticsCopy} from '../analytics/copy.js';
import {colorKeys,visibilityKeys,designKeys,designPatch,getPublishing,saveDesign,changePublication,getQr,localLink,loadPreview,previewCategories,publishingError} from './data.js';
import './publishing.css';

const empty={loading:true,data:null,error:null};
function useCopy(){const l=useLocale();return {...l,c:publishingCopy[l.locale]};}
function Back({id}){const {c,direction}=useCopy(),Icon=direction==='rtl'?ArrowRight:ArrowLeft;return <Link className="menu-back" to={'/dashboard/restaurants/'+id+'/menu'}><Icon size={17} aria-hidden/>{c.back}</Link>;}
function PanelTitle({icon:Icon,title,help}){return <div className="pub-panel-title"><span className="pub-panel-icon"><Icon size={21} aria-hidden/></span><div><h2>{title}</h2>{help&&<p>{help}</p>}</div></div>;}
function TemplateOptions({value,onChange,disabled}){
 const {c}=useCopy(),{press}=useAnimation();
 return <div className="pub-template-group" role="group" aria-label={c.template}>{['modern','classic','minimal'].map(key=><m.button type="button" key={key} className={'pub-template '+(value===key?'selected':'')} aria-pressed={value===key} disabled={disabled} onClick={()=>onChange(key)} {...press}>
  <span className={'pub-template-art template-'+key} aria-hidden><i/><span><b/><b/><b/></span><span><b/><b/></span></span><span>{c[key]}{value===key&&<Check size={15} aria-hidden/>}</span>
 </m.button>)}</div>;
}
function ColorControl({name,value,onChange,disabled}){
 const {c}=useCopy();
 return <FormField label={c[name]} error={!isColor(value)?c.colorError:undefined}>{props=><div className="pub-color-control">
   <input type="color" aria-label={c[name]+' · '+c.colors} value={isColor(value)?value:'#000000'} disabled={disabled} onChange={e=>onChange(e.target.value)}/>
   <input {...props} name={name} dir="ltr" maxLength={7} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}/>
  </div>}</FormField>;
}
function DesignPanel({draft,onChange,busy}){
 const {c}=useCopy(),{reveal,press}=useAnimation();
 const warning=colorKeys.every(k=>isColor(draft[k]))&&(contrast(draft.backgroundColor,draft.textColor)<4.5||contrast(draft.backgroundColor,draft.accentColor)<4.5);
 return <m.section id="pub-appearance" className="pub-panel pub-design" {...reveal(.08)}>
  <PanelTitle icon={Palette} title={c.appearance} help={c.appearanceHelp}/>
  <div className="pub-control-group"><h3>{c.template}</h3><TemplateOptions value={draft.template} onChange={v=>onChange('template',v)} disabled={busy}/></div>
  <div className="pub-control-group"><h3>{c.font}</h3><div className="pub-fonts" role="group" aria-label={c.font}>{['sans','serif'].map(k=><m.button type="button" key={k} {...press} aria-pressed={draft.fontStyle===k} disabled={busy} onClick={()=>onChange('fontStyle',k)}><span className={'pub-font-sample '+k} aria-hidden>Aa</span>{c[k]}</m.button>)}</div></div>
  <div className="pub-control-group"><h3>{c.colors}</h3><div className="pub-color-grid">{colorKeys.map(key=><ColorControl key={key} name={key} value={draft[key]} onChange={v=>onChange(key,v)} disabled={busy}/>)}</div>{warning&&<p className="pub-contrast" role="status">{c.contrast}</p>}</div>
  <div className="pub-control-group"><h3>{c.visibility}</h3><div className="pub-switches">{visibilityKeys.map(k=><label className="pub-switch-row" key={k}><span>{c[k]}</span><span className="switch"><input type="checkbox" role="switch" checked={draft[k]} disabled={busy} onChange={e=>onChange(k,e.target.checked)}/><span className="switch-track"><span/></span></span></label>)}</div></div>
 </m.section>;
}
function BrandingPanel({settings,onImage,busy}){
 const {c}=useCopy(),{reveal}=useAnimation();
 return <m.section className="pub-panel" {...reveal(.12)}>
  <PanelTitle icon={ImagePlus} title={c.branding} help={c.brandingHelp}/>
  <div className="pub-brand-grid">{[['logo','logoUrl'],['cover','coverImageUrl']].map(([kind,key])=><div className="pub-brand-slot" key={kind}>
   <MenuImage path={settings[key]} loadPrivate={loadManagedPreview} className={'pub-brand-image '+kind} fallback={<><ImageIcon size={26} aria-hidden/><span>{c.imageEmpty}</span></>}/>
   <Button disabled={busy} variant="secondary" icon={ImagePlus} onClick={()=>onImage(kind)}>{c[kind]}</Button>
  </div>)}</div>
 </m.section>;
}
function PreviewPanel({restaurant,settings,state,onRetry}){
 const {c}=useCopy(),{reveal,press}=useAnimation();
 const [locale,setLocale]=useState(restaurant.defaultLocale),[device,setDevice]=useState('mobile');
 const groups=state.data?previewCategories(state.data,settings,locale,restaurant.defaultLocale):[];
 return <m.section id="pub-preview" className="pub-preview-panel" {...reveal(.15)}>
  <div className="pub-preview-header"><PanelTitle icon={Eye} title={c.preview} help={c.previewHelp}/>
   <div className="pub-preview-controls"><a className="pub-jump pub-jump-back" href="#pub-appearance"><Palette size={15} aria-hidden/>{c.appearance}</a><div className="pub-device-group" role="group" aria-label={c.preview}>
    {[[c.mobile,'mobile',Smartphone],[c.desktop,'desktop',Monitor]].map(([label,key,Icon])=><m.button type="button" {...press} key={key} aria-label={label} aria-pressed={device===key} onClick={()=>setDevice(key)}><Icon size={20} aria-hidden/></m.button>)}</div>
    <label className="pub-preview-language"><span className="sr-only">{c.previewLocale}</span><select aria-label={c.previewLocale} value={locale} onChange={e=>setLocale(e.target.value)}>{restaurant.enabledLocales.map(l=><option value={l} key={l}>{menuLocaleNames[l]}</option>)}</select></label>
   </div>
  </div>
  <div className={'pub-device-stage '+device}>
    <m.div className="pub-device" layout={false} style={{maxWidth:device==='mobile'?380:660}} transition={{duration:.24}}>
      <div className="pub-device-top" aria-hidden><span/><span/><span/></div>
      {state.loading?<div className="pub-preview-loading" role="status"><Skeleton/><Skeleton/><span>{c.loading}</span></div>:state.error?<div className="pub-preview-loading"><p role="alert">{c.previewError}</p><Button variant="secondary" onClick={onRetry}>{c.retry}</Button></div>:
       <MenuSurface key={locale} restaurant={restaurant} settings={settings} categories={groups} locale={locale} preview={true} loadPrivate={loadManagedPreview}/>}
    </m.div>
  </div>
 </m.section>;
}
function QRPanel({restaurant,publishing,notify}){
 const {c}=useCopy(),{reveal}=useAnimation(),[state,setState]=useState({loading:true,url:null,error:false}),[revision,setRevision]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();let url;setState({loading:true,url:null,error:false});
  getQr(restaurant.id,controller.signal).then(blob=>{if(!controller.signal.aborted){url=URL.createObjectURL(blob);setState({loading:false,url,error:false});}})
   .catch(()=>{if(!controller.signal.aborted)setState({loading:false,url:null,error:true});});
  return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[restaurant.id,revision,publishing.publicUrl]);
 async function copy(){try{await navigator.clipboard.writeText(publishing.publicUrl);notify('copied');}catch{notify('copyError','danger');}}
 return <m.section className="pub-panel pub-qr" {...reveal(.13)}>
  <PanelTitle icon={QrCode} title={c.qr} help={c.qrHelp}/>
  <div className="pub-qr-grid">
   <div className="pub-qr-frame">{state.loading?<Skeleton/>:state.error?<div><p role="alert">{c.qrError}</p><Button variant="secondary" onClick={()=>setRevision(r=>r+1)}>{c.retry}</Button></div>:<img src={state.url} alt={c.qrAlt}/>}</div>
   <div className="pub-qr-details">
     <FormField label={c.qr}>{props=><input {...props} type="text" dir="ltr" readOnly value={publishing.publicUrl} onFocus={e=>e.target.select()}/>}</FormField>
     <div className="pub-qr-actions"><Button icon={Clipboard} variant="secondary" onClick={copy}>{c.copy}</Button>
     {state.url&&<a className="button button--secondary anchor-button" href={state.url} download={restaurant.slug+'-qr.png'}><Download size={17} aria-hidden/>{c.download}</a>}
     {publishing.publiclyAvailable&&<a href={publishing.publicUrl} target="_blank" rel="noopener noreferrer" className="button button--primary anchor-button"><ExternalLink size={17} aria-hidden/>{c.open}</a>}</div>
     {!publishing.publiclyAvailable&&<p className="owner-hint">{c.qrDraft}</p>}
     {localLink(publishing.publicUrl)&&<p className="pub-contrast">{c.qrLocal}</p>}
   </div>
  </div>
 </m.section>;
}
function PublicationPanel({restaurant,publishing,dirty,invalid,busy,onToggle}){
 const {c}=useCopy(),{reveal}=useAnimation(),live=publishing.publiclyAvailable,published=publishing.isPublished;
 const blocked=restaurant.status!=='active'||!!publishing.platformSuspendedAt;
 return <m.section className="pub-panel pub-publication" {...reveal(.04)}>
  <div className="pub-publication-title"><PanelTitle icon={RadioTower} title={c.publication}/>
    <Status tone={live?'success':blocked||published?'warning':'neutral'}>{live?c.published:blocked||published?c.blocked:c.draft}</Status></div>
  <div className="pub-publication-body"><div><h3 dir="auto">{restaurant.name}</h3><p>{live?c.publishedHelp:blocked||published?c.blockedHelp:c.draftHelp}</p>{dirty&&<p className="pub-contrast">{c.saveFirst}</p>}{!published&&blocked&&<p className="pub-contrast">{publishing.platformSuspendedAt?c.suspended:c.inactive}</p>}</div>
  <Button icon={published?RadioTower:Check} variant={published?'secondary':'primary'} disabled={busy||dirty||invalid||(!published&&blocked)} onClick={()=>onToggle(!published)}>{published?c.unpublish:c.publish}</Button></div>
 </m.section>;
}
function PublishingContent({restaurant,initial}){
 const {c,locale}=useCopy(),{reveal}=useAnimation();
 const [publishing,setPublishing]=useState(initial),[draft,setDraft]=useState(initial.settings),[preview,setPreview]=useState(empty),[revision,setRevision]=useState(0);
 const [busy,setBusy]=useState(false),[error,setError]=useState(null),[toast,setToast]=useState(null),[dialog,setDialog]=useState(null);
 const pending=useRef(false);
 useEffect(()=>{
  const controller=new AbortController();setPreview(empty);
  loadPreview(restaurant.id,controller.signal).then(data=>{if(!controller.signal.aborted)setPreview({loading:false,data,error:null});}).catch(()=>{if(!controller.signal.aborted)setPreview({loading:false,data:null,error:true});});
  return ()=>controller.abort();
 },[restaurant.id,revision]);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),4200);return ()=>clearTimeout(t);},[toast]);
 const invalid=colorKeys.some(k=>!isColor(draft[k]));
 const dirty=designKeys.some(k=>draft[k]!==publishing.settings[k]);
 function notify(key,tone='success'){setToast({key,tone});}
 function update(field,value){setError(null);setDraft(d=>({...d,[field]:value}));}
 useEffect(()=>{
  if(!dirty)return;
  const handler=e=>{e.preventDefault();e.returnValue='';};
  window.addEventListener('beforeunload',handler);return ()=>window.removeEventListener('beforeunload',handler);
 },[dirty]);
 async function save(){
  if(pending.current||invalid||!dirty)return;
  const patch=designPatch(publishing.settings,draft);
  if(!Object.keys(patch).length){setDraft(publishing.settings);return;}
  pending.current=true;setBusy(true);setError(null);
  try{const result=await saveDesign(restaurant.id,patch);setPublishing(result);setDraft(result.settings);notify('saved');}
  catch(err){setError(publishingError(err));}finally{pending.current=false;setBusy(false);}
 }
 async function toggle(){
  if(pending.current||dialog?.type!=='publication')return;
  pending.current=true;setBusy(true);setError(null);
  try{const result=await changePublication(restaurant.id,dialog.publish);setPublishing(result);setDraft(result.settings);notify(dialog.publish?'publishedToast':'unpublishedToast');setDialog(null);}
  catch(err){setError(publishingError(err));}finally{pending.current=false;setBusy(false);}
 }
 function imageDone(url,message){const key=dialog.kind==='logo'?'logoUrl':'coverImageUrl';setPublishing(p=>({...p,settings:{...p.settings,[key]:url}}));setDraft(d=>({...d,[key]:url}));setDialog(null);notify(message);}
 const design={...draft,...Object.fromEntries(colorKeys.filter(k=>!isColor(draft[k])).map(k=>[k,publishing.settings[k]]))};
 return <>
  <m.div className="menu-page-heading pub-heading" {...reveal()}><div><Back id={restaurant.id}/><h1>{c.title}</h1><p>{c.subtitle}</p></div>
   <div className="pub-heading-actions"><Link className="button button--secondary anchor-button" to={'/dashboard/restaurants/'+restaurant.id+'/analytics'}><BarChart3 size={17} aria-hidden/>{analyticsCopy[locale].manage}</Link><Link className="button button--secondary anchor-button" to={'/dashboard/restaurants/'+restaurant.id+'/menu'}><Utensils size={17} aria-hidden/>{c.ready}</Link><a className="button button--secondary anchor-button pub-jump" href="#pub-preview"><Eye size={17} aria-hidden/>{c.preview}</a></div></m.div>
  <PublicationPanel restaurant={restaurant} publishing={publishing} dirty={dirty} invalid={invalid} busy={busy} onToggle={publish=>{setError(null);setDialog({type:'publication',publish});}}/>
  <div className="pub-design-layout">
   <div className="pub-controls-column">
    <DesignPanel draft={draft} onChange={update} busy={busy}/>
    <BrandingPanel settings={publishing.settings} onImage={kind=>setDialog({type:'image',kind})} busy={busy}/>
    <div className="pub-save-panel">
     <Status tone={dirty?'warning':'success'}>{dirty?c.unsaved:c.clean}</Status>
     {error&&dialog?.type!=='publication'&&<p className="auth-alert" role="alert">{c[error]}</p>}
     <div><Button variant="secondary" disabled={!dirty||busy} onClick={()=>{setDraft(publishing.settings);setError(null);}}>{c.reset}</Button><Button icon={Save} loading={busy&&!dialog} disabled={!dirty||invalid||busy} onClick={save}>{busy&&!dialog?c.saving:c.save}</Button></div>
    </div>
   </div>
   <PreviewPanel restaurant={restaurant} settings={design} state={preview} onRetry={()=>setRevision(x=>x+1)}/>
  </div>
  <QRPanel restaurant={restaurant} publishing={publishing} notify={notify}/>
  {dialog?.type==='image'&&<MediaDialog restaurantId={restaurant.id} kind={dialog.kind} current={publishing.settings[dialog.kind==='logo'?'logoUrl':'coverImageUrl']} onClose={()=>setDialog(null)} onDone={imageDone}/>}
  {dialog?.type==='publication'&&<Modal icon={RadioTower} title={dialog.publish?c.publishTitle:c.unpublishTitle} busy={busy} compact onClose={()=>{setDialog(null);setError(null);}}>
   <p className="owner-dialog-intro">{dialog.publish?c.publishHelp:c.unpublishHelp}</p>{error&&<p className="auth-alert" role="alert">{c[error]}</p>}
   <div className="owner-dialog-actions"><Button variant="secondary" disabled={busy} onClick={()=>{setDialog(null);setError(null);}}>{c.cancel}</Button><Button loading={busy} onClick={toggle}>{dialog.publish?c.publish:c.unpublish}</Button></div>
  </Modal>}
  <Toast message={toast?{text:c[toast.key],tone:toast.tone}:null} onDismiss={()=>setToast(null)}/>
 </>;
}
export default function PublishingWorkspace({restaurantId}){
 const {c}=useCopy(),[state,setState]=useState(empty),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!isObjectId(restaurantId)){setState({loading:false,data:null,error:'errorMissing'});return;}
  const controller=new AbortController();setState(empty);
  Promise.all([readRestaurant(restaurantId,controller.signal),getPublishing(restaurantId,controller.signal)]).then(([restaurant,publishing])=>{
   if(!controller.signal.aborted)setState({loading:false,data:{restaurant,publishing},error:null});
  }).catch(e=>{if(!controller.signal.aborted)setState({loading:false,data:null,error:publishingError(e)});});
  return ()=>controller.abort();
 },[restaurantId,revision]);
 if(state.loading)return <div className="owner-loading" role="status"><Skeleton className="owner-number-skeleton"/>{c.loading}</div>;
 if(state.error)return <><Back id={restaurantId}/><h1 className="menu-error-title">{c.title}</h1><div className="owner-load-error"><p role="alert">{['errorMissing','errorForbidden'].includes(state.error)?c.notFound:c.loadError+' '+c[state.error]}</p><Button variant="secondary" icon={RefreshCw} onClick={()=>setRevision(r=>r+1)}>{c.retry}</Button></div></>;
 return <PublishingContent restaurant={state.data.restaurant} initial={state.data.publishing}/>;
}
