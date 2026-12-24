/* Offline-first + strong cache break: shell code is network-first (1.2s
   timeout, cache fallback) so a new version reaches the phone immediately;
   full engines runtime-cached on first download, then airplane mode.
   JSCPP (620KB) is NOT precached — CppMini ships with the page. */
const SHELL = 'shell-v19';
const ENGINES = 'engines-v1';
const SHELL_FILES = ['./', 'index.html', 'style.css?v=18', 'app.js?v=18', 'python.js?v=18', 'cpp.js?v=18',
  'csharp.js?v=18', 'manifest.webmanifest', 'icon.svg'];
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
    const isCode = e.request.mode === 'navigate' || /\.(html|js|css)$/.test(url.pathname);
    if (isCode) {
      e.respondWith((async () => {
        const cache = await caches.open(SHELL);
        try {
          const res = await Promise.race([
            fetch(e.request, { cache: 'no-store' }),
            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1200))
          ]);
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        } catch {
          return (await cache.match(e.request, { ignoreSearch: true })) ||
                 (await cache.match('index.html')) || fetch(e.request);
        }
      })());
      return;
    }
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(SHELL).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('index.html'))));
  }
});
