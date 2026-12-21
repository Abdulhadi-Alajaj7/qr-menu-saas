import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID,randomBytes} from 'node:crypto';
import {subscriptionCopy} from '../src/owner/subscriptions/copy.js';
import {normalizeMine,normalizeCatalog,createPending,validPending} from '../src/owner/subscriptions/data.js';
import {ownerCopy} from '../src/owner/copy.js';

const c=subscriptionCopy.en;
async function owner(page){
 const [a,b]=randomBytes(2),headers={'X-Forwarded-For':'198.21.'+a+'.'+b};
 await page.context().setExtraHTTPHeaders(headers);
 const res=await page.request.post('/api/v1/auth/register',{headers,data:{name:'Subscription Owner',email:'sub-'+randomUUID()+'@fixture.example',password:'fixture subscription password 2026'}});
 expect(res.status(),await res.text()).toBe(201);
 const result=await res.json();return {headers:{...headers,Authorization:'Bearer '+result.accessToken},id:result.user.id};
}
async function open(page){
 await page.goto('/dashboard');await page.locator('.auth-language select').selectOption('en');
 await page.getByRole('link',{name:c.nav,exact:true}).click();
 await expect(page.getByRole('heading',{name:c.title,exact:true})).toBeVisible();
 await expect(page.locator('.sub-current h2')).toBeVisible();
}
test('subscription validates returned data and generates unique logical checkout references',()=>{
 expect(()=>normalizeMine({})).toThrow();
 expect(()=>normalizeCatalog({plans:[],billingMode:'mock'})).toThrow();
 const a=createPending('basic'),b=createPending('basic');
 expect(validPending(a)).toBe(true);expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
 expect(()=>createPending('free')).toThrow();
});
test('real subscription checkout, replay after a lost response, quotas and end-of-period cancellation',async({page})=>{
 test.setTimeout(65000);
 await page.emulateMedia({reducedMotion:'reduce'});
 const {headers,id}=await owner(page);
 const newRestaurant={name:'Sub Kitchen',slug:'sub-'+randomUUID().slice(0,8),currency:'TRY',defaultLocale:'tr',enabledLocales:['tr']};
 expect((await page.request.post('/api/v1/restaurants',{headers,data:newRestaurant})).status()).toBe(201);
 await open(page);await expect(page.locator('.sub-current h2')).toHaveText(c.free);await expect(page.locator('.sub-usage>strong')).toHaveText('1 / 1');
 const basic=page.locator('.sub-plan').filter({has:page.getByRole('heading',{name:c.basic,exact:true})});
 await basic.getByRole('button',{name:c.choose,exact:true}).click();
 const dialog=page.getByRole('dialog',{name:c.confirmTitle});
 await expect(dialog.getByText(c.confirmHelp)).toBeVisible();await expect(dialog.locator('input')).toHaveCount(0);
 // Commit the real request to the fixture, then simulate a lost response.
 let firstKey,firstEnd;
 await page.route('**/subscriptions/mock-checkout',async route=>{
  firstKey=route.request().postDataJSON().idempotencyKey;
  const response=await route.fetch();expect(response.status()).toBe(201);firstEnd=(await response.json()).subscription.periodEnd;
  await route.abort();
 });
 await dialog.getByRole('button',{name:c.confirm,exact:true}).click();
 await expect(dialog.getByRole('alert')).toHaveText(c.mutationFailed);
 await expect.poll(()=>firstEnd).toBeTruthy();
 await page.unroute('**/subscriptions/mock-checkout');
 await page.reload();
 await expect(page.locator('.sub-current h2')).toHaveText(c.basic);
 await expect(page.getByRole('button',{name:c.resume})).toBeVisible();
 await page.getByRole('button',{name:c.resume}).click();
 const retryResponse=page.waitForResponse(r=>r.url().endsWith('/subscriptions/mock-checkout'));
 await dialog.getByRole('button',{name:c.confirm,exact:true}).click();
 const response=await retryResponse,body=await response.json();
 expect(response.status()).toBe(200);expect(body.replayed).toBe(true);expect(body.subscription.periodEnd).toBe(firstEnd);
 expect(response.request().postDataJSON().idempotencyKey).toBe(firstKey);
 await expect(page.locator('.sub-receipt')).toBeVisible();await expect(page.locator('.sub-current h2')).toHaveText(c.basic);
 await expect(page.locator('.sub-usage>strong')).toHaveText('1 / 3');
 expect(await page.evaluate(id=>localStorage.getItem('qr-menu.checkout.pending.'+id),id)).toBeNull();
 await page.getByRole('link',{name:ownerCopy.en.restaurants,exact:true}).click();await expect(page.getByRole('button',{name:ownerCopy.en.add,exact:true}).first()).toBeEnabled();
 await page.getByRole('link',{name:c.nav,exact:true}).click();
 await page.getByRole('button',{name:c.cancel,exact:true}).click();await expect(page.getByRole('dialog').getByText(c.cancelHelp)).toBeVisible();
 await page.getByRole('button',{name:c.confirmCancel,exact:true}).click();
 await expect(page.locator('.sub-current')).toContainText(c.cancelled);await expect(page.locator('.sub-current h2')).toHaveText(c.basic);
 const mine=(await (await page.request.get('/api/v1/subscriptions/me',{headers})).json()).subscription;
 expect(mine.cancelAtPeriodEnd).toBe(true);expect(mine.periodEnd).toBe(firstEnd);
});
test('disabled simulation, retry, mobile/desktop language layouts and accessible confirmation',async({page})=>{
 test.setTimeout(70000);await owner(page);await page.emulateMedia({reducedMotion:'reduce'});await open(page);
 await page.route('**/subscriptions/plans',async route=>{const res=await route.fetch();await route.fulfill({response:res,json:{...(await res.json()),mockCheckoutEnabled:false}});});
 await page.getByRole('button',{name:c.refresh,exact:true}).click();await expect(page.getByText(c.disabled,{exact:true})).toBeVisible();
 for(const button of await page.locator('.sub-plans button').all())await expect(button).toBeDisabled();
 await page.unroute('**/subscriptions/plans');await page.route('**/subscriptions/me',r=>r.abort());await page.getByRole('button',{name:c.refresh,exact:true}).click();await expect(page.getByRole('alert')).toHaveText(c.failed);
 await page.unroute('**/subscriptions/me');await page.getByRole('button',{name:c.retry,exact:true}).click();
 await expect(page.locator('.sub-current h2')).toHaveText(c.free);
 for(const locale of ['en','tr','ar']){
  await page.locator('.auth-language select').selectOption(locale);
  await expect(page.getByRole('heading',{name:subscriptionCopy[locale].title,exact:true})).toBeVisible();
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),locale+' '+width).toBeLessThanOrEqual(1);
   if(width===390||width===1440){const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);}
  }
 }
 await page.locator('.auth-language select').selectOption('en');await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:test.info().outputPath('subscription-desktop.png'),fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:test.info().outputPath('subscription-mobile.png'),fullPage:true});
 await page.getByRole('button',{name:c.choose,exact:true}).first().click();
 const dialog=page.getByRole('dialog',{name:c.confirmTitle});await expect(dialog).toBeVisible();
 const scan=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(scan.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);
});
