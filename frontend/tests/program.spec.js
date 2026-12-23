import {test,expect} from '@playwright/test';
import QRCode from 'qrcode';
import {programCopy} from '../src/program/copy.js';
const c=programCopy.en,slug='A123456789012345678901',id='1234567890abcdef12345678';
const merchant={id,name:'Owner',businessName:'Test Cafe',phone:'905551234567',term:'trial',status:'trial',accountStatus:'active',mustChangePassword:false,periodEnd:'2027-01-01T00:00:00Z'};
const user={id,name:'Owner',email:'owner@example.invalid',role:'owner',status:'active',merchant:true,phone:merchant.phone};
const employee={id:'1234567890abcdef12345679',name:'Cashier',email:'cashier@example.com',role:'cashier',status:'active'};
const baseProgram={name:'Test Cafe',reward:'Free coffee',target:2,color:'#173b30',logo:'',enabled:true,revision:1,slug};
const baseCard={id:'1234567890abcdef12345670',code:'00123456',qr:'vefa:card:B123456789012345678901',reward:'Free coffee',target:2,stamps:0,visits:0,redeemed:0,revision:0,ready:false};
async function fixture(page,role='owner',{loseResponse=false}={}){
 let p={...baseProgram},card={...baseCard},staff=[],secret,actions=[],committed=new Map();
 await page.addInitScript(()=>localStorage.setItem('vefa-loyalty.locale','en'));
 await page.route('**/api/v1/auth/refresh',r=>r.fulfill(role==='public'?{status:401,json:{error:{code:'UNAUTHORIZED'}}}:{json:{user:role==='cashier'?employee:user,accessToken:'fixture',expiresIn:900}}));
 await page.route('**/api/v1/loyalty/me',r=>r.fulfill({json:{merchant}}));
 await page.route('**/api/v1/program/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname.replace('/api/v1/program',''),method=req.method(),body=method==='GET'?null:req.postDataJSON();
  if(path==='/owner/overview')return r.fulfill({json:{program:p,stats:{customers:1,visits:card.visits,redeemed:card.redeemed,returning:0,ready:card.ready?1:0},recent:[]}});
  if(path==='/owner/program'){p={...body,slug,revision:p.revision+1};return r.fulfill({json:{program:p}});}
  if(path==='/owner/staff'){if(method==='POST'){const u={id:employee.id,name:body.name,email:body.email,status:'active',revision:0,mustChangePassword:true};staff.push(u);return r.fulfill({status:201,json:{staff:u,temporaryPassword:'fixture-secret-password'}});}return r.fulfill({json:{staff}});}
  if(path==='/cashier/status')return r.fulfill({json:{businessName:'Test Cafe',available:true,subscriptionActive:true,mustChangePassword:false,program:p}});
  if(path==='/cashier/lookup'){if(body.value===card.code||body.value===card.qr)return r.fulfill({json:{card}});return r.fulfill({status:404,json:{error:{code:'CARD_NOT_FOUND'}}});}
  if(path.endsWith('/operate')){actions.push(body);if(committed.has(body.requestId))return r.fulfill({json:{card,event:{kind:body.kind},replayed:true}});if(body.revision!==card.revision)return r.fulfill({status:409,json:{error:{code:'STALE_CARD'}}});card={...card,stamps:body.kind==='stamp'?card.stamps+1:0,visits:card.visits+(body.kind==='stamp'?1:0),redeemed:card.redeemed+(body.kind==='redeem'?1:0),revision:card.revision+1};card.ready=card.stamps===card.target;committed.set(body.requestId,true);if(loseResponse){loseResponse=false;return r.abort('failed');}return r.fulfill({json:{card,event:{kind:body.kind},replayed:false}});}
  if(path==='/public/'+slug)return r.fulfill({json:{program:p,available:true}});
  if(path==='/public/'+slug+'/card'){if(body.create&&!secret)secret=body.secret;if(body.secret===secret)return r.fulfill({json:{card,program:p,available:true}});return r.fulfill({status:404,json:{error:{code:'CARD_NOT_FOUND'}}});}
  return r.fulfill({status:404,json:{error:{code:'NOT_FOUND'}}});
 });
 return {get program(){return p},get actions(){return actions},get secret(){return secret},get staff(){return staff}};
}
test('owner dashboard shows real metric payload, designs card and creates cashier',async({page})=>{
 const mock=await fixture(page);await page.goto('/dashboard');await expect(page.locator('.vp-metric')).toHaveCount(5);
 await page.getByRole('link',{name:c.program,exact:true}).click();await page.getByLabel(c.shopName).fill('New Cafe');await page.getByLabel(c.reward,{exact:true}).fill('Free tea');await page.getByLabel(c.target).fill('5');await page.getByRole('button',{name:c.save,exact:true}).click();await expect(page.getByText(c.saved,{exact:true})).toBeVisible();expect(mock.program.target).toBe(5);
 await expect(page.locator('.vp-print-qr img')).toHaveAttribute('src',/^data:image\/png;base64,/);
 await page.getByRole('link',{name:c.staff,exact:true}).click();await page.getByLabel(c.name,{exact:true}).fill('Sam');await page.getByLabel(c.email,{exact:true}).fill('sam@example.com');await page.getByRole('button',{name:c.create,exact:true}).click();await expect(page.getByText('fixture-secret-password',{exact:true})).toBeVisible();expect(mock.staff.length).toBe(1);
});
test('cashier manual input stamps twice and redeems, one operation per customer scan',async({page})=>{
 const mock=await fixture(page,'cashier');await page.goto('/cashier');await expect(page.getByRole('heading',{name:c.cashier,exact:true})).toBeVisible();
 async function scan(){await page.getByLabel(c.manual).fill(baseCard.code);await page.getByRole('button',{name:c.lookup,exact:true}).click();await expect(page.getByText(c.cardFound,{exact:false})).toBeVisible();}
 async function action(name,success){await page.getByRole('button',{name,exact:true}).click();await page.getByRole('button',{name:c.confirm,exact:true}).click();await expect(page.getByRole('heading',{name:success,exact:true})).toBeVisible();await page.getByRole('button',{name:c.nextCard,exact:true}).click();}
 await scan();await action(c.stamp,c.stampSuccess);await scan();await action(c.stamp,c.stampSuccess);await scan();await action(c.redeem,c.redeemSuccess);
 expect(mock.actions.map(a=>a.kind)).toEqual(['stamp','stamp','redeem']);expect(new Set(mock.actions.map(a=>a.requestId)).size).toBe(3);
});
test('customer creates a private browser card and recovers it on repeat shop QR visit',async({page})=>{
 const mock=await fixture(page,'public');await page.setViewportSize({width:390,height:844});await page.goto('/card/'+slug);
 await page.getByRole('button',{name:c.join,exact:true}).click();await expect(page.getByText('0012 3456',{exact:true})).toBeVisible();expect(mock.secret).toMatch(/^[a-f0-9]{64}$/);
 await expect(page.locator('.vp-customer-code img')).toHaveAttribute('src',/^data:image\/png;base64,/);
 await page.reload();await expect(page.getByText('0012 3456',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
 await page.locator('select').first().selectOption('ar');await expect(page.locator('html')).toHaveAttribute('dir','rtl');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
test('cashier camera denial keeps manual fallback available',async({page})=>{
 await fixture(page,'cashier');await page.addInitScript(()=>{Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{throw new DOMException('Denied','NotAllowedError');}});});
 await page.goto('/cashier');await page.getByRole('button',{name:c.scan,exact:true}).click();await expect(page.getByText(c.cameraError,{exact:true})).toBeVisible();await expect(page.getByLabel(c.manual)).toBeVisible();
});
test('merchant mobile navigation and Arabic card editor stay within viewport',async({page})=>{
 await fixture(page);await page.setViewportSize({width:390,height:844});await page.goto('/dashboard');await expect(page.locator('.vp-metric')).toHaveCount(5);await page.locator('select').first().selectOption('ar');await page.getByRole('button',{name:programCopy.ar.menu}).click();await page.getByRole('link',{name:programCopy.ar.program,exact:true}).click();await expect(page.getByRole('heading',{name:programCopy.ar.cardTitle})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('camera decoder recognizes a real QR from a simulated camera frame',async({page})=>{
 await fixture(page,'cashier');
 const png=await QRCode.toDataURL(baseCard.qr,{width:400,margin:4});
 await page.addInitScript(png=>{
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{
   const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
   const img=new Image();img.src=png;await img.decode();const ctx=canvas.getContext('2d');
   const draw=()=>{ctx.fillStyle='white';ctx.fillRect(0,0,640,480);ctx.drawImage(img,120,40,400,400);};
   draw();const stream=canvas.captureStream(15);const timer=setInterval(()=>{if(stream.getTracks().every(t=>t.readyState==='ended'))clearInterval(timer);else draw();},60);
   return stream;
  }});
 },png);
 await page.goto('/cashier');await page.getByRole('button',{name:c.scan,exact:true}).click();
 await expect(page.getByText(c.cardFound,{exact:false})).toBeVisible({timeout:20000});await expect(page.getByText(baseCard.code,{exact:true})).toBeVisible();await expect(page.locator('video')).toHaveCount(0);
});
test('lost response retries exactly the same transaction identifier',async({page})=>{
 const mock=await fixture(page,'cashier',{loseResponse:true});await page.goto('/cashier');await page.getByLabel(c.manual).fill(baseCard.code);await page.getByRole('button',{name:c.lookup,exact:true}).click();
 await page.getByRole('button',{name:c.stamp,exact:true}).click();await page.getByRole('button',{name:c.confirm,exact:true}).click();
 await page.getByRole('button',{name:c.retryOperation,exact:true}).click();await expect(page.getByRole('heading',{name:c.stampSuccess,exact:true})).toBeVisible();
 expect(mock.actions.length).toBe(2);expect(mock.actions[0]).toEqual(mock.actions[1]);
});
