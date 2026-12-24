/* Offline-first: shell precached; full engines (Pyodide, Clang, Roslyn via
   jsDelivr) runtime-cached on first download, then airplane mode. */
const SHELL = 'shell-v10';
const ENGINES = 'engines-v1';
const SHELL_FILES = ['./', 'index.html', 'style.css?v=9', 'app.js?v=9', 'csharp.js',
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
  const isEngine = url.hostname === 'cdn.jsdelivr.net' &&
    (url.pathname.startsWith('/pyodide/') || url.pathname.startsWith('/npm/code-playpad') ||
     url.pathname.startsWith('/npm/@code-playpad/'));
  if (isEngine) {
    e.respondWith(caches.open(ENGINES).then(async cache => {
      const hit = await cache.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') cache.put(e.request, res.clone());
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
