/* 이용구 채보 이생강류 대금산조 — 손사보 35쪽 화면
   · 전체화면(브라우저 Fullscreen + 모바일 폴백)
   · 탭으로 쪽 넘김 (오른쪽 70% 다음 · 왼쪽 30% 이전)
   · 장단별 기본 속도 자동 스크롤 (백대웅 채보 장단 템포 기준) + 0.50~2.00× 배속
   · 장단별 메트로놈 */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  const PAGES = 35;
  // 장단: 페이지 시작 · 박자 · 한 마디의 박 수 · 한 박의 쪼갬 · 기본 빠르기(점4분음표=♩.)
  const SECTIONS = [
    { name: '진양', page: 1, meter: '6/8', beats: 2, sub: 3, bpm: 40, unit: '♩.', quarter: 60 },
    { name: '중모리', page: 9, meter: '12/8', beats: 4, sub: 3, bpm: 56, unit: '♩.', quarter: 84 },
    { name: '중중모리', page: 18, meter: '12/8', beats: 4, sub: 3, bpm: 80, unit: '♩.', quarter: 120 },
    { name: '자진모리', page: 27, meter: '12/8', beats: 4, sub: 3, bpm: 100, unit: '♩.', quarter: 150 }
  ];
  /* 백대웅 채보(이생강 연주) 분석값 — 장단별 장단 수·1장단 평균 소요 시간·총 연주 시간
     진양조 97장단 887.9초(1장단 9.15초 · ♩.≈40 · 이용구 악보는 6/8 두 마디가 1장단)
     중모리 77장단 660.0초(1장단 8.57초 · ♩=84) · 중중모리 169장단 507.0초(1장단 3.00초 · ♩.=80)
     자진모리 222장단 533.1초(1장단 2.40초 · ♩.=100) */
  const SEC_META = {
    '진양': { jangdan: 97, per: 9.15, total: 887.9, tempo: '♩.≈40', rule: '6/8 두 마디 = 1장단' },
    '중모리': { jangdan: 77, per: 8.57, total: 660.0, tempo: '♩=84', rule: '12/8 한 마디 = 1장단' },
    '중중모리': { jangdan: 169, per: 3.00, total: 507.0, tempo: '♩.=80', rule: '12/8 한 마디 = 1장단' },
    '자진모리': { jangdan: 222, per: 2.40, total: 533.1, tempo: '♩.=100', rule: '12/8 한 마디 = 1장단' }
  };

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
  // 그 장단 한 쪽의 연주 시간 = (장단 수 ÷ 이 장단 쪽 수) × 1장단 소요 시간
  function pageTimeSec(sec) {
    const m = SEC_META[sec.name];
    return (m.jangdan / pagesIn(sec)) * m.per;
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

  function beatLen() {
    return 60 / Math.max(20, M.bpm);   // bpm 은 점4분음표(♩.) 기준
  }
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

  // ---------- 쪽별 화면 높이 · 스크롤 속도 ----------
  const pageTop = new Map();     // 쪽 → 문서 좌표
  const pageSpan = new Map();    // 쪽 → 다음 쪽까지의 화면 픽셀 길이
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
  }
  // 쪽 높이 ÷ 그 쪽의 연주 시간 = 기본 px/sec (화면 폭이 달라져도 시간은 같다)
  function pagePxPerSec(p) {
    return (pageSpan.get(p) || 1) / pageTimeSec(sectionOfPage(p));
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

  // 배속 (0.50 ~ 2.00×)
  const RATE_KEY = 'sanjo.autoRate';
  const RATE_MIN = 0.5, RATE_MAX = 2, RATE_STEP = 0.05, RATE_BTN = 0.1;
  let rate = 1;
  try {
    const saved = parseFloat(localStorage.getItem(RATE_KEY));
    if (isFinite(saved)) rate = clamp(saved, RATE_MIN, RATE_MAX);
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  function fmtRate() { return rate.toFixed(2) + '×'; }
  function fmtClock(sec) {
    const s = Math.round(sec);
    if (s < 90) return s + '초';
    return Math.floor(s / 60) + '분 ' + (s % 60) + '초';
  }

  function paintSpeed() {
    const sec = curSec;
    const meta = SEC_META[sec.name];
    const perPage = pageTimeSec(sec) / rate;
    const px = pagePxPerSec(curPage) * rate;
    const basis = sec.name + ' 1장단 ' + meta.per.toFixed(2) + '초 (' + meta.tempo + ') · ' + meta.rule;
    const out = $('#spdOut');
    if (out) {
      const wide = window.innerWidth >= 520;
      out.textContent = wide
        ? sec.name + ' · 1장단 ' + meta.per.toFixed(2) + '초 · ' + meta.tempo
          + ' · 1쪽 ' + fmtClock(perPage) + ' · ' + fmtRate()
        : '1쪽 ' + fmtClock(perPage) + ' · ' + fmtRate() + ' · 1장단 ' + meta.per.toFixed(2) + '초';
      out.title = basis + ' · 쪽 평균 ' + px.toFixed(1) + 'px/s · 이 쪽 ' + Math.round(holdOf(curPage) * 100) + '%까지는 위쪽 유지, 그 뒤부터 따라 내려감';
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
    rate = clamp(Math.round(v / RATE_STEP) * RATE_STEP, RATE_MIN, RATE_MAX);
    try { localStorage.setItem(RATE_KEY, rate.toFixed(2)); } catch (e) { /* 무시 */ }
    paintSpeed();
    if (opts && opts.announce) {
      toast('배속 ' + fmtRate() + ' · 1쪽 ' + fmtClock(pageTimeSec(curSec) / rate));
    }
  }

  // ---------- 자동 스크롤 ----------
  /* 쪽을 넘길 때마다 새 쪽 맨 위에서 시작하고, 그 쪽의 절반쯤(HOLD 47%) 불 때까지는
     위쪽을 가만히 보여 준다. 그 뒤부터는 연주 위치가 화면에서 조금씩 올라가도록
     다음 쪽 맨 위까지 같은 속도로 따라 내려간다(속도가 갑자기 바뀌지 않고,
     쪽이 바뀌는 순간에는 연주 위치가 딱 화면 위쪽에 닿으므로 끊김이 없다).
     화면이 짧아 47% 전에 연주 위치가 화면 밖으로 나가면 그 직전에서 시작한다. */
  const HOLD = 0.47;                 // 이만큼 지나기 전까지는 스크롤하지 않는다(0.45~0.50 사이)
  let bandH = 600;                   // 악보가 실제로 보이는 세로 길이(헤더·메트로놈 판 아래)

  function measureBand() {
    if (isFs()) { bandH = Math.max(120, scHeight()); return; }
    const dock = $('#dock');
    bandH = Math.max(120, scHeight() - headHeight() - (dock ? dock.offsetHeight : 0));
  }
  function pageBase(p) {             // 그 쪽 맨 위를 화면 위쪽(헤더 아래)에 둔 스크롤 위치
    const t = pageTop.get(p);
    return Math.max(0, (t === undefined ? 0 : t) - headHeight());
  }
  // 이 쪽에서 스크롤을 시작하는 진행률 — 기본 HOLD, 화면이 짧으면 연주 위치가 화면 밖으로
  // 나가기 직전(보이는 영역의 88%)에서 시작한다
  function holdOf(p) {
    const span = pageSpan.get(p) || 1;
    return clamp(0.88 * bandH / span, 0.2, HOLD);
  }
  // 쪽 p 를 진행률 prog 만큼 불었을 때의 스크롤 위치
  function scrollForProgress(p, prog) {
    const base = pageBase(p);
    const span = pageSpan.get(p) || 1;
    const h = holdOf(p);
    const f = prog <= h ? 0 : Math.min(1, (prog - h) / (1 - h));
    return clamp(base + span * f, 0, scMax());
  }
  // 스크롤 위치를 (쪽, 진행률)로 되돌린다 — 사용자가 민 자리나 전체화면 전환 뒤 다시 맞출 때
  function progressAtScroll(y) {
    const p = pageAtPos(y);
    const base = pageBase(p);
    const span = pageSpan.get(p) || 1;
    const h = holdOf(p);
    const f = clamp((y - base) / span, 0, 1);
    return { page: p, prog: f <= 0 ? 0 : h + (1 - h) * f };
  }

  let autoOn = false, autoPage = 1, autoElapsed = 0, autoLast = 0, autoRaf = 0, autoSec = SECTIONS[0];
  let autoHoldUntil = 0;             // 시작할 때 쪽 맨 위로 부드럽게 옮기는 동안은 손대지 않는다
  let expectedScroll = 0;            // 우리가 마지막으로 옮긴 자리(사용자가 민 것과 구별)

  const pageTimeOf = (p) => pageTimeSec(sectionOfPage(p));
  const pageProgress = () => clamp(autoElapsed / pageTimeOf(autoPage), 0, 1);

  function setScroll(y) {
    const s = scEl();
    if (s) s.scrollTop = y; else window.scrollTo({ top: y, behavior: 'auto' });
    expectedScroll = scTop();
  }

  function autoStart() {
    if (autoOn) return;
    measure();
    const at = progressAtScroll(scTop());
    autoPage = at.page;
    autoElapsed = at.prog * pageTimeOf(at.page);
    autoSec = sectionOfPage(autoPage);
    autoOn = true;
    autoLast = 0;
    autoHoldUntil = 0;
    // 쪽 맨 위보다 위(안내문 쪽)에 있을 때는 그 쪽 맨 위로 부드럽게 옮겨 놓고 시작한다
    const base0 = pageBase(autoPage);
    if (at.prog <= 0 && scTop() < base0 - 4) {
      scrollToY(base0, true);
      autoHoldUntil = performance.now() + 420;
    }
    expectedScroll = scTop();
    autoRaf = requestAnimationFrame(autoStep);
    paintAuto();
    const m = SEC_META[autoSec.name];
    toast('자동 스크롤 · ' + autoSec.name + ' 1장단 ' + m.per.toFixed(2) + '초 (' + m.tempo + ') · ' + fmtRate());
  }
  function autoStop(ended) {
    if (!autoOn) return;
    autoOn = false;
    if (autoRaf) cancelAnimationFrame(autoRaf);
    autoRaf = 0; autoLast = 0;
    expectedScroll = scTop();
    paintAuto();
    if (ended) toast('마지막 쪽까지 내려왔습니다');
  }
  function autoStep(t) {
    if (!autoOn) return;
    if (!autoLast) autoLast = t;
    // 시작할 때 쪽 맨 위로 부드럽게 옮기는 중이면 그 이동을 방해하지 않는다
    if (t < autoHoldUntil) {
      autoLast = t;
      expectedScroll = scTop();
      autoRaf = requestAnimationFrame(autoStep);
      return;
    }
    let dt = (t - autoLast) / 1000;
    autoLast = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.3) dt = 0.3;               // 탭이 잠깐 멈췄다 돌아온 경우 튀지 않게
    autoElapsed += dt * rate;
    // 쪽 시간을 다 채우면 다음 쪽으로 — 새 쪽은 다시 맨 위에서 시작한다
    let guard = 0;
    while (guard++ < 80 && autoPage < PAGES && autoElapsed >= pageTimeOf(autoPage)) {
      autoElapsed -= pageTimeOf(autoPage);
      autoPage++;
    }
    const sec = sectionOfPage(autoPage);
    if (sec !== autoSec) {
      autoSec = sec;
      paintSpeed();
      const m = SEC_META[sec.name];
      toast(sec.name + ' · 1장단 ' + m.per.toFixed(2) + '초 (' + m.tempo + ')');
    }
    const prog = pageProgress();
    setScroll(scrollForProgress(autoPage, prog));
    if (autoPage >= PAGES && prog >= 1) { autoStop(true); return; }
    autoRaf = requestAnimationFrame(autoStep);
  }
  function paintAuto() {
    [['#btnAuto', '▶ 자동 스크롤', '⏸ 자동 스크롤 정지'], ['#fsAuto', '▶ 스크롤 시작', '⏸ 정지']]
      .forEach(([sel, off, on]) => {
        const b = $(sel);
        if (!b) return;
        b.textContent = autoOn ? on : off;
        b.setAttribute('aria-pressed', autoOn ? 'true' : 'false');
        b.classList.toggle('on', autoOn);
      });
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
    const el = document.getElementById('p' + p);
    if (!el) return;
    const y = posOf(el) - headHeight();
    const instant = !!(opts && opts.instant);
    // 자동 스크롤 중에는 바로 그 쪽에 맞춘다(부드러운 이동은 스크롤과 싸운다)
    scrollToY(y, !instant && !autoOn);
    setCurPage(p, true);
    // 쪽을 옮기면 그 쪽은 다시 맨 위에서, 진행률 0부터 시작한다
    if (autoOn) { autoPage = p; autoElapsed = 0; autoSec = sectionOfPage(p); autoLast = 0; }
    expectedScroll = scTop();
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
      const probe = scViewTop() + scHeight() * 0.42;
      let best = 1;
      const figs = $$('#score .page');
      for (const f of figs) {
        if (f.getBoundingClientRect().top <= probe) best = Number(f.dataset.page);
        else break;
      }
      setCurPage(best, false);
      if (autoOn && performance.now() >= autoHoldUntil && Math.abs(y - expectedScroll) > 24) {
        // 자동 스크롤 중에 사용자가 직접 민 경우 — 그 자리에서 이어 간다
        const at = progressAtScroll(y);
        autoPage = at.page;
        autoElapsed = at.prog * pageTimeOf(at.page);
        autoSec = sectionOfPage(autoPage);
        expectedScroll = y;
      } else if (!autoOn) {
        expectedScroll = y;
      }
    });
  }

  // ---------- 전체화면 ----------
  let fsReturnPage = 0;   // 전체화면을 드나들 때 돌아갈 쪽(전환 중 쪽 번호가 초기화되기 전에 잡아 둔다)
  function afterFsChange(on) {
    const target = fsReturnPage || curPage;
    fsReturnPage = 0;
    // 자동 스크롤 중이면 쪽 안에서 보던 진행률을 그대로 이어 간다
    const keepProg = autoOn ? pageProgress() : 0;
    const keepPage = autoPage;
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
      scrollToPage(target, { instant: true });
      if (autoOn) {
        autoPage = keepPage;
        autoElapsed = keepProg * pageTimeOf(autoPage);
        autoLast = 0;
        autoSec = sectionOfPage(autoPage);
        setScroll(scrollForProgress(autoPage, keepProg));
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
    toastTimer = setTimeout(() => el.classList.remove('on'), 1800);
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

    // 자동 스크롤 · 배속
    $('#btnAuto').addEventListener('click', () => { autoOn ? autoStop(false) : autoStart(); });
    $('#fsAuto').addEventListener('click', () => { autoOn ? autoStop(false) : autoStart(); resetIdle(); });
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
    $('#grip').addEventListener('click', () => { dock.classList.toggle('open'); syncHeights(); measure(); });

    bindTapTurn();
    $('#btnFollow').classList.add('on');
    applySection(SECTIONS[0], false);
    window.addEventListener('scroll', onScroll, { passive: true });
    stage.addEventListener('scroll', onScroll, { passive: true });
    if (scanScroll) scanScroll.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', () => { syncHeights(); measure(); if (autoOn) { autoLast = 0; setScroll(scrollForProgress(autoPage, pageProgress())); } paintSpeed(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { syncHeights(); measure(); });

    // 키보드: ←/→ 쪽 넘김, Space 자동 스크롤
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'ArrowRight') { scrollToPage(curPage + 1); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { scrollToPage(curPage - 1); e.preventDefault(); }
      else if (e.key === ' ' || e.key === 'Spacebar') { autoOn ? autoStop(false) : autoStart(); e.preventDefault(); }
      else if (e.key === 'Escape' && isFs()) { exitFs(); }
    });

    syncHeights();
    requestAnimationFrame(() => { syncHeights(); measure(); paintSpeed(); });
    onScroll();
    paintSpeed();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SanjoApp = {
    SECTIONS, SEC_META, sectionOfPage, pagesIn, pageTimeSec,
    get page() { return curPage; },
    get section() { return curSec; },
    get autoOn() { return autoOn; },
    get rate() { return rate; },
    get fsMode() { return fsMode; },
    pagePxPerSec, setRate, scrollToPage, autoStart, autoStop,
    HOLD, scrollForProgress, progressAtScroll, holdOf,
    get bandH() { return bandH; },
    pageBaseFor(p) { measure(); return pageBase(p); },
    get progress() { return autoOn ? pageProgress() : 0; },
    get autoPage() { return autoPage; },
    pxPerSec() { return pagePxPerSec(curPage) * rate; }
  };
})();
