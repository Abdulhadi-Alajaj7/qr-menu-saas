/* Push-only worker. Never cache authenticated pages, card secrets or API data. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const cardPath=value=>typeof value==='string'&&/^\/card\/[A-Za-z0-9_-]{22}$/.test(value)?value:null;
self.addEventListener('push',event=>{
 let data;try{data=event.data?.json();}catch{return;}
 const path=cardPath(data?.path);
 if(!path||typeof data.title!=='string'||typeof data.body!=='string')return;
 event.waitUntil(self.registration.showNotification(data.title.slice(0,80),{
  body:data.body.slice(0,220),tag:typeof data.tag==='string'?data.tag.slice(0,64):undefined,
  icon:'/icons/vefa-192.png',badge:'/icons/vefa-192.png',data:{path}
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const path=cardPath(event.notification.data?.path);if(!path)return;
 event.waitUntil((async()=>{
  const url=new URL(path,self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const matching=windows.find(client=>client.url===url);
  if(matching)return matching.focus();
  return self.clients.openWindow(url);
 })());
});
