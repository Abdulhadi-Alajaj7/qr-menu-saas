import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {customerCopy,indexMenu,filterMenu,normalizeSearch} from '../src/public-menu/presentation.js';
const photo=await readFile(new URL('../public/images/menu-preview.webp',import.meta.url));
const cover=await readFile(new URL('../public/images/menu-hero.webp',import.meta.url));

async function seed(request){
 const [a,b]=randomBytes(2),ip={'X-Forwarded-For':'198.19.'+a+'.'+b};
 const register=await request.post('/api/v1/auth/register',{headers:ip,data:{name:'Customer Menu Fixture',email:'guest-'+randomUUID()+'@fixture.example',password:'fixture customer password 2026'}});
 expect(register.status()).toBe(201);
 const headers={...ip,Authorization:'Bearer '+(await register.json()).accessToken};
 async function post(path,data){const r=await request.post(path,{headers,data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();}
 const {restaurant}=await post('/api/v1/restaurants',{name:'Saffron Table',slug:'guest-'+randomUUID().slice(0,8),currency:'TRY',defaultLocale:'tr',enabledLocales:['tr','en','ar'],description:'Seasonal kitchen, fresh ingredients.'});
 const base='/api/v1/restaurants/'+restaurant.id;
 const {category:main}=await post(base+'/menu/categories',{name:{tr:'Ana yemekler',en:'Main dishes',ar:'الأطباق الرئيسية'}});
 const {category:drinks}=await post(base+'/menu/categories',{name:{tr:'İçecekler',en:'Drinks',ar:'المشروبات'}});
 const {product}=await post(base+'/menu/products',{categoryId:main.id,name:{tr:'Izgara tavuk',en:'Grilled chicken',ar:'دجاج مشوي'},description:{tr:'Taze kekik',en:'Fresh oregano',ar:'زعتر طازج'},priceMinor:24550});
 await post(base+'/menu/products',{categoryId:drinks.id,name:{tr:'Soğuk çay',en:'Iced tea',ar:'شاي بارد'},priceMinor:0});
 await post(base+'/menu/products',{categoryId:main.id,name:{tr:'Çorba',en:'Soup',ar:'شوربة'},priceMinor:1000,isAvailable:false});
 for(const [path,data] of [['cover',cover],['products/'+product.id,photo]]){
  const r=await request.put(base+'/media/'+path,{headers:{...headers,'Content-Type':'image/webp'},data});expect(r.status(),await r.text()).toBe(201);
 }
 const settings=await request.patch(base+'/publishing/settings',{headers,data:{showUnavailableProducts:true,primaryColor:'#173e30',accentColor:'#167d62',backgroundColor:'#f8f7f3',textColor:'#15362c'}});expect(settings.status()).toBe(200);
 await post(base+'/publishing/publish',{});
 return {restaurant,base,headers};
}
test('localized search matches accents, dotted/dotless i and Arabic diacritics without indexing hidden descriptions',()=>{
 expect(normalizeSearch('İÇECEKLER Işık')).toBe('icecekler isik');
 expect(normalizeSearch('أَطْبَاق')).toBe('اطباق');
 const category={id:'1',name:'Drinks',products:[{id:'a',name:'Tea',description:'secret',isAvailable:true},{id:'b',name:'Coffee',isAvailable:false}]};
 const index=indexMenu([category],{showDescriptions:false,showUnavailableProducts:false});
 expect(filterMenu(index,'drinks tea',null)[0].products.map(x=>x.id)).toEqual(['a']);
 expect(filterMenu(index,'secret',null)).toEqual([]);
 expect(filterMenu(index,'coffee',null)).toEqual([]);
 expect(filterMenu(index,'tea','2')).toEqual([]);
});
test('real customer menu supports instant discovery, details, visibility, animated state and mobile RTL',async({page,request})=>{
 test.setTimeout(65000);
 const {restaurant,base,headers}=await seed(request);
 await page.setViewportSize({width:390,height:844});await page.emulateMedia({reducedMotion:'no-preference'});
 let reads=0;page.on('request',r=>{if(r.url().includes('/public/menus/'))reads++;});
 await page.goto('/m/'+restaurant.slug+'?lang=en');
 const c=customerCopy.en;
 await expect(page.getByRole('heading',{name:restaurant.name,exact:true})).toBeVisible();
 await expect(page.locator('.cm-cover img')).toBeVisible();
 await expect(page.locator('.cm-product-image img')).toBeVisible();
 await expect(page.getByRole('status')).toHaveText('3 items');
 const search=page.getByRole('searchbox',{name:c.search});
 await search.fill('oregano');await expect(page.locator('.cm-product')).toHaveCount(1);
 await expect(page.getByText('Grilled chicken',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:c.clear,exact:true}).click();
 await expect(search).toBeFocused();
 await page.evaluate(()=>{window.__menuAnimations=[];document.addEventListener('animationstart',e=>window.__menuAnimations.push(e.animationName));});
 await page.getByRole('button',{name:'Drinks',exact:true}).click();
 await expect(page.getByRole('button',{name:'Drinks',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.cm-product')).toHaveCount(1);
 await expect.poll(()=>page.evaluate(()=>window.__menuAnimations)).toContain('cm-results-in');
 await search.fill('chicken');await expect(page.getByText(c.noResults)).toBeVisible();
 await page.getByRole('button',{name:c.reset}).click();await expect(page.locator('.cm-product')).toHaveCount(3);
 const opener=page.getByRole('button',{name:c.details+': Grilled chicken'});
 await opener.click();
 const dialog=page.getByRole('dialog',{name:'Grilled chicken'});
 await expect(dialog).toBeVisible();await expect(dialog.getByText('Fresh oregano')).toBeVisible();
 await expect(dialog.getByText(c.available,{exact:true})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.__menuAnimations)).toContain('cm-detail-in');
 await expect(dialog.locator('.cm-detail-image img')).toBeVisible();
 await page.emulateMedia({reducedMotion:'reduce'});
 await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
 await page.getByRole('button',{name:c.details+': Soup'}).click();
 await expect(page.getByRole('dialog').getByText(c.unavailable)).toBeVisible();
 await page.getByRole('button',{name:c.close,exact:true}).click();
 expect(reads).toBe(1); // search, category filters and details never record extra public reads.
 await page.getByRole('button',{name:c.details+': Iced tea'}).click();
 await expect(page.getByRole('dialog').locator('strong')).toHaveText(/0[.,]00/);
 const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
 expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
 await page.keyboard.press('Escape');
 await request.patch(base+'/publishing/settings',{headers,data:{showDescriptions:false,showPrices:false,showProductImages:false,showUnavailableProducts:false}});
 await page.reload();await expect(page.locator('.cm-product')).toHaveCount(2);
 await search.fill('oregano');await expect(page.getByText(c.noResults)).toBeVisible();
 await page.getByRole('button',{name:c.reset}).click();
 await opener.click();await expect(page.getByRole('dialog').locator('strong,.cm-detail-image,p')).toHaveCount(0);
 await page.keyboard.press('Escape');
 await page.getByRole('combobox',{name:c.language}).selectOption('tr');
 const tr=customerCopy.tr;
 await page.getByRole('searchbox',{name:tr.search}).fill('soguk cay');
 await expect(page.getByText('Soğuk çay',{exact:true})).toBeVisible();
 await page.getByRole('combobox',{name:tr.language}).selectOption('ar');
 await expect(page.locator('html')).toHaveAttribute('dir','rtl');
 const ar=customerCopy.ar;
 await page.getByRole('searchbox',{name:ar.search}).fill('دَجَاج');
 await expect(page.getByText('دجاج مشوي',{exact:true})).toBeVisible();
 for(const width of [320,390,768,1440]){
  await page.setViewportSize({width,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
 }
});
