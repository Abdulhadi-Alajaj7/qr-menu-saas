import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { landingCopy } from '../src/landing/copy.js';

async function prepare(page, locale) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/api/v1/auth/refresh', route=>route.fulfill({status:401,json:{error:{code:'UNAUTHORIZED'}}}));
  await page.goto('/');
  await page.locator('#landing-language').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
}
for (const locale of ['tr','ar','en']) {
  for (const width of [320,390,768,1440]) {
    test(`loyalty landing ${locale} ${width}px fits without overflow`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await prepare(page, locale);
      await expect(page.getByRole('heading', {level:1})).toContainText(landingCopy[locale].heroLine1);
      await expect(page.locator('.lo-photo img')).toBeVisible();
      await expect.poll(()=>page.locator('.lo-photo img').evaluate(el=>el.complete && el.naturalWidth>0)).toBe(true);
      const sizes = await page.evaluate(()=>({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      expect(sizes.scroll).toBeLessThanOrEqual(sizes.width+1);
      await expect(page.getByRole('link',{name:landingCopy[locale].login}).first()).toHaveAttribute('href','/login');
      await expect(page.locator('a[href="/register"]')).toHaveCount(2);
    });
  }
}
test('mobile navigation and demo', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  await prepare(page,'tr');
  const c=landingCopy.tr;
  await page.getByRole('button',{name:c.openMenu}).click();
  await page.locator('#lo-mobile-nav').getByRole('link',{name:c.navDemo}).click();
  await expect(page.locator('#lo-mobile-nav')).toHaveCount(0);
  const demo=page.locator('#demo');
  await demo.getByRole('button',{name:c.add}).click();
  await demo.getByRole('button',{name:c.add}).click();
  await expect(demo.getByRole('status')).toHaveText(c.ready);
  await demo.getByRole('button',{name:c.redeem}).click();
  await expect(demo.getByRole('status')).toHaveText(c.used);
  await expect(demo.locator('.lo-card-bottom strong')).toHaveText('0 / 6');
  await demo.getByRole('button',{name:c.modeBalance}).click();
  await demo.getByRole('button',{name:c.deduct}).click();
  await expect(demo.locator('.lo-balance strong')).toHaveText('6 / 10');
  await demo.getByRole('button',{name:c.reset}).click();
  await expect(demo.locator('.lo-balance strong')).toHaveText('7 / 10');
});
test('FAQ and not found',async({page})=>{
  await prepare(page,'en');
  await page.locator('summary').first().click();
  await expect(page.locator('details[open]')).toHaveCount(1);
  await page.goto('/not-a-page');
  await expect(page.getByRole('heading',{name:landingCopy.en.notFound})).toBeVisible();
  await page.getByRole('link',{name:landingCopy.en.backHome}).click();
  await expect(page).toHaveURL(/\/$/);
});
test('landing has no serious accessibility issues', async ({page}) => {
  await prepare(page,'en');
  const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(result.violations.filter(v=>['critical','serious'].includes(v.impact))).toEqual([]);
});
