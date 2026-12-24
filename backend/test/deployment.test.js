import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createApp} from '../src/app.js';
test('same-origin deployment serves deep SPA routes and immutable assets, but unknown API paths stay JSON',{timeout:10000},async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'vefa-spa-fixture-'));let server;
 try{
  await mkdir(path.join(root,'assets'));await writeFile(path.join(root,'index.html'),'<html>SPA fixture</html>');await writeFile(path.join(root,'assets','main-fixture.js'),'// build asset');await writeFile(path.join(root,'vefa-sw.js'),'// push worker');await writeFile(path.join(root,'.env'),'sensitive fixture');
  server=createApp({config:{nodeEnv:'production',jwtAccessSecret:'a'.repeat(64),serveFrontend:true},frontendDir:root,checkDatabase:async()=>true}).listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const page=await fetch(origin+'/dashboard/analytics',{headers:{accept:'text/html'}});assert.equal(page.status,200);assert.match(await page.text(),/SPA fixture/);assert.equal(page.headers.get('cache-control'),'no-store');assert.ok(page.headers.get('content-security-policy'));
  const asset=await fetch(origin+'/assets/main-fixture.js');assert.equal(asset.status,200);assert.match(asset.headers.get('cache-control'),/immutable/);
  assert.equal((await fetch(origin+'/vefa-sw.js')).headers.get('cache-control'),'no-cache');
  assert.equal((await fetch(origin+'/api/unknown',{headers:{accept:'text/html'}})).status,404);
  assert.equal((await fetch(origin+'/.env')).status,404);assert.equal((await fetch(origin+'/missing.png')).status,404);
  const ready=await fetch(origin+'/api/v1/health/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).database,'connected');
 }finally{if(server)await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});}
});
