/* Offline-first: app shell precached; Python engine (Pyodide CDN) runtime-cached
   on first download, then served from cache in airplane mode. */
const SHELL = 'shell-v2';
const ENGINES = 'engines-v1';
const SHELL_FILES = ['./', 'index.html', 'style.css?v=2', 'app.js?v=2', 'csharp.js',
  'vendor/JSCPP.es5.min.js', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(k => k !== SHELL && k !== ENGINES).map(k => caches.delete(k))
  )).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const isEngine = url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/pyodide/');
  if (isEngine) {
    e.respondWith(caches.open(ENGINES).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin === location.origin) {
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(SHELL).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('index.html'))));
  }
});
