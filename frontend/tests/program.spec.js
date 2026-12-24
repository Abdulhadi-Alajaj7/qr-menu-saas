import {test,expect} from '@playwright/test';
import QRCode from 'qrcode';
import {recoveryCopy} from '../src/program/recoveryCopy.js';
import {programCopy} from '../src/program/copy.js';
const c=programCopy.en,slug='A123456789012345678901',id='1234567890abcdef12345678';
const merchant={id,name:'Owner',businessName:'Test Cafe',phone:'905551234567',term:'trial',status:'trial',accountStatus:'active',mustChangePassword:false,periodEnd:'2027-01-01T00:00:00Z'};
const user={id,name:'Owner',email:'owner@example.invalid',role:'owner',status:'active',merchant:true,phone:merchant.phone};
const employee={id:'1234567890abcdef12345679',name:'Cashier',email:'cashier@example.com',role:'cashier',status:'active'};
const baseProgram={name:'Test Cafe',reward:'Free coffee',target:2,color:'#173b30',logo:'',enabled:true,revision:1,slug};
const baseCard={id:'1234567890abcdef12345670',code:'00123456',qr:'vefa:card:B123456789012345678901',reward:'Free coffee',target:2,stamps:0,visits:0,redeemed:0,revision:0,ready:false};
async function fixture(page,role='owner',{loseResponse=false,loseRestoreResponse=false}={}){
 let p={...baseProgram},card={...baseCard},staff=[],secret,recoveryKey,actions=[],committed=new Map();
 await page.addInitScript(()=>localStorage.setItem('vefa-loyalty.locale','en'));
 await page.route('**/api/v1/auth/refresh',r=>r.fulfill(role==='public'?{status:401,json:{error:{code:'UNAUTHORIZED'}}}:{json:{user:role==='cashier'?employee:user,accessToken:'fixture',expiresIn:900}}));
 await page.route('**/api/v1/loyalty/me',r=>r.fulfill({json:{merchant}}));
 await page.route('**/api/v1/loyalty/settings',r=>r.fulfill({json:{contactPhone:'905362999005',plans:[]}}));
 await page.route('**/api/v1/marketing/public/**',r=>r.fulfill({json:{configured:false,subscribed:false,googleWalletConfigured:false}}));
 await page.route('**/api/v1/program/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname.replace('/api/v1/program',''),method=req.method(),body=method==='GET'?null:req.postDataJSON();
  if(path==='/owner/analytics'){
   const days=Number(new URL(req.url()).searchParams.get('days')),daily=Array.from({length:days},(_,i)=>({date:new Date(Date.UTC(2026,11,24-days+1+i)).toISOString().slice(0,10),visits:i===days-1?4:0,visitors:i===days-1?3:0,redemptions:i===days-1?1:0,newCards:i===days-1?2:0}));
   return r.fulfill({json:{from:daily[0].date,to:daily.at(-1).date,timezone:'UTC',daily,totals:{visits:4,visitors:3,redemptions:1,newCards:2,returning:1,returnRate:33.3}}});
  }
  if(path==='/owner/overview')return r.fulfill({json:{program:p,stats:{customers:1,visits:card.visits,redeemed:card.redeemed,returning:0,ready:card.ready?1:0},recent:[]}});
  if(path==='/owner/program'){p={...body,slug,revision:p.revision+1};return r.fulfill({json:{program:p}});}
  if(path==='/owner/staff'){if(method==='POST'){const u={id:employee.id,name:body.name,email:body.email,status:'active',revision:0,mustChangePassword:true};staff.push(u);return r.fulfill({status:201,json:{staff:u,temporaryPassword:'fixture-secret-password'}});}return r.fulfill({json:{staff}});}
  if(path==='/cashier/status')return r.fulfill({json:{businessName:'Test Cafe',available:true,subscriptionActive:true,mustChangePassword:false,program:p}});
  if(path==='/cashier/lookup'){if(body.value===card.code||body.value===card.qr)return r.fulfill({json:{card}});return r.fulfill({status:404,json:{error:{code:'CARD_NOT_FOUND'}}});}
  if(path.endsWith('/operate')){actions.push(body);if(committed.has(body.requestId))return r.fulfill({json:{card,event:{kind:body.kind},replayed:true}});if(body.revision!==card.revision)return r.fulfill({status:409,json:{error:{code:'STALE_CARD'}}});card={...card,stamps:body.kind==='stamp'?card.stamps+1:0,visits:card.visits+(body.kind==='stamp'?1:0),redeemed:card.redeemed+(body.kind==='redeem'?1:0),revision:card.revision+1};card.ready=card.stamps===card.target;committed.set(body.requestId,true);if(loseResponse){loseResponse=false;return r.abort('failed');}return r.fulfill({json:{card,event:{kind:body.kind},replayed:false}});}
  if(path==='/public/'+slug)return r.fulfill({json:{program:p,available:true}});
  if(path==='/public/'+slug+'/recovery/key'){if(body.secret!==secret)return r.fulfill({status:404,json:{error:{code:'CARD_NOT_FOUND'}}});recoveryKey=body.recoveryKey;card={...card,recoveryConfigured:true,stamps:1,visits:1};return r.fulfill({json:{card,program:p,available:true}});}
  if(path==='/public/'+slug+'/recovery/restore'){
   if(body.secret===secret&&body.nextRecoveryKey===recoveryKey)return r.fulfill({json:{card,program:p,available:true}});
   if(body.recoveryKey!==recoveryKey)return r.fulfill({status:404,json:{error:{code:'CARD_NOT_FOUND'}}});
   secret=body.secret;recoveryKey=body.nextRecoveryKey;card={...card,code:'00987654',recoveryConfigured:true,revision:card.revision+1};
   if(loseRestoreResponse){loseRestoreResponse=false;return r.abort('failed');}
   return r.fulfill({json:{card,program:p,available:true}});
  }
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

test('temporary password lock redirects deep links, rejects mismatch, then opens dashboard',async({page})=>{
 const {marketingCopy}=await import('../src/marketing/copy.js'),{commercialCopy}=await import('../src/loyalty/copy.js');
 const m=marketingCopy.en,a=commercialCopy.en;
 await fixture(page);
 let locked=true,requests=0;
 await page.route('**/api/v1/loyalty/me',r=>r.fulfill({json:{merchant:{...merchant,mustChangePassword:locked}}}));
 await page.route('**/api/v1/loyalty/me/password',r=>{
  requests++;const b=r.request().postDataJSON();
  if(b.currentPassword!=='temporary password')return r.fulfill({status:403,json:{error:{code:'INVALID_PASSWORD'}}});
  locked=false;return r.fulfill({json:{merchant:{...merchant,mustChangePassword:false}}});
 });
 await page.goto('/dashboard/marketing');await expect(page).toHaveURL(/\/dashboard\/account$/);
 await expect(page.getByText(m.passwordLocked,{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:m.marketing,exact:true})).toHaveCount(0);
 await page.getByLabel(a.current,{exact:true}).fill('wrong password');
 await page.getByLabel(a.newPassword,{exact:true}).fill('new strong test password');
 await page.getByLabel(m.confirmPassword,{exact:true}).fill('different strong password');
 await page.getByRole('button',{name:a.save,exact:true}).click();
 await expect(page.getByText(m.passwordMismatch,{exact:true})).toBeVisible();expect(requests).toBe(0);
 await page.getByLabel(m.confirmPassword,{exact:true}).fill('new strong test password');
 await page.getByRole('button',{name:a.save,exact:true}).click();await expect(page.getByText(m.passwordWrong,{exact:true})).toBeVisible();
 await page.getByLabel(a.current,{exact:true}).fill('temporary password');await page.getByRole('button',{name:a.save,exact:true}).click();
 await expect(page).toHaveURL(/\/dashboard$/);await expect(page.getByText(m.passwordChanged,{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:m.marketing,exact:true})).toBeVisible();await expect(page.locator('.vp-metric')).toHaveCount(5);
});

test('merchant composes targeted campaign, saves automatic rule and coordinates, RTL mobile',async({page})=>{
 const {marketingCopy}=await import('../src/marketing/copy.js'),m=marketingCopy.en;
 await fixture(page);
 let campaigns=[],saved,submitted;
 const settings={revision:1,timezone:'Europe/Istanbul',location:null,rules:['ready','one_left','inactive'].map(kind=>({kind,enabled:false,title:kind,body:'Come visit',days:10}))};
 await page.route(/\/api\/v1\/marketing\/owner(?:\/.*)?$/,r=>{
  const req=r.request(),url=new URL(req.url());
  if(url.pathname.endsWith('/campaigns')){submitted=req.postDataJSON();const campaign={...submitted,id:'1234567890abcdef12345678',state:'queued',scheduledAt:new Date().toISOString(),counts:{accepted:0,failed:0,attempted:0,skipped:0}};campaigns=[campaign,...campaigns];return r.fulfill({status:201,json:{campaign}});}
  if(url.pathname.endsWith('/settings')){saved=req.postDataJSON();return r.fulfill({json:{settings:{...saved,revision:2}}});}
  return r.fulfill({json:{settings:saved??settings,programEnabled:true,pushConfigured:true,subscribers:4,campaigns,automatic:{accepted:1},wallet:{apple:'setup_required',google:'configured'}}});
 });
 await page.goto('/dashboard/marketing');await expect(page.getByRole('heading',{name:m.marketing,exact:true})).toBeVisible();
 await page.getByLabel(m.title,{exact:false}).fill('Happy hour');await page.getByRole('textbox',{name:m.body,exact:false}).fill('Come back for coffee');
 await page.getByRole('combobox',{name:m.audience}).selectOption('one_left');
 const send=page.getByRole('button',{name:m.send,exact:true});await expect(send).toBeDisabled();
 await page.getByLabel(m.confirm).check();await expect(send).toBeEnabled();await send.click();
 await expect(page.getByRole('heading',{name:'Happy hour',exact:true})).toBeVisible();expect(submitted.audience).toBe('one_left');expect(submitted.confirmed).toBe(true);expect(submitted.requestId).toMatch(/^[a-f0-9-]{36}$/);
 await page.getByRole('button',{name:m.rules,exact:true}).click();
 await page.locator('.vm-rule').nth(0).getByLabel(m.enabled).check();
 await page.getByLabel(m.latitude).fill('39.9');await page.getByLabel(m.longitude).fill('32.8');await page.getByLabel(m.label).fill('Cafe');
 await page.getByRole('button',{name:m.saveRules}).click();await expect(page.getByText(m.saveSuccess,{exact:true})).toBeVisible();expect(saved.rules[0].enabled).toBe(true);expect(saved.location).toEqual({latitude:39.9,longitude:32.8,label:'Cafe'});
 await page.setViewportSize({width:390,height:844});await page.locator('select').first().selectOption('ar');await expect(page.locator('html')).toHaveAttribute('dir','rtl');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('customer must explicitly opt in, can opt out and see pending Google pass',async({page})=>{
 const {marketingCopy}=await import('../src/marketing/copy.js'),m=marketingCopy.en;
 const mock=await fixture(page,'public');
 await page.addInitScript(()=>{
  window.permissionRequests=0;let sub=null;
  const registration={pushManager:{getSubscription:async()=>sub,subscribe:async()=>sub={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',toJSON:()=>({endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{auth:'fake',p256dh:'fake'},expirationTime:null})}}};
  Object.defineProperty(window,'Notification',{value:{requestPermission:async()=>{window.permissionRequests++;return 'granted';}}});
  Object.defineProperty(window,'PushManager',{value:function(){}});
  Object.defineProperty(navigator,'serviceWorker',{value:{getRegistration:async()=>registration,register:async()=>registration,ready:Promise.resolve(registration)}});
 });
 let consent=false,subscriptionCount=0;
 await page.route('**/api/v1/marketing/public/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.endsWith('/subscribe')){consent=true;subscriptionCount++;expect(r.request().postDataJSON().secret).toBe(mock.secret);return r.fulfill({json:{subscribed:true}});}
  if(path.endsWith('/unsubscribe')){consent=false;return r.fulfill({json:{subscribed:false}});}
  return r.fulfill({json:{configured:true,publicKey:'AQID',subscribed:consent,googleWalletConfigured:true}});
 });
 await page.route('**/api/v1/wallet/public/**',r=>r.fulfill({json:{state:'pending'}}));
 await page.goto('/card/'+slug);await page.getByRole('button',{name:c.join,exact:true}).click();
 await expect(page.getByRole('button',{name:m.optIn,exact:true})).toBeVisible();expect(await page.evaluate(()=>window.permissionRequests)).toBe(0);expect(subscriptionCount).toBe(0);
 await page.getByRole('button',{name:m.optIn,exact:true}).click();await expect(page.getByText(m.subscribed,{exact:true})).toBeVisible();expect(subscriptionCount).toBe(1);
 await page.getByRole('button',{name:m.optOut,exact:true}).click();await expect(page.getByRole('button',{name:m.optIn,exact:true})).toBeVisible();expect(consent).toBe(false);
 await page.getByRole('button',{name:m.saveWallet,exact:true}).click();await expect(page.getByText(m.walletPreparing,{exact:true})).toBeVisible();
});

test('Apple Wallet button hands off through a short-lived same-origin pass URL, not the secret',async({page})=>{
 const {marketingCopy}=await import('../src/marketing/copy.js'),m=marketingCopy.en;
 const mock=await fixture(page,'public');let requested;
 await page.route('**/api/v1/marketing/public/**',r=>r.fulfill({json:{configured:false,subscribed:false,googleWalletConfigured:false,appleWalletConfigured:true}}));
 const ticket='A'.repeat(43),path='/api/v1/wallet/apple/download/'+ticket;
 await page.route('**/api/v1/wallet/public/**',r=>{requested=r.request().postDataJSON();return r.fulfill({json:{url:path,expiresIn:120}});});
 await page.route('**'+path,r=>r.fulfill({status:200,headers:{'Content-Type':'application/vnd.apple.pkpass','Content-Disposition':'attachment; filename="vefa.pkpass"'},body:'test fixture, not a real pass'}));
 await page.goto('/card/'+slug);await page.getByRole('button',{name:c.join,exact:true}).click();
 await expect(page.getByRole('button',{name:m.appleSave,exact:true})).toBeVisible();await expect(page.getByRole('button',{name:m.saveWallet,exact:true})).toHaveCount(0);
 const downloaded=page.waitForEvent('download');await page.getByRole('button',{name:m.appleSave,exact:true}).click();
 expect((await downloaded).suggestedFilename()).toBe('vefa.pkpass');expect(requested.secret).toBe(mock.secret);expect(requested.locale).toBe('en');
 expect(path).not.toContain(mock.secret);
});
test('merchant Wallet tab displays actual preparation and registration counts with RTL mobile layout',async({page})=>{
 const {marketingCopy}=await import('../src/marketing/copy.js'),m=marketingCopy.en;
 await fixture(page);
 const settings={revision:1,timezone:'Europe/Istanbul',location:{latitude:39.1,longitude:32.5,label:'Cafe',nearbyText:'Your coffee is nearby'},rules:['ready','one_left','inactive'].map(kind=>({kind,enabled:false,title:kind,body:'Come visit',days:10}))};
 await page.route(/\/api\/v1\/marketing\/owner(?:\/.*)?$/,r=>r.fulfill({json:{settings,programEnabled:true,pushConfigured:false,subscribers:4,campaigns:[],automatic:{},wallet:{apple:'configured',google:'configured'},walletStats:{apple:{ready:7,pending:2,devices:5,pendingDevices:1},google:{ready:8,pending:3}}}}));
 await page.goto('/dashboard/marketing');await page.getByRole('button',{name:m.wallet,exact:true}).click();
 await expect(page.getByRole('heading',{name:m.walletPanel})).toBeVisible();
 const apple=page.locator('.vm-wallet-provider').filter({has:page.getByRole('heading',{name:m.apple,exact:true})});await expect(apple.getByText('7',{exact:true})).toBeVisible();await expect(apple.getByText('5',{exact:true})).toBeVisible();
 await expect(page.getByText(m.locationSet,{exact:true})).toBeVisible();
 await page.getByRole('button',{name:m.rules,exact:true}).click();await expect(page.getByLabel(m.nearbyText,{exact:false})).toHaveValue('Your coffee is nearby');
 await page.setViewportSize({width:390,height:844});await page.locator('select').first().selectOption('ar');await page.getByRole('button',{name:marketingCopy.ar.wallet,exact:true}).click();await expect(page.getByRole('heading',{name:marketingCopy.ar.walletPanel})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});

test('private card recovery survives new browser storage and lost response without duplicating cards',async({page})=>{
 const mock=await fixture(page,'public',{loseRestoreResponse:true}),rc=recoveryCopy.en;
 await page.goto('/card/'+slug);
 await page.getByRole('button',{name:c.join,exact:true}).click();
 await page.getByRole('button',{name:rc.create}).click();
 const originalSecret=mock.secret,code=await page.locator('.vp-recovery-key code').textContent();
 expect(code.replaceAll('-','')).toMatch(/^[a-f0-9]{32}$/);
 await page.getByRole('button',{name:rc.done}).click();
 await page.evaluate(slug=>localStorage.removeItem('vefa-card-v1.'+slug),slug);await page.reload();
 await page.getByRole('button',{name:rc.restore,exact:true}).click();await page.getByLabel(rc.label).fill(code);
 await page.getByRole('button',{name:rc.submit}).click();await expect(page.getByRole('button',{name:rc.resume})).toBeVisible();
 await page.reload();await page.getByRole('button',{name:rc.resume}).click();
 await expect(page.getByText('0098 7654',{exact:true})).toBeVisible();
 await expect(page.getByText(rc.restored,{exact:true})).toBeVisible();
 expect(mock.secret).not.toBe(originalSecret);expect(await page.locator('.vp-recovery-key code').textContent()).not.toBe(code);
 expect(await page.evaluate(slug=>localStorage.getItem('vefa-restore-v1.'+slug),slug)).toBeNull();
});
test('owner analytics filters exact days, shows repeat visits and CSV, fits mobile RTL',async({page})=>{
 await fixture(page);await page.goto('/dashboard/analytics');await expect(page.getByRole('heading',{name:'Analytics'})).toBeVisible();await expect(page.getByRole('heading',{name:'Daily activity'})).toBeVisible();
 await page.getByRole('button',{name:'7 day',exact:true}).click();await page.getByRole('button',{name:'Daily breakdown'}).click();await expect(page.locator('tbody tr')).toHaveCount(7);
 await expect(page.getByText('33.3%',{exact:true})).toBeVisible();const promise=page.waitForEvent('download');await page.getByRole('button',{name:'Download CSV'}).click();expect((await promise).suggestedFilename()).toMatch(/^vefa-analytics-.*\.csv$/);
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'90 day',exact:true}).click();await expect(page.locator('tbody tr')).toHaveCount(90);
 await expect.poll(()=>page.locator('.vp-chart-track').evaluateAll(tracks=>tracks.every((el,i)=>i===0||el.getBoundingClientRect().left>=tracks[i-1].getBoundingClientRect().right-1))).toBe(true);
 await page.locator('select').first().selectOption('ar');await expect(page.locator('html')).toHaveAttribute('dir','rtl');expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
});
