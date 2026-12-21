import {useEffect,useRef,useState} from 'react';
import {ImagePlus,Trash2,Upload,ImageIcon} from 'lucide-react';
import {Button} from '../../design-system/primitives.jsx';
import {useLocale} from '../../design-system/locale.jsx';
import {Modal} from '../RestaurantDialog.jsx';
import {MenuImage} from '../../public-menu/MenuSurface.jsx';
import {loadManagedPreview} from '../menu/data.js';
import {publishingCopy} from './copy.js';
import {validFile,uploadImage,removeImage,publishingError} from './data.js';

export default function MediaDialog({restaurantId,kind,targetId,current,onClose,onDone}){
 const {locale}=useLocale(),c=publishingCopy[locale];
 const [file,setFile]=useState(null),[localUrl,setLocalUrl]=useState(null),[error,setError]=useState(null),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false);
 const pending=useRef(false);
 useEffect(()=>{
  if(!file){setLocalUrl(null);return;}
  const url=URL.createObjectURL(file);setLocalUrl(url);
  return ()=>URL.revokeObjectURL(url);
 },[file]);
 function choose(e){
  const f=e.target.files?.[0];setError(null);setConfirm(false);
  if(f&&!validFile(f)){setFile(null);setError('fileError');e.target.value='';return;}
  setFile(f??null);
 }
 async function save(remove=false){
  if(pending.current||(!remove&&!validFile(file)))return;
  pending.current=true;setBusy(true);setError(null);
  try{
   if(remove){await removeImage(restaurantId,kind,current,targetId);onDone(null,'imageRemoved');}
   else{const image=await uploadImage(restaurantId,kind,file,targetId);onDone(image.imageUrl,'imageSaved');}
  }catch(err){setError(publishingError(err));}
  finally{pending.current=false;setBusy(false);}
 }
 return <Modal title={confirm?c.removeTitle:c[kind]} icon={ImagePlus} busy={busy} onClose={onClose} compact>
  <div className="pub-media-dialog">
   {localUrl?<div className="pub-media-preview"><img src={localUrl} alt=""/></div>:<MenuImage path={current} loadPrivate={loadManagedPreview} className="pub-media-preview" fallback={<><ImageIcon size={34} aria-hidden/><span>{c.imageEmpty}</span></>}/>}
   {confirm?<p className="owner-dialog-intro">{c.removeHelp}</p>:<>
    <p className="owner-hint">{c.imageHelp}</p>
    <label className="pub-file-label"><span>{c.chooseFile}</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={choose}/></label>
    <p className="owner-hint">{c.imageImmediate}</p>
   </>}
   {error&&<p role="alert" className="auth-alert">{c[error]}</p>}
   {!confirm&&current&&<Button variant="secondary" icon={Trash2} disabled={busy} onClick={()=>{setConfirm(true);setFile(null);setError(null);}}>{c.remove}</Button>}
   <div className="owner-dialog-actions">
    <Button variant="secondary" disabled={busy} onClick={confirm?()=>setConfirm(false):onClose}>{c.cancel}</Button>
    <Button icon={confirm?Trash2:Upload} loading={busy} className={confirm?'owner-danger-button':''} disabled={!confirm&&!file} onClick={()=>save(confirm)}>{confirm?c.removeConfirm:busy?c.uploading:c.upload}</Button>
   </div>
  </div>
 </Modal>;
}
