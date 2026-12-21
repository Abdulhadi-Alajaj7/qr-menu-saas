import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID,randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {publishingCopy} from '../src/owner/publishing/copy.js';
import {customerCopy,menuPalette,contrast} from '../src/public-menu/presentation.js';
import {designPatch,validFile,publicLink,previewCategories} from '../src/owner/publishing/data.js';
const requireBackend=createRequire(new URL('../../backend/package.json',import.meta.url));
const QRCode=requireBackend('qrcode');
const c=publishingCopy.en;
const image={name:'restaurant.webp',mimeType:'image/webp',buffer:await readFile(new URL('../public/images/menu-preview.webp',import.meta.url))};
const cover={name:'cover.webp',mimeType:'image/webp',buffer:await readFile(new URL('../public/images/menu-hero.webp',import.meta.url))};
async function login(page,{existing=false}={}){
 // Distinct simulated clients only in the isolated fixture. Existing production
 // rate limits remain active; the test process never contacts the real backend.
 const [a,b]=randomBytes(2);
 await page.context().setExtraHTTPHeaders({'X-Forwarded-For':'198.18.'+a+'.'+b});
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(existing?'/login':'/register');await page.locator('.auth-language select').selectOption('en');
 if(!existing)await page.locator('#auth-name').fill('Publishing Owner');
 await page.locator('#auth-email').fill(existing?'layout-owner@fixture.example':'publish-'+randomUUID()+'@fixture.example');
 const password=existing?'fixture only layout password 2026':'fixture publishing password 2026';
 await page.locator('#auth-password').fill(password);
 if(!existing)await page.locator('#auth-confirmPassword').fill(password);
 const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/'+(existing?'login':'register')));
 await page.locator('button[type=submit]').click();
 const result=await response;expect(result.status()).toBe(existing?200:201);const data=await result.json();expect(data.accessToken).toBeTruthy();
 await expect(page).toHaveURL(/\/dashboard$/);return {Authorization:'Bearer '+data.accessToken};
}
async function seed(page,headers,{withProducts=true}={}){
 const slug='publish-'+randomUUID().slice(0,8),name='Bistro '+slug.slice(-8);
 const res=await page.request.post('/api/v1/restaurants',{headers,data:{name,slug,currency:'TRY',defaultLocale:'tr',enabledLocales:['tr','en','ar'],description:'Seasonal kitchen',address:'Konya'}});
 expect(res.status()).toBe(201);const restaurant=(await res.json()).restaurant;
 const base='/api/v1/restaurants/'+restaurant.id;
 let product;
 if(withProducts){
  const cat=await page.request.post(base+'/menu/categories',{headers,data:{name:{tr:'Ana yemekler',en:'Main dishes',ar:'الأطباق الرئيسية'}}});
  expect(cat.status()).toBe(201);const category=(await cat.json()).category;
  const pr=await page.request.post(base+'/menu/products',{headers,data:{categoryId:category.id,name:{tr:'Izgara somon',en:'Grilled salmon',ar:'سلمون مشوي'},description:{tr:'Taze',en:'Fresh seasonal fish',ar:'سمك طازج'},priceMinor:24550}});
  expect(pr.status()).toBe(201);product=(await pr.json()).product;
  const out=await page.request.post(base+'/menu/products',{headers,data:{categoryId:category.id,name:{en:'Sold out dish',tr:'Tükendi',ar:'صنف غير متاح'},priceMinor:5000,isAvailable:false}});
  expect(out.status()).toBe(201);
 }
 await page.goto('/dashboard/restaurants');
 await page.locator('.owner-restaurant-card').filter({has:page.getByRole('heading',{name,exact:true})}).getByRole('link',{name:c.manage,exact:true}).click();
 await expect(page.getByRole('heading',{name:c.title,exact:true})).toBeVisible();
 return {restaurant,base,product};
}
async function upload(page,kind,file=image){
 await page.getByRole('button',{name:c[kind],exact:true}).click();
 const dialog=page.getByRole('dialog',{name:c[kind]});
 await dialog.locator('input[type=file]').setInputFiles(file);
 const res=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/media/'));
 await dialog.getByRole('button',{name:c.upload,exact:true}).click();
 const response=await res;expect(response.status()).toBe(201);
 const asset=(await response.json()).image;
 await expect(dialog).toHaveCount(0);return asset;
}
async function remove(page,kind){
 await page.getByRole('button',{name:c[kind],exact:true}).click();
 await page.getByRole('dialog',{name:c[kind]}).getByRole('button',{name:c.remove,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:c.removeTitle});await dialog.getByRole('button',{name:c.removeConfirm,exact:true}).click();
 await expect(dialog).toHaveCount(0);
}
async function togglePublish(page,publish=true){
 await page.getByRole('button',{name:publish?c.publish:c.unpublish,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:publish?c.publishTitle:c.unpublishTitle});
 await dialog.getByRole('button',{name:publish?c.publish:c.unpublish,exact:true}).click();
 return dialog;
}
test('design patches exclude image URLs, colors remain legible and preview filters real availability',()=>{
 const saved={template:'modern',fontStyle:'sans',primaryColor:'#ffffff',accentColor:'#cccccc',backgroundColor:'#ffffff',textColor:'#dddddd',showProductImages:true,showDescriptions:true,showPrices:true,showUnavailableProducts:false,logoUrl:null,coverImageUrl:null};
 expect(designPatch(saved,{...saved,template:'classic',logoUrl:'/api/v1/public/media/'+'a'.repeat(24)})).toEqual({template:'classic'});
 const palette=menuPalette(saved);expect(contrast(palette['--cm-bg'],palette['--cm-ink'])).toBeGreaterThanOrEqual(4.5);
 expect(publicLink('javascript:alert(1)')).toBeNull();expect(publicLink('https://example.test/m/menu')).toBe('https://example.test/m/menu');
 expect(validFile({type:'image/svg+xml',size:10})).toBe(false);expect(validFile({type:'image/png',size:5*1024*1024+1})).toBe(false);
 const product={name:{en:'Dish'},description:null,priceMinor:100};
 const groups=[{category:{id:'1',name:{en:'Main'}},all:[product],available:[]}];
 expect(previewCategories(groups,saved,'en','en')).toEqual([]);
 expect(previewCategories(groups,{...saved,showUnavailableProducts:true},'en','en')[0].products[0].name).toBe('Dish');
});
test('real publishing, raw image uploads, QR PNG, visibility, translation and unpublish',async({page,browser})=>{
 test.setTimeout(65000);
 const headers=await login(page),{restaurant,base,product}=await seed(page,headers);
 const before=await page.request.get(base+'/analytics',{headers});expect(before.status()).toBe(200);
 const publicPath='/api/v1/public/menus/'+restaurant.slug;
 expect((await page.request.get(publicPath)).status()).toBe(404);
 await expect(page.locator('.cm-preview')).toBeVisible();await expect(page.locator('.cm-preview').getByText('Izgara somon')).toBeVisible();
 await page.getByRole('combobox',{name:c.previewLocale}).selectOption('en');await expect(page.locator('.cm-preview').getByText('Grilled salmon')).toBeVisible();
 await page.getByRole('button',{name:c.classic,exact:true}).click();
 await page.getByRole('button',{name:c.serif,exact:true}).click();
 await page.locator('input[name=primaryColor]').fill('#173e30');
 await page.getByRole('switch',{name:c.showPrices}).uncheck();await page.getByRole('switch',{name:c.showDescriptions}).uncheck();
 await page.getByRole('switch',{name:c.showUnavailableProducts}).check();await expect(page.locator('.cm-preview').getByText('Sold out dish')).toBeVisible();
 await expect(page.locator('.cm-preview .cm-product-bottom strong')).toHaveCount(0);
 const logo=await upload(page,'logo'),banner=await upload(page,'cover',cover);
 await expect(page.locator('.cm-preview .cm-logo img')).toBeVisible();await expect(page.locator('.cm-preview .cm-cover img')).toBeVisible();
 await expect(page.getByRole('button',{name:c.publish,exact:true})).toBeDisabled();
 await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByText(c.saved,{exact:true})).toBeVisible();
 const settings=(await (await page.request.get(base+'/publishing',{headers})).json()).settings;
 expect(settings).toMatchObject({template:'classic',fontStyle:'serif',primaryColor:'#173e30',showPrices:false,showDescriptions:false,showUnavailableProducts:true,logoUrl:logo.imageUrl,coverImageUrl:banner.imageUrl});
 // The private preview does not count as a public menu view.
 const after=await page.request.get(base+'/analytics',{headers});expect(await after.json()).toEqual(await before.json());
 expect((await page.request.get(logo.imageUrl)).status()).toBe(404);
 await page.getByRole('link',{name:c.ready,exact:true}).click();
 await page.locator('.menu-view-tabs').getByRole('button',{name:/^Products/}).click();
 const card=page.locator('.menu-product-card').filter({has:page.getByRole('heading',{name:'Grilled salmon',exact:true})});
 await card.getByRole('button',{name:c.managePhoto,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:c.product});await dialog.locator('input[type=file]').setInputFiles({name:'wrong.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg/>')});
 await expect(dialog.getByRole('alert')).toHaveText(c.fileError);
 await dialog.locator('input[type=file]').setInputFiles(image);
 const uploadResponse=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/media/products/'+product.id));
 await dialog.getByRole('button',{name:c.upload,exact:true}).click();const uploaded=await uploadResponse;expect(uploaded.status()).toBe(201);const productAsset=(await uploaded.json()).image;
 await expect(card.locator('.menu-product-photo img')).toBeVisible();
 await page.getByRole('link',{name:c.manage,exact:true}).click();await expect(page.getByRole('heading',{name:c.title,exact:true})).toBeVisible();
 const publication=(await (await page.request.get(base+'/publishing',{headers})).json());
 const qr=await page.request.get(base+'/publishing/qr',{headers});expect(qr.status()).toBe(200);
 const expected=await QRCode.toBuffer(publication.publicUrl,{type:'png',width:512,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}});
 expect(await qr.body()).toEqual(expected);
 const downloadPromise=page.waitForEvent('download');await page.getByRole('link',{name:c.download,exact:true}).click();
 const download=await downloadPromise;expect(download.suggestedFilename()).toBe(restaurant.slug+'-qr.png');expect(await readFile(await download.path())).toEqual(expected);
 await expect(await togglePublish(page)).toHaveCount(0);await expect(page.getByText(c.published,{exact:true})).toBeVisible();
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4173'});const guest=await context.newPage();await guest.emulateMedia({reducedMotion:'reduce'});
 await guest.goto(publication.publicUrl);await expect(guest.getByRole('heading',{name:restaurant.name,exact:true})).toBeVisible();await expect(guest.getByText('Izgara somon',{exact:true})).toBeVisible();
 await guest.getByRole('combobox',{name:customerCopy.tr.language}).selectOption('en');await expect(guest.getByText('Grilled salmon',{exact:true})).toBeVisible();await expect(guest.getByText('Sold out dish',{exact:true})).toBeVisible();
 await expect(guest.locator('.cm-product-image img').first()).toBeVisible();await expect(guest.locator('.cm-product-bottom strong')).toHaveCount(0);await expect(guest.getByText('Fresh seasonal fish')).toHaveCount(0);
 expect((await guest.request.get(productAsset.imageUrl)).status()).toBe(200);expect((await guest.request.get(logo.imageUrl)).status()).toBe(200);
 await page.getByRole('switch',{name:c.showProductImages}).uncheck();await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByText(c.saved,{exact:true})).toBeVisible();
 await guest.reload();await expect(guest.getByText('Grilled salmon',{exact:true})).toBeVisible();await expect(guest.locator('.cm-product-image')).toHaveCount(0);expect((await guest.request.get(productAsset.imageUrl)).status()).toBe(404);
 await remove(page,'logo');expect((await page.request.get('/api/v1/media/'+logo.id,{headers})).status()).toBe(404);
 await expect(await togglePublish(page,false)).toHaveCount(0);await expect(page.getByText(c.draft,{exact:true})).toBeVisible();
 await guest.reload();await expect(guest.getByRole('heading',{name:customerCopy.en.notFound})).toBeVisible();expect((await guest.request.get(banner.imageUrl)).status()).toBe(404);
 await context.close();
});
test('publishing rejects empty menus and other owners; failed settings save is retryable',async({page,browser})=>{
 const headers=await login(page),{restaurant,base}=await seed(page,headers,{withProducts:false});
 const dialog=await togglePublish(page);await expect(dialog.getByRole('alert')).toHaveText(c.notReady);await dialog.getByRole('button',{name:c.cancel,exact:true}).click();
 await page.getByRole('button',{name:c.minimal,exact:true}).click();
 await page.route('**/publishing/settings',route=>route.abort());
 await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByRole('alert')).toHaveText(c.errorNetwork);
 await expect(page.getByText(c.unsaved,{exact:true})).toBeVisible();await page.unroute('**/publishing/settings');
 await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByText(c.saved,{exact:true})).toBeVisible();
 const other=await browser.newContext({baseURL:'http://127.0.0.1:4173'}),guest=await other.newPage();
 await guest.goto('/dashboard/restaurants/'+restaurant.id+'/publishing');await expect(guest).toHaveURL(/\/login$/);
 const otherHeaders=await login(guest,{existing:true});
 expect((await guest.request.get(base+'/publishing',{headers:otherHeaders})).status()).toBe(404);
 await guest.goto('/dashboard/restaurants/'+restaurant.id+'/publishing');await expect(guest.getByRole('alert')).toHaveText(c.notFound);
 expect((await guest.request.get(base+'/publishing/qr',{headers:otherHeaders})).status()).toBe(404);await other.close();
});
test('publishing and customer menu layouts support Turkish, Arabic, English and reduced motion',async({page,browser})=>{
 test.setTimeout(90000);
 const headers=await login(page),{restaurant,base}=await seed(page,headers);
 await expect(page.locator('.cm-preview .cm-product').first()).toBeVisible();
 for(const locale of ['tr','ar','en']){
  await page.locator('.auth-language select').selectOption(locale);
  const copy=publishingCopy[locale];await expect(page.getByRole('heading',{name:copy.title,exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:copy.previewLocale}).selectOption(locale);
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),locale+' '+width).toBeLessThanOrEqual(1);
   if(width===390||width===1440){
    const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(axe.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
   }
  }
 }
 await expect(await togglePublish(page)).toHaveCount(0);
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4173'}),guest=await context.newPage();await guest.emulateMedia({reducedMotion:'reduce'});
 for(const lang of ['tr','ar','en']){
  await guest.goto('/m/'+restaurant.slug+'?lang='+lang);await expect(guest.getByRole('heading',{name:restaurant.name,exact:true})).toBeVisible();await expect(guest.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr');
  for(const width of [320,390,768,1440]){
   await guest.setViewportSize({width,height:900});
   expect(await guest.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),lang+' '+width).toBeLessThanOrEqual(1);
   if(width===390||width===1440){const scan=await new AxeBuilder({page:guest}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);}
  }
 }
 await context.close();
});
test('template transitions visibly animate; desktop preview changes layout and reduced motion remains respected',async({page})=>{
 await login(page,{existing:true});
 await page.locator('.owner-restaurant-card').filter({has:page.getByRole('heading',{name:'Olive Kitchen',exact:true})}).getByRole('link',{name:c.manage,exact:true}).click();
 await expect(page.locator('.cm-preview .cm-product').first()).toBeVisible();
 await page.setViewportSize({width:1440,height:950});
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(page.locator('html')).toHaveAttribute('data-motion','full');
 await page.evaluate(()=>{
  window.__previewMotionSamples=[];
  const start=performance.now();
  function sample(){
   const el=document.querySelector('.cm-preview.cm-classic .cm-hero');
   if(el)window.__previewMotionSamples.push(Number(getComputedStyle(el).opacity));
   if(performance.now()-start<2000)requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
 });
 await page.getByRole('button',{name:c.classic,exact:true}).click();
 await expect(page.locator('.cm-preview')).toHaveClass(/cm-classic/);
 await expect.poll(()=>page.evaluate(()=>Math.min(1,...window.__previewMotionSamples))).toBeLessThan(.95);
 await expect.poll(()=>page.locator('.cm-preview .cm-hero').evaluate(e=>Number(getComputedStyle(e).opacity))).toBe(1);
 await page.getByRole('button',{name:c.modern,exact:true}).click();
 await page.getByRole('button',{name:c.desktop,exact:true}).click();
 await expect(page.locator('.pub-device-stage')).toHaveClass(/desktop/);
 await expect.poll(()=>page.locator('.cm-preview .cm-product-list').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);
 await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
 await page.getByRole('button',{name:c.minimal,exact:true}).click();
 await expect(page.locator('.cm-preview .cm-hero')).toHaveCSS('opacity','1');
});
