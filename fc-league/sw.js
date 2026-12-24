/* FC 온라인 미니리그 라운지 — Service Worker (2026-12-24 · v1)
   scope: /daegeum-lounge/fc-league/
   · HTML(내비게이션)·JSON 은 반드시 네트워크 우선.
   · CSS·JS·이미지·아이콘 같은 정적 자산은 캐시 우선 + 뒤에서 조용히 갱신.
   · 같은 출처의 /daegeum-lounge/fc-league/ 아래만 다룬다. (Firebase·CDN 요청은 건드리지 않는다) */
const VERSION = 'fc-league-v1';
const CACHE = VERSION;
const SCOPE_PATH = new URL(self.registration.scope).pathname;   // '/daegeum-lounge/fc-league/'

const PRECACHE = [
  './',
  './index.html',
  './manifest.json?v=2',
  './style.css?v=1.7.8',
  './app.js?v=1.7.8',
  './assets/og-thumb.jpg',
  './assets/stadium-hero.jpg',
  './assets/icons/icon-192.png?v=2',
  './assets/icons/icon-512.png?v=2',
  './assets/icons/icon-192-maskable.png?v=2',
  './assets/icons/icon-512-maskable.png?v=2',
  './assets/icons/apple-touch-icon.png?v=2',
  './assets/icons/favicon-32x32.png?v=2',
  './assets/icons/favicon-16x16.png?v=2'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('fc-league-') === 0).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function cacheable(url) {
  if (url.origin !== self.location.origin) return false;
  if (!url.pathname.startsWith(SCOPE_PATH)) return false;
  if (url.searchParams.has('k')) return false;
  return true;
}

async function networkFirst(req, fallbackKey) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') cache.put(req.url, res.clone()).catch(() => {});
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (fallbackKey) {
      const fb = await cache.match(fallbackKey);
      if (fb) return fb;
    }
    return new Response('오프라인 상태입니다.', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => {
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  }).catch(() => null);
  if (hit) return hit;
  const res = await net;
  if (res) return res;
  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (!cacheable(url)) return;
  if (req.headers.has('range')) return;

  // 1) 화면 이동(HTML) — 네트워크 우선, 오프라인이면 캐시된 문서 → 앱 셸
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, './index.html'));
    return;
  }

  // 2) JSON — 네트워크 우선
  if (/\.json$/i.test(url.pathname)) {
    event.respondWith(networkFirst(req));
    return;
  }

  // 3) 정적 자산(CSS·JS·이미지·아이콘) — 캐시 우선 + 뒤에서 갱신
  if (/\.(?:css|js|mjs|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|otf)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }

  // 그 밖의 같은 출처 GET — 네트워크 우선
  event.respondWith(networkFirst(req));
});
