/* 대금 명인 라운지 — Service Worker (S3 PWA · 2026-12-23)
   · 오프라인 대응: 앱 셸(HTML·CSS·JS·데이터·피아노 샘플)을 미리 받아 두고,
     악보 이미지·쪽 이미지 같은 정적 자산은 캐시 우선(뒤에서 조용히 갱신),
     office/status.json·settok-feed.json 같은 동적 JSON 은 네트워크 우선.
   · 개인 전용 암호화 음원(*.enc)과 주소에 키(k=)가 붙은 요청은 캐시하지 않는다.
     (#k= 키는 브라우저가 서버로 보내지 않고 주소 조각에서도 지워지지만 한 번 더 막는다)
   · 같은 출처(https://winningiron.github.io)의 /daegeum-lounge/ 아래만 다룬다.
     단, 하위 독립 PWA(/daegeum-lounge/office/ · /daegeum-lounge/fc-league/)는 각자의
     Service Worker 가 다루므로 루트 SW 는 그 경로를 가로채지 않는다. */
const VERSION = 'dl-pwa-v3-20261224';
const SHELL = 'dl-shell-' + VERSION;     // 내비게이션(HTML) 오프라인 대체
const STATIC = 'dl-static-' + VERSION;   // CSS·JS·데이터·동적 JSON
const MEDIA = 'dl-media-' + VERSION;     // 악보 이미지·쪽 이미지·피아노 샘플 (개수 상한)
const MEDIA_MAX = 300;

const SCOPE_PATH = new URL(self.registration.scope).pathname;   // '/daegeum-lounge/'

/* 앱 셸 — 첫 설치 때 받아 두는 최소 파일 (index.html 이 실제로 부르는 주소 그대로) */
const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './assets/style.css?v=48',
  './assets/app.js?v=48',
  './assets/player.js?v=24',
  './assets/wakelock.js?v=1',
  './data/pieces.js?v=42',
  './data/practice.js?v=11',
  './favicon.ico?v=2',
  './assets/icons/icon-192.png?v=2',
  './assets/icons/icon-512.png?v=2',
  './assets/icons/icon-192-maskable.png?v=2',
  './assets/icons/icon-512-maskable.png?v=2',
  './assets/icons/apple-touch-icon.png?v=2',
  './assets/icons/favicon-32x32.png?v=2',
  './assets/icons/favicon-16x16.png?v=2',
  './assets/piano/A3.mp3',
  './assets/piano/A4.mp3',
  './assets/piano/A5.mp3',
  './assets/piano/C4.mp3',
  './assets/piano/C5.mp3',
  './assets/piano/C6.mp3',
  './assets/piano/Ds4.mp3',
  './assets/piano/Ds5.mp3',
  './assets/piano/Fs4.mp3',
  './assets/piano/Fs5.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(STATIC);
    // 한 파일이 실패해도 나머지는 받아 둔다 (404·네트워크 glitch 로 설치 전체가 막히지 않게)
    await Promise.all(PRECACHE.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== SHELL && k !== STATIC && k !== MEDIA).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function cacheable(url) {
  if (url.origin !== self.location.origin) return false;
  if (!url.pathname.startsWith(SCOPE_PATH)) return false;
  // 하위 독립 PWA(/office/ · /fc-league/)는 각자의 Service Worker 가 다룬다 — 루트 SW 는 개입하지 않는다
  const sub = url.pathname.slice(SCOPE_PATH.length);
  if (sub === 'office' || sub.startsWith('office/')) return false;
  if (sub === 'fc-league' || sub.startsWith('fc-league/')) return false;
  if (/\.enc$/i.test(url.pathname)) return false;        // 개인 전용 암호화 음원은 캐시하지 않는다
  if (url.searchParams.has('k')) return false;            // 키가 붙은 주소는 캐시하지 않는다
  return true;
}

async function trimCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  if (keys.length <= maxEntries) return;
  for (let i = 0; i < keys.length - maxEntries; i++) await cache.delete(keys[i]);
}

async function networkFirst(req, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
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

async function staleWhileRevalidate(req, cacheName) {
  const cache = await caches.open(cacheName);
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

async function mediaCacheFirst(req) {
  const cache = await caches.open(MEDIA);
  const hit = await caches.match(req);   // STATIC 에 미리 받아 둔 피아노 샘플도 찾는다
  if (hit) {
    // 캐시에 있는 것은 바로 주고, 최신본은 뒤에서 조용히 받아 둔다
    fetch(req).then((res) => {
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone()).then(() => trimCache(MEDIA, MEDIA_MAX)).catch(() => {});
    }).catch(() => {});
    return hit;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') {
      cache.put(req, res.clone()).then(() => trimCache(MEDIA, MEDIA_MAX)).catch(() => {});
    }
    return res;
  } catch (e) {
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (!cacheable(url)) return;
  if (req.headers.has('range')) return;                    // 오디오·PDF Range 요청은 브라우저에 맡긴다

  // 1) 화면 이동(HTML) — 네트워크 우선, 오프라인이면 캐시된 문서 → 앱 셸
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (e) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        const shell = await caches.match('./index.html') || await caches.match('./');
        if (shell) return shell;
        return new Response('오프라인 상태입니다.', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // 2) 동적 JSON (office/status.json · settok-feed.json 등) — 네트워크 우선
  if (/\.json$/i.test(url.pathname)) {
    event.respondWith(networkFirst(req, STATIC));
    return;
  }

  // 3) 정적 코드·데이터 (CSS·JS) — 캐시 우선 + 뒤에서 갱신
  if (/\.(?:css|js|mjs)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req, STATIC));
    return;
  }

  // 4) 악보 이미지·쪽 이미지·피아노 샘플 — 캐시 우선 (개수 상한으로 밀어내기)
  if (/\.(?:png|jpe?g|webp|gif|svg|ico|mp3|m4a|ogg|wav|woff2?|ttf|otf|pdf)$/i.test(url.pathname)) {
    event.respondWith(mediaCacheFirst(req));
    return;
  }

  // 그 밖의 같은 출처 GET — 네트워크 우선
  event.respondWith(networkFirst(req, STATIC));
});
