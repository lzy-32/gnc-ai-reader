'use strict';
const prefix='gnc-ai-reader-'+self.registration.scope+'-';
const current=prefix+'65c2448dfa8a154fcdc0';
const assets=['./','./index.html','./style.css','./validate.js','./archive.js','./sync.js','./manifest.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'];
const urls=new Set(assets.map(x=>new URL(x,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(current);
  await cache.addAll(assets.map(x=>new Request(x,{cache:'reload'})));
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const name of await caches.keys()) if(name.startsWith(prefix)&&name!==current) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||!urls.has(req.url)||req.headers.has('Authorization'))return;
  e.respondWith(caches.open(current).then(async c=>(await c.match(req))||fetch(req)));
});
