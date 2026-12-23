import {test,expect} from '@playwright/test';
import {commercialCopy} from '../src/loyalty/copy.js';
const c=commercialCopy.en;
const phone='905551234567', ownerPhone='905551234568';
const settings={contactPhone:phone,plans:['monthly','semiannual','annual'].map(term=>({term,currency:'USD',priceMinor:1000,offer:null}))};
const merchant={id:'1234567890abcdef12345678',name:'Test Merchant',phone:ownerPhone,businessName:'Coffee shop',locale:'en',reminderConsent:false,term:'trial',periodStart:'2026-12-01T00:00:00Z',periodEnd:'2026-12-08T00:00:00Z',status:'expired',mustChangePassword:true,notices:{}};
async function locale(page){await page.addInitScript(()=>localStorage.setItem('qr-menu-locale','en'));}
async function mock(page,user){
 await locale(page);
 await page.route('**/api/v1/auth/refresh',r=>r.fulfill(user?{json:{user,accessToken:'fixture-token',expiresIn:900}}:{status:401,json:{error:{code:'UNAUTHORIZED'}}}));
 await page.route('**/api/v1/loyalty/settings',r=>r.fulfill({json:settings}));
}
async function english(page){
 const select=page.locator('select').filter({has:page.locator('option[value="en"]')}).first();
 await select.selectOption('en');
}
test('landing fits mobile and shows all three plan lengths',async({page})=>{
 await mock(page);await page.setViewportSize({width:390,height:844});await page.goto('/');await english(page);
 await expect(page.getByRole('heading',{name:c.plans})).toBeVisible();
 for(const term of ['monthly','semiannual','annual'])await expect(page.locator('#plans').getByRole('heading',{name:c[term],exact:true})).toBeVisible();
 await expect(page.locator('.commercial-manual-code').first()).toHaveText('5839 2741');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
 await page.locator('#contact').getByRole('link',{name:c.register}).click();
 await expect(page).toHaveURL(/register$/);
});
test('registration builds a WhatsApp request instead of creating an account',async({page})=>{
 await mock(page);
 await page.route('https://wa.me/**',r=>r.fulfill({body:'WhatsApp test destination'}));
 await page.goto('/register');await english(page);
 await page.getByLabel(c.name,{exact:true}).fill('Test Merchant');
 await page.getByLabel(c.business,{exact:true}).fill('Coffee shop');
 await page.getByLabel(c.phone,{exact:true}).fill('+'+ownerPhone);
 await page.getByRole('button',{name:c.send}).click();
 await expect(page).toHaveURL(/^https:\/\/wa\.me\//);
 const url=new URL(page.url());expect(url.pathname).toBe('/'+phone);
 expect(url.searchParams.get('text')).toContain('Coffee shop');
 expect(url.searchParams.get('text')).toContain(ownerPhone);
});
test('admin provisions a verified merchant and edits commercial settings',async({page})=>{
 await mock(page,{id:'1234567890abcdef12345679',name:'Admin',email:'admin@example.com',role:'super_admin',status:'active'});
 let payload;let updated;
 await page.route('**/api/v1/loyalty/admin/settings',async r=>{if(r.request().method()==='PUT'){updated=r.request().postDataJSON();return r.fulfill({json:updated});}return r.fulfill({json:settings});});
 await page.route('**/api/v1/loyalty/admin/merchants**',async r=>{if(r.request().method()==='POST'){payload=r.request().postDataJSON();return r.fulfill({status:201,json:{merchant,temporaryPassword:'temporary-fixture-password'}});}return r.fulfill({json:{merchants:[merchant],page:1,total:1}});});
 await page.goto('/admin/commercial');await english(page);
 await page.getByLabel(c.contact,{exact:true}).fill('905551234569');
 await page.getByRole('button',{name:c.save,exact:true}).click();
 await expect.poll(()=>updated?.contactPhone).toBe('905551234569');
 await page.getByLabel(c.name,{exact:true}).fill(merchant.name);
 await page.getByLabel(c.business,{exact:true}).fill(merchant.businessName);
 await page.getByLabel(c.phone,{exact:true}).fill(ownerPhone);
 await page.getByLabel(c.verified,{exact:true}).check();
 await page.getByRole('button',{name:c.create,exact:true}).click();
 await expect(page.getByText('temporary-fixture-password')).toBeVisible();
 expect(payload.verified).toBe(true);expect(payload.phone).toBe(ownerPhone);
});
test('expired merchant sees renewal rather than legacy menu management',async({page})=>{
 await mock(page,{id:merchant.id,name:merchant.name,email:'merchant@example.invalid',role:'owner',status:'active',merchant:true,phone:ownerPhone});
 await page.route('**/api/v1/loyalty/me',r=>r.fulfill({json:{merchant}}));
 await page.goto('/dashboard');await english(page);
 await expect(page.getByText(c.expiredNote)).toBeVisible();
 await expect(page.getByRole('link',{name:c.renew})).toHaveAttribute('href',new RegExp('^https://wa.me/'+phone));
 await expect(page.getByRole('heading',{name:c.changePassword})).toBeVisible();
});
