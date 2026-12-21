import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {m} from 'motion/react';
import {Archive,ArrowLeft,ArrowRight,CheckCircle2,ImageOff,Layers3,Menu as MenuIcon,Pencil,Plus,RefreshCw,Store,Utensils,QrCode,ImagePlus,BarChart3} from 'lucide-react';
import {useLocale} from '../../design-system/locale.jsx';
import {useAnimation} from '../../design-system/motion.jsx';
import {Button,Skeleton,Status,Toast} from '../../design-system/primitives.jsx';
import {readRestaurant,menuLocales,menuLocaleNames} from '../data.js';
import {menuCopy} from './copy.js';
import {displayPrice,fetchCategories,fetchMenuUsage,fetchProducts,isExternalImage,isManagedImage,isObjectId,loadManagedPreview,localizedName,menuError} from './data.js';
import {MenuArchive,MenuEditor} from './MenuDialogs.jsx';
import './menu.css';
import {publishingCopy} from '../publishing/copy.js';
import {analyticsCopy} from '../analytics/copy.js';
import MediaDialog from '../publishing/MediaDialog.jsx';

function useMenuCopy(){const locale=useLocale();return {...locale,c:menuCopy[locale.locale]};}
const emptyState={loading:true,data:null,error:null};
const pageSize=12;
function BackLink(){const {c,direction}=useMenuCopy(),Arrow=direction==='rtl'?ArrowRight:ArrowLeft;return <Link className="menu-back" to="/dashboard/restaurants"><Arrow size={17} aria-hidden/>{c.back}</Link>;}
function ResourceError({error,onRetry}){
 const {c}=useMenuCopy();return <div className="owner-load-error"><p role="alert">{c.loadError} {c[error]}</p><Button icon={RefreshCw} variant="secondary" onClick={onRetry}>{c.refresh}</Button></div>;
}
function QuotaCards({usage,error,loading,restaurant,onRetry}){
 const {c,locale}=useMenuCopy(),{reveal,reduced}=useAnimation();
 const number=n=>new Intl.NumberFormat(locale).format(n);
 return <section className="menu-quota-grid" aria-label={c.title}>
  {[[c.categoryUsage,'categories',Layers3],[c.productUsage,'products',Utensils]].map(([label,key,Icon],i)=>{
   const data=usage?.[key];
   return <m.article className="menu-quota-card" key={key} {...reveal(.1+i*.07)}>
    <div className="menu-quota-icon"><Icon size={22} aria-hidden/></div>
    <div className="menu-quota-info"><p>{label}</p>{data?<strong>{number(data.used)} <small>/ {number(data.limit)}</small></strong>:loading?<Skeleton className="owner-number-skeleton"/>:<strong>—</strong>}
     {data&&<div className="owner-quota-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(1,data.limit)} aria-valuenow={Math.min(data.used,data.limit)} aria-valuetext={data.used+' / '+data.limit}>
      <m.span initial={reduced?false:{width:0}} animate={{width:Math.min(100,data.used/Math.max(1,data.limit)*100)+'%'}} transition={{duration:reduced?0:.7}}/></div>}
    </div>
   </m.article>;
  })}
  <m.article className="menu-restaurant-summary" {...reveal(.24)}>
   <div className="menu-restaurant-summary-title"><Store size={22} aria-hidden/><strong dir="auto">{restaurant.name}</strong></div>
   <div><span>{c.currency}: <b dir="ltr">{restaurant.currency}</b></span><span className="menu-summary-langs">{restaurant.enabledLocales.map(l=><span key={l}>{menuLocaleNames[l]}</span>)}</span></div>
  </m.article>
  {error&&<div className="menu-quota-error"><span>{c.usageUnavailable}</span><Button variant="secondary" onClick={onRetry}>{c.refresh}</Button></div>}
 </section>;
}
function TranslationChips({name,restaurant}){
 const {c}=useMenuCopy();
 return <div className="menu-language-chips">{[restaurant.defaultLocale,...menuLocales.filter(l=>l!==restaurant.defaultLocale)].filter(l=>name?.[l]).map(l=><span key={l} title={name[l]}>{menuLocaleNames[l]}{l===restaurant.defaultLocale&&<CheckCircle2 size={12} aria-label={c.defaultLanguage}/>}</span>)}</div>;
}
function ItemActions({item,name,onEdit,onArchive,children}){
 const {c}=useMenuCopy(),{press}=useAnimation();
 return <div className="menu-item-actions">{children}<Button icon={Pencil} variant="secondary" onClick={()=>onEdit(item.id)}>{c.edit}</Button>
  <m.button type="button" className="owner-archive-button" aria-label={c.archive+' '+name} {...press} onClick={()=>onArchive(item)}><Archive size={16} aria-hidden/><span>{c.archive}</span></m.button></div>;
}
function CategoryCard({item,restaurant,index,onEdit,onArchive,onBrowse}){
 const {c,locale}=useMenuCopy(),{reveal}=useAnimation(), name=localizedName(item.name,locale,restaurant.defaultLocale);
 return <m.article className="menu-category-card" {...reveal(Math.min(index,5)*.045)}>
  <div className="menu-category-lead"><span className="menu-category-icon"><Layers3 size={23} strokeWidth={1.7} aria-hidden/></span>
   <div><h3 dir="auto">{name}</h3><TranslationChips name={item.name} restaurant={restaurant}/></div></div>
  <div className="menu-category-meta"><Status tone={item.isActive?'success':'neutral'}>{item.isActive?c.active:c.inactive}</Status><span>{c.sort}: <b>{new Intl.NumberFormat(locale).format(item.sortOrder)}</b></span></div>
  <ItemActions item={item} name={name} onEdit={onEdit} onArchive={onArchive}>
   <Button variant="ghost" icon={Utensils} onClick={()=>onBrowse(item.id)}>{c.products}</Button>
  </ItemActions>
 </m.article>;
}
function ProductPhoto({path}){
 const [src,setSrc]=useState(()=>isExternalImage(path)?path:null),[failed,setFailed]=useState(false);
 useEffect(()=>{
  if(!isManagedImage(path))return;
  const controller=new AbortController();let objectUrl;
  loadManagedPreview(path,controller.signal).then(blob=>{
   if(!controller.signal.aborted&&blob){objectUrl=URL.createObjectURL(blob);setSrc(objectUrl);}
  }).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[path]);
 return <div className="menu-product-photo" aria-hidden>
  {src&&!failed?<img src={src} alt="" onError={()=>setFailed(true)} loading="lazy" referrerPolicy="no-referrer"/>:<Utensils size={36} strokeWidth={1.35}/>}
 </div>;
}
function ProductCard({item,restaurant,index,onEdit,onArchive,onPhoto}){
 const {c,locale}=useMenuCopy(),{reveal}=useAnimation(),name=localizedName(item.name,locale,restaurant.defaultLocale);
 const categoryName=localizedName(item.categoryName,locale,restaurant.defaultLocale);
 const categoryState={inactive:'hiddenCategory',archived:'archivedCategory',missing:'missingCategory'}[item.categoryStatus];
 return <m.article className="menu-product-card" {...reveal(Math.min(index,6)*.045)}>
  <div className="menu-product-visual"><ProductPhoto path={item.imageUrl} key={item.imageUrl??'none'}/><div className="menu-product-visual-status"><Status tone={item.isAvailable?'success':'neutral'}>{item.isAvailable?c.available:c.unavailable}</Status></div></div>
  <div className="menu-product-body">
   <div className="menu-product-caption"><span dir="auto">{categoryName}</span><span dir="ltr">{c.sort}: {new Intl.NumberFormat(locale).format(item.sortOrder)}</span></div>
   <h3 dir="auto">{name}</h3>
   {item.description&&<p className="menu-product-description" dir="auto">{localizedName(item.description,locale,restaurant.defaultLocale)}</p>}
   <strong className="menu-product-price" dir="auto">{displayPrice(item.priceMinor,item.currency??restaurant.currency,locale)}</strong>
   {categoryState&&<div className="menu-category-warning"><Status tone="warning">{c[categoryState]}</Status><p>{c.categoryStateHelp}</p></div>}
   <TranslationChips name={item.name} restaurant={restaurant}/>
   <Button variant="secondary" className="pub-product-photo-action" icon={ImagePlus} onClick={()=>onPhoto(item)}>{publishingCopy[locale].managePhoto}</Button>
   <ItemActions item={item} name={name} onEdit={onEdit} onArchive={onArchive}/>
  </div>
 </m.article>;
}
function EmptyItems({kind,filtered,needCategory,onAdd,onReset,onCategories,disabled}){
 const {c}=useMenuCopy(),{reveal}=useAnimation(),product=kind==='products',Icon=product?Utensils:Layers3;
 return <m.div className="owner-empty menu-empty" {...reveal()}>
   <div className="owner-empty-art" aria-hidden><span/><Icon size={39} strokeWidth={1.45}/></div>
   <h3>{filtered?c.noResult:needCategory?c.needCategory:product?c.productEmpty:c.categoryEmpty}</h3>
   {!filtered&&!needCategory&&<p>{product?c.productEmptyHelp:c.categoryEmptyHelp}</p>}
   {filtered?<Button variant="secondary" onClick={onReset}>{c.reset}</Button>:needCategory?<Button onClick={onCategories} icon={Layers3}>{c.categories}</Button>:<Button disabled={disabled} icon={Plus} onClick={onAdd}>{product?c.addProduct:c.addCategory}</Button>}
 </m.div>;
}

function MenuContent({restaurant}){
 const {c,locale}=useMenuCopy(),{reveal,press}=useAnimation();
 const [kind,setKind]=useState('categories'),[revision,setRevision]=useState(0);
 const [categoryStatus,setCategoryStatus]=useState('all'),[categoryPage,setCategoryPage]=useState(1);
 const [productStatus,setProductStatus]=useState('all'),[categoryFilter,setCategoryFilter]=useState('all'),[productPage,setProductPage]=useState(1);
 const [categories,setCategories]=useState(emptyState),[products,setProducts]=useState(emptyState),[quota,setQuota]=useState(emptyState);
 const [dialog,setDialog]=useState(null),[toast,setToast]=useState(null);
 const panelRef=useRef(null);
 useEffect(()=>{
  const controller=new AbortController();setCategories(emptyState);
  fetchCategories(restaurant.id,controller.signal).then(data=>{
   if(controller.signal.aborted)return;
   setCategories({loading:false,data,error:null});
   setCategoryFilter(prev=>prev==='all'||data.some(x=>x.id===prev)?prev:'all');
  }).catch(err=>{if(!controller.signal.aborted)setCategories({loading:false,data:null,error:menuError(err)});});
  return ()=>controller.abort();
 },[restaurant.id,revision]);
 useEffect(()=>{
  const controller=new AbortController();setQuota(emptyState);
  fetchMenuUsage(restaurant.id,controller.signal).then(data=>{if(!controller.signal.aborted)setQuota({loading:false,data,error:null});})
   .catch(err=>{if(!controller.signal.aborted)setQuota({loading:false,data:null,error:menuError(err)});});
  return ()=>controller.abort();
 },[restaurant.id,revision]);
 useEffect(()=>{
  if(kind!=='products')return;
  const controller=new AbortController();setProducts(emptyState);
  fetchProducts(restaurant.id,{page:productPage,limit:pageSize,categoryId:categoryFilter,status:productStatus,signal:controller.signal}).then(data=>{
   if(controller.signal.aborted)return;
   if(productPage>Math.max(1,data.pagination.totalPages)){setProductPage(Math.max(1,data.pagination.totalPages));return;}
   setProducts({loading:false,data,error:null});
  }).catch(err=>{if(!controller.signal.aborted)setProducts({loading:false,data:null,error:menuError(err)});});
  return ()=>controller.abort();
 },[restaurant.id,kind,revision,productPage,categoryFilter,productStatus]);
 useEffect(()=>{
  if(!toast)return;const timer=setTimeout(()=>setToast(null),4400);return ()=>clearTimeout(timer);
 },[toast]);

 const categoryData=categories.data??[],visibleCategories=categoryData.filter(x=>categoryStatus==='all'||x.isActive===(categoryStatus==='active'));
 const categoryPages=Math.ceil(visibleCategories.length/pageSize),currentCategoryPage=Math.min(categoryPage,Math.max(1,categoryPages));
 const isProduct=kind==='products',state=isProduct?products:categories;
 const items=isProduct?products.data?.products??[]:visibleCategories.slice((currentCategoryPage-1)*pageSize,currentCategoryPage*pageSize);
 const total=isProduct?products.data?.pagination.total:categories.data?visibleCategories.length:undefined;
 const totalPages=isProduct?products.data?.pagination.totalPages:categoryPages,currentPage=isProduct?productPage:currentCategoryPage;
 const quotaFull=quota.data?.[kind]?.remaining===0,needCategory=isProduct&&!categories.loading&&!categories.error&&categoryData.length===0;
 const addDisabled=quotaFull||isProduct&&(categories.loading||!!categories.error||!categoryData.length);
 const filtered=isProduct?productStatus!=='all'||categoryFilter!=='all':categoryStatus!=='all';
 function refresh(){setRevision(r=>r+1);}
 function openCreate(){setDialog({type:'editor',id:null,kind});}
 function openEdit(id){setDialog({type:'editor',id,kind});}
 function openArchive(item){setDialog({type:'archive',item,kind});}
 function onDone(key){setDialog(null);setToast({key});if(key!=='noChanges')refresh();}
 function browse(id){setCategoryFilter(id);setProductStatus('all');setProductPage(1);setKind('products');panelRef.current?.scrollIntoView({block:'nearest'});}
 function clearFilters(){if(isProduct){setCategoryFilter('all');setProductStatus('all');setProductPage(1);}else{setCategoryStatus('all');setCategoryPage(1);}}
 const fmt=n=>new Intl.NumberFormat(locale).format(n);
 return <>
  <m.div className="menu-page-heading" {...reveal()}>
   <div><BackLink/><h1>{c.title}</h1><p>{c.subtitle}</p></div>
   <div className="menu-heading-actions"><Link className="button button--secondary anchor-button" to={'/dashboard/restaurants/'+restaurant.id+'/analytics'}><BarChart3 size={17} aria-hidden/>{analyticsCopy[locale].manage}</Link><Link className="button button--secondary anchor-button" to={'/dashboard/restaurants/'+restaurant.id+'/publishing'}><QrCode size={17} aria-hidden/>{publishingCopy[locale].manage}</Link><Button icon={Plus} onClick={openCreate} disabled={addDisabled}>{isProduct?c.addProduct:c.addCategory}</Button></div>
  </m.div>
  <QuotaCards usage={quota.data} loading={quota.loading} error={quota.error} restaurant={restaurant} onRetry={refresh}/>
  <section className="menu-work-panel" ref={panelRef} aria-label={c.title}>
   <div className="menu-panel-header">
    <div role="group" aria-label={c.menuNavigation} className="menu-view-tabs">
      {[[c.categories,'categories',Layers3],[c.products,'products',Utensils]].map(([label,key,Icon])=><m.button type="button" key={key} {...press} aria-pressed={kind===key} className={kind===key?'selected':''} onClick={()=>setKind(key)}><Icon size={19} aria-hidden/><span>{label}</span>{quota.data&&<small>{fmt(quota.data[key].used)}</small>}</m.button>)}
    </div>
    <m.button type="button" aria-label={c.refresh} className="owner-icon-button" {...press} onClick={refresh}><RefreshCw size={18} aria-hidden/></m.button>
   </div>
   <div className="menu-panel-controls">
    <div className="menu-filter-controls">
     {isProduct&&<select aria-label={c.categoryFilter} value={categoryFilter} disabled={categories.loading||!!categories.error} onChange={e=>{setCategoryFilter(e.target.value);setProductPage(1);}}><option value="all">{c.all} · {c.categories}</option>{categoryData.map(category=><option key={category.id} value={category.id}>{localizedName(category.name,locale,restaurant.defaultLocale)}</option>)}</select>}
     <select aria-label={c.statusFilter} value={isProduct?productStatus:categoryStatus} onChange={e=>{if(isProduct){setProductStatus(e.target.value);setProductPage(1);}else{setCategoryStatus(e.target.value);setCategoryPage(1);}}}>
     {(isProduct?['all','available','unavailable']:['all','active','inactive']).map(s=><option key={s} value={s}>{c[s]}</option>)}</select>
    </div>
    {total!==undefined&&<span className="menu-record-count">{fmt(total)} {c.count}</span>}
   </div>
   {quotaFull&&<div className="owner-quota-note" role="status">{c.limitReached}</div>}
   {needCategory&&items.length>0&&<div className="owner-quota-note">{c.needCategory}<Button variant="secondary" onClick={()=>setKind('categories')}>{c.categories}</Button></div>}
   {isProduct&&categories.error&&<ResourceError error={categories.error} onRetry={refresh}/>}
   <div className="menu-panel-content" aria-busy={state.loading}>
    {state.loading?<div className={isProduct?'menu-product-grid':'menu-category-list'} role="status" aria-label={c.loading}>{[0,1,2].map(i=><div className="owner-restaurant-card owner-skeleton-card" key={i}><Skeleton/><Skeleton/><Skeleton/></div>)}</div>:
     state.error?<ResourceError error={state.error} onRetry={refresh}/>:
     !items.length?<EmptyItems kind={kind} filtered={filtered} needCategory={needCategory} disabled={addDisabled} onAdd={openCreate} onReset={clearFilters} onCategories={()=>setKind('categories')}/>:
     <div key={kind} className={isProduct?'menu-product-grid':'menu-category-list'}>{items.map((item,index)=>isProduct?
      <ProductCard key={item.id} item={item} restaurant={restaurant} index={index} onEdit={openEdit} onArchive={openArchive} onPhoto={item=>setDialog({type:"photo",item})}/>:
      <CategoryCard key={item.id} item={item} restaurant={restaurant} index={index} onEdit={openEdit} onArchive={openArchive} onBrowse={browse}/>)}</div>}
    {totalPages>1&&<div className="owner-pagination"><Button variant="secondary" disabled={currentPage<=1} onClick={()=>isProduct?setProductPage(currentPage-1):setCategoryPage(currentPage-1)}>{c.prev}</Button><span>{c.page} {fmt(currentPage)} / {fmt(totalPages)}</span><Button variant="secondary" disabled={currentPage>=totalPages} onClick={()=>isProduct?setProductPage(currentPage+1):setCategoryPage(currentPage+1)}>{c.next}</Button></div>}
   </div>
  </section>
  {dialog?.type==='editor'&&<MenuEditor key={dialog.kind+':'+(dialog.id??'new')} restaurant={restaurant} kind={dialog.kind} itemId={dialog.id} categoryId={categoryFilter!=='all'?categoryFilter:categoryData.length===1?categoryData[0].id:''} categories={categoryData} onClose={()=>setDialog(null)} onDone={onDone}/>}
  {dialog?.type==='archive'&&<MenuArchive restaurant={restaurant} kind={dialog.kind} item={dialog.item} onClose={()=>setDialog(null)} onDone={onDone}/>}
  {dialog?.type==='photo'&&<MediaDialog restaurantId={restaurant.id} kind="product" targetId={dialog.item.id} current={dialog.item.imageUrl} onClose={()=>setDialog(null)} onDone={(_url,message)=>onDone(message)}/>}
  <Toast message={toast?{text:c[toast.key]??publishingCopy[locale][toast.key],tone:toast.key==='noChanges'?'neutral':'success'}:null} onDismiss={()=>setToast(null)}/>
 </>;
}
export default function MenuWorkspace({restaurantId}){
 const {c}=useMenuCopy(),[state,setState]=useState(emptyState),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!isObjectId(restaurantId)){setState({loading:false,data:null,error:'errorMissing'});return;}
  const controller=new AbortController();setState(emptyState);
  readRestaurant(restaurantId,controller.signal).then(data=>{if(!controller.signal.aborted)setState({loading:false,data,error:null});})
   .catch(err=>{if(!controller.signal.aborted)setState({loading:false,data:null,error:menuError(err)});});
  return ()=>controller.abort();
 },[restaurantId,attempt]);
 if(state.loading)return <div className="owner-loading" role="status"><Skeleton className="owner-number-skeleton"/>{c.loading}</div>;
 if(state.error||!state.data)return <><BackLink/><h1 className="menu-error-title">{c.title}</h1>{state.error==='errorMissing'||state.error==='errorForbidden'?<div className="owner-load-error" role="alert">{c.notFound}</div>:<ResourceError error={state.error??'errorUnknown'} onRetry={()=>setAttempt(x=>x+1)}/>}</>;
 return <MenuContent restaurant={state.data}/>;
}
