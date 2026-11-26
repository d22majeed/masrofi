const CACHE = 'masrofi-v2';
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&display=swap';
const TAILWIND = 'https://cdn.tailwindcss.com';

async function put(cache, url, mode) {
  try {
    const res = await fetch(new Request(url, { mode: mode }));
    if (res && (res.ok || res.type === 'opaque')) {
      await cache.put(url, res.clone());
      return res;
    }
  } catch (e) {}
  return null;
}

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    const cache = await caches.open(CACHE);
    await Promise.all([
      put(cache, './index.html', 'same-origin'),
      put(cache, TAILWIND, 'no-cors'),
    ]);
    // الخط: نحفظ ملف التنسيق وكل ملفات الخط داخله
    const css = await put(cache, FONT_CSS, 'cors');
    if (css) {
      try {
        const text = await css.clone().text();
        const urls = Array.from(new Set(text.match(/https:\/\/fonts\.gstatic\.com[^)'"\s]+/g) || []));
        await Promise.all(urls.map(function (u) { return put(cache, u, 'cors'); }));
      } catch (e) {}
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    const keys = await caches.keys();
    await Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // فتح التطبيق: من النت إن وجد، وإلا من الذاكرة
  if (req.mode === 'navigate') {
    event.respondWith((async function () {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(new Request(req.url, { cache: 'no-cache' }));
        if (res && res.ok) cache.put('./index.html', res.clone());
        return res;
      } catch (e) {
        return (await cache.match('./index.html')) || (await cache.match(req, { ignoreSearch: true }));
      }
    })());
    return;
  }

  // باقي الملفات (تيلويند، الخط): من الذاكرة أولاً، وتتحدث بالخلفية
  const external = ['cdn.tailwindcss.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
  if (url.origin === location.origin || external.indexOf(url.hostname) !== -1) {
    event.respondWith((async function () {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(req);
      const refresh = fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      }).catch(function () { return null; });
      if (cached) { event.waitUntil(refresh); return cached; }
      const res = await refresh;
      return res || Response.error();
    })());
  }
});
