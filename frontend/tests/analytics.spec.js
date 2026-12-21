import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {analyticsCopy} from '../src/owner/analytics/copy.js';
import {normalizeAnalytics,dailyCsv,chartScale} from '../src/owner/analytics/data.js';

async function register(page){
 const [a,b]=randomBytes(2),headers={'X-Forwarded-For':'198.20.'+a+'.'+b};
 await page.context().setExtraHTTPHeaders(headers);
 const res=await page.request.post('/api/v1/auth/register',{headers,data:{name:'Analytics Fixture',email:'analytics-'+randomUUID()+'@fixture.example',password:'fixture analytics password 2026'}});
 expect(res.status(),await res.text()).toBe(201);
 return {...headers,Authorization:'Bearer '+(await res.json()).accessToken};
}
async function seed(page,headers){
 async function post(path,data){const r=await page.request.post(path,{headers,data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();}
 const {restaurant}=await post('/api/v1/restaurants',{name:'Juniper Kitchen',slug:'analytics-'+randomUUID().slice(0,8),currency:'TRY',defaultLocale:'en',enabledLocales:['tr','ar','en']});
 const base='/api/v1/restaurants/'+restaurant.id;
 const {category}=await post(base+'/menu/categories',{name:{en:'Main dishes',ar:'الأطباق',tr:'Yemekler'}});
 await post(base+'/menu/products',{categoryId:category.id,name:{en:'Seasonal salad',tr:'Mevsim salatası',ar:'سلطة موسمية'},priceMinor:15000});
 await post(base+'/publishing/publish',{});
 return {restaurant,base,publicPath:'/api/v1/public/menus/'+restaurant.slug};
}
async function openPanel(page,restaurant){
 await page.goto('/dashboard/restaurants');
 await page.locator('.auth-language select').selectOption('en');
 await page.locator('.owner-restaurant-card').filter({has:page.getByRole('heading',{name:restaurant.name})}).getByRole('link',{name:analyticsCopy.en.manage,exact:true}).click();
 await expect(page.getByRole('heading',{name:analyticsCopy.en.title,exact:true})).toBeVisible();
}
const c=analyticsCopy.en;
test('analytics data validation, UTC chronology, chart scale and deterministic CSV',()=>{
 const daily=Array.from({length:7},(_,i)=>({date:'2026-12-'+String(i+1).padStart(2,'0'),views:i===6?12:0}));
 const valid={range:{from:'2026-12-01',to:'2026-12-07',days:7,timezone:'UTC'},totalViews:12,todayViews:12,daily,byLocale:[{locale:'tr',views:12},{locale:'en',views:0},{locale:'ar',views:0}]};
 expect(normalizeAnalytics(valid,7)).toEqual(valid);
 expect(()=>normalizeAnalytics({...valid,totalViews:13},7)).toThrow();
 expect(()=>normalizeAnalytics({...valid,daily:[...daily].reverse()},7)).toThrow();
 expect(()=>normalizeAnalytics({...valid,byLocale:[valid.byLocale[0],valid.byLocale[1],valid.byLocale[1]]},7)).toThrow();
 expect(dailyCsv(valid)).toContain('2026-12-07,12\r\n');
 expect(chartScale(daily).max).toBeGreaterThanOrEqual(12);
 expect(chartScale([{views:0}])).toEqual({max:1,ticks:[0,1]});
});
test('analytics uses actual successful guest menu reads, ranges, accessible chart controls, CSV and retry',async({page,browser})=>{
 test.setTimeout(75000);
 await page.emulateMedia({reducedMotion:'reduce'});
 const headers=await register(page),{restaurant,base,publicPath}=await seed(page,headers);
 await openPanel(page,restaurant);
 await expect(page.getByText(c.empty,{exact:true})).toBeVisible();
 await expect(page.locator('.analytics-metric').first().locator('strong')).toHaveText('0');
 // Actually read the published menu with a guest client. HEAD and failed GET do not count.
 const guest=await browser.newContext({baseURL:'http://127.0.0.1:4173'});const req=guest.request;
 for(const lang of ['en','en','en','tr','ar','ar'])expect((await req.get(publicPath+'?lang='+lang)).status()).toBe(200);
 expect((await req.head(publicPath)).status()).toBe(200);
 expect((await req.get('/api/v1/public/menus/missing-analytics-menu')).status()).toBe(404);
 await guest.close();
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.getByRole('button',{name:c.refresh,exact:true}).click();
 await expect(page.locator('.analytics-metric').first().locator('strong')).toHaveText('6');
 await expect(page.locator('.analytics-metric').nth(1).locator('strong')).toHaveText('6');
 await expect(page.locator('.analytics-locale').filter({hasText:'English'}).locator('strong')).toHaveText('3 · 50%');
 await expect(page.locator('.analytics-locale').filter({hasText:'العربية'}).locator('strong')).toHaveText('2 · 33.3%');
 await expect(page.locator('.analytics-locale').filter({hasText:'Türkçe'}).locator('strong')).toHaveText('1 · 16.7%');
 await page.getByRole('button',{name:'7 days',exact:true}).click();
 await expect(page.locator('.analytics-day')).toHaveCount(7);
 await expect(page.locator('.analytics-metric').nth(2).locator('strong')).toHaveText('0.9');
 await expect(page.locator('.analytics-selected strong')).toHaveText('6 views');
 const current=page.locator('.analytics-day[aria-pressed=true]');
 await current.focus();await page.keyboard.press('ArrowLeft');await expect(page.locator('.analytics-selected strong')).toHaveText('0 views');
 await page.keyboard.press('End');await expect(page.locator('.analytics-selected strong')).toHaveText('6 views');
 const selection=page.getByRole('combobox',{name:c.dayPicker});await selection.selectOption('0');await expect(page.locator('.analytics-selected strong')).toHaveText('0 views');
 await page.getByText(c.table,{exact:true}).click();await expect(page.locator('.analytics-table tbody tr')).toHaveCount(7);
 const filePromise=page.waitForEvent('download');await page.getByRole('button',{name:c.download,exact:true}).click();const file=await filePromise;
 expect(file.suggestedFilename()).toBe(restaurant.slug+'-analytics-7d.csv');
 const real=(await (await page.request.get(base+'/analytics?days=7',{headers})).json());expect(await readFile(await file.path(),'utf8')).toBe(dailyCsv(real));
 await page.evaluate(()=>{
  window.__barSamples=[];const start=performance.now();
  function sample(){const e=document.querySelector('.analytics-day:last-child .analytics-bar');if(e&&document.querySelectorAll('.analytics-day').length===90&&e.offsetHeight)window.__barSamples.push(e.getBoundingClientRect().height/e.offsetHeight);
   if(performance.now()-start<2500)requestAnimationFrame(sample);}
  requestAnimationFrame(sample);
 });
 await page.getByRole('button',{name:'90 days',exact:true}).click();await expect(page.locator('.analytics-day')).toHaveCount(90);
 await expect.poll(()=>page.evaluate(()=>Math.min(1,...window.__barSamples))).toBeLessThan(.9);
 await expect.poll(()=>page.locator('.analytics-day').last().locator('.analytics-bar').evaluate(e=>e.getBoundingClientRect().height/e.offsetHeight)).toBeCloseTo(1,1);
 await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
 await page.route('**/analytics?days=*',route=>route.abort());
 await page.getByRole('button',{name:'30 days',exact:true}).click();await expect(page.getByRole('alert')).toHaveText(c.failed);
 await expect(page.locator('.analytics-metric')).toHaveCount(0);
 await page.unroute('**/analytics?days=*');await page.getByRole('button',{name:c.refresh,exact:true}).last().click();await expect(page.locator('.analytics-metric').first().locator('strong')).toHaveText('6');
 // Real layout and WCAG smoke checks in each supported language.
 for(const lang of ['en','tr','ar']){
  await page.locator('.auth-language select').selectOption(lang);
  await expect(page.getByRole('heading',{name:analyticsCopy[lang].title,exact:true})).toBeVisible();
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),lang+' '+width).toBeLessThanOrEqual(1);
   if([390,1440].includes(width)){
    const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
   }
  }
 }
 // Capture exact real UI with fixture counts for visual review.
 await page.locator('.auth-language select').selectOption('en');
 await page.setViewportSize({width:1440,height:1000});
 await page.screenshot({path:test.info().outputPath('analytics-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:test.info().outputPath('analytics-mobile.png'),fullPage:true});
});
test('analytics rejects guest and foreign restaurant access without disclosing metrics',async({page,browser})=>{
 const headers=await register(page),{restaurant,base}=await seed(page,headers);
 const other=await browser.newContext({baseURL:'http://127.0.0.1:4173'}),p=await other.newPage();
 await p.goto('/dashboard/restaurants/'+restaurant.id+'/analytics');await expect(p).toHaveURL(/\/login$/);
 const foreign=await register(p);
 expect((await p.request.get(base+'/analytics',{headers:foreign})).status()).toBe(404);
 await p.goto('/dashboard/restaurants/'+restaurant.id+'/analytics');
 await p.locator('.auth-language select').selectOption('en');await expect(p.getByRole('alert')).toHaveText(c.notFound);await expect(p.locator('.analytics-metric')).toHaveCount(0);
 await other.close();
});
