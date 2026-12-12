/* 이생강류 대금산조(원보 150320) — 화면 조작
   · 소리 두 가지: 🎹 전자음(원보 MusicXML을 장단 템포로 합성) / 🎧 실제 음원(이생강 1997 뿌리깊은나무)
   · 실제 음원 모드에서는 마디별 음원 시각(data/score.json 의 measures[].a)을 따라 악보가 따라간다.
   · 마디를 번호로 찾는다(배열 index = n-1). */
(function () {
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => Array.from(document.querySelectorAll(s));

  let data = null;
  let MEAS = new Map();     // 마디번호 → measures 항목
  let MAXBAR = 565;
  let bars = [];
  let curBar = 1;
  let loopOn = false;
  let rate = 1;
  let follow = true;

  // ---------- 소리 모드 ----------
  let mode = "synth";              // "synth" | "real"
  let AUD = [];                    // 마디번호-1 → 음원 시작(ms)
  let realPlaying = false;
  let pendingSeek = null;
  let realReady = false;
  const SYNC_BASE = "sanjo.realsync.v1";

  let stageOf = new Map();         // 마디번호 → stage 객체
  let stageEnd = new Map();        // 마디번호 → 그 장단의 마지막 마디번호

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

  const srcSynth = $("#srcSynth");
  const srcReal = $("#srcReal");
  const srcHint = $("#srcHint");
  const syncRow = $("#syncRow");
  const btnSyncHere = $("#btnSyncHere");
  const btnSyncClear = $("#btnSyncClear");
  const btnSyncExport = $("#btnSyncExport");
  const syncInfo = $("#syncInfo");
  const realAudio = $("#realAudio");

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
  function isPlaying() { return mode === "real" ? realPlaying : Player.playing; }

  function barBpm(n) {
    var m = mOf(n) || mOf(MAXBAR);
    var b = (m && m.bpm) || (data && data.bpm) || 60;
    return { bpm: b, unit: (m && m.unit) || "♩" };
  }
  function tempoLabel(ratePct, bar) {
    if (mode === "real") {
      var pct = ratePct == null ? (tempo ? Number(tempo.value) : 100) : ratePct;
      return (pct !== 100 ? fmtRate(pct) + " · " : "") + "실제 음원";
    }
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
  function sectionsUpToBar(bar) {
    var secs = (data && data.sections) || [];
    var best = null;
    for (var i = 0; i < secs.length; i++) {
      if ((secs[i].bar || 1) <= bar) best = secs[i]; else break;
    }
    return best;
  }
  function stageForBar(bar) {
    var st = (data && data.stages) || [];
    var best = null;
    for (var i = 0; i < st.length; i++) {
      if ((st[i].bar || 1) <= bar) best = st[i]; else break;
    }
    return best;
  }
  function paintSection() {
    if (!elCurSec) return;
    var g = stageForBar(curBar);
    var s = sectionsUpToBar(curBar);
    var label = g ? g.name : "";
    var note = s && s.text ? s.text.replace(/^[0-9]+\.\s*/, "") : "";
    if (note === label) note = "";
    elCurSec.textContent = label + (note ? " · " + note : "");
    $$(".secs .chip[data-stage]").forEach(function (b) {
      b.classList.toggle("on", !!g && b.dataset.stage === g.name);
    });
  }

  // ----- 실제 음원 -----
  function audioSig() { return (data && data.audio && data.audio.sig) || "v1"; }
  function syncKey() { return SYNC_BASE + "." + audioSig(); }

  function buildAudioTimes() {
    AUD = (data.measures || []).map(function (m) { return Number(m.a) || 0; });
    try {
      const raw = localStorage.getItem(syncKey());
      if (raw) {
        const saved = JSON.parse(raw);
        if (Array.isArray(saved) && saved.length === AUD.length) {
          AUD = saved.map(function (v) { return Number(v) || 0; });
        }
      }
    } catch (e) { /* 저장된 보정 없음 */ }
    for (let i = 1; i < AUD.length; i++) if (AUD[i] < AUD[i - 1] + 80) AUD[i] = AUD[i - 1] + 80;
    // 장단별 마지막 마디
    stageEnd.clear();
    (data.stages || []).forEach(function (st, i) {
      const nextBar = (data.stages[i + 1] && data.stages[i + 1].bar) || (MAXBAR + 1);
      for (let b = st.bar; b < nextBar; b++) stageEnd.set(b, nextBar - 1);
    });
  }

  function saveSync() {
    try { localStorage.setItem(syncKey(), JSON.stringify(AUD.map(function (v) { return Math.round(v); }))); } catch (e) {}
    paintSyncInfo();
  }
  function userSyncCount() {
    try {
      const raw = localStorage.getItem(syncKey());
      if (!raw) return 0;
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved)) return 0;
      const base = (data.measures || []).map(function (m) { return Number(m.a) || 0; });
      let n = 0;
      for (let i = 0; i < base.length; i++) if (Math.abs((saved[i] || 0) - base[i]) > 1) n++;
      return n;
    } catch (e) { return 0; }
  }
  function paintSyncInfo() {
    if (!syncInfo) return;
    const n = userSyncCount();
    syncInfo.textContent = n ? ("싱크 보정 " + n + "마디 저장됨") : "자동 싱크(12음 살리언스 DTW)";
  }

  function audioBarAt(ms) {
    // AUD 는 마디 1부터 오름차순
    let lo = 0, hi = AUD.length - 1, ans = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (AUD[mid] <= ms + 1) { ans = mid + 1; lo = mid + 1; } else { hi = mid - 1; }
    }
    return Math.max(1, Math.min(MAXBAR, ans));
  }
  function audioEndOfBar(n) {
    if (n < MAXBAR) return AUD[n];              // 다음 마디 시작
    return (data.audio && data.audio.durMs) || AUD[n - 1] + 2400;
  }

  function setRealTime(ms) {
    if (!realAudio) return;
    const t = Math.max(0, ms / 1000);
    if (realAudio.readyState >= 1) realAudio.currentTime = t;
    else pendingSeek = ms;
  }

  function realTick() {
    if (!realPlaying || mode !== "real") return;
    const t = (realAudio.currentTime || 0) * 1000;
    const bar = audioBarAt(t);
    if (bar !== curBar) { curBar = bar; updateNow(bar); }
    if (loopOn && t >= audioEndOfBar(Number(loopB.value)) - 10) {
      const a = Number(loopA.value);
      setRealTime(AUD[a - 1] || 0);
    }
    requestAnimationFrame(realTick);
  }

  function realPlay() {
    if (!realAudio) return;
    if (pendingSeek == null && !realPlaying) {
      const startMs = AUD[curBar - 1] || 0;
      // 지금 위치가 마디 안이면 그대로, 아니면 현재 마디 시작에서
      const t = (realAudio.currentTime || 0) * 1000;
      if (t < AUD[curBar - 1] || t > audioEndOfBar(curBar) + 400) setRealTime(startMs);
    }
    realAudio.playbackRate = rate;
    const p = realAudio.play();
    if (p && p.catch) p.catch(function () { realPause(); });
    if (p && p.then) p.then(function () { realPlaying = true; }, function () { realPause(); });
    realPlaying = true;
    btnPlay.textContent = "재생 중";
    btnPlay.disabled = true;
    btnPause.disabled = false;
    requestAnimationFrame(realTick);
  }
  function realPause() {
    if (!realAudio) return;
    try { realAudio.pause(); } catch (e) {}
    realPlaying = false;
    btnPlay.textContent = "재생";
    btnPlay.disabled = false;
    btnPause.disabled = true;
  }

  if (realAudio) {
    realAudio.addEventListener("loadedmetadata", function () {
      realReady = true;
      if (pendingSeek != null) { realAudio.currentTime = Math.max(0, pendingSeek / 1000); pendingSeek = null; }
      if (srcHint && mode === "real") srcHint.textContent = "";
    });
    realAudio.addEventListener("error", function () {
      if (srcHint) srcHint.textContent = "음원을 불러오지 못했습니다";
    });
    realAudio.addEventListener("waiting", function () {
      if (srcHint && mode === "real") srcHint.textContent = "음원 준비 중…";
    });
    realAudio.addEventListener("playing", function () {
      if (srcHint && mode === "real") srcHint.textContent = "";
    });
    realAudio.addEventListener("pause", function () {
      if (mode === "real" && realPlaying) realPause();
    });
    realAudio.addEventListener("ended", function () { realPause(); });
    if (realAudio.readyState >= 1) realReady = true;
  }

  function setMode(next) {
    if (next === mode) return;
    if (mode === "real") realPause(); else if (Player.playing) pause();
    mode = next;
    bodyEl.classList.toggle("mode-real", mode === "real");
    if (srcSynth) { srcSynth.classList.toggle("on", mode === "synth"); srcSynth.setAttribute("aria-pressed", String(mode === "synth")); }
    if (srcReal) { srcReal.classList.toggle("on", mode === "real"); srcReal.setAttribute("aria-pressed", String(mode === "real")); }
    if (syncRow) syncRow.hidden = mode !== "real";
    if (btnMetro) { btnMetro.disabled = mode === "real"; btnMetro.classList.toggle("on", mode !== "real" && Player.state.metroOn); }
    if (metroVol) metroVol.disabled = mode === "real";
    if (realAudio && realAudio.readyState >= 1) realReady = true;
    if (srcHint) srcHint.textContent = mode === "real" ? (realReady ? "" : "음원 불러오는 중…") : "";
    refreshTempoLabel(curBar);
    updateNow(curBar);
  }

  // ----- 재생 조작 -----
  async function play() {
    if (mode === "real") return realPlay();
    const m = mOf(curBar) || mOf(1);
    const at = Player.playing ? Player.now() : (Player.state.pos || m.start);
    await Player.start(at);
    btnPlay.textContent = "재생 중";
    btnPlay.disabled = true;
    btnPause.disabled = false;
    loopWatch();
  }

  function pause() {
    if (mode === "real") return realPause();
    Player.pause();
    btnPlay.textContent = "재생";
    btnPlay.disabled = false;
    btnPause.disabled = true;
    if (loopTimer) { clearTimeout(loopTimer); loopTimer = null; }
  }

  function stop() {
    pause();
    if (mode === "real") {
      setRealTime(AUD[0] || 0);
    } else {
      Player.seek(0);
      Player.state.pos = 0;
    }
    curBar = 1;
    updateNow(1);
    scrollToBar(1, true);
  }

  // ----- loop -----
  let loopTimer = null;
  function loopWatch() {
    if (loopTimer) clearTimeout(loopTimer);
    loopTimer = setTimeout(() => {
      if (!Player.playing || mode === "real") return;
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

  // ----- 마디 -----
  function onBarClick(n) {
    seekBar(n);
    if (!isPlaying()) play();
  }

  function seekBar(n) {
    n = Math.max(1, Math.min(MAXBAR, n));
    curBar = n;
    if (mode === "real") setRealTime(AUD[n - 1] || 0);
    else { const m = mOf(n); if (m) Player.seek(m.start); }
    updateNow(n);
    scrollToBar(n, true);
  }

  function updateNow(n) {
    const m = mOf(n);
    if (elCurBar) elCurBar.textContent = (n === 1) ? "다스름" : String(n);
    if (elCurMeter) {
      if (!m) elCurMeter.textContent = "";
      else if (m.n === 1 || m.senza) elCurMeter.textContent = "자유박";
      else elCurMeter.textContent = m.ts[0] + "/" + m.ts[1];
    }
    refreshTempoLabel(n);
    BAR_ELEMS.forEach((el, k) => el.classList.toggle("on", k === n));
    paintSection();
    if (follow && isPlaying()) scrollToBar(n, false);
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

  // ----- 싱크 보정 -----
  function syncHere() {
    if (mode !== "real" || !realAudio) return;
    const n = Math.max(1, curBar);
    const now = (realAudio.currentTime || 0) * 1000;
    const delta = now - AUD[n - 1];
    if (!isFinite(delta) || Math.abs(delta) < 20) return;
    // 마디 중간에서 잘못 누르면 장단 전체가 크게 밀리므로 3초를 넘으면 적용하지 않는다
    if (Math.abs(delta) > 3000) {
      if (syncInfo) syncInfo.textContent = "마디가 바뀌는 순간에 눌러 주세요(지금은 마디 중간 · " +
        (delta > 0 ? "+" : "") + (delta / 1000).toFixed(1) + "초 차이)";
      return;
    }
    const last = stageEnd.get(n) || MAXBAR;
    for (let b = n; b <= last; b++) {
      const i = b - 1;
      AUD[i] = Math.max(0, AUD[i] + delta);
      if (i > 0 && AUD[i] < AUD[i - 1] + 80) AUD[i] = AUD[i - 1] + 80;
    }
    saveSync();
    const sgn = delta > 0 ? "+" : "";
    if (syncInfo) syncInfo.textContent = "마디 " + n + " " + sgn + (delta / 1000).toFixed(2) + "초 맞춤 · " + (last - n + 1) + "마디 적용";
    updateNow(n);
  }

  function syncClear() {
    try { localStorage.removeItem(syncKey()); } catch (e) {}
    AUD = (data.measures || []).map(function (m) { return Number(m.a) || 0; });
    for (let i = 1; i < AUD.length; i++) if (AUD[i] < AUD[i - 1] + 80) AUD[i] = AUD[i - 1] + 80;
    paintSyncInfo();
    if (syncInfo) syncInfo.textContent = "보정을 지웠습니다(자동 싱크로 돌아감)";
  }

  function syncExport() {
    const base = (data.measures || []).map(function (m) { return Number(m.a) || 0; });
    const changed = [];
    for (let i = 0; i < AUD.length; i++) {
      const d = Math.round(AUD[i] - base[i]);
      if (Math.abs(d) > 1) changed.push({ n: i + 1, a: Math.round(AUD[i]), delta: d });
    }
    const out = {
      sig: audioSig(), exportedAt: new Date().toISOString(),
      count: changed.length,
      audioTimes: AUD.map(function (v) { return Math.round(v); }),
      changes: changed
    };
    const txt = JSON.stringify(out, null, 1);
    try {
      const blob = new Blob([txt], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "sanjo-sync-" + new Date().toISOString().slice(0, 10) + ".json";
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    } catch (e) {}
    if (syncInfo) syncInfo.textContent = changed.length + "마디 보정을 내려받았습니다";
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
    buildSections();
    setLoopInputs();
    buildAudioTimes();
    paintSyncInfo();
    curBar = 1;
    updateNow(1);
    Player.onBar((bar) => { if (mode === "synth") { curBar = bar; updateNow(bar); } });
    if (!data.notes || !data.notes.length) {
      const dock = document.getElementById("dock");
      if (dock) {
        ["btnPlay", "btnPause", "btnStop"].forEach(id => { const b = document.getElementById(id); if (b) b.style.display = "none"; });
        const hint = document.getElementById("hint");
        if (hint) hint.textContent = "스캔 악보 — 마디 이동·구간 반복·메트로놈만 됩니다";
      }
    }
    try { await Player.load(); } catch (e) { console.warn(e); }
    $$(".page img").forEach(function (im) {
      if (im.complete) return;
      im.addEventListener("load", function () { if (follow && isPlaying()) scrollToBar(curBar, true); }, { once: true });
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
        d.title = b.n === 1 ? "다스름" : b.n + "마디";
        d.addEventListener("click", () => onBarClick(b.n));
        holder.appendChild(d);
        BAR_ELEMS.set(b.n, d);
      });
    });
    paintLoopMarks();
  }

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
          const m = measuresNear(s.ms) || mOf(1);
          seekBar(m.n);
          if (mode === "synth") { Player.seek(s.ms); if (Player.playing) Player.start(s.ms); }
        });
        chipBox.appendChild(b);
      });
    }
    const sel = $("#secAll");
    if (sel) {
      sel.innerHTML = "";
      (data.sections || []).forEach(function (s, i) {
        const o = document.createElement("option");
        o.value = String(s.bar || 1);
        o.textContent = (s.measure || "") + " · " + s.text.replace(/^[0-9]+\.\s*/, "");
        sel.appendChild(o);
      });
      sel.addEventListener("change", function () {
        const n = Math.max(1, Math.min(MAXBAR, Number(sel.value) || 1));
        seekBar(n);
        if (mode === "synth") { const m = mOf(n); if (m) { Player.seek(m.start); if (Player.playing) Player.start(m.start); } }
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

  // ----- wiring -----
  btnPlay.addEventListener("click", play);
  btnPause.addEventListener("click", pause);
  btnStop.addEventListener("click", () => { stop(); });

  tempo.addEventListener("input", () => {
    rate = Number(tempo.value) / 100;
    tempoOut.textContent = tempoLabel(Number(tempo.value), curBar);
    if (mode === "real") { if (realAudio) realAudio.playbackRate = rate; }
    else Player.setRate(rate);
  });

  btnMetro.addEventListener("click", () => {
    if (mode === "real") return;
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
    if (loopOn && Player.playing && mode === "synth") loopWatch();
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

  if (srcSynth) srcSynth.addEventListener("click", () => setMode("synth"));
  if (srcReal) srcReal.addEventListener("click", () => setMode("real"));
  if (btnSyncHere) btnSyncHere.addEventListener("click", syncHere);
  if (btnSyncClear) btnSyncClear.addEventListener("click", syncClear);
  if (btnSyncExport) btnSyncExport.addEventListener("click", syncExport);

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
  setInterval(() => { follow = Date.now() - userScrollAt > 2600; }, 900);
  setInterval(() => { if (isPlaying()) paintSection(); }, 800);

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });
})();
