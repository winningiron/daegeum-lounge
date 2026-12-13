/* 이용구 채보 이생강류 대금산조 — 손사보 35쪽 화면 + 장단별 메트로놈 */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  const PAGES = 35;
  // 장단: 페이지 시작 · 박자 · 한 마디의 박 수 · 한 박의 쪼갬 · 기본 빠르기(점4분음표=♩.)
  const SECTIONS = [
    { name: '진양', page: 1, meter: '6/8', beats: 2, sub: 3, bpm: 40, unit: '♩.', quarter: 60 },
    { name: '중모리', page: 9, meter: '12/8', beats: 4, sub: 3, bpm: 56, unit: '♩.', quarter: 84 },
    { name: '중중모리', page: 18, meter: '12/8', beats: 4, sub: 3, bpm: 80, unit: '♩.', quarter: 120 },
    { name: '자진모리', page: 27, meter: '12/8', beats: 4, sub: 3, bpm: 100, unit: '♩.', quarter: 150 }
  ];
  function sectionOfPage(p) {
    let cur = SECTIONS[0];
    for (const s of SECTIONS) if (p >= s.page) cur = s;
    return cur;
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
    // bpm 은 점4분음표(♩.) 기준
    return 60 / Math.max(20, M.bpm);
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
    M.bpm = Math.max(20, Math.min(180, Math.round(bpm)));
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
    if (jump) scrollToPage(sec.page);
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
  }

  function scrollToPage(p) {
    p = Math.max(1, Math.min(PAGES, p));
    const el = document.getElementById('p' + p);
    if (!el) return;
    const head = document.querySelector('.top').getBoundingClientRect().height +
      document.querySelector('.tabs').getBoundingClientRect().height +
      document.querySelector('.jumpbar').getBoundingClientRect().height;
    const y = el.getBoundingClientRect().top + window.scrollY - head - 8;
    window.scrollTo({ top: y, behavior: 'smooth' });
    setCurPage(p, true);
  }

  function setCurPage(p, fromJump) {
    if (curPage === p && fromJump !== true) return;
    curPage = p;
    $('#pageInput').value = p;
    $('#curPage').textContent = p;
    const sec = sectionOfPage(p);
    if (sec !== curSec) {
      if (followPage) {
        applySection(sec, false);
      } else {
        curSec = sec;
        $('#curSec').textContent = sec.name;
        $$('#secChips .chip').forEach((c) => c.classList.toggle('on', c.dataset.name === sec.name));
      }
    }
  }

  let rafPending = false;
  function onScroll() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      const probe = window.innerHeight * 0.42;
      let best = 1;
      const figs = $$('#score .page');
      for (const f of figs) {
        const r = f.getBoundingClientRect();
        if (r.top <= probe) best = Number(f.dataset.page);
        else break;
      }
      setCurPage(best, false);
    });
  }

  // ---------- 탭 ----------
  let view = 'scan';
  function setView(v) {
    if (view === v) return;
    view = v;
    $$('.tab').forEach((t) => {
      const on = t.dataset.view === v;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('#viewScan').hidden = v !== 'scan';
    $('#viewXml').hidden = v !== 'xml';
    document.querySelector('.jumpbar').style.display = v === 'scan' ? '' : 'none';
    document.body.classList.toggle('xml-view', v === 'xml');
    if (v === 'xml' && M.on) metroStop();      // 시범 악보로 넘어가면 손사보 메트로놈은 멈춘다
    if (window.XmlView) window.XmlView.show(v === 'xml');
    window.scrollTo({ top: 0 });
  }

  // ---------- 시작 ----------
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

    $$('.tab').forEach((t) => t.addEventListener('click', () => setView(t.dataset.view)));

    // dock 접기/펴기
    const dock = $('#dock');
    $('#grip').addEventListener('click', () => dock.classList.toggle('open'));
    const syncDock = () => document.documentElement.style.setProperty('--dock-h', dock.offsetHeight + 'px');
    syncDock();
    window.addEventListener('resize', syncDock);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncDock);

    $('#btnFollow').classList.add('on');
    applySection(SECTIONS[0], false);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.SanjoApp = { SECTIONS, sectionOfPage, get page() { return curPage; }, scrollToPage };
})();
