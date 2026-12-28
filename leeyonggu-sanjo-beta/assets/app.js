/* 이용구 채보 이생강류 대금산조 · 베타 — 손사보 35쪽 화면
   · 개인 전용 암호화 음원(AES-GCM, <audio id="realAudio">) — 재생·탐색·배속 양방향 싱크
   · [베타 1] 오선 줄 터치 → 그 줄 시작 시각으로 점프해 바로 재생 (잡기 영역은 줄 간격의 절반까지)
   · [베타 2] 재생 중 현재 줄 실시간 하이라이트 (전체화면에서도 동일)
   · [베타 3] 🎯 간편 탭 싱크 — 다음 줄로 넘어갈 때마다 큰 버튼(Space) 한 번, 실행취소, 싱크표 복사
   · 기본 타임라인: 장단별 음반 트랙 길이(ALBUM_SEC) + 35쪽 403개 오선 줄 실측 좌표·폭 비례
     (assets/lines.js — 픽셀 프로파일로 자동 검출한 줄별 top/bottom/x0/x1, 빈 오선 제외)
   · 전체화면(브라우저 Fullscreen + 모바일 폴백) · 탭으로 쪽 넘김(줄 밖 여백)
   · 음원 없이 쓰는 타이머 스크롤 + 0.60~1.40× 배속
   · 읽기선 유지 스크롤 — 연주 중인 줄이 뷰포트 위에서 40% 자리(읽기선)에 오도록 맞춘다.
     재생 위치가 읽기선에 닿기 전까지는 화면을 그대로 두고, 읽기선을 지나면 그 자리에 머물도록 따라 올라간다
     (끝줄에서는 마지막 쪽 아래가 화면 아래에 닿아 멈춘다)
   · 음정(키) — 반음 버튼 −1 / ＋1 과 미세 버튼 −10¢ / ＋10¢ (±200센트 범위) — WSOLA 피치 시프터(pitchshift.js · AudioWorklet)
   · 장단 시작 시각 / 임의 앵커 / 줄 탭 앵커 싱크 (localStorage · 베타 전용 키 sanjo.yonggu.beta.sync)
   · 장단별 메트로놈
   · [2026-12-28] 줄 단위 구간 반복 — 각 오선 줄 오른쪽 ↻ 두 번(시작 A → 끝 B, 같은 줄=1줄),
     지금 줄 기준 원클릭 이 줄만/2줄/3줄, 반복 구간 초록 테두리·도크 배지, 시작~끝 줄 끝 시각 사이 정밀 루프
   · [2026-12-28] 빈 오선지·여백 크롭 — 8·17·26쪽 아래 빈 오선과 위아래 여백을 잘라 낸 쪽 이미지(쪽마다 높이가 달라
     lines.js heights[쪽] 를 오버레이 %·topS 계산의 분모로 쓴다). 크롭 전에 저장된 싱크 앵커는 불러올 때 새 좌표(geo 2)로 옮긴다. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const now = () => (window.performance && performance.now ? performance.now() : Date.now());

  // 화면이 조용히 멈추는 일이 없게 — 스크립트 오류를 모아 둔다(진단용, 화면에는 안 보인다)
  window.__sanjoErr = window.__sanjoErr || [];
  window.addEventListener('error', (e) => {
    try { window.__sanjoErr.push(String((e && (e.message || (e.error && e.error.message))) || 'error')); } catch (x) { /* 무시 */ }
  });
  window.addEventListener('unhandledrejection', (e) => {
    try { window.__sanjoErr.push('promise: ' + String((e && e.reason && e.reason.message) || (e && e.reason) || 'reject')); } catch (x) { /* 무시 */ }
  });

  const PAGES = 35;
  // 장단: 페이지 시작 · 박자 · 한 마디의 박 수 · 한 박의 쪼갬 · 기본 빠르기(점4분음표=♩.)
  const SECTIONS = [
    { name: '진양', page: 1, meter: '6/8', beats: 2, sub: 3, bpm: 40, unit: '♩.', quarter: 60 },
    { name: '중모리', page: 9, meter: '12/8', beats: 4, sub: 3, bpm: 56, unit: '♩.', quarter: 84 },
    { name: '중중모리', page: 18, meter: '12/8', beats: 4, sub: 3, bpm: 80, unit: '♩.', quarter: 120 },
    { name: '자진모리', page: 27, meter: '12/8', beats: 4, sub: 3, bpm: 100, unit: '♩.', quarter: 150 }
  ];
  /* 백대웅 채보(이생강 연주) 분석값 — 장단별 장단 수·1장단 평균 소요 시간·총 연주 시간.
     여기서는 '장단끼리의 시간 비율'만 가져와 이용구 음원 길이(52분 11초)에 맞춰 나눈다.
     진양조 97장단 887.9초 · 중모리 77장단 660.0초 · 중중모리 169장단 507.0초 · 자진모리 222장단 533.1초 */
  const SEC_META = {
    '진양': { jangdan: 97, per: 9.15, total: 887.9, tempo: '♩.≈40', rule: '6/8 두 마디 = 1장단' },
    '중모리': { jangdan: 77, per: 8.57, total: 660.0, tempo: '♩=84', rule: '12/8 한 마디 = 1장단' },
    '중중모리': { jangdan: 169, per: 3.00, total: 507.0, tempo: '♩.=80', rule: '12/8 한 마디 = 1장단' },
    '자진모리': { jangdan: 222, per: 2.40, total: 533.1, tempo: '♩.=100', rule: '12/8 한 마디 = 1장단' }
  };
  const BASE_SUM = 887.9 + 660.0 + 507.0 + 533.1;   // 2588.0초 — 백대웅 채보 전체 (장단별 분석값 참고용)
  /* 2024년 음반 「弄笛 이용구의 이생강류 대금산조」(뮤직앤뉴) 장단별 트랙 길이(초).
     진양조 17:48 · 중모리 14:02 · 중중모리 12:25 · 자진모리 07:54 = 52:09 ≈ 긴산조 52:10.9.
     이 음원(긴산조 52:10.9)과 같은 연주의 장단별 트랙이라 장단 기본 경계는 이 길이를 쓴다. */
  const ALBUM_SEC = { '진양': 1068, '중모리': 842, '중중모리': 745, '자진모리': 474 };
  const ALBUM_SUM = 1068 + 842 + 745 + 474;          // 3129초 (52:09)
  /* 장단 시작 미세 보정(초) — 2026-12-21 이승철 님 청취 확인.
     중모리(9쪽)·중중모리(18쪽)는 들리는 첫 박보다 경계가 1초 늦게 잡혀 있어 각각 -1.0초 앞당긴다.
     진양(1쪽)·자진모리(27쪽) 시작은 그대로(0). 위 음반 트랙 길이로 만든 기본 경계(ends)에만 더하며,
     ⚙ 싱크에서 사용자가 직접 맞춘 시작 시각(syncStore.starts)에는 더하지 않는다.
     줄 타임라인(LINES[].tStart)도 이 장단 시작(secStart)에서 출발하므로 9쪽·18쪽 첫 줄 점프도 함께 1초 앞당겨진다. */
  const SECTION_START_SHIFT = { '진양': 0, '중모리': -1.0, '중중모리': -1.0, '자진모리': 0 };
  const SECTION_S = SECTIONS.map((s) => s.page - 1);  // [0, 8, 17, 26] — 쪽눈금(쪽-1)
  const END_S = PAGES;                                // 35 — 마지막 쪽 끝
  const FALLBACK_DUR = 3130.919;                      // 실제 음원 길이 약 52:10.9
  let SRC_DUR = FALLBACK_DUR;
  /* 쪽별 오선(음악)이 실제로 그려진 세로 범위 — 스캔 이미지 높이 2048px 기준 실측값.
     가득 찬 쪽은 첫 오선 위 211px ~ 마지막 오선 아래 1875px 까지 음악이 있고,
     장단이 끝나는 쪽(8·17·26쪽)은 아래 오선이 비어 있어 음악이 훨씬 일찍 끝난다(35쪽은 서명란만큼 짧다).
     -> 장단 시간은 쪽 수가 아니라 이 '오선이 있는 길이'에 비례해 나눈다(줄당 연주 시간 일정). */
  const IMG_H = 2048;
  const MUS_TOP_Y = 211;
  const MUS_BOT_Y = 1875;
  const MUS_END_Y = { 8: 1273, 17: 1122, 26: 745, 35: 1829 };
  /* 오선 밖(쪽 위아래 여백·쪽 사이)은 음악이 없는 곳이라 짧게 지나간다(초). */
  const GAP_LEAD_SEC = 1.0;           // (참고용) 예전 쪽 단위 배분의 여백 값 — 이제 줄 단위 타임라인을 쓴다
  const GAP_PAGE_SEC = 4.0;
  const GAP_TAIL_SEC = 2.0;

  // ---------- 오선 줄 데이터 (assets/lines.js — 35쪽 403줄 자동 검출) ----------
  const LINES_SRC = (window.SANJO_LINES && window.SANJO_LINES.pages) ? window.SANJO_LINES : { imgW: 1449, imgH: 2048, pages: {} };
  const IMG_W = Number(LINES_SRC.imgW) || 1449;
  /* 2026-12-28 — 쪽마다 빈 오선지(8·17·26쪽 아래)·불필요한 위아래 여백을 잘라 낸 이미지.
     쪽 이미지 너비는 1449 그대로, 높이만 쪽마다 다르다(lines.js heights[쪽]).
     lines.js 의 오선 좌표(top·bottom)는 이미 잘라 낸 쪽 이미지 안 픽셀 좌표로 다시 계산되어 있고,
     crops[쪽] = [자른 위 행, 자른 아래 행] (원본 2048 기준 · 크롭 전에 저장된 싱크 앵커를 옮길 때 쓴다). */
  const PAGE_H = {};                   // 쪽 → 잘라 낸 쪽 이미지 높이(px)
  const PAGE_CROP = {};                // 쪽 → [cropTop, cropBottom] 원본 2048 기준
  (function initPageGeo() {
    const hs = LINES_SRC.heights || {}, cs = LINES_SRC.crops || {};
    for (let p = 1; p <= PAGES; p++) {
      PAGE_H[p] = Number(hs[String(p)]) || IMG_H;
      const c = cs[String(p)];
      PAGE_CROP[p] = (Array.isArray(c) && c.length === 2) ? [Number(c[0]) || 0, Number(c[1]) || IMG_H] : [0, IMG_H];
    }
  })();
  function imgH(p) { return PAGE_H[p] || IMG_H; }
  const GEO = Number(LINES_SRC.geo) || 2;   // 좌표 세대 — 2 = 크롭한 쪽 이미지 기준
  const LINES = [];                    // 전역 줄 목록(쪽 순서 · 위→아래)
  const linesByPage = {};              // 쪽 → 그 쪽 줄 배열(1..PAGES)
  (function buildLineData() {
    for (let p = 1; p <= PAGES; p++) {
      linesByPage[p] = [];
      const arr = LINES_SRC.pages[String(p)] || [];
      for (let k = 0; k < arr.length; k++) {
        const a = arr[k];
        const top = Number(a[0]), bot = Number(a[1]), x0 = Number(a[2]), x1 = Number(a[3]);
        if (!(isFinite(top) && isFinite(bot) && bot > top)) continue;
        const l = {
          idx: LINES.length, page: p, no: k + 1,
          top: top, bottom: bot, x0: x0, x1: x1,
          topS: (p - 1) + top / imgH(p),
          botS: (p - 1) + bot / imgH(p),
          weight: Math.max(200, (isFinite(x1) && isFinite(x0)) ? (x1 - x0) : 1000),
          tStart: 0, tEnd: 0, el: null
        };
        LINES.push(l); linesByPage[p].push(l);
      }
    }
  })();
  function linesInSection(i) {
    const first = SECTIONS[i].page;
    const last = (i < 3 ? SECTIONS[i + 1].page - 1 : PAGES);
    const out = [];
    for (let p = first; p <= last; p++) for (const l of (linesByPage[p] || [])) out.push(l);
    return out;
  }
  function lineIndexAtTime(t) {         // 시각 t 가 속한 줄(그 줄 시작 <= t < 다음 줄 시작)
    if (!LINES.length) return -1;
    t = Number(t) || 0;
    if (t <= LINES[0].tStart) return 0;
    const last = LINES.length - 1;
    if (t >= LINES[last].tStart) return last;
    let lo = 0, hi = last;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (LINES[mid].tStart <= t + 0.015) lo = mid; else hi = mid;   // 반복 시작으로 되돌린 직후의 미세한 탐색 오차·프레임 지연을 흔들림 없이
    }
    return lo;
  }
  function lineIndexAtS(s) {            // 쪽눈금 s 가 걸친 줄(읽기선에 보이는 줄)
    if (!LINES.length) return -1;
    s = clamp(Number(s) || 0, 0, END_S);
    if (s <= LINES[0].topS) return 0;
    const last = LINES.length - 1;
    if (s >= LINES[last].topS - 0.0025) return last;
    let lo = 0, hi = last;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (LINES[mid].topS <= s + 0.0025) lo = mid; else hi = mid;   // 스크롤 px 반올림(약 1px) 안에서도 시작 줄에 걸치게
    }
    return lo;
  }

  function sectionOfPage(p) {
    let cur = SECTIONS[0];
    for (const s of SECTIONS) if (p >= s.page) cur = s;
    return cur;
  }
  function pagesIn(sec) {
    const i = SECTIONS.indexOf(sec);
    const next = SECTIONS[i + 1];
    return (next ? next.page : PAGES + 1) - sec.page;
  }

  // ---------- 개인 전용 암호화 음원 ----------
  /* 베타는 개인 전용 암호화 음원을 안정 버전 폴더의 같은 파일에서 읽는다(50MB 복제 방지, 같은 #k= 키 사용) */
  const AUDIO_ENC = '../leeyonggu-sanjo/audio/sanjo-master.m4a.enc';
  const AUDIO_MIME = 'audio/mp4';
  const KEY_STORE = 'sanjo.yonggu.audioKey';
  const LINK_KEY = 'sanjo.yonggu.linked';
  const au = {
    el: null, keyB64: null, loading: false, ready: false, linked: true,
    error: null, blobUrl: null, wantPlay: false, raf: 0, lastFrame: 0, lastPaint: 0
  };
  try { if (localStorage.getItem(LINK_KEY) === '0') au.linked = false; } catch (e) { /* 무시 */ }

  function decodeB64url(s) {
    const str = String(s || '').trim();
    if (!/^[A-Za-z0-9_-]+$/.test(str)) throw new Error('key');
    const pad = '='.repeat((4 - (str.length % 4)) % 4);
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function validKey(s) {
    try { return decodeB64url(s).length === 32; } catch (e) { return false; }
  }
  function captureKeyFromHash() {
    const raw = String(location.hash || '').replace(/^#/, '');
    if (!raw) return;
    let k = '';
    try { k = new URLSearchParams(raw).get('k') || ''; } catch (e) { k = ''; }
    if (!k) return;
    try {
      if (!validKey(k)) throw new Error('key');
      au.keyB64 = k;
      try { localStorage.setItem(KEY_STORE, k); } catch (e) { /* 저장소를 못 쓰면 이번 방문만 */ }
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
      toast('개인 전용 음원 키를 이 브라우저에 저장했습니다');
    } catch (e) {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (x) { /* 무시 */ }
      toast('음원 키 형식이 올바르지 않습니다');
    }
  }
  function loadStoredKey() {
    let k = null;
    try { k = localStorage.getItem(KEY_STORE); } catch (e) { k = null; }
    if (k && validKey(k)) au.keyB64 = k;
    else if (k) { try { localStorage.removeItem(KEY_STORE); } catch (e) { /* 무시 */ } }
  }
  function hasKey() { return !!au.keyB64; }
  function audioActive() { return !!(au.linked && au.ready && !au.error && au.el && au.el.readyState >= 1); }
  function audioPlayingNow() { return !!(au.el && !au.el.paused && !au.el.ended); }
  function drivePlaying() { return audioActive() ? audioPlayingNow() : autoOn; }
  function scoreTimeNow() { return audioActive() ? clamp(au.el.currentTime || 0, 0, totalTime) : clamp(autoT, 0, totalTime); }

  async function loadAudio() {
    if (au.loading || au.ready) return;
    if (!au.keyB64) { paintTransport(); return; }
    if (!window.crypto || !crypto.subtle) {
      au.error = 'crypto'; paintTransport();
      toast('이 브라우저에서는 암호화 음원을 열 수 없습니다');
      return;
    }
    au.loading = true; au.error = null; paintTransport();
    try {
      const keyBytes = decodeB64url(au.keyB64);
      if (keyBytes.length !== 32) throw new Error('key');
      const res = await fetch(AUDIO_ENC, { cache: 'force-cache' });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.arrayBuffer();
      if (data.byteLength <= 28) throw new Error('enc');
      const iv = new Uint8Array(data, 0, 12);
      const body = new Uint8Array(data, 12);
      const ck = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
      let plain;
      try {
        plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, ck, body);
      } catch (e) {
        const err = new Error('decrypt'); err.code = 'decrypt'; throw err;
      }
      const blob = new Blob([plain], { type: AUDIO_MIME });
      if (au.blobUrl) { try { URL.revokeObjectURL(au.blobUrl); } catch (e) { /* 무시 */ } }
      au.blobUrl = URL.createObjectURL(blob);
      au.el.src = au.blobUrl;
      au.loading = false;
      au.el.load();
      paintTransport();
    } catch (err) {
      au.loading = false;
      au.error = (err && err.code) || (err && err.message) || 'load';
      paintTransport(); paintClock(); paintSyncHint();
      toast(au.error === 'decrypt'
        ? '음원 키가 올바르지 않아 복호화하지 못했습니다'
        : '음원을 불러오지 못했습니다 · 잠시 뒤 다시 시도해 주세요');
    }
  }

  // ---------- 장단 시작 시각 & 임의 앵커 · 줄 탭 앵커 싱크 ----------
  /* 베타는 별도 저장 키를 쓴다 — 안정 버전(leeyonggu-sanjo)의 sanjo.yonggu.sync 를 건드리지 않는다.
     음원 키(sanjo.yonggu.audioKey)·음정(sanjo.yonggu.pitch)·배속(sanjo.autoRate)은 같은 출처라 함께 쓴다. */
  const SYNC_KEY = 'sanjo.yonggu.beta.sync';
  const syncStore = { starts: [null, null, null, null], anchors: [] };
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (raw) {
      const o = JSON.parse(raw) || {};
      if (Array.isArray(o.starts)) {
        for (let i = 0; i < 4; i++) {
          const v = o.starts[i];
          syncStore.starts[i] = (v == null || !isFinite(Number(v))) ? null : clamp(Number(v), 0, 36000);
        }
      }
      if (Array.isArray(o.anchors)) {
        /* 2026-12-28 쪽 이미지 크롭 이전(위→아래 2048 통짜 이미지 기준 f)에 저장된 앵커는
           새 쪽 이미지 좌표로 옮긴다 — 탭 앵커는 줄 번호(li)로, 자유 앵커는 원본 픽셀 행으로 계산. */
        const oldGeo = Number(o.geo) !== GEO;
        syncStore.anchors = o.anchors.map((a) => {
          const p = clamp(Math.round(Number(a && a.p) || 1), 1, PAGES);
          let pp = p, f = clamp(Number(a && a.f) || 0, 0, 1);
          const t = Number(a && a.t);
          if (!isFinite(t)) return null;
          const tapLine = (a && a.k === 'tap' && a.li != null && LINES[Number(a.li)]) ? LINES[Number(a.li)] : null;
          if (oldGeo) {
            if (tapLine) { pp = tapLine.page; f = tapLine.top / imgH(pp); }
            else {
              const y = f * IMG_H, c = PAGE_CROP[p];
              f = clamp((y - c[0]) / Math.max(1, c[1] - c[0]), 0, 1);
            }
          }
          const o2 = { p: pp, f: Math.round(f * 100000) / 100000, t: Math.round(clamp(t, 0, 36000) * 10) / 10 };
          if (tapLine) { o2.k = 'tap'; o2.li = Number(a.li); }
          return o2;
        }).filter(Boolean);
        if (oldGeo) { try { localStorage.setItem(SYNC_KEY, JSON.stringify({ geo: GEO, starts: syncStore.starts, anchors: syncStore.anchors })); } catch (e) { /* 무시 */ } }
      }
    }
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }

  let secStart = [0, 0, 0, 0];
  let secEnd = [0, 0, 0, 0];
  let curve = [];                       // [{s(쪽눈금), t(음원초)}] — 시간·좌표 모두 오름차순
  const anchorS = (a) => clamp((a.p - 1) + clamp(a.f || 0, 0, 1), 0, END_S);

  function baseStarts() {              // 2024 음반 장단 트랙 길이 → 장단이 끝나는 시각 (마지막 = SRC_DUR)
    let acc = 0;
    const out = [];
    for (const s of SECTIONS) { acc += ALBUM_SEC[s.name]; out.push(SRC_DUR * acc / ALBUM_SUM); }
    return out;
  }
  function baseStartOf(i) {            // 장단 기본 시작 시각 = 2024 음반 트랙 경계 + 장단별 미세 보정(SECTION_START_SHIFT)
    if (i <= 0) return 0;
    const ends = baseStarts();
    return clamp(ends[i - 1] + (SECTION_START_SHIFT[SECTIONS[i].name] || 0), 0, SRC_DUR);
  }
  function buildTimeline() {
    const starts = [0, baseStartOf(1), baseStartOf(2), baseStartOf(3)];
    for (let i = 0; i < 4; i++) if (syncStore.starts[i] != null) starts[i] = syncStore.starts[i];
    starts[0] = clamp(starts[0], 0, SRC_DUR - 240);
    for (let i = 1; i < 4; i++) starts[i] = clamp(starts[i], starts[i - 1] + 20, SRC_DUR - 20 * (4 - i));
    for (let i = 0; i < 4; i++) {
      secStart[i] = starts[i];
      secEnd[i] = (i < 3) ? starts[i + 1] : SRC_DUR;
    }
  }
  function cleanAnchors(starts) {
    const sorted = syncStore.anchors.map((a) => ({
      p: a.p, f: clamp(a.f || 0, 0, 1), t: Number(a.t), s: anchorS(a),
      k: (a.k === 'tap' ? 'tap' : ''), li: (a.li != null ? Number(a.li) : undefined)
    }))
      .filter((a) => isFinite(a.t))
      .sort((a, b) => a.s - b.s || a.t - b.t);
    const out = [];
    for (const a of sorted) {
      if (a.s <= 0.001 || a.s >= END_S - 0.001) continue;
      if (SECTION_S.some((b) => Math.abs(b - a.s) < 0.005)) continue;
      let prev = -Infinity, next = SRC_DUR;
      for (let i = 0; i < 4; i++) {
        if (SECTION_S[i] < a.s) prev = Math.max(prev, starts[i]);
        if (SECTION_S[i] > a.s) next = Math.min(next, starts[i]);
      }
      if (a.t <= prev + 0.1 || a.t >= next - 0.1) continue;
      if (out.length) {
        const last = out[out.length - 1];
        if (Math.abs(last.s - a.s) < 0.02) { out[out.length - 1] = a; continue; }
        if (a.t <= last.t + 0.1) continue;
      }
      out.push(a);
    }
    return out.map((a) => {
      const o = { p: a.p, f: a.f, t: Math.round(a.t * 10) / 10 };
      if (a.k) o.k = a.k;
      if (a.li != null) o.li = a.li;
      return o;
    });
  }
  // 한 쪽 안에서 오선(줄)이 있는 세로 구간(쪽눈금 s 기준) — 검출한 줄들의 첫 줄 위 ~ 마지막 줄 아래
  function pageMusicSpan(p) {
    const ls = linesByPage[p] || [];
    if (ls.length) {
      const top = ls[0].topS, bot = ls[ls.length - 1].botS;
      return { top: top, bot: bot, len: Math.max(0.01, bot - top) };
    }
    const top = (p - 1) + Math.max(0, MUS_TOP_Y - PAGE_CROP[p][0]) / imgH(p);
    const bot = (p - 1) + Math.min(imgH(p), Math.max(1, (MUS_END_Y[p] || MUS_BOT_Y) - PAGE_CROP[p][0])) / imgH(p);
    return { top: top, bot: bot, len: Math.max(0.01, bot - top) };
  }
  /* 장단 하나의 기본 곡선(쪽눈금 s → 시각 t) knot 목록 — 줄 단위 배분.
     장단 길이(secStart~secEnd)를 그 장단에 속한 오선 줄들(403줄 실측)에 '오선 폭(x1-x0)' 비례로 나눈다.
     각 줄은 [그 줄 위(topS) → 다음 줄 위(topS)] 구간을 차지한다(줄 사이 빈 여백도 그 줄에 포함).
     진양 92줄 ≈ 11.6초/줄 · 중모리 103줄 ≈ 8.2초/줄 · 중중모리 100줄 ≈ 7.5초/줄 · 자진모리 108줄 ≈ 4.4초/줄. */
  function defaultSectionKnots(i) {
    const s0 = SECTION_S[i];
    const s1 = (i < 3 ? SECTION_S[i + 1] : END_S);
    const t0 = secStart[i], t1 = secEnd[i];
    const ls = linesInSection(i);
    const out = [{ s: s0, t: t0, kind: 'sec', i: i }];
    if (!ls.length) { out.push({ s: s1, t: t1, kind: 'end' }); return out; }
    let wsum = 0;
    for (const l of ls) wsum += l.weight;
    const D = Math.max(0.001, t1 - t0);
    let acc = 0;
    for (const l of ls) {
      out.push({ s: l.topS, t: t0 + D * acc / wsum, kind: 'line', li: l.idx });
      acc += l.weight;
    }
    out.push({ s: s1, t: t1, kind: 'end' });
    return out;
  }
  function tAlongKnots(knots, s) {      // knot 목록 위 선형 보간(기본 곡선 값)
    if (!knots.length) return 0;
    if (s <= knots[0].s) return knots[0].t;
    const last = knots[knots.length - 1];
    if (s >= last.s) return last.t;
    for (let k = 1; k < knots.length; k++) {
      if (s <= knots[k].s) {
        const a = knots[k - 1], b = knots[k];
        const f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
        return a.t + (b.t - a.t) * f;
      }
    }
    return last.t;
  }
  /* 곡선 만들기 — 장단마다 기본(줄 단위) 곡선을 깔고, 그 장단 안에 찍힌 앵커(자유 앵커·줄 탭 앵커)가
     있으면 앵커들을 고정점으로 두고 그 사이에서 기본 곡선의 모양(줄별 비율)을 선형으로 다시 늘였다 줄인다.
     앵커가 없으면 기본 곡선 그대로, 있으면 앵커 앞뒤가 자연스럽게 이어지고 줄 배분 모양도 유지된다. */
  function buildCurve(cleanedIn) {
    const cleaned = cleanedIn || cleanAnchors(secStart);
    const pts = [];
    for (let i = 0; i < 4; i++) {
      const s0 = SECTION_S[i];
      const s1 = (i < 3 ? SECTION_S[i + 1] : END_S);
      const def = defaultSectionKnots(i);
      const A = cleaned.filter((a) => anchorS(a) > s0 + 1e-6 && anchorS(a) < s1 - 1e-6)
        .map((a) => ({ s: anchorS(a), t: a.t, kind: 'anchor', a: a }))
        .sort((x, y) => x.s - y.s);
      if (!A.length) { for (const k of def) pts.push(k); continue; }
      const fixed = [{ s: s0, t: secStart[i] }, ...A.map((x) => ({ s: x.s, t: x.t })), { s: s1, t: secEnd[i] }];
      for (let j = 0; j < fixed.length - 1; j++) {
        const a = fixed[j], b = fixed[j + 1];
        const ta = tAlongKnots(def, a.s), tb = tAlongKnots(def, b.s);
        const dspan = (tb - ta) || 1e-9;
        if (j === 0) pts.push({ s: a.s, t: a.t, kind: 'sec', i: i });
        else pts.push({ s: a.s, t: a.t, kind: 'anchor', a: A[j - 1].a });
        for (const d of def) {
          if (d.s > a.s + 1e-6 && d.s < b.s - 1e-6) {
            const tt = a.t + ((d.t - ta) / dspan) * (b.t - a.t);
            pts.push({ s: d.s, t: tt, kind: d.kind === 'line' ? 'line' : d.kind, li: d.li });
          }
        }
        if (j === fixed.length - 2) pts.push({ s: b.s, t: b.t, kind: 'end' });
        else pts.push({ s: b.s, t: b.t, kind: 'anchor', a: A[j].a });
      }
    }
    pts.sort((a, b) => a.s - b.s || a.t - b.t);
    const dedup = [];
    for (const p of pts) {
      if (dedup.length && Math.abs(dedup[dedup.length - 1].s - p.s) < 1e-6) dedup[dedup.length - 1] = p;
      else dedup.push(p);
    }
    /* 장단 경계 매끄러운 전환 — 내부 장단 경계(8·17·26쪽 위, s=8·17·26)의 'sec'/'end' knot 을 뺀다.
       기본 곡선은 장단 끝 knot(s=8, t=secEnd)과 다음 장단 첫 줄 knot(s=8.109, t=secStart)을 같은 시각에
       두기 때문에, 경계를 지나는 순간 스크롤 목표가 페이지 위 여백 약 0.1쪽(390px에서 60px · 1280px에서 181px)만큼
       한 번에 뛰었다. 그 knot 을 빼면 마지막 줄 knot → 다음 장단 첫 줄 knot 이 빈 여백을 지나며
       같은 시간 동안 연속으로 늘어나 목표 위치가 끊기지 않는다. 줄 시작 시각(LINES[].tStart)은
       첫 줄 knot 의 시각(=secStart) 그대로라 장단 경계 시각은 바뀌지 않는다. */
    const BOUND_S = SECTION_S.slice(1);
    curve = dedup.filter((p) => {
      if (p.s <= 1e-6 || p.s >= END_S - 1e-6) return true;
      const atBoundary = BOUND_S.some((b) => Math.abs(p.s - b) < 1e-6);
      return !(atBoundary && (p.kind === 'sec' || p.kind === 'end'));
    });
  }
  /* 줄 간격 무너짐 검사 — 앵커가 잘못 찍히면(예: 탭 싱크에서 한 줄 어긋나게 찍힘) 그 구간 줄들이
     0.4초 간격으로 뭉개져 "1·2번째 줄을 눌러도 3번째 줄로 간다"가 된다(2026-12-23 사고).
     기본 줄 간격의 35% 미만으로 줄어든 줄이 있으면 그 앞 줄 index 를 돌려준다. */
  const LINE_MIN_RATIO = 0.35;
  function defaultLineStarts() {
    const out = new Array(LINES.length);
    for (let i = 0; i < 4; i++) {
      const def = defaultSectionKnots(i);
      for (const l of linesInSection(i)) out[l.idx] = tAlongKnots(def, l.topS);
    }
    return out;
  }
  function findCollapsedLine(cleaned) {
    buildCurve(cleaned);
    const base = defaultLineStarts();
    for (let i = 0; i + 1 < LINES.length; i++) {
      const d = tAtS(LINES[i + 1].topS) - tAtS(LINES[i].topS);
      const dd = base[i + 1] - base[i];
      if (dd > 0.5 && d < dd * LINE_MIN_RATIO) return i;
    }
    return -1;
  }
  /* 저장된 탭 싱크 앵커 중 줄 간격을 무너뜨리는 것을 찾아 지운다. 무너지는 줄 i 를 만나면
     그 줄 시작에 찍힌 탭 앵커(너무 늦게 찍힘) 또는 그 뒤에 오는 가장 가까운 탭 앵커(그 앞 줄들을
     한꺼번에 압축시킴)를 지운다. 예전 자유 앵커({p,f,t} · 줄 탭 앵커가 아닌 것)는 건드리지 않는다. */
  function sanitizeStoredAnchors() {
    if (!syncStore.anchors.length || !LINES.length) return 0;
    buildTimeline();
    let cur = cleanAnchors(secStart);
    let removed = 0;
    for (let pass = 0; pass < 64; pass++) {
      const bad = findCollapsedLine(cur);
      if (bad < 0) break;
      const s0 = LINES[bad].topS;
      const si = SECTIONS.indexOf(sectionOfPage(LINES[bad].page));
      const secEndS = (si >= 0 && si < 3) ? SECTION_S[si + 1] : END_S;
      let ki = -1;
      for (let k = 0; k < cur.length; k++) {
        if (cur[k].k === 'tap' && Math.abs(anchorS(cur[k]) - s0) < 0.02) { ki = k; break; }
      }
      if (ki < 0) {
        for (let k = 0; k < cur.length; k++) {
          if (cur[k].k !== 'tap') continue;
          const s = anchorS(cur[k]);
          if (s > s0 + 0.02 && s < secEndS) { ki = k; break; }
        }
      }
      if (ki < 0) break;
      cur = cur.filter((_, k) => k !== ki); removed++;
    }
    buildCurve();
    if (!removed) return 0;
    syncStore.anchors = cur.map((a) => {
      const o = { p: a.p, f: a.f, t: a.t };
      if (a.k) o.k = a.k;
      if (a.li != null) o.li = a.li;
      return o;
    });
    saveSync();
    return removed;
  }
  function tAtS(s) {
    s = clamp(Number(s) || 0, 0, END_S);
    if (!curve.length) return 0;
    if (s <= curve[0].s) return curve[0].t;
    const last = curve[curve.length - 1];
    if (s >= last.s) return last.t;
    let lo = 0, hi = curve.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (curve[mid].s <= s) lo = mid; else hi = mid;
    }
    const a = curve[lo], b = curve[lo + 1];
    const f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0;
    return a.t + (b.t - a.t) * f;
  }
  function sAtTime(t) {
    t = clamp(Number(t) || 0, 0, TotalDur());
    if (!curve.length) return 0;
    if (t <= curve[0].t) return curve[0].s;
    const last = curve[curve.length - 1];
    if (t >= last.t) return last.s;
    let lo = 0, hi = curve.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (curve[mid].t <= t) lo = mid; else hi = mid;
    }
    const a = curve[lo], b = curve[lo + 1];
    const f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    return a.s + (b.s - a.s) * f;
  }
  function TotalDur() { return SRC_DUR; }

  // 그 쪽의 연주 시간 = 그 쪽의 쪽눈금 1칸에 해당하는 시간
  function pageTimeSec(p) {
    p = clamp(p, 1, PAGES);
    return Math.max(0.1, tAtS(p) - tAtS(p - 1));
  }

  let curPage = 1;
  let curSec = SECTIONS[0];
  let followPage = true;
  let smoothOn = true;             // 부드러운 연속 스크롤(백대웅 채보와 같은 '↕ 부드럽게' 토글)
  let loopOn = false;              // 줄(장단) 구간 반복 중
  let loopRange = null;            // {a, b} 반복할 줄 index (a<=b, LINES 전역 index)
  let loopPickA = -1;              // 시작 줄(A)만 고른 상태의 줄 index — 다음 ↻ 탭이 끝 줄(B)
  const LOOP_LEAD = 0.02;          // 끝 줄 끝 시각보다 이만큼(초) 앞에서 시작 줄로 되돌린다
  let loopDockH = 0;               // 도크 높이 변화 감지(배지 글자가 길어져 줄이 늘어날 때 레이아웃 재계산)

  // ---------- 메트로놈 ----------
  const M = {
    ctx: null, gain: null, on: false, timer: null,
    sec: SECTIONS[0], bpm: 40, sub: false, vol: 0.6,
    nextTime: 0, beatIdx: 0, dots: []
  };

  function audioContext() {
    if (M.ctx) return M.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    M.ctx = new AC();
    M.gain = M.ctx.createGain();
    M.gain.gain.value = M.vol;
    M.gain.connect(M.ctx.destination);
    return M.ctx;
  }

  function click(when, accent) {
    const ctx = M.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = accent === 2 ? 'triangle' : 'sine';
    o.frequency.value = accent === 2 ? 1568 : accent === 1 ? 1180 : 940;
    const peak = accent === 2 ? 0.6 : accent === 1 ? 0.34 : 0.17;
    const len = accent === 2 ? 0.055 : 0.038;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    o.connect(g).connect(M.gain);
    o.start(when);
    o.stop(when + len + 0.02);
  }

  function beatLen() { return 60 / Math.max(20, M.bpm); }   // bpm 은 점4분음표(♩.) 기준
  function totalSteps() { return M.sec.beats * (M.sub ? M.sec.sub : 1); }
  function stepLen() { return beatLen() / (M.sub ? M.sec.sub : 1); }

  function schedule() {
    if (!M.on) return;
    const horizon = M.ctx.currentTime + 0.18;
    while (M.nextTime < horizon) {
      const step = M.beatIdx % totalSteps();
      const per = M.sub ? M.sec.sub : 1;
      const isBeat = step % per === 0;
      const beatNo = Math.floor(step / per);
      const accent = isBeat ? (beatNo === 0 ? 2 : 1) : 0;
      click(Math.max(M.ctx.currentTime + 0.002, M.nextTime), accent);
      const at = M.nextTime;
      const dotIdx = M.sub ? step : beatNo;
      const delay = Math.max(0, (at - M.ctx.currentTime) * 1000);
      setTimeout(() => paintDots(dotIdx), delay);
      M.beatIdx++;
      M.nextTime += stepLen();
    }
  }

  function buildDots() {
    const wrap = $('#beats');
    M.dots = [];
    if (!wrap) return;            // 메트로놈 줄이 UI에서 빠진 화면 — 박자 점 없이도 동작
    wrap.innerHTML = '';
    const per = M.sub ? M.sec.sub : 1;
    for (let b = 0; b < M.sec.beats; b++) {
      for (let k = 0; k < per; k++) {
        const i = document.createElement('i');
        if (k > 0) i.className = 'sub';
        wrap.appendChild(i);
        M.dots.push(i);
      }
    }
  }

  function paintDots(idx) {
    if (!M.dots.length) return;
    M.dots.forEach((d) => d.classList.remove('on'));
    const per = M.sub ? M.sec.sub : 1;
    for (let b = 0; b < M.sec.beats; b++) {
      if (idx >= b * per && idx < b * per + per) {
        const d = M.dots[b * per];
        d.classList.add('on');
        if (b === 0) d.classList.add('strong');
        break;
      }
    }
  }

  async function metroStart() {
    audioContext();
    if (M.ctx.state === 'suspended') await M.ctx.resume();
    M.on = true;
    M.beatIdx = 0;
    M.nextTime = M.ctx.currentTime + 0.12;
    M.timer = setInterval(schedule, 25);
    schedule();
    if (window.ScreenWake) window.ScreenWake.hold('metro', true);   // 메트로놈에 맞춰 연주하는 동안 화면 유지
    const btn = $('#btnMetro');
    if (btn) {
      btn.classList.add('on');
      btn.setAttribute('aria-pressed', 'true');
    }
  }

  function metroStop() {
    M.on = false;
    if (M.timer) { clearInterval(M.timer); M.timer = null; }
    if (window.ScreenWake) window.ScreenWake.hold('metro', false);
    M.dots.forEach((d) => d.classList.remove('on', 'strong'));
    const btn = $('#btnMetro');
    if (btn) {
      btn.classList.remove('on');
      btn.setAttribute('aria-pressed', 'false');
    }
  }

  function tempoLabel() {
    const q = Math.round(M.bpm * 1.5);
    return M.sec.unit + '=' + M.bpm + ' · ♩=' + q;
  }

  function setTempo(bpm, remember) {
    M.bpm = clamp(Math.round(bpm), 20, 180);
    const mb = $('#metroBpm');
    if (mb) mb.value = M.bpm;
    const mo = $('#metroBpmOut');
    if (mo) mo.textContent = tempoLabel();
    if (remember) M.sec.bpmUser = M.bpm;
  }

  function paintMeter() {
    const m = $('#curMeter');
    if (m) m.textContent = curSec.meter;
    const s = $('#curSec');
    if (s) s.textContent = curSec.name + ' · ' + SEC_META[curSec.name].tempo;
  }

  function applySection(sec, jump) {
    curSec = sec;
    M.sec = sec;
    buildDots();
    setTempo(sec.bpmUser || sec.bpm);
    $$('#stageChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
    const sel = $('#secAll');
    if (sel) sel.value = String(sec.page);
    paintMeter();
    paintSpeed();
    if (jump) scrollToPage(sec.page);
  }

  // ---------- 전체화면 / 스크롤 컨테이너 ----------
  /* 백대웅 채보(isaenggang-sanjo)와 같은 방식: body.fs-score 를 붙이면 #score 가
     화면 전체를 채우는 스크롤 상자가 되고, 좌상단 ▶ 스크롤 시작 / 우상단 ✕ 전체화면 나가기가
     화면에 고정된다. 브라우저 Fullscreen API 는 함께 시도하되 실패해도 CSS 전체화면으로 동작한다. */
  const scoreEl = document.getElementById('score');
  const bodyEl = document.body;
  const isFs = () => bodyEl.classList.contains('fs-score');
  function scEl() { return isFs() ? scoreEl : null; }
  function scTop() { const s = scEl(); return s ? s.scrollTop : (window.scrollY || window.pageYOffset || 0); }
  function scViewTop() { const s = scEl(); return s ? s.getBoundingClientRect().top : 0; }
  function scHeight() { const s = scEl(); return s ? s.clientHeight : window.innerHeight; }
  function scMax() {
    const s = scEl();
    return s ? Math.max(0, s.scrollHeight - s.clientHeight)
             : Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }
  function scrollToY(y, smooth) {
    const t = Math.max(0, y);
    const s = scEl();
    const behavior = smooth ? 'smooth' : 'auto';
    if (s) s.scrollTo({ top: t, behavior: behavior });
    else window.scrollTo({ top: t, behavior: behavior });
  }
  function posOf(el) {
    return el.getBoundingClientRect().top - scViewTop() + scTop();
  }
  function headHeight() {
    if (isFs()) return 0;
    const top = $('.top');
    return top ? top.offsetHeight : 0;
  }

  /* 판(싱크·메트로놈)을 열고 닫아 악보가 위아래로 밀리면, 그 위치 변화를 '손으로 민 스크롤'로
     오인해 음원을 엉뚱한 곳으로 옮기는 수가 있다. 레이아웃을 우리가 바꿨을 때는 그 사실을 알려
     다시 기준을 잡고, 잠깐 수동 스크롤 감지를 쉰다. */
  function reanchorLayout() {
    syncHeights();
    measure();
    smoothY = null;
    holdDrive = false;
    ignoreManualUntil = now() + 900;
    expectedScroll = scTop();
    paintSpeed();
  }

  // ---------- 쪽별 화면 높이 · 시각 표 ----------
  const pageTop = new Map();     // 쪽 → 문서 좌표
  const pageSpan = new Map();    // 쪽 → 다음 쪽까지의 화면 픽셀 길이
  const K_READ = 0.40;           // 읽기선을 뷰포트 위에서 40% 자리에 둔다 — 읽기선 유지 스크롤
  const pageStart = [];          // 1..PAGES+1 — 그 쪽이 시작하는 시각(초, 누적)
  const anchor = [];             // 1..PAGES+1 — 그 쪽 위쪽이 놓이는 스크롤 좌표 (참고용)
  let totalTime = SRC_DUR;       // 전체 연주 시간(1.00× 기준) — 음원 길이와 같다
  let bandH = 600;               // 악보가 실제로 보이는 세로 길이(헤더·메트로놈 판 아래)

  function measure() {
    for (let p = 1; p <= PAGES; p++) {
      const el = document.getElementById('p' + p);
      if (!el) continue;
      const top = posOf(el);
      pageTop.set(p, top);
      const next = document.getElementById('p' + (p + 1));
      pageSpan.set(p, Math.max(1, (next ? posOf(next) : top + el.getBoundingClientRect().height) - top));
    }
    measureBand();
    sizeTail();
    buildTable();
    // 화면 폭·전체화면·도크 높이가 바뀌면 hold 자리도 새 좌표로 다시 잡는다
    if (holdOn) holdY = clamp(scrollYAtS(holdUntilS), 0, scMax());
  }
  function measureBand() {
    const head = headHeight();
    if (isFs()) { bandH = Math.max(120, scHeight() - head); return; }
    const dock = $('#dock');
    bandH = Math.max(120, scHeight() - head - (dock ? dock.offsetHeight : 0));
  }
  /* 읽기선(연주 중인 줄이 머무는 자리) — 뷰포트 위에서 40% (35~45% 범위).
     헤더·도크를 뺀 보이는 악보 띠(bandH) 밖으로 나가지 않게 안쪽에서 자른다.
     전체화면에서는 뷰포트가 곧 #score 라서 40% 가 그대로 쓰이고, 일반 화면에서는
     390px 폰처럼 도크가 커도 헤더 아래·도크 위의 보이는 띠 안에 들어온다. */
  function readLineY() {
    const vh = scHeight();
    const head = headHeight();
    const band = Math.max(120, bandH);
    const want = vh * K_READ;
    const lo = head + Math.min(64, band * 0.2);
    const hi = head + Math.max(band - 64, band * 0.8);
    return Math.round(clamp(want, lo, hi));
  }
  // 중앙 유지 스크롤에서는 마지막 쪽이 끝날 때 그 쪽 아래가 화면(도크 위) 아래에 닿으면 된다.
  // 그래서 악보 아래에 따로 빈 자리를 두지 않는다(예전에는 끝줄이 읽기선까지 올라오도록 47%만큼 비워 두었다).
  function sizeTail() {
    const tail = document.getElementById('tail');
    if (!tail) return;
    if (tail.style.height !== '0px') tail.style.height = '0px';
  }
  // 장단 경계 + 사용자가 찍은 앵커로 시간↔쪽눈금 곡선을 만들고, 쪽별 시작 시각 표를 다시 채운다
  function buildTable() {
    buildTimeline();
    buildCurve();
    for (let i = 0; i < LINES.length; i++) {
      const l = LINES[i];
      l.tStart = tAtS(l.topS);
      l.tEnd = (i + 1 < LINES.length) ? tAtS(LINES[i + 1].topS) : SRC_DUR;
    }
    for (let p = 1; p <= PAGES; p++) pageStart[p] = tAtS(p - 1);
    pageStart[PAGES + 1] = SRC_DUR;
    totalTime = SRC_DUR;
    const K = readLineY();
    for (let p = 1; p <= PAGES; p++) anchor[p] = (pageTop.get(p) || 0) - K;
    anchor[PAGES + 1] = anchor[PAGES] + (pageSpan.get(PAGES) || 0);
  }

  // ---------- 현재 줄 하이라이트 · 줄 터치 점프 (베타 핵심 1·2) ----------
  let curLine = -1;
  let curLineEl = null;
  function setCurLine(li, opts) {
    li = Math.round(Number(li));
    if (!(li >= 0 && li < LINES.length)) return;
    if (li === curLine && curLineEl === LINES[li].el) return;
    if (curLineEl) curLineEl.classList.remove('on');
    curLine = li;
    curLineEl = LINES[li].el || null;
    if (curLineEl) curLineEl.classList.add('on');
    paintTapInfo();
    if (opts && opts.announce) {
      const l = LINES[li];
      toast('지금 줄 · ' + l.page + '쪽 ' + l.no + '번째 줄');
    }
  }
  function lineAtTime(t) { return lineIndexAtTime(t); }
  function lineAtReadLine() { return lineIndexAtS(sAtScrollY(scTop()).s); }
  function lineLabel(li) {
    const l = LINES[li];
    return l ? (l.page + '쪽 ' + l.no + '번째 줄') : '';
  }
  /* 줄 터치·클릭 → 그 줄 시작 시각으로 점프해 바로 재생(일시정지 상태여도 재생 시작).
     음원 모드면 음원을 그 시각으로 옮기고 재생, 악보만 모드면 타이머를 그 시각부터 돌린다. */
  function jumpToLine(li, opts) {
    const l = LINES[clamp(Math.round(Number(li) || 0), 0, Math.max(0, LINES.length - 1))];
    if (!l) return null;
    /* 반복 구간 밖의 줄을 누르면 그 줄부터 새로 재생하고 반복은 해제한다(구간 안의 줄이면 반복 유지) */
    let loopCleared = false;
    if (loopOn && loopRange && (l.idx < loopRange.a || l.idx > loopRange.b)) {
      loopOn = false; loopRange = null; loopPickA = -1; loopCleared = true; paintLoop();
    }
    measure();
    const t = clamp(l.tStart, 0, totalTime);
    autoT = t;
    autoSec = sectionOfPage(l.page);
    const y = scrollYAtS(l.topS);
    ignoreManualUntil = now() + 600;
    smoothY = y;
    setScroll(y);
    armHoldAt(y);
    setCurPage(l.page, true);
    setCurLine(l.idx);
    const shouldPlay = !(opts && opts.play === false);
    if (au.ready && au.linked && !au.error) {
      seekAudio(t);
      if (shouldPlay) {
        if (audioPlayingNow()) { /* 계속 재생 중 — 위치만 옮김 */ }
        else playAudio();
      }
    } else if (shouldPlay) {
      if (!autoOn) { autoStart(); }
      else { autoLast = 0; smoothY = scTop(); }
    }
    /* 탭 싱크 중에 줄을 누르면 그 줄이 '찍을 줄'이 된다 — 누른 줄은 지금 시작되므로,
       이어서 [줄 시작 찍기]를 누르면 그 줄의 시작 시각이 기록된다(다음 줄로 넘기지 않는다). */
    if (tapSyncOn) { tapNext = clamp(l.idx, 0, Math.max(0, LINES.length - 1)); paintTapInfo(); }
    paintClock(); paintTransport(); paintTapInfo();
    toast(lineLabel(l.idx) + ' · ' + fmtClockLong(t) + (shouldPlay ? '부터 재생' : '로 이동') + (loopCleared ? ' · 반복 해제' : ''));
    return l;
  }
  // 쪽 높이 ÷ 그 쪽의 연주 시간 = 기본 px/sec (화면 폭이 달라져도 시간은 같다)
  function pagePxPerSec(p) {
    return (pageSpan.get(p) || 1) / pageTimeSec(p);
  }
  function pageAtPos(y) {
    let cur = 1;
    for (let p = 1; p <= PAGES; p++) {
      const t = pageTop.get(p);
      if (t !== undefined && y + 2 >= t) cur = p;
      else break;
    }
    return cur;
  }

  // 배속 (0.60 ~ 1.40×) — 백대웅 채보와 같은 '속도' 조작 바·범위를 쓴다
  const RATE_KEY = 'sanjo.autoRate';
  const RATE_MIN = 0.6, RATE_MAX = 1.4, RATE_STEP = 0.05, RATE_BTN = 0.1;
  let rate = 1;
  try {
    const saved = parseFloat(localStorage.getItem(RATE_KEY));
    if (isFinite(saved)) rate = clamp(saved, RATE_MIN, RATE_MAX);
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  function fmtRate() { return rate.toFixed(2) + '×'; }
  function fmtClock(sec) {                    // '2분 14초'
    const s = Math.round(sec);
    if (s < 90) return s + '초';
    return Math.floor(s / 60) + '분 ' + (s % 60) + '초';
  }
  function fmtClockLong(sec) {                // '12:34'
    const s = Math.max(0, Math.round(sec));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  function round1(v) { return Math.round(v * 10) / 10; }

  function applyRate() {
    if (!au.el || !au.ready) return;
    try {
      au.el.playbackRate = rate;
      if ('preservesPitch' in au.el) au.el.preservesPitch = true;
      else if ('webkitPreservesPitch' in au.el) au.el.webkitPreservesPitch = true;
    } catch (e) { /* 무시 */ }
  }
  function setSourceDuration(d) {
    if (!(isFinite(d) && d > 60)) return;
    if (Math.abs(d - SRC_DUR) < 0.05) return;
    SRC_DUR = d;
    measure();
    paintSpeed();
    paintSync();
    paintClock();
    paintSyncHint();
  }

  // ---------- 실제 음원 재생 / 정지 / 탐색 ----------
  function seekAudio(t) {
    if (!au.el || !au.ready) return;
    const target = clamp(Number(t) || 0, 0, Math.max(0, SRC_DUR - 0.05));
    try {
      if (Math.abs((au.el.currentTime || 0) - target) > 0.03) au.el.currentTime = target;
    } catch (e) { /* 무시 */ }
  }
  function playAudio() {
    if (!audioActive()) return;
    const go = () => {
      if (!audioActive()) return;
      const t = clamp(autoT, 0, totalTime);
      if (Math.abs((au.el.currentTime || 0) - t) > 1.5) seekAudio(t);
      armHoldForPlay();                     // 재생 위치가 읽기선에 닿기 전까지는 화면을 그대로 둔다
      au.wantPlay = true;
      let pr = null;
      try { pr = au.el.play(); } catch (e) { pr = null; au.wantPlay = false; }
      if (pr && pr.catch) {
        pr.catch(() => {
          au.wantPlay = false;
          paintTransport();
          toast('음원을 재생할 수 없습니다 · 다시 눌러 주세요');
        });
      }
      au.lastFrame = 0;
      audioAgain();
      paintTransport();
    };
    // 피치 시프터 그래프를 준비(한 번만)하고 AudioContext 를 깨운 뒤 재생한다
    if (!graphTried) resumeAudio().then(go, go);
    else {
      if (audioCtx && audioCtx.state === 'suspended') { try { audioCtx.resume(); } catch (e) { /* 무시 */ } }
      go();
    }
  }
  function pauseAudio() {
    au.wantPlay = false;
    if (au.el && !au.el.paused) { try { au.el.pause(); } catch (e) { /* 무시 */ } }
    if (au.raf) { cancelAnimationFrame(au.raf); au.raf = 0; }
    paintTransport(); paintClock();
  }
  function onAudioMeta() {
    if (!au.el) return;
    const first = !au.ready;
    const d = au.el.duration;
    if (isFinite(d) && d > 60) setSourceDuration(d);
    au.ready = true;
    au.error = null;
    applyRate();
    if (first && au.linked) seekAudio(autoT);
    paintTransport(); paintSpeed(); paintClock(); paintSyncHint();
  }
  function bindAudio() {
    au.el = $('#realAudio');
    if (!au.el) return;
    au.el.addEventListener('loadedmetadata', onAudioMeta);
    au.el.addEventListener('durationchange', onAudioMeta);
    au.el.addEventListener('play', () => {
      au.wantPlay = true; au.lastFrame = 0; paintTransport(); audioAgain();
      if (window.ScreenWake) window.ScreenWake.hold('audio', true);   // 들으며 연주하는 동안 화면 유지
    });
    au.el.addEventListener('playing', () => { au.wantPlay = true; paintTransport(); });
    au.el.addEventListener('pause', () => {
      au.wantPlay = false;
      if (au.raf) { cancelAnimationFrame(au.raf); au.raf = 0; }
      paintTransport(); paintClock();
      if (window.ScreenWake) window.ScreenWake.hold('audio', false);
    });
    au.el.addEventListener('ended', () => {
      if (loopOn && loopRange) {
        const lb = loopBoundsT();
        if (lb && lb.end >= totalTime - 0.25) {   // 마지막 줄까지 반복 — 끝나면 바로 시작 줄로 되돌아 이어 재생
          autoT = lb.start;
          gotoLoopStart(lb);
          resetShift();
          playAudio();
          return;
        }
      }
      au.wantPlay = false; autoT = totalTime;
      if (au.raf) { cancelAnimationFrame(au.raf); au.raf = 0; }
      paintTransport(); paintClock();
      if (window.ScreenWake) window.ScreenWake.hold('audio', false);
      toast('음원이 끝났습니다');
    });
    au.el.addEventListener('seeked', () => {
      if (!audioPlayingNow()) { autoT = clamp(au.el.currentTime || 0, 0, totalTime); }
      paintClock(); paintSyncHint();
    });
    au.el.addEventListener('error', () => {
      if (!au.el || !au.el.src) return;
      au.error = au.error || 'media'; au.ready = false;
      paintTransport(); paintClock();
      toast('음원을 재생할 수 없습니다');
    });
  }

  // ---------- 음정(키) 조절 — 반음(−1/＋1)과 10센트(−10¢/＋10¢) 버튼식 조절 ----------
  /* 개인 음원(<audio id="realAudio">)을 AudioContext 그래프로 감싸고, 그 사이에 WSOLA 피치 시프터
     (assets/pitchshift.js — AudioWorklet, 안 되면 ScriptProcessor 폴백)를 끼운다.
     · 음정은 반음 버튼(−1 / ＋1)과 미세 버튼(−10¢ / ＋10¢)으로 −2 ~ +2 반음(−200¢ ~ +200¢) 안에서 조절
     · 비율은 2^(센트/1200) — 연속값이라 10센트 단위도 그대로 시프터로 전달된다
     · 재생 속도는 <audio>.playbackRate 가 맡고(브라우저가 음높이를 보존) 시프터와 서로 간섭하지 않는다
     · 설정값은 localStorage 에 '반음' 단위 문자열(예: "1.3")로 저장 — 안정 버전과 같은 칸을 쓰되
       안정 버전(정수 반올림)에서도 읽히도록 소수 둘째 자리까지 쓴다 */
  const PITCH_KEY = 'sanjo.yonggu.pitch';
  const PITCH_MIN = -2, PITCH_MAX = 2;                       // 반음 (안정 버전과 같은 범위)
  const PITCH_C_MIN = PITCH_MIN * 100, PITCH_C_MAX = PITCH_MAX * 100;   // 센트
  const PITCH_SEMI_STEP = 100, PITCH_FINE_STEP = 10;        // 반음 버튼 100¢ · 미세 버튼 10¢
  let pitchCents = 0;
  let audioCtx = null, mediaSrc = null, shiftNode = null, shiftKind = '', graphTried = false;
  let shiftBroken = false, shiftFailMsg = '';
  try {
    const sv = parseFloat(localStorage.getItem(PITCH_KEY));
    if (isFinite(sv)) pitchCents = clamp(Math.round(sv * 100), PITCH_C_MIN, PITCH_C_MAX);
  } catch (e) { /* 저장소를 못 쓰면 0 */ }

  function pitchSemis() { return pitchCents / 100; }
  function pitchRatio() { return Math.round(Math.pow(2, pitchCents / 1200) * 1e5) / 1e5; }
  function pitchLabel(c) {
    c = Math.round(Number(c) || 0);
    if (!c) return '0 반음 0¢';
    const neg = c < 0, a = Math.abs(c);
    const semi = Math.floor(a / 100), cent = a % 100;
    const semiPart = (neg && semi ? '−' : (semi ? '+' : '')) + semi + ' 반음';
    const centPart = cent ? (' ' + (neg ? '−' : '+') + cent + '¢') : ' 0¢';
    return semiPart + centPart;
  }
  function applyShiftRatio() {
    const r = pitchRatio();
    if (shiftKind === 'worklet' && shiftNode) {
      try { shiftNode.port.postMessage({ ratio: r }); } catch (e) { /* 무시 */ }
    } else if (shiftKind === 'script' && shiftNode && shiftNode.core) {
      try { shiftNode.core.setRatio(r); } catch (e) { /* 무시 */ }
    }
  }
  function resetShift() {
    if (shiftKind === 'worklet' && shiftNode) {
      try { shiftNode.port.postMessage({ reset: true }); } catch (e) { /* 무시 */ }
    } else if (shiftKind === 'script' && shiftNode && shiftNode.core) {
      try { shiftNode.core.reset(shiftNode.core.aTarget); } catch (e) { /* 무시 */ }
    }
  }
  // 개인 음원을 오디오 그래프로 감싸고 피치 시프터를 끼운다(한 번만)
  async function ensureAudioGraph() {
    if (graphTried) return audioCtx;
    graphTried = true;
    const el = au.el || $('#realAudio');
    if (!el) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { shiftFail('이 브라우저는 음정 조절을 지원하지 않습니다 · 원음 그대로 재생됩니다'); return null; }
    try {
      audioCtx = new AC();
      mediaSrc = audioCtx.createMediaElementSource(el);
    } catch (e) {
      audioCtx = null; mediaSrc = null; shiftFail(); return null;
    }
    try {
      await audioCtx.audioWorklet.addModule('assets/pitchshift.js?v=1');
      shiftNode = new AudioWorkletNode(audioCtx, 'pitch-shift', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { frame: 1024 }
      });
      shiftKind = 'worklet';
    } catch (e) {
      try {
        shiftNode = window.PitchShift.createFallback(audioCtx, pitchRatio(), 4096);
        shiftKind = 'script';
      } catch (e2) { shiftNode = null; shiftKind = ''; }
    }
    if (shiftNode) {
      try { mediaSrc.connect(shiftNode); shiftNode.connect(audioCtx.destination); }
      catch (e) { shiftNode = null; shiftKind = ''; }
    }
    if (!shiftNode) {
      try { mediaSrc.connect(audioCtx.destination); } catch (e) { /* 무시 */ }
      shiftFail('음정 조절을 켜지 못했습니다 · 원음 그대로 재생됩니다');
    }
    applyShiftRatio();
    paintPitch();
    return audioCtx;
  }
  function shiftFail(msg) {
    shiftBroken = true;
    shiftFailMsg = msg || '음정 조절을 켜지 못했습니다(원음 그대로 재생)';
    paintPitch();
  }
  async function resumeAudio() {
    const ctx = await ensureAudioGraph();
    if (!ctx) return;
    if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) { /* 무시 */ } }
  }
  function paintPitch() {
    const out = $('#pitchOut');
    if (out) {
      out.textContent = pitchLabel(pitchCents);
      out.title = '원음 기준 ' + pitchLabel(pitchCents) + ' (' + (pitchCents > 0 ? '+' : '') + pitchCents + '¢)';
    }
    const bd = $('#btnPitchDown'), bu = $('#btnPitchUp'), br = $('#btnPitchReset');
    const fd = $('#btnPitchFineDown'), fu = $('#btnPitchFineUp');
    if (shiftBroken) {
      [bd, bu, fd, fu, br].forEach((b) => { if (b) b.disabled = true; });
    } else {
      if (bd) bd.disabled = pitchCents <= PITCH_C_MIN;
      if (bu) bu.disabled = pitchCents >= PITCH_C_MAX;
      if (fd) fd.disabled = pitchCents <= PITCH_C_MIN;
      if (fu) fu.disabled = pitchCents >= PITCH_C_MAX;
      if (br) { br.disabled = pitchCents === 0; br.classList.toggle('on', pitchCents !== 0); }
    }
    const hint = $('#pitchHint');
    if (hint) {
      if (shiftBroken) hint.textContent = shiftFailMsg;
      else if (shiftKind) hint.textContent = pitchCents ? ('음원 ' + pitchLabel(pitchCents)) : '±2반음 · 10¢씩';
    }
  }
  function setPitchCents(c, opts) {
    const n = clamp(Math.round(Number(c) || 0), PITCH_C_MIN, PITCH_C_MAX);
    const changed = n !== pitchCents;
    pitchCents = n;
    try { localStorage.setItem(PITCH_KEY, String(Math.round(pitchCents) / 100)); } catch (e) { /* 무시 */ }
    paintPitch();
    applyShiftRatio();
    if (changed && opts && opts.announce) {
      toast(pitchCents === 0 ? '음정 0 반음 0¢ · 원음대로'
        : ('음정 ' + pitchLabel(pitchCents) + (audioActive() ? '' : ' · 🎧 개인 음원 재생에 적용')));
    }
  }
  function setPitch(v, opts) { setPitchCents(Math.round((Number(v) || 0) * 100), opts); }
  function nudgePitch(dc, opts) { setPitchCents(pitchCents + (Number(dc) || 0), opts); }
  /* 시프터(AudioWorklet)가 지금 받아들인 비율(aTarget)을 진단용으로 읽어 온다 */
  function probeShift() {
    const req = pitchRatio();
    if (shiftKind === 'worklet' && shiftNode && shiftNode.port) {
      return new Promise((resolve) => {
        const to = setTimeout(() => resolve({ ok: false, kind: 'worklet', timeout: true, requestedRatio: req }), 800);
        shiftNode.port.onmessage = (e) => {
          clearTimeout(to); shiftNode.port.onmessage = null;
          resolve(Object.assign({ kind: 'worklet', requestedRatio: req }, (e && e.data) || {}));
        };
        try { shiftNode.port.postMessage({ probe: true }); } catch (x) { clearTimeout(to); resolve({ ok: false, kind: 'worklet', requestedRatio: req }); }
      });
    }
    if (shiftKind === 'script' && shiftNode && shiftNode.core) {
      const core = shiftNode.core;
      return Promise.resolve({ ok: true, kind: 'script', a: core.a, aTarget: core.aTarget, requestedRatio: req, delay: core.delay, underruns: core.underruns });
    }
    return Promise.resolve({ ok: false, kind: shiftKind || 'none', requestedRatio: req });
  }

  // ---------- 상태 표시 ----------
  function syncFsPlay() {
    const f = $('#fsPlay');
    if (!f) return;
    const on = drivePlaying();
    f.textContent = on ? '⏸ 정지' : '▶ 스크롤 시작';
    f.setAttribute('aria-pressed', on ? 'true' : 'false');
    f.setAttribute('aria-label', on ? '재생·스크롤 정지' : '재생·스크롤 시작');
    f.classList.toggle('on', on);
  }

  function paintTransport() {
    const active = audioActive();
    const playing = active ? audioPlayingNow() : autoOn;
    const b = $('#btnPlay');
    if (b) { b.textContent = playing ? '재생 중' : '재생'; b.disabled = playing; }
    const p = $('#btnPause');
    if (p) p.disabled = !playing;
    const sm = $('#btnSmooth');
    if (sm) {
      sm.classList.toggle('on', smoothOn);
      sm.setAttribute('aria-pressed', String(smoothOn));
      sm.title = smoothOn
        ? '켜짐 — 재생하는 동안 악보가 시간에 맞춰 천천히 이어서 올라갑니다'
        : '꺼짐 — 다음 줄로 옮겨 갑니다';
    }
    syncFsPlay();
    // 소리 칩 — 🎧 개인 음원 / 🔇 악보만
    const realOn = !!(hasKey() && au.linked && !au.error);
    const sr = $('#srcReal');
    if (sr) {
      sr.classList.toggle('on', realOn);
      sr.setAttribute('aria-pressed', realOn ? 'true' : 'false');
      sr.setAttribute('aria-busy', au.loading ? 'true' : 'false');
    }
    const so = $('#srcOff');
    if (so) {
      so.classList.toggle('on', !realOn);
      so.setAttribute('aria-pressed', !realOn ? 'true' : 'false');
    }
    const hint = $('#srcHint');
    if (hint) {
      hint.classList.remove('needkey');
      if (!hasKey()) {
        hint.textContent = '🔑 키 필요';
        hint.title = '개인 전용 음원입니다 · 전용 링크(#k=…)로 한 번 열면 이 브라우저에 키가 저장됩니다';
      } else if (au.loading) {
        hint.textContent = '⏳ 준비 중';
        hint.title = '암호화된 음원을 불러와 복호화하는 중입니다';
      } else if (au.error) {
        hint.textContent = au.error === 'decrypt' ? '⚠ 키 확인' : '⚠ 다시 불러오기';
        hint.title = au.error === 'decrypt' ? '저장된 키로 음원을 열지 못했습니다 · 새 전용 링크로 다시 열어 주세요' : '음원을 다시 불러옵니다';
      } else if (au.ready && !au.linked) {
        hint.textContent = '🔇 악보만';
        hint.title = '▶ 재생을 누르면 타이머로 천천히 내려갑니다';
      } else if (au.ready) {
        hint.textContent = '';
        hint.title = '';
      } else {
        hint.textContent = '⏳ 준비 중';
      }
    }
  }
  function paintClock() {
    paintSpeed();
    if ($('#syncPanel') && !$('#syncPanel').hidden) paintSyncHint();
  }
  function paintSpeed() {
    const sec = curSec;
    const i = SECTIONS.indexOf(sec);
    const meta = SEC_META[sec.name];
    const perPage = pageTimeSec(curPage) / Math.max(0.01, rate);
    const px = pagePxPerSec(curPage) * rate;
    const t = scoreTimeNow();
    const basis = sec.name + ' 1장단 ' + meta.per.toFixed(2) + '초(' + meta.tempo + ') · 음원 ' +
      fmtClockLong(secStart[i]) + '~' + fmtClockLong(secEnd[i]) + (audioActive() ? ' · 실음원' : ' · 악보만');
    const out = $('#tempoOut');
    if (out) {
      const base = audioActive() ? '실제 음원' : (sec.name + ' ' + meta.tempo);
      out.textContent = fmtRate() + ' · ' + base;
      out.title = basis + ' · 1쪽 ' + fmtClock(perPage) + ' · 지금 ' + fmtClockLong(t) +
        ' / ' + fmtClockLong(SRC_DUR) + ' · 쪽 평균 ' + px.toFixed(1) + 'px/s · 읽기선(40%) 자리를 따라 흐름';
    }
    const tempo = $('#tempo');
    if (tempo && Number(tempo.value) !== Math.round(rate * 100)) tempo.value = String(Math.round(rate * 100));
    const rst = $('#btnTempoReset');
    if (rst) rst.disabled = (Math.round(rate * 100) === 100);
  }
  function setRate(v, opts) {
    const r = clamp(Math.round(v / RATE_STEP) * RATE_STEP, RATE_MIN, RATE_MAX);
    rate = Math.round(r * 100) / 100;
    try { localStorage.setItem(RATE_KEY, rate.toFixed(2)); } catch (e) { /* 무시 */ }
    applyRate();
    paintSpeed();
    if (opts && opts.announce) {
      toast('속도 ' + fmtRate() + ' · 1쪽 ' + fmtClock(pageTimeSec(curPage) / rate));
    }
  }

  // ---------- 스크롤 위치 ↔ 시각 (쪽눈금 s = 쪽-1 + 쪽 안 비율) ----------
  function sAtScrollY(y) {
    const s = scEl();
    const maxScroll = s ? Math.max(0, s.scrollHeight - s.clientHeight) : scMax();
    const y1 = (pageTop.get(1) || 0) - readLineY();
    if (y <= y1) return { s: 0, p: 1, f: 0 };
    const endTop = (pageTop.get(PAGES) || 0) + (pageSpan.get(PAGES) || 0);
    if (y >= endTop - readLineY()) return { s: END_S, p: PAGES, f: 1 };
    const yDoc = clamp(y, 0, maxScroll) + readLineY();
    let p = 1;
    for (let i = 1; i <= PAGES; i++) {
      const t = pageTop.get(i);
      if (t !== undefined && yDoc >= t) p = i; else break;
    }
    const top = pageTop.get(p) || 0;
    const span = pageSpan.get(p) || 1;
    const f = clamp((yDoc - top) / span, 0, 1);
    return { s: (p - 1) + f, p: p, f: f };
  }
  function scrollYAtS(s) {
    s = clamp(Number(s) || 0, 0, END_S);
    if (s >= END_S) {
      const endTop = (pageTop.get(PAGES) || 0) + (pageSpan.get(PAGES) || 0);
      return clamp(endTop - readLineY(), 0, scMax());
    }
    const p = clamp(Math.floor(s) + 1, 1, PAGES);
    const f = clamp(s - (p - 1), 0, 1);
    const yDoc = (pageTop.get(p) || 0) + (pageSpan.get(p) || 1) * f;
    return clamp(yDoc - readLineY(), 0, scMax());
  }
  // 시각 t(초)에 있어야 할 스크롤 좌표 — 장단 경계·앵커 사이를 구간 선형 보간(읽기선 기준)
  function scrollAtTime(t) {
    return scrollYAtS(sAtTime(t));
  }
  // 스크롤 좌표 → 시각 t(초)
  function timeAtScroll(y) {
    return tAtS(sAtScrollY(y).s);
  }

  // ---------- 읽기선 유지 스크롤 (읽기선에 닿기 전까지 고정 → 지나면 읽기선 유지) ----------
  /* 쪽 맨 위를 화면 위에 올려 두거나(쪽 이동·처음부터·처음 열 때) 손으로 멈춰 둔 자리에서 ▶를 누르면,
     재생 위치가 아직 읽기선(뷰포트 위에서 40%)에 닿지 않았을 때는 화면을 건드리지 않는다(hold).
     재생 위치가 읽기선을 지나면 그때부터 재생 위치가 늘 읽기선에 머물도록 악보를 따라 올린다.
     hold 는 쪽눈금(holdUntilS)으로 기억하므로 전체화면·화면 폭이 바뀌어도 같은 자리를 지킨다. */
  let holdOn = false;
  let holdY = 0;           // hold 동안 유지하는 스크롤 좌표(px)
  let holdUntilS = 0;      // 재생 위치가 이 쪽눈금을 넘어가면 따라가기 시작
  function armHoldAt(y) {
    holdY = clamp(Number(y) || 0, 0, scMax());
    const loc = sAtScrollY(holdY);
    holdUntilS = loc.s;
    holdOn = true;
    return loc;
  }
  function clearHold() { holdOn = false; }
  function holdScrollNow() {
    if (holdOn) holdY = clamp(scrollYAtS(holdUntilS), 0, scMax());
    return holdY;
  }
  // 시각 t 에서 눈이 따라가야 할 스크롤 좌표(hold 중에는 그 자리에 머문다)
  function followScrollAt(t) {
    const s = sAtTime(t);
    if (holdOn && s <= holdUntilS + 1e-6) return holdScrollNow();
    return scrollYAtS(s);
  }
  function armHoldPageTop(p) {
    return armHoldAt(pageBase(clamp(Number(p) || 1, 1, PAGES)));
  }
  /* ▶ 를 누를 때 hold 를 무장한다. 화면 맨 위(안내문만 보이는 자리)에서 시작하면
     먼저 1쪽 맨 위를 화면 위에 올려 두고, 그 자리에서 재생 위치가 읽기선에 닿을 때까지 기다린다.
     다만 읽기선이 지금 재생 위치와 다른 쪽을 보고 있으면(멈춘 음원 모드에서 손으로 멀리 민 경우)
     hold 를 걸지 않고 재생 위치 쪽으로 따라가게 둔다. */
  function armHoldForPlay() {
    let y = scTop();
    const b1 = pageBase(1);
    if (y < b1 - 2) {
      setScroll(b1);
      y = scTop();
      expectedScroll = y;
    }
    const sNow = sAtTime(clamp(autoT, 0, totalTime));
    const loc = sAtScrollY(y);
    const samePage = Math.floor(sNow + 1e-9) === Math.floor(loc.s + 1e-9);
    if (samePage && sNow <= loc.s + 1e-6) return armHoldAt(y);
    clearHold();
    return loc;
  }
  function pageAtTime(t) {
    const s = sAtTime(t);
    return clamp(Math.floor(s + 1e-9) + 1, 1, PAGES);
  }
  function pageBase(p) {             // 그 쪽 맨 위를 화면 위쪽(헤더 아래)에 둔 스크롤 위치
    const t = pageTop.get(p);
    return Math.max(0, (t === undefined ? 0 : t) - headHeight());
  }

  // ---------- 자동 스크롤 (음원 없이 쓰는 타이머 모드) ----------
  let autoOn = false, autoT = 0, autoLast = 0, autoRaf = 0, autoSec = SECTIONS[0];
  let smoothY = null;                // 따라가는 화면 좌표(목표로 부드럽게 접근)
  let expectedScroll = 0;            // 우리가 마지막으로 옮긴 자리(사용자가 민 것과 구별)
  let holdDrive = false;             // 사용자가 직접 미는 동안은 화면을 건드리지 않는다
  let manualTimer = 0;
  let ignoreManualUntil = 0;

  function setScroll(y) {
    const s = scEl();
    if (s) s.scrollTop = y; else window.scrollTo({ top: y, behavior: 'auto' });
    expectedScroll = scTop();
  }

  /* 사용자가 직접 민 스크롤을 잡아 둔다 — 재생 중에는 우리가 매 프레임 화면을 다시 쓰기 때문에,
     그냥 두면 손으로 민 자리가 즉시 되돌아간다. 손대는 순간 260ms 동안 화면 쓰기를 멈추고
     손을 뗀 뒤 그 자리의 시각으로 음원을 옮긴다.
     판을 열고 닫거나 목록을 다시 그릴 때 생기는 레이아웃 밀림은 '입력'이 아니므로,
     최근 0.6초 안에 실제 입력(휠·터치·드래그·키)이 있었을 때만 손스크롤로 본다. */
  let lastScrollInput = 0;
  function startManualHold(fromGesture) {
    if (fromGesture) lastScrollInput = now();
    if (!fromGesture) {
      if (now() - lastScrollInput > 600) { expectedScroll = scTop(); return; }
      if (Math.abs(scTop() - expectedScroll) < 8) return;
    }
    holdDrive = true;
    if (audioActive() && audioPlayingNow() && !au.raf) { au.lastFrame = 0; audioAgain(); }
    if (manualTimer) clearTimeout(manualTimer);
    manualTimer = setTimeout(() => {
      holdDrive = false;
      const yy = scTop();
      expectedScroll = yy;
      const t = timeAtScroll(yy);
      if (Math.abs(t - scoreTimeNow()) > 1.5) seekScore(t, { keepHold: true });
    }, 260);
  }
  function bindManualScroll() {
    /* 손 스크롤 양방향 동기화는 음원이 '재생 중'일 때만 한다. 멈춰 있을 때는 악보만 자유롭게
       스크롤할 수 있어야(원하는 자리를 읽기선에 두고 현재 음원 시각과 앵커로 찍을 수 있어야) 한다. */
    const g = () => { if (audioActive() && audioPlayingNow()) startManualHold(true); };
    window.addEventListener('wheel', g, { passive: true, capture: true });
    window.addEventListener('touchmove', g, { passive: true, capture: true });
    window.addEventListener('pointermove', (e) => { if (e.buttons) g(); }, { passive: true, capture: true });
    document.addEventListener('keydown', (e) => {
      if (/^(Arrow|Page|Home|End| )/.test(e.key)) g();
    });
  }

  function autoStart() {
    if (autoOn) return;
    measure();
    autoT = clamp(autoT, 0, totalTime);
    autoSec = sectionOfPage(pageAtTime(autoT));
    autoOn = true;
    autoLast = 0;
    armHoldForPlay();                      // 재생 위치가 읽기선에 닿기 전까지는 화면을 그대로 둔다
    smoothY = scTop();
    expectedScroll = scTop();
    autoRaf = requestAnimationFrame(autoStep);
    paintTransport();
    if (window.ScreenWake) window.ScreenWake.hold('auto', true);   // 악보를 따라 내려가는 동안 화면 유지
    const m = SEC_META[autoSec.name];
    toast('자동 스크롤 · ' + autoSec.name + ' 1장단 ' + m.per.toFixed(2) + '초 (' + m.tempo + ') · ' + fmtRate());
  }
  function autoStop(ended) {
    if (!autoOn) return;
    autoOn = false;
    if (autoRaf) cancelAnimationFrame(autoRaf);
    autoRaf = 0; autoLast = 0; smoothY = null;
    expectedScroll = scTop();
    paintTransport();
    if (window.ScreenWake) window.ScreenWake.hold('auto', false);
    if (ended) toast('마지막 쪽까지 내려왔습니다');
  }
  /* ---------- 줄(장단) 단위 구간 반복 ---------- */
  function loopBoundsT() {          // 반복 구간의 시작 시각(시작 줄 시작) ~ 끝 시각(끝 줄 끝 = 다음 줄 시작 직전)
    if (!loopRange || !LINES.length) return null;
    const a = clamp(loopRange.a, 0, LINES.length - 1);
    const b = clamp(loopRange.b, 0, LINES.length - 1);
    const la = LINES[a], lb = LINES[b];
    if (!la || !lb) return null;
    const start = clamp(la.tStart, 0, totalTime);
    let end = clamp(lb.tEnd, 0, totalTime);
    if (!(end > start + 0.05)) end = Math.min(totalTime, start + 0.05);
    return { a: a, b: b, start: start, end: end, count: b - a + 1 };
  }
  function loopLineLabel(a, b) {
    const la = LINES[a], lb = LINES[b];
    if (!la || !lb) return '';
    if (a === b) return la.page + '쪽 ' + la.no + '번째 줄';
    if (la.page === lb.page) return la.page + '쪽 ' + la.no + '~' + lb.no + '번째 줄';
    return la.page + '쪽 ' + la.no + '번째 줄 ~ ' + lb.page + '쪽 ' + lb.no + '번째 줄';
  }
  function loopShortLabel(a, b) {
    const la = LINES[a], lb = LINES[b];
    if (!la || !lb) return '';
    if (a === b) return la.page + '쪽 ' + la.no + '줄';
    if (la.page === lb.page) return la.page + '쪽 ' + la.no + '~' + lb.no + '줄';
    return la.page + '쪽 ' + la.no + '줄~' + lb.page + '쪽 ' + lb.no + '줄';
  }
  /* 빠른 칩(이 줄만/2줄/3줄)의 기준 줄 — 재생 중이면 지금 재생 중인 줄, 멈춰 있으면 읽기선에 걸린(선택된) 줄 */
  function loopAnchorLine() {
    if (drivePlaying()) {
      const li = lineIndexAtTime(scoreTimeNow());
      if (li >= 0) return li;
    }
    if (curLine >= 0 && LINES[curLine]) return curLine;
    const r = lineAtReadLine();
    return r >= 0 ? r : 0;
  }
  /* 반복 상태를 화면 전체(줄 하이라이트·줄별 ↻/A/B 버튼·도크 배지·빠른 칩·안내 배지·전체화면 배지)에 반영 */
  function paintLoop() {
    const lb = (loopOn && loopRange) ? loopBoundsT() : null;
    const active = !!lb;
    for (let i = 0; i < LINES.length; i++) {
      const l = LINES[i];
      const el = l.el;
      if (!el) continue;
      const inR = active && i >= lb.a && i <= lb.b;
      el.classList.toggle('in-loop', !!inR);
      el.classList.toggle('loop-a', !!active && i === lb.a);
      el.classList.toggle('loop-b', !!active && lb.b !== lb.a && i === lb.b);
      el.classList.toggle('pick-a', loopPickA === i);
      const btn = l.loopBtn;
      if (btn) {
        let txt = '↻', extra = '', label = lineLabel(i) + ' 반복 시작 줄로 지정';
        if (loopPickA === i) { txt = 'A'; extra = ' pick'; label = lineLabel(i) + ' 반복 시작 줄 · 이제 끝 줄을 탭하세요'; }
        else if (active && i === lb.a) { txt = 'A'; extra = ' a'; label = lineLabel(i) + ' 반복 시작 줄 · 누르면 새 시작 줄로 선택'; }
        else if (active && i === lb.b) { txt = 'B'; extra = ' b'; label = lineLabel(i) + ' 반복 끝 줄 · 누르면 새 시작 줄로 선택'; }
        if (btn.textContent !== txt) btn.textContent = txt;
        btn.className = 'sline-loop' + extra;
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
    }
    const bEl = $('#btnLoop');
    if (bEl) {
      let txt = '🔁 반복', cls = 'chip loop-badge', press = 'false';
      let title = '구간 반복 — 누르면 지금 줄을 시작 줄로 잡고, 끝 줄의 ↻를 탭하세요';
      if (active) {
        txt = '🔁 ' + loopShortLabel(lb.a, lb.b) + ' 반복';
        cls += ' on'; press = 'true';
        title = '반복 중 · ' + loopLineLabel(lb.a, lb.b) + ' (' + lb.count + '장단) · ' + fmtClockLong(lb.start) + '~' + fmtClockLong(lb.end) + ' · 눌러서 해제';
      } else if (loopPickA >= 0 && LINES[loopPickA]) {
        txt = '🅰 ' + loopShortLabel(loopPickA, loopPickA) + ' → 끝?';
        cls += ' pick';
        title = '시작 줄 ' + lineLabel(loopPickA) + ' · 끝 줄 오른쪽 ↻를 탭하세요 (같은 줄 다시 탭 = 1줄 반복) · 눌러서 취소';
      }
      if (bEl.textContent !== txt) bEl.textContent = txt;
      bEl.className = cls;
      bEl.setAttribute('aria-pressed', press);
      bEl.title = title;
    }
    const len = active ? lb.count : 0;
    [[$('#loopQ1'), 1], [$('#loopQ2'), 2], [$('#loopQ3'), 3]].forEach((pair) => {
      const el = pair[0], n = pair[1];
      if (!el) return;
      const on = active && len === n;
      el.classList.toggle('on', !!on);
    });
    const cl = $('#loopClear');
    if (cl) cl.disabled = !(active || loopPickA >= 0);
    const g = $('#loopGuide');
    if (g) {
      const show = loopPickA >= 0 && !!LINES[loopPickA];
      g.hidden = !show;
      if (show) {
        const tx = $('#loopGuideText');
        if (tx) tx.textContent = loopLineLabel(loopPickA, loopPickA) + ' 시작 — 끝 줄 오른쪽 ↻를 탭하세요 · 같은 줄 다시 탭 = 1줄 반복';
      }
    }
    const f = $('#fsLoop');
    if (f) {
      let txt = '🔁 반복', cls = 'fs-loop', press = 'false', label = '구간 반복 — 지금 줄을 시작 줄로 잡기';
      if (active) {
        txt = '🔁 반복 중 ' + loopShortLabel(lb.a, lb.b) + ' · ' + lb.count + '장단';
        cls += ' on'; press = 'true';
        label = '반복 중 ' + loopLineLabel(lb.a, lb.b) + ' · 눌러서 해제';
      } else if (loopPickA >= 0 && LINES[loopPickA]) {
        txt = '🅰 ' + loopShortLabel(loopPickA, loopPickA) + ' → 끝 줄 ↻';
        cls += ' pick';
        label = '시작 줄 ' + lineLabel(loopPickA) + ' · 끝 줄의 ↻를 탭하세요 · 누르면 취소';
      }
      if (f.textContent !== txt) f.textContent = txt;
      f.className = cls;
      f.setAttribute('aria-pressed', press);
      f.setAttribute('aria-label', label);
      f.title = label;
    }
    // 배지 글자 길이가 바뀌어 도크 줄이 늘거나 줄면 --dock-h·보이는 띠 높이를 다시 잡는다
    const dk = $('#dock');
    if (dk) {
      const dh = dk.offsetHeight;
      if (dh !== loopDockH) {
        loopDockH = dh;
        syncHeights();
        measure();
      }
    }
  }
  /* 반복 시작 줄로 이동 — 화면을 그 줄이 읽기선에 오도록 맞추고(hold) 음원·타이머 위치도 그 줄 시작으로.
     재생 중이면 멈추지 않고 그 자리에서 이어 흘러간다. */
  function gotoLoopStart(lb) {
    if (!lb) return;
    const l = LINES[lb.a];
    if (!l) return;
    autoT = lb.start;
    autoSec = sectionOfPage(l.page);
    if (audioActive() || (au.ready && au.linked && !au.error)) seekAudio(lb.start);
    if (pageTop.get(l.page) === undefined) measure();
    const y = scrollYAtS(l.topS);
    smoothY = y;
    setScroll(y);
    armHoldAt(y);
    ignoreManualUntil = now() + 500;
    setCurPage(l.page, true);
    setCurLine(lb.a);
    paintClock();
    paintTransport();
  }
  function setLoopRange(a, b, opts) {
    if (!LINES.length) return;
    a = clamp(Math.round(Number(a) || 0), 0, LINES.length - 1);
    b = clamp(Math.round(Number(b) || 0), 0, LINES.length - 1);
    if (a > b) { const t = a; a = b; b = t; }   // 끝 줄이 시작 줄보다 위에 있으면 자동 스왑
    loopRange = { a: a, b: b };
    loopPickA = -1;
    loopOn = true;
    paintLoop();
    const lb = loopBoundsT();
    if (!lb) return;
    let moved = false;
    const cur = scoreTimeNow();
    if (cur < lb.start - 0.03 || cur >= lb.end - LOOP_LEAD) {
      gotoLoopStart(lb);
      moved = true;
    }
    if (!(opts && opts.silent)) {
      toast('🔁 ' + loopShortLabel(a, b) + ' 반복 (' + lb.count + '장단)' + (moved ? ' · 시작 줄로' : ''));
    }
  }
  function setLoopFromAnchor(n) {   // 지금(재생·선택) 줄부터 n줄(장단) 반복
    if (!LINES.length) return;
    const a = loopAnchorLine();
    const b = clamp(a + Math.max(1, Math.round(Number(n) || 1)) - 1, 0, LINES.length - 1);
    setLoopRange(a, b, { announce: true });
  }
  function clearLoop(opts) {
    const had = !!(loopOn || loopRange || loopPickA >= 0);
    loopOn = false; loopRange = null; loopPickA = -1;
    paintLoop();
    if (had && !(opts && opts.silent)) toast((opts && opts.msg) || '구간 반복 해제');
  }
  function startLoopPick(li) {       // 첫 번째 탭 = 시작 줄(A)
    if (!LINES.length) return;
    li = clamp(Math.round(Number(li) || 0), 0, LINES.length - 1);
    loopRange = null; loopOn = false; loopPickA = li;
    paintLoop();
    toast('🅰 ' + loopShortLabel(li, li) + ' 시작 · 끝 줄을 탭하세요');
  }
  function onLineLoopTap(li) {       // 줄의 ↻ 버튼 — 첫 탭 A, 두 번째 탭 B(같은 줄이면 1줄 반복)
    if (!(li >= 0 && li < LINES.length)) return;
    if (loopPickA < 0) { startLoopPick(li); return; }
    setLoopRange(loopPickA, li, { announce: true });
  }
  function toggleLoopButton() {      // 도크 배지·전체화면 배지 — 누르면 시작 줄 잡기 / 취소 / 해제
    if (loopPickA >= 0) { clearLoop({ msg: '반복 구간 고르기 취소' }); return; }
    if (loopOn && loopRange) { clearLoop(); return; }
    startLoopPick(loopAnchorLine());
  }

  function autoStep(ts) {
    if (!autoOn) return;
    if (!autoLast) autoLast = ts;
    let dt = (ts - autoLast) / 1000;
    autoLast = ts;
    const cur = scTop();
    if (smoothY !== null && now() >= ignoreManualUntil && Math.abs(cur - expectedScroll) > 8) {
      autoT = timeAtScroll(cur);
      smoothY = cur;
      autoSec = sectionOfPage(pageAtTime(autoT));
      expectedScroll = cur;
      armHoldAt(cur);                      // 손으로 민 자리에서 다시 시작 — 그 자리를 지키다가 따라간다
    }
    if (!(dt > 0)) dt = 0;
    if (dt > 0.3) dt = 0.3;
    autoT += dt * rate;
    if (loopOn && loopRange) {
      const lb = loopBoundsT();
      if (lb && autoT >= lb.end) {
        const over = clamp(autoT - lb.end, 0, 0.25);
        gotoLoopStart(lb);
        autoT = lb.start + over;
      }
    }
    if (autoT > totalTime) autoT = totalTime;
    setCurLine(lineIndexAtTime(autoT));
    const sec = sectionOfPage(pageAtTime(autoT));
    if (sec !== autoSec) {
      autoSec = sec;
      paintSpeed();
      const m = SEC_META[sec.name];
      toast(sec.name + ' · 1장단 ' + m.per.toFixed(2) + '초 (' + m.tempo + ')');
    }
    const target = followScrollAt(autoT);
    if (!smoothOn) {
      smoothY = target;
      setScroll(target);
    } else {
      if (smoothY === null) smoothY = target;
      const diff = target - smoothY;
      if (Math.abs(diff) > scHeight() * 2.2) smoothY = target;
      else if (Math.abs(diff) < 0.2) smoothY = target;
      else smoothY += diff * (1 - Math.exp(-dt / 0.26));
      setScroll(smoothY);
    }
    if (autoT >= totalTime && Math.abs(target - scTop()) < 1.2) { autoStop(true); return; }
    autoRaf = requestAnimationFrame(autoStep);
  }

  // ---------- 실제 음원 따라가기 (음원 시각 → 악보) ----------
  function audioTick(ts) {
    au.raf = 0;
    if (!audioActive()) { if (ts - au.lastPaint > 250) { au.lastPaint = ts; paintClock(); } return; }
    const el = au.el;
    const playing = audioPlayingNow();
    let t = clamp(el.currentTime || 0, 0, totalTime);
    const dt = au.lastFrame ? Math.min(0.35, (ts - au.lastFrame) / 1000) : 0;
    au.lastFrame = ts;

    // 우리가 마지막으로 둔 자리에서 벗어나 있으면(사용자가 직접 민 경우) 미는 동안 화면을 놓아 준다
    if (!holdDrive && smoothY !== null && now() > ignoreManualUntil && Math.abs(scTop() - expectedScroll) > 2) startManualHold();

    if (playing) {
      // 줄 구간 반복 — 끝 줄의 끝(다음 줄 시작 직전)에 닿으면 시작 줄 시작으로 되돌아가 이어 재생
      if (loopOn && loopRange) {
        const lb = loopBoundsT();
        if (lb && t >= lb.end - LOOP_LEAD) {
          gotoLoopStart(lb);
          t = lb.start;
          resetShift();
        }
      }
      autoT = t;
      setCurLine(lineIndexAtTime(t));
      const sec = sectionOfPage(pageAtTime(t));
      if (sec !== autoSec) {
        autoSec = sec;
        paintSpeed();
        toast(sec.name + ' · ' + fmtClockLong(secStart[SECTIONS.indexOf(sec)]) + '부터');
      }
      if (!holdDrive) {
        const target = followScrollAt(t);
        if (!smoothOn) {
          smoothY = target;
          setScroll(target);
        } else {
          if (smoothY === null) smoothY = scTop();
          const diff = target - smoothY;
          if (Math.abs(diff) > scHeight() * 2.2) smoothY = target;
          else if (Math.abs(diff) < 0.2) smoothY = target;
          else smoothY += diff * (1 - Math.exp(-dt / 0.28));
          setScroll(smoothY);
        }
      }
      audioAgain();
    }
    if (ts - au.lastPaint > 250) { au.lastPaint = ts; paintClock(); }
  }
  function audioAgain() { if (!au.raf && audioActive()) au.raf = requestAnimationFrame(audioTick); }

  // ---------- 재생 / 정지 / 이동 ----------
  // 백대웅 채보(isaenggang-sanjo)와 같은 [재생][일시정지][처음부터] 흐름
  function play() {
    /* 반복 중인데 지금 위치가 반복 구간 밖(처음•끝 등)이면 시작 줄로 되돌아간 뒤 재생한다 */
    if (loopOn && loopRange) {
      const lb = loopBoundsT();
      if (lb) {
        const t0 = audioActive() ? clamp(au.el.currentTime || autoT, 0, totalTime) : clamp(autoT, 0, totalTime);
        if (t0 < lb.start - 0.05 || t0 >= lb.end - LOOP_LEAD) gotoLoopStart(lb);
      }
    }
    if (audioActive()) {
      if (!audioPlayingNow()) playAudio();
      paintTransport();
      return;
    }
    if (au.loading) { toast('음원을 준비하는 중입니다 · 잠시 뒤 다시 눌러 주세요'); return; }
    if (!au.keyB64 && !autoOn) { /* 키 없는 악보만 모드 — 타이머 스크롤 */ }
    if (!autoOn) autoStart();
    paintTransport();
  }
  function pause() {
    if (audioActive()) {
      if (audioPlayingNow()) pauseAudio();
    } else if (autoOn) autoStop(false);
    paintTransport();
  }
  function stop() {
    pause();
    const hadLoop = !!(loopOn || loopRange || loopPickA >= 0);
    loopOn = false; loopRange = null; loopPickA = -1; paintLoop();
    autoT = 0;
    autoSec = SECTIONS[0];
    if (audioActive()) seekAudio(0);
    smoothY = null;
    clearHold();
    setCurLine(0);
    setCurPage(1, true);
    scrollToPage(1, { instant: true });
    paintClock();
    paintTransport();
    if (hadLoop) toast('처음부터 · 구간 반복 해제');
  }
  function playToggle() {
    if (drivePlaying()) pause(); else play();
  }

  function setSmooth(on) {
    smoothOn = !!on;
    try { localStorage.setItem(SMOOTH_KEY, smoothOn ? '1' : '0'); } catch (e) { /* 무시 */ }
    paintSmooth();
    smoothY = smoothOn ? null : scTop();
  }
  function paintSmooth() {
    const b = $('#btnSmooth');
    if (!b) return;
    b.classList.toggle('on', smoothOn);
    b.setAttribute('aria-pressed', String(smoothOn));
    b.title = smoothOn
      ? '켜짐 — 재생하는 동안 악보가 시간에 맞춰 천천히 이어서 올라갑니다'
      : '꺼짐 — 다음 줄로 옮겨 갑니다';
  }

  function setLinked(on) {
    on = !!on;
    if (!au.ready) { paintTransport(); return; }
    if (au.linked === on) { paintTransport(); return; }
    if (!on) {
      autoT = clamp(audioPlayingNow() ? (au.el.currentTime || 0) : autoT, 0, totalTime);
      if (!au.el.paused) { au.wantPlay = false; try { au.el.pause(); } catch (e) { /* 무시 */ } }
      if (autoOn) autoStop(false);
      au.linked = false;
      if (au.raf) { cancelAnimationFrame(au.raf); au.raf = 0; }
    } else {
      if (autoOn) autoStop(false);
      au.linked = true;
      seekAudio(autoT);
    }
    try { localStorage.setItem(LINK_KEY, au.linked ? '1' : '0'); } catch (e) { /* 무시 */ }
    paintTransport(); paintSpeed(); paintClock();
    toast(on ? '🎧 개인 음원에 맞춰 악보가 움직입니다' : '🔇 악보만 — ▶ 재생으로 타이머 스크롤합니다');
  }

  // 악보 시각 t 로 이동 (음원이 있으면 음원도 함께)
  function seekScore(t, opts) {
    measure();
    t = clamp(Number(t) || 0, 0, totalTime);
    /* 반복 구간 밖으로 직접 이동하면 반복은 해제한다 */
    if (loopOn && loopRange) {
      const lb = loopBoundsT();
      if (lb && (t < lb.start - 0.05 || t >= lb.end - LOOP_LEAD)) { loopOn = false; loopRange = null; loopPickA = -1; paintLoop(); }
    }
    autoT = t;
    autoSec = sectionOfPage(pageAtTime(t));
    if (audioActive()) seekAudio(t);
    smoothY = scTop();
    // 손으로 스크롤한 자리에서 이어 갈 때는 그 자리를 hold 로 잡고, 그 밖의 탐색은 새 자리를 따라간다
    if (opts && opts.keepHold) armHoldAt(scTop()); else clearHold();
    setCurPage(pageAtTime(t), true);
    setCurLine(lineIndexAtTime(t));
    paintClock();
    return t;
  }

  // ---------- 페이지 ----------
  function renderPages() {
    const wrap = $('#score');
    let html = '';
    for (let p = 1; p <= PAGES; p++) {
      const sec = SECTIONS.find((s) => s.page === p);
      const nn = String(p).padStart(2, '0');
      html += '<figure class="page" data-page="' + p + '" id="p' + p + '">' +
        '<img src="scores/p' + nn + '.png?v=2" alt="이용구 채보 이생강류 대금산조 ' + p + '쪽' +
        (sec ? ' · ' + sec.name + ' 시작' : '') + '" ' +
        'width="1449" height="' + imgH(p) + '" loading="' + (p <= 3 ? 'eager' : 'lazy') + '" decoding="async" draggable="false">' +
        '<div class="badge' + (sec ? ' sec' : '') + '">' + (sec ? sec.name + ' · ' : '') + p + '쪽</div>' +
        '<div class="lines"></div>' +
        '</figure>';
    }
    html += '<p class="copyright">이용구 채보 · 1989. 8. 19</p><div class="tail" id="tail" aria-hidden="true"></div>';
    wrap.innerHTML = html;
    buildLineOverlays();
    $$('#score img').forEach((img) => { if (!img.complete) img.addEventListener('load', measure); });
  }

  /* 쪽 그림 위에 오선 줄 터치 영역(.sline)을 깐다 — 잡기 영역은 앞뒤 줄과의 빈 공간 절반까지 넓히고,
     그 안의 .sline-hl 이 실제 오선(top~bottom) 위치를 나타낸다. 재생 중 하이라이트도 .sline.on(.sline-hl)으로 켠다. */
  function buildLineOverlays() {
    const PAD_TOP = 26, PAD_BOT = 26;
    for (let p = 1; p <= PAGES; p++) {
      const ls = linesByPage[p] || [];
      const fig = document.getElementById('p' + p);
      if (!fig) continue;
      const holder = fig.querySelector('.lines');
      if (!holder) continue;
      holder.innerHTML = '';
      const Hp = imgH(p);              // 이 쪽 이미지의 높이(크롭 후) — 오버레이 %의 분모
      for (let k = 0; k < ls.length; k++) {
        const l = ls[k];
        const prev = ls[k - 1], next = ls[k + 1];
        const upRoom = prev ? Math.max(4, (l.top - prev.bottom) / 2) : PAD_TOP;
        const dnRoom = next ? Math.max(4, (next.top - l.bottom) / 2) : PAD_BOT;
        const hitTop = Math.max(0, l.top - upRoom);
        const hitBot = Math.min(Hp, l.bottom + dnRoom);
        const hitH = Math.max(1, hitBot - hitTop);
        const el = document.createElement('div');
        el.className = 'sline';
        el.dataset.li = String(l.idx);
        el.dataset.page = String(p);
        el.dataset.no = String(l.no);
        const padX = 22;
        const left = Math.max(0, l.x0 - padX), right = Math.min(IMG_W, l.x1 + padX);
        el.style.left = (left / IMG_W * 100) + '%';
        el.style.top = (hitTop / Hp * 100) + '%';
        el.style.width = ((right - left) / IMG_W * 100) + '%';
        el.style.height = (hitH / Hp * 100) + '%';
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', p + '쪽 ' + l.no + '번째 줄로 이동해 재생');
        el.title = p + '쪽 ' + l.no + '번째 줄';
        const hl = document.createElement('span');
        hl.className = 'sline-hl';
        hl.style.left = ((l.x0 - left) / (right - left) * 100) + '%';
        hl.style.width = ((l.x1 - l.x0) / (right - left) * 100) + '%';
        hl.style.top = ((l.top - hitTop) / hitH * 100) + '%';
        hl.style.height = ((l.bottom - l.top) / hitH * 100) + '%';
        el.appendChild(hl);
        holder.appendChild(el);
        l.el = el;
        l.hlEl = hl;
        /* 줄 오른쪽 여백의 ↻ 반복 지정 버튼 — 첫 탭 = 시작 줄(A), 두 번째 탭 = 끝 줄(B) */
        const lbEl = document.createElement('button');
        lbEl.type = 'button';
        lbEl.tabIndex = -1;             // 403개 줄 버튼이 키보드 Tab 순서를 차지하지 않게(포인터·스크린리더 라벨은 유지)
        lbEl.className = 'sline-loop';
        lbEl.dataset.li = String(l.idx);
        lbEl.textContent = '↻';
        const xPct = ((l.x1 + padX) / IMG_W * 100).toFixed(3);
        lbEl.style.left = 'min(calc(' + xPct + '% + 4px), calc(100% - var(--slw, 30px) - 2px))';
        lbEl.style.top = ((((hitTop + hitBot) / 2) / Hp) * 100).toFixed(3) + '%';
        lbEl.title = p + '쪽 ' + l.no + '번째 줄 반복 시작 줄로 지정';
        lbEl.setAttribute('aria-label', p + '쪽 ' + l.no + '번째 줄 반복 시작 줄로 지정');
        holder.appendChild(lbEl);
        l.loopBtn = lbEl;
      }
    }
  }

  function scrollToPage(p, opts) {
    p = clamp(p, 1, PAGES);
    /* 반복 구간이 걸린 쪽 밖으로 이동하면 반복은 해제한다(구간 안 쪽 이동은 유지) */
    if (loopOn || loopRange || loopPickA >= 0) {
      const lb = (loopOn && loopRange) ? loopBoundsT() : null;
      const inRange = !!(lb && p >= LINES[lb.a].page && p <= LINES[lb.b].page);
      if (!inRange) { loopOn = false; loopRange = null; loopPickA = -1; paintLoop(); }
    }
    if (!pageStart[PAGES]) measure();
    const t = pageStart[p];
    const instant = !!(opts && opts.instant);
    const playing = drivePlaying();
    if (playing && !instant) {
      // 재생 중 — 그 쪽 시작 시각으로 음원을 옮기고 화면은 그 쪽 맨 위로 미끄러져 간 뒤,
      // 재생 위치가 읽기선에 닿기 전까지 그 자리를 지킨다
      autoT = t;
      autoSec = sectionOfPage(p);
      if (audioActive()) seekAudio(t);
      else { autoLast = 0; smoothY = scTop(); }
      armHoldPageTop(p);
      setCurPage(p, true);
      expectedScroll = scTop();
      return;
    }
    // 멈춰 있을 때 — 그 쪽 맨 위를 화면 위쪽(헤더 아래)에 둔다
    autoT = t;
    autoSec = sectionOfPage(p);
    if (audioActive()) seekAudio(t);
    const el = document.getElementById('p' + p);
    if (el) {
      ignoreManualUntil = now() + 700;
      scrollToY(posOf(el) - headHeight(), !instant);
      if (!instant) setTimeout(() => { expectedScroll = scTop(); }, 620);
    }
    setCurPage(p, true);
    paintClock();
  }

  function setCurPage(p, fromJump) {
    if (curPage === p && fromJump !== true) return;
    curPage = p;
    const pi = $('#pageInput'); if (pi) pi.value = p;
    const cp = $('#curPage'); if (cp) cp.textContent = p;
    const sec = sectionOfPage(p);
    if (sec !== curSec) {
      if (followPage) {
        applySection(sec, false);
      } else {
        curSec = sec;
        paintMeter();
        $$('#stageChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
        const sel = $('#secAll'); if (sel) sel.value = String(sec.page);
        paintSpeed();
      }
    }
  }

  let rafPending = false;
  function onScroll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      const y = scTop();
      const probe = scViewTop() + readLineY();     // 연주 자리(읽기선 · 화면 위 40%)에 걸린 쪽을 지금 쪽으로
      let best = 1;
      const figs = $$('#score .page');
      for (const f of figs) {
        if (f.getBoundingClientRect().top <= probe) best = Number(f.dataset.page);
        else break;
      }
      setCurPage(best, false);
      if ($('#syncPanel') && !$('#syncPanel').hidden) paintSyncHint();
      if (!drivePlaying()) setCurLine(lineAtReadLine());
      if (audioActive()) {
        if (y === expectedScroll) return;
        if (now() < ignoreManualUntil) return;
        if (Math.abs(y - expectedScroll) > 8) {
          if (audioPlayingNow()) startManualHold();
          else { autoT = clamp(au.el.currentTime || autoT, 0, totalTime); expectedScroll = y; }
        }
      } else if (autoOn && Math.abs(y - expectedScroll) > 8) {
        if (now() < ignoreManualUntil) return;     // 전체화면 전환·리사이즈로 레이아웃이 바뀌는 중
        autoT = timeAtScroll(y);
        smoothY = y;
        autoSec = sectionOfPage(pageAtTime(autoT));
        armHoldAt(y);
        expectedScroll = y;
      } else {
        if (!autoOn && now() >= ignoreManualUntil && Math.abs(y - expectedScroll) > 8) {
          // 멈춘 악보만 모드에서 손으로 민 자리 — 읽기선에 걸린 자리를 ▶ 시작 자리로 잡아 둔다
          autoT = timeAtScroll(y);
          autoSec = sectionOfPage(pageAtTime(autoT));
          paintClock();
        }
        expectedScroll = y;
      }
    });
  }

  // ---------- 전체화면 (백대웅 채보와 같은 CSS 전체화면 + Screen Wake Lock) ----------
  function alignAfterFs(targetPage) {
    syncHeights();
    measure();
    if (drivePlaying()) {
      autoSec = sectionOfPage(pageAtTime(autoT));
      smoothY = null;
      setScroll(followScrollAt(autoT));
      setCurPage(pageAtTime(autoT), true);
    } else {
      const keep = clamp(Number(targetPage) || curPage, 1, PAGES);
      setCurPage(keep, true);
      // 전체화면을 여닫는 순간 #score 스크롤이 0이 되므로, 보던 쪽으로 곧바로 다시 맞춘다
      const el = document.getElementById('p' + keep);
      if (el) { setScroll(posOf(el) - headHeight()); }
    }
    paintSpeed();
    paintTransport();
  }

  function enterFullscreen() {
    if (isFs()) return;
    const keep = curPage;
    ignoreManualUntil = now() + 700;          // 전체화면 전환 중 스크롤 이벤트로 재생 시각을 되돌리지 않는다
    if (window.ScreenWake) window.ScreenWake.hold('fs', true);   // 전체화면으로 악보를 보는 동안 화면 유지
    bodyEl.classList.add('fs-score');
    const b = $('#btnFs');
    if (b) b.setAttribute('aria-expanded', 'true');
    const de = document.documentElement;
    try {
      if (de.requestFullscreen) { const p = de.requestFullscreen({ navigationUI: 'hide' }); if (p && p.catch) p.catch(() => {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (e) { /* Fullscreen API 미지원·거부 시 CSS 전체화면으로 계속 */ }
    requestAnimationFrame(() => requestAnimationFrame(() => alignAfterFs(keep)));
    setTimeout(() => { if (isFs()) alignAfterFs(keep); }, 280);
  }

  function exitFullscreen() {
    if (!isFs()) return;
    const keep = curPage;
    ignoreManualUntil = now() + 700;          // 전체화면 전환 중 스크롤 이벤트로 재생 시각을 되돌리지 않는다
    if (window.ScreenWake) window.ScreenWake.hold('fs', false);
    bodyEl.classList.remove('fs-score');
    const b = $('#btnFs');
    if (b) b.setAttribute('aria-expanded', 'false');
    try {
      if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
    requestAnimationFrame(() => requestAnimationFrame(() => alignAfterFs(keep)));
    setTimeout(() => { if (!isFs()) alignAfterFs(keep); }, 280);
  }

  function onNativeFsChange() {
    if (!isFs()) return;
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (!active) exitFullscreen();
  }

  function resetIdle() { /* 백대웅 채보 전체화면에는 자동 흐림 없음 — 호환용 빈 함수 */ }

  // ---------- 안내 토스트 ----------
  let toastTimer = 0;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), 1900);
  }

  // ---------- 탭으로 쪽 넘김 · 오선 줄 터치 점프 (베타) ----------
  const TAP_MOVE = 14;      // 이보다 많이 움직이면 탭 아님(스크롤·핀치)
  const TAP_TIME = 700;     // 이보다 오래 누르고 있으면 탭 아님(길게 누르기)
  const LEFT_ZONE = 0.30;   // 줄 밖 여백 왼쪽 30% = 이전 쪽, 나머지 = 다음 쪽
  function bindTapTurn() {
    const zone = $('#score');
    const down = new Map();
    let tap = null;
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('.sline-loop')) { tap = null; return; }   // 줄의 ↻ 버튼은 줄 점프·쪽 넘김으로 보지 않는다
      down.set(e.pointerId, true);
      if (down.size > 1) { tap = null; return; }        // 두 손가락(핀치) → 탭 아님
      const sl = e.target && e.target.closest ? e.target.closest('.sline') : null;
      tap = { x: e.clientX, y: e.clientY, t: Date.now(), moved: 0, li: sl ? Number(sl.dataset.li) : null };
      resetIdle();
    });
    zone.addEventListener('pointermove', (e) => {
      if (!tap) return;
      tap.moved = Math.max(tap.moved, Math.hypot(e.clientX - tap.x, e.clientY - tap.y));
    });
    zone.addEventListener('pointercancel', () => { down.clear(); tap = null; });
    zone.addEventListener('pointerup', (e) => {
      down.delete(e.pointerId);
      if (!tap) return;
      const st = tap;
      tap = null;
      if (down.size > 0) return;
      const dist = Math.max(st.moved, Math.hypot(e.clientX - st.x, e.clientY - st.y));
      if (dist > TAP_MOVE || Date.now() - st.t > TAP_TIME) return;   // 끌었거나 오래 밀었으면 점프하지 않는다
      if (st.li != null && isFinite(st.li)) { jumpToLine(st.li); return; }
      turnBy(st.x, zone.getBoundingClientRect());
    });
    zone.addEventListener('click', (e) => {
      const b = e.target && e.target.closest ? e.target.closest('.sline-loop') : null;
      if (!b) return;
      e.preventDefault();
      e.stopPropagation();
      onLineLoopTap(Number(b.dataset.li));
    });
    zone.addEventListener('contextmenu', () => { tap = null; });
  }
  function turnBy(clientX, rect) {
    const left = clientX - rect.left;
    const dir = left < rect.width * LEFT_ZONE ? -1 : 1;
    const to = clamp(curPage + dir, 1, PAGES);
    if (to === curPage) { toast(curPage === 1 ? '첫 쪽입니다' : '마지막 쪽입니다'); return; }
    scrollToPage(to);
    toast((dir > 0 ? '다음 쪽 · ' : '이전 쪽 · ') + to + '쪽');
  }

  // ---------- 싱크 맞춤 (장단 시작 + 지금 이 자리 앵커) ----------
  function saveSync() {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify({ geo: GEO, starts: syncStore.starts, anchors: syncStore.anchors }));
    } catch (e) { /* 무시 */ }
  }
  function pointLabel(pt) {
    if (!pt) return '';
    if (pt.kind === 'sec') return SECTIONS[pt.i].name + ' 시작(' + SECTIONS[pt.i].page + '쪽)';
    if (pt.kind === 'end') return '마지막 쪽 끝';
    if (pt.a && pt.a.k === 'tap' && pt.a.li != null && LINES[pt.a.li]) {
      const l = LINES[pt.a.li];
      return l.page + '쪽 ' + l.no + '번째 줄'; 
    }
    return pt.a.p + '쪽 ' + Math.round(pt.a.f * 100) + '% 앵커';
  }
  function anchorPointsForValidation(ignoreAnchor) {
    const pts = [];
    for (let i = 0; i < 4; i++) pts.push({ s: SECTION_S[i], t: secStart[i], kind: 'sec', i: i });
    pts.push({ s: END_S, t: SRC_DUR, kind: 'end' });
    for (const a of cleanAnchors(secStart)) {
      if (ignoreAnchor && Math.abs(anchorS(a) - anchorS(ignoreAnchor)) < 0.02) continue;
      pts.push({ s: anchorS(a), t: a.t, kind: 'anchor', a: a });
    }
    pts.sort((a, b) => a.s - b.s);
    return pts;
  }
  function validateAnchor(s, t, ignoreAnchor) {
    const pts = anchorPointsForValidation(ignoreAnchor);
    let prev = null, next = null;
    for (const pt of pts) {
      if (pt.s < s - 0.019) prev = pt;
      else if (pt.s > s + 0.019) { next = pt; break; }
    }
    if (prev && t <= prev.t + 0.2) {
      return { ok: false, msg: '이 자리(' + Math.floor(s) + '쪽 ' + Math.round((s - Math.floor(s)) * 100) + '%)는 ' + pointLabel(prev) + ' ' + fmtClockLong(prev.t) + '보다 늦어야 합니다' };
    }
    if (next && t >= next.t - 0.2) {
      return { ok: false, msg: '이 자리는 ' + pointLabel(next) + ' ' + fmtClockLong(next.t) + '보다 빨라야 합니다 · 장단 시작이나 앞 앵커를 먼저 조정하세요' };
    }
    return { ok: true };
  }
  function validateSectionStart(i, t) {
    if (!isFinite(t) || t < 0 || t > SRC_DUR - 1) return { ok: false, msg: '음원 범위를 벗어난 시각입니다' };
    if (i > 0 && t < secStart[i - 1] + 5) return { ok: false, msg: SECTIONS[i - 1].name + ' 시작보다 5초 이상 뒤여야 합니다' };
    if (i < 3 && t > secStart[i + 1] - 5) return { ok: false, msg: SECTIONS[i + 1].name + ' 시작보다 5초 이상 앞서야 합니다' };
    const sB = SECTION_S[i];
    for (const a of cleanAnchors(secStart)) {
      const s = anchorS(a);
      if (s < sB && s >= (i > 0 ? SECTION_S[i - 1] : 0) && a.t >= t - 0.2) {
        return { ok: false, msg: a.p + '쪽 ' + Math.round(a.f * 100) + '% 앵커(' + fmtClockLong(a.t) + ')보다 늦어야 합니다 · 앵커를 먼저 지우거나 조정하세요' };
      }
      if (s > sB && s <= (i < 3 ? SECTION_S[i + 1] : END_S) && a.t <= t + 0.2) {
        return { ok: false, msg: a.p + '쪽 ' + Math.round(a.f * 100) + '% 앵커(' + fmtClockLong(a.t) + ')보다 빨라야 합니다 · 앵커를 먼저 지우거나 조정하세요' };
      }
    }
    return { ok: true };
  }
  function readLineLoc() {
    const loc = sAtScrollY(scTop());
    return { s: loc.s, p: loc.p, f: loc.f, pct: Math.round(loc.f * 100) };
  }
  function paintSyncHint() {
    const hint = $('#markHint');
    if (!hint) return;
    const loc = readLineLoc();
    let txt = '읽기선: ' + loc.p + '쪽 ' + loc.pct + '%';
    if (au.ready && au.el) txt += ' · 음원 ' + fmtClockLong(au.el.currentTime || 0);
    else if (au.loading) txt += ' · 음원 준비 중';
    else if (!hasKey()) txt += ' · 전용 키 필요';
    else if (au.error) txt += ' · ' + (au.error === 'decrypt' ? '키 확인 필요' : '음원 오류');
    else txt += ' · 음원 준비 전';
    hint.textContent = txt;
  }
  function paintSync() {
    const list = $('#syncList');
    if (list) {
      const anchors = cleanAnchors(secStart).map((a) => ({ a: a, s: anchorS(a) }));
      let html = '<div class="sync-sec-head">장단 시작 <span>지금＝시작 · −1초 · +1초</span></div>';
      html += SECTIONS.map((sec, i) => {
        const base = baseStartOf(i);
        const diff = Math.abs(secStart[i] - base) >= 0.5;
        return '<div class="sync-item">' +
          '<b>' + sec.name + '</b>' +
          '<span class="sync-t">' + fmtClockLong(secStart[i]) + '</span>' +
          '<span class="sync-page">' + sec.page + '쪽' + (diff ? ' · 기본 ' + fmtClockLong(base) : '') + '</span>' +
          '<button type="button" class="sync-s" data-sec="' + i + '" data-dd="-1" aria-label="' + sec.name + ' 시작 1초 앞으로">−1초</button>' +
          '<button type="button" class="sync-s" data-sec="' + i + '" data-dd="1" aria-label="' + sec.name + ' 시작 1초 뒤로">+1초</button>' +
          '<button type="button" class="sync-s go" data-sec="' + i + '" data-dd="0">지금＝시작</button>' +
          '</div>';
      }).join('');
      html += '<div class="sync-sec-head">지금 이 자리 앵커 <span>' + anchors.length + '개 · 읽기선(화면 위 40%) 기준 · 줄 탭 앵커 포함</span></div>';
      if (anchors.length) {
        html += anchors.map((x, idx) => {
          const a = x.a;
          const isTap = a.k === 'tap' && a.li != null && LINES[a.li];
          const name = isTap ? (LINES[a.li].page + '쪽 ' + LINES[a.li].no + '번째 줄') : (a.p + '쪽 ' + Math.round(a.f * 100) + '%');
          return '<div class="sync-item anchor">' +
            '<b>' + name + (isTap ? ' <em class="tap-mark">탭</em>' : '') + '</b>' +
            '<span class="sync-t">↔ ' + fmtClockLong(a.t) + '</span>' +
            '<span class="sync-page">쪽눈금 ' + x.s.toFixed(2) + '</span>' +
            '<button type="button" class="sync-s del" data-ai="' + idx + '" aria-label="' + name + ' 앵커 삭제">삭제</button>' +
            '</div>';
        }).join('');
      } else {
        html += '<div class="sync-empty">아직 찍은 앵커가 없습니다. 화면에서 음원과 맞는 자리를 읽기선(화면 위 40%)에 두고 📍 지금 이 자리 맞춤을 누르세요.</div>';
      }
      list.innerHTML = html;
    }
    const info = $('#syncInfo');
    if (info) {
      const any = syncStore.starts.some((v) => v != null) || syncStore.anchors.length > 0;
      const nAnc = cleanAnchors(secStart).length;
      info.textContent = '음원 ' + fmtClockLong(SRC_DUR) + ' · 음반 장단 길이·오선 줄 배분 기본값' +
        (any ? ' · 손으로 맞춘 기준 있음' : '');
      const ri = $('#syncRowInfo');
      if (ri) ri.textContent = (any ? '보정 있음' : '기본 배분') + (nAnc ? ' · 앵커 ' + nAnc + '개' : '');
    }
    paintSyncHint();
  }
  function applySync() {
    saveSync();
    syncHeights();
    measure();
    paintSync();
    paintLoop();
    const t = audioActive() ? clamp(au.el.currentTime || 0, 0, totalTime) : clamp(autoT, 0, totalTime);
    autoT = t;
    /* 싱크를 바꾸면 '악보 시각 ↔ 음원 시각' 대응만 달라진다. 음원은 그 자리에 그대로 두고 악보만 새 대응으로 옮긴다. */
    smoothY = null;
    holdDrive = false;
    ignoreManualUntil = now() + 900;
    expectedScroll = scTop();
    clearHold();
    if (!drivePlaying()) {
      scrollToY(scrollAtTime(t), true);
      setCurPage(pageAtTime(t), true);
      setTimeout(() => { expectedScroll = scTop(); }, 620);
    }
    paintClock();
  }
  function captureAnchor() {
    if (!au.ready || !au.el) {
      toast(hasKey() ? '음원을 아직 준비하지 못했습니다' : '음원을 맞추려면 먼저 개인 전용 키가 있는 브라우저에서 열어 주세요');
      return;
    }
    if (au.error) { toast('음원이 준비되지 않아 앵커를 찍을 수 없습니다'); return; }
    const loc = readLineLoc();
    const s = loc.s, t = round1(clamp(au.el.currentTime || 0, 0, SRC_DUR));
    if (SECTION_S.some((b) => Math.abs(b - s) < 0.005)) {
      toast('장단 첫 쪽 맨 위입니다 · 아래 장단의 "지금＝시작"을 눌러 주세요');
      return;
    }
    if (s <= 0.002 || s >= END_S - 0.002) {
      toast('악보 맨 처음이나 맨 끝입니다 · 안쪽 자리에서 찍어 주세요');
      return;
    }
    const same = cleanAnchors(secStart).find((a) => Math.abs(anchorS(a) - s) < 0.02) || null;
    const v = validateAnchor(s, t, same);
    if (!v.ok) { toast(v.msg); return; }
    const fresh = { p: loc.p, f: Math.round(loc.f * 100000) / 100000, t: t };
    syncStore.anchors = cleanAnchors(secStart).filter((a) => Math.abs(anchorS(a) - s) >= 0.02);
    syncStore.anchors.push(fresh);
    syncStore.anchors.sort((a, b) => anchorS(a) - anchorS(b));
    applySync();
    toast('📍 ' + loc.p + '쪽 ' + loc.pct + '% ↔ ' + fmtClockLong(t) + ' 앵커를 찍었습니다');
  }
  function removeAnchor(idx) {
    const anchors = cleanAnchors(secStart);
    if (!anchors[idx]) return;
    const a = anchors[idx];
    syncStore.anchors = anchors.filter((_, i) => i !== idx);
    applySync();
    toast((a.k === 'tap' && a.li != null && LINES[a.li]
      ? (LINES[a.li].page + '쪽 ' + LINES[a.li].no + '번째 줄')
      : (a.p + '쪽 ' + Math.round(a.f * 100) + '%')) + ' 앵커를 삭제했습니다');
  }
  function calibrateSection(i) {
    if (!au.ready || !au.el || au.error) { toast('음원을 먼저 틀어 주세요'); return; }
    const t = round1(clamp(au.el.currentTime || 0, 0, SRC_DUR));
    const v = validateSectionStart(i, t);
    if (!v.ok) { toast(v.msg); return; }
    syncStore.starts[i] = t;
    applySync();
    toast(SECTIONS[i].name + ' 시작을 ' + fmtClockLong(secStart[i]) + '로 맞췄습니다');
  }
  function nudgeSection(i, d) {
    const t = round1(clamp(secStart[i] + d, 0, SRC_DUR));
    const v = validateSectionStart(i, t);
    if (!v.ok) { toast(v.msg); return; }
    syncStore.starts[i] = t;
    applySync();
    toast(SECTIONS[i].name + ' 시작 ' + fmtClockLong(secStart[i]));
  }
  function syncReset() {
    syncStore.starts = [null, null, null, null];
    syncStore.anchors = [];
    tapStack = [];
    tapNext = 0;
    applySync();
    paintTapInfo();
    toast('싱크를 처음 상태(음반 장단 길이·오선 줄 배분)로 되돌렸습니다');
  }
  function syncJsonObject() {
    const ps = {};
    for (let p = 1; p <= PAGES + 1; p++) ps[String(p)] = Math.round(pageStart[p] * 10) / 10;
    const sectionStarts = {};
    for (let i = 0; i < 4; i++) sectionStarts[SECTIONS[i].name] = Math.round(secStart[i] * 10) / 10;
    const lineStarts = {};          // 쪽 → 그 쪽 오선 줄들의 시작 시각(초) — 코드에 그대로 붙여넣기 좋은 형식
    for (let p = 1; p <= PAGES; p++) {
      lineStarts[String(p)] = (linesByPage[p] || []).map((l) => Math.round(l.tStart * 10) / 10);
    }
    const lines = LINES.map((l, i) => ({
      n: i + 1, page: l.page, line: l.no,
      top: Math.round(l.top * 10) / 10, bottom: Math.round(l.bottom * 10) / 10,
      time: Math.round(l.tStart * 10) / 10
    }));
    return {
      totalTime: Math.round(SRC_DUR * 100) / 100,
      sectionStarts: sectionStarts,
      anchors: cleanAnchors(secStart).map((a) => {
        const o = {
          page: a.p,
          fraction: a.f,
          percent: Math.round(a.f * 1000) / 10,
          s: Math.round(anchorS(a) * 1000) / 1000,
          time: Math.round(a.t * 10) / 10
        };
        if (a.k === 'tap' && a.li != null) { o.kind = 'lineTap'; o.line = a.li + 1; }
        return o;
      }),
      pageStart: ps,
      lineStarts: lineStarts,
      lines: lines
    };
  }
  function copySyncTable() {
    const txt = JSON.stringify(syncJsonObject(), null, 2);
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = txt; ta.setAttribute('readonly', '');
        ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? '📋 싱크표를 클립보드에 복사했습니다' : '복사하지 못했습니다 · 다시 시도해 주세요');
      } catch (e) { toast('복사하지 못했습니다 · 다시 시도해 주세요'); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(() => toast('📋 싱크표를 클립보드에 복사했습니다')).catch(fallback);
    } else fallback();
  }

  // ---------- 🎯 간편 탭 싱크 (베타 핵심 3) ----------
  /* 모드를 켜고 다음 줄로 넘어갈 때마다 큰 [다음 줄 찍기](Space)를 한 번씩 탭하면
     지금 재생 시각(음원 currentTime 또는 악보만 타이머 autoT)이 다음 줄(top)의 시작 시각 앵커로 기록된다.
     앵커는 기존 싱크 저장소(syncStore.anchors)에 k:'tap' 으로 들어가고, 즉시 곡선·줄 타임라인·하이라이트·
     줄 터치 점프에 반영된다. 실행취소로 마지막 기록을 지우고 그 줄을 다시 찍게 한다. */
  let tapSyncOn = false;
  let tapNext = 0;
  let tapStack = [];
  function tapAnchorCount() { return cleanAnchors(secStart).filter((a) => a.k === 'tap').length; }
  function paintTapInfo() {
    const info = $('#tsInfo');
    if (!info) return;
    if (!tapSyncOn) return;
    const l = LINES[tapNext];
    const n = tapAnchorCount();
    info.textContent = (l ? ('찍을 줄: ' + l.page + '쪽 ' + l.no + '번째 줄') : '모든 줄 기록됨') + (n ? ' · 기록 ' + n + '줄' : '');
    const btn = $('#tsTap'); if (btn) btn.disabled = !l;
    const undo = $('#tsUndo'); if (undo) undo.disabled = !n;
  }
  function setTapSync(on) {
    tapSyncOn = !!on;
    const bar = $('#tapSync');
    if (bar) bar.hidden = !tapSyncOn;
    const b = $('#btnTapSync');
    if (b) { b.classList.toggle('on', tapSyncOn); b.setAttribute('aria-pressed', String(tapSyncOn)); }
    const f = $('#fsTap');
    if (f) { f.classList.toggle('on', tapSyncOn); f.setAttribute('aria-pressed', String(tapSyncOn)); f.setAttribute('aria-label', tapSyncOn ? '간편 탭 싱크 끄기' : '간편 탭 싱크 켜기'); }
    document.body.classList.toggle('tap-on', tapSyncOn);
    if (tapSyncOn) {
      const playing = drivePlaying();
      /* 재생 중이면 '다음 줄'부터, 멈춰 있으면 지금 보고 있는(하이라이트된) 줄부터 찍을 줄로 잡는다 */
      const li = playing ? lineIndexAtTime(scoreTimeNow()) : (curLine >= 0 ? curLine : lineAtReadLine());
      tapNext = clamp(playing ? li + 1 : li, 0, Math.max(0, LINES.length - 1));
      toast('🎯 간편 탭 싱크 켜짐 · 줄이 바뀌는 순간 [줄 시작 찍기] 또는 Space · 줄을 누르면 그 줄이 찍을 줄');
    }
    paintTapInfo();
  }
  function recordTap() {
    if (!tapSyncOn) return;
    if (!LINES.length) return;
    const tNow = scoreTimeNow();
    if (!drivePlaying() && !(tNow > 0.05)) {
      toast('먼저 ▶ 재생을 눌러 음원(또는 악보 타이머)을 흘려 보내 주세요');
      return;
    }
    const l = LINES[tapNext];
    if (!l) { toast('마지막 줄까지 기록했습니다 · [↩ 실행취소]로 되돌릴 수 있습니다'); return; }
    const s = l.topS;
    const t = round1(clamp(tNow, 0, SRC_DUR));
    const same = cleanAnchors(secStart).find((a) => Math.abs(anchorS(a) - s) < 0.02) || null;
    const v = validateAnchor(s, t, same);
    if (!v.ok) { toast('⚠ ' + v.msg); return; }
    const fFrac = Math.round((l.top / imgH(l.page)) * 100000) / 100000;
    /* 이 앵커를 찍으면 앞뒤 줄 간격이 무너지는지 미리 시험해 본다(한 줄 어긋나게 찍힌 기록 차단) */
    const trial = cleanAnchors(secStart)
      .filter((a) => Math.abs(anchorS(a) - s) >= 0.02)
      .map((a) => ({ p: a.p, f: a.f, t: a.t, s: anchorS(a), k: a.k, li: a.li }));
    trial.push({ p: l.page, f: fFrac, t: t, s: s, k: 'tap', li: l.idx });
    trial.sort((a, b) => a.s - b.s);
    const collapsed = findCollapsedLine(trial);
    buildCurve();
    if (collapsed >= 0) {
      const nowLi = lineIndexAtTime(t);
      toast('⚠ ' + lineLabel(l.idx) + '을 ' + fmtClockLong(t) + '에 찍으면 ' + lineLabel(collapsed) +
        ' 줄 간격이 무너집니다' + (nowLi !== l.idx ? ' · 지금 재생 중인 줄은 ' + lineLabel(nowLi) + '입니다 — 그 줄을 누르면 찍을 줄이 됩니다' : ' · 시각을 다시 확인해 주세요'));
      return;
    }
    const fresh = { p: l.page, f: fFrac, t: t, k: 'tap', li: l.idx };
    syncStore.anchors = cleanAnchors(secStart).filter((a) => Math.abs(anchorS(a) - s) >= 0.02);
    syncStore.anchors.push(fresh);
    syncStore.anchors.sort((a, b) => anchorS(a) - anchorS(b));
    tapStack.push({ li: l.idx, t: t });
    const prevIdx = l.idx;
    tapNext = clamp(l.idx + 1, 0, LINES.length - 1);
    applySync();
    setCurLine(prevIdx);
    const nx = LINES[tapNext];
    toast('✅ ' + lineLabel(prevIdx) + ' = ' + fmtClockLong(t) + (nx && tapNext > prevIdx ? ' · 다음 찍을 줄 ' + lineLabel(tapNext) : ' · 마지막 줄'));
    paintTapInfo();
  }
  function undoTap() {
    const taps = cleanAnchors(secStart).filter((a) => a.k === 'tap');
    if (!taps.length) { toast('되돌릴 탭 기록이 없습니다'); return; }
    let last = tapStack.length ? tapStack.pop() : null;
    if (!last) {
      const sorted = taps.slice().sort((a, b) => (Number(a.li) || 0) - (Number(b.li) || 0));
      const a = sorted[sorted.length - 1];
      last = { li: Number(a.li), t: a.t };
    }
    const li = clamp(Number(last.li) || 0, 0, LINES.length - 1);
    syncStore.anchors = syncStore.anchors.filter((a) => !(a.k === 'tap' && Number(a.li) === li));
    tapNext = li;
    applySync();
    paintTapInfo();
    toast('↩ ' + lineLabel(li) + ' 기록을 지웠습니다 · 다시 ' + lineLabel(li) + ' 차례');
  }

  // ---------- 시작 ----------
  function syncHeights() {
    const top = $('.top'), dock = $('#dock');
    const root = document.documentElement.style;
    if (top) root.setProperty('--head-h', top.offsetHeight + 'px');
    if (dock) root.setProperty('--dock-h', dock.offsetHeight + 'px');
  }
  function onLinkClick() {
    if (!hasKey()) {
      toast('개인 전용 음원입니다 · 전용 링크(#k=…)로 한 번 열면 이 브라우저에 키가 저장됩니다');
      return;
    }
    if (au.loading) { toast('음원을 준비하는 중입니다 · 잠시 뒤 다시 눌러 주세요'); return; }
    if (au.error) {
      if (au.error === 'decrypt') {
        toast('저장된 키로 음원을 열지 못했습니다 · 새 전용 링크로 다시 열어 주세요');
      } else {
        au.error = null; au.ready = false;
        loadAudio();
        toast('음원을 다시 불러옵니다');
      }
      return;
    }
    if (au.ready) setLinked(true);
    resetIdle();
  }

  function init() {
    captureKeyFromHash();
    loadStoredKey();
    bindAudio();
    renderPages();

    // 장단 칩 · 구간 select (백대웅 채보와 같은 줄)
    $('#stageChips').innerHTML = SECTIONS.map((s) =>
      '<button type="button" class="chip" data-name="' + s.name + '" data-page="' + s.page + '">' +
      s.name + '<em>' + s.page + '쪽</em></button>').join('');
    const secSel = $('#secAll');
    if (secSel) {
      secSel.innerHTML = SECTIONS.map((s) =>
        '<option value="' + s.page + '">' + s.page + '쪽 · ' + s.name + ' (' + s.meter + ')</option>').join('');
      secSel.addEventListener('change', () => {
        const sec = SECTIONS.find((s) => String(s.page) === String(secSel.value));
        if (sec) applySection(sec, true);
      });
    }
    $$('#stageChips .chip').forEach((b) => b.addEventListener('click', () => {
      const sec = SECTIONS.find((s) => s.name === b.dataset.name);
      if (sec) applySection(sec, true);
    }));

    const btnPrev = $('#btnPrev');
    if (btnPrev) btnPrev.addEventListener('click', () => scrollToPage(curPage - 1));
    const btnNext = $('#btnNext');
    if (btnNext) btnNext.addEventListener('click', () => scrollToPage(curPage + 1));
    const pageInput = $('#pageInput');
    if (pageInput) pageInput.addEventListener('change', (e) => scrollToPage(Number(e.target.value) || 1));

    // 전체화면 (백대웅 채보와 같은 전체화면 버튼·플로팅 버튼)
    $('#btnFs').addEventListener('click', enterFullscreen);
    $('#fsExit').addEventListener('click', exitFullscreen);
    document.addEventListener('fullscreenchange', onNativeFsChange);
    document.addEventListener('webkitfullscreenchange', onNativeFsChange);

    // 재생·속도·소리
    $('#btnPlay').addEventListener('click', play);
    $('#btnPause').addEventListener('click', pause);
    $('#btnStop').addEventListener('click', stop);
    $('#btnSmooth').addEventListener('click', () => setSmooth(!smoothOn));
    $('#fsPlay').addEventListener('click', () => { playToggle(); });
    $('#srcReal').addEventListener('click', onLinkClick);
    $('#srcOff').addEventListener('click', () => {
      if (au.ready) { if (au.linked) setLinked(false); }
      else toast('개인 전용 키가 없어 악보만(타이머 스크롤)으로 동작합니다');
    });
    const tempo = $('#tempo');
    if (tempo) {
      tempo.value = String(Math.round(rate * 100));
      tempo.addEventListener('input', (e) => setRate(Number(e.target.value) / 100));
      tempo.addEventListener('change', () => setRate(rate, { announce: true }));
    }
    const btnTempoReset = $('#btnTempoReset');
    if (btnTempoReset) btnTempoReset.addEventListener('click', () => { if (tempo) tempo.value = '100'; setRate(1, { announce: true }); });

    // 음정(키) 조절 — 반음 −1 / ＋1 · 미세 −10¢ / ＋10¢ · 0 초기화
    const bindPitch = (id, fn) => { const b = $(id); if (b) b.addEventListener('click', fn); };
    bindPitch('#btnPitchDown', () => nudgePitch(-PITCH_SEMI_STEP, { announce: true }));
    bindPitch('#btnPitchUp', () => nudgePitch(PITCH_SEMI_STEP, { announce: true }));
    bindPitch('#btnPitchFineDown', () => nudgePitch(-PITCH_FINE_STEP, { announce: true }));
    bindPitch('#btnPitchFineUp', () => nudgePitch(PITCH_FINE_STEP, { announce: true }));
    bindPitch('#btnPitchReset', () => setPitchCents(0, { announce: true }));
    paintPitch();

    // 싱크 맞춤
    const panel = $('#syncPanel');
    const syncBtn = $('#btnSync');
    const toggleSync = (on) => {
      panel.hidden = !on;
      syncBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      syncBtn.classList.toggle('on', on);
      reanchorLayout();
      if (on) paintSync();
    };
    syncBtn.addEventListener('click', () => toggleSync(panel.hidden));
    $('#syncClose').addEventListener('click', () => toggleSync(false));
    $('#markHere').addEventListener('click', captureAnchor);
    $('#syncCopy').addEventListener('click', copySyncTable);
    $('#syncReset').addEventListener('click', syncReset);
    $('#btnSyncHere').addEventListener('click', captureAnchor);
    $('#btnSyncClear').addEventListener('click', syncReset);
    $('#btnSyncExport').addEventListener('click', copySyncTable);
    $('#syncList').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ai != null) { removeAnchor(Number(b.dataset.ai)); return; }
      const i = Number(b.dataset.sec);
      const d = Number(b.dataset.dd);
      if (!d) calibrateSection(i); else nudgeSection(i, d);
    });

    // 메트로놈
    const mbpm = $('#metroBpm');
    mbpm.addEventListener('input', (e) => {
      setTempo(Number(e.target.value), true);
      if (M.on) { M.nextTime = 0; }
    });
    $('#btnMetroBpmUp').addEventListener('click', () => { setTempo(M.bpm + 2, true); if (M.on) M.nextTime = 0; });
    $('#btnMetroBpmDown').addEventListener('click', () => { setTempo(M.bpm - 2, true); if (M.on) M.nextTime = 0; });
    $('#btnMetroBpmReset').addEventListener('click', () => { M.sec.bpmUser = null; setTempo(M.sec.bpm, false); if (M.on) M.nextTime = 0; });

    const btnMetro = $('#btnMetro');
    if (btnMetro) btnMetro.addEventListener('click', () => { M.on ? metroStop() : metroStart(); });
    const metroVol = $('#metroVol');
    if (metroVol) metroVol.addEventListener('input', (e) => {
      M.vol = Number(e.target.value) / 100;
      if (M.gain) M.gain.gain.value = M.vol * 0.9;
    });
    $('#btnSub').addEventListener('click', (e) => {
      M.sub = !M.sub;
      e.currentTarget.classList.toggle('on', M.sub);
      e.currentTarget.setAttribute('aria-pressed', M.sub ? 'true' : 'false');
      buildDots();
      if (M.on) { metroStop(); metroStart(); }
    });
    $('#btnFollow').addEventListener('click', (e) => {
      followPage = !followPage;
      e.currentTarget.classList.toggle('on', followPage);
      e.currentTarget.setAttribute('aria-pressed', followPage ? 'true' : 'false');
    });

    // 구간 반복 (줄=장단 단위) — 배지·빠른 칩·해제
    $('#btnLoop').addEventListener('click', toggleLoopButton);
    const fsLoopBtn = $('#fsLoop');
    if (fsLoopBtn) fsLoopBtn.addEventListener('click', toggleLoopButton);
    [[$('#loopQ1'), 1], [$('#loopQ2'), 2], [$('#loopQ3'), 3]].forEach((pair) => {
      if (pair[0]) pair[0].addEventListener('click', () => setLoopFromAnchor(pair[1]));
    });
    const loopClearBtn = $('#loopClear');
    if (loopClearBtn) loopClearBtn.addEventListener('click', () => clearLoop());
    const loopGuideCancel = $('#loopGuideCancel');
    if (loopGuideCancel) loopGuideCancel.addEventListener('click', () => clearLoop({ msg: '반복 구간 고르기 취소' }));

    bindTapTurn();
    bindManualScroll();

    // 🎯 간편 탭 싱크 바
    const btnTapSync = $('#btnTapSync');
    if (btnTapSync) btnTapSync.addEventListener('click', () => setTapSync(!tapSyncOn));
    const fsTap = $('#fsTap');
    if (fsTap) fsTap.addEventListener('click', () => setTapSync(!tapSyncOn));
    const tsTap = $('#tsTap');
    if (tsTap) tsTap.addEventListener('click', (e) => { recordTap(); if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); });
    const tsUndo = $('#tsUndo');
    if (tsUndo) tsUndo.addEventListener('click', (e) => { undoTap(); if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); });
    const tsDone = $('#tsDone');
    if (tsDone) tsDone.addEventListener('click', () => setTapSync(false));
    const tsCopy = $('#tsCopy');
    if (tsCopy) tsCopy.addEventListener('click', copySyncTable);
    const tsPrev = $('#tsPrev');
    if (tsPrev) tsPrev.addEventListener('click', () => { tapNext = clamp(tapNext - 1, 0, Math.max(0, LINES.length - 1)); paintTapInfo(); });
    const tsNextB = $('#tsNext');
    if (tsNextB) tsNextB.addEventListener('click', () => { tapNext = clamp(tapNext + 1, 0, Math.max(0, LINES.length - 1)); paintTapInfo(); });

    applySection(SECTIONS[0], false);
    /* 저장된 탭 싱크 앵커가 줄 배분을 무너뜨리고 있으면(한 줄 어긋나게 찍힌 기록) 그 기록을 지운다 */
    const removedAnchors = sanitizeStoredAnchors();
    window.addEventListener('scroll', onScroll, { passive: true });
    scoreEl.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      syncHeights();
      measure();
      if (drivePlaying()) { ignoreManualUntil = now() + 400; autoLast = 0; smoothY = null; setScroll(followScrollAt(autoT)); }
      paintSpeed();
      if ($('#syncPanel') && !$('#syncPanel').hidden) paintSyncHint();
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { syncHeights(); measure(); });

    // 키보드: ←/→ 쪽 넘김, Space 재생/정지(간편 탭 싱크 중에는 다음 줄 찍기), Esc 전체화면, Backspace 실행취소
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (tapSyncOn && (e.key === ' ' || e.key === 'Spacebar')) { recordTap(); e.preventDefault(); return; }
      if (tapSyncOn && e.key === 'Backspace') { undoTap(); e.preventDefault(); return; }
      if (e.key === 'ArrowRight') { scrollToPage(curPage + 1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { scrollToPage(curPage - 1); e.preventDefault(); }
      else if (e.key === ' ' || e.key === 'Spacebar') { playToggle(); e.preventDefault(); }
      else if (e.key === 'Escape') {
        if (loopPickA >= 0) clearLoop({ msg: '반복 구간 고르기 취소' });
        if (isFs()) exitFullscreen();
      }
    });

    try { if (localStorage.getItem(SMOOTH_KEY) === '0') smoothOn = false; } catch (e) { /* 무시 */ }
    paintSmooth();
    paintSync();
    paintTransport();
    paintLoop();
    syncHeights();
    requestAnimationFrame(() => {
      syncHeights(); measure(); paintSync(); paintSpeed(); paintClock(); paintTransport(); paintLoop();
      setCurLine(lineAtReadLine());
      if (removedAnchors) toast('⚠ 잘못 찍힌 탭 싱크 기록 ' + removedAnchors + '개를 지우고 줄 배분을 되돌렸습니다');
    });
    onScroll();
    paintClock();
    if (au.keyB64) loadAudio();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SanjoApp = {
    SECTIONS, SEC_META, sectionOfPage, pagesIn, pageTimeSec, baseStartOf,
    get page() { return curPage; },
    get section() { return curSec; },
    get autoOn() { return autoOn; },
    get rate() { return rate; },
    get fsMode() { return isFs() ? 'css' : null; },
    get fullscreen() { return isFs(); },
    get playing() { return drivePlaying(); },
    get smoothOn() { return smoothOn; },
    play, pause, stop, setSmooth,
    pagePxPerSec, setRate, scrollToPage, autoStart, autoStop,
    K_READ, scrollAtTime, timeAtScroll, pageAtTime, pageStart, anchor,
    pageMusicSpan, defaultSectionKnots,
    get totalTime() { return totalTime; },
    get secStart() { return secStart.slice(); },
    get secEnd() { return secEnd.slice(); },
    get srcDur() { return SRC_DUR; },
    get time() { return scoreTimeNow(); },
    get bandH() { return bandH; },
    get readLine() { return readLineY(); },
    pageBaseFor(p) { measure(); return pageBase(p); },
    // 베타 — 오선 줄 · 현재 줄 하이라이트 · 간편 탭 싱크
    LINES,
    linesByPage,
    get lineCount() { return LINES.length; },
    get curLine() { return curLine; },
    get curLineInfo() { return curLine >= 0 && LINES[curLine] ? { idx: curLine, page: LINES[curLine].page, no: LINES[curLine].no } : null; },
    lineAtTime, lineAtReadLine, lineLabel, jumpToLine, setCurLine,
    // 구간 반복 (줄=장단 단위 · 2026-12-28)
    get loopOn() { return loopOn; },
    get loopRange() {
      const lb = (loopOn && loopRange) ? loopBoundsT() : null;
      if (!lb) return null;
      return { a: lb.a, b: lb.b, start: lb.start, end: lb.end, count: lb.count, label: loopLineLabel(lb.a, lb.b), short: loopShortLabel(lb.a, lb.b) };
    },
    get loopPick() { return loopPickA; },
    loopBoundsT, loopAnchorLine, gotoLoopStart, setLoopRange, setLoopFromAnchor, clearLoop, toggleLoopButton, onLineLoopTap, paintLoop,
    get tapSyncOn() { return tapSyncOn; },
    get tapNext() { return tapNext; },
    setTapSync, recordTap, undoTap, paintTapInfo,
    get tapAnchorCount() { return tapAnchorCount(); },
    // 개인 전용 음원
    audio: au,
    get audioReady() { return au.ready; },
    get audioActive() { return audioActive(); },
    get audioLoading() { return au.loading; },
    get audioError() { return au.error; },
    get linked() { return au.linked; },
    get hasKey() { return hasKey(); },
    playToggle, setLinked, seekScore, seekAudio, loadAudio, playAudio, pauseAudio,
    // 음정(키)
    get pitch() { return pitchSemis(); },
    get pitchCents() { return pitchCents; },
    get pitchRatio() { return pitchRatio(); },
    get shiftKind() { return shiftKind; },
    get pitchRange() { return [PITCH_MIN, PITCH_MAX]; },
    get pitchCentsRange() { return [PITCH_C_MIN, PITCH_C_MAX]; },
    setPitch, setPitchCents, nudgePitch, probeShift, ensureAudioGraph, resumeAudio, applyShiftRatio,
    // 스크롤(중앙 유지)
    get hold() { return holdOn ? { y: holdY, untilS: holdUntilS } : null; },
    followScrollAt, armHoldAt, clearHold,
    // 싱크
    get syncStarts() { return syncStore.starts.slice(); },
    get anchors() { return cleanAnchors(secStart).map((a) => ({ p: a.p, f: a.f, t: a.t, s: anchorS(a), k: a.k || '', li: a.li })); },
    get curvePoints() { return curve.map((c) => ({ s: c.s, t: c.t, kind: c.kind })); },
    captureAnchor, removeAnchor, calibrateSection, nudgeSection, applySync, syncReset, syncJson: syncJsonObject,
    scrollToTime(t) { measure(); clearHold(); const y = scrollAtTime(clamp(t, 0, totalTime)); setScroll(y); return y; },
    seek(sec) { return seekScore(sec); },
    get progress() { return clamp(scoreTimeNow() / totalTime, 0, 1); },
    get autoPage() { return pageAtTime(scoreTimeNow()); },
    pxPerSec() { return pagePxPerSec(curPage) * rate; }
  };
})();
