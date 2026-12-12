/* 이생강류 대금산조(원보 150320) — 화면 조작
   실전 곡 공통 화면(rhythm-of-bamboo/assets/app.js)에서 마디 번호 0(다스름)과
   장단·구간 이동을 더한 판. 마디는 번호로 찾는다(마디 0 이 있어 배열 index=n-1 이 아님). */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  let data = null;
  let MEAS = new Map();     // 마디번호 → measures 항목
  let MAXBAR = 565;         // 마지막 마디(PDF 사보 565마디)
  let bars = [];            // 마디 상자
  let curBar = 0;
  let loopOn = false;
  let rate = 1;
  let follow = true;

  const elCurBar = $("#curBar");
  const elCurMeter = $("#curMeter");
  const elCurSec = $("#curSec");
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
    bodyEl.classList.remove("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    try {
      if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    } catch (e) {}
    requestAnimationFrame(() => scrollToBar(curBar, true));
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

  // 장단별 한배 — 다스름은 자유박, 진양조 ♩.=40 · 중모리 ♩=84 · 중중모리 ♩.=80 · 자진모리 ♩.=100
  function barBpm(n) {
    var m = mOf(n) || mOf(MAXBAR);
    var b = (m && m.bpm) || (data && data.bpm) || 60;
    return { bpm: b, unit: (m && m.unit) || "♩" };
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

  // ----- 구간(장단·조) -----
  function sectionsUpTo(t) {
    var secs = (data && data.sections) || [];
    var best = null;
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].ms <= t + 1) best = secs[i]; else break;
    }
    return best;
  }
  function curStage(t) {
    var st = (data && data.stages) || [];
    var best = null;
    for (var i = 0; i < st.length; i++) {
      if (st[i].ms <= t + 1) best = st[i]; else break;
    }
    return best;
  }
  function paintSection() {
    if (!elCurSec) return;
    var barStart = mOf(curBar) ? mOf(curBar).start : 0;
    // 멈춰 있을 때도 방금 옮긴 위치를 따른다(장단 표기는 마디 중간에 있을 수 있다)
    var t = Player.playing ? Player.now() : Math.max(Player.state.pos || 0, barStart);
    var s = sectionsUpTo(t);
    var g = curStage(t);
    var label = g ? g.name : '';
    var note = s && s.text ? s.text.replace(/^[0-9]+\.\s*/, '') : '';
    if (note === label) note = '';
    elCurSec.textContent = label + (note ? ' · ' + note : '');
    $$(".secs .chip[data-stage]").forEach(function (b) {
      b.classList.toggle("on", !!g && b.dataset.stage === g.name);
    });
  }

  async function boot() {
    const res = await fetch("data/score.json", { cache: "no-cache" });
    data = await res.json();
    Player.setScore(data);
    (data.measures || []).forEach(function (m) { MEAS.set(m.n, m); });
    MAXBAR = Math.max.apply(null, (data.measures || []).map(m => m.n));
    bars = data.bars;
    buildBars();
    buildSections();
    setLoopInputs();
    curBar = 1;
    updateNow(1);
    Player.onBar((bar) => { curBar = bar; updateNow(bar); });
    if (!data.notes || !data.notes.length) {
      const dock = document.getElementById("dock");
      if (dock) {
        ["btnPlay", "btnPause", "btnStop"].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = "none"; });
        const hint = document.getElementById("hint");
        if (hint) hint.textContent = "스캔 악보 — 마디 이동·구간 반복·메트로놈만 됩니다";
      }
    }
    try { await Player.load(); } catch (e) { console.warn(e); }
    // 악보 그림이 늦게 도착하면 페이지 높이가 바뀌므로, 다 그려진 뒤 현재 마디로 다시 맞춘다
    $$(".page img").forEach(function (im) {
      if (im.complete) return;
      im.addEventListener("load", function () { if (follow && Player.playing) scrollToBar(curBar, true); }, { once: true });
    });
    scrollToBar(curBar, true);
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
        d.title = b.n === 0 ? "다스름" : b.n + "마디";
        d.addEventListener("click", () => onBarClick(b.n));
        holder.appendChild(d);
        BAR_ELEMS.set(b.n, d);
      });
    });
    paintLoopMarks();
  }

  // 장단 칩과 전체 구간 목록
  function buildSections() {
    const chipBox = $("#stageChips");
    if (chipBox) {
      chipBox.innerHTML = "";
      (data.stages || []).forEach(function (s) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "chip ghost";
        b.dataset.stage = s.name;
        b.textContent = s.name;
        b.addEventListener("click", function () {
          // 장단 표기는 마디 중간에 붙어 있을 수 있으니(예: 진양조 = 1마디 4백) 시간으로 마디를 찾는다
          const m = measuresNear(s.ms) || mOf(1);
          Player.seek(s.ms);
          if (Player.playing) Player.start(s.ms);
          curBar = m.n;
          updateNow(m.n);
          scrollToBar(m.n, true);
        });
        chipBox.appendChild(b);
      });
    }
    const sel = $("#secAll");
    if (sel) {
      sel.innerHTML = "";
      (data.sections || []).forEach(function (s, i) {
        const o = document.createElement("option");
        o.value = String(s.ms);
        o.textContent = (s.measure || "") + " · " + s.text.replace(/^[0-9]+\.\s*/, "");
        sel.appendChild(o);
      });
      sel.addEventListener("change", function () {
        const ms = Number(sel.value);
        Player.seek(ms);
        if (Player.playing) Player.start(ms);
        const m = measuresNear(ms);
        if (m) { curBar = m.n; updateNow(m.n); scrollToBar(m.n, true); }
      });
    }
  }

  function measuresNear(ms) {
    let best = null;
    (data.measures || []).forEach(function (m) {
      if (m.start <= ms + 1) best = m;
    });
    return best;
  }

  function onBarClick(n) {
    seekBar(n);
    if (!Player.playing) play();
  }

  function seekBar(n) {
    const m = mOf(n);
    if (!m) return;
    curBar = n;
    Player.seek(m.start);
    updateNow(n);
    scrollToBar(n, true);
  }

  function updateNow(n) {
    const m = mOf(n);
    if (elCurBar) elCurBar.textContent = (n === 0 || n === 1) ? "다스름" : String(n);
    if (elCurMeter) {
      if (!m) elCurMeter.textContent = "";
      else if (m.n === 0 || m.n === 1 || m.senza) elCurMeter.textContent = "자유박";
      else elCurMeter.textContent = m.ts[0] + "/" + m.ts[1];
    }
    refreshTempoLabel(n);
    BAR_ELEMS.forEach((el, k) => el.classList.toggle("on", k === n));
    paintSection();
    if (follow && Player.playing) scrollToBar(n, false);
  }

  function elScrollTop(box, dy) {
    const y = box.scrollTop + dy;
    requestAnimationFrame(function () { box.scrollTop = y; });
    return y;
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
    // 아주 먼 곳(장단 이동)은 부드러운 스크롤이 중간에 멈추므로 바로 옮긴다
    const far = Math.abs(dy) > window.innerHeight * 1.5;
    const behavior = (force && !far) ? "smooth" : "auto";
    if (isFullscreen() && elScore) {
      elScore.scrollTo({ top: elScrollTop(elScore, dy), behavior: behavior });
    } else if (far) {
      const y = window.scrollY + dy;
      window.scrollTo(0, y);
      requestAnimationFrame(function () { window.scrollTo(0, y); });
    } else {
      window.scrollTo({ top: window.scrollY + dy, behavior: behavior });
    }
  }

  async function play() {
    const m = mOf(curBar) || mOf(0);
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
        const mb = mOf(b), ma = mOf(a);
        const endMs = mb.start + mb.dur;
        if (Player.now() >= endMs) {
          Player.seek(ma.start);
          Player.state.pos = ma.start;
          Player.start(ma.start);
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

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isFullscreen()) { exitFullscreen(); return; }
    if (e.target.matches("input, select")) return;
    if (e.code === "Space") { e.preventDefault(); Player.playing ? pause() : play(); }
    if (e.code === "ArrowRight") { e.preventDefault(); seekBar(Math.min(MAXBAR, curBar + 1)); }
    if (e.code === "ArrowLeft") { e.preventDefault(); seekBar(Math.max(0, curBar - 1)); }
  });

  let userScrollAt = 0;
  window.addEventListener("wheel", () => { userScrollAt = Date.now(); }, { passive: true });
  window.addEventListener("touchmove", () => { userScrollAt = Date.now(); }, { passive: true });
  setInterval(() => { follow = Date.now() - userScrollAt > 2600; }, 900);
  // 재생 중에는 마디가 바뀌지 않아도 장단·구간 이름을 따라가게 한다
  setInterval(() => { if (Player.playing) paintSection(); }, 800);

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });
})();
