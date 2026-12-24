/* 대금이 오피스 — Service Worker (2026-12-24 · v1)
   scope: /daegeum-lounge/office/
   · HTML(내비게이션)과 status.json·settok-feed.json 등 JSON 은 반드시 네트워크 우선.
     (매일 06:30 갱신되는 현황 데이터가 캐시 때문에 막히지 않게)
   · CSS·JS·아이콘·이미지 같은 정적 자산은 캐시 우선 + 뒤에서 조용히 갱신.
   · 같은 출처의 /daegeum-lounge/office/ 아래만 다룬다. */
const VERSION = 'daegeum-office-v1';
const CACHE = VERSION;
const SCOPE_PATH = new URL(self.registration.scope).pathname;   // '/daegeum-lounge/office/'

/* 앱 셸 — 첫 설치 때 받아 두는 최소 파일 (index.html 이 실제로 부르는 주소 그대로) */
const PRECACHE = [
  './',
  './index.html',
  './manifest.json?v=2',
  './styles.css?v=5',
  './app.js?v=6',
  './assets/hero-santa.jpg?v=5',
  './assets/daegeumi-santa.jpg',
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
    // 한 파일이 실패해도 나머지는 받아 둔다
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('daegeum-office-') === 0).map((k) => caches.delete(k)));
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

  // 2) 동적 JSON (status.json · settok-feed.json 등) — 반드시 네트워크 우선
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
