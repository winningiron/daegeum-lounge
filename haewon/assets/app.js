/* 대금독주곡 새 — 화면 조작 */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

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
    if (window.ScreenWake) window.ScreenWake.hold("fs", true);   // 전체화면으로 악보를 보는 동안 화면 유지
    bodyEl.classList.add("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "true");
    const de = document.documentElement;
    try {
      if (de.requestFullscreen) { const p = de.requestFullscreen({ navigationUI: "hide" }); if (p && p.catch) p.catch(() => {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (e) { /* Fullscreen API 미지원·거부 시 CSS 전체화면으로 계속 */ }
    requestAnimationFrame(() => {
      if (!elScore) return;
      const el = BAR_ELEMS.get(curBar);
      elScore.scrollTop = el ? Math.max(0, el.getBoundingClientRect().top - window.innerHeight * 0.38) : 0;
    });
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
    requestAnimationFrame(() => scrollToBar(curBar, true));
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
        if (hint) hint.textContent = "스캔 악보 — 마디 이동·구간 반복·메트로놈만 됩니다";
      }
    }
    // 미리 샘플을 받아 첫 재생을 빠르게
    try { await Player.load(); } catch (e) { console.warn(e); }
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

  function onBarClick(n) {
    seekBar(n);
    if (!Player.playing) play();
  }

  function seekBar(n) {
    const m = data.measures[n - 1];
    curBar = n;
    Player.seek(m.start);
    updateNow(n);
    scrollToBar(n, true);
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
    loopA.value = a; loopB.value = b;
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
    if (e.code === "Space") { e.preventDefault(); Player.playing ? pause() : play(); }
    if (e.code === "ArrowRight") { e.preventDefault(); seekBar(Math.min(data.measures.length, curBar + 1)); }
    if (e.code === "ArrowLeft") { e.preventDefault(); seekBar(Math.max(1, curBar - 1)); }
  });

  // 사용자가 직접 스크롤하면 자동 따라가기를 잠시 멈춘다
  let userScrollAt = 0;
  window.addEventListener("wheel", () => { userScrollAt = Date.now(); }, { passive: true });
  window.addEventListener("touchmove", () => { userScrollAt = Date.now(); }, { passive: true });
  setInterval(() => { follow = Date.now() - userScrollAt > 2600; }, 900);

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });
})();
