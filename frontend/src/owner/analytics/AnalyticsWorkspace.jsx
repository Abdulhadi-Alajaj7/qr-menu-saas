import {useEffect,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {m} from 'motion/react';
import {ArrowLeft,ArrowRight,BarChart3,CalendarDays,Download,Eye,Globe2,RefreshCw,TrendingUp,QrCode,Info} from 'lucide-react';
import {useLocale} from '../../design-system/locale.jsx';
import {useAnimation} from '../../design-system/motion.jsx';
import {Button,Skeleton} from '../../design-system/primitives.jsx';
import {readRestaurant,menuLocaleNames} from '../data.js';
import {isObjectId} from '../menu/data.js';
import {analyticsCopy} from './copy.js';
import {ranges,getAnalytics,analyticsError,dailyCsv,chartScale} from './data.js';
import './analytics.css';

const initial={loading:true,data:null,error:null};
function useCopy(){const l=useLocale();return {...l,c:analyticsCopy[l.locale]};}
function dateLabel(date,locale,full=false){
 return new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'short',day:'numeric',...(full?{year:'numeric'}:{})}).format(new Date(date+'T00:00:00Z'));
}
function CountCards({data}){
 const {c,locale}=useCopy(),{reveal}=useAnimation(),fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
 return <section className="analytics-metrics" aria-label={c.title}>
  {[[c.total,data.totalViews,Eye],[c.today,data.todayViews,CalendarDays],[c.average,data.totalViews/data.range.days,TrendingUp]].map(([label,value,Icon],i)=>
   <m.article className={'analytics-metric'+(i===0?' primary':'')} key={label} {...reveal(i*.07)}>
    <span className="analytics-metric-icon"><Icon size={22} aria-hidden/></span><span>{label}</span><strong>{fmt.format(value)}</strong>
    {i===0&&<small>{data.range.days} {c.days} · {c.utc}</small>}
   </m.article>)}
 </section>;
}
function DailyChart({data}){
 const {locale,c}=useCopy(),{reduced,reveal}=useAnimation(),daily=data.daily;
 const [selected,setSelected]=useState(daily.length-1),buttons=useRef([]);
 const {max,ticks}=chartScale(daily),fmt=new Intl.NumberFormat(locale),current=daily[selected];
 const compactFormatter=new Intl.NumberFormat(locale,{notation:'compact',maximumFractionDigits:1});
 const axisDays=[0,Math.round((daily.length-1)/4),Math.round((daily.length-1)/2),Math.round((daily.length-1)*3/4),daily.length-1];
 function choose(i,focus=false){
  const next=Math.max(0,Math.min(daily.length-1,i));setSelected(next);
  if(focus)buttons.current[next]?.focus({preventScroll:true});
 }
 function arrow(event,i){
  const next={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:daily.length-1}[event.key];
  if(next!==undefined){event.preventDefault();choose(next,true);}
 }
 return <m.section className="analytics-panel analytics-daily" {...reveal(.08)}>
  <div className="analytics-panel-head"><div><h2>{c.daily}</h2><p>{c.dailyHelp}</p></div><span className="analytics-date-range" dir="auto">{dateLabel(data.range.from,locale,true)} – {dateLabel(data.range.to,locale,true)}</span></div>
  <div className="analytics-chart-toolbar">
   <div className="analytics-selected" role="status"><small>{dateLabel(current.date,locale,true)}</small><strong>{fmt.format(current.views)} <span>{c.views}</span></strong></div>
   <label className="analytics-day-picker"><span className="sr-only">{c.dayPicker}</span><select aria-label={c.dayPicker} value={selected} onChange={event=>choose(Number(event.target.value))}>{daily.map((row,i)=><option value={i} key={row.date}>{dateLabel(row.date,locale,true)}</option>)}</select></label>
  </div>
  <div className="analytics-chart" dir="ltr">
   <div className="analytics-axis" aria-hidden>{[...ticks].reverse().map(tick=><span key={tick}>{compactFormatter.format(tick)}</span>)}</div>
   <div className="analytics-plot-area">
    <div className="analytics-plot" style={{'--days':daily.length,'--day-gap':daily.length>30?'0px':daily.length>7?'2px':'5px'}} role="group" aria-label={c.chart}>
     <div className="analytics-gridlines" aria-hidden>{ticks.map(tick=><i key={tick}/>)}</div>
     {daily.map((row,i)=><button type="button" key={row.date} ref={el=>{buttons.current[i]=el;}} className={'analytics-day'+(selected===i?' selected':'')} tabIndex={selected===i?0:-1} aria-pressed={selected===i} aria-label={dateLabel(row.date,locale,true)+': '+fmt.format(row.views)+' '+c.views} onClick={()=>choose(i)} onKeyDown={e=>arrow(e,i)}>
      <span className="analytics-bar-track"><m.span className="analytics-bar" style={{height:row.views/max*100+'%'}} initial={reduced?false:{scaleY:0}} animate={{scaleY:1}} transition={{duration:reduced?0:.65,delay:reduced?0:Math.min(i,12)*.025,ease:[.22,1,.36,1]}}/></span>
     </button>)}
    </div>
    <div className="analytics-ticks" aria-hidden>{axisDays.map((i,j)=><span key={i} className={j%2===1?'analytics-tick-secondary':undefined}>{dateLabel(daily[i].date,locale)}</span>)}</div>
   </div>
  </div>
  <details className="analytics-table"><summary>{c.table}</summary><div className="analytics-table-scroll"><table><thead><tr><th scope="col">{c.date} (UTC)</th><th scope="col">{c.total}</th></tr></thead><tbody>{daily.map(row=><tr key={row.date}><td>{dateLabel(row.date,locale,true)}</td><td>{fmt.format(row.views)}</td></tr>)}</tbody></table></div></details>
 </m.section>;
}
function LanguageBreakdown({data}){
 const {c,locale}=useCopy(),{reveal,reduced}=useAnimation(),fmt=new Intl.NumberFormat(locale),percent=new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:1});
 const rows=[...data.byLocale].sort((a,b)=>b.views-a.views||a.locale.localeCompare(b.locale));
 return <m.section className="analytics-panel analytics-language" {...reveal(.14)}>
  <div className="analytics-panel-head"><div><h2>{c.language}</h2><p>{c.languageHelp}</p></div><span className="analytics-metric-icon"><Globe2 size={22} aria-hidden/></span></div>
  <div className="analytics-language-list">{rows.map((row,i)=>{const share=data.totalViews?row.views/data.totalViews:0;return <div className="analytics-locale" key={row.locale}>
   <div><span>{menuLocaleNames[row.locale]}</span><strong>{fmt.format(row.views)} <small>· {percent.format(share)}</small></strong></div>
   <div className="analytics-language-track" aria-hidden><m.span style={{width:share*100+'%'}} initial={reduced?false:{scaleX:0}} animate={{scaleX:1}} transition={{duration:reduced?0:.65,delay:reduced?0:i*.09,ease:[.22,1,.36,1]}}/></div>
  </div>;})}</div>
 </m.section>;
}
function download(data,slug){
 const url=URL.createObjectURL(new Blob([dailyCsv(data)],{type:'text/csv;charset=utf-8'}));
 const link=document.createElement('a');link.href=url;link.download=slug+'-analytics-'+data.range.days+'d.csv';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function AnalyticsWorkspace({restaurantId}){
 const {c,locale,direction}=useCopy(),{reveal,press}=useAnimation(),Arrow=direction==='rtl'?ArrowRight:ArrowLeft;
 const [days,setDays]=useState(30),[revision,setRevision]=useState(0),[restaurant,setRestaurant]=useState(null),[result,setResult]=useState(null);
 const key=restaurantId+':'+days+':'+revision,state=result?.key===key?result:initial;
 useEffect(()=>{
  if(!isObjectId(restaurantId)){setResult({...initial,loading:false,error:'notFound',key});return;}
  const controller=new AbortController();
  Promise.all([readRestaurant(restaurantId,controller.signal),getAnalytics(restaurantId,days,controller.signal)]).then(([r,data])=>{
   if(!controller.signal.aborted){if(r?.id!==restaurantId)throw Error('Invalid restaurant');setRestaurant(r);setResult({key,data,loading:false,error:null});}
  }).catch(error=>{if(!controller.signal.aborted){setRestaurant(null);setResult({key,data:null,loading:false,error:analyticsError(error)});}});
  return ()=>controller.abort();
 },[restaurantId,days,revision,key]);
 const retry=()=>setRevision(n=>n+1),data=state.data,fmt=new Intl.NumberFormat(locale);
 return <>
  <Link className="menu-back" to="/dashboard/restaurants"><Arrow size={17} aria-hidden/>{c.back}</Link>
  <m.div className="owner-page-heading analytics-heading" {...reveal()}><div><h1>{c.title}</h1>{restaurant&&<p className="analytics-restaurant" dir="auto">{restaurant.name}</p>}<p>{c.subtitle}</p></div>
   <div className="analytics-heading-actions">{restaurant&&<Link className="button button--secondary anchor-button" to={'/dashboard/restaurants/'+restaurantId+'/publishing'}><QrCode size={17} aria-hidden/>{c.design}</Link>}<Button icon={RefreshCw} variant="secondary" disabled={state.loading} onClick={retry}>{c.refresh}</Button></div>
  </m.div>
  <div className="analytics-filters"><div role="group" aria-label={c.range} className="analytics-range">{ranges.map(n=><m.button type="button" {...press} key={n} aria-pressed={n===days} onClick={()=>setDays(n)}>{fmt.format(n)} {c.days}</m.button>)}</div><span>{c.utc}</span>{data&&restaurant&&<Button variant="secondary" icon={Download} onClick={()=>download(data,restaurant.slug)}>{c.download}</Button>}</div>
  {state.loading?<div className="analytics-loading" role="status" aria-label={c.loading}><div>{[0,1,2].map(n=><Skeleton key={n}/>)}</div><Skeleton className="analytics-loading-chart"/><span>{c.loading}</span></div>:
   state.error?<div className="owner-load-error"><p role="alert">{c[state.error]}</p><Button variant="secondary" icon={RefreshCw} onClick={retry}>{c.refresh}</Button></div>:
   data&&<div key={key} className="analytics-content">
    <CountCards data={data}/>
    {data.totalViews===0&&<m.div className="analytics-empty" {...reveal(.1)}><div className="analytics-metric-icon"><BarChart3 size={25} aria-hidden/></div><div><h2>{c.empty}</h2><p>{c.emptyHelp}</p></div><Link className="button button--primary anchor-button" to={'/dashboard/restaurants/'+restaurantId+'/publishing'}><QrCode size={17} aria-hidden/>{c.design}</Link></m.div>}
    <div className="analytics-grid"><DailyChart data={data}/><LanguageBreakdown data={data}/></div>
    <p className="analytics-definition"><Info size={18} aria-hidden/><span>{c.definition}</span></p>
   </div>}
 </>;
}
