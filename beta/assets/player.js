/* 창작음악(베타) 공통 전자음 연주 엔진 — isaenggang-sanjo/assets/player.js 와 같은 피아노 샘플 엔진(경로만 beta/assets/piano/)
   Salamander 피아노 샘플(A3~C6)을 재생 속도로 늘려 전 음역을 덮는다.
   점수 시간(ms)은 각 곡의 인쇄 템포로 계산해 두었고(front matter 의 __BPM__),
   속도 슬라이더 값 rate(0.5~1.5)를 곱해 재생한다. */
window.Player = (function () {
  const SAMPLES = { 57: "A3", 60: "C4", 63: "Ds4", 66: "Fs4", 69: "A4", 72: "C5", 75: "Ds5", 78: "Fs5", 81: "A5", 84: "C6" };
  const BASE = Object.keys(SAMPLES).map(Number).sort((a, b) => a - b);

  const S = {
    ctx: null,
    master: null,
    metroGain: null,
    buffers: {},
    ready: false,
    playing: false,
    pos: 0,          // score ms
    t0: 0,           // ctx time at pos
    rate: 1,         // 속도 배율(1.00×)
    cents: 0,        // 음높이 보정(센트, -200~+200)
    nextIdx: 0,
    active: [],
    notes: [],
    beats: [],
    total: 0,
    metroOn: true,
    metroVol: 0.55,
    timer: null,
    onBar: null,
    onBeat: null
  };

  function baseFor(midi) {
    let b = BASE[0];
    for (const x of BASE) if (x <= midi) b = x;
    return b;
  }

  function ensureCtx() {
    if (S.ctx) return S.ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    S.ctx = new AC();
    S.master = S.ctx.createGain();
    S.master.gain.value = 0.85;
    S.master.connect(S.ctx.destination);
    S.metroGain = S.ctx.createGain();
    S.metroGain.gain.value = S.metroVol;
    S.metroGain.connect(S.ctx.destination);
    return S.ctx;
  }

  async function load() {
    const ctx = ensureCtx();
    const jobs = Object.entries(SAMPLES).map(async ([midi, name]) => {
      const res = await fetch((window.BETA_PIANO_BASE || "../assets/piano/") + name + ".mp3");
      const buf = await res.arrayBuffer();
      const audio = await ctx.decodeAudioData(buf);
      S.buffers[Number(midi)] = audio;
    });
    await Promise.all(jobs);
    S.ready = true;
  }

  function setScore(data) {
    S.notes = data.notes;      // [t, d, m, bar, graces]
    S.total = data.totalMs;
    S.bars = (data.measures || []).map(m => [m.start, m.n]);   // 마디 시작 시각(음이 없는 마디 포함)
    S.beats = [];
    data.measures.forEach(m => (m.beat || []).forEach(b => S.beats.push([b.t, b.a, m.n])));
    S.beats.sort((a, b) => a[0] - b[0]);
  }

  function now() {
    if (!S.playing) return S.pos;
    return S.pos + (S.ctx.currentTime - S.t0) * 1000 * S.rate;
  }

  function stopActive() {
    S.active.forEach(n => { try { n.stop(); } catch (e) {} });
    S.active = [];
  }

  function ping(when, accent) {
    const ctx = S.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = accent === 2 ? "triangle" : "sine";
    o.frequency.value = accent === 2 ? 1568 : accent === 1 ? 1245 : 990;
    const peak = accent === 2 ? 0.55 : accent === 1 ? 0.34 : 0.22;
    const len = accent === 2 ? 0.055 : 0.04;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(peak, when + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, when + len);
    o.connect(g).connect(S.metroGain);
    o.start(when);
    o.stop(when + len + 0.02);
  }

  function playNote(midi, when, durSec, vel) {
    const base = baseFor(midi);
    const buf = S.buffers[base];
    if (!buf) return;
    const src = S.ctx.createBufferSource();
    src.buffer = buf;
    // 음높이 슬라이더(센트)도 그대로 반영한다
    src.playbackRate.value = Math.pow(2, (midi - base) / 12 + S.cents / 1200);
    const g = S.ctx.createGain();
    const v = (vel == null ? 0.8 : vel);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(v, when + 0.012);
    g.gain.exponentialRampToValueAtTime(Math.max(0.02, v * 0.55), when + Math.min(1.2, durSec * 0.75));
    g.gain.exponentialRampToValueAtTime(0.0001, when + durSec + 0.18);
    src.connect(g).connect(S.master);
    src.start(when);
    src.stop(when + durSec + 0.25);
    S.active.push(src);
    src.onended = () => { S.active = S.active.filter(x => x !== src); };
  }

  // 크롬은 백그라운드 탭의 setInterval을 1000ms로 늦춘다. 그 간격보다 넉넉히 앞서
  // 스케줄해야 들으며 화면을 끄거나 다른 앱으로 옮겨도 음이 빠지지 않는다.
  const LOOKAHEAD = 1.5;  // seconds of ctx time

  function schedule() {
    if (!S.playing || !S.ready) return;
    const ctx = S.ctx;
    const horizon = ctx.currentTime + LOOKAHEAD;
    const cur = now();

    // notes
    while (S.nextIdx < S.notes.length) {
      const n = S.notes[S.nextIdx];
      const t = n[0];
      const when0 = S.t0 + (t - S.pos) / 1000 / S.rate;
      if (when0 > horizon) break;
      // 늦은 음도 버리지 않는다 — 이미 지난 시각이면 지금 바로 울려 선율을 지킨다.
      // (스톨로 밀린 구간은 조금 늦게 몰아 울리지만, 음이 통째로 사라지지는 않는다)
      const when = Math.max(ctx.currentTime + 0.005, when0);
      let durSec = Math.max(0.05, (n[1] / 1000) / S.rate);
      // 장식음은 본음 바로 앞에 짧게 선타격하고, 본음은 박자 정각에 울린다
      const gs = n[4] || [];
      if (gs.length) {
        // 장식음은 본음 바로 앞에서 끝나야 한다. 간격·길이를 템포·속도에 비례해
        // 좁히고(고정 75ms·180ms 는 3~4음 장식음이 앞 음을 덮었다),
        // 마지막 장식음이 본음 시작 전에 끝나도록 자른다.
        const gap = Math.min(0.09, 0.16 / Math.max(0.5, S.rate));
        const gdur = Math.min(0.075, gap * 0.85);
        gs.forEach((gm, k) => {
          const off = (gs.length - k) * gap;
          const t0 = Math.max(ctx.currentTime + 0.005, when - off);
          const len = Math.max(0.035, Math.min(gdur, when - t0));
          playNote(gm, t0, len, 0.45);
        });
      }
      // 다음 음이 같은 음높이면 텅잉이 들리도록 살짝 끊고,
      // 다음 음에 장식음이 있으면 그 장식음이 시작되기 전에 끝낸다(겹침·이중 지연 방지).
      const nx = S.notes[S.nextIdx + 1];
      if (nx) {
        const nxWhen = S.t0 + (nx[0] - S.pos) / 1000 / S.rate;
        const g2 = nx[4] || [];
        const gapN = Math.min(0.09, 0.16 / Math.max(0.5, S.rate));
        const endLimit = g2.length ? nxWhen - g2.length * gapN : nxWhen;
        if (nx[2] === n[2] && nxWhen <= when + durSec + 0.002) {
          durSec = Math.max(0.04, Math.min(durSec, endLimit - when) - 0.03 / S.rate);
        } else if (g2.length && endLimit > when) {
          durSec = Math.min(durSec, Math.max(0.04, endLimit - when - 0.01));
        }
      }
      playNote(n[2], when, durSec, 0.8);
      S.nextIdx++;
    }

    // metronome
    if (S.metroOn && S._bi < S.beats.length) {
      while (S._bi < S.beats.length) {
        const b = S.beats[S._bi];
        if (b[0] < cur - 30) { S._bi++; continue; }
        const when = S.t0 + (b[0] - S.pos) / 1000 / S.rate;
        if (when > horizon) break;
        ping(Math.max(ctx.currentTime + 0.005, when), b[1]);
        S._bi++;
      }
    }
  }

  function tick() {
    schedule();
    if (S.onBar) {
      const t = now();
      // 음이 없는 마디(쉼표 마디)도 넘어가도록 마디 시작 시각 기준으로 판정한다
      let bar = 1;
      const bs = S.bars || [];
      for (let i = 0; i < bs.length; i++) { if (bs[i][0] <= t + 1) bar = bs[i][1]; else break; }
      if (bar !== S._bar) { S._bar = bar; S.onBar(bar); }
    }
  }

  async function start(scoreMs) {
    ensureCtx();
    if (S.ctx.state === "suspended") await S.ctx.resume();
    if (!S.ready) await load();
    S.pos = Math.max(0, scoreMs || 0);
    // 가장 이른 장식음(본음 150ms 전)도 클램프 없이 제 순서대로 울리도록 0.25초 뒤에 시작한다
    S.t0 = S.ctx.currentTime + 0.25;
    S.playing = true;
    S.nextIdx = 0;
    S._bi = 0;
    S._bar = -1;
    while (S.nextIdx < S.notes.length && S.notes[S.nextIdx][0] < S.pos - 1) S.nextIdx++;
    while (S._bi < S.beats.length && S.beats[S._bi][0] < S.pos - 1) S._bi++;
    stopActive();
    if (S.timer) clearInterval(S.timer);
    S.timer = setInterval(tick, 25);
    tick();
    // 연주 중에는 화면이 꺼지지 않게 (Screen Wake Lock)
    if (window.ScreenWake) window.ScreenWake.hold("play", true);
  }

  function pause() {
    S.pos = now();
    S.playing = false;
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
    stopActive();
    if (window.ScreenWake) window.ScreenWake.hold("play", false);
  }

  function seek(scoreMs) {
    const wasPlaying = S.playing;
    if (S.playing) pause();
    S.pos = Math.max(0, Math.min(S.total, scoreMs));
    if (wasPlaying) start(S.pos);
  }

  function setRate(r) {
    const wasPlaying = S.playing;
    const at = now();
    S.rate = r;
    if (wasPlaying) { pause(); S.pos = at; start(at); }
  }

  function setMetro(on) { S.metroOn = on; }
  function setMetroVol(v) { S.metroVol = v; if (S.metroGain) S.metroGain.gain.value = v; }
  // 전자음 전체의 음높이를 센트 단위로 옮긴다(피치 슬라이더 연동)
  function setPitchCents(c) { S.cents = Number(c) || 0; }

  async function audition(midi) {
    ensureCtx();
    if (S.ctx.state === "suspended") await S.ctx.resume();
    if (!S.ready) await load();
    playNote(midi, S.ctx.currentTime + 0.02, 1.1, 0.7);
  }

  function onBar(fn) { S.onBar = fn; }

  return { start, pause, seek, now, setScore, setRate, setMetro, setMetroVol, setPitchCents, audition, onBar, load,
           state: S, get ready() { return S.ready; }, get playing() { return S.playing; } };
})();
