import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { randomUUID } from 'node:crypto';
import { authCopy } from '../src/auth/copy.js';
import { ownerCopy } from '../src/owner/copy.js';
import { validateAuth } from '../src/auth/validation.js';

const c = authCopy.en;
const password = 'a very long example password 123';
async function open(page, path='/login', locale='en') {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(path);
  await page.locator('.auth-language select').selectOption(locale);
  await expect(page.locator('html')).toHaveAttribute('lang',locale);
  await expect(page.locator('html')).toHaveAttribute('dir',locale==='ar'?'rtl':'ltr');
  await expect(page.locator('button[type=submit]')).toBeEnabled();
}
async function fill(page, email, pass=password) {
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill(pass);
}
async function register(page, email) {
  await page.locator('#auth-name').fill('Test Dining Owner');
  await fill(page,email);
  await page.locator('#auth-confirmPassword').fill(password);
  const response = page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/register'));
  await page.getByRole('button',{name:c.register,exact:true}).click();
  const result = await response;
  expect(result.status()).toBe(201);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading',{level:1})).toContainText('Test Dining Owner');
  return result;
}
async function signOut(page) {
  const response = page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/logout'));
  await page.getByRole('button',{name:c.logout,exact:true}).click();
  expect((await response).status()).toBe(204);
  await expect(page).toHaveURL(/\/login$/);
}
for(const locale of ['tr','ar','en']) {
  for(const width of [320,390,1440]) {
    test(`auth ${locale} ${width}px fits both forms`,async({page})=>{
      await page.setViewportSize({width,height:900});
      await open(page,'/login',locale);
      const copy=authCopy[locale];
      await expect(page.getByRole('heading',{level:1})).toHaveText(copy.loginTitle);
      const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
      await fits();
      await expect(page.getByRole('link',{name:copy.contact,exact:true})).toHaveAttribute('href','/#contact');
      await expect(page.locator('a[href="/register"]')).toHaveCount(0);
      await open(page,'/register',locale);
      await expect(page.getByRole('heading',{level:1})).toHaveText(copy.registerTitle);
      await fits();
      await expect(page.locator('#auth-confirmPassword')).toBeVisible();
      await page.getByRole('link',{name:copy.login,exact:true}).click();
      await expect(page).toHaveURL(/\/login$/);
    });
  }
  test(`auth ${locale} accessibility`,async({page})=>{
    await open(page,'/login',locale);
    for(const path of ['login','register']) {
      if(path==='register') await open(page,'/register',locale);
      await expect(page.getByRole('heading',{level:1})).toHaveText(path==='login'?authCopy[locale].loginTitle:authCopy[locale].registerTitle);
      const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
    }
  });
}
test('auth validation counts Unicode code points',()=>{
  const valid={name:'Owner',email:'owner@example.com',password:'🍋'.repeat(15),confirmPassword:'🍋'.repeat(15)};
  expect(validateAuth('register',valid)).toEqual({});
  expect(validateAuth('register',{...valid,password:'🍋'.repeat(14)})).toEqual({password:'passwordError',confirmPassword:'matchError'});
  expect(validateAuth('login',{...valid,password:'x'})).toEqual({});
  expect(validateAuth('register',{...valid,email:'invalid'})).toEqual({email:'emailError'});
});
test('real owner journey: validation, cookie rotation, protected paths, cross-tab logout and login',async({page,context})=>{
  const email='owner-'+randomUUID()+'@fixture.example';
  await open(page,'/register');
  let registrations=0;
  page.on('request',r=>{if(r.url().endsWith('/api/v1/auth/register')) registrations++;});
  await page.locator('#auth-name').fill('Test Dining Owner');
  await fill(page,email,'short');
  await page.locator('#auth-confirmPassword').fill('different');
  await page.getByRole('button',{name:c.register,exact:true}).click();
  await expect(page.getByText(c.passwordError,{exact:true})).toBeVisible();
  await expect(page.getByText(c.matchError,{exact:true})).toBeVisible();
  expect(registrations).toBe(0);
  await page.getByRole('button',{name:c.show,exact:true}).click();
  await expect(page.locator('#auth-password')).toHaveAttribute('type','text');
  await page.getByRole('button',{name:c.hide,exact:true}).click();
  await expect(page.locator('#auth-password')).toHaveAttribute('type','password');
  const result=await register(page,email);
  expect(Object.keys(result.request().postDataJSON()).sort()).toEqual(['email','name','password']);
  const {accessToken}=await result.json();
  const cookie=(await context.cookies()).find(c=>c.name==='qr_refresh');
  expect(cookie).toMatchObject({ httpOnly:true,sameSite:'Strict',path:'/api/v1/auth' });
  expect(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,document.cookie]))).not.toContain(accessToken);
  expect(await page.evaluate(()=>document.cookie)).not.toContain('qr_refresh');
  await page.getByRole('link',{name:ownerCopy.en.account,exact:true}).click();
  await page.getByRole('button',{name:c.verify,exact:true}).click();
  await expect(page.getByText(c.verified,{exact:true})).toBeVisible();
  await page.getByRole('link',{name:ownerCopy.en.overview,exact:true}).click();
  const refresh=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/refresh'));
  await page.reload();
  expect((await refresh).status()).toBe(200);
  await expect(page.getByText(email,{exact:true})).toBeVisible();
  expect((await context.cookies()).find(c=>c.name==='qr_refresh').value).not.toBe(cookie.value);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/dashboard$/);
  const other=await context.newPage();
  await other.goto('/dashboard');
  await expect(other.getByText(email,{exact:true})).toBeVisible();
  await Promise.all([page.reload(),other.reload()]);
  await expect(page.getByText(email,{exact:true})).toBeVisible();
  await expect(other.getByText(email,{exact:true})).toBeVisible();
  await signOut(page);
  await expect(other).toHaveURL(/\/login$/);
  await other.close();
  await expect(page.locator('button[type=submit]')).toBeEnabled();
  await fill(page,email,'incorrect');
  let login=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login'));
  await page.getByRole('button',{name:c.login,exact:true}).click();
  expect((await login).status()).toBe(401);
  await expect(page.getByRole('alert')).toHaveText(c.credentials);
  await fill(page,email);
  login=page.waitForResponse(r=>r.url().endsWith('/api/v1/auth/login'));
  await page.getByRole('button',{name:c.login,exact:true}).click();
  expect((await login).status()).toBe(200);
  await expect(page).toHaveURL(/\/dashboard$/);
  await signOut(page);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});
test('admin signs in with real backend role and cannot enter the owner workspace',async({page})=>{
  await open(page);
  await fill(page,'admin@fixture.example','fixture only admin password 2026');
  await page.getByRole('button',{name:c.login,exact:true}).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading',{level:1})).toContainText('Test Platform Administrator');
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/admin$/);
  await signOut(page);
});
test('protected 401 refreshes and retries once; 403 does not; logout failure is shown',async({page})=>{
  await open(page,'/register');
  await register(page,'retry-'+randomUUID()+'@fixture.example');
  await page.getByRole('link',{name:ownerCopy.en.account,exact:true}).click();
  let refreshes=0, calls=0;
  page.on('request',req=>{if(req.url().endsWith('/api/v1/auth/refresh')) refreshes++;});
  await page.route('**/api/v1/auth/me',route=>++calls===1?route.fulfill({status:401,json:{error:{code:'UNAUTHORIZED'}}}):route.continue());
  await page.getByRole('button',{name:c.verify,exact:true}).click();
  await expect(page.getByText(c.verified,{exact:true})).toBeVisible();
  expect(calls).toBe(2);
  expect(refreshes).toBe(1);
  await page.unroute('**/api/v1/auth/me');
  await page.route('**/api/v1/auth/me',route=>route.fulfill({status:403,json:{error:{code:'FORBIDDEN'}}}));
  await page.getByRole('button',{name:c.verify,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(c.forbidden);
  expect(refreshes).toBe(1);
  await page.route('**/api/v1/auth/logout',route=>route.abort());
  await page.getByRole('button',{name:c.logout,exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:c.logoutError})).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/account$/);
  await page.unroute('**/api/v1/auth/logout');
  await signOut(page);
});
test('offline auth shows actionable error instead of a successful login',async({page})=>{
  await page.route('**/api/v1/auth/refresh',route=>route.abort());
  await page.route('**/api/v1/auth/login',route=>route.abort());
  await open(page);
  await expect(page.getByRole('status')).toContainText(c.connection);
  await fill(page,'owner@fixture.example');
  await page.getByRole('button',{name:c.login,exact:true}).click();
  await expect(page.getByRole('alert')).toHaveText(c.connection);
  await expect(page).toHaveURL(/\/login$/);
});
