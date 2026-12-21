/* 이생강류 대금산조 (이공호 채보 · 정간보) — 정간보 뷰어
   · 정간보는 오른쪽에서 왼쪽으로 읽는다 → jeongak(대금 정악보)과 같은 터치식 RTL 페이지 흐름:
     화면 왼쪽 탭 = 다음 쪽, 오른쪽 탭 = 이전 쪽, 왼쪽으로 스와이프 = 다음 쪽,
     키보드 ← = 다음 쪽 · → = 이전 쪽
   · 산조 탭 통일 UI(2df42ab)의 헤더(제목·장단·쪽·책 쪽수·⛶ 전체화면)와 종이톤 도크(장단 칩·쪽 넘김·차례)를 쓰고,
     음원이 없는 스캔 악보라 소리·재생·속도·싱크 관련 줄은 두지 않는다
   · 전체화면: body.fs-score · ScreenWake.hold('fs') · 좌상단 장단/책 쪽 배지 · 우상단 ✕ 전체화면 나가기 ·
     하단 쪽 넘김 바(가운데 탭으로 숨김, 7초 뒤 흐리게)
   · #p=N 주소로 쪽 바로 열기 · ☰ 차례(장단·쪽 번호) · 이 쪽 링크 복사 · PDF 저장 */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const DATA = window.LEEGONGHO || null;

  const el = {
    top: $('.top'),
    copyright: $('.copyright'),
    dock: $('#dock'),
    stage: $('#stage'),
    pageImg: $('#pageImg'),
    loading: $('#loading'),
    curPage: $('#curPage'),
    curSec: $('#curSec'),
    curMeter: $('#curMeter'),
    pageInput: $('#pageInput'),
    btnPrev: $('#btnPrev'),
    btnNext: $('#btnNext'),
    btnToc: $('#btnToc'),
    stageChips: $('#stageChips'),
    btnFs: $('#btnFs'),
    fsExit: $('#fsExit'),
    fsTag: $('#fsTag'),
    fsBar: $('#fsBar'),
    fsCur: $('#fsCur'),
    fsTotal: $('#fsTotal'),
    fsPrev: $('#fsPrev'),
    fsNext: $('#fsNext'),
    tocPanel: $('#tocPanel'),
    tocList: $('#tocList'),
    tocCount: $('#tocCount'),
    tocClose: $('#tocClose'),
    backdrop: $('#backdrop'),
    pageCopy: $('#pageCopy'),
    tocPageCopy: $('#tocPageCopy'),
    toast: $('#toast'),
  };

  function showEmpty(msg) {
    if (el.loading) {
      el.loading.classList.remove('is-hidden');
      el.loading.textContent = msg || '정간보 데이터가 준비되지 않았습니다.';
    }
  }
  if (!DATA || !Array.isArray(DATA.pages) || !DATA.pages.length) {
    showEmpty('정간보 데이터가 준비되지 않았습니다.');
    return;
  }

  const PAGES = DATA.pages.slice().sort((a, b) => a.n - b.n);
  const SECTIONS = (DATA.sections || []).slice().sort((a, b) => a.start - b.start);
  const N = PAGES.length;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pageOf = (n) => PAGES[clamp(n, 1, N) - 1];
  const sectionOf = (n) => {
    for (let i = 0; i < SECTIONS.length; i++) {
      if (n >= SECTIONS[i].start && n <= SECTIONS[i].end) return SECTIONS[i];
    }
    return null;
  };

  /* ---------------- 상태 ---------------- */
  let cur = 1;
  let pd = null;
  let toastTimer = 0;
  let tocCloseTimer = 0;
  let fsIdleTimer = 0;
  let fsMode = null;            /* null | 'native' | 'fallback' */
  const isFs = () => document.body.classList.contains('fs-score');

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
  function pageUrl(n) { return location.href.split('#')[0] + '#p=' + n; }
  function pageFromHash() {
    const m = /(?:^|[#&?])p=?(\d+)/.exec(location.hash + location.search);
    if (!m) return null;
    const n = parseInt(m[1], 10);
    return (n >= 1 && n <= N) ? n : null;
  }

  /* ---------------- 쪽 표시 ---------------- */
  function pageRangeText(a, b) {
    return a === b ? String(a) : a + '–' + b;
  }
  function bookRangeText(s) {
    return s.bookStart === s.bookEnd ? '책 p.' + s.bookStart : '책 p.' + s.bookStart + '–' + s.bookEnd;
  }

  function updateChrome() {
    const pg = pageOf(cur);
    const sec = sectionOf(cur);

    el.curPage.textContent = cur;
    if (el.pageInput) el.pageInput.value = cur;
    if (el.curSec) {
      el.curSec.textContent = sec ? (sec.title + ' · 빠르기 ' + sec.tempo) : '표지 · 大笒散調 李公鎬 採譜';
    }
    if (el.curMeter) el.curMeter.textContent = pg.bookPage ? '책 p.' + pg.bookPage : '정간보';

    if (el.btnPrev) el.btnPrev.disabled = cur <= 1;
    if (el.btnNext) el.btnNext.disabled = cur >= N;
    if (el.fsPrev) el.fsPrev.disabled = cur <= 1;
    if (el.fsNext) el.fsNext.disabled = cur >= N;
    if (el.fsCur) el.fsCur.textContent = cur;
    if (el.fsTotal) el.fsTotal.textContent = N;
    if (el.fsTag) {
      el.fsTag.textContent = (sec ? sec.title : '표지') + ' · ' + (pg.bookPage ? '책 p.' + pg.bookPage : '정간보') + ' · ' + cur + '/' + N;
    }

    $$('.sec-chip').forEach((b) => {
      const st = Number(b.dataset.start), en = Number(b.dataset.end);
      b.classList.toggle('on', cur >= st && cur <= en);
    });
    $$('.toc-sec').forEach((b) => {
      const st = Number(b.dataset.start), en = Number(b.dataset.end);
      b.classList.toggle('is-cur', cur >= st && cur <= en);
    });
    $$('.toc-pgbtn').forEach((b) => {
      b.classList.toggle('is-cur', Number(b.dataset.n) === cur);
    });

    /* 이웃 쪽 미리 불러오기 */
    [cur - 1, cur + 1].forEach((n) => {
      if (n >= 1 && n <= N) {
        const pre = new Image();
        pre.src = pageOf(n).img;
      }
    });
  }

  function setPage(n, opts) {
    opts = opts || {};
    n = clamp(Math.round(Number(n)) || 1, 1, N);
    cur = n;
    const pg = pageOf(cur);
    const sec = sectionOf(cur);

    if (el.loading) {
      el.loading.classList.remove('is-hidden');
      el.loading.textContent = '악보를 불러오는 중…';
    }
    el.pageImg.width = pg.w || 1600;
    el.pageImg.height = pg.h || 2200;
    el.pageImg.alt = '이생강류 대금산조 (이공호 채보 · 정간보) ' + cur + '쪽' +
      (pg.bookPage ? ' (책 ' + pg.bookPage + '쪽)' : '') + (sec ? ' — ' + sec.title : '');
    el.pageImg.onload = () => { if (el.loading) el.loading.classList.add('is-hidden'); };
    el.pageImg.onerror = () => {
      if (el.loading) {
        el.loading.classList.remove('is-hidden');
        el.loading.textContent = '이 쪽 악보를 불러오지 못했습니다.';
      }
    };
    el.pageImg.src = pg.img;

    updateChrome();
    if (!opts.noHash) {
      try { history.replaceState(null, '', '#p=' + cur); } catch (e) { /* ignore */ }
    }
  }

  function nextPage() {
    if (cur >= N) { toast('마지막 쪽입니다.'); return; }
    setPage(cur + 1);
  }
  function prevPage() {
    if (cur <= 1) { toast('첫 쪽입니다.'); return; }
    setPage(cur - 1);
  }

  /* ---------------- 전체화면(악보 전용) ---------------- */
  function resetFsIdle() {
    if (!el.fsBar) return;
    el.fsBar.classList.remove('dim');
    clearTimeout(fsIdleTimer);
    if (isFs()) fsIdleTimer = setTimeout(() => { if (isFs()) el.fsBar.classList.add('dim'); }, 7000);
  }
  function syncFsChrome() {
    const on = isFs();
    if (el.btnFs) {
      el.btnFs.textContent = on ? '⤢ 전체화면 끄기' : '⛶ 전체화면';
      el.btnFs.setAttribute('aria-expanded', on ? 'true' : 'false');
    }
    if (el.fsBar) el.fsBar.hidden = !on;
    document.body.classList.toggle('fs-score', on);
  }
  async function enterFs() {
    if (isFs()) return;
    if (window.ScreenWake) window.ScreenWake.hold('fs', true);
    document.body.classList.add('fs-score');
    document.body.classList.remove('ui-off');
    fsMode = 'fallback';
    try {
      const de = document.documentElement;
      if (de.requestFullscreen) {
        const p = de.requestFullscreen({ navigationUI: 'hide' });
        if (p && p.then) {
          try {
            await p;
            if (document.fullscreenElement) fsMode = 'native';
          } catch (e) { /* 권한 거부·미지원: CSS 전체화면으로 계속 */ }
        }
      }
    } catch (e) { /* fallback */ }
    syncFsChrome();
    resetFsIdle();
  }
  function finishExitFs() {
    if (!isFs()) return;
    if (window.ScreenWake) window.ScreenWake.hold('fs', false);
    clearTimeout(fsIdleTimer);
    document.body.classList.remove('fs-score', 'ui-off');
    fsMode = null;
    syncFsChrome();
  }
  function exitFs() {
    if (!isFs()) return;
    if (fsMode === 'native' && document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => finishExitFs());
      setTimeout(() => { if (isFs() && !document.fullscreenElement) finishExitFs(); }, 150);
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      finishExitFs();
    }
  }
  function toggleFs() { if (isFs()) exitFs(); else enterFs(); }
  function toggleFsUi() {
    if (!isFs()) return;
    document.body.classList.toggle('ui-off');
    resetFsIdle();
  }
  document.addEventListener('fullscreenchange', () => {
    if (!isFs()) return;
    if (fsMode === 'native' && document.fullscreenElement !== document.documentElement) finishExitFs();
  });

  /* ---------------- 차례(목차) ---------------- */
  function buildChips() {
    if (!el.stageChips) return;
    el.stageChips.innerHTML = '';
    const items = [{ title: '표지', start: 1, end: 1, tempo: '' }].concat(SECTIONS);
    items.forEach((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip sec-chip';
      b.dataset.start = String(it.start);
      b.dataset.end = String(it.end);
      b.textContent = it.title;
      b.title = it.title + ' · ' + it.start + '쪽부터' + (it.tempo ? ' · 빠르기 ' + it.tempo : '');
      b.addEventListener('click', () => {
        setPage(it.start);
        toast(it.title + ' · ' + it.start + '쪽' + (it.tempo ? ' · 빠르기 ' + it.tempo : ''));
      });
      el.stageChips.appendChild(b);
    });
  }

  function tocSectionCard(item) {
    const card = document.createElement('div');
    card.className = 'toc-sec';
    card.dataset.start = String(item.start);
    card.dataset.end = String(item.end);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toc-sec-btn';

    const main = document.createElement('span');
    main.className = 'toc-sec-main';
    const title = document.createElement('span');
    title.className = 'toc-sec-title';
    title.textContent = item.title;
    const meta = document.createElement('span');
    meta.className = 'toc-sec-meta';
    meta.textContent = item.meta;
    main.appendChild(title);
    main.appendChild(meta);

    const pg = document.createElement('span');
    pg.className = 'toc-sec-pg';
    pg.textContent = item.range;

    btn.appendChild(main);
    btn.appendChild(pg);
    btn.addEventListener('click', () => {
      setPage(item.start);
      closeToc();
      toast(item.title + ' · ' + item.start + '쪽으로 갑니다');
    });
    card.appendChild(btn);

    const pages = document.createElement('div');
    pages.className = 'toc-pages';
    for (let n = item.start; n <= item.end; n++) {
      const p = pageOf(n);
      const pb = document.createElement('button');
      pb.type = 'button';
      pb.className = 'toc-pgbtn';
      pb.dataset.n = String(n);
      pb.textContent = String(n);
      pb.title = item.title + ' ' + n + '쪽' + (p.bookPage ? ' (책 ' + p.bookPage + '쪽)' : '');
      pb.setAttribute('aria-label', item.title + ' ' + n + '쪽' + (p.bookPage ? ', 책 ' + p.bookPage + '쪽' : ''));
      pb.addEventListener('click', () => {
        setPage(n);
        closeToc();
        toast(item.title + ' · ' + n + '쪽' + (p.bookPage ? ' (책 ' + p.bookPage + '쪽)' : ''));
      });
      pages.appendChild(pb);
    }
    card.appendChild(pages);
    return card;
  }

  function buildToc() {
    if (!el.tocList) return;
    el.tocList.innerHTML = '';
    if (el.tocCount) el.tocCount.textContent = '정간보 ' + N + '쪽 · ' + SECTIONS.length + '장단';

    el.tocList.appendChild(tocSectionCard({
      title: '표지',
      meta: (DATA.book && DATA.book.name ? DATA.book.name + ' · ' : '') + '이공호 채보 정간보',
      range: 'p.1',
      start: 1,
      end: 1,
    }));
    SECTIONS.forEach((s) => {
      el.tocList.appendChild(tocSectionCard({
        title: s.title,
        meta: pageRangeText(s.start, s.end) + '쪽 · ' + bookRangeText(s) + ' · 빠르기 ' + s.tempo,
        range: 'p.' + pageRangeText(s.start, s.end),
        start: s.start,
        end: s.end,
      }));
    });
  }

  function openToc() {
    clearTimeout(tocCloseTimer);
    clearTimeout(toastTimer);
    if (el.toast) el.toast.classList.remove('is-on');
    if (!el.tocPanel) return;
    el.tocPanel.hidden = false;
    if (el.backdrop) el.backdrop.hidden = false;
    requestAnimationFrame(() => el.tocPanel.classList.add('is-open'));
    if (el.btnToc) el.btnToc.setAttribute('aria-expanded', 'true');
    const curBtn = el.tocList && el.tocList.querySelector('.toc-pgbtn.is-cur');
    if (curBtn && curBtn.scrollIntoView) curBtn.scrollIntoView({ block: 'nearest' });
  }
  function closeToc() {
    if (!el.tocPanel || el.tocPanel.hidden) return;
    el.tocPanel.classList.remove('is-open');
    if (el.backdrop) el.backdrop.hidden = true;
    if (el.btnToc) el.btnToc.setAttribute('aria-expanded', 'false');
    tocCloseTimer = setTimeout(() => { el.tocPanel.hidden = true; }, 230);
  }

  /* ---------------- 화면 배치(도크·가용 높이) ---------------- */
  function measure() {
    const root = document.documentElement;
    const dockH = el.dock ? el.dock.offsetHeight : 0;
    const topH = el.top ? el.top.offsetHeight : 0;
    const cp = el.copyright ? el.copyright.offsetHeight + 14 : 0;
    const hintEl = $('#hint');
    const hintH = hintEl ? hintEl.offsetHeight + 14 : 0;
    root.style.setProperty('--dock-h', dockH + 'px');
    root.style.setProperty('--top-h', topH + 'px');
    const avail = Math.max(240, window.innerHeight - topH - cp - hintH - dockH - 34);
    root.style.setProperty('--avail-h', avail + 'px');
  }

  /* ---------------- 이벤트 ---------------- */
  if (el.btnPrev) el.btnPrev.addEventListener('click', prevPage);
  if (el.btnNext) el.btnNext.addEventListener('click', nextPage);
  if (el.btnToc) el.btnToc.addEventListener('click', () => { (el.tocPanel && el.tocPanel.hidden) ? openToc() : closeToc(); });
  if (el.tocClose) el.tocClose.addEventListener('click', closeToc);
  if (el.backdrop) el.backdrop.addEventListener('click', closeToc);
  if (el.btnFs) el.btnFs.addEventListener('click', toggleFs);
  if (el.fsExit) el.fsExit.addEventListener('click', exitFs);
  if (el.fsNext) el.fsNext.addEventListener('click', () => { nextPage(); resetFsIdle(); });
  if (el.fsPrev) el.fsPrev.addEventListener('click', () => { prevPage(); resetFsIdle(); });
  if (el.fsBar) el.fsBar.addEventListener('pointerdown', resetFsIdle);

  if (el.pageInput) {
    const applyInput = () => {
      const v = Number(el.pageInput.value);
      if (!Number.isFinite(v) || v < 1 || v > N) { el.pageInput.value = cur; return; }
      setPage(v);
    };
    el.pageInput.addEventListener('change', applyInput);
    el.pageInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); applyInput(); el.pageInput.blur(); }
    });
  }

  /* 터치식: 화면 왼쪽 탭 = 다음 쪽, 오른쪽 탭 = 이전 쪽 (jeongak 과 같은 RTL 흐름) */
  if (el.stage) {
    el.stage.addEventListener('pointerdown', (e) => {
      if (isFs()) resetFsIdle();
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pd = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    el.stage.addEventListener('pointerup', (e) => {
      if (!pd || e.pointerId !== pd.id) return;
      const dx = e.clientX - pd.x, dy = e.clientY - pd.y;
      pd = null;
      if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) nextPage(); else prevPage();
        return;
      }
      if (Math.abs(dx) < 14 && Math.abs(dy) < 14) {
        const r = el.stage.getBoundingClientRect();
        const rx = (e.clientX - r.left) / Math.max(1, r.width);
        if (isFs()) {
          if (rx >= 0.34 && rx <= 0.66) { toggleFsUi(); return; }
          if (rx < 0.34) nextPage(); else prevPage();
        } else {
          if (rx < 0.5) nextPage(); else prevPage();
        }
      }
    });
    el.stage.addEventListener('pointercancel', () => { pd = null; });
  }

  document.addEventListener('keydown', (e) => {
    const tag = ((e.target && e.target.tagName) || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); nextPage(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); prevPage(); }
    else if (e.key === 'Escape') {
      if (isFs()) exitFs(); else closeToc();
    }
  });

  function bindCopy(btn, msgOf) {
    if (!btn) return;
    btn.addEventListener('click', () => {
      const url = pageUrl(cur);
      copyText(url).then((ok) => {
        toast(ok ? msgOf(cur, url) : '링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
      });
    });
  }
  bindCopy(el.pageCopy, (n) => '이 쪽 링크를 복사했습니다 · ' + n + '쪽');
  bindCopy(el.tocPageCopy, (n) => '이 쪽 링크를 복사했습니다 · ' + n + '쪽');

  window.addEventListener('hashchange', () => {
    const n = pageFromHash();
    if (n && n !== cur) setPage(n, { noHash: true });
  });

  let resizeTimer = 0;
  const onResize = () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(measure, 120);
  };
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('orientationchange', onResize, { passive: true });

  /* ---------------- 시작 ---------------- */
  buildChips();
  buildToc();
  syncFsChrome();
  measure();
  const startAt = pageFromHash() || 1;
  setPage(startAt, { noHash: !pageFromHash() });
  measure();
  setTimeout(measure, 300);
  if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
    document.fonts.ready.then(measure).catch(() => {});
  }

  window.LeeGongHoApp = {
    state: () => ({
      cur,
      total: N,
      section: (sectionOf(cur) || {}).title || null,
      bookPage: pageOf(cur).bookPage,
      image: pageOf(cur).img,
      fs: isFs() ? (fsMode || 'fallback') : null,
      uiHidden: document.body.classList.contains('ui-off'),
    }),
    goToPage: (n) => setPage(n),
    nextPage,
    prevPage,
    enterFs,
    exitFs,
    toggleFs,
    isFs,
    sections: () => SECTIONS.map((s) => ({ id: s.id, title: s.title, tempo: s.tempo, start: s.start, end: s.end, bookStart: s.bookStart, bookEnd: s.bookEnd })),
    pageInfo: () => ({ w: pageOf(cur).w, h: pageOf(cur).h }),
  };
})();
