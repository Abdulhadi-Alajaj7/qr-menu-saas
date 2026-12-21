import {api} from '../../auth/client.js';
import {isObjectId} from '../menu/data.js';

export const ranges=[7,30,90];
export const locales=['ar','tr','en'];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const dateKey=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');
 return !isNaN(date)&&date.toISOString().slice(0,10)===value;
};
const sum=rows=>rows.reduce((total,row)=>total+row.views,0);

// Refuse inconsistent or incomplete counters rather than displaying invented zeros.
export function normalizeAnalytics(data,days){
 const range=data?.range;
 if(!ranges.includes(days)||range?.days!==days||range.timezone!=='UTC'||!dateKey(range.from)||!dateKey(range.to)||
    !count(data.totalViews)||!count(data.todayViews)||!Array.isArray(data.daily)||data.daily.length!==days||
    !Array.isArray(data.byLocale)||data.byLocale.length!==locales.length)throw Error('Invalid analytics');
 const first=new Date(range.from+'T00:00:00Z').getTime();
 if(!data.daily.every((row,i)=>dateKey(row?.date)&&row.date===new Date(first+i*86400000).toISOString().slice(0,10)&&count(row.views))||
    data.daily.at(-1).date!==range.to||data.daily.at(-1).views!==data.todayViews||
    !data.byLocale.every(row=>locales.includes(row?.locale)&&count(row.views))||
    new Set(data.byLocale.map(row=>row.locale)).size!==locales.length||
    sum(data.daily)!==data.totalViews||sum(data.byLocale)!==data.totalViews)throw Error('Invalid analytics');
 return data;
}
export async function getAnalytics(id,days,signal){
 if(!isObjectId(id)||!ranges.includes(days))throw Error('Invalid analytics request');
 return normalizeAnalytics((await api.get('/restaurants/'+id+'/analytics',{params:{days},signal})).data,days);
}
export function analyticsError(error){
 const status=error?.response?.status;
 return status===404?'notFound':status===403?'forbidden':status===429?'rate':'failed';
}
export function dailyCsv(data){
 // The normalized UTC dates and non-negative counts cannot be spreadsheet formulas.
 return 'date_utc,menu_views\r\n'+data.daily.map(row=>row.date+','+row.views).join('\r\n')+'\r\n';
}
export function chartScale(daily){
 const max=Math.max(0,...daily.map(row=>row.views));
 if(max<=4)return {max:Math.max(1,max),ticks:Array.from({length:Math.max(1,max)+1},(_,i)=>i)};
 const rough=max/4,power=10**Math.floor(Math.log10(rough)),step=[1,2,5,10].map(n=>n*power).find(n=>n>=rough);
 const limit=Math.ceil(max/step)*step;
 return {max:limit,ticks:Array.from({length:Math.round(limit/step)+1},(_,i)=>i*step)};
}
