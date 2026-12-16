/* 대금 정악보 — 오른쪽→왼쪽 읽기 뷰어
   · 터치식: 화면 왼쪽 탭 = 다음 쪽, 오른쪽 탭 = 이전 쪽 (스와이프·←/→ 키도)
   · 쪽 띠는 [다음 쪽][현재 쪽][이전 쪽] 순서 — 정간보를 읽는 방향과 같이 다음 쪽이 현재 쪽의 왼쪽에 선다
   · 자동 스크롤: 윗단을 부는 동안은 멈춰 대기 → 아랫단을 부를 때부터 띠가 오른쪽으로 움직여 다음 쪽이 왼쪽에서 들어온다 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const DATA = window.JEONGAK || null;

  const el = {
    viewer: $('#viewer'), stage: $('#stage'), pageView: $('#pageView'), pageImg: $('#pageImg'), strip: $('#strip'),
    loading: $('#loading'), phaseTag: $('#phaseTag'),
    curPage: $('#curPage'), totalPages: $('#totalPages'), curSong: $('#curSong'),
    btnPrev: $('#btnPrev'), btnNext: $('#btnNext'),
    btnModeTap: $('#btnModeTap'), btnModeAuto: $('#btnModeAuto'),
    autoBar: $('#autoBar'), btnAutoPlay: $('#btnAutoPlay'),
    spd: $('#spd'), spdOut: $('#spdOut'), spdDown: $('#spdDown'), spdUp: $('#spdUp'),
    autoPhase: $('#autoPhase'), hint: $('#hint'), autoHintP: $('#autoHintP'), emptyHint: $('#emptyHint'),
    pdfList: $('#pdfList'), pdfNote: $('#pdfNote'), tocPdfs: $('#tocPdfs'),
    tocPanel: $('#tocPanel'), backdrop: $('#backdrop'), btnToc: $('#btnToc'),
    tocClose: $('#tocClose'), tocList: $('#tocList'), tocCount: $('#tocCount'),
    wholeOpen: $('#wholeOpen'), wholeCopy: $('#wholeCopy'),
    btnFs: $('#btnFs'), fsBar: $('#fsBar'), fsCur: $('#fsCur'), fsTotal: $('#fsTotal'),
    fsNext: $('#fsNext'), fsPrev: $('#fsPrev'), fsModeTap: $('#fsModeTap'), fsModeAuto: $('#fsModeAuto'),
    fsAutoGrp: $('#fsAutoGrp'), fsPlay: $('#fsPlay'), fsSpdGrp: $('#fsSpdGrp'),
    fsSpdDown: $('#fsSpdDown'), fsSpdOut: $('#fsSpdOut'), fsSpdUp: $('#fsSpdUp'), fsExit: $('#fsExit'),
    toast: $('#toast')
  };

  if (!DATA || !Array.isArray(DATA.pages) || !DATA.pages.length) {
    if (el.emptyHint) el.emptyHint.hidden = false;
    if (el.loading) el.loading.classList.add('is-hidden');
    return;
  }

  const PAGES = DATA.pages.slice().sort((a, b) => a.n - b.n);
  const FRONT = DATA.front || [];
  const SONGS = DATA.songs || [];
  const DEF = DATA.defaults || {};
  const N = PAGES.length;

  /* ---------------- 쪽 → 곡 찾기 ---------------- */
  const pageOwner = {};   // 쪽 번호 → {song, sub, title}
  // 하위 구분(남창·여창)이 있는 곡은 그 구분을 먼저 붙이고, 남는 쪽은 곡 이름으로 채운다
  SONGS.forEach((s) => {
    (s.sub || []).forEach((sub) => {
      for (let n = sub.start; n <= sub.end; n++) {
        pageOwner[n] = { song: s, sub: sub, title: s.title + ' · ' + sub.title };
      }
    });
  });
  SONGS.forEach((s) => {
    for (let n = s.start; n <= s.end; n++) {
      if (!pageOwner[n]) pageOwner[n] = { song: s, sub: null, title: s.title };
    }
  });
  FRONT.forEach((f) => {
    (f.pageList || []).forEach((n) => { if (!pageOwner[n]) pageOwner[n] = { song: f, sub: null, title: f.title }; });
  });

  function ownerOf(n) { return pageOwner[n] || null; }
  function songFor(n) {
    const o = ownerOf(n);
    if (!o) return null;
    return o.sub ? o.sub : o.song;
  }
  function rangeLabel(o) {
    const a = o.start, b = o.end;
    return a === b ? 'p.' + a : 'p.' + a + '–' + b;
  }

  /* ---------------- 상태 ---------------- */
  let cur = 1;
  let mode = 'tap';
  let running = false;
  let elapsed = 0;
  let rate = 1;
  try {
    const r = parseFloat(localStorage.getItem('jeongak.rate') || '1');
    if (isFinite(r) && r >= 0.5 && r <= 2) rate = r;
  } catch (e) { /* 저장소를 못 쓰면 기본값 */ }
  let raf = 0, lastT = 0;
  let pageW = 0, panMax = 0, x = 0;
  let toastTimer = 0, tocCloseTimer = 0;
  let fsMode = null;            // null | 'native'(Fullscreen API) | 'fallback'(CSS 풀스크린)
  let fsIdleTimer = 0;
  const isFs = () => !!fsMode;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pageOf = (n) => PAGES[clamp(n, 1, N) - 1];

  function holdOf(n) {
    const pg = pageOf(n);
    if (pg && typeof pg.hold === 'number') return clamp(pg.hold, 0, 1);
    const h = typeof DEF.holdRatio === 'number' ? DEF.holdRatio : 0.55;
    return clamp(h, 0, 1);
  }
  function secondsOf(n) {
    const pg = pageOf(n);
    if (pg && typeof pg.seconds === 'number' && pg.seconds > 0) return pg.seconds;
    return (typeof DEF.pageSeconds === 'number' && DEF.pageSeconds > 0) ? DEF.pageSeconds : 24;
  }
  function progress() {
    const d = secondsOf(cur);
    return d > 0 ? clamp(elapsed / d, 0, 1) : 0;
  }
  function phaseNow() {
    if (holdOf(cur) <= 0.001) return 'scroll';
    return progress() <= holdOf(cur) ? 'hold' : 'scroll';
  }

  /* ---------------- 토스트 · 링크 복사 ---------------- */
  function toast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('is-on'), 2400);
  }
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }
  function absUrl(rel) {
    try { return new URL(rel, location.href).href; } catch (e) { return rel; }
  }
  function pageUrl(n) { return location.href.split('#')[0] + '#p=' + n; }

  /* ---------------- 쪽 표시 ---------------- */
  function updateChrome() {
    const o = ownerOf(cur);
    el.curPage.textContent = cur;
    el.totalPages.textContent = N;
    if (el.fsCur) el.fsCur.textContent = cur;
    if (el.fsTotal) el.fsTotal.textContent = N;
    if (el.fsPrev) el.fsPrev.disabled = cur <= 1;
    if (el.fsNext) el.fsNext.disabled = cur >= N;
    el.curSong.textContent = o ? o.title : '—';
    el.btnPrev.disabled = cur <= 1;
    el.btnNext.disabled = cur >= N;
    $$('.toc-item').forEach((b) => {
      const st = Number(b.dataset.start), en = Number(b.dataset.end);
      const isCur = cur >= st && cur <= en;
      b.classList.toggle('is-cur', isCur);
    });
    [cur - 1, cur + 1].forEach((n) => {
      if (n >= 1 && n <= N) { const im = new Image(); im.src = PAGES[n - 1].img; }
    });
  }

  function setPage(n, opts) {
    opts = opts || {};
    n = clamp(Math.round(n) || 1, 1, N);
    cur = n;
    const pg = PAGES[cur - 1];
    el.loading.classList.remove('is-hidden');
    el.loading.textContent = '악보를 불러오는 중…';
    el.pageImg.width = pg.w || 1600;
    el.pageImg.height = pg.h || 2182;
    const o = ownerOf(cur);
    el.pageImg.alt = '대금 정악보 ' + cur + '쪽' + (o ? ' — ' + o.title : '');
    el.pageImg.onload = () => el.loading.classList.add('is-hidden');
    el.pageImg.onerror = () => { el.loading.textContent = '이 쪽 악보를 불러오지 못했습니다.'; };
    el.pageImg.src = pg.img;
    if (!opts.keepElapsed) elapsed = 0;
    updateChrome();
    if (mode === 'auto') { layoutAuto(); buildStrip(); applyAutoTransform(); }
    if (!opts.noHash) {
      try { history.replaceState(null, '', '#p=' + cur); } catch (e) { /* ignore */ }
    }
  }
  function nextPage() {
    if (cur >= N) { if (mode === 'tap') toast('마지막 쪽입니다.'); return; }
    setPage(cur + 1);
  }
  function prevPage() {
    if (cur <= 1) { if (mode === 'tap') toast('첫 쪽입니다.'); return; }
    setPage(cur - 1);
  }

  /* ---------------- 자동 스크롤 기하 (옆으로 놓인 쪽 띠) ---------------- */
  const GAP = 10;               // 쪽 사이 간격(px)
  let pageStep = 0;             // 한 쪽 너비 + 간격

  function layoutAuto() {
    if (mode !== 'auto') return;
    const pg = PAGES[cur - 1];
    const sw = el.stage.clientWidth;
    const sh = el.stage.clientHeight;
    const aspect = (pg.w && pg.h) ? (pg.w / pg.h) : 0.733;
    const zoom = (typeof DEF.autoZoom === 'number' && DEF.autoZoom > 0) ? DEF.autoZoom : 1;
    // 화면 안에 쪽 하나가 다 들어오게(가로·세로 모두) 맞춘다 → 윗단·아랫단이 한눈에 보인다
    pageW = Math.max(120, Math.min(sw, sh * aspect) * zoom);
    pageW = Math.round(pageW * 100) / 100;
    pageStep = Math.round((pageW + GAP) * 100) / 100;
    panMax = Math.max(0, pageW * 1.0 + GAP); // 참고값(한 쪽 넘기는 거리)
    el.strip.style.setProperty('--pw', pageW + 'px');
    Array.from(el.strip.children).forEach((d) => { d.style.width = pageW + 'px'; d.style.marginRight = GAP + 'px'; });
  }

  /* 진행률(0~1) → 쪽 띠의 translateX(px). 진행률이 hold를 넘으면 띠가 한 쪽 너비만큼
     오른쪽으로 밀려 현재 쪽이 오른쪽으로 나가고 다음 쪽이 왼쪽에서 들어온다. */
  function translateFor(prog, st, hold) {
    if (st === undefined) st = pageStep;
    if (hold === undefined) hold = holdOf(cur);
    let t = 0;
    if (hold < 1 && prog > hold) t = (prog - hold) / (1 - hold);
    t = Math.max(0, Math.min(1, t));
    const pad = centerPad();
    return pad - st + t * st;
  }

  function centerPad() {
    const sw = el.stage.clientWidth;
    return Math.max(0, Math.round((sw - pageW) / 2));
  }

  function buildStrip() {
    const frag = document.createDocumentFragment();
    // 오른쪽→왼쪽 읽기: 왼쪽부터 [다음 쪽][현재 쪽][이전 쪽]으로 놓는다
    [cur + 1, cur, cur - 1].forEach((n) => {
      const d = document.createElement('div');
      d.className = 'pg';
      d.dataset.page = String(n);
      d.style.width = pageW + 'px';
      d.style.marginRight = GAP + 'px';
      if (n >= 1 && n <= N) {
        const im = document.createElement('img');
        im.src = PAGES[n - 1].img;
        im.alt = '';
        im.draggable = false;
        d.appendChild(im);
      } else {
        d.classList.add('blank');
      }
      frag.appendChild(d);
    });
    el.strip.innerHTML = '';
    el.strip.appendChild(frag);
  }

  function applyAutoTransform() {
    if (mode !== 'auto') return;
    const p = progress();
    const ph = phaseNow();
    x = translateFor(p);
    el.strip.style.transform = 'translate3d(' + x.toFixed(2) + 'px,0,0)';
    const tPct = Math.round(Math.max(0, Math.min(1, (p - holdOf(cur)) / Math.max(0.001, 1 - holdOf(cur)))) * 100);
    el.phaseTag && el.phaseTag.classList.toggle('hidden', !running);
    if (el.phaseTag) {
      el.phaseTag.textContent = ph === 'hold' ? '윗단 대기' : '아랫단 · 오른쪽으로 ' + tPct + '%';
      el.phaseTag.classList.toggle('scroll', ph === 'scroll');
    }
    if (el.autoPhase) {
      el.autoPhase.classList.toggle('hold', ph === 'hold');
      el.autoPhase.classList.remove('done');
      el.autoPhase.textContent = !running ? '멈춤'
        : (ph === 'hold'
          ? (holdOf(cur) > 0.001 ? '윗단 대기 중… (아랫단부터 넘어가요)' : '넘어가는 중…')
          : '아랫단 · 오른쪽으로 넘어가는 중');
    }
  }

  /* ---------------- 자동 스크롤 재생 ---------------- */
  function syncPlayButtons() {
    if (el.fsPlay) {
      el.fsPlay.classList.toggle('on', running);
      el.fsPlay.setAttribute('aria-pressed', running ? 'true' : 'false');
      el.fsPlay.textContent = running ? '⏸ 멈춤' : '▶ 시작';
    }
  }
  function startAuto() {
    if (running) return;
    if (cur >= N && progress() >= 1) { setPage(1, { keepElapsed: true }); }
    running = true;
    lastT = 0;
    el.btnAutoPlay.classList.add('is-on');
    el.btnAutoPlay.setAttribute('aria-pressed', 'true');
    el.btnAutoPlay.textContent = '⏸ 멈춤';
    syncPlayButtons();
    applyAutoTransform();
    raf = requestAnimationFrame(step);
  }
  function stopAuto(finished) {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0; lastT = 0;
    el.btnAutoPlay.classList.remove('is-on');
    el.btnAutoPlay.setAttribute('aria-pressed', 'false');
    el.btnAutoPlay.textContent = '▶ 자동 스크롤 시작';
    syncPlayButtons();
    if (el.autoPhase) {
      el.autoPhase.classList.remove('hold');
      el.autoPhase.textContent = finished ? '마지막 쪽까지 끝' : '멈춤';
      if (finished) el.autoPhase.classList.add('done');
    }
    if (el.phaseTag) el.phaseTag.classList.add('hidden');
  }
  function step(t) {
    if (!running) return;
    if (!lastT) lastT = t;
    let dt = (t - lastT) / 1000;
    lastT = t;
    if (dt > 0.25) dt = 0.25;
    elapsed += dt * rate;
    let dur = secondsOf(cur);
    let guard = 0;
    while (elapsed >= dur && guard++ < 50) {
      if (cur >= N) {
        elapsed = dur;
        applyAutoTransform();
        stopAuto(true);
        return;
      }
      const carry = elapsed - dur;
      setPage(cur + 1, { keepElapsed: true });
      elapsed = carry;
      dur = secondsOf(cur);
    }
    applyAutoTransform();
    raf = requestAnimationFrame(step);
  }
  function toggleAuto() { if (running) stopAuto(false); else startAuto(); }

  /* ---------------- 전체보기(전체화면) ---------------- */
  function refitFs() {
    if (mode === 'auto') { layoutAuto(); applyAutoTransform(); }
  }
  function resetFsIdle() {
    if (!el.fsBar) return;
    el.fsBar.classList.remove('dim');
    clearTimeout(fsIdleTimer);
    if (isFs()) {
      fsIdleTimer = setTimeout(() => { if (isFs()) el.fsBar.classList.add('dim'); }, 7000);
    }
  }
  function syncFsChrome() {
    const on = isFs();
    if (el.btnFs) {
      el.btnFs.textContent = on ? '⤢ 전체보기 끄기' : '⛶ 전체보기';
      el.btnFs.classList.toggle('is-on', on);
      el.btnFs.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (el.fsBar) el.fsBar.hidden = !on;
    el.viewer.classList.toggle('is-fs', on);
    el.viewer.classList.remove('ui-off');
    document.documentElement.classList.toggle('jk-fs', on);
  }
  async function enterFs() {
    if (isFs()) return;
    let native = false;
    if (el.viewer.requestFullscreen) {
      try {
        await el.viewer.requestFullscreen({ navigationUI: 'hide' });
        native = document.fullscreenElement === el.viewer;
      } catch (e) { native = false; }
    }
    fsMode = native ? 'native' : 'fallback';
    syncFsChrome();
    syncPlayButtons();
    requestAnimationFrame(refitFs);
    setTimeout(() => { if (isFs()) refitFs(); }, 280);
    resetFsIdle();
  }
  function finishExitFs() {
    if (!isFs()) return;
    fsMode = null;
    clearTimeout(fsIdleTimer);
    syncFsChrome();
    requestAnimationFrame(refitFs);
    setTimeout(() => { if (!isFs()) refitFs(); }, 280);
  }
  function exitFs() {
    if (!isFs()) return;
    if (fsMode === 'native' && document.exitFullscreen) {
      document.exitFullscreen().catch(() => finishExitFs());
      // fullscreenchange가 오지 않는 환경(일부 웹뷰)을 위해 잠시 뒤 한 번 더 확인
      setTimeout(() => { if (fsMode === 'native' && document.fullscreenElement !== el.viewer) finishExitFs(); }, 120);
    } else {
      finishExitFs();
    }
  }
  function toggleFs() { if (isFs()) exitFs(); else enterFs(); }
  function toggleFsUi() {
    if (!isFs()) return;
    el.viewer.classList.toggle('ui-off');
    requestAnimationFrame(refitFs);
    resetFsIdle();
  }
  function bumpFsRate(d) { setRate(rate + d); syncFsSpd(); resetFsIdle(); }
  function syncFsSpd() { if (el.fsSpdOut) el.fsSpdOut.textContent = fmtRate(); }

  /* ---------------- 모드 전환 ---------------- */
  function setMode(m, opts) {
    opts = opts || {};
    if (m !== 'auto') m = 'tap';
    if (m === mode) return;
    if (mode === 'auto') stopAuto(false);
    mode = m;
    el.viewer.classList.toggle('mode-tap', mode === 'tap');
    el.viewer.classList.toggle('mode-auto', mode === 'auto');
    el.btnModeTap.classList.toggle('is-active', mode === 'tap');
    el.btnModeAuto.classList.toggle('is-active', mode === 'auto');
    el.btnModeTap.setAttribute('aria-selected', mode === 'tap' ? 'true' : 'false');
    el.btnModeAuto.setAttribute('aria-selected', mode === 'auto' ? 'true' : 'false');
    if (el.fsModeTap) {
      el.fsModeTap.classList.toggle('is-active', mode === 'tap');
      el.fsModeAuto.classList.toggle('is-active', mode === 'auto');
      el.fsModeTap.setAttribute('aria-selected', mode === 'tap' ? 'true' : 'false');
      el.fsModeAuto.setAttribute('aria-selected', mode === 'auto' ? 'true' : 'false');
    }
    if (el.fsAutoGrp) el.fsAutoGrp.classList.toggle('is-hidden', mode !== 'auto');
    if (el.fsSpdGrp) el.fsSpdGrp.classList.toggle('is-hidden', mode !== 'auto');
    el.autoBar.hidden = mode !== 'auto';
    el.autoHintP.hidden = mode !== 'auto';
    el.hint.hidden = mode === 'auto';
    if (mode === 'auto') {
      elapsed = 0;
      el.strip.hidden = false;
      layoutAuto();
      buildStrip();
      applyAutoTransform();
      if (!opts.silent) startAuto();
    } else {
      el.strip.hidden = true;
      el.strip.innerHTML = '';
      el.strip.style.transform = '';
      pageW = 0; panMax = 0; x = 0; pageStep = 0;
      if (el.phaseTag) el.phaseTag.classList.add('hidden');
    }
  }

  /* ---------------- 속도 ---------------- */
  function fmtRate() { return rate.toFixed(2) + '×'; }
  function setRate(v) {
    rate = clamp(Math.round(v * 100) / 100, 0.5, 2);
    el.spd.value = String(rate);
    el.spdOut.textContent = fmtRate();
    if (el.fsSpdOut) el.fsSpdOut.textContent = fmtRate();
    try { localStorage.setItem('jeongak.rate', String(rate)); } catch (e) { /* ignore */ }
    if (mode === 'auto') applyAutoTransform();
  }

  /* ---------------- 차례 ---------------- */
  function pageRange(o) {
    const a = o.musicStart || o.start, b = o.musicEnd || o.end;
    return a === b ? 'p.' + a : 'p.' + a + '–' + b;
  }
  function tocButton(o, indent) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toc-item' + (indent ? ' sub' : '');
    b.dataset.start = String(o.start);
    b.dataset.end = String(o.end);
    b.dataset.jump = String(o.musicStart || o.start);
    b.innerHTML =
      '<span class="toc-no"></span>' +
      '<span class="toc-main"><span class="toc-title"></span>' +
      (o.meta ? '<span class="toc-meta"></span>' : '') + '</span>' +
      '<span class="toc-pg"></span>';
    b.querySelector('.toc-no').textContent = (o.no != null && o.no !== '') ? o.no : '·';
    b.querySelector('.toc-title').textContent = o.title + (o.hanja ? ' ' + o.hanja : '');
    if (o.meta) b.querySelector('.toc-meta').textContent = o.meta;
    b.querySelector('.toc-pg').textContent = pageRange(o);
    b.addEventListener('click', () => {
      const jump = Number(b.dataset.jump);
      setPage(jump);
      closeToc();
      toast(o.title + ' · ' + pageRange(o).replace('–', '~') + '쪽으로 갑니다');
    });
    li.appendChild(b);
    return li;
  }
  function buildToc() {
    el.tocList.innerHTML = '';
    const total = SONGS.length;
    el.tocCount.textContent = total ? '악보 ' + total + '곡' : '';

    if (FRONT.length) {
      const head = document.createElement('li');
      head.className = 'toc-sep';
      head.textContent = '책 앞부분';
      el.tocList.appendChild(head);
      FRONT.forEach((f) => el.tocList.appendChild(tocButton(f, false)));
      const sep = document.createElement('li');
      sep.className = 'toc-sep';
      sep.textContent = '악보';
      el.tocList.appendChild(sep);
    }
    SONGS.forEach((s) => {
      el.tocList.appendChild(tocButton(s, false));
      (s.sub || []).forEach((sub) => el.tocList.appendChild(tocButton(sub, true)));
    });
  }
  function openToc() {
    clearTimeout(tocCloseTimer);
    el.tocPanel.hidden = false;
    el.backdrop.hidden = false;
    requestAnimationFrame(() => el.tocPanel.classList.add('is-open'));
    el.btnToc.setAttribute('aria-expanded', 'true');
    const curBtn = el.tocList.querySelector('.toc-item.is-cur');
    if (curBtn && curBtn.scrollIntoView) curBtn.scrollIntoView({ block: 'nearest' });
  }
  function closeToc() {
    if (el.tocPanel.hidden) return;
    el.tocPanel.classList.remove('is-open');
    el.backdrop.hidden = true;
    el.btnToc.setAttribute('aria-expanded', 'false');
    tocCloseTimer = setTimeout(() => { el.tocPanel.hidden = true; }, 230);
  }

  /* ---------------- PDF 저장 · 공유 ---------------- */
  function pdfActions(relHref, filename, title) {
    const href = absUrl(relHref);
    const wrap = document.createElement('div');
    wrap.className = 'pdf-acts';
    const a = document.createElement('a');
    a.className = 'p-btn main';
    a.href = relHref;
    a.setAttribute('download', filename);
    a.textContent = '⬇ PDF 저장';
    wrap.appendChild(a);
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'p-btn';
    c.dataset.copyUrl = href;
    c.textContent = '🔗 링크 복사';
    wrap.appendChild(c);
    if (navigator.share) {
      const sh = document.createElement('button');
      sh.type = 'button';
      sh.className = 'p-btn';
      sh.dataset.shareUrl = href;
      sh.dataset.shareTitle = title || filename;
      sh.textContent = '📤 공유';
      wrap.appendChild(sh);
    }
    return wrap;
  }
  function pdfCard(o, tagText) {
    const card = document.createElement('div');
    card.className = 'pdf-card';
    const info = document.createElement('div');
    info.className = 'pdf-info';
    info.innerHTML = '<span class="pdf-tag"></span><h3></h3><p class="pdf-meta"></p>';
    info.querySelector('.pdf-tag').textContent = tagText || '곡별';
    info.querySelector('h3').textContent = o.title + (o.hanja ? ' ' + o.hanja : '');
    const meta = [o.meta, pageRange(o).replace('–', '~'), o.pdfPages ? o.pdfPages + '쪽' : '', o.pdfMB ? o.pdfMB + 'MB' : '']
      .filter(Boolean).join(' · ');
    info.querySelector('.pdf-meta').textContent = meta;
    card.appendChild(info);
    card.appendChild(pdfActions(o.pdf, o.pdfName, o.title));
    return card;
  }
  function buildPdfs() {
    el.pdfList.innerHTML = '';
    el.tocPdfs.innerHTML = '';
    if (DATA.source && DATA.source.drive && el.wholeOpen) {
      el.wholeOpen.href = DATA.source.drive;
      if (el.wholeCopy) el.wholeCopy.dataset.copy = DATA.source.drive;
      const meta = document.querySelector('#wholeMeta');
      if (meta) meta.textContent = '구글 드라이브 원본 PDF · ' + (DATA.source.size || '') + ' · ' + (DATA.source.owner || '');
    }
    let any = false;
    SONGS.forEach((s) => {
      if (s.pdf) { el.pdfList.appendChild(pdfCard(s)); any = true; }
      (s.sub || []).forEach((sub) => { if (sub.pdf) { el.pdfList.appendChild(pdfCard(sub, '곡별 · ' + s.title)); any = true; } });
    });
    if (!any) {
      el.pdfList.innerHTML = '<p class="pdf-note">곡별 PDF는 준비 중입니다.</p>';
      return;
    }
    // 차례 안의 PDF 바로가기
    const h = document.createElement('h3');
    h.textContent = '곡별 PDF 저장 · 공유';
    el.tocPdfs.appendChild(h);
    SONGS.forEach((s) => {
      const items = [];
      if (s.pdf) items.push(s);
      (s.sub || []).forEach((sub) => { if (sub.pdf) items.push(sub); });
      if (!items.length) return;
      items.forEach((it) => {
        const row = document.createElement('div');
        row.className = 'toc-pdf-row';
        const nm = document.createElement('div');
        nm.className = 'toc-pdf-name';
        nm.textContent = it.title + ' · ' + pageRange(it) + (it.pdfPages ? ' · ' + it.pdfPages + '쪽' : '');
        row.appendChild(nm);
        row.appendChild(pdfActions(it.pdf, it.pdfName, it.title));
        el.tocPdfs.appendChild(row);
      });
    });
  }

  /* ---------------- 이벤트 ---------------- */
  el.btnPrev.addEventListener('click', prevPage);
  el.btnNext.addEventListener('click', nextPage);
  el.btnModeTap.addEventListener('click', () => setMode('tap'));
  el.btnModeAuto.addEventListener('click', () => setMode('auto'));
  el.btnAutoPlay.addEventListener('click', toggleAuto);
  el.spd.addEventListener('input', () => setRate(parseFloat(el.spd.value)));
  el.spdDown.addEventListener('click', () => setRate(rate - 0.05));
  el.spdUp.addEventListener('click', () => setRate(rate + 0.05));
  el.btnToc.addEventListener('click', () => { (el.tocPanel.hidden ? openToc : closeToc)(); });
  el.tocClose.addEventListener('click', closeToc);
  el.backdrop.addEventListener('click', closeToc);

  // 전체보기(전체화면) 조작
  if (el.btnFs) el.btnFs.addEventListener('click', toggleFs);
  if (el.fsExit) el.fsExit.addEventListener('click', exitFs);
  if (el.fsNext) el.fsNext.addEventListener('click', () => { nextPage(); resetFsIdle(); });
  if (el.fsPrev) el.fsPrev.addEventListener('click', () => { prevPage(); resetFsIdle(); });
  if (el.fsModeTap) el.fsModeTap.addEventListener('click', () => { setMode('tap'); resetFsIdle(); });
  if (el.fsModeAuto) el.fsModeAuto.addEventListener('click', () => { setMode('auto'); resetFsIdle(); });
  if (el.fsPlay) el.fsPlay.addEventListener('click', () => { toggleAuto(); resetFsIdle(); });
  if (el.fsSpdDown) el.fsSpdDown.addEventListener('click', () => bumpFsRate(-0.05));
  if (el.fsSpdUp) el.fsSpdUp.addEventListener('click', () => bumpFsRate(0.05));
  if (el.fsBar) el.fsBar.addEventListener('pointerdown', resetFsIdle);
  document.addEventListener('fullscreenchange', () => {
    if (fsMode === 'native' && document.fullscreenElement !== el.viewer) finishExitFs();
  });

  let pd = null;
  el.stage.addEventListener('pointerdown', (e) => {
    if (isFs()) resetFsIdle();
    if (mode !== 'tap' && !isFs()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pd = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  el.stage.addEventListener('pointerup', (e) => {
    if (!pd || e.pointerId !== pd.id) return;
    const dx = e.clientX - pd.x, dy = e.clientY - pd.y;
    pd = null;
    if (mode === 'tap') {
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) nextPage(); else prevPage();
        return;
      }
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
        const r = el.stage.getBoundingClientRect();
        const rx = (e.clientX - r.left) / Math.max(1, r.width);
        if (isFs()) {
          // 전체보기: 왼쪽 1/3 = 다음 쪽, 오른쪽 1/3 = 이전 쪽, 가운데 1/3 = 조작 바 토글
          if (rx >= 0.34 && rx <= 0.66) { toggleFsUi(); return; }
          if (rx < 0.34) nextPage(); else prevPage();
          return;
        }
        if (e.clientX - r.left < r.width / 2) nextPage(); else prevPage();
      }
      return;
    }
    // 자동 스크롤 + 전체보기: 가운데를 탭하면 조작 바를 숨기거나 다시 연다
    if (isFs() && Math.abs(dx) < 14 && Math.abs(dy) < 14) {
      const r = el.stage.getBoundingClientRect();
      const rx = (e.clientX - r.left) / Math.max(1, r.width);
      if (rx >= 0.34 && rx <= 0.66) toggleFsUi();
    }
  });
  el.stage.addEventListener('pointercancel', () => { pd = null; });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nextPage(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); prevPage(); }
    else if (e.key === ' ' && mode === 'auto' && !(e.target.closest && e.target.closest('button,a'))) {
      e.preventDefault(); toggleAuto();
    } else if (e.key === 'Escape') {
      if (isFs()) exitFs(); else closeToc();
    }
  });

  document.addEventListener('click', (e) => {
    const cp = e.target.closest('[data-copy-url], [data-copy]');
    if (cp) {
      const url = cp.dataset.copyUrl || cp.dataset.copy;
      copyText(url).then((ok) => {
        toast(ok ? '링크를 복사했습니다' : '링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
      });
      return;
    }
    const sh = e.target.closest('[data-share-url]');
    if (sh && navigator.share) {
      navigator.share({
        title: sh.dataset.shareTitle || document.title,
        text: sh.dataset.shareTitle || document.title,
        url: sh.dataset.shareUrl
      }).then(() => toast('공유 창을 열었습니다')).catch((err) => {
        if (err && err.name !== 'AbortError') {
          copyText(sh.dataset.shareUrl).then((ok) => toast(ok ? '링크를 복사했습니다' : '공유하지 못했습니다.'));
        }
      });
    }
  });

  const pageCopy = document.getElementById('pageCopy');
  if (pageCopy) {
    pageCopy.addEventListener('click', () => {
      copyText(pageUrl(cur)).then((ok) => toast(ok ? '이 쪽 링크를 복사했습니다 · ' + cur + '쪽' : '링크를 복사하지 못했습니다.'));
    });
  }

  window.addEventListener('resize', () => {
    if (mode === 'auto') { layoutAuto(); applyAutoTransform(); }
  });  window.addEventListener('hashchange', () => {
    const n = pageFromHash();
    if (n && n !== cur) setPage(n, { noHash: true });
  });

  function pageFromHash() {
    const m = /(?:^|[#&?])p=?(\d+)/.exec(location.hash + location.search);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return (n >= 1 && n <= N) ? n : null;
  }

  /* ---------------- 시작 ---------------- */
  el.totalPages.textContent = N;
  el.spd.value = String(rate);
  el.spdOut.textContent = fmtRate();
  syncFsSpd();
  buildToc();
  buildPdfs();
  const startAt = pageFromHash() || 1;
  setPage(startAt, { noHash: !pageFromHash() });
  if (DATA.title) document.title = DATA.title;

  window.JeongakApp = {
    state: () => ({
      mode, cur, total: N, running, elapsed: Math.round(elapsed * 100) / 100, rate,
      pageW, pageStep, panMax, x: Math.round(x * 100) / 100, hold: holdOf(cur), seconds: secondsOf(cur),
      progress: Math.round(progress() * 1000) / 1000, phase: phaseNow(),
      fs: isFs() ? fsMode : null, uiHidden: el.viewer.classList.contains('ui-off'),
      owner: (ownerOf(cur) || {}).title || null
    }),
    goToPage: (n) => setPage(n),
    nextPage, prevPage, setMode, startAuto, stopAuto, toggleAuto, setRate,
    enterFs, exitFs, toggleFs, toggleFsUi, isFs: () => isFs(), fsMode: () => fsMode,
    translateFor, holdOf, secondsOf,
    strip: () => Array.from(el.strip.children).map((d) => ({ page: Number(d.dataset.page), x: d.getBoundingClientRect().x - el.stage.getBoundingClientRect().x, w: d.getBoundingClientRect().width })),
    songs: () => SONGS.map((s) => ({ no: s.no, title: s.title, start: s.start, end: s.end, musicStart: s.musicStart, pdf: s.pdf || null, sub: (s.sub || []).map((x) => ({ title: x.title, pdf: x.pdf || null })) })),
    geom: () => ({ pageW, panMax, x, stageW: el.stage.clientWidth, stageH: el.stage.clientHeight })
  };
})();
