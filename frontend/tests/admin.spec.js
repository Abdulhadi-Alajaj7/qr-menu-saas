import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID,randomBytes} from 'node:crypto';
import {adminCopy} from '../src/admin/copy.js';
import {mutationBody,normalizeOverview,normalizeList} from '../src/admin/data.js';
const c=adminCopy.en;
const password='fixture admin owner password 2026';
async function uniqueClient(context){
 const [a,b]=randomBytes(2),headers={'X-Forwarded-For':'198.22.'+a+'.'+b};await context.setExtraHTTPHeaders(headers);return headers;
}
async function admin(page){
 const ip=await uniqueClient(page.context()),r=await page.request.post('/api/v1/auth/login',{headers:ip,data:{email:'admin@fixture.example',password:'fixture only admin password 2026'}});
 expect(r.status(),await r.text()).toBe(200);const result=await r.json();
 await page.goto('/admin');await page.locator('.auth-language select').selectOption('en');
 await expect(page.getByRole('heading',{level:1})).toContainText('Test Platform Administrator');
 await expect(page.locator('.admin-metrics')).toBeVisible();
 return {...ip,Authorization:'Bearer '+result.accessToken};
}
async function seed(context){
 const ip=await uniqueClient(context),name='Audit Owner '+randomUUID().slice(0,8),email='admin-test-'+randomUUID()+'@fixture.example';
 const reg=await context.request.post('/api/v1/auth/register',{headers:ip,data:{name,email,password}});expect(reg.status()).toBe(201);const user=await reg.json(),headers={...ip,Authorization:'Bearer '+user.accessToken};
 async function post(path,data){const r=await context.request.post(path,{headers,data});expect(r.ok(),await r.text()).toBeTruthy();return r.json();}
 const {restaurant}=await post('/api/v1/restaurants',{name:'Audit Kitchen '+randomUUID().slice(0,8),slug:'audit-'+randomUUID().slice(0,8),currency:'TRY',defaultLocale:'en',enabledLocales:['en']});
 const base='/api/v1/restaurants/'+restaurant.id;
 const {category}=await post(base+'/menu/categories',{name:{en:'Main'}});
 await post(base+'/menu/products',{categoryId:category.id,name:{en:'Salad'},priceMinor:9000});
 await post(base+'/publishing/publish',{});
 return {owner:user.user,headers,restaurant,base,email,ip,publicPath:'/api/v1/public/menus/'+restaurant.slug};
}
async function reasonConfirm(page,title,reason){
 const dialog=page.getByRole('dialog',{name:title});
 await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:c.confirm,exact:true}).click();
 await expect(dialog.getByText(c.reasonError,{exact:true})).toBeVisible();
 await dialog.getByLabel(c.reason,{exact:true}).fill(reason);
 await dialog.getByRole('button',{name:c.confirm,exact:true}).click();
 await expect(dialog).toHaveCount(0);
 await expect(page.getByText(c.done,{exact:true})).toBeVisible();
}
test('admin mutation validation never accepts empty reason or invalid paid duration, and normalizers fail closed',()=>{
 expect(()=>mutationBody('assignment',{reason:' ',planCode:'pro',days:'30'})).toThrow('reasonError');
 expect(()=>mutationBody('assignment',{reason:'Valid',planCode:'pro',days:'366'})).toThrow('daysError');
 expect(mutationBody('assignment',{reason:' Free plan ',planCode:'free',days:'30'})).toEqual({planCode:'free',reason:'Free plan'});
 expect(mutationBody('moderation',{reason:'Valid',suspended:true})).toEqual({suspended:true,reason:'Valid'});
 expect(()=>normalizeOverview({})).toThrow();expect(()=>normalizeList({owners:[]},'owners')).toThrow();
});
test('real administrator reads, assigns plans, revokes sessions, moderates publication and verifies audit entries',async({page,browser})=>{
 test.setTimeout(70000);
 await page.emulateMedia({reducedMotion:'reduce'});
 const context=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
 try{
  const seedData=await seed(context),{owner,headers,restaurant,publicPath}=seedData;
  expect((await context.request.get('/api/v1/admin/overview',{headers})).status()).toBe(403);
  expect((await context.request.get(publicPath)).status()).toBe(200);
  const adminHeaders=await admin(page);
  await page.getByRole('navigation',{name:c.nav}).getByRole('link',{name:c.owners,exact:true}).click();
  await page.getByRole('searchbox',{name:c.search,exact:true}).fill(owner.email);
  await page.getByRole('button',{name:c.searchButton,exact:true}).click();
  const row=page.locator('.admin-record').filter({has:page.getByRole('heading',{name:owner.name,exact:true})});await expect(row).toBeVisible();
  await expect(page.locator('.admin-record')).toHaveCount(1);
  await row.getByRole('link',{name:c.open,exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:owner.name})).toBeVisible();
  await page.getByRole('button',{name:c.assign,exact:true}).click();
  const assignment=page.getByRole('dialog',{name:c.assign});
  await assignment.getByLabel(c.plan,{exact:true}).selectOption('pro');
  await assignment.getByLabel(c.days,{exact:true}).fill('366');
  await assignment.getByLabel(c.reason,{exact:true}).fill('Approved test entitlement');
  await assignment.getByRole('button',{name:c.confirm,exact:true}).click();await expect(assignment.getByText(c.daysError,{exact:true})).toBeVisible();
  await assignment.getByLabel(c.days,{exact:true}).fill('45');
  await assignment.getByRole('button',{name:c.confirm,exact:true}).click();await expect(assignment).toHaveCount(0);
  const mine=await (await context.request.get('/api/v1/subscriptions/me',{headers})).json();expect(mine.subscription).toMatchObject({planCode:'pro',effectivePlanCode:'pro',activationSource:'admin'});
  await expect(page.locator('.admin-detail-fields').last()).toContainText(c.pro);
  await page.getByRole('button',{name:c.suspendOwner,exact:true}).click();await reasonConfirm(page,c.suspendOwner,'Account review fixture');
  expect((await context.request.get(publicPath)).status()).toBe(404);
  expect((await context.request.get('/api/v1/auth/me',{headers})).status()).toBeGreaterThanOrEqual(400);
  await page.getByRole('button',{name:c.activateOwner,exact:true}).click();await reasonConfirm(page,c.activateOwner,'Review completed fixture');
  expect((await context.request.get(publicPath)).status()).toBe(200);
  expect((await context.request.get('/api/v1/auth/me',{headers})).status()).toBeGreaterThanOrEqual(400);
  const auth=await context.request.post('/api/v1/auth/login',{headers:seedData.ip,data:{email:seedData.email,password}});expect(auth.status()).toBe(200);
  await page.getByRole('link',{name:c.viewRestaurants,exact:true}).click();await expect(page.locator('.admin-filtered')).toContainText(owner.id);
  await expect(page.locator('.admin-record')).toHaveCount(1);
  await page.locator('.admin-record').getByRole('link',{name:c.open,exact:true}).click();
  await expect(page.getByRole('heading',{level:1,name:restaurant.name})).toBeVisible();
  await page.getByRole('button',{name:c.restrict,exact:true}).click();await reasonConfirm(page,c.restrict,'Restaurant review fixture');
  expect((await context.request.get(publicPath)).status()).toBe(404);
  const moderated=await (await page.request.get('/api/v1/admin/restaurants/'+restaurant.id,{headers:adminHeaders})).json();
  expect(moderated.restaurant.status).toBe('active');expect(moderated.restaurant.platformSuspendedAt).toBeTruthy();expect(moderated.restaurant.publishedAt).toBeTruthy();
  await page.getByRole('button',{name:c.restore,exact:true}).click();await reasonConfirm(page,c.restore,'Restaurant restored fixture');
  expect((await context.request.get(publicPath)).status()).toBe(200);
  await page.getByRole('link',{name:c.viewAudit,exact:true}).click();await expect(page.locator('.admin-filtered')).toContainText(restaurant.id);
  await expect(page.locator('.admin-audit-record')).toHaveCount(2);
  const audit=page.locator('.admin-audit-record').filter({hasText:'Restaurant review fixture'});await audit.getByText(c.changeDetails,{exact:true}).click();
  await expect(audit.locator('table')).toContainText(c.platformSuspendedAt);
  await expect(audit.locator('table')).toContainText(c.before);await expect(audit.locator('table')).toContainText(c.after);
  await page.goto('/admin/audit?targetId='+owner.id);await expect(page.locator('.admin-audit-record')).toHaveCount(3);
  await page.getByLabel(c.action,{exact:true}).selectOption('subscription_assigned');await expect(page.locator('.admin-audit-record')).toHaveCount(1);
  await expect(page.locator('.admin-audit-record')).toContainText('Approved test entitlement');
 }finally{await context.close();}
});
test('admin role guard, retry, responsive RTL views and accessible mutation dialog',async({page,browser})=>{
 test.setTimeout(80000);await page.emulateMedia({reducedMotion:'reduce'});
 const ownerContext=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
 try{
  const {owner,restaurant}=await seed(ownerContext),ownerPage=await ownerContext.newPage();
  await ownerPage.goto('/admin/owners');await expect(ownerPage).toHaveURL(/\/dashboard$/);
  await page.goto('/admin');await expect(page).toHaveURL(/\/login$/);
  await admin(page);
  await page.route('**/api/v1/admin/overview',r=>r.abort());await page.getByRole('button',{name:c.refresh,exact:true}).click();await expect(page.getByRole('alert')).toHaveText(c.failed);await page.unroute('**/api/v1/admin/overview');await page.getByRole('button',{name:c.refresh,exact:true}).last().click();await expect(page.locator('.admin-metrics')).toBeVisible();
  for(const lang of ['en','tr','ar']){
   await page.locator('.auth-language select').selectOption(lang);
   const copy=adminCopy[lang],navigation=page.getByRole('navigation',{name:copy.nav});
   for(const view of ['overview','owners','restaurants','audit']){
    await navigation.getByRole('link',{name:copy[view],exact:true}).click();
    await expect(page.locator('.admin-loading')).toHaveCount(0);
    for(const width of [320,390,768,1440]){
     await page.setViewportSize({width,height:900});
     expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),lang+' '+view+' '+width).toBeLessThanOrEqual(1);
     if(width===390||width===1440){const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);}
    }
   }
  }
  await page.locator('.auth-language select').selectOption('en');await page.goto('/admin/owners/'+owner.id);
  await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:c.assign,exact:true}).click();
  await expect(page.getByRole('dialog',{name:c.assign})).toBeVisible();
  const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
  // Ambiguous failure must not allow automatic repeat of an assignment.
  await page.getByRole('button',{name:c.assign,exact:true}).click();await page.getByRole('dialog').getByLabel(c.reason,{exact:true}).fill('Fixture network failure');
  await page.route('**/admin/owners/*/subscription',r=>r.abort());await page.getByRole('dialog').getByRole('button',{name:c.confirm,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(c.uncertain);await expect(page.getByRole('dialog').getByRole('button',{name:c.confirm,exact:true})).toBeDisabled();
  await page.getByRole('button',{name:c.closeRefresh}).click();await expect(page.getByRole('dialog')).toHaveCount(0);await page.unroute('**/admin/owners/*/subscription');
  await page.goto('/admin/restaurants/'+restaurant.id);await expect(page.getByRole('heading',{level:1,name:restaurant.name})).toBeVisible();
  // Verify a populated bar settles with motion enabled, then restore the reduced-motion preference.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/admin');await expect(page.locator('html')).toHaveAttribute('data-motion','full');
  const track=page.locator('.admin-track span').first();
  await expect(track).toBeAttached();
  await expect.poll(()=>track.evaluate(el=>el.getBoundingClientRect().width/el.offsetWidth)).toBeGreaterThan(.99);
  await page.emulateMedia({reducedMotion:'reduce'});await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
  await expect(page.locator('.admin-metrics')).toBeVisible();
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:test.info().outputPath('admin-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});await page.screenshot({path:test.info().outputPath('admin-mobile.png'),fullPage:true});
 }finally{await ownerContext.close();}
});
