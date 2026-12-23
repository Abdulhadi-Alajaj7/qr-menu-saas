import {test,expect} from '@playwright/test';
import {landingCopy} from '../src/landing/copy.js';
import {commercialCopy} from '../src/loyalty/copy.js';
async function prepare(page,locale,width){
 await page.emulateMedia({reducedMotion:'reduce'});await page.setViewportSize({width,height:900});
 await page.route('**/api/v1/auth/refresh',r=>r.fulfill({status:401,json:{error:{code:'UNAUTHORIZED'}}}));
 await page.route('**/api/v1/loyalty/settings',r=>r.fulfill({json:{contactPhone:'905551234567',supportEmail:'support@example.com',plans:['monthly','semiannual','annual'].map(term=>({term,currency:'USD',priceMinor:1400,offer:null}))}}));
 await page.goto('/');await page.locator('#landing-language').selectOption(locale);
}
for(const locale of ['ar','tr','en'])for(const width of [390,1440])test(`landing ${locale} ${width} is responsive`,async({page})=>{
 await prepare(page,locale,width);await expect(page.locator('html')).toHaveAttribute('lang',locale);await expect(page.getByRole('heading',{level:1})).toContainText(landingCopy[locale].heroLine1);
 await expect.poll(()=>page.locator('.lo-photo img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
 await expect(page.locator('#plans').getByRole('heading',{name:commercialCopy[locale].plans})).toBeVisible();
});
test('interactive manual code and sample scan demonstrate stamp and redemption',async({page})=>{
 await prepare(page,'en',390);const demo=page.locator('#demo');
 await expect(demo.getByRole('button',{name:landingCopy.en.add,exact:true})).toBeDisabled();
 await demo.getByRole('button',{name:'Enter code manually',exact:true}).click();await demo.getByLabel('Card code').fill('0000');await demo.getByRole('button',{name:'Find card'}).click();await expect(demo.getByRole('alert')).toBeVisible();
 await demo.getByLabel('Card code').fill('5839 2741');await demo.getByRole('button',{name:'Find card'}).click();await expect(demo.getByText('Sample card identified')).toBeVisible();
 await demo.getByRole('button',{name:landingCopy.en.add,exact:true}).click();await demo.getByRole('button',{name:landingCopy.en.add,exact:true}).click();await expect(demo.getByRole('status')).toHaveText(landingCopy.en.ready);
 await demo.getByRole('button',{name:landingCopy.en.redeem,exact:true}).click();await expect(demo.getByRole('status')).toHaveText(landingCopy.en.used);
 await demo.getByRole('button',{name:landingCopy.en.reset,exact:true}).click();await demo.getByRole('button',{name:'Simulate QR scan',exact:true}).first().click();await demo.getByRole('button',{name:'Simulate QR scan',exact:true}).last().click();await expect(demo.getByText('Sample card identified')).toBeVisible();
});
