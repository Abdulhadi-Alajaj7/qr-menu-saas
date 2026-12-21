import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomUUID} from 'node:crypto';
import {ownerCopy} from '../src/owner/copy.js';
import {authCopy} from '../src/auth/copy.js';
import {initialRestaurant,slugFromName,validateRestaurant,restaurantPayload} from '../src/owner/data.js';
const c=ownerCopy.en, a=authCopy.en;
const password='fixture restaurant password 2026';
async function login(page,email,pass=password,register=false){
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.goto(register?'/register':'/login');
  await page.locator('.auth-language select').selectOption('en');
  await expect(page.locator('button[type=submit]')).toBeEnabled();
  if(register)await page.locator('#auth-name').fill('Owner '+email.split('@')[0].slice(0,8));
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill(pass);
  if(register)await page.locator('#auth-confirmPassword').fill(pass);
  const request=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/'+(register?'register':'login')));
  await page.locator('button[type=submit]').click();
  expect((await request).status()).toBe(register?201:200);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.locator('.owner-layout')).toBeVisible();
}
async function addDialog(page){
  await page.getByRole('button',{name:c.add,exact:true}).first().click();
  const dialog=page.getByRole('dialog',{name:c.createTitle});
  await expect(dialog).toBeVisible();
  return dialog;
}
async function fillRestaurant(dialog,name,slug){
  await dialog.locator('[name=name]').fill(name);
  await dialog.locator('[name=slug]').fill(slug);
  await dialog.locator('[name=currency]').selectOption('TRY');
  await dialog.locator('[name=address]').fill('Konya, Türkiye');
}
test('restaurant form payload matches API and respects immutable fields',()=>{
  expect(slugFromName('Çeşme Işık & Café')).toBe('cesme-isik-cafe');
  const values={...initialRestaurant('tr'),name:' Test ',slug:'test-restaurant',currency:'TRY',description:' ',phone:'123',address:' '};
  expect(validateRestaurant(values,false)).toEqual({});
  expect(restaurantPayload(values,false)).toEqual({name:'Test',slug:'test-restaurant',currency:'TRY',defaultLocale:'tr',enabledLocales:['tr'],description:null,phone:'123',address:null});
  expect(restaurantPayload(values,true)).not.toHaveProperty('slug');
  expect(restaurantPayload(values,true)).not.toHaveProperty('currency');
  expect(validateRestaurant({...values,enabledLocales:['en']},true)).toMatchObject({enabledLocales:'localeError'});
});
test('real restaurant CRUD, quota, status filter and owner isolation',async({page,browser})=>{
  const email='restaurant-'+randomUUID()+'@fixture.example';
  await login(page,email,password,true);
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
  await expect(page.locator('.owner-metric').nth(0).locator('strong')).toHaveText('0');
  const dialog=await addDialog(page);
  await dialog.getByRole('button',{name:c.create,exact:true}).click();
  await expect(dialog.getByText(c.nameError)).toBeVisible();
  await expect(dialog.getByText(c.slugError)).toBeVisible();
  const slug='olive-'+randomUUID();
  await fillRestaurant(dialog,'Olive Test Kitchen',slug);
  await dialog.locator('[name=defaultLocale]').selectOption('tr');
  await expect(dialog.getByRole('checkbox',{name:'Türkçe'})).toBeChecked();
  const create=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/v1/restaurants'));
  await dialog.getByRole('button',{name:c.create,exact:true}).click();
  const res=await create; expect(res.status()).toBe(201);
  const restaurant=(await res.json()).restaurant;
  expect(Object.keys(res.request().postDataJSON()).sort()).toEqual(['address','currency','defaultLocale','description','enabledLocales','name','phone','slug']);
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('heading',{name:'Olive Test Kitchen'})).toBeVisible();
  await expect(page.locator('.owner-metric').nth(0).locator('strong')).toHaveText('1');
  await expect(page.getByText(c.quotaFull,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:c.add,exact:true}).first()).toBeDisabled();
  const denied=await page.request.post('/api/v1/restaurants',{headers:{Authorization:res.request().headers().authorization},data:{...res.request().postDataJSON(),slug:'over-limit-'+randomUUID()}});
  expect(denied.status()).toBe(409);
  expect((await denied.json()).error.code).toBe('PLAN_LIMIT_REACHED');
  await page.getByRole('link',{name:c.restaurants,exact:true}).click();
  await expect(page.getByRole('heading',{name:'Olive Test Kitchen'})).toBeVisible();
  await page.getByRole('button',{name:c.edit,exact:true}).click();
  const edit=page.getByRole('dialog',{name:c.editTitle});
  await expect(edit.locator('[name=slug]')).toBeDisabled();
  await expect(edit.locator('[name=slug]')).toHaveValue(slug);
  await expect(edit.locator('[name=currency]')).toBeDisabled();
  await edit.locator('[name=name]').fill('Olive Kitchen Updated');
  await edit.locator('[name=status]').selectOption('inactive');
  await edit.locator('[name=description]').fill('Fresh menu');
  const patch=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/restaurants/'+restaurant.id));
  await edit.getByRole('button',{name:c.save,exact:true}).click();
  const updated=await patch;expect(updated.status()).toBe(200);
  expect(updated.request().postDataJSON()).not.toHaveProperty('slug');
  expect(updated.request().postDataJSON()).not.toHaveProperty('currency');
  await expect(page.getByRole('heading',{name:'Olive Kitchen Updated'})).toBeVisible();
  await page.getByRole('combobox',{name:c.filter}).selectOption('active');
  await expect(page.getByRole('heading',{name:c.emptyFilter})).toBeVisible();
  await page.getByRole('combobox',{name:c.filter}).selectOption('inactive');
  await expect(page.getByRole('heading',{name:'Olive Kitchen Updated'})).toBeVisible();
  // A separate real owner cannot see or access the first owner's ID.
  const otherContext=await browser.newContext({baseURL:'http://127.0.0.1:4173'});
  const other=await otherContext.newPage();
  await login(other,'isolated-'+randomUUID()+'@fixture.example',password,true);
  await expect(other.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
  // Use this owner's actual bearer from a private request, not a fabricated token.
  const privateReq=other.waitForRequest(r=>r.url().includes('/api/v1/restaurants')&&r.headers().authorization);
  await other.getByRole('button',{name:c.refresh,exact:true}).click();
  const request=await privateReq;
  const bearer=request.headers().authorization;
  const foreign=await other.request.get('/api/v1/restaurants/'+restaurant.id,{headers:{Authorization:bearer}});
  expect(foreign.status()).toBe(404);
  await otherContext.close();
  await page.getByRole('button',{name:c.archive+' Olive Kitchen Updated'}).click();
  const archive=page.getByRole('dialog',{name:c.archiveTitle});
  await expect(archive).toBeVisible();
  await archive.getByRole('button',{name:c.cancel,exact:true}).click();
  await expect(page.getByRole('heading',{name:'Olive Kitchen Updated'})).toBeVisible();
  await page.getByRole('button',{name:c.archive+' Olive Kitchen Updated'}).click();
  const deleted=page.waitForResponse(r=>r.request().method()==='DELETE'&&r.url().endsWith('/restaurants/'+restaurant.id));
  await archive.getByRole('button',{name:c.confirmArchive,exact:true}).click();
  expect((await deleted).status()).toBe(204);
  await expect(page.getByRole('heading',{name:c.emptyFilter})).toBeVisible();
  await page.getByRole('combobox',{name:c.filter}).selectOption('all');
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
  await expect(page.getByRole('button',{name:c.add,exact:true}).first()).toBeEnabled();
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard\/restaurants$/);
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
});
test('dashboard responsive, accessible and localized with persisted real records',async({page})=>{
  await login(page,'layout-owner@fixture.example','fixture only layout password 2026');
  await expect(page.getByRole('heading',{name:'Olive Kitchen'})).toBeVisible();
  for(const locale of ['tr','ar','en']){
    const copy=ownerCopy[locale];
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:900});
      await page.locator('.auth-language select').selectOption(locale);
      await expect(page.locator('html')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
      await expect(page.getByRole('heading',{level:1})).toContainText(copy.welcome);
      await expect(page.getByRole('heading',{name:'Olive Kitchen'})).toBeVisible();
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      if(width===390||width===1440){
        const results=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
        expect(results.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
      }
    }
    await page.getByRole('button',{name:copy.add,exact:true}).first().click();
    const dialog=page.getByRole('dialog',{name:copy.createTitle});
    await expect(dialog).toBeVisible();
    const issues=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(issues.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  }
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-motion','full');
  await page.getByRole('button',{name:c.add,exact:true}).first().click();
  const panel=page.locator('.owner-dialog-inner');
  await expect(panel).toBeVisible();
  await expect.poll(()=>panel.evaluate(el=>getComputedStyle(el).opacity)).toBe('1');
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});
test('list network errors and rejected writes show localized retry without false success',async({page})=>{
  await login(page,'errors-'+randomUUID()+'@fixture.example',password,true);
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
  await page.route('**/api/v1/restaurants?**',route=>route.abort());
  await page.getByRole('button',{name:c.refresh,exact:true}).click();
  await expect(page.getByRole('alert')).toContainText(c.errorList);
  await page.unroute('**/api/v1/restaurants?**');
  await page.getByRole('button',{name:c.refresh,exact:true}).last().click();
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
  const dialog=await addDialog(page);
  await fillRestaurant(dialog,'Network Kitchen','olive-kitchen-demo');
  const duplicate=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/v1/restaurants'));
  await dialog.getByRole('button',{name:c.create,exact:true}).click();
  expect((await duplicate).status()).toBe(409);
  await expect(dialog.getByRole('alert')).toHaveText(c.errorConflict);
  await expect(dialog.locator('[name=name]')).toHaveValue('Network Kitchen');
  await dialog.getByRole('button',{name:c.cancel,exact:true}).click();
  await expect(page.getByRole('heading',{name:c.emptyTitle})).toBeVisible();
});
