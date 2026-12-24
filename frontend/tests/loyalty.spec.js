import {test,expect} from '@playwright/test';
import {adminCopy} from '../src/admin/strings.js';
import {commercialCopy} from '../src/loyalty/copy.js';
const c=adminCopy.en, publicC=commercialCopy.en;
const phone='905551234567',ownerPhone='905551234568',id='1234567890abcdef12345678',adminId='1234567890abcdef12345679';
const original={contactPhone:phone,supportEmail:'help@example.com',revision:0,plans:['monthly','semiannual','annual'].map(term=>({term,currency:'USD',priceMinor:1000,offer:null}))};
const initial={id,name:'Test Merchant',phone:ownerPhone,businessName:'Coffee shop',locale:'en',accountStatus:'active',reminderConsent:true,term:'trial',periodStart:'2026-12-21T00:00:00Z',periodEnd:'2027-01-01T00:00:00Z',status:'trial',revision:0,mustChangePassword:true,phoneVerifiedAt:'2026-12-21T00:00:00Z',notices:{}};
const admin={id:adminId,name:'Test administrator',email:'admin@example.com',role:'super_admin',status:'active'};
async function mock(page,user){
 await page.addInitScript(()=>localStorage.setItem('vefa-loyalty.locale','en'));
 await page.route('**/api/v1/auth/refresh',r=>r.fulfill(user?{json:{user,accessToken:'fixture-token',expiresIn:900}}:{status:401,json:{error:{code:'UNAUTHORIZED'}}}));
 await page.route('**/api/v1/loyalty/settings',r=>r.fulfill({json:original}));
}
async function adminMock(page){
 await mock(page,admin);let merchant=structuredClone(initial),settings=structuredClone(original),created,updated,mutation;
 let reminderSettings={revision:0,enabled:false,leadDays:2,expiredDays:30,kinds:{expiring:true,expired:true},templates:{expiring:{ar:'',tr:'',en:''},expired:{ar:'',tr:'',en:''}},manual:{expiring:{ar:'{name}',tr:'{name}',en:'Hello {name}, {business} expires {expiry}'},expired:{ar:'{name}',tr:'{name}',en:'Hello {name}, expired {expiry}'}}};
 await page.route('**/api/v1/loyalty/admin/reminder-settings',r=>{if(r.request().method()==='PUT'){reminderSettings={...r.request().postDataJSON(),revision:reminderSettings.revision+1};}return r.fulfill({json:{settings:reminderSettings,provider:{configured:false,webhookConfigured:false},counts:{delivered:1,unknown:1},pending:{expiring:1,expired:0},effective:false}});});
 await page.route('**/api/v1/loyalty/admin/reminder-candidates**',r=>r.fulfill({json:{merchants:[merchant],pagination:{page:1,total:1,totalPages:1}}}));
 await page.route('**/api/v1/loyalty/admin/reminder-log**',r=>r.fulfill({json:{items:[{id:'1234567890abcdef12345601',ownerId:id,name:merchant.name,businessName:merchant.businessName,kind:'expiring',locale:'en',template:'expiry_notice',state:'delivered',periodEnd:initial.periodEnd,statusAt:initial.periodStart}],pagination:{page:1,total:1,totalPages:1}}}));
 await page.route('**/api/v1/loyalty/admin/overview',r=>r.fulfill({json:{total:1,trial:1,active:0,expired:0,suspended:0,due:1,optedIn:1,recent:[merchant],payments:[],remindersEnabled:false}}));
 await page.route('**/api/v1/loyalty/admin/settings',r=>{if(r.request().method()==='PUT'){updated=r.request().postDataJSON();settings={...updated,revision:settings.revision+1};}return r.fulfill({json:settings});});
 await page.route('**/api/v1/loyalty/admin/merchants**',r=>{
  const path=new URL(r.request().url()).pathname,method=r.request().method();
  if(path.endsWith('/merchants')){
    if(method==='POST'){created=r.request().postDataJSON();return r.fulfill({status:201,json:{merchant,temporaryPassword:'temporary-fixture-password'}});}
    return r.fulfill({json:{merchants:[merchant],pagination:{page:1,limit:20,total:1,totalPages:1}}});
  }
  if(path.endsWith('/'+id))return r.fulfill({json:{merchant}});
  mutation={path,body:r.request().postDataJSON()};merchant={...merchant,revision:merchant.revision+1};
  if(path.endsWith('/status'))merchant.accountStatus=mutation.body.status;
  if(path.endsWith('/term')){merchant.term=mutation.body.term;merchant.status='active';}
  if(path.endsWith('/profile'))merchant={...merchant,name:mutation.body.name,businessName:mutation.body.businessName,phone:mutation.body.phone};
  return r.fulfill({json:{merchant,changed:true,...(path.endsWith('/password')?{temporaryPassword:'reset-fixture-password'}:{})}});
 });
 await page.route('**/api/v1/loyalty/admin/audit**',r=>r.fulfill({json:{events:[{id:'1234567890abcdef12345670',actorId:adminId,targetId:id,targetLabel:'Coffee shop',action:'merchant_created',reason:'Verified number',detail:{},createdAt:initial.periodStart}],pagination:{page:1,limit:20,total:1,totalPages:1}}}));
 return {get created(){return created},get updated(){return updated},get mutation(){return mutation}};
}
test('public registration builds a WhatsApp request with no real account creation',async({page})=>{
 await mock(page);await page.route('https://wa.me/**',r=>r.fulfill({body:'WhatsApp test'}));await page.goto('/register');
 await page.getByLabel(publicC.name,{exact:true}).fill('Test Merchant');await page.getByLabel(publicC.business,{exact:true}).fill('Coffee shop');await page.getByLabel(publicC.phone,{exact:true}).fill('+'+ownerPhone);
 await page.getByRole('button',{name:publicC.send}).click();await expect(page).toHaveURL(/^https:\/\/wa\.me\//);
 const url=new URL(page.url());expect(url.pathname).toBe('/'+phone);expect(url.searchParams.get('text')).toContain('Coffee shop');expect(url.searchParams.get('text')).toContain(ownerPhone);
});
test('admin overview uses live response, no legacy menu navigation',async({page})=>{
 await adminMock(page);await page.goto('/admin');
 await expect(page.getByRole('heading',{name:/Welcome/})).toBeVisible();await expect(page.locator('.va-metric')).toHaveCount(5);
 await expect(page.getByText(c.noPayments)).toBeVisible();await expect(page.getByRole('link',{name:c.merchants,exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Restaurants',exact:true})).toHaveCount(0);
 await page.getByRole('link',{name:c.createTitle}).click();await expect(page.getByRole('dialog')).toBeVisible();
});
test('admin creates merchant only after explicit verification; temporary credentials shown',async({page})=>{
 const mock=await adminMock(page);await page.goto('/admin/merchants');
 await page.getByRole('button',{name:c.createTitle}).click();const dialog=page.getByRole('dialog');
 await dialog.getByLabel(c.name,{exact:true}).fill('New Owner');await dialog.getByLabel(c.business,{exact:true}).fill('New Cafe');await dialog.getByLabel(c.phone,{exact:true}).fill(ownerPhone);
 await expect(dialog.getByRole('button',{name:c.create,exact:true})).toBeDisabled();
 await dialog.getByLabel(c.verified,{exact:true}).check();await dialog.getByRole('button',{name:c.create,exact:true}).click();
 await expect(dialog.getByText('temporary-fixture-password')).toBeVisible();expect(mock.created.verified).toBe(true);
});
test('admin merchant activation records real currency/amount and revision',async({page})=>{
 const mock=await adminMock(page);await page.goto('/admin/merchants');
 await page.getByRole('button',{name:c.details}).click();const dialog=page.getByRole('dialog');
 await dialog.getByRole('button',{name:c.activate}).click();await dialog.getByLabel(c.amount,{exact:true}).fill('12.50');await dialog.getByLabel(c.received,{exact:true}).check();await dialog.getByLabel(c.reason,{exact:true}).fill('Manual bank payment received');await dialog.getByRole('button',{name:c.save,exact:true}).click();
 await expect(dialog.getByRole('status')).toContainText(c.saved);expect(mock.mutation.body).toMatchObject({revision:0,confirmed:true,amountMinor:1250,currency:'USD',term:'monthly'});
 await dialog.getByRole('button',{name:c.suspend,exact:true}).click();await dialog.getByLabel(c.confirmAction,{exact:true}).check();await dialog.getByLabel(c.reason,{exact:true}).fill('Customer requested');await dialog.getByRole('button',{name:c.save,exact:true}).click();
 await expect(dialog.getByText(c.suspended,{exact:true})).toBeVisible();expect(mock.mutation.body).toMatchObject({revision:1,status:'inactive'});
});
test('admin password reset uses explicit confirmation and displays replacement only',async({page})=>{
 const mock=await adminMock(page);await page.goto('/admin/merchants?merchant='+id);const dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:c.resetPassword,exact:true}).click();
 await dialog.getByLabel(c.confirmAction,{exact:true}).check();await dialog.getByLabel(c.reason,{exact:true}).fill('Credential recovery');await dialog.getByRole('button',{name:c.save,exact:true}).click();
 await expect(dialog.getByText('reset-fixture-password')).toBeVisible();expect(mock.mutation.body.revision).toBe(0);
});
test('contact settings and prices/offers are editable without invented prices',async({page})=>{
 const mock=await adminMock(page);await page.goto('/admin/settings');
 await page.getByLabel(c.contact,{exact:true}).fill('905551234569');await page.getByLabel(c.supportEmail,{exact:true}).fill('new@example.com');
 await page.getByRole('button',{name:c.save,exact:true}).first().click();await expect.poll(()=>mock.updated?.contactPhone).toBe('905551234569');
 await page.getByRole('link',{name:c.billing,exact:true}).click();const plan=page.locator('.va-plan').first();await plan.getByLabel(c.price,{exact:true}).fill('24.50');
 await plan.getByLabel(c.enableOffer,{exact:true}).check();await plan.getByLabel(c.offerPrice,{exact:true}).fill('19.00');await plan.getByLabel(c.start,{exact:true}).fill('2026-12-23T10:00');await plan.getByLabel(c.end,{exact:true}).fill('2027-01-01T10:00');
 await page.getByRole('button',{name:c.save,exact:true}).click();await expect.poll(()=>mock.updated?.plans?.[0]?.priceMinor).toBe(2450);expect(mock.updated.plans[0].offer.priceMinor).toBe(1900);
});
test('audit/reminders show real records, consent and disabled automation',async({page})=>{
 await adminMock(page);await page.goto('/admin/audit');await expect(page.getByRole('article').getByText(c.merchant_created,{exact:true})).toBeVisible();await expect(page.getByText(/Verified number/)).toBeVisible();
 await page.getByRole('link',{name:c.reminders,exact:true}).click();await expect(page.getByText(c.disabled,{exact:true})).toBeVisible();await expect(page.getByRole('link',{name:c.manual})).toHaveAttribute('href',new RegExp('^https://wa.me/'+ownerPhone));
});
test('mobile admin navigation and three-language layout stay within viewport',async({page})=>{
 await adminMock(page);await page.setViewportSize({width:390,height:844});await page.goto('/admin');await expect(page.locator('.va-metric')).toHaveCount(5);
 await page.locator('select').first().selectOption('ar');await expect(page.locator('html')).toHaveAttribute('dir','rtl');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
 await page.getByRole('button',{name:adminCopy.ar.menu,exact:true}).click();await page.getByRole('link',{name:adminCopy.ar.merchants,exact:true}).click();await expect(page.getByRole('heading',{name:adminCopy.ar.merchants,exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
test('expired merchant sees renewal instead of former menu dashboard',async({page})=>{
 await mock(page,{id,name:initial.name,email:'merchant@example.invalid',role:'owner',status:'active',merchant:true,phone:ownerPhone});await page.route('**/api/v1/loyalty/me',r=>r.fulfill({json:{merchant:{...initial,status:'expired'}}}));await page.goto('/dashboard');
 await expect(page.getByText(publicC.expiredNote)).toBeVisible();await expect(page.getByRole('link',{name:publicC.renew})).toHaveAttribute('href',new RegExp('^https://wa.me/'+phone));
 await page.goto('/m/legacy');await expect(page.getByRole('heading',{name:'This page was not found'})).toBeVisible();
});

test('reminder editor saves timing and localized manual text, displays actual log and blocks enable without Meta',async({page})=>{
 await adminMock(page);await page.goto('/admin/reminders');
 await expect(page.getByLabel('Run automatic reminders')).toBeDisabled();
 await page.getByLabel('Days before expiration').fill('5');
 await page.getByRole('button',{name:'English',exact:true}).click();
 await page.getByRole('textbox',{name:'Manual WhatsApp message',exact:true}).first().fill('Custom notice for {business}');
 await page.getByRole('button',{name:'Save settings'}).click();
 await expect(page.getByText('Reminder settings saved.')).toBeVisible();
 await expect(page.getByRole('link',{name:c.manual})).toHaveAttribute('href',/Custom%20notice%20for%20Coffee%20shop/);
 await page.getByRole('button',{name:'Delivery history',exact:true}).click();
 await expect(page.getByText('expiry_notice · en')).toBeVisible();
 await expect(page.getByRole('article').getByText('Delivered',{exact:true})).toBeVisible();
 await page.setViewportSize({width:390,height:844});await page.locator('select').first().selectOption('ar');
 await expect(page.locator('html')).toHaveAttribute('dir','rtl');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
