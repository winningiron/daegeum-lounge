/* 이생강류 대금산조 (竹香) — 화면 조작
   · 백대웅 채보 이생강류 대금산조(isaenggang-sanjo)와 같은 조작 바·전체화면·연속 스크롤·Wake Lock
   · 스캔 악보(221마디 14쪽)라 음 재생은 없음: Player 를 시계·메트로놈으로만 써서
     ▶ 재생 → 재생 시각이 흐르고 마디가 바뀌면 화면이 47% 읽기선을 따라 천천히 이어진다
   · 마디 클릭 이동, 구간 반복, 속도(0.60~1.40×), 메트로놈, 기준음, 쪽 이동
   · 전체화면 좌상단 ▶ 스크롤 시작 / ⏸ 정지 · 우상단 ✕ 전체화면 나가기 · 전체화면 중에도 화면 꺼짐 방지 */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let data = null;
  let MEAS = new Map();
  let MAXBAR = 221;
  let bars = [];
  let curBar = 1;
  let loopOn = false;
  let rate = 1;
  let follow = true;
  let smoothOn = true;

  const elCurBar = $("#curBar");
  const elCurMeter = $("#curMeter");
  const elCurSec = $("#curSec");
  const btnPlay = $("#btnPlay");
  const btnPause = $("#btnPause");
  const btnStop = $("#btnStop");
  const btnSmooth = $("#btnSmooth");
  const tempo = $("#tempo");
  const tempoOut = $("#tempoOut");
  const btnTempoReset = $("#btnTempoReset");
  const btnMetro = $("#btnMetro");
  const metroVol = $("#metroVol");
  const metroOut = $("#metroOut");
  const btnLoop = $("#btnLoop");
  const loopA = $("#loopA");
  const loopB = $("#loopB");
  const btnPrev = $("#btnPrev");
  const btnNext = $("#btnNext");
  const pageInput = $("#pageInput");

  // ----- 전체화면(악보 전용) -----
  const elScore = $("#score");
  const btnFs = $("#btnFs");
  const btnFsExit = $("#fsExit");
  const btnFsPlay = $("#fsPlay");
  const bodyEl = document.body;
  const BAR_ELEMS = new Map();

  function isFullscreen() { return bodyEl.classList.contains("fs-score"); }
  function isPlaying() { return !!(window.Player && Player.playing); }

  function enterFullscreen() {
    if (isFullscreen()) return;
    if (window.ScreenWake) window.ScreenWake.hold("fs", true);   // 전체화면으로 악보를 보는 동안 화면 유지
    bodyEl.classList.add("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "true");
    const de = document.documentElement;
    try {
      if (de.requestFullscreen) { const p = de.requestFullscreen({ navigationUI: "hide" }); if (p && p.catch) p.catch(() => {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (e) { /* Fullscreen API 미지원·거부 시 CSS 전체화면으로 계속 */ }
    requestAnimationFrame(() => requestAnimationFrame(() => { geomDirty = true; recenter(curBar, true); syncDock(); }));
  }

  function exitFullscreen() {
    if (!isFullscreen()) return;
    if (window.ScreenWake) window.ScreenWake.hold("fs", false);
    bodyEl.classList.remove("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    try {
      if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
    requestAnimationFrame(() => requestAnimationFrame(() => { geomDirty = true; recenter(curBar, true); syncDock(); }));
  }

  function onNativeFsChange() {
    if (!isFullscreen()) return;
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (!active) exitFullscreen();
  }

  if (btnFs) btnFs.addEventListener("click", enterFullscreen);
  if (btnFsExit) btnFsExit.addEventListener("click", exitFullscreen);
  document.addEventListener("fullscreenchange", onNativeFsChange);
  document.addEventListener("webkitfullscreenchange", onNativeFsChange);

  function fmtRate(v) { return (v / 100).toFixed(2) + "×"; }
  function mOf(n) { return MEAS.get(n) || null; }
  function firstBarOfPage(p) {
    const ms = (data && data.measures) || [];
    for (let i = 0; i < ms.length; i++) if ((ms[i].page || 1) >= p) return ms[i].n;
    return MAXBAR;
  }

  // 전체화면 좌상단 버튼을 일반 화면의 재생 상태와 맞춘다
  function syncFsPlay() {
    if (!btnFsPlay) return;
    const on = isPlaying();
    btnFsPlay.textContent = on ? "⏸ 정지" : "▶ 스크롤 시작";
    btnFsPlay.setAttribute("aria-pressed", on ? "true" : "false");
    btnFsPlay.setAttribute("aria-label", on ? "스크롤 정지" : "스크롤 시작");
    btnFsPlay.classList.toggle("on", on);
  }
  if (btnFsPlay) btnFsPlay.addEventListener("click", function () {
    if (isPlaying()) pause(); else play();
  });

  // ----- 장단(구간) 표시 -----
  function barBpm(n) {
    var m = mOf(n) || mOf(MAXBAR);
    var b = (m && m.bpm) || (data && data.bpm) || 60;
    return { bpm: b, unit: "♩" };
  }
  function tempoLabel(ratePct, bar) {
    var r = barBpm(bar);
    var v = ratePct == null ? r.bpm : r.bpm * ratePct / 100;
    return (ratePct == null ? "" : fmtRate(ratePct) + " · ") + r.unit + "=" + Math.round(v);
  }
  function refreshTempoLabel(bar) {
    if (!tempoOut) return;
    var pct = tempo ? Number(tempo.value) : 100;
    tempoOut.textContent = tempoLabel(pct, bar);
  }

  // ----- 따라가는 화면: 부드러운 연속 스크롤 (백대웅 채보와 같은 방식) -----
  const SMOOTH_KEY = "sanjo.smooth.v1";
  let SYS = [];
  let sysOfBar = new Map();
  let geomDirty = true;
  let smoothY = null;
  let followRaf = 0;
  let expectedScroll = 0;

  function scrollInfo() {
    if (isFullscreen() && elScore) {
      return {
        get: function () { return elScore.scrollTop; },
        set: function (v) { elScore.scrollTop = v; },
        max: function () { return Math.max(0, elScore.scrollHeight - elScore.clientHeight); }
      };
    }
    return {
      get: function () { return window.scrollY; },
      set: function (v) { window.scrollTo(0, v); },
      max: function () { return Math.max(0, document.documentElement.scrollHeight - window.innerHeight); }
    };
  }

  function buildSystemList() {
    SYS = []; sysOfBar = new Map();
    let prevPage = -1, prevY = null;
    ((data && data.bars) || []).forEach(function (b) {
      const newLine = !(b.page === prevPage && prevY !== null && Math.abs(b.y0 - prevY) < 0.008);
      if (newLine) SYS.push({ bar: b.n, page: b.page, y0: b.y0, top: 0, focal: 0 });
      sysOfBar.set(b.n, SYS.length - 1);
      prevPage = b.page; prevY = b.y0;
    });
  }

  function bandRect() {
    const vh = window.innerHeight;
    if (isFullscreen()) return { top: 8, bottom: vh - 8 };
    const topEl = document.querySelector(".top");
    const headerH = topEl ? topEl.getBoundingClientRect().height : 0;
    const dockEl = document.getElementById("dock");
    let dockH = dockEl ? dockEl.getBoundingClientRect().height : 0;
    if (!dockH) dockH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--dock-h")) || 0;
    const top = headerH + 6;
    const bottom = vh - dockH - 6;
    if (bottom - top < 120) return { top: vh * 0.1, bottom: vh * 0.7 };
    return { top: top, bottom: bottom };
  }

  function lineHeightOf(bar) {
    const el = BAR_ELEMS.get(bar);
    const h = el ? el.getBoundingClientRect().height : 0;
    return h > 6 ? h : 40;
  }

  function rebuildGeometry() {
    const inFs = isFullscreen() && elScore;
    const cr = inFs ? elScore.getBoundingClientRect() : null;
    const base = inFs ? elScore.scrollTop : window.scrollY;
    const pages = new Map();
    $$(".page").forEach(function (fig) {
      const r = fig.getBoundingClientRect();
      pages.set(Number(fig.dataset.page), {
        top: base + (inFs ? (r.top - cr.top) : r.top),
        h: r.height
      });
    });
    SYS.forEach(function (s) {
      const pg = pages.get(s.page);
      s.top = pg ? pg.top + s.y0 * pg.h : 0;
    });
    const band = bandRect();
    const bandH = Math.max(1, band.bottom - band.top);
    const centerY = band.top + bandH * 0.47;
    SYS.forEach(function (s, i) {
      const next = SYS[i + 1];
      const step = next ? Math.max(0, next.top - s.top) : 0;
      const h = lineHeightOf(s.bar);
      let f = centerY + step / 2;
      const hi = band.bottom - Math.max(h, step);
      if (f > hi) f = hi;
      if (f < band.top) f = band.top;
      s.focal = f;
    });
    SYS.forEach(function (s) { s.anchor = s.top - s.focal; });
    geomDirty = false;
  }

  function systemStart(i) {
    const s = SYS[i];
    if (!s) return 0;
    const m = mOf(s.bar);
    return m ? m.start : 0;
  }

  function currentTimeMs() {
    return Player.now();
  }

  function targetScrollForTime(t, bar) {
    if (geomDirty) rebuildGeometry();
    const n = Math.max(1, Math.min(MAXBAR, bar || curBar));
    const si = sysOfBar.has(n) ? sysOfBar.get(n) : 0;
    const s0 = SYS[si];
    if (!s0) return 0;
    const next = SYS[si + 1];
    const t0 = systemStart(si);
    const t1 = next ? systemStart(si + 1) : t0 + 1;
    const a0 = s0.anchor;
    const a1 = next ? next.anchor : a0;
    let p = t1 > t0 ? (t - t0) / (t1 - t0) : 1;
    if (!isFinite(p)) p = 0;
    p = Math.max(0, Math.min(1, p));
    const y = a0 + (a1 - a0) * p;
    const max = scrollInfo().max();
    return Math.max(0, Math.min(max, y));
  }

  function glideTo(target) {
    const si = scrollInfo();
    const max = si.max();
    if (smoothY === null) smoothY = si.get();
    let diff = target - smoothY;
    if (Math.abs(diff) > window.innerHeight * 2.2) smoothY = target;
    else if (Math.abs(diff) < 0.35) smoothY = target;
    else smoothY += diff * 0.18;
    if (smoothY < 0) smoothY = 0;
    if (smoothY > max) smoothY = max;
    si.set(smoothY);
    expectedScroll = si.get();
  }

  function followStep() {
    followRaf = 0;
    if (!smoothOn || !follow || !isPlaying()) return;
    glideTo(targetScrollForTime(currentTimeMs(), curBar));
    followRaf = requestAnimationFrame(followStep);
  }

  function startFollow() {
    if (!smoothOn || followRaf) return;
    followRaf = requestAnimationFrame(followStep);
  }
  function stopFollow() {
    if (followRaf) { cancelAnimationFrame(followRaf); followRaf = 0; }
  }

  function snapScroll(n) {
    geomDirty = true;
    const target = targetScrollForTime(currentTimeMs(), n || curBar);
    smoothY = target;
    const si = scrollInfo();
    si.set(target);
    expectedScroll = si.get();
  }

  function recenter(n, force) {
    if (smoothOn) { snapScroll(n); return; }
    scrollToBar(n || curBar, force);
  }

  function paintSmooth() {
    if (!btnSmooth) return;
    btnSmooth.classList.toggle("on", smoothOn);
    btnSmooth.setAttribute("aria-pressed", String(smoothOn));
    btnSmooth.title = smoothOn
      ? "켜짐 — 재생하는 동안 악보가 시간에 맞춰 천천히 이어서 올라갑니다"
      : "꺼짐 — 마디가 바뀔 때 그 줄로 옮겨 갑니다";
  }

  function setSmooth(on) {
    smoothOn = !!on;
    try { localStorage.setItem(SMOOTH_KEY, smoothOn ? "1" : "0"); } catch (e) {}
    paintSmooth();
    if (smoothOn) {
      smoothY = null;
      recenter(curBar, true);
      if (isPlaying()) startFollow();
    } else {
      stopFollow();
      recenter(curBar, true);
    }
  }

  // ----- 재생 조작 (Player 는 시계·메트로놈 역할) -----
  async function play() {
    const m = mOf(curBar) || mOf(1);
    const at = Player.playing ? Player.now() : (Player.state.pos || m.start);
    await Player.start(at);
    btnPlay.textContent = "재생 중";
    btnPlay.disabled = true;
    btnPause.disabled = false;
    startFollow();
    loopWatch();
    syncFsPlay();
  }

  function pause() {
    Player.pause();
    btnPlay.textContent = "재생";
    btnPlay.disabled = false;
    btnPause.disabled = true;
    stopFollow();
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
    syncFsPlay();
  }

  function stop() {
    pause();
    Player.seek(0);
    Player.state.pos = 0;
    curBar = 1;
    updateNow(1);
    recenter(1, true);
  }

  // ----- loop -----
  let loopTimer = null;
  function loopWatch() {
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(() => {
      if (!Player.playing) return;
      if (loopOn) {
        const a = Number(loopA.value), b = Number(loopB.value);
        const mb = mOf(b), ma = mOf(a);
        if (mb && ma) {
          const endMs = mb.start + mb.dur;
          if (Player.now() >= endMs) {
            Player.seek(ma.start);
            Player.state.pos = ma.start;
            Player.start(ma.start);
            curBar = a;
            updateNow(a);
            if (smoothOn) snapScroll(a);
          }
        }
      }
      loopWatch();
    }, 30);
  }

  function paintLoopMarks() {
    const a = Number(loopA.value), b = Number(loopB.value);
    BAR_ELEMS.forEach((el, k) => {
      el.classList.remove("a", "b");
      el.removeAttribute("data-mark");
      el.classList.toggle("on-loop", loopOn && k >= a && k <= b);
      if (loopOn && k === a) { el.classList.add("a"); el.dataset.mark = "A"; }
      if (loopOn && k === b) { el.classList.add("b"); el.dataset.mark = "B"; }
    });
  }

  function setLoopInputs() {
    loopA.max = loopB.max = MAXBAR;
    if (Number(loopA.value) > MAXBAR) loopA.value = 1;
    if (Number(loopB.value) > MAXBAR) loopB.value = MAXBAR;
    paintLoopMarks();
  }

  // ----- 마디 -----
  function onBarClick(n) {
    seekBar(n);
    if (!isPlaying()) play();
  }

  function seekBar(n) {
    n = Math.max(1, Math.min(MAXBAR, n));
    curBar = n;
    const m = mOf(n);
    if (m) Player.seek(m.start);
    updateNow(n);
    recenter(n, true);
    if (isPlaying()) startFollow();
  }

  function updateNow(n) {
    const m = mOf(n);
    if (elCurBar) elCurBar.textContent = String(n);
    if (elCurMeter) elCurMeter.textContent = m ? (m.ts[0] + "/" + m.ts[1]) : "";
    if (elCurSec) elCurSec.textContent = "스캔 악보 · " + (m && m.page ? m.page : 1) + "쪽";
    if (pageInput && m && m.page) pageInput.value = m.page;
    refreshTempoLabel(n);
    BAR_ELEMS.forEach((el, k) => el.classList.toggle("on", k === n));
    if (follow && isPlaying()) {
      if (smoothOn) startFollow();
      else scrollToBar(n, false);
    }
  }

  let lastScroll = 0;
  function scrollToBar(n, force) {
    const el = BAR_ELEMS.get(n);
    if (!el) return;
    const t = Date.now();
    if (!force && t - lastScroll < 550) return;
    lastScroll = t;
    try {
      el.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    } catch (e) {
      const r = el.getBoundingClientRect();
      window.scrollTo(0, window.scrollY + r.top - window.innerHeight * 0.45);
    }
  }

  // ----- dock 높이 -----
  function syncDock() {
    const d = document.getElementById("dock");
    if (!d) return;
    document.documentElement.style.setProperty("--dock-h", d.offsetHeight + "px");
  }

  // ----- boot -----
  async function boot() {
    const res = await fetch("data/score.json", { cache: "no-cache" });
    data = await res.json();
    Player.setScore(data);
    (data.measures || []).forEach(function (m) { MEAS.set(m.n, m); });
    MAXBAR = Math.max.apply(null, (data.measures || []).map(m => m.n));
    bars = data.bars;
    buildBars();
    buildSystemList();
    setLoopInputs();
    curBar = 1;
    updateNow(1);
    Player.onBar((bar) => { curBar = bar; updateNow(bar); });
    // 스캔 악보(재생 데이터 없음) — 소리 대신 스크롤·메트로놈만
    if (btnMetro) { btnMetro.classList.add("on"); btnMetro.setAttribute("aria-pressed", "true"); Player.setMetro(true); }
    if (btnTempoReset) btnTempoReset.disabled = (Number(tempo.value) === 100);
    refreshTempoLabel(1);
    try { await Player.load(); } catch (e) { console.warn(e); }
    $$(".page img").forEach(function (im) {
      if (im.complete) return;
      im.addEventListener("load", function () { geomDirty = true; if (follow && isPlaying()) recenter(curBar, true); }, { once: true });
    });
    try { if (localStorage.getItem(SMOOTH_KEY) === "0") smoothOn = false; } catch (e) {}
    paintSmooth();
    syncFsPlay();
    syncDock();
    geomDirty = true;
    recenter(curBar, true);
    hideHint();
  }

  function buildBars() {
    const byPage = {};
    bars.forEach(b => { (byPage[b.page] = byPage[b.page] || []).push(b); });
    $$(".page").forEach(fig => {
      const p = Number(fig.dataset.page);
      const holder = fig.querySelector(".bars");
      holder.innerHTML = "";
      (byPage[p] || []).forEach(b => {
        const d = document.createElement("div");
        d.className = "bar";
        d.dataset.bar = b.n;
        d.style.left = (b.x0 * 100) + "%";
        d.style.top = (b.y0 * 100) + "%";
        d.style.width = ((b.x1 - b.x0) * 100) + "%";
        d.style.height = ((b.y1 - b.y0) * 100) + "%";
        d.title = b.n + "마디";
        d.addEventListener("click", () => onBarClick(b.n));
        holder.appendChild(d);
        BAR_ELEMS.set(b.n, d);
      });
    });
    paintLoopMarks();
  }

  // ----- wiring -----
  btnPlay.addEventListener("click", play);
  btnPause.addEventListener("click", pause);
  btnStop.addEventListener("click", () => { stop(); });
  if (btnSmooth) btnSmooth.addEventListener("click", () => setSmooth(!smoothOn));

  tempo.addEventListener("input", () => {
    rate = Number(tempo.value) / 100;
    refreshTempoLabel(curBar);
    if (btnTempoReset) btnTempoReset.disabled = (Number(tempo.value) === 100);
    Player.setRate(rate);
  });
  if (btnTempoReset) btnTempoReset.addEventListener("click", () => {
    tempo.value = "100";
    tempo.dispatchEvent(new Event("input"));
  });

  btnMetro.addEventListener("click", () => {
    const on = !btnMetro.classList.contains("on");
    btnMetro.classList.toggle("on", on);
    btnMetro.setAttribute("aria-pressed", String(on));
    Player.setMetro(on);
  });

  metroVol.addEventListener("input", () => {
    const v = Number(metroVol.value);
    metroOut.textContent = v;
    Player.setMetroVol(v / 100);
  });

  btnLoop.addEventListener("click", () => {
    loopOn = !loopOn;
    btnLoop.classList.toggle("on", loopOn);
    btnLoop.setAttribute("aria-pressed", String(loopOn));
    paintLoopMarks();
    if (loopOn && Player.playing) loopWatch();
  });

  [loopA, loopB].forEach(inp => inp.addEventListener("change", () => {
    let a = Math.max(1, Math.min(MAXBAR, Number(loopA.value) || 1));
    let b = Math.max(1, Math.min(MAXBAR, Number(loopB.value) || MAXBAR));
    if (b < a) { const t = a; a = b; b = t; }
    loopA.value = a;
    loopB.value = b;
    paintLoopMarks();
  }));

  $("#btnLoopHere").addEventListener("click", () => {
    const here = Math.max(1, curBar);
    loopA.value = here;
    if (Number(loopB.value) < here) loopB.value = Math.min(MAXBAR, here + 3);
    paintLoopMarks();
  });

  $$(".refs [data-midi]").forEach(b => b.addEventListener("click", () => Player.audition(Number(b.dataset.midi))));

  if (btnPrev) btnPrev.addEventListener("click", () => {
    const m = mOf(curBar);
    const p = Math.max(1, (m && m.page ? m.page : 1) - 1);
    seekBar(firstBarOfPage(p));
  });
  if (btnNext) btnNext.addEventListener("click", () => {
    const m = mOf(curBar);
    const cur = m && m.page ? m.page : 1;
    const lastPage = data && data.pages ? data.pages : 14;
    const p = Math.min(lastPage, cur + 1);
    seekBar(firstBarOfPage(p));
  });
  if (pageInput) pageInput.addEventListener("change", () => {
    const lastPage = data && data.pages ? data.pages : 14;
    const p = Math.max(1, Math.min(lastPage, Number(pageInput.value) || 1));
    seekBar(firstBarOfPage(p));
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFullscreen()) { exitFullscreen(); return; }
    if (e.target.matches("input, select")) return;
    if (e.code === "Space") { e.preventDefault(); isPlaying() ? pause() : play(); }
    if (e.code === "ArrowRight") { e.preventDefault(); seekBar(Math.min(MAXBAR, curBar + 1)); }
    if (e.code === "ArrowLeft") { e.preventDefault(); seekBar(Math.max(1, curBar - 1)); }
  });

  let userScrollAt = 0;
  window.addEventListener("wheel", () => { userScrollAt = Date.now(); }, { passive: true });
  window.addEventListener("touchmove", () => { userScrollAt = Date.now(); }, { passive: true });
  document.addEventListener("scroll", function (e) {
    const t = e.target;
    const main = isFullscreen()
      ? (t === elScore)
      : (t === document || t === document.documentElement || t === document.body);
    if (!main) return;
    if (Math.abs(scrollInfo().get() - expectedScroll) > 30) userScrollAt = Date.now();
  }, { capture: true, passive: true });
  setInterval(() => {
    const next = Date.now() - userScrollAt > 2600;
    if (next && !follow) { follow = true; smoothY = null; if (smoothOn) startFollow(); }
    else if (!next) follow = false;
  }, 900);

  let resizeTimer = null;
  function onGeometryChange() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      geomDirty = true;
      userScrollAt = 0;
      follow = true;
      syncDock();
      if (isPlaying()) { smoothY = null; if (smoothOn) startFollow(); }
      else recenter(curBar, true);
    }, 180);
  }
  window.addEventListener("resize", onGeometryChange, { passive: true });
  window.addEventListener("orientationchange", onGeometryChange, { passive: true });

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });

  window.ChukhyangApp = {
    state: function () {
      return {
        autoOn: isPlaying(), rate: rate, fullscreen: isFullscreen(), curBar: curBar,
        scrollTop: scrollInfo().get(), pageCount: data && data.pages ? data.pages : 14,
        smoothOn: smoothOn
      };
    },
    autoStart: play, autoStop: pause, measure: function () { geomDirty = true; }
  };
})();
