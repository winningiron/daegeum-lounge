/* 이용구 채보 이생강류 대금산조 — 손사보 35쪽 화면
   · 개인 전용 암호화 음원(AES-GCM, <audio id="realAudio">) — 재생·탐색·배속 양방향 싱크
   · 전체화면(브라우저 Fullscreen + 모바일 폴백)
   · 탭으로 쪽 넘김
   · 음원 없이 쓰는 타이머 스크롤(장단별 기본 속도) + 0.50~2.00× 배속
   · 장단 시작 시각 / 현재 읽기 위치(임의 좌표) 앵커 싱크 (localStorage)
   · 장단별 메트로놈 */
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
  const BASE_SUM = 887.9 + 660.0 + 507.0 + 533.1;   // 2588.0초 — 백대웅 채보 전체
  const SECTION_S = SECTIONS.map((s) => s.page - 1);  // [0, 8, 17, 26] — 쪽눈금(쪽-1)
  const END_S = PAGES;                                // 35 — 마지막 쪽 끝
  const FALLBACK_DUR = 3130.919;                      // 실제 음원 길이 약 52:10.9
  let SRC_DUR = FALLBACK_DUR;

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
  const AUDIO_ENC = 'audio/sanjo-master.m4a.enc';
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

  // ---------- 장단 시작 시각 & 임의 앵커 싱크 ----------
  const SYNC_KEY = 'sanjo.yonggu.sync';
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
        syncStore.anchors = o.anchors.map((a) => {
          const p = clamp(Math.round(Number(a && a.p) || 1), 1, PAGES);
          const f = clamp(Number(a && a.f) || 0, 0, 1);
          const t = Number(a && a.t);
          return isFinite(t) ? { p: p, f: Math.round(f * 1000) / 1000, t: Math.round(clamp(t, 0, 36000) * 10) / 10 } : null;
        }).filter(Boolean);
      }
    }
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }

  let secStart = [0, 0, 0, 0];
  let secEnd = [0, 0, 0, 0];
  let curve = [];                       // [{s(쪽눈금), t(음원초)}] — 시간·좌표 모두 오름차순
  const anchorS = (a) => clamp((a.p - 1) + clamp(a.f || 0, 0, 1), 0, END_S);

  function baseStarts() {              // 백대웅 비율 → 장단이 끝나는 시각 (마지막 = SRC_DUR)
    let acc = 0;
    const out = [];
    for (const s of SECTIONS) { acc += SEC_META[s.name].total; out.push(SRC_DUR * acc / BASE_SUM); }
    return out;
  }
  function baseStartOf(i) {
    const ends = baseStarts();
    return i === 0 ? 0 : ends[i - 1];
  }
  function buildTimeline() {
    const ends = baseStarts();
    const starts = [0, ends[0], ends[1], ends[2]];
    for (let i = 0; i < 4; i++) if (syncStore.starts[i] != null) starts[i] = syncStore.starts[i];
    starts[0] = clamp(starts[0], 0, SRC_DUR - 240);
    for (let i = 1; i < 4; i++) starts[i] = clamp(starts[i], starts[i - 1] + 20, SRC_DUR - 20 * (4 - i));
    for (let i = 0; i < 4; i++) {
      secStart[i] = starts[i];
      secEnd[i] = (i < 3) ? starts[i + 1] : SRC_DUR;
    }
  }
  function cleanAnchors(starts) {
    const sorted = syncStore.anchors.map((a) => ({ p: a.p, f: clamp(a.f || 0, 0, 1), t: Number(a.t), s: anchorS(a) }))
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
    return out.map((a) => ({ p: a.p, f: a.f, t: Math.round(a.t * 10) / 10 }));
  }
  function buildCurve() {
    const cleaned = cleanAnchors(secStart);
    const pts = [];
    for (let i = 0; i < 4; i++) pts.push({ s: SECTION_S[i], t: secStart[i], kind: 'sec', i: i });
    pts.push({ s: END_S, t: SRC_DUR, kind: 'end' });
    for (const a of cleaned) pts.push({ s: anchorS(a), t: a.t, kind: 'anchor', a: a });
    pts.sort((a, b) => a.s - b.s);
    curve = pts;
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
    wrap.innerHTML = '';
    M.dots = [];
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
    btn.textContent = '메트로놈 정지';
    btn.setAttribute('aria-pressed', 'true');
  }

  function metroStop() {
    M.on = false;
    if (M.timer) { clearInterval(M.timer); M.timer = null; }
    if (window.ScreenWake) window.ScreenWake.hold('metro', false);
    M.dots.forEach((d) => d.classList.remove('on', 'strong'));
    const btn = $('#btnMetro');
    btn.textContent = '메트로놈 시작';
    btn.setAttribute('aria-pressed', 'false');
  }

  function tempoLabel() {
    const q = Math.round(M.bpm * 1.5);
    return M.sec.unit + '=' + M.bpm + ' · ♩=' + q;
  }

  function setTempo(bpm, remember) {
    M.bpm = clamp(Math.round(bpm), 20, 180);
    $('#tempo').value = M.bpm;
    $('#tempoOut').textContent = tempoLabel();
    if (remember) M.sec.bpmUser = M.bpm;
  }

  function applySection(sec, jump) {
    curSec = sec;
    M.sec = sec;
    buildDots();
    setTempo(sec.bpmUser || sec.bpm);
    $('#tempo').min = 20;
    $('#tempo').max = 180;
    $$('#metroSecs .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
    $$('#secChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
    $('#curSec').textContent = sec.name;
    $('#fsSec').textContent = sec.name;
    paintSpeed();
    if (jump) scrollToPage(sec.page);
  }

  // ---------- 전체화면 / 스크롤 컨테이너 ----------
  const stage = document.getElementById('viewScan');
  const scanScroll = document.getElementById('scanScroll');   // 전체화면에서 악보가 실제로 스크롤되는 상자
  let fsMode = null;             // null | 'native' | 'fallback'

  const isFs = () => !!fsMode;
  /* 전체화면에서는 #viewScan 은 화면을 채우는 틀일 뿐 스크롤하지 않고, 그 안의
     .scan-scroll 이 스크롤 상자다. 조작 바(#fsBar)는 그 틀 안의 절대 위치에 있어
     스크롤과 상관없이 화면 맨 위 같은 자리에 머문다. */
  function scEl() { return fsMode ? scanScroll : null; }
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
    if (isFs()) {
      // 전체화면 맨 위 조작 바에 쪽 위쪽이 가리지 않도록 그 높이만큼 띄운다
      const bar = $('#fsBar');
      return (bar && !bar.hidden ? bar.offsetHeight : 44) + 12;
    }
    const top = $('.top'), jump = $('.jumpbar'), read = $('.readbar');
    return (top ? top.offsetHeight : 0) + (jump ? jump.offsetHeight : 0) + (read ? read.offsetHeight : 0);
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
  const K_READ = 0.47;           // 연주하는 자리를 가시 영역의 47%에 둔다(백대웅 채보와 같은 자리)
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
  }
  function measureBand() {
    const head = headHeight();
    if (isFs()) { bandH = Math.max(120, scHeight() - head); return; }
    const dock = $('#dock');
    bandH = Math.max(120, scHeight() - head - (dock ? dock.offsetHeight : 0));
  }
  function readLineY() { return headHeight() + bandH * K_READ; }   // 연주하는 자리의 세로 위치
  // 마지막 쪽 끝까지 연주 자리로 지나갈 수 있도록 악보 아래에 빈 자리를 둔다
  function sizeTail() {
    const tail = document.getElementById('tail');
    if (!tail) return;
    const h = Math.max(0, Math.round(scHeight() - readLineY()) + 24);
    if (tail.style.height !== h + 'px') tail.style.height = h + 'px';
  }
  // 장단 경계 + 사용자가 찍은 앵커로 시간↔쪽눈금 곡선을 만들고, 쪽별 시작 시각 표를 다시 채운다
  function buildTable() {
    buildTimeline();
    buildCurve();
    for (let p = 1; p <= PAGES; p++) pageStart[p] = tAtS(p - 1);
    pageStart[PAGES + 1] = SRC_DUR;
    totalTime = SRC_DUR;
    const K = readLineY();
    for (let p = 1; p <= PAGES; p++) anchor[p] = (pageTop.get(p) || 0) - K;
    anchor[PAGES + 1] = anchor[PAGES] + (pageSpan.get(PAGES) || 0);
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

  // 배속 (0.50 ~ 2.00×) — 실제 <audio> 재생 속도에 그대로 들어간다
  const RATE_KEY = 'sanjo.autoRate';
  const RATE_MIN = 0.5, RATE_MAX = 2, RATE_STEP = 0.05, RATE_BTN = 0.1;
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
    const t = clamp(autoT, 0, totalTime);
    if (Math.abs((au.el.currentTime || 0) - t) > 1.5) seekAudio(t);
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

  // ---------- 상태 표시 ----------
  function paintTransport() {
    const active = audioActive();
    const playing = active ? audioPlayingNow() : autoOn;
    const b = $('#btnAuto');
    if (b) {
      b.textContent = active ? (playing ? '⏸ 정지' : '▶ 재생')
        : (autoOn ? '⏸ 자동 스크롤 정지' : '▶ 자동 스크롤');
      b.setAttribute('aria-pressed', playing ? 'true' : 'false');
      b.classList.toggle('on', playing);
    }
    const f = $('#fsAuto');
    if (f) {
      f.textContent = active ? (playing ? '⏸ 정지' : '▶ 재생')
        : (autoOn ? '⏸ 정지' : '▶ 스크롤 시작');
      f.setAttribute('aria-pressed', playing ? 'true' : 'false');
      f.classList.toggle('on', playing);
    }
    const l = $('#btnLink');
    if (l) {
      l.classList.remove('on', 'needkey');
      l.setAttribute('aria-busy', 'false');
      if (!hasKey()) {
        l.textContent = '개인 전용 키 필요';
        l.classList.add('needkey');
        l.setAttribute('aria-pressed', 'false');
        l.title = '개인 전용 음원입니다 · 전용 링크(#k=…)로 한 번 열면 이 브라우저에 키가 저장됩니다';
      } else if (au.loading) {
        l.textContent = '⏳ 음원 준비 중';
        l.setAttribute('aria-busy', 'true');
        l.setAttribute('aria-pressed', 'false');
        l.title = '암호화된 음원을 불러와 복호화하는 중입니다';
      } else if (au.error) {
        l.textContent = au.error === 'decrypt' ? '⚠ 키 확인 필요' : '⚠ 음원 다시 불러오기';
        l.classList.add('needkey');
        l.setAttribute('aria-pressed', 'false');
        l.title = au.error === 'decrypt' ? '저장된 키로 음원을 열지 못했습니다 · 새 전용 링크로 다시 열어 주세요' : '음원을 다시 불러옵니다';
      } else if (au.ready) {
        l.textContent = au.linked ? '🔊 음원' : '🔇 악보만';
        l.classList.toggle('on', !!au.linked);
        l.setAttribute('aria-pressed', au.linked ? 'true' : 'false');
        l.title = '개인 전용 음원을 켜고 끕니다';
      } else {
        l.textContent = '⏳ 음원 준비 중';
        l.setAttribute('aria-busy', 'true');
      }
    }
  }
  function paintClock() {
    const t = scoreTimeNow();
    const b = $('#fsTime');
    if (b) b.textContent = fmtClockLong(t);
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
    const basis = sec.name + ' 1장단 ' + meta.per.toFixed(2) + '초(' + meta.tempo + ', 백대웅) · 음원 ' +
      fmtClockLong(secStart[i]) + '~' + fmtClockLong(secEnd[i]) + (audioActive() ? ' · 실음원' : ' · 악보만');
    const out = $('#spdOut');
    if (out) {
      const wide = window.innerWidth >= 560;
      out.textContent = (wide ? sec.name + ' · ' : '') + '1쪽 ' + fmtClock(perPage) + ' · ' + fmtRate() +
        ' · ' + fmtClockLong(t) + (wide ? ' / ' + fmtClockLong(SRC_DUR) : '');
      out.title = basis + ' · 쪽 평균 ' + px.toFixed(1) + 'px/s · 47% 자리로 쭉 흐름';
    }
    const f = $('#fsSpdOut');
    if (f) {
      f.textContent = fmtRate();
      f.title = basis + ' · 쪽 평균 ' + px.toFixed(1) + 'px/s';
    }
    const spd = $('#spd');
    if (spd && Number(spd.value) !== rate) spd.value = rate;
  }
  function setRate(v, opts) {
    const r = clamp(Math.round(v / RATE_STEP) * RATE_STEP, RATE_MIN, RATE_MAX);
    rate = Math.round(r * 100) / 100;
    try { localStorage.setItem(RATE_KEY, rate.toFixed(2)); } catch (e) { /* 무시 */ }
    applyRate();
    paintSpeed();
    if (opts && opts.announce) {
      toast('배속 ' + fmtRate() + ' · 1쪽 ' + fmtClock(pageTimeSec(curPage) / rate));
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
  // 시각 t(초)에 있어야 할 스크롤 좌표 — 장단 경계·앵커 사이를 구간 선형 보간
  function scrollAtTime(t) {
    return scrollYAtS(sAtTime(t));
  }
  // 스크롤 좌표 → 시각 t(초)
  function timeAtScroll(y) {
    return tAtS(sAtScrollY(y).s);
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
      if (Math.abs(t - scoreTimeNow()) > 1.5) seekScore(t);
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
    autoT = timeAtScroll(scTop());
    autoSec = sectionOfPage(pageAtTime(autoT));
    autoOn = true;
    autoLast = 0;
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
  function autoStep(ts) {
    if (!autoOn) return;
    if (!autoLast) autoLast = ts;
    let dt = (ts - autoLast) / 1000;
    autoLast = ts;
    const cur = scTop();
    if (smoothY !== null && Math.abs(cur - expectedScroll) > 8) {
      autoT = timeAtScroll(cur);
      smoothY = cur;
      autoSec = sectionOfPage(pageAtTime(autoT));
      expectedScroll = cur;
    }
    if (!(dt > 0)) dt = 0;
    if (dt > 0.3) dt = 0.3;
    autoT += dt * rate;
    if (autoT > totalTime) autoT = totalTime;
    const sec = sectionOfPage(pageAtTime(autoT));
    if (sec !== autoSec) {
      autoSec = sec;
      paintSpeed();
      const m = SEC_META[sec.name];
      toast(sec.name + ' · 1장단 ' + m.per.toFixed(2) + '초 (' + m.tempo + ')');
    }
    const target = scrollAtTime(autoT);
    if (smoothY === null) smoothY = target;
    const diff = target - smoothY;
    if (Math.abs(diff) > scHeight() * 2.2) smoothY = target;
    else if (Math.abs(diff) < 0.2) smoothY = target;
    else smoothY += diff * (1 - Math.exp(-dt / 0.26));
    setScroll(smoothY);
    if (autoT >= totalTime && Math.abs(target - scTop()) < 1.2) { autoStop(true); return; }
    autoRaf = requestAnimationFrame(autoStep);
  }

  // ---------- 실제 음원 따라가기 (음원 시각 → 악보) ----------
  function audioTick(ts) {
    au.raf = 0;
    if (!audioActive()) { if (ts - au.lastPaint > 250) { au.lastPaint = ts; paintClock(); } return; }
    const el = au.el;
    const playing = audioPlayingNow();
    const t = clamp(el.currentTime || 0, 0, totalTime);
    const dt = au.lastFrame ? Math.min(0.35, (ts - au.lastFrame) / 1000) : 0;
    au.lastFrame = ts;

    // 우리가 마지막으로 둔 자리에서 벗어나 있으면(사용자가 직접 민 경우) 미는 동안 화면을 놓아 준다
    if (!holdDrive && smoothY !== null && now() > ignoreManualUntil && Math.abs(scTop() - expectedScroll) > 2) startManualHold();

    if (playing) {
      autoT = t;
      const sec = sectionOfPage(pageAtTime(t));
      if (sec !== autoSec) {
        autoSec = sec;
        paintSpeed();
        toast(sec.name + ' · ' + fmtClockLong(secStart[SECTIONS.indexOf(sec)]) + '부터');
      }
      if (!holdDrive) {
        if (smoothY === null) smoothY = scTop();
        const target = scrollAtTime(t);
        const diff = target - smoothY;
        if (Math.abs(diff) > scHeight() * 2.2) smoothY = target;
        else if (Math.abs(diff) < 0.2) smoothY = target;
        else smoothY += diff * (1 - Math.exp(-dt / 0.28));
        setScroll(smoothY);
      }
      audioAgain();
    }
    if (ts - au.lastPaint > 250) { au.lastPaint = ts; paintClock(); }
  }
  function audioAgain() { if (!au.raf && audioActive()) au.raf = requestAnimationFrame(audioTick); }

  // ---------- 재생 / 정지 / 이동 ----------
  function playToggle() {
    if (audioActive()) {
      if (audioPlayingNow()) pauseAudio(); else playAudio();
      return;
    }
    if (au.loading) { toast('음원을 준비하는 중입니다 · 잠시 뒤 다시 눌러 주세요'); return; }
    if (autoOn) autoStop(false); else autoStart();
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
    toast(on ? '개인 전용 음원에 맞춰 악보가 움직입니다' : '음원 없이 악보만 스크롤합니다 · ▶ 자동 스크롤');
  }

  // 악보 시각 t 로 이동 (음원이 있으면 음원도 함께)
  function seekScore(t) {
    measure();
    t = clamp(Number(t) || 0, 0, totalTime);
    autoT = t;
    autoSec = sectionOfPage(pageAtTime(t));
    if (audioActive()) seekAudio(t);
    smoothY = scTop();
    setCurPage(pageAtTime(t), true);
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
        '<img src="scores/p' + nn + '.png" alt="이용구 채보 이생강류 대금산조 ' + p + '쪽' +
        (sec ? ' · ' + sec.name + ' 시작' : '') + '" ' +
        'width="1449" height="2048" loading="' + (p <= 3 ? 'eager' : 'lazy') + '" decoding="async" draggable="false">' +
        '<div class="badge' + (sec ? ' sec' : '') + '">' + (sec ? sec.name + ' · ' : '') + p + '쪽</div>' +
        '</figure>';
    }
    wrap.innerHTML = html;
    $$('#score img').forEach((img) => { if (!img.complete) img.addEventListener('load', measure); });
  }

  function scrollToPage(p, opts) {
    p = clamp(p, 1, PAGES);
    if (!pageStart[PAGES]) measure();
    const t = pageStart[p];
    const instant = !!(opts && opts.instant);
    const playing = drivePlaying();
    if (playing && !instant) {
      // 재생 중 — 그 쪽 시작 시각으로 음원을 옮기고 화면은 지금 자리에서 미끄러져 간다
      autoT = t;
      autoSec = sectionOfPage(p);
      if (audioActive()) seekAudio(t);
      else { autoLast = 0; smoothY = scTop(); }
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
    $('#pageInput').value = p;
    $('#curPage').textContent = p;
    $('#fsPage').textContent = p;
    const sec = sectionOfPage(p);
    if (sec !== curSec) {
      if (followPage) {
        applySection(sec, false);
      } else {
        curSec = sec;
        $('#curSec').textContent = sec.name;
        $('#fsSec').textContent = sec.name;
        $$('#secChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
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
      const probe = scViewTop() + readLineY();     // 연주 자리(47%)에 걸린 쪽을 지금 쪽으로
      let best = 1;
      const figs = $$('#score .page');
      for (const f of figs) {
        if (f.getBoundingClientRect().top <= probe) best = Number(f.dataset.page);
        else break;
      }
      setCurPage(best, false);
      if ($('#syncPanel') && !$('#syncPanel').hidden) paintSyncHint();
      if (audioActive()) {
        if (y === expectedScroll) return;
        if (now() < ignoreManualUntil) return;
        if (Math.abs(y - expectedScroll) > 8) {
          if (audioPlayingNow()) startManualHold();
          else { autoT = clamp(au.el.currentTime || autoT, 0, totalTime); expectedScroll = y; }
        }
      } else if (autoOn && Math.abs(y - expectedScroll) > 8) {
        autoT = timeAtScroll(y);
        smoothY = y;
        autoSec = sectionOfPage(pageAtTime(autoT));
        expectedScroll = y;
      } else {
        expectedScroll = y;
      }
    });
  }

  // ---------- 전체화면 ----------
  let fsReturnPage = 0;   // 전체화면을 드나들 때 돌아갈 쪽(전환 중 쪽 번호가 초기화되기 전에 잡아 둔다)
  function afterFsChange(on) {
    const target = fsReturnPage || curPage;
    fsReturnPage = 0;
    $('#fsBar').hidden = !on;
    stage.classList.toggle('fs-on', on);
    if (scanScroll) scanScroll.scrollTop = 0;
    document.documentElement.classList.toggle('fs-open', on);
    const b = $('#btnFs');
    b.textContent = on ? '⤢ 전체화면 끄기' : '⛶ 전체화면';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.classList.toggle('on', on);
    const align = () => {
      measure();
      if (drivePlaying()) {
        autoSec = sectionOfPage(pageAtTime(autoT));
        smoothY = null;
        setScroll(scrollAtTime(autoT));
        setCurPage(pageAtTime(autoT), true);
      } else {
        scrollToPage(target, { instant: true });
      }
      paintSpeed();
    };
    requestAnimationFrame(align);
    // 전환 뒤 레이아웃이 한 번 더 자리 잡는 경우(모바일 주소창 등)를 한 번 더 맞춘다
    setTimeout(() => { if (!!isFs() === !!on) align(); }, 280);
    resetIdle();
  }

  async function enterFs() {
    if (isFs()) return;
    fsReturnPage = curPage;
    let native = false;
    if (stage.requestFullscreen) {
      try {
        await stage.requestFullscreen({ navigationUI: 'hide' });
        native = document.fullscreenElement === stage;
      } catch (e) { native = false; }
    }
    if (native) {
      fsMode = 'native';
    } else {
      fsMode = 'fallback';
      stage.classList.add('is-fs');
      document.documentElement.classList.add('fs-lock');
    }
    afterFsChange(true);
  }

  function exitFs() {
    if (!isFs()) return;
    fsReturnPage = curPage;
    if (fsMode === 'native' && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {
        fsMode = null;
        stage.classList.remove('is-fs');
        document.documentElement.classList.remove('fs-lock');
        afterFsChange(false);
      });
    } else {
      fsMode = null;
      stage.classList.remove('is-fs');
      document.documentElement.classList.remove('fs-lock');
      afterFsChange(false);
    }
  }

  // 전체화면 조작 바가 가만히 있으면 흐려진다
  let idleTimer = 0;
  function resetIdle() {
    const bar = $('#fsBar');
    if (!bar) return;
    bar.classList.remove('dim');
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (isFs()) bar.classList.add('dim'); }, 5000);
  }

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

  // ---------- 탭으로 쪽 넘김 ----------
  const TAP_MOVE = 14;      // 이보다 많이 움직이면 넘김 아님(스크롤·핀치)
  const TAP_TIME = 700;     // 이보다 오래 누르고 있으면 넘김 아님(길게 누르기)
  const LEFT_ZONE = 0.30;   // 화면 왼쪽 30% = 이전 쪽, 나머지 = 다음 쪽
  function bindTapTurn() {
    const zone = $('#score');
    const down = new Map();
    let tap = null;
    zone.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      down.set(e.pointerId, true);
      if (down.size > 1) { tap = null; return; }        // 두 손가락(핀치) → 넘기지 않음
      tap = { x: e.clientX, y: e.clientY, t: Date.now(), moved: 0 };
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
      if (dist > TAP_MOVE || Date.now() - st.t > TAP_TIME) return;
      turnBy(st.x, zone.getBoundingClientRect());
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
      localStorage.setItem(SYNC_KEY, JSON.stringify({ starts: syncStore.starts, anchors: syncStore.anchors }));
    } catch (e) { /* 무시 */ }
  }
  function pointLabel(pt) {
    if (!pt) return '';
    if (pt.kind === 'sec') return SECTIONS[pt.i].name + ' 시작(' + SECTIONS[pt.i].page + '쪽)';
    if (pt.kind === 'end') return '마지막 쪽 끝';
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
      html += '<div class="sync-sec-head">지금 이 자리 앵커 <span>' + anchors.length + '개 · 화면 읽기선 47% 기준</span></div>';
      if (anchors.length) {
        html += anchors.map((x, idx) => {
          const a = x.a;
          return '<div class="sync-item anchor">' +
            '<b>' + a.p + '쪽 ' + Math.round(a.f * 100) + '%</b>' +
            '<span class="sync-t">↔ ' + fmtClockLong(a.t) + '</span>' +
            '<span class="sync-page">쪽눈금 ' + x.s.toFixed(2) + '</span>' +
            '<button type="button" class="sync-s del" data-ai="' + idx + '" aria-label="' + a.p + '쪽 ' + Math.round(a.f * 100) + '% 앵커 삭제">삭제</button>' +
            '</div>';
        }).join('');
      } else {
        html += '<div class="sync-empty">아직 찍은 앵커가 없습니다. 화면에서 음원과 맞는 자리를 읽기선(47%)에 두고 📍 지금 이 자리 맞춤을 누르세요.</div>';
      }
      list.innerHTML = html;
    }
    const info = $('#syncInfo');
    if (info) {
      const any = syncStore.starts.some((v) => v != null) || syncStore.anchors.length > 0;
      info.textContent = '음원 ' + fmtClockLong(SRC_DUR) + ' · 백대웅 비율 기본 배분' +
        (any ? ' · 손으로 맞춘 기준 있음' : '');
    }
    paintSyncHint();
  }
  function applySync() {
    saveSync();
    syncHeights();
    measure();
    paintSync();
    const t = audioActive() ? clamp(au.el.currentTime || 0, 0, totalTime) : clamp(autoT, 0, totalTime);
    autoT = t;
    /* 싱크를 바꾸면 '악보 시각 ↔ 음원 시각' 대응만 달라진다. 음원은 그 자리에 그대로 두고 악보만 새 대응으로 옮긴다. */
    smoothY = null;
    holdDrive = false;
    ignoreManualUntil = now() + 900;
    expectedScroll = scTop();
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
    const fresh = { p: loc.p, f: Math.round(loc.f * 1000) / 1000, t: t };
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
    toast(a.p + '쪽 ' + Math.round(a.f * 100) + '% 앵커를 삭제했습니다');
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
    applySync();
    toast('싱크를 처음 장단 배분으로 되돌렸습니다');
  }
  function syncJsonObject() {
    const ps = {};
    for (let p = 1; p <= PAGES + 1; p++) ps[String(p)] = Math.round(pageStart[p] * 10) / 10;
    const sectionStarts = {};
    for (let i = 0; i < 4; i++) sectionStarts[SECTIONS[i].name] = Math.round(secStart[i] * 10) / 10;
    return {
      totalTime: Math.round(SRC_DUR * 100) / 100,
      sectionStarts: sectionStarts,
      anchors: cleanAnchors(secStart).map((a) => ({
        page: a.p,
        fraction: a.f,
        percent: Math.round(a.f * 1000) / 10,
        s: Math.round(anchorS(a) * 1000) / 1000,
        time: Math.round(a.t * 10) / 10
      })),
      pageStart: ps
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

  // ---------- 시작 ----------
  function syncHeights() {
    const top = $('.top'), jump = $('.jumpbar'), read = $('.readbar'), dock = $('#dock');
    const root = document.documentElement.style;
    if (top) root.setProperty('--h-top', top.offsetHeight + 'px');
    if (jump) root.setProperty('--h-jump', jump.offsetHeight + 'px');
    if (read) root.setProperty('--h-read', read.offsetHeight + 'px');
    if (dock) root.setProperty('--dock-h', dock.offsetHeight + 'px');
    root.setProperty('--head-h', headHeight() + 'px');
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
    if (au.ready) setLinked(!au.linked);
    resetIdle();
  }

  function init() {
    captureKeyFromHash();
    loadStoredKey();
    bindAudio();
    renderPages();

    $('#secChips').innerHTML = SECTIONS.map((s) =>
      '<button type="button" class="chip" data-name="' + s.name + '" data-page="' + s.page + '">' +
      s.name + '<em>' + s.page + '쪽</em></button>').join('');
    $('#metroSecs').innerHTML = SECTIONS.map((s) =>
      '<button type="button" class="chip" data-name="' + s.name + '">' + s.name + '</button>').join('');

    $$('#secChips .chip').forEach((b) => b.addEventListener('click', () => {
      const sec = SECTIONS.find((s) => s.name === b.dataset.name);
      applySection(sec, true);
    }));
    $$('#metroSecs .chip').forEach((b) => b.addEventListener('click', () => {
      const sec = SECTIONS.find((s) => s.name === b.dataset.name);
      M.sec.bpmUser = null;
      applySection(sec, false);
      if (M.on) { metroStop(); metroStart(); }
    }));

    $('#btnPrev').addEventListener('click', () => scrollToPage(curPage - 1));
    $('#btnNext').addEventListener('click', () => scrollToPage(curPage + 1));
    $('#pageInput').addEventListener('change', (e) => scrollToPage(Number(e.target.value) || 1));

    // 전체화면
    $('#btnFs').addEventListener('click', () => { isFs() ? exitFs() : enterFs(); });
    $('#fsExit').addEventListener('click', exitFs);
    document.addEventListener('fullscreenchange', () => {
      if (fsMode === 'native' && document.fullscreenElement !== stage) {
        fsMode = null;
        document.documentElement.classList.remove('fs-lock');
        afterFsChange(false);
      }
    });

    // 재생·배속·음원
    $('#btnAuto').addEventListener('click', playToggle);
    $('#fsAuto').addEventListener('click', () => { playToggle(); resetIdle(); });
    $('#btnLink').addEventListener('click', onLinkClick);
    const spd = $('#spd');
    spd.value = rate;
    spd.addEventListener('input', (e) => setRate(Number(e.target.value)));
    spd.addEventListener('change', () => setRate(rate, { announce: true }));
    $('#spdDown').addEventListener('click', () => setRate(rate - RATE_BTN, { announce: true }));
    $('#spdUp').addEventListener('click', () => setRate(rate + RATE_BTN, { announce: true }));
    $('#fsSpdDown').addEventListener('click', () => { setRate(rate - RATE_BTN, { announce: true }); resetIdle(); });
    $('#fsSpdUp').addEventListener('click', () => { setRate(rate + RATE_BTN, { announce: true }); resetIdle(); });
    $('#fsPrev').addEventListener('click', () => { scrollToPage(curPage - 1); resetIdle(); });
    $('#fsNext').addEventListener('click', () => { scrollToPage(curPage + 1); resetIdle(); });
    stage.addEventListener('pointerdown', resetIdle);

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
    $('#syncList').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ai != null) { removeAnchor(Number(b.dataset.ai)); return; }
      const i = Number(b.dataset.sec);
      const d = Number(b.dataset.dd);
      if (!d) calibrateSection(i); else nudgeSection(i, d);
    });

    // 메트로놈
    $('#tempo').addEventListener('input', (e) => {
      setTempo(Number(e.target.value), true);
      if (M.on) { M.nextTime = 0; }
    });
    $('#btnTempoUp').addEventListener('click', () => { setTempo(M.bpm + 2, true); if (M.on) M.nextTime = 0; });
    $('#btnTempoDown').addEventListener('click', () => { setTempo(M.bpm - 2, true); if (M.on) M.nextTime = 0; });
    $('#btnTempoReset').addEventListener('click', () => { M.sec.bpmUser = null; setTempo(M.sec.bpm, false); if (M.on) M.nextTime = 0; });

    $('#btnMetro').addEventListener('click', () => { M.on ? metroStop() : metroStart(); });
    $('#metroVol').addEventListener('input', (e) => {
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

    // dock 접기/펴기
    const dock = $('#dock');
    $('#grip').addEventListener('click', () => { dock.classList.toggle('open'); reanchorLayout(); });

    bindTapTurn();
    bindManualScroll();
    $('#btnFollow').classList.add('on');
    applySection(SECTIONS[0], false);
    window.addEventListener('scroll', onScroll, { passive: true });
    stage.addEventListener('scroll', onScroll, { passive: true });
    if (scanScroll) scanScroll.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => {
      syncHeights();
      measure();
      if (drivePlaying()) { autoLast = 0; smoothY = null; setScroll(scrollAtTime(autoT)); }
      paintSpeed();
      if ($('#syncPanel') && !$('#syncPanel').hidden) paintSyncHint();
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { syncHeights(); measure(); });

    // 키보드: ←/→ 쪽 넘김, Space 재생/정지
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'ArrowRight') { scrollToPage(curPage + 1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { scrollToPage(curPage - 1); e.preventDefault(); }
      else if (e.key === ' ' || e.key === 'Spacebar') { playToggle(); e.preventDefault(); }
      else if (e.key === 'Escape' && isFs()) { exitFs(); }
    });

    paintSync();
    paintTransport();
    syncHeights();
    requestAnimationFrame(() => { syncHeights(); measure(); paintSync(); paintSpeed(); paintClock(); });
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
    get fsMode() { return fsMode; },
    pagePxPerSec, setRate, scrollToPage, autoStart, autoStop,
    K_READ, scrollAtTime, timeAtScroll, pageAtTime, pageStart, anchor,
    get totalTime() { return totalTime; },
    get secStart() { return secStart.slice(); },
    get secEnd() { return secEnd.slice(); },
    get srcDur() { return SRC_DUR; },
    get time() { return scoreTimeNow(); },
    get bandH() { return bandH; },
    get readLine() { return readLineY(); },
    pageBaseFor(p) { measure(); return pageBase(p); },
    // 개인 전용 음원
    audio: au,
    get audioReady() { return au.ready; },
    get audioActive() { return audioActive(); },
    get audioLoading() { return au.loading; },
    get audioError() { return au.error; },
    get linked() { return au.linked; },
    get hasKey() { return hasKey(); },
    playToggle, setLinked, seekScore, seekAudio, loadAudio, playAudio, pauseAudio,
    // 싱크
    get syncStarts() { return syncStore.starts.slice(); },
    get anchors() { return cleanAnchors(secStart).map((a) => ({ p: a.p, f: a.f, t: a.t, s: anchorS(a) })); },
    get curvePoints() { return curve.map((c) => ({ s: c.s, t: c.t, kind: c.kind })); },
    captureAnchor, removeAnchor, calibrateSection, nudgeSection, applySync, syncReset, syncJson: syncJsonObject,
    scrollToTime(t) { measure(); const y = scrollAtTime(clamp(t, 0, totalTime)); setScroll(y); return y; },
    seek(sec) { return seekScore(sec); },
    get progress() { return clamp(scoreTimeNow() / totalTime, 0, 1); },
    get autoPage() { return pageAtTime(scoreTimeNow()); },
    pxPerSec() { return pagePxPerSec(curPage) * rate; }
  };
})();
