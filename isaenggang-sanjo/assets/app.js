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
  let smoothOn = true;             // 부드러운 연속 스크롤(기본 켜짐)

  // ---------- 소리 모드 ----------
  let mode = "synth";              // "synth" | "real"
  let AUD = [];                    // 마디번호-1 → 음원 시작(ms)
  let realPlaying = false;
  let pendingSeek = null;
  let realReady = false;
  const SYNC_BASE = "sanjo.realsync.v1";

  // ---------- 음높이(피치) ----------
  let pitchSemis = 0;              // -2.0 ~ +2.0 반음
  let audioCtx = null;             // 실제 음원을 감싸는 오디오 그래프
  let mediaSrc = null;
  let shiftNode = null;            // AudioWorklet 또는 ScriptProcessor
  let shiftKind = "";              // "worklet" | "script" | ""
  let graphTried = false;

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
  const btnTempoReset = $("#btnTempoReset");
  const pitch = $("#pitch");
  const pitchOut = $("#pitchOut");
  const btnPitchReset = $("#btnPitchReset");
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
  const btnFsPlay = $("#fsPlay");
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
    requestAnimationFrame(() => requestAnimationFrame(() => { geomDirty = true; recenter(curBar, true); }));
  }

  function exitFullscreen() {
    if (!isFullscreen()) return;
    if (window.ScreenWake) window.ScreenWake.hold("fs", false);
    bodyEl.classList.remove("fs-score");
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    try {
      if (document.fullscreenElement && document.exitFullscreen) { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); }
      else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
    } catch (e) {}
    requestAnimationFrame(() => { geomDirty = true; recenter(curBar, true); });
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

  // 전체화면 플로팅 버튼을 일반 화면의 재생 상태와 맞춘다
  function syncFsPlay() {
    if (!btnFsPlay) return;
    const on = isPlaying();
    btnFsPlay.textContent = on ? "⏸ 정지" : "▶ 스크롤 시작";
    btnFsPlay.setAttribute("aria-pressed", on ? "true" : "false");
    btnFsPlay.setAttribute("aria-label", on ? "재생·스크롤 정지" : "재생·스크롤 시작");
    btnFsPlay.classList.toggle("on", on);
  }
  if (btnFsPlay) btnFsPlay.addEventListener("click", function () {
    if (isPlaying()) pause(); else play();
  });

  // ----- 음높이(피치) -----
  function pitchRatio() { return Math.round(Math.pow(2, pitchSemis / 12) * 1e5) / 1e5; }
  function pitchLabel(v) {
    if (!v) return "0.0 반음";
    return (v > 0 ? "+" : "") + v.toFixed(1) + " 반음";
  }

  function applyShiftRatio() {
    const r = pitchRatio();
    if (shiftKind === "worklet" && shiftNode) {
      try { shiftNode.port.postMessage({ ratio: r }); } catch (e) {}
    } else if (shiftKind === "script" && shiftNode && shiftNode.core) {
      try { shiftNode.core.setRatio(r); } catch (e) {}
    }
  }

  function resetShift() {
    if (shiftKind === "worklet" && shiftNode) {
      try { shiftNode.port.postMessage({ reset: true }); } catch (e) {}
    } else if (shiftKind === "script" && shiftNode && shiftNode.core) {
      try { shiftNode.core.reset(shiftNode.core.aTarget); } catch (e) {}
    }
  }

  // 실제 음원을 오디오 그래프로 감싸고 음높이 시프터를 끼운다(한 번만)
  async function ensureAudioGraph() {
    if (graphTried) return audioCtx;
    graphTried = true;
    if (!realAudio) return null;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { if (srcHint) srcHint.textContent = "이 브라우저는 음높이 조절을 지원하지 않습니다"; return null; }
    try {
      audioCtx = new AC();
      mediaSrc = audioCtx.createMediaElementSource(realAudio);
    } catch (e) {
      audioCtx = null; mediaSrc = null; shiftFail(); return null;
    }
    try {
      await audioCtx.audioWorklet.addModule("assets/pitchshift.js?v=1");
      shiftNode = new AudioWorkletNode(audioCtx, "pitch-shift", {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
        processorOptions: { frame: 1024 }
      });
      shiftKind = "worklet";
    } catch (e) {
      try {
        shiftNode = window.PitchShift.createFallback(audioCtx, pitchRatio(), 4096);
        shiftKind = "script";
      } catch (e2) { shiftNode = null; shiftKind = ""; }
    }
    if (shiftNode) {
      mediaSrc.connect(shiftNode);
      shiftNode.connect(audioCtx.destination);
    } else {
      mediaSrc.connect(audioCtx.destination);
      shiftFail();
    }
    applyShiftRatio();
    return audioCtx;
  }

  function shiftFail() {
    if (pitch) { pitch.disabled = true; }
    if (btnPitchReset) btnPitchReset.disabled = true;
    if (srcHint) srcHint.textContent = "음높이 조절을 켜지 못했습니다(원음 그대로 재생)";
  }

  async function resumeAudio() {
    const ctx = await ensureAudioGraph();
    if (!ctx) return;
    if (ctx.state === "suspended") { try { await ctx.resume(); } catch (e) {} }
  }

  function setPitch(v, quiet) {
    v = Math.max(-2, Math.min(2, Math.round(Number(v) * 10) / 10));
    pitchSemis = v;
    if (pitch && !quiet) pitch.value = String(v);
    if (pitchOut) pitchOut.textContent = pitchLabel(v);
    if (btnPitchReset) btnPitchReset.disabled = (v === 0);
    Player.setPitchCents(v * 100);
    applyShiftRatio();
  }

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

  // 음높이 시프터가 미는 만큼(약 31ms)을 빼고 '지금 들리는 위치'를 돌려준다
  function heardMs() {
    const lat = shiftNode ? Math.round(31 * rate) : 0;
    return Math.max(0, (realAudio.currentTime || 0) * 1000 - lat);
  }

  function realTick() {
    if (!realPlaying || mode !== "real") return;
    const t = heardMs();
    const bar = audioBarAt(t);
    if (bar !== curBar) { curBar = bar; updateNow(bar); }
    if (loopOn && t >= audioEndOfBar(Number(loopB.value)) - 10) {
      const a = Number(loopA.value);
      setRealTime(AUD[a - 1] || 0);
      resetShift();
      curBar = a;
      updateNow(a);
      if (smoothOn) snapScroll(a);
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
    // 속도는 요소가 맡고 음높이는 보존한다 — 피치 슬라이더와 서로 간섭하지 않는다
    try {
      if ("preservesPitch" in realAudio) realAudio.preservesPitch = true;
      else if ("webkitPreservesPitch" in realAudio) realAudio.webkitPreservesPitch = true;
    } catch (e) {}
    realAudio.playbackRate = rate;
    const p = realAudio.play();
    if (p && p.catch) p.catch(function () { realPause(); });
    if (p && p.then) p.then(function () { realPlaying = true; }, function () { realPause(); });
    realPlaying = true;
    btnPlay.textContent = "재생 중";
    btnPlay.disabled = true;
    btnPause.disabled = false;
    startFollow();
    requestAnimationFrame(realTick);
    syncFsPlay();
    // 실제 음원을 들으며 연주하는 동안 화면이 꺼지지 않게
    if (window.ScreenWake) window.ScreenWake.hold("audio", true);
  }
  function realPause() {
    if (!realAudio) return;
    try { realAudio.pause(); } catch (e) {}
    realPlaying = false;
    btnPlay.textContent = "재생";
    btnPlay.disabled = false;
    btnPause.disabled = true;
    stopFollow();
    syncFsPlay();
    if (window.ScreenWake) window.ScreenWake.hold("audio", false);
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
    if (mode === "real") resumeAudio();
    // 바꾸기 전에 맞춰 둔 속도를 새 소리에도 그대로 적용한다
    if (mode === "synth") Player.setRate(rate);
    else if (realAudio) realAudio.playbackRate = rate;
    syncFsPlay();
    if (realAudio && realAudio.readyState >= 1) realReady = true;
    if (srcHint) srcHint.textContent = mode === "real" ? (realReady ? "" : "음원 불러오는 중…") : "";
    refreshTempoLabel(curBar);
    updateNow(curBar);
    if (smoothOn) { geomDirty = true; snapScroll(curBar); }
  }

  // ----- 재생 조작 -----
  async function play() {
    if (mode === "real") { await resumeAudio(); return realPlay(); }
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
    if (mode === "real") return realPause();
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
    if (mode === "real") {
      setRealTime(AUD[0] || 0);
    } else {
      Player.seek(0);
      Player.state.pos = 0;
    }
    curBar = 1;
    updateNow(1);
    recenter(1, true);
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
          curBar = a;
          updateNow(a);
          if (smoothOn) snapScroll(a);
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
    if (mode === "real") { setRealTime(AUD[n - 1] || 0); resetShift(); }
    else { const m = mOf(n); if (m) Player.seek(m.start); }
    updateNow(n);
    recenter(n, true);
    if (isPlaying()) startFollow();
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

  // ----- 따라가는 화면: 부드러운 연속 스크롤 -----
  // 마디·단이 바뀔 때 화면이 툭 튀지 않도록, 지금 줄과 다음 줄 사이를 재생 시각으로
  // 나눠(requestAnimationFrame 마다 조금씩) 이어서 올린다. 마디 하이라이트는 그대로.
  const SMOOTH_KEY = "sanjo.smooth.v1";
  let SYS = [];                    // 단(줄) 목록 — 첫 마디 · 쪽 · 쪽 안에서의 위쪽 비율
  let sysOfBar = new Map();        // 마디번호 → 단 index
  let geomDirty = true;
  let smoothY = null;              // 부드럽게 움직이는 스크롤 위치(소수 그대로)
  let followRaf = 0;
  let expectedScroll = 0;          // 우리가 마지막으로 옮긴 위치(사용자가 직접 민 것과 구별)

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

  // 악보가 보이는 띰(메모리 헤더와 도크 사이) — 이 안에 지금 줄이 늘 있어야 한다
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

  // 화면 폭·전체화면·이미지 배치가 바뀌면 각 단이 문서 어디에 있는지 다시 잰다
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
    // 지금 연주하는 줄은 늘 화면 세로 가운데(가시 영역의 47%) 부근에 둔다.
    // 한 줄을 연주하는 동안 화면은 다음 줄까지의 높이(step)만큼 위로 올라가므로,
    // 줄이 놓일 자리(focal)는 47% 지점에 step의 절반을 더한 곳 — 올라가는 동안
    // 중심을 기준으로 위아래로 반씩 움직여, 줄 위로도 아래로도 악보가 넉넉히 남는다.
    // (예전에는 band.top + step 으로 두어 연주하는 줄이 화면 맨 위 가장자리에 붙었다)
    const band = bandRect();
    const bandH = Math.max(1, band.bottom - band.top);
    const centerY = band.top + bandH * 0.47;
    SYS.forEach(function (s, i) {
      const next = SYS[i + 1];
      const step = next ? Math.max(0, next.top - s.top) : 0;
      const h = lineHeightOf(s.bar);
      let f = centerY + step / 2;
      const hi = band.bottom - Math.max(h, step);   // 줄 아래로 다음 줄이 보일 자리를 남긴다
      if (f > hi) f = hi;
      if (f < band.top) f = band.top;
      s.focal = f;
    });
    // 단이 바뀔 때 목표가 정확히 이어지도록, 각 단에서 "줄을 focal에 둔 스크롤 위치"를 미리 잡아 둔다
    SYS.forEach(function (s) { s.anchor = s.top - s.focal; });
    geomDirty = false;
  }

  function systemStart(i) {
    const s = SYS[i];
    if (!s) return 0;
    if (mode === "real") return Number(AUD[s.bar - 1]) || 0;
    const m = mOf(s.bar);
    return m ? m.start : 0;
  }

  function currentTimeMs() {
    if (mode === "real") return heardMs();
    return Player.now();
  }

  // 지금 시각에 있어야 할 스크롤 위치 — 단 시작(t0,y0)과 다음 단 시작(t1,y1) 사이를 선형으로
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
    // 한참(화면 2장 넘게) 벗어나 있으면 끌지 말고 그 자리로 — 길게 미끄러지는 화면을 막는다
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

  // 마디를 누르거나 처음으로 돌아갈 때는 그 자리로 곧장 (부드럽게 따라가는 중이어도 어긋나지 않게)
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
    const b = document.getElementById("btnSmooth");
    if (!b) return;
    b.classList.toggle("on", smoothOn);
    b.setAttribute("aria-pressed", String(smoothOn));
    b.title = smoothOn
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

  // ----- 싱크 보정 -----
  function syncHere() {
    if (mode !== "real" || !realAudio) return;
    const n = Math.max(1, curBar);
    const now = heardMs();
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
    buildSystemList();
    buildSections();
    setLoopInputs();
    buildAudioTimes();
    paintSyncInfo();
    curBar = 1;
    updateNow(1);
    Player.onBar((bar) => { if (mode === "synth") { curBar = bar; updateNow(bar); } });
    if (pitch) pitch.value = "0";
    setPitch(0, true);
    // 속도를 바꿔도 음높이가 따라가지 않도록(브라우저 기본값이지만 명시해 둔다)
    try {
      if ("preservesPitch" in realAudio) realAudio.preservesPitch = true;
      else if ("webkitPreservesPitch" in realAudio) realAudio.webkitPreservesPitch = true;
    } catch (e) {}
    if (btnTempoReset) btnTempoReset.disabled = (Number(tempo.value) === 100);
    refreshTempoLabel(1);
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
      im.addEventListener("load", function () { geomDirty = true; if (follow && isPlaying()) recenter(curBar, true); }, { once: true });
    });
    try { if (localStorage.getItem(SMOOTH_KEY) === "0") smoothOn = false; } catch (e) {}
    paintSmooth();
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
    if (btnTempoReset) btnTempoReset.disabled = (Number(tempo.value) === 100);
    if (mode === "real") { if (realAudio) realAudio.playbackRate = rate; }
    else Player.setRate(rate);
  });

  if (btnTempoReset) btnTempoReset.addEventListener("click", () => {
    tempo.value = "100";
    tempo.dispatchEvent(new Event("input"));
  });

  if (pitch) pitch.addEventListener("input", () => {
    setPitch(Number(pitch.value), true);
    if (mode === "real" && !realPlaying) resumeAudio();
  });

  if (btnPitchReset) btnPitchReset.addEventListener("click", () => setPitch(0));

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

  const btnSmooth = document.getElementById("btnSmooth");
  if (btnSmooth) btnSmooth.addEventListener("click", () => setSmooth(!smoothOn));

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
  // 스크롤바를 끌거나 키보드로 움직여도 사용자가 본 것으로 친다(우리가 옮긴 값과 다르면)
  document.addEventListener("scroll", function (e) {
    const t = e.target;
    // 지금 실제로 스크롤되는 곳(전체화면이면 악보 상자, 아니면 문서)의 사건만 사용자가 민 것으로 본다.
    // 전체화면을 여닫는 순간 문서 쪽 스크롤 사건이 섞여 들어와 따라가기가 2.6초 멈추던 것을 막는다.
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
  setInterval(() => { if (isPlaying()) paintSection(); }, 800);

  let resizeTimer = null;
  function onGeometryChange() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      geomDirty = true;
      // 창을 바꾸면 우리가 다시 자리를 잡는 과정에서 scroll 사건이 따라 붙는다 —
      // 그것을 '사용자가 민 것'으로 오해해 따라가기가 2.6초 멈추지 않게 지운다
      userScrollAt = 0;
      follow = true;
      if (isPlaying()) { smoothY = null; if (smoothOn) startFollow(); }
      else recenter(curBar, true);
    }, 180);
  }
  window.addEventListener("resize", onGeometryChange, { passive: true });
  window.addEventListener("orientationchange", onGeometryChange, { passive: true });

  function hideHint() { setTimeout(() => { const h = $("#hint"); if (h) h.style.opacity = "0.55"; }, 9000); }

  // 주소 끝에 #debug 를 붙였을 때만: 오디오 그래프를 들여다보는 창(검증용)
  if (location.hash.indexOf("debug") >= 0) {
    window.__sanjo = {
      info: function () {
        return {
          mode: mode, shiftKind: shiftKind, pitchSemis: pitchSemis, rate: rate,
          ctxState: audioCtx ? audioCtx.state : null,
          sampleRate: audioCtx ? audioCtx.sampleRate : null,
          preservesPitch: realAudio ? realAudio.preservesPitch : null,
          playbackRate: realAudio ? realAudio.playbackRate : null,
          mediaTime: realAudio ? realAudio.currentTime : null,
          curBar: curBar, realPlaying: realPlaying,
          underruns: shiftNode && shiftNode.core ? shiftNode.core.underruns : null
        };
      },
      tap: function () {          // 시프터를 지나간 실제 소리에 분석기를 붙인다
        if (!audioCtx || !shiftNode) return null;
        if (!window.__sanjoAn) {
          var an = audioCtx.createAnalyser();
          an.fftSize = 8192;
          an.smoothingTimeConstant = 0;
          shiftNode.connect(an);
          window.__sanjoAn = an;
        }
        return window.__sanjoAn;
      },
      node: function () { return shiftNode; }
    };
  }

  boot().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML("afterbegin", '<p style="padding:12px;color:#a33">악보 데이터를 불러오지 못했습니다.</p>');
  });
})();
