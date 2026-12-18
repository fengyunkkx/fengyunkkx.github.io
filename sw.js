// Cache only this static blog. Other projects can share its GitHub Pages origin.
const CACHE = 'foxgeeker-reading-v1';
const SHELL = ['/', '/tags/', '/archive/', '/offline/', '/offline.html'];
function pagePath(path) {
  if (path === '/offline.html') return path;
  const route = path.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  if (route === '/' || /^\/(?:page\d+|archive|tags|about|offline|myindex)\/$/.test(route)) return route;
  if (/^\/navigation\/(?:(?:tools|tools-real|front|bootstrap-demo)\/)?$/.test(route)) return route;
  if (/^\/\d{4}\/\d\d\/\d\d\/[^/]+\/$/.test(route)) return route;
}
const isAsset = path => /^\/(?:_astro\/[^/]+\.(?:js|css|woff2)|fonts\/[^/]+\.woff2|search\.json|favicon\.(?:ico|svg)|site\.webmanifest)$/.test(path);

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // The shell's compiled stylesheet and script names are content-hashed.
    const assets = new Set();
    for (const path of SHELL) {
      const html = await (await cache.match(path)).text();
      for (const match of html.matchAll(/"(\/_astro\/[^"]+\.(?:css|js))"/g)) {
        if (isAsset(match[1])) assets.add(match[1]);
      }
    }
    await Promise.allSettled([...assets].map(asset => cache.add(asset)));
    await self.skipWaiting();
  })());
});

self.addEventListener('message', event => {
  if (!event.source?.url || event.data?.type !== 'foxgeeker-initial-page') return;
  const page = new URL(event.source.url);
  const path = pagePath(page.pathname);
  if (page.origin !== self.location.origin || !path) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const assets = event.data.assets.map(url => new URL(url))
      .filter(url => url.origin === page.origin && isAsset(url.pathname));
    const paths = new Set([path, ...assets.map(url => url.pathname)]);
    await Promise.allSettled([...paths].map(path => cache.add(path)));
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const page = request.mode === 'navigate' && pagePath(url.pathname);
  if (!page && !isAsset(url.pathname)) return;

  // Tag and date filters run on the client, so query strings share one copy.
  const key = page || url.pathname;
  const network = fetch(request);
  event.waitUntil(network.then(response => {
    if (response.status !== 200 || response.redirected) return;
    const copy = response.clone();
    return caches.open(CACHE).then(cache => cache.put(key, copy));
  }).catch(() => {}));
  event.respondWith(network.catch(async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(key);
    if (saved) return saved;
    return (page && await cache.match('/offline/')) || Response.error();
  }));
});
