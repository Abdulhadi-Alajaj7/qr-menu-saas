import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';
import {menuCopy} from '../src/owner/menu/copy.js';
import {ownerCopy} from '../src/owner/copy.js';
import {initialMenuDraft,inputPrice,parsePrice,menuPayload,validateMenuDraft} from '../src/owner/menu/data.js';
const c=menuCopy.en,o=ownerCopy.en;
const pass='fixture menu password 2026';
async function login(page,{email='layout-owner@fixture.example',password='fixture only layout password 2026',register=false}={}){
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.goto(register?'/register':'/login');await page.locator('.auth-language select').selectOption('en');
 await expect(page.locator('button[type=submit]')).toBeEnabled();
 if(register)await page.locator('#auth-name').fill('Menu Owner');
 await page.locator('#auth-email').fill(email);await page.locator('#auth-password').fill(password);
 if(register)await page.locator('#auth-confirmPassword').fill(password);
 const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/'+(register?'register':'login')));
 await page.locator('button[type=submit]').click();expect((await response).status()).toBe(register?201:200);
 await expect(page).toHaveURL(/\/dashboard$/);
}
async function restaurantMenu(page,name){
 const card=page.locator('.owner-restaurant-card').filter({has:page.getByRole('heading',{name,exact:true})});
 await card.getByRole('link',{name:c.manage}).click();
 await expect(page).toHaveURL(/\/dashboard\/restaurants\/[a-f0-9]{24}\/menu$/);
 await expect(page.getByRole('heading',{name:c.title,exact:true})).toBeVisible();
 return page.url().split('/').at(-2);
}
async function tab(page,kind,locale='en'){
 await page.locator('.menu-view-tabs').getByRole('button',{name:new RegExp('^'+menuCopy[locale][kind])}).click();
}
async function createCategory(page,name,translations={}){
 await page.getByRole('button',{name:c.addCategory,exact:true}).first().click();
 const editor=page.getByRole('dialog',{name:c.newCategory});
 await editor.locator('[name=name-en]').fill(name);
 for(const [lang,value] of Object.entries(translations)){
  await editor.getByRole('button',{name:lang==='tr'?'Türkçe':'العربية',exact:true}).click();
  await editor.locator('[name=name-'+lang+']').fill(value);
 }
 const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/menu/categories'));
 await editor.getByRole('button',{name:c.createCategory,exact:true}).click();
 const result=await response;expect(result.status()).toBe(201);
 await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
 return result;
}
test('price uses exact currency minor units; edit payloads preserve other translations and managed images',()=>{
 expect(parsePrice('123,45','TRY')).toBe(12345);
 expect(parsePrice('١٢٣٫٤٥','TRY')).toBe(12345);
 expect(parsePrice('۰.۱','TRY')).toBe(10);
 expect(parsePrice('19.999','KWD')).toBe(19999);
 expect(parsePrice('19.9','JPY')).toBeNull();
 for(const value of ['1,000.00','1e3','-1','1.234','1000000000.01','','2.'])expect(parsePrice(value,'TRY')).toBeNull();
 expect(parsePrice('1000000000','TRY')).toBe(100000000000);
 expect(inputPrice(12345,'TRY')).toBe('123.45');
 const restaurant={currency:'TRY',defaultLocale:'en'},categoryId='a'.repeat(24);
 const record={name:{en:'Soup',tr:'Çorba',ar:'شوربة'},description:{en:'Hot'},categoryId,priceMinor:12345,imageUrl:'/api/v1/public/media/'+'b'.repeat(24),sortOrder:0,isAvailable:true};
 const value=initialMenuDraft('products',restaurant,record);
 expect(validateMenuDraft('products',value,restaurant,[],record)).toEqual({});
 expect(menuPayload('products',value,restaurant,record)).toEqual({});
 value.name.tr='';value.name.ar='حساء';value.description.en='';value.price='12,99';
 expect(menuPayload('products',value,restaurant,record)).toEqual({name:{tr:null,ar:'حساء'},description:{en:null},priceMinor:1299});
});

test('real category and product CRUD, translation patches, decimal prices, orphan recovery and quotas',async({page,browser})=>{
 test.setTimeout(45_000);
 await login(page,{email:'menu-'+randomUUID()+'@fixture.example',password:pass,register:true});
 await page.getByRole('button',{name:o.add,exact:true}).first().click();
 const restaurant=page.getByRole('dialog',{name:o.createTitle});
 await restaurant.locator('[name=name]').fill('Menu Test Kitchen');
 await restaurant.locator('[name=slug]').fill('menu-test-'+randomUUID());
 await restaurant.locator('[name=currency]').selectOption('TRY');
 await restaurant.getByRole('button',{name:o.create,exact:true}).click();
 await expect(page.getByRole('heading',{name:'Menu Test Kitchen'})).toBeVisible();
 const rid=await restaurantMenu(page,'Menu Test Kitchen');
 await expect(page.getByRole('heading',{name:c.categoryEmpty})).toBeVisible();
 await page.getByRole('button',{name:c.addCategory,exact:true}).first().click();
 const blank=page.getByRole('dialog',{name:c.newCategory});
 await blank.getByRole('button',{name:c.createCategory,exact:true}).click();
 await expect(blank.getByText(c.translationNameError)).toBeVisible();
 await blank.getByRole('button',{name:c.cancel,exact:true}).click();
 const first=await createCategory(page,'Main dishes',{tr:'Ana yemekler',ar:'الأطباق'});
 const cat1=(await first.json()).category,cat2=(await (await createCategory(page,'Drinks')).json()).category;
 expect(first.request().postDataJSON().name).toEqual({en:'Main dishes',tr:'Ana yemekler',ar:'الأطباق'});
 let card=page.locator('.menu-category-card').filter({has:page.getByRole('heading',{name:'Main dishes',exact:true})});
 await card.getByRole('button',{name:c.edit,exact:true}).click();
 let editor=page.getByRole('dialog',{name:c.editCategory});
 await editor.getByRole('button',{name:'Türkçe',exact:true}).click();
 await expect(editor.locator('[name=name-tr]')).toHaveValue('Ana yemekler');
 await editor.locator('[name=name-tr]').fill('Ana tabaklar');
 await editor.getByRole('button',{name:'العربية',exact:true}).click();
 await editor.locator('[name=name-ar]').fill('');
 const patch=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/categories/'+cat1.id));
 await editor.getByRole('button',{name:c.save,exact:true}).click();
 const changed=await patch;expect(changed.status()).toBe(200);
 expect(changed.request().postDataJSON()).toEqual({name:{tr:'Ana tabaklar',ar:null}});
 await expect(card.getByRole('heading',{name:'Main dishes'})).toBeVisible();
 await card.getByRole('button',{name:c.products,exact:true}).click();
 await expect(page.getByRole('combobox',{name:c.categoryFilter})).toHaveValue(cat1.id);
 await page.getByRole('button',{name:c.addProduct,exact:true}).first().click();
 editor=page.getByRole('dialog',{name:c.newProduct});
 await expect(editor.locator('[name=categoryId]')).toHaveValue(cat1.id);
 await editor.locator('[name=name-en]').fill('Grilled salmon');
 await editor.locator('[name=description-en]').fill('With herbs');
 await editor.locator('[name=price]').fill('123.456');
 await editor.getByRole('button',{name:c.createProduct,exact:true}).click();
 await expect(editor.getByText(c.priceError)).toBeVisible();
 await editor.locator('[name=price]').fill('123,45');
 await editor.locator('[name=imageUrl]').fill('http://example.com/photo.jpg');
 await editor.getByRole('button',{name:c.createProduct,exact:true}).click();
 await expect(editor.getByText(c.imageError)).toBeVisible();
 await editor.locator('[name=imageUrl]').fill('');
 await editor.getByRole('button',{name:'Türkçe',exact:true}).click();
 await editor.locator('[name=name-tr]').fill('Izgara somon');
 const productPost=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/menu/products'));
 await editor.getByRole('button',{name:c.createProduct,exact:true}).click();
 const response=await productPost;expect(response.status()).toBe(201);
 const product=(await response.json()).product;expect(product.priceMinor).toBe(12345);
 expect(response.request().postDataJSON()).toMatchObject({name:{en:'Grilled salmon',tr:'Izgara somon'},description:{en:'With herbs'},categoryId:cat1.id,priceMinor:12345});
 let productCard=page.locator('.menu-product-card').filter({has:page.getByRole('heading',{name:'Grilled salmon',exact:true})});
 await expect(productCard).toBeVisible();
 await productCard.getByRole('button',{name:c.edit,exact:true}).click();
 editor=page.getByRole('dialog',{name:c.editProduct});
 await expect(editor.locator('[name=price]')).toHaveValue('123.45');
 await editor.locator('[name=price]').fill('39.9');
 await editor.locator('[name=enabled]').selectOption('false');
 const productPatch=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/products/'+product.id));
 await editor.getByRole('button',{name:c.save,exact:true}).click();
 const updated=await productPatch;expect(updated.status()).toBe(200);expect(updated.request().postDataJSON()).toEqual({priceMinor:3990,isAvailable:false});
 await expect(productCard.getByText(c.unavailable,{exact:true})).toBeVisible();
 await page.getByRole('combobox',{name:c.statusFilter}).selectOption('available');
 await expect(page.getByRole('heading',{name:c.noResult})).toBeVisible();
 await page.getByRole('combobox',{name:c.statusFilter}).selectOption('unavailable');
 await expect(productCard).toBeVisible();
 // Archive the category; the product remains and is explicitly marked as orphaned.
 await tab(page,'categories');
 await card.getByRole('button',{name:c.archive+' Main dishes'}).click();
 let archive=page.getByRole('dialog',{name:c.archiveCategory});
 await expect(archive.getByText(c.categoryArchiveHelp)).toBeVisible();
 await archive.getByRole('button',{name:c.confirmArchive,exact:true}).click();
 await expect(card).toHaveCount(0);
 await tab(page,'products');
 await expect(productCard.getByText(c.archivedCategory,{exact:true})).toBeVisible();
 await productCard.getByRole('button',{name:c.edit,exact:true}).click();
 editor=page.getByRole('dialog',{name:c.editProduct});
 await editor.locator('[name=categoryId]').selectOption(cat2.id);
 await editor.getByRole('button',{name:c.save,exact:true}).click();
 await expect(productCard.getByText('Drinks',{exact:true})).toBeVisible();
 await expect(productCard.getByText(c.archivedCategory,{exact:true})).toHaveCount(0);
 await productCard.getByRole('button',{name:c.archive+' Grilled salmon'}).click();
 archive=page.getByRole('dialog',{name:c.archiveProduct});
 await archive.getByRole('button',{name:c.cancel,exact:true}).click();await expect(productCard).toBeVisible();
 await productCard.getByRole('button',{name:c.archive+' Grilled salmon'}).click();
 await archive.getByRole('button',{name:c.confirmArchive,exact:true}).click();
 await expect(productCard).toHaveCount(0);
 await tab(page,'categories');
 const headers={Authorization:first.request().headers().authorization};
 for(let i=0;i<4;i++){
  const result=await page.request.post('/api/v1/restaurants/'+rid+'/menu/categories',{headers,data:{name:{en:'Quota category '+i}}});expect(result.status()).toBe(201);
 }
 const denied=await page.request.post('/api/v1/restaurants/'+rid+'/menu/categories',{headers,data:{name:{en:'Over quota'}}});
 expect(denied.status()).toBe(409);expect((await denied.json()).error.code).toBe('PLAN_LIMIT_REACHED');
 await page.getByRole('button',{name:c.refresh,exact:true}).click();
 await expect(page.getByRole('button',{name:c.addCategory,exact:true}).first()).toBeDisabled();
 await expect(page.getByText(c.limitReached,{exact:true})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Drinks',exact:true})).toBeVisible();
 const otherContext=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
 const other=await otherContext.newPage();
 await login(other);
 const foreignResponse=other.waitForResponse(r=>r.url().endsWith('/api/v1/restaurants/'+rid));
 await other.goto('/dashboard/restaurants/'+rid+'/menu');
 expect((await foreignResponse).status()).toBe(404);
 await expect(other.getByRole('alert')).toHaveText(c.notFound);
 await otherContext.close();
});

test('real seeded menu supports server pagination, filters, localization and mobile/desktop accessibility',async({page})=>{
 test.setTimeout(60_000);
 await login(page);await restaurantMenu(page,'Olive Kitchen');
 await expect(page.getByRole('heading',{name:'Main dishes',exact:true})).toBeVisible();
 await tab(page,'products');await expect(page.locator('.menu-product-card')).toHaveCount(12);
 await page.getByRole('button',{name:c.next,exact:true}).click();await expect(page.locator('.menu-product-card')).toHaveCount(2);
 await page.getByRole('button',{name:c.prev,exact:true}).click();await expect(page.locator('.menu-product-card')).toHaveCount(12);
 await page.getByRole('combobox',{name:c.statusFilter}).selectOption('unavailable');await expect(page.locator('.menu-product-card')).toHaveCount(1);
 await page.getByRole('combobox',{name:c.statusFilter}).selectOption('all');await expect(page.locator('.menu-product-card')).toHaveCount(12);
 for(const locale of ['tr','ar','en']){
  const copy=menuCopy[locale];
  await page.locator('.auth-language select').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   for(const kind of ['categories','products']){
    await tab(page,kind,locale);
    await expect(page.getByRole('heading',{name:copy.title,exact:true})).toBeVisible();
    await expect(page.locator(kind==='categories'?'.menu-category-card':'.menu-product-card').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if(width===390||width===1440){
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
    }
   }
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:copy.addProduct,exact:true}).first().click();
  const dialog=page.getByRole('dialog',{name:copy.newProduct});await expect(dialog).toBeVisible();
  const bounds=await dialog.locator('.owner-dialog-actions').boundingBox();expect(bounds.y+bounds.height).toBeLessThanOrEqual(845);
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
 }
});
test('menu route blocks guests and foreign restaurants; failed requests offer retry',async({page})=>{
 const foreign='f'.repeat(24);
 await page.goto('/dashboard/restaurants/'+foreign+'/menu');await expect(page).toHaveURL(/\/login$/);
 await login(page);await page.goto('/dashboard/restaurants/'+foreign+'/menu');
 await expect(page.getByRole('alert')).toHaveText(c.notFound);
 await page.getByRole('link',{name:c.back,exact:true}).click();
 await restaurantMenu(page,'Olive Kitchen');
 await expect(page.getByRole('heading',{name:'Main dishes',exact:true})).toBeVisible();
 await page.route('**/menu/categories?**',route=>route.abort());
 await page.getByRole('button',{name:c.refresh,exact:true}).click();
 await expect(page.getByRole('alert')).toContainText(c.loadError);
 await page.unroute('**/menu/categories?**');
 await page.getByRole('button',{name:c.refresh,exact:true}).last().click();
 await expect(page.getByRole('heading',{name:'Main dishes',exact:true})).toBeVisible();
});
