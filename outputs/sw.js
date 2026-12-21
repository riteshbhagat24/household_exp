// Network first for the app's own files, so updates reach users; the cache is the offline fallback.
// Bump CACHE when the precache list changes. Requests to other origins (Google sign-in, Gmail API) are not touched.
const CACHE='hearth-v6';
const PRECACHE=['./','./index.html','./style.css','./core.js','./gmail.js','./orders.js','./ui.js','./manifest.json','./privacy.html','./terms.html','./assets/hearth-icon.png','./assets/hearth-icon-192.png','./assets/hearth-icon-512.png','./assets/hearth-icon-maskable-512.png','./assets/hearth-logo.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(PRECACHE)))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
  e.respondWith(fetch(req).then(res=>{if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy))}return res})
    .catch(()=>caches.match(req).then(r=>r||(req.mode==='navigate'?caches.match('./index.html'):Response.error()))));
});
