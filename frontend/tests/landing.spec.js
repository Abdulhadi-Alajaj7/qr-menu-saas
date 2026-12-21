import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { landingCopy } from '../src/landing/copy.js';
import { parsePlans } from '../src/landing/plans.js';

const catalog={ plans:[
  {code:'free',demoPriceMinor:0,demoCurrency:'TRY',billingDays:null,limits:{restaurants:1,categoriesPerRestaurant:5,productsPerRestaurant:20}},
  {code:'basic',demoPriceMinor:19900,demoCurrency:'TRY',billingDays:30,limits:{restaurants:3,categoriesPerRestaurant:20,productsPerRestaurant:100}},
  {code:'pro',demoPriceMinor:49900,demoCurrency:'TRY',billingDays:30,limits:{restaurants:10,categoriesPerRestaurant:100,productsPerRestaurant:1000}},
],billingMode:'mock',mockCheckoutEnabled:false};

async function prepare(page,locale,{reduced=false,offline=false}={}) {
  if(reduced) await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/api/v1/subscriptions/plans',route=>offline?route.abort():route.fulfill({json:catalog}));
  await page.goto('/');
  await page.locator('#landing-language').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang',locale);
  await expect(page.locator('html')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
}

for(const locale of ['tr','ar','en']) {
  for(const width of [320,390,768,1440]) {
    test(`landing ${locale} ${width}px has complete assets and fits viewport`,async({page})=>{
      const errors=[];
      page.on('pageerror',err=>errors.push(err.message));
      await page.setViewportSize({width,height:900});
      await prepare(page,locale,{reduced:true});
      await page.evaluate(()=>document.fonts.ready);
      await expect(page.getByRole('heading',{level:1})).toContainText(landingCopy[locale].heroLine1);
      await expect(page.getByRole('heading',{name:landingCopy[locale].plansTitle})).toBeVisible();
      await expect(page.locator('.hero-photo img')).toBeVisible();
      await expect.poll(()=>page.locator('.hero-photo img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
      await expect(page.locator('.pricing-card')).toHaveCount(3);
      const sizes=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      expect(sizes.scroll).toBeLessThanOrEqual(sizes.width+1);
      expect(errors).toEqual([]);
    });
  }
}

test('home shows the customer landing page and studio remains a separate route',async({page})=>{
  await prepare(page,'en',{reduced:true});
  await expect(page.getByRole('heading',{level:1})).toContainText(landingCopy.en.heroLine1);
  await page.goto('/design-system');
  await expect(page.locator('#language')).toBeVisible();
  await expect(page.locator('.studio-section')).toHaveCount(3);
  await page.goto('/not-a-page');
  await expect(page.getByRole('heading',{name:landingCopy.en.notFound})).toBeVisible();
  await page.getByRole('link',{name:landingCopy.en.backHome}).click();
  await expect(page).toHaveURL(/\/$/);
});

test('mobile navigation opens, jumps to demo and closes',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await prepare(page,'tr',{reduced:true});
  const c=landingCopy.tr;
  const toggle=page.getByRole('button',{name:c.openMenu});
  await toggle.click();
  await expect(page.locator('.land-mobile-nav')).toBeVisible();
  await page.locator('.land-mobile-nav').getByRole('link',{name:c.navDemo}).click();
  await expect(page).toHaveURL(/#demo$/);
  await expect(page.locator('.land-mobile-nav')).toHaveCount(0);
  await toggle.click();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await expect(page.locator('.land-mobile-nav')).toHaveCount(0);
});

test('demo category filters and dish dialog have working interactions',async({page})=>{
  await prepare(page,'tr',{reduced:true});
  const c=landingCopy.tr;
  await page.getByRole('link',{name:c.explore}).first().click();
  await expect(page).toHaveURL(/#demo$/);
  const drinks=page.getByRole('button',{name:c.categories[1]});
  await drinks.click();
  await expect(drinks).toHaveAttribute('aria-pressed','true');
  const drink=page.getByRole('button',{name:new RegExp(c.dishes[1][0].name)});
  await expect(drink).toBeVisible();
  await drink.click();
  const modal=page.getByRole('dialog',{name:c.dishes[1][0].name});
  await expect(modal).toBeVisible();
  await expect(modal).toContainText(c.dishes[1][0].details);
  await page.keyboard.press('Escape');
  await expect(modal).not.toBeVisible();
  await expect(drink).toBeFocused();
});

test('FAQ expands and collapses real content',async({page})=>{
  await prepare(page,'en',{reduced:true});
  const [question,answer]=landingCopy.en.faqs[0];
  const b=page.getByRole('button',{name:question});
  await b.click();
  await expect(b).toHaveAttribute('aria-expanded','true');
  await expect(page.getByText(answer,{exact:true})).toBeVisible();
  await b.click();
  await expect(b).toHaveAttribute('aria-expanded','false');
  await expect(page.getByText(answer,{exact:true})).toHaveCount(0);
});

test('hero replay causes a real motion transform, and scroll reveals feature cards',async({page})=>{
  await prepare(page,'en');
  const replay=page.getByRole('button',{name:landingCopy.en.replay});
  await expect(replay).toBeVisible();
  await page.waitForTimeout(1700);
  const initial=await page.locator('.hero-visual').elementHandle();
  await replay.click();
  await expect.poll(()=>initial.evaluate(el=>el.isConnected)).toBe(false);
  const line=page.locator('.hero-line > span').first();
  await expect.poll(()=>line.evaluate(el=>getComputedStyle(el).transform)).not.toBe('none');
  await expect.poll(()=>line.evaluate(el=>getComputedStyle(el).transform),{timeout:3000}).toBe('none');
  await expect(replay).toBeFocused();
  const feature=page.locator('.feature-grid > div').last();
  await feature.scrollIntoViewIfNeeded();
  await expect(feature).toHaveCSS('opacity','1');
  await expect(page.locator('.scroll-progress')).toBeAttached();
});

test('OS reduced motion overrides replay and avoids hidden hero content',async({page})=>{
  await prepare(page,'ar',{reduced:true});
  await expect(page.locator('html')).toHaveAttribute('data-motion','reduced');
  await expect(page.getByRole('button',{name:landingCopy.ar.replay})).toBeDisabled();
  await expect(page.locator('.hero-line > span').first()).toHaveCSS('opacity','1');
  await expect(page.locator('.hero-photo img')).toHaveCSS('opacity','1');
  await expect(page.locator('.scroll-progress')).toHaveCount(0);
});

test('landing supports retry after unavailable plans and uses real API data (mock response)',async({page})=>{
  let attempts=0;
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.route('**/api/v1/subscriptions/plans',route=>{
    attempts++;return attempts===1?route.abort():route.fulfill({json:catalog});
  });
  await page.goto('/');
  await page.locator('#landing-language').selectOption('en');
  await expect(page.getByText(landingCopy.en.samplePlans,{exact:false})).toBeVisible();
  await expect(page.locator('.plan-price strong')).toHaveText(['—','—','—']);
  await page.getByRole('button',{name:landingCopy.en.retry}).click();
  await expect(page.locator('.plan-price strong').first()).toHaveText('Free');
  await expect(page.locator('.plan-price strong').nth(1)).toContainText('199');
  await expect(page.getByText(landingCopy.en.demoPricing,{exact:false})).toBeVisible();
});

test('plan parser rejects missing or invalid pricing limits',()=>{
  expect(parsePlans(catalog)).toHaveLength(3);
  expect(()=>parsePlans({plans:[]})).toThrow();
  expect(()=>parsePlans({plans:catalog.plans.map(p=>({...p,demoPriceMinor:-1}))})).toThrow();
});

for(const locale of ['ar','tr','en']) {
  test(`landing ${locale} passes automated accessibility scan`,async({page})=>{
    await prepare(page,locale,{reduced:true});
    await page.evaluate(()=>document.fonts.ready);
    await expect(page.locator('.pricing-card')).toHaveCount(3);
    const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(results.violations.map(({id,impact,nodes})=>({id,impact,nodes:nodes.map(({target,failureSummary})=>({target,failureSummary}))}))).toEqual([]);
  });
}
