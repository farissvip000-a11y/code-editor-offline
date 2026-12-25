/* Offline-first + strong cache break: shell code is network-first (1.2s
   timeout, cache fallback) so a new version reaches the phone immediately;
   full engines runtime-cached on first download, then airplane mode.
   JSCPP (620KB) is NOT precached — CppMini ships with the page. */
const SHELL = 'shell-v24';
const ENGINES = 'engines-v1';
const SHELL_FILES = ['./', 'index.html', 'style.css?v=23', 'app.js?v=23', 'python.js?v=23', 'cpp.js?v=23',
  'csharp.js?v=23', 'manifest.webmanifest', 'icon.svg'];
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
  const isEngine = (url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com') &&
    (url.pathname.startsWith('/pyodide/') || url.pathname.startsWith('/pyodide@') || url.pathname.startsWith('/npm/code-playpad') ||
     url.pathname.startsWith('/npm/@code-playpad/'));
  if (isEngine) {
    e.respondWith(caches.open(ENGINES).then(async cache => {
      const key = url.origin + url.pathname; /* query-free: one copy per file */
      const hit = await cache.match(key);
      if (hit) return hit;
      const res = await fetch(e.request);
      const isMirror = url.hostname === 'unpkg.com' || url.pathname.startsWith('/npm/pyodide@');
      if (res.ok && !isMirror) { /* app stores mirror downloads under the primary URL; no duplicate copy */
        /* Store CLEAN bytes only. Caching the network response as-is kept
           Content-Encoding: gzip on an already-decompressed body, which
           later failed to load ("Failed to fetch" / Pyodide exit(1)) and
           could race-overwrite the app's clean copy. Await the put. */
        try {
          const buf = await res.clone().arrayBuffer();
          const type = url.pathname.endsWith('.wasm') ? 'application/wasm'
            : url.pathname.endsWith('.js') || url.pathname.endsWith('.mjs') ? 'text/javascript'
            : url.pathname.endsWith('.json') ? 'application/json'
            : url.pathname.endsWith('.zip') ? 'application/zip' : 'application/octet-stream';
          await cache.put(key, new Response(buf, { headers: { 'Content-Type': type } }));
        } catch {}
      }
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
