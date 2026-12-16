/* 이용구 채보 이생강류 대금산조 — 손사보 35쪽 화면
   · 이용구 선생님 공식 유튜브 음원(D2utg_9MXPQ, 52:11) 연동 — 재생·탐색·배속 양방향 싱크
   · 전체화면(브라우저 Fullscreen + 모바일 폴백)
   · 탭으로 쪽 넘김
   · 음원 없이 쓰는 타이머 스크롤(장단별 기본 속도) + 0.50~2.00× 배속
   · 음원·악보 싱크 오프셋 / 장단 시작 시각 보정 (localStorage)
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
     여기서는 '장단끼리의 시간 비율'만 가져와 이용구 선생님 음원 길이(52분 11초)에 맞춰 나눈다.
     진양조 97장단 887.9초 · 중모리 77장단 660.0초 · 중중모리 169장단 507.0초 · 자진모리 222장단 533.1초 */
  const SEC_META = {
    '진양': { jangdan: 97, per: 9.15, total: 887.9, tempo: '♩.≈40', rule: '6/8 두 마디 = 1장단' },
    '중모리': { jangdan: 77, per: 8.57, total: 660.0, tempo: '♩=84', rule: '12/8 한 마디 = 1장단' },
    '중중모리': { jangdan: 169, per: 3.00, total: 507.0, tempo: '♩.=80', rule: '12/8 한 마디 = 1장단' },
    '자진모리': { jangdan: 222, per: 2.40, total: 533.1, tempo: '♩.=100', rule: '12/8 한 마디 = 1장단' }
  };
  const BASE_SUM = 887.9 + 660.0 + 507.0 + 533.1;   // 2588.0초 — 백대웅 채보 전체

  // ---------- 유튜브 음원 ----------
  const YT_ID = 'D2utg_9MXPQ';
  const YT_URL = 'https://youtu.be/' + YT_ID;
  const YT_TITLE = '이생강류 대금산조 긴산조 · 이용구';
  let SRC_DUR = 3131;              // 이용구 공식 음원 길이 52:11 — 플레이어가 알려 주는 값으로 다시 맞춘다
  let ytRates = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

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

  /* ---------- 장단 시작 시각 (음원 52:11 위에서) ----------
     백대웅 비율로 나눈 기본값을 쓰고, 사용자가 들으면서 맞춘 값(syncStore.starts)이 있으면 그 값을 쓴다. */
  const SYNC_KEY = 'sanjo.ytSync';
  const LINK_KEY = 'sanjo.ytLinked';
  const syncStore = { offset: 0, starts: [null, null, null, null] };
  try {
    const raw = localStorage.getItem(SYNC_KEY);
    if (raw) {
      const o = JSON.parse(raw) || {};
      if (isFinite(o.offset)) syncStore.offset = clamp(Number(o.offset), -300, 300);
      if (Array.isArray(o.starts)) {
        for (let i = 0; i < 4; i++) {
          const v = o.starts[i];
          syncStore.starts[i] = (v == null || !isFinite(Number(v))) ? null : clamp(Number(v), 0, 36000);
        }
      }
    }
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }

  let secStart = [0, 0, 0, 0];
  let secEnd = [0, 0, 0, 0];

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
    for (let i = 1; i < 4; i++) starts[i] = clamp(starts[i], starts[i - 1] + 40, SRC_DUR - 40 * (4 - i));
    for (let i = 0; i < 4; i++) {
      secStart[i] = starts[i];
      secEnd[i] = (i < 3) ? starts[i + 1] : SRC_DUR;
    }
  }
  // 그 쪽의 연주 시간 = 그 장단 전체 시간 ÷ 이 장단 쪽 수
  function pageTimeSec(p) {
    const i = SECTIONS.indexOf(sectionOfPage(p));
    return Math.max(1, (secEnd[i] - secStart[i]) / pagesIn(SECTIONS[i]));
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

  function audio() {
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
    audio();
    if (M.ctx.state === 'suspended') await M.ctx.resume();
    M.on = true;
    M.beatIdx = 0;
    M.nextTime = M.ctx.currentTime + 0.12;
    M.timer = setInterval(schedule, 25);
    schedule();
    const btn = $('#btnMetro');
    btn.textContent = '메트로놈 정지';
    btn.setAttribute('aria-pressed', 'true');
  }

  function metroStop() {
    M.on = false;
    if (M.timer) { clearInterval(M.timer); M.timer = null; }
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

  /* 판(싱크·음원·메트로놈)을 열고 닫아 악보가 위아래로 밀리면, 그 위치 변화를 '손으로 민 스크롤'로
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
  const anchor = [];             // 1..PAGES+1 — 그 쪽 위쪽이 놓이는 스크롤 좌표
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
  // 쪽마다 '시작 시각'과 '화면 좌표'를 1:1로 묶어 둔다 —
  // 시간이 흐르는 만큼 그 쪽 위쪽에서 다음 쪽 위쪽까지 등속으로 지나간다
  function buildTable() {
    buildTimeline();
    for (let i = 0; i < SECTIONS.length; i++) {
      const sec = SECTIONS[i];
      const n = pagesIn(sec);
      const span = (secEnd[i] - secStart[i]) / n;
      for (let k = 0; k < n; k++) pageStart[sec.page + k] = secStart[i] + span * k;
    }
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

  // 배속 (0.50 ~ 2.00×) — 음원 연동 중에는 유튜브가 지원하는 배속으로 맞춘다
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

  // ---------- 유튜브 플레이어 ----------
  const yt = {
    linked: true, loading: false, ready: false, player: null, state: -1,
    lastPt: 0, raf: 0, dur: SRC_DUR, errored: 0, adHold: 0, seek: null,
    lastFrame: 0, expanded: false, wantPlay: false, back: null
  };
  try { if (localStorage.getItem(LINK_KEY) === '0') yt.linked = false; } catch (e) { /* 무시 */ }

  function ytPlayingState(s) { return s === 1 || s === 3; }
  function ytActive() { return !!(yt.linked && yt.ready && !yt.errored); }
  /* 재생 중인가 — 광고가 나오는 동안 유튜브는 상태를 -1(시작 전)로 돌려주고 시간만 흘러간다.
     그래서 상태값만 보지 않고 '우리가 틀라고 한 상태(wantPlay)'를 함께 본다. */
  function ytPlayingNow() { return ytPlayingState(yt.state) || yt.wantPlay; }
  function drivePlaying() { return ytActive() ? ytPlayingNow() : autoOn; }
  function scoreTimeNow() {
    return ytActive() ? clamp(yt.lastPt + syncStore.offset, 0, totalTime) : clamp(autoT, 0, totalTime);
  }

  function loadYT() {
    if (yt.loading) return;
    if (window.YT && window.YT.Player) { createPlayer(); return; }
    yt.loading = true;
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.onerror = () => { yt.loading = false; ytFail('유튜브 플레이어를 불러오지 못했습니다'); };
    document.head.appendChild(s);
  }
  window.onYouTubeIframeAPIReady = function () { createPlayer(); };

  function createPlayer() {
    if (yt.player || !window.YT || !window.YT.Player) return;
    yt.player = new window.YT.Player('ytPlayer', {
      width: 640, height: 360,
      videoId: YT_ID,
      playerVars: {
        origin: location.origin, playsinline: 1, rel: 0, controls: 1,
        enablejsapi: 1, modestbranding: 1, iv_load_policy: 3, autoplay: 0
      },
      events: { onReady: onYtReady, onStateChange: onYtState, onError: onYtError }
    });
  }

  function onYtReady(e) {
    yt.ready = true;
    yt.loading = false;
    try {
      ytRates = e.target.getAvailablePlaybackRates() || ytRates;
    } catch (err) { /* 기본 목록 */ }
    const d = e.target.getDuration();
    if (d > 60) setSourceDuration(d);
    applyRate();
    paintTransport();
    if (yt.linked) seekPlayer(autoT);
    setTimeout(() => {
      if (!yt.ready) return;
      try { const d2 = yt.player.getDuration(); if (d2 > 60) setSourceDuration(d2); } catch (err) { /* 무시 */ }
      if (yt.linked) seekPlayer(autoT);
    }, 2200);
  }

  function setSourceDuration(d) {
    d = Math.round(d);
    if (!(d > 60) || d === SRC_DUR) return;
    SRC_DUR = d;
    measure();
    paintSpeed();
    paintSync();
  }

  function onYtState(e) {
    yt.state = e.data;
    if (e.data === 1) yt.wantPlay = true;
    if (e.data === 2 || e.data === 0 || e.data === 5) yt.wantPlay = false;
    paintTransport();
    if (e.data === 1 || e.data === 3) {
      try { const d = yt.player.getDuration(); if (d > 60) setSourceDuration(d); } catch (err) { /* 무시 */ }
      if (!yt.raf) { yt.lastFrame = 0; yt.raf = requestAnimationFrame(ytTick); }
    }
    if (e.data === 0) {            // 끝
      autoT = totalTime;
      paintSpeed();
      toast('음원이 끝났습니다');
    }
  }

  const YT_ERR = {
    2: '영상 주소가 올바르지 않습니다',
    5: '브라우저에서 이 영상을 재생할 수 없습니다',
    100: '영상이 삭제되었거나 비공개입니다',
    101: '영상 올린 쪽이 다른 사이트에서의 재생을 막아 두었습니다',
    150: '영상 올린 쪽이 다른 사이트에서의 재생을 막아 두었습니다',
    153: '브라우저가 유튜브에 이 페이지 주소를 알려 주지 못했습니다'
  };
  function onYtError(e) {
    yt.errored = e.data || 1;
    ytFail(YT_ERR[e.data] || ('유튜브 재생 오류(' + e.data + ')'));
  }
  function ytFail(msg) {
    yt.errored = yt.errored || 1;
    yt.wantPlay = false;
    if (yt.raf) { cancelAnimationFrame(yt.raf); yt.raf = 0; }
    const el = $('#ytMsg');
    if (el) {
      el.innerHTML = msg + '. <b>🔇 악보만</b> 모드로 바꾸면 음원 없이 악보가 흐릅니다. 음원은 <a href="' + YT_URL +
        '" target="_blank" rel="noopener">유튜브에서</a> 들으세요.';
    }
    if (yt.linked) setLinked(false, { quiet: true, persist: false });
    toast('유튜브 음원을 재생할 수 없어 악보만 스크롤로 바꿨습니다');
  }

  function applyRate() {
    if (!ytActive() || !yt.player || !yt.player.setPlaybackRate) return;
    try { yt.player.setPlaybackRate(rate); } catch (e) { /* 무시 */ }
  }

  function nearestYtRate(r) {
    const list = (ytRates && ytRates.length) ? ytRates : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
    let best = list[0];
    for (const v of list) if (Math.abs(v - r) < Math.abs(best - r)) best = v;
    return best;
  }
  // 배속 − ＋ — 음원 연동 중에는 유튜브가 지원하는 배속 단계로 한 칸씩
  function bumpRate(dir) {
    if (yt.linked) {
      const list = (ytRates && ytRates.length) ? ytRates : [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
      let i = 0;
      for (let k = 1; k < list.length; k++) if (Math.abs(list[k] - rate) < Math.abs(list[i] - rate)) i = k;
      const n = clamp(i + dir, 0, list.length - 1);
      setRate(clamp(list[n], RATE_MIN, RATE_MAX), { announce: true });
      return;
    }
    setRate(rate + dir * RATE_BTN, { announce: true });
  }

  function seekPlayer(t) {                       // 악보 시각 t 로 음원을 옮긴다
    if (!ytActive() || !yt.player || !yt.player.seekTo) return;
    const target = clamp(t - syncStore.offset, 0, Math.max(0, (yt.dur || SRC_DUR) - 0.2));
    if (ytPlayingNow()) yt.seek = { t: t, until: now() + 2500 };
    try { yt.player.seekTo(target, true); } catch (e) { /* 무시 */ }
  }

  // ---------- 상태 표시 ----------
  let clockAt = 0;
  function paintTransport() {
    const active = ytActive();
    const playing = active ? ytPlayingNow() : autoOn;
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
      l.textContent = yt.linked ? '🔊 음원' : '🔇 악보만';
      l.classList.toggle('on', !!yt.linked);
      l.setAttribute('aria-pressed', yt.linked ? 'true' : 'false');
    }
  }
  function paintClock() {
    const t = ytActive() ? clamp(yt.lastPt, 0, SRC_DUR) : clamp(autoT, 0, totalTime);
    const a = $('#ytTime');
    if (a) a.innerHTML = fmtClockLong(t) + '<i>/ ' + fmtClockLong(SRC_DUR) + '</i>';
    const b = $('#fsTime');
    if (b) b.textContent = fmtClockLong(t);
    paintSpeed();
  }
  function paintSpeed() {
    const sec = curSec;
    const i = SECTIONS.indexOf(sec);
    const meta = SEC_META[sec.name];
    const perPage = pageTimeSec(curPage) / Math.max(0.01, rate);
    const px = pagePxPerSec(curPage) * rate;
    const t = ytActive() ? clamp(yt.lastPt, 0, SRC_DUR) : clamp(autoT, 0, totalTime);
    const basis = sec.name + ' 1장단 ' + meta.per.toFixed(2) + '초(' + meta.tempo + ', 백대웅) · 음원 ' +
      fmtClockLong(secStart[i]) + '~' + fmtClockLong(secEnd[i]) + (yt.linked ? ' · 유튜브 배속' : ' · 악보만');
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
    let r = clamp(Math.round(v / RATE_STEP) * RATE_STEP, RATE_MIN, RATE_MAX);
    if (yt.linked) r = clamp(nearestYtRate(r), RATE_MIN, RATE_MAX);
    rate = Math.round(r * 100) / 100;
    try { localStorage.setItem(RATE_KEY, rate.toFixed(2)); } catch (e) { /* 무시 */ }
    if (yt.linked) applyRate();
    paintSpeed();
    if (opts && opts.announce) {
      toast('배속 ' + fmtRate() + (yt.linked ? ' (유튜브 배속)' : '') + ' · 1쪽 ' + fmtClock(pageTimeSec(curPage) / rate));
    }
  }

  // ---------- 스크롤 위치 ↔ 시각 ----------
  function pageBase(p) {             // 그 쪽 맨 위를 화면 위쪽(헤더 아래)에 둔 스크롤 위치
    const t = pageTop.get(p);
    return Math.max(0, (t === undefined ? 0 : t) - headHeight());
  }
  // 시각 t(초)에 있어야 할 스크롤 좌표 — 쪽 안에서는 등속
  function scrollAtTime(t) {
    if (t >= totalTime) return clamp(anchor[PAGES + 1], 0, scMax());
    if (t <= pageStart[1]) return clamp(anchor[1], 0, scMax());
    let lo = 1, hi = PAGES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pageStart[mid + 1] <= t) lo = mid + 1; else hi = mid;
    }
    const t0 = pageStart[lo], t1 = pageStart[lo + 1];
    const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
    return clamp(anchor[lo] + (anchor[lo + 1] - anchor[lo]) * f, 0, scMax());
  }
  // 스크롤 좌표 → 시각 t(초)
  function timeAtScroll(y) {
    if (y <= anchor[1]) {
      const d = anchor[2] - anchor[1];
      const f = d > 0 ? (y - anchor[1]) / d : 0;
      return clamp(pageStart[1] + f * (pageStart[2] - pageStart[1]), 0, totalTime);
    }
    if (y >= anchor[PAGES + 1]) return totalTime;
    let lo = 1, hi = PAGES;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (anchor[mid + 1] <= y) lo = mid + 1; else hi = mid;
    }
    const d = anchor[lo + 1] - anchor[lo];
    const f = d > 0 ? (y - anchor[lo]) / d : 0;
    return pageStart[lo] + f * (pageStart[lo + 1] - pageStart[lo]);
  }
  function pageAtTime(t) {
    let p = 1;
    for (let i = 1; i <= PAGES; i++) { if (pageStart[i] <= t + 1e-9) p = i; else break; }
    return p;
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
    if (ytActive() && !yt.raf) { yt.lastFrame = 0; ytAgain(); }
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
    const g = () => { if (ytActive()) startManualHold(true); };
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

  // ---------- 유튜브 따라가기 (음원 시각 → 악보) ----------
  function ytTick(ts) {
    yt.raf = 0;
    if (!ytActive()) return;
    const p = yt.player;
    let st = yt.state, raw = yt.lastPt;
    try { st = p.getPlayerState(); raw = p.getCurrentTime() || 0; } catch (e) { return; }
    if (st !== yt.state) {
      yt.state = st;
      if (st === 2 || st === 0) yt.wantPlay = false;
      paintTransport();
    }
    const playing = ytPlayingNow();
    const dt = yt.lastFrame ? Math.min(0.35, (ts - yt.lastFrame) / 1000) : 0;
    yt.lastFrame = ts;

    // 우리가 마지막으로 둔 자리에서 벗어나 있으면(사용자가 직접 민 경우) 미는 동안 화면을 놓아 준다
    if (!holdDrive && smoothY !== null && now() > ignoreManualUntil && Math.abs(scTop() - expectedScroll) > 2) startManualHold();

    /* 광고가 나오는 동안 유튜브는 상태를 -1(시작 전)로 주고 광고 시간만 흘려보낸다.
       본 영상이 -1 을 주는 일은 없으므로, 이때는 악보를 붙잡아 두고 lastPt 도 건드리지 않는다. */
    if (st === -1 && yt.wantPlay && !yt.seek) {
      if (ts - clockAt > 250) { clockAt = ts; paintClock(); }
      ytAgain();
      return;
    }

    /* 탐색(seek)·버퍼링 직후 getCurrentTime() 이 잠깐 0을 돌려주거나, 중간 광고가 0부터 시작한다.
       '0 근처로 되돌아간 경우'는 악보를 붙잡아 두고, 본 영상이 20초를 넘어가면 그때부터 따라간다.
       이때 lastPt(마지막으로 믿을 만한 재생 위치)는 절대 0으로 덮어쓰지 않는다 —
       덮어쓰면 다음 탐색이 0초로 가 버린다. */
    if (!yt.seek && raw < 5 && yt.lastPt > 20) yt.adHold = ts + 120000;
    if (yt.adHold) {
      if (raw > 20 || ts > yt.adHold) yt.adHold = 0;
      else { if (ts - clockAt > 250) { clockAt = ts; paintClock(); } ytAgain(); return; }
    }
    /* 우리가 옮긴 게 아닌데 재생 위치가 8초 넘게 뒤로 갔으면(탐색 중 일시적인 0, 플레이어 재시작),
       2.5초 동안은 일시적 현상으로 보고 악보를 붙잡아 둔다. 그 뒤에도 뒤에 있으면 받아들인다. */
    if (!yt.seek && yt.lastPt - raw > 8) {
      if (!yt.back) yt.back = { at: ts };
      if (ts - yt.back.at < 2500) {
        if (ts - clockAt > 250) { clockAt = ts; paintClock(); }
        ytAgain();
        return;
      }
      yt.back = null;
      /* 2.5초 넘게 뒤에 있어도 그대로면 보통은 되감기다. 다만 악보 자리와 30초 넘게 벌어졌다면
         광고 뒤 플레이어가 처음부터 다시 시작한 경우일 수 있으니, 20초에 한 번만 악보 자리로 다시 맞춰 본다. */
      if (yt.lastPt - raw > 30 && !(yt.fixAt && ts - yt.fixAt < 20000)) {
        yt.fixAt = ts;
        seekPlayer(clamp(autoT, 0, totalTime));
        ytAgain();
        return;
      }
    } else if (yt.back) yt.back = null;
    yt.lastPt = raw;

    if (!playing && !yt.seek) {                     // 멈춰 있으면 화면도 멈춘다
      yt.lastFrame = 0;
      if (ts - clockAt > 250) { clockAt = ts; paintClock(); }
      return;
    }
    let t;
    if (yt.seek) {
      const want = yt.seek.t - syncStore.offset;
      if (Math.abs(raw - want) < 2.5) {
        yt.seek = null;
        t = clamp(raw + syncStore.offset, 0, totalTime);
      } else if (ts > yt.seek.until) {
        // 탐색이 오래 걸린다 — 목표 자리를 지키고, 들어온 값이 엉뚱해도 0초로 튀지 않게 한다
        t = clamp(yt.seek.t, 0, totalTime);
        yt.lastPt = clamp(want, 0, yt.dur || SRC_DUR);
        yt.seek = null;
      } else t = yt.seek.t;
    } else {
      t = clamp(raw + syncStore.offset, 0, totalTime);
    }
    if (!holdDrive) {
      autoT = t;
      const sec = sectionOfPage(pageAtTime(t));
      if (sec !== autoSec) {
        autoSec = sec;
        paintSpeed();
        toast(sec.name + ' · ' + fmtClockLong(secStart[SECTIONS.indexOf(sec)]) + '부터');
      }
      if (smoothY === null) smoothY = scTop();
      const target = scrollAtTime(t);
      const diff = target - smoothY;
      if (Math.abs(diff) > scHeight() * 2.2) smoothY = target;
      else if (Math.abs(diff) < 0.2) smoothY = target;
      else smoothY += diff * (1 - Math.exp(-Math.max(dt, 0) / 0.28));
      setScroll(smoothY);
    }
    if (ts - clockAt > 250) { clockAt = ts; paintClock(); }
    ytAgain();
  }
  function ytAgain() { if (!yt.raf) yt.raf = requestAnimationFrame(ytTick); }

  // ---------- 재생 / 정지 / 이동 ----------
  function playToggle() {
    if (yt.linked && !ytActive()) {
      if (yt.errored) { autoStart(); return; }
      loadYT();
      toast('음원을 불러오는 중입니다 · 잠시 뒤 다시 눌러 주세요');
      return;
    }
    if (ytActive()) {
      if (ytPlayingNow()) {
        yt.wantPlay = false;
        try { yt.player.pauseVideo(); } catch (e) { /* 무시 */ }
      } else {
        // 틀기 전에 악보 자리와 실제 재생 위치가 다르면(멈춰 있을 때 쪽을 옮긴 경우 등) 먼저 맞춘다
        let actual = yt.lastPt;
        try { actual = yt.player.getCurrentTime() || 0; } catch (e) { /* 무시 */ }
        const want = clamp(autoT - syncStore.offset, 0, Math.max(0, (yt.dur || SRC_DUR) - 0.2));
        if (Math.abs(actual - want) > 1.5) seekPlayer(clamp(autoT, 0, totalTime));
        if (yt.lastPt >= (yt.dur || SRC_DUR) - 1.5) seekScore(0);
        const t0 = yt.lastPt;
        yt.wantPlay = true;
        try { yt.player.playVideo(); } catch (e) { /* 무시 */ }
        yt.lastFrame = 0;
        ytAgain();
        setTimeout(() => {
          if (!ytActive() || !yt.wantPlay) return;
          let pt = t0;
          try { pt = yt.player.getCurrentTime() || t0; } catch (e) { /* 무시 */ }
          if (Math.abs(pt - t0) < 0.4 && !ytPlayingState(yt.state)) {
            toast('유튜브 화면의 ▶를 한 번 눌러 주세요');
            if (!yt.expanded) { setYtExpanded(true); reanchorLayout(); }
          }
        }, 1800);
      }
      paintTransport();
    } else {
      if (autoOn) autoStop(false); else autoStart();
    }
  }

  function setLinked(on, opts) {
    on = !!on;
    if (!(opts && opts.force) && yt.linked === on) { paintTransport(); return; }
    yt.linked = on;
    if (!(opts && opts.persist === false)) {
      try { localStorage.setItem(LINK_KEY, on ? '1' : '0'); } catch (e) { /* 무시 */ }
    }
    if (!on) {
      if (ytActive() && ytPlayingNow()) {
        yt.wantPlay = false;
        try { yt.player.pauseVideo(); } catch (e) { /* 무시 */ }
      }
      autoOn = false;
      autoT = clamp(autoT, 0, totalTime);
      smoothY = null;
    } else {
      if (!yt.ready) loadYT();
      else seekPlayer(autoT);
    }
    paintTransport();
    paintSpeed();
    if (!(opts && opts.quiet)) {
      toast(on ? '유튜브 음원에 맞춰 악보가 움직입니다' : '음원 없이 악보만 스크롤합니다 · ▶ 자동 스크롤');
    }
  }

  // 악보 시각 t 로 이동 (음원이 있으면 음원도 함께)
  function seekScore(t) {
    measure();
    t = clamp(Number(t) || 0, 0, totalTime);
    autoT = t;
    autoSec = sectionOfPage(pageAtTime(t));
    if (yt.linked) {
      seekPlayer(t);
      // 멈춰 있을 때는 유튜브가 seek 을 늦게 받아들일 수 있다 — 표시는 목표 자리로 두고, ▶ 를 누를 때 다시 맞춘다
      if (!ytPlayingNow()) yt.lastPt = clamp(t - syncStore.offset, 0, yt.dur || SRC_DUR);
    }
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
      if (yt.linked) seekPlayer(t);
      else { autoLast = 0; smoothY = scTop(); }
      setCurPage(p, true);
      expectedScroll = scTop();
      return;
    }
    // 멈춰 있을 때 — 그 쪽 맨 위를 화면 위쪽(헤더 아래)에 둔다
    autoT = t;
    autoSec = sectionOfPage(p);
    if (yt.linked) {
      seekPlayer(t);
      // 멈춰 있을 때는 유튜브가 seek 을 늦게 받아들일 수 있다 — 표시는 목표 자리로 두고, ▶ 를 누를 때 다시 맞춘다
      if (!ytPlayingNow()) yt.lastPt = clamp(t - syncStore.offset, 0, yt.dur || SRC_DUR);
    }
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
      if (ytActive()) {
        if (y === expectedScroll) return;
        if (now() < ignoreManualUntil) return;
        if (Math.abs(y - expectedScroll) > 8) startManualHold();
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

  // ---------- 유튜브 판 접기/펴기 ----------
  function setYtExpanded(on) {
    yt.expanded = !!on;
    const panel = $('#ytPanel');
    if (panel) panel.classList.toggle('open', yt.expanded);
    const btn = $('#ytToggle');
    if (btn) btn.setAttribute('aria-expanded', yt.expanded ? 'true' : 'false');
    const lab = $('#ytToggleLabel');
    if (lab) lab.textContent = yt.expanded ? '음원 영상 접기' : '음원 영상 크게 보기';
  }
  // 악보를 보다가도 음원 화면으로 돌아가기(광고 건너뛰기·유튜브 조작). 전체화면이면 먼저 나온다.
  function showPlayer() {
    if (isFs()) { exitFs(); setTimeout(showPlayer, 320); return; }
    setYtExpanded(true);
    reanchorLayout();
    const p = $('#ytPanel');
    if (!p) return;
    ignoreManualUntil = now() + 900;
    scrollToY(posOf(p) - headHeight() + 4, true);
    setTimeout(() => { expectedScroll = scTop(); }, 700);
    resetIdle();
  }

  // ---------- 싱크 맞춤 ----------
  function saveSync() {
    try { localStorage.setItem(SYNC_KEY, JSON.stringify(syncStore)); } catch (e) { /* 무시 */ }
  }
  function paintSync() {
    const o = $('#offOut');
    if (o) {
      const v = Math.round(syncStore.offset * 10) / 10;
      o.textContent = (v > 0 ? '+' : '') + v + '초';
    }
    $$('#offChips button').forEach((b) => b.classList.remove('on'));
    const list = $('#syncList');
    if (list) {
      list.innerHTML = SECTIONS.map((sec, i) => {
        const base = baseStartOf(i);
        const diff = Math.abs(secStart[i] - base) >= 0.5;
        return '<div class="sync-item">' +
          '<b>' + sec.name + '</b>' +
          '<span class="sync-t">' + fmtClockLong(secStart[i]) + '</span>' +
          '<span class="sync-page">' + sec.page + '쪽' + (diff ? ' · 기본 ' + fmtClockLong(base) : '') + '</span>' +
          '<button type="button" class="sync-s" data-sec="' + i + '" data-dd="-1" aria-label="' + sec.name + ' 시작 1초 앞으로">−1</button>' +
          '<button type="button" class="sync-s" data-sec="' + i + '" data-dd="1" aria-label="' + sec.name + ' 시작 1초 뒤로">+1</button>' +
          '<button type="button" class="sync-s go" data-sec="' + i + '" data-dd="0">지금＝시작</button>' +
          '</div>';
      }).join('');
    }
    const info = $('#syncInfo');
    if (info) {
      const any = syncStore.starts.some((v) => v != null);
      info.textContent = '음원 ' + fmtClockLong(SRC_DUR) + ' · 백대웅 비율 887.9 : 660.0 : 507.0 : 533.1 로 나눈 값' +
        (any ? ' · 손으로 맞춘 장단 있음' : '');
    }
  }
  function applySync() {
    saveSync();
    syncHeights();
    measure();
    paintSync();
    const t = clamp(scoreTimeNow(), 0, totalTime);
    autoT = t;
    /* 싱크를 바꾸면 '악보 시각 ↔ 음원 시각' 대응만 달라진다. 음원은 그 자리에 그대로 두고 악보만 새 대응으로 옮긴다
       (음원을 다시 seek 하면 들리는 자리가 튀거나 처음으로 돌아가는 수가 있다). */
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
  function calibrateSection(i) {
    if (!ytActive()) { toast('음원을 먼저 틀어 주세요'); return; }
    const t = clamp(yt.lastPt + syncStore.offset, 0, SRC_DUR);
    syncStore.starts[i] = Math.round(t * 10) / 10;
    applySync();
    toast(SECTIONS[i].name + ' 시작을 ' + fmtClockLong(secStart[i]) + '로 맞췄습니다');
  }
  function nudgeSection(i, d) {
    const cur = secStart[i] + d;
    syncStore.starts[i] = Math.round(clamp(cur, 0, SRC_DUR) * 10) / 10;
    applySync();
    toast(SECTIONS[i].name + ' 시작 ' + fmtClockLong(secStart[i]));
  }
  function addOffset(d) {
    syncStore.offset = Math.round(clamp(syncStore.offset + d, -300, 300) * 10) / 10;
    applySync();
    toast('싱크 오프셋 ' + (syncStore.offset > 0 ? '+' : '') + syncStore.offset + '초');
  }
  function setFirst() {
    if (!ytActive()) { toast('음원을 먼저 틀어 주세요'); return; }
    syncStore.offset = Math.round(clamp(-yt.lastPt, -300, 300) * 10) / 10;
    applySync();
    toast('지금 들리는 자리를 악보 1쪽 첫 음으로 맞췄습니다');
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

  function init() {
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

    // 재생·배속·음원 연동
    $('#btnAuto').addEventListener('click', playToggle);
    $('#fsAuto').addEventListener('click', () => { playToggle(); resetIdle(); });
    $('#btnLink').addEventListener('click', () => { setLinked(!yt.linked); resetIdle(); });
    $('#btnVideo').addEventListener('click', () => { showPlayer(); });
    const spd = $('#spd');
    spd.value = rate;
    spd.addEventListener('input', (e) => setRate(Number(e.target.value)));
    spd.addEventListener('change', () => setRate(rate, { announce: true }));
    $('#spdDown').addEventListener('click', () => bumpRate(-1));
    $('#spdUp').addEventListener('click', () => bumpRate(1));
    $('#fsSpdDown').addEventListener('click', () => { bumpRate(-1); resetIdle(); });
    $('#fsSpdUp').addEventListener('click', () => { bumpRate(1); resetIdle(); });
    $('#fsPrev').addEventListener('click', () => { scrollToPage(curPage - 1); resetIdle(); });
    $('#fsNext').addEventListener('click', () => { scrollToPage(curPage + 1); resetIdle(); });
    stage.addEventListener('pointerdown', resetIdle);

    // 유튜브 판
    $('#ytToggle').addEventListener('click', () => { setYtExpanded(!yt.expanded); reanchorLayout(); });
    const head = $('#ytPanel .yt-head');
    if (head) head.addEventListener('dblclick', () => { setYtExpanded(!yt.expanded); reanchorLayout(); });

    // 싱크 맞춤
    const panel = $('#syncPanel');
    const syncBtn = $('#btnSync');
    const toggleSync = (on) => {
      panel.hidden = !on;
      syncBtn.setAttribute('aria-expanded', on ? 'true' : 'false');
      syncBtn.classList.toggle('on', on);
      reanchorLayout();
    };
    syncBtn.addEventListener('click', () => toggleSync(panel.hidden));
    $('#syncClose').addEventListener('click', () => toggleSync(false));
    $('#offChips').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) addOffset(Number(b.dataset.d) || 0);
    });
    $('#setFirst').addEventListener('click', setFirst);
    $('#syncReset').addEventListener('click', () => {
      syncStore.offset = 0;
      syncStore.starts = [null, null, null, null];
      applySync();
      toast('싱크를 처음 배분으로 되돌렸습니다');
    });
    $('#syncList').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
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

    setYtExpanded(window.innerWidth >= 700);
    paintSync();
    paintTransport();
    syncHeights();
    requestAnimationFrame(() => { syncHeights(); measure(); paintSync(); paintSpeed(); });
    onScroll();
    paintClock();
    if (yt.linked) loadYT();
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
    // 유튜브
    yt,
    get ytReady() { return yt.ready; },
    get ytActive() { return ytActive(); },
    get ytState() { return yt.state; },
    get ytTime() { return yt.lastPt; },
    get ytError() { return yt.errored; },
    get linked() { return yt.linked; },
    get offset() { return syncStore.offset; },
    get syncStarts() { return syncStore.starts.slice(); },
    playToggle, setLinked, seekScore, setYtExpanded, loadYT, showPlayer,
    seekPlayer(t) { seekPlayer(t); },
    addOffset, setFirst, calibrateSection, nudgeSection, applySync,
    scrollToTime(t) { measure(); const y = scrollAtTime(clamp(t, 0, totalTime)); setScroll(y); return y; },
    seek(sec) { return seekScore(sec); },
    get progress() { return clamp(scoreTimeNow() / totalTime, 0, 1); },
    get autoPage() { return pageAtTime(scoreTimeNow()); },
    pxPerSec() { return pagePxPerSec(curPage) * rate; }
  };
})();
