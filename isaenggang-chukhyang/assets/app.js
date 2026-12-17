/* 이생강류 대금산조 (竹香) — 화면 조작
   · 스캔 악보: 마디 클릭 이동, 구간 반복, 메트로놈
   · 자동 스크롤(스크롤 시작/정지): 누르는 즉시 그 쪽을 장단 시간에 맞춰 천천히 내려가고
     다음 쪽으로 이어서 내려간다
   · 전체화면에서도 하단 플로팅 버튼으로 스크롤 시작/정지 (일반 화면과 상태 동기화) */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  let data = null;
  let bars = [];          // bar boxes
  let curBar = 1;
  let loopOn = false;
  let rate = 1;
  let follow = true;

  const elCurBar = $("#curBar");
  const elCurMeter = $("#curMeter");
  const btnPlay = $("#btnPlay");
  const btnPause = $("#btnPause");
  const btnStop = $("#btnStop");
  const btnAuto = $("#btnAuto");
  const fsAuto = $("#fsAuto");
  const tempo = $("#tempo");
  const tempoOut = $("#tempoOut");
  const btnMetro = $("#btnMetro");
  const metroVol = $("#metroVol");
  const metroOut = $("#metroOut");
  const btnLoop = $("#btnLoop");
  const loopA = $("#loopA");
  const loopB = $("#loopB");

  const BAR_ELEMS = new Map();

  // ----- 전체화면(악보 전용) -----
  const elScore = $("#score");
  const btnFs = $("#btnFs");
  const btnFsExit = $("#fsExit");
  const bodyEl = document.body;

  function isFullscreen() { return bodyEl.classList.contains("fs-score"); }

  function enterFullscreen() {
    if (isFullscreen()) return;
    const keepProg = autoOn ? pageProgress() : 0;
    const keepPage = autoPage;
    bodyEl.classList.add("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "true");
    const de = document.documentElement;
    try {
      if (de.requestFullscreen) { const p = de.requestFullscreen({ navigationUI: "hide" }); if (p && p.catch) p.catch(() => {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (e) { /* Fullscreen API 미지원·거부 시 CSS 전체화면으로 계속 */ }
    requestAnimationFrame(() => requestAnimationFrame(() => {
      measure();
      if (autoOn) {
        autoPage = keepPage;
        autoElapsed = keepProg * pageTimeOf(autoPage);
        autoLast = 0;
        setScroll(scrollForProgress(autoPage, keepProg));
      } else {
        scrollToBar(curBar, true);
      }
    }));
  }

  function exitFullscreen() {
    if (!isFullscreen()) return;
    const keepProg = autoOn ? pageProgress() : 0;
    const keepPage = autoPage;
    bodyEl.classList.remove("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    try {
      if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {}
    requestAnimationFrame(() => requestAnimationFrame(() => {
      measure();
      if (autoOn) {
        autoPage = keepPage;
        autoElapsed = keepProg * pageTimeOf(autoPage);
        autoLast = 0;
        setScroll(scrollForProgress(autoPage, keepProg));
      } else {
        scrollToBar(curBar, true);
      }
    }));
  }

  // 브라우저 자체 전체화면이 풀리면(Esc·뒤로가기) 화면도 원래대로
  function onNativeFsChange() {
    if (!isFullscreen()) return;
    const active = document.fullscreenElement || document.webkitFullscreenElement;
    if (!active) exitFullscreen();
  }

  if (btnFs) btnFs.addEventListener("click", enterFullscreen);
  if (btnFsExit) btnFsExit.addEventListener("click", exitFullscreen);
  document.addEventListener("fullscreenchange", onNativeFsChange);
  document.addEventListener("webkitfullscreenchange", onNativeFsChange);

  /* ---------------- 스크롤 컨테이너 도우미 ---------------- */
  function scEl() { return isFullscreen() ? elScore : null; }
  function scTop() {
    const s = scEl();
    return s ? s.scrollTop : (window.scrollY || window.pageYOffset || 0);
  }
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
    const behavior = smooth ? "smooth" : "auto";
    if (s) s.scrollTo({ top: t, behavior: behavior });
    else window.scrollTo({ top: t, behavior: behavior });
  }
  function posOf(el) {
    return el.getBoundingClientRect().top - scViewTop() + scTop();
  }
  function headHeight() {
    if (isFullscreen()) return 0;
    const top = $(".top");
    return top ? top.offsetHeight : 0;
  }

  /* ---------------- 쪽별 위치 · 시간 · 자동 스크롤 ---------------- */
  let PAGE_N = 14;
  const pageTop = new Map();
  const pageSpan = new Map();
  const PAGE_DUR = new Map();     // 쪽 → 그 쪽 마디들의 길이 합(ms)
  const HOLD = 0;                 // 누르는 즉시 바로 내려간다(쪽 앞부분 대기 없음)
  let bandH = 600;

  function measure() {
    const figs = $$("#score .page");
    figs.forEach((fig, i) => {
      const p = Number(fig.dataset.page) || (i + 1);
      const top = posOf(fig);
      pageTop.set(p, top);
      const next = figs[i + 1];
      const h = fig.getBoundingClientRect().height;
      pageSpan.set(p, Math.max(1, (next ? posOf(next) : top + h) - top));
    });
    measureBand();
  }
  function measureBand() {
    if (isFullscreen()) { bandH = Math.max(120, scHeight()); return; }
    const top = $(".top"), dock = $("#dock");
    bandH = Math.max(120, scHeight() - headHeight() - (dock ? dock.offsetHeight : 0));
  }
  function pageTimeOf(p) {
    const d = PAGE_DUR.get(p);
    return (d && d > 0) ? d : 4000;
  }
  function pageBase(p) {
    const t = pageTop.get(p);
    return Math.max(0, (t === undefined ? 0 : t) - headHeight());
  }
  function holdOf(p) { return HOLD; }
  function scrollForProgress(p, prog) {
    const base = pageBase(p);
    const span = pageSpan.get(p) || 1;
    const h = holdOf(p);
    const f = prog <= h ? 0 : Math.min(1, (prog - h) / (1 - h));
    return clamp(base + span * f, 0, scMax());
  }
  function progressAtScroll(y) {
    let p = 1;
    for (let q = 1; q <= PAGE_N; q++) {
      const t = pageTop.get(q);
      if (t !== undefined && y + 2 >= t) p = q; else break;
    }
    const base = pageBase(p);
    const span = pageSpan.get(p) || 1;
    const h = holdOf(p);
    const f = clamp((y - base) / span, 0, 1);
    return { page: p, prog: f <= 0 ? 0 : h + (1 - h) * f };
  }

  let autoOn = false, autoPage = 1, autoElapsed = 0, autoLast = 0, autoRaf = 0;
  let autoHoldUntil = 0;
  let expectedScroll = 0;

  const pageProgress = () => clamp(autoElapsed / pageTimeOf(autoPage), 0, 1);

  function setScroll(y) {
    const s = scEl();
    if (s) s.scrollTop = y; else window.scrollTo({ top: y, behavior: "auto" });
    expectedScroll = scTop();
  }

  function paintAuto() {
    [[btnAuto, "▶ 스크롤 시작", "⏸ 정지"], [fsAuto, "▶ 스크롤 시작", "⏸ 정지"]].forEach(function (pair) {
      const b = pair[0];
      if (!b) return;
      b.textContent = autoOn ? pair[2] : pair[1];
      b.setAttribute("aria-pressed", autoOn ? "true" : "false");
      b.setAttribute("aria-label", autoOn ? "스크롤 정지" : "스크롤 시작");
      b.classList.toggle("on", autoOn);
    });
  }

  function anchorAutoFromScroll() {
    if (!autoOn) return;
    measure();
    const at = progressAtScroll(scTop());
    autoPage = clamp(at.page, 1, PAGE_N);
    autoElapsed = at.prog * pageTimeOf(autoPage);
    autoLast = 0;
    expectedScroll = scTop();
  }

  function autoStart() {
    if (autoOn) return;
    measure();
    const at = progressAtScroll(scTop());
    autoPage = clamp(at.page, 1, PAGE_N);
    autoElapsed = at.prog * pageTimeOf(autoPage);
    autoOn = true;
    autoLast = 0;
    autoHoldUntil = 0;
    const base0 = pageBase(autoPage);
    if (at.prog <= 0 && scTop() < base0 - 4) {
      scrollToY(base0, true);
      autoHoldUntil = performance.now() + 420;
    }
    expectedScroll = scTop();
    autoRaf = requestAnimationFrame(autoStep);
    paintAuto();
    if (window.ScreenWake) window.ScreenWake.hold("auto", true);   // 악보를 따라 내려가는 동안 화면 유지
  }

  function autoStop(ended) {
    if (!autoOn) return;
    autoOn = false;
    if (autoRaf) cancelAnimationFrame(autoRaf);
    autoRaf = 0; autoLast = 0;
    expectedScroll = scTop();
    paintAuto();
    if (window.ScreenWake) window.ScreenWake.hold("auto", false);
  }

  function autoStep(t) {
    if (!autoOn) return;
    if (!autoLast) autoLast = t;
    if (t < autoHoldUntil) {
      autoLast = t;
      expectedScroll = scTop();
      autoRaf = requestAnimationFrame(autoStep);
      return;
    }
    let dt = (t - autoLast) / 1000;
    autoLast = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.3) dt = 0.3;
    autoElapsed += dt * 1000 * rate;
    let guard = 0;
    while (guard++ < 80 && autoPage < PAGE_N && autoElapsed >= pageTimeOf(autoPage)) {
      autoElapsed -= pageTimeOf(autoPage);
      autoPage++;
    }
    const prog = pageProgress();
    setScroll(scrollForProgress(autoPage, prog));
    if (autoPage >= PAGE_N && prog >= 1) { autoStop(true); return; }
    autoRaf = requestAnimationFrame(autoStep);
  }

  function toggleAuto() { if (autoOn) autoStop(false); else autoStart(); }

  if (btnAuto) btnAuto.addEventListener("click", toggleAuto);
  if (fsAuto) fsAuto.addEventListener("click", toggleAuto);

  window.addEventListener("scroll", onAnyScroll, { passive: true });
  if (elScore) elScore.addEventListener("scroll", onAnyScroll, { passive: true });
  function onAnyScroll() {
    if (autoOn && performance.now() >= autoHoldUntil && Math.abs(scTop() - expectedScroll) > 24) {
      // 자동 스크롤 중에 사용자가 직접 민 경우 — 그 자리에서 이어 간다
      const at = progressAtScroll(scTop());
      autoPage = clamp(at.page, 1, PAGE_N);
      autoElapsed = at.prog * pageTimeOf(autoPage);
      expectedScroll = scTop();
    } else if (!autoOn) {
      expectedScroll = scTop();
    }
  }

  function fmtRate(v) { return (v / 100).toFixed(2) + "×"; }
  // 마디별 인쇄 템포(♩=… / 겹박은 ♩.=…) — 속도 슬라이더 라벨이 현재 마디 구간 템포를 따라간다
  function meterUnit(ts) {
    var num = ts ? ts[0] : 4, den = ts ? ts[1] : 4;
    if (den === 8 && num > 3 && num % 3 === 0) return "♩.";
    return "♩";
  }
  function barBpm(n) {
    var ms = (data && data.measures) || [];
    var m = ms[n - 1] || ms[ms.length - 1];
    var b = (m && m.bpm) || (data && data.bpm) || window.__BPM__ || 84;
    return { bpm: b, unit: meterUnit(m && m.ts) };
  }
  function printedTempo(n) {
    var r = barBpm(n);
    var v = r.unit === "♩." ? Math.round(r.bpm / 1.5) : Math.round(r.bpm);
    return r.unit + "=" + v;
  }
  function tempoLabel(ratePct, bar) {
    var r = barBpm(bar || curBar);
    var unit = r.unit, bpm = r.bpm;
    var v = ratePct == null ? bpm : bpm * ratePct / 100;
    v = unit === "♩." ? Math.round(v / 1.5) : Math.round(v);
    return (ratePct == null ? "" : fmtRate(ratePct) + " · ") + unit + "=" + v;
  }
  function refreshTempoLabel(bar) {
    if (!tempoOut) return;
    var pct = tempo ? Number(tempo.value) : 100;
    tempoOut.textContent = tempoLabel(pct, bar);
  }

  async function boot() {
    const res = await fetch("data/score.json", { cache: "no-cache" });
    data = await res.json();
    Player.setScore(data);
    bars = data.bars;
    PAGE_N = data.pages || $$("#score .page").length || 14;
    PAGE_DUR.clear();
    (data.measures || []).forEach(function (m) {
      const p = m.page || 1;
      PAGE_DUR.set(p, (PAGE_DUR.get(p) || 0) + (m.dur || 0));
    });
    buildBars();
    setLoopInputs();
    updateNow(1);
    Player.onBar((bar) => { curBar = bar; updateNow(bar); });
    // 스캔 악보(재생 데이터 없음) — 소리 없는 재생 버튼을 감춘다
    if (!data.notes || !data.notes.length) {
      const dock = document.getElementById("dock");
      if (dock) {
        ["btnPlay", "btnPause", "btnStop"].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = "none"; });
        const hint = document.getElementById("hint");
        if (hint) hint.textContent = "스캔 악보 — ▶ 스크롤 시작/정지 · 마디 이동 · 구간 반복 · 메트로놈";
      }
    }
    // 미리 샘플을 받아 첫 재생을 빠르게
    try { await Player.load(); } catch (e) { console.warn(e); }
    hideHint();
    $$("#score .page img").forEach(function (img) {
      if (!img.complete) img.addEventListener("load", function () { measure(); if (autoOn) setScroll(scrollForProgress(autoPage, pageProgress())); });
    });
    requestAnimationFrame(function () { measure(); paintAuto(); });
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

  function onBarClick(n) {
    seekBar(n);
    if (data && data.notes && data.notes.length && !Player.playing) play();
  }

  function seekBar(n) {
    const m = data.measures[n - 1];
    curBar = n;
    Player.seek(m.start);
    updateNow(n);
    scrollToBar(n, true);
    if (autoOn) {
      measure();
      autoPage = m.page || 1;
      autoElapsed = 0;
      autoLast = 0;
      expectedScroll = scTop();
    }
  }

  function updateNow(n) {
    const m = data.measures[n - 1];
    elCurBar.textContent = n;
    if (m) elCurMeter.textContent = m.ts[0] + "/" + m.ts[1];
    refreshTempoLabel(n);
    BAR_ELEMS.forEach((el, k) => el.classList.toggle("on", k === n));
    if (follow && Player.playing) scrollToBar(n, false);
  }

  let lastScroll = 0;
  function scrollToBar(n, force) {
    const el = BAR_ELEMS.get(n);
    if (!el) return;
    const t = Date.now();
    if (!force && t - lastScroll < 550) return;
    lastScroll = t;
    const r = el.getBoundingClientRect();
    const dy = r.top - window.innerHeight * 0.38;
    // 전체화면에서는 #score가 스크롤 컨테이너가 된다
    if (isFullscreen() && elScore) {
      elScore.scrollTo({ top: elScore.scrollTop + dy, behavior: force ? "smooth" : "auto" });
    } else {
      window.scrollTo({ top: window.scrollY + dy, behavior: force ? "smooth" : "auto" });
    }
  }

  async function play() {
    const m = data.measures[curBar - 1];
    const at = Player.playing ? Player.now() : (Player.state.pos || m.start);
    await Player.start(at);
    btnPlay.textContent = "재생 중";
    btnPlay.disabled = true;
    btnPause.disabled = false;
    loopWatch();
  }

  function pause() {
    Player.pause();
    btnPlay.textContent = "재생";
    btnPlay.disabled = false;
    btnPause.disabled = true;
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
  }

  function stop() {
    pause();
    Player.seek(0);
    Player.state.pos = 0;
    curBar = 1;
    updateNow(1);
    scrollToBar(1, true);
  }

  // ----- loop -----
  let loopTimer = null;
  function loopWatch() {
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(() => {
      if (!Player.playing) return;
      if (loopOn) {
        const a = Number(loopA.value), b = Number(loopB.value);
        const endMs = data.measures[b - 1].start + data.measures[b - 1].dur;
        if (Player.now() >= endMs) {
          Player.seek(data.measures[a - 1].start);
          Player.state.pos = data.measures[a - 1].start;
          Player.start(data.measures[a - 1].start);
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
    loopA.max = loopB.max = data.measures.length;
    if (Number(loopA.value) > data.measures.length) loopA.value = 1;
    if (Number(loopB.value) > data.measures.length) loopB.value = data.measures.length;
    paintLoopMarks();
  }

  // ----- wiring -----
  btnPlay.addEventListener("click", play);
  btnPause.addEventListener("click", pause);
  btnStop.addEventListener("click", () => { stop(); });

  tempo.addEventListener("input", () => {
    rate = Number(tempo.value) / 100;
    tempoOut.textContent = tempoLabel(Number(tempo.value));
    Player.setRate(rate);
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
    let a = Math.max(1, Math.min(data.measures.length, Number(loopA.value) || 1));
    let b = Math.max(1, Math.min(data.measures.length, Number(loopB.value) || data.measures.length));
    if (b < a) { const t = a; a = b; b = t; }
    loopA.value = a;
    loopB.value = b;
    paintLoopMarks();
  }));

  $("#btnLoopHere").addEventListener("click", () => {
    loopA.value = curBar;
    if (Number(loopB.value) < curBar) loopB.value = Math.min(data.measures.length, curBar + 3);
    paintLoopMarks();
  });

  $$(".refs [data-midi]").forEach(b => b.addEventListener("click", () => Player.audition(Number(b.dataset.midi))));

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFullscreen()) { exitFullscreen(); return; }
    if (e.target.matches("input")) return;
    if (e.code === "Space") { e.preventDefault(); toggleAuto(); }
    if (e.code === "ArrowRight") { e.preventDefault(); seekBar(Math.min(data.measures.length, curBar + 1)); }
    if (e.code === "ArrowLeft") { e.preventDefault(); seekBar(Math.max(1, curBar - 1)); }
  });

  // 사용자가 직접 스크롤하면 자동 따라가기를 잠시 멈춘다
  let userScrollAt = 0;
  window.addEventListener("wheel", () => { userScrollAt = Date.now(); }, { passive: true });
  window.addEventListener("touchmove", () => { userScrollAt = Date.now(); }, { passive: true });
  setInterval(() => { follow = Date.now() - userScrollAt > 2600; }, 900);

  window.addEventListener("resize", function () {
    measure();
    if (autoOn) setScroll(scrollForProgress(autoPage, pageProgress()));
  });
  window.addEventListener("load", function () { measure(); });

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });

  window.ChukhyangApp = {
    state: function () {
      return {
        autoOn: autoOn, autoPage: autoPage, autoElapsed: Math.round(autoElapsed),
        rate: rate, fullscreen: isFullscreen(), curBar: curBar, scrollTop: scTop(),
        pageCount: PAGE_N, pages: Array.from(PAGE_DUR.entries())
      };
    },
    autoStart: autoStart, autoStop: autoStop, measure: measure
  };
})();
