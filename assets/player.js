/* 대금 초견 라운지 · 연주 도구
   - 서양 전자 메트로놈 (마디 첫 박 강박 · 첫 마디 예비박)
   - Salamander Grand Piano 실제 녹음 샘플 가이드 멜로디 + 지금 연주 중인 마디 배경 하이라이트
   - 마이크 실시간 음정 체크 (자기상관 피치 검출) + 종료 후 점수·코멘트
   - A–B 마디 구간 반복, 집중 연습(30초 초견 읽기), 조율 기준음(440~450Hz)
   피아노 음원: Salamander Grand Piano (Alexander Holm, CC BY 3.0) */
window.LoungePlayer = (function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = (s) => {
    s = Math.max(0, Math.round(s));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  const D = {};                       // DOM
  const S = {
    piece: null, tl: null, reqNo: null,
    events: [], evIdx: 0,
    playing: false, mode: 'both', speed: 1,
    anchorCtx: 0, anchorPos: 0, pos: 0,
    ab: { a: null, b: null, on: false },
    sel: 0,                            // 현재(정지 시) 선택 마디 index
    lastBar: -1,
    cursorOn: false,                   // 정지·최초 진입에는 마디 표시를 두지 않는다
    cursorEnabled: true,               // 도구 모음의 '마디 표시' 버튼 (localStorage dg_cursor, 기본 ON)
    focus: false, timerId: 0, rafId: 0,
    countdown: 0, countdownId: 0,
    a4: 442,
    breathOn: false, breaths: [], hardSpots: [],
    mic: { on: false, stream: null, analyser: null, buf: null },
    session: null,
    result: null,
    geo: { left: 0, top: 0, w: 0, h: 0 }
  };

  /* ============================================================ 피아노 음원 */
  const SAMPLES = [57, 60, 63, 66, 69, 72, 75, 78, 81, 84];   // A3 C4 D#4 F#4 A4 C5 D#5 F#5 A5 C6
  const NAMES = { 57: 'A3', 60: 'C4', 63: 'Ds4', 66: 'Fs4', 69: 'A4',
                  72: 'C5', 75: 'Ds5', 78: 'Fs5', 81: 'A5', 84: 'C6' };
  const Sound = {
    ctx: null, master: null, bus: null, pianoBus: null, clickBus: null,
    buffers: {}, ready: false, loading: null,
    sources: new Set(),
    init() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.85;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    },
    // 재생 한 번에 버스 하나를 새로 만들고, 그 안에서 피아노·메트로놈을 따로 통과시킨다.
    // 모드 전환은 이 두 게인의 세기만 바꾸므로 울리던 소리를 자르지 않는다.
    newBus() {
      if (this.bus) { try { this.bus.disconnect(); } catch (e) {} }
      this.bus = this.ctx.createGain();
      this.pianoBus = this.ctx.createGain();
      this.clickBus = this.ctx.createGain();
      this.pianoBus.gain.value = S.mode === 'metro' ? 0 : 1;
      this.clickBus.gain.value = S.mode === 'piano' ? 0 : 1;
      this.pianoBus.connect(this.bus);
      this.clickBus.connect(this.bus);
      this.bus.connect(this.master);
    },
    // 재생 중 모드를 바꿀 때: 꺼진 쪽 소리는 짧게 줄이고, 켠 쪽은 바로 들리게
    setModeGains(mode) {
      const c = this.ctx;
      if (!c || !this.pianoBus) return;
      const now = c.currentTime;
      const ramp = (g, v) => {
        try {
          g.gain.cancelScheduledValues(now);
          g.gain.setValueAtTime(g.gain.value, now);
          g.gain.linearRampToValueAtTime(v, now + 0.12);
        } catch (e) { g.gain.value = v; }
      };
      ramp(this.pianoBus, mode === 'metro' ? 0 : 1);
      ramp(this.clickBus, mode === 'piano' ? 0 : 1);
    },
    // 아직 울리지 않은(예약만 된) 소리를 취소한다. 배속·위치가 바뀔 때 쓴다.
    cutAfter(t) {
      for (const s of Array.from(this.sources)) {
        if ((s.__when || 0) > t) {
          try { s.stop(t); } catch (e) {}
          this.sources.delete(s);
        }
      }
    }, 
    load() {
      if (this.ready) return Promise.resolve(true);
      if (this.loading) return this.loading;
      if (!this.init()) return Promise.resolve(false);
      this.loading = Promise.all(SAMPLES.map((m) => new Promise((res) => {
        fetch('assets/piano/' + NAMES[m] + '.mp3')
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
          .then((buf) => new Promise((ok, no) => this.ctx.decodeAudioData(buf, ok, no)))
          .then((audio) => { this.buffers[m] = audio; res(true); })
          .catch(() => res(false));
      }))).then((r) => {
        this.ready = r.some(Boolean);
        this.loading = null;
        return this.ready;
      });
      return this.loading;
    },
    nearest(midi) {
      let best = SAMPLES[0];
      for (const s of SAMPLES) if (Math.abs(s - midi) < Math.abs(best - midi)) best = s;
      return best;
    },
    note(midi, when, dur, vel) {
      const ctx = this.ctx;
      const s = this.nearest(midi);
      const buf = this.buffers[s];
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      // 샘플은 440Hz 기준 녹음 — 조율 기준음(S.a4, 기본 442Hz)만큼 같이 올리고 내린다
      src.playbackRate.value = Math.pow(2, (midi - s) / 12) * (S.a4 / 440.0);
      const g = ctx.createGain();
      const peak = 0.30 * vel;
      const atk = 0.004, rel = 0.18;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + atk);
      const sustainEnd = Math.max(when + atk + 0.02, when + dur);
      g.gain.setValueAtTime(peak, sustainEnd - 0.04 > when + atk ? sustainEnd - 0.04 : when + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, sustainEnd + rel);
      src.connect(g).connect(this.pianoBus || this.bus || this.master);
      src.__when = when;
      src.start(when);
      src.stop(sustainEnd + rel + 0.05);
      this.sources.add(src);
      src.onended = () => this.sources.delete(src);
    },
    click(when, accent) {
      // accent: 2 = 마디 첫 박(1568Hz) · 1 = 복합박자 그룹 첫 박(1245Hz) · 0 = 약박(1046Hz)
      const lvl = accent === true ? 2 : (accent | 0);
      const ctx = this.ctx;
      const g = ctx.createGain();
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(lvl === 2 ? 1568 : lvl === 1 ? 1245 : 1046, when);
      const peak = lvl === 2 ? 0.34 : lvl === 1 ? 0.24 : 0.17;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(peak, when + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, when + (lvl === 2 ? 0.20 : lvl === 1 ? 0.15 : 0.10));
      o.connect(g).connect(this.clickBus || this.bus || this.master);
      o.__when = when;
      o.start(when);
      o.stop(when + (lvl === 2 ? 0.24 : 0.16));
      this.sources.add(o);
      o.onended = () => this.sources.delete(o);
      // 아주 짧은 타격감 (전자 메트로놈)
      const n = ctx.createBufferSource();
      const len = Math.floor(ctx.sampleRate * 0.012);
      if (!this._noise) {
        const nb = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = nb.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
        this._noise = nb;
      }
      n.buffer = this._noise;
      const ng = ctx.createGain();
      ng.gain.value = lvl === 2 ? 0.08 : lvl === 1 ? 0.065 : 0.05;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = lvl === 2 ? 2600 : lvl === 1 ? 2200 : 1900;
      n.connect(bp).connect(ng).connect(this.clickBus || this.bus || this.master);
      n.__when = when;
      n.start(when);
      this.sources.add(n);
      n.onended = () => this.sources.delete(n);
    },
    tone(freq, when, dur, vol) {
      const ctx = this.ctx;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(vol || 0.16, when + 0.03);
      g.gain.setValueAtTime(vol || 0.16, when + dur - 0.12);
      g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      o.connect(g).connect(this.master);
      o.__when = when;
      o.start(when);
      o.stop(when + dur + 0.02);
      this.sources.add(o);
      o.onended = () => this.sources.delete(o);
    },
    panic() {
      for (const s of Array.from(this.sources)) {
        try { s.stop(); } catch (e) { /* 이미 끝난 소리 */ }
      }
      this.sources.clear();
    }
  };

  /* ============================================================ 타임라인 */
  function noteName(midi) {
    const pc = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
    return pc[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }
  const hzOf = (midi, a4) => (a4 || S.a4) * Math.pow(2, (midi - 69) / 12);

  function loadTimeline(no) {
    if (S.tl && S.tl.no === no) return Promise.resolve(S.tl);
    if (S.reqNo === no && S.req) return S.req;
    S.reqNo = no;
    S.req = fetch('data/tl/' + String(no).padStart(3, '0') + '.json?v=23')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .catch(() => {
        // 실패한 약속을 캐시에 남기면 다시 눌러도 같은 실패만 돌려준다 → 지워서 재시도
        S.req = null; S.reqNo = null;
        return null;
      });
    return S.req;
  }

  // 마디 박의 강세: 2 마디 첫 박 · 1 복합박자(5/8·7/8·6/8·9/8·12/8) 그룹 첫 박 · 0 약박
  // 타임라인에 그 마디의 박 묶음(bar.g, 예 [2,3,2] · [2,2,2,3,3])이 있으면 그 그룹의 첫
  // 8분음표 자리마다 중강을 찍는다. bar.b 자체가 그룹 첫 자리들이라 위치는 이미 맞고,
  // 여기서는 강세만 정한다 (묶음이 모두 같은 크기인 2+2+2+2+2+2 도 그룹마다 중강).
  function barAccents(bar) {
    if (Array.isArray(bar.g) && bar.g.length) {
      return bar.b.map((_, i) => (i === 0 ? 2 : 1));
    }
    const endTick = bar.d * (bar.q / 60) * 12;      // 마디 길이(1/12쿼터 단위)
    const sizes = bar.b.map((o, i) => Math.round((i + 1 < bar.b.length ? bar.b[i + 1] : endTick) - o));
    const first = sizes[0] || 0;
    // 묶음이 고르지 않거나(3+2·3+2+2) 점4분음표 묶음(18)이면 복합박자로 본다
    const compound = sizes.some((s) => s !== first) || first === 18;
    return bar.b.map((_, i) => (i === 0 ? 2 : (compound ? 1 : 0)));
  }

  function buildEvents(tl) {
    const ev = [];
    const pushBar = (bar, offset) => {
      const acc = barAccents(bar);
      bar.b.forEach((off, i) => {
        ev.push({ t: bar.t + offset + (off / 12) * (60 / bar.q), k: 'c', s: acc[i] });
      });
    };
    const b0 = tl.bars[0];
    pushBar(b0, -b0.d);          // 예비박: 첫 마디 한 마디 앞에서 같은 박자로
    for (const bar of tl.bars) pushBar(bar, 0);
    for (const n of tl.notes) {
      ev.push({ t: n[0] / 1000, d: n[1] / 1000, midi: n[2], m: n[3], v: n[4], k: 'n' });
    }
    ev.sort((a, b) => a.t - b.t);
    return ev;
  }

  /* ---------------- 호흡 자리 · 난구간 ---------------- */
  // 보통 시가의 길이 — 쿼터음표 기준(32분 1/8 ~ 온음표 4)의 2분할·점음표·겹점음표.
  // 연음 판정 전에 이 값들을 먼저 걸러 낸다. 16분(0.25)·4분(1)·점8분(0.75)은
  // 1/6·2/3 같은 연음 비율과 겹쳐 보여서, 거르지 않으면 보통 음이 연음으로 잡힌다.
  const PLAIN_DURS = [1 / 8, 3 / 16, 1 / 4, 3 / 8, 7 / 16, 1 / 2, 3 / 4, 7 / 8,
    1, 3 / 2, 7 / 4, 2, 3, 7 / 2, 4, 6, 8];
  const isPlainDur = (d) => PLAIN_DURS.some((p) => Math.abs(d - p) < 0.005);

  // 한 음 길이가 잇단음표(3·5·6·7·9연음) 한 음인가 —
  // 반 박(0.5)·한 박(1)·점4분 한 박(1.5)·두 박(2)·세 박(3)을 3·5·6·7·9로 나눈 길이.
  // 보통 시가를 먼저 걸러 내므로 일반 2분할·4분할·점음표는 연음으로 세지 않는다.
  const TUPLET_N = [5, 6, 7, 9];
  const TUPLET_SPAN = [0.5, 1, 1.5, 2, 3];
  const isTupletDur = (d) => {
    if (!(d > 0) || isPlainDur(d)) return false;
    for (const n of TUPLET_N) {
      for (const span of TUPLET_SPAN) {
        const k = (d * n) / span;
        if (Math.abs(k - Math.round(k)) < 0.08
            && Math.round(k) >= 1 && Math.round(k) <= n - 1) return true;
      }
    }
    return false;
  };

  // 쉼(0.4초 이상)이 오는 마디를 숨 자리로 잡는다. 악보는 그대로 두고 표시만 얹는다.
  // 쉼이 드문 곡은 긴 음(1.5박 이상)이 끝나는 마디를 3마디 간격으로 보태 프레이즈 숨을 잡아 준다.
  function computeBreaths(tl) {
    const out = [];
    const notes = tl.notes.filter((n) => n[4] !== 1);
    for (let i = 0; i < notes.length - 1; i++) {
      const gap = (notes[i + 1][0] - notes[i][0] - notes[i][1]) / 1000;
      if (gap >= 0.4) out.push(notes[i][3]);
    }
    const last = notes[notes.length - 1];
    const endBar = tl.bars[tl.bars.length - 1];
    if (last && endBar.t + endBar.d - (last[0] / 1000 + last[1] / 1000) >= 0.4) out.push(last[3]);
    let marks = Array.from(new Set(out)).sort((a, b) => a - b);
    if (marks.length < 4) {
      const bars = tl.bars;
      const byBar = {};
      notes.forEach((n) => { byBar[n[3]] = n; });   // 그 마디의 마지막 본음
      const extra = [];
      let prev = -9;
      bars.forEach((b) => {
        const n = byBar[b.n];
        if (!n) return;
        const beats = n[1] * b.q / 60000;
        if (beats >= 1.5 && b.n - prev >= 3) { extra.push(b.n); prev = b.n; }
      });
      marks = Array.from(new Set(marks.concat(extra))).sort((a, b) => a - b);
    }
    // 너무 촘촘하면(쉼이 잦은 곡) 최소 2마디 간격으로 솎아 낸다
    const thin = [];
    marks.forEach((m) => { if (!thin.length || m - thin[thin.length - 1] >= 3) thin.push(m); });
    return thin.slice(0, 20);
  }

  // 잇단이 빽빽한 마디·불균등 박자·역취 마디를 묶어 '난구간'으로 만든다.
  function computeHardSpots(tl) {
    const bars = tl.bars;
    const tup = {}, hi = {}, irr = {};
    for (const n of tl.notes) {
      if (n[4] === 1) continue;
      const bi = n[3] - 1;
      const b = bars[Math.min(Math.max(bi, 0), bars.length - 1)];
      const d = n[1] * b.q / 60000;
      const ql = b.d * b.q / 60;
      if (isTupletDur(d)) tup[bi] = (tup[bi] || 0) + 1;
      if (Math.abs(ql - 2.5) < 0.05 || Math.abs(ql - 3.5) < 0.05) irr[bi] = 1;
      if (n[2] >= 84) hi[bi] = (hi[bi] || 0) + 1;
    }
    const marked = {};
    Object.keys(tup).forEach((k) => { if (tup[k] >= 3) marked[k] = 1; });   // 한 마디에 연음 3음 이상
    Object.keys(irr).forEach((k) => { marked[k] = 1; });
    Object.keys(hi).forEach((k) => { if (hi[k] >= 2) marked[k] = 1; });
    const nums = Object.keys(marked).map(Number).sort((a, b) => a - b);
    const ranges = [];
    nums.forEach((n) => {
      const prev = ranges[ranges.length - 1];
      if (prev && n <= prev.b + 1) prev.b = n;
      else ranges.push({ a: n, b: n });
    });
    const LABEL = { tup: '3·5·6·7·9연음', irr: '5/8·7/8 변박', hi: '역취' };
    ranges.forEach((r) => {
      let score = 0;
      const kinds = new Set();
      for (let i = r.a; i <= r.b; i++) {
        if (tup[i] >= 3) { kinds.add('tup'); score += Math.min(6, tup[i]); }
        if (irr[i]) { kinds.add('irr'); score += 6; }
        if (hi[i] >= 2) { kinds.add('hi'); score += 2; }
      }
      r.score = score;
      r.kinds = Array.from(kinds).sort();
      r.label = r.kinds.map((k) => LABEL[k]).join('·');
    });
    ranges.sort((x, y) => y.score - x.score);
    return ranges.slice(0, 4).sort((x, y) => x.a - y.a);
  }

  function barAt(t) {
    const bars = S.tl.bars;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bars[mid].t <= t) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /* ============================================================ 마디 표시·레이아웃 */
  function syncGeometry() {
    const img = D.img;
    if (!img || !img.naturalWidth) return;
    const left = img.offsetLeft, top = img.offsetTop;
    const w = img.clientWidth, h = img.clientHeight;
    S.geo = { left, top, w, h };
    D.layer.style.left = left + 'px';
    D.layer.style.top = top + 'px';
    D.layer.style.width = w + 'px';
    D.layer.style.height = h + 'px';
    drawCursor(S.pos, true);
    renderBreath();
  }

  // 숨 자리(𝄒) 표시 — 악보 PNG 는 그대로 두고 마디 오른쪽 위에 얹는다.
  function renderBreath() {
    const layer = D.breath;
    if (!layer || !S.tl || !S.geo.w) return;
    if (!S.breathOn) { layer.hidden = true; layer.innerHTML = ''; return; }
    layer.hidden = false;
    const w = S.geo.w, h = S.geo.h;
    layer.innerHTML = (S.breaths || []).map((no) => {
      const b = S.tl.bars[no - 1];
      if (!b) return '';
      const x = Math.min(w - 10, (b.x + b.w) * w - 9);
      const y = Math.max(2, b.y * h - 10);
      return `<span class="bmark" style="transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)" title="${no}마디 뒤 숨">𝄒</span>`;
    }).join('');
  }

  function setBreath(on, silent) {
    S.breathOn = !!on;
    try { localStorage.setItem('dg_breath', on ? '1' : '0'); } catch (e) {}
    if (D.breathBtn) {
      D.breathBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      D.breathBtn.classList.toggle('is-on', on);
      D.breathBtn.textContent = on ? '호흡 표시 켬' : '호흡 표시';
    }
    renderBreath();
    if (!silent) toast(on ? '숨 자리를 악보 위에 표시했습니다. (호흡 표시)' : '호흡 표시를 껐습니다.');
  }

  function renderHardChips() {
    const box = D.hardChips;
    if (!box) return;
    const spots = S.hardSpots || [];
    if (!spots.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = '<span class="hc-label">난구간</span>' + spots.map((s, i) => {
      const range = s.a === s.b ? `${s.a + 1}마디` : `${s.a + 1}–${s.b + 1}마디`;
      return `<button type="button" class="hc-chip" data-spot="${i}">${range} <i>${s.label}</i></button>`;
    }).join('');
  }

  function setABRange(a, b) {
    if (!S.tl) return;
    S.ab = { a: a, b: b, on: true };
    if (D.ab) {
      D.ab.classList.add('is-on');
      D.ab.setAttribute('aria-pressed', 'true');
      D.ab.textContent = `${a + 1}–${b + 1} 반복`;
    }
    seekMeasure(a);
    toast(`${a + 1}~${b + 1}마디를 A–B로 묶었습니다. ▶ 연주로 반복하세요.`);
  }

  function barBox(i) {
    const b = S.tl.bars[clamp(i, 0, S.tl.bars.length - 1)];
    return b;
  }

  // 마디 상자의 위아래 여백.
  // 오선 높이(h)의 1.4배까지 넉넉히 잡아 덧줄 음표(B♭3~C4·C6~F6)와 슬러·모르덴트·
  // 아티큘레이션이 테두리에 걸리지 않게 하고, 이웃 단과 겹치지 않도록
  // 단 사이 빈틈의 절반을 넘지 않게 제한한다.
  const PAD_RATIO = 1.4;
  function barPad(b) {
    const H = S.geo.h, want = b.h * H * PAD_RATIO;
    const syss = S.tl.systems, sys = syss[b.s];
    const upRoom = (b.s > 0 ? sys.y0 - syss[b.s - 1].y1 : sys.y0) * H / 2 - 1;
    const dnRoom = (b.s + 1 < syss.length ? syss[b.s + 1].y0 - sys.y1 : 1 - sys.y1) * H / 2 - 1;
    return { up: Math.max(0, Math.min(want, upRoom)), dn: Math.max(0, Math.min(want, dnRoom)) };
  }

  function drawCursor(t, force) {
    // 지금 연주 중인 마디 전체를 배경 상자로 덮는다 (마디 안을 지나가는 세로선은 없다).
    if (!S.tl || !S.geo.w) return;
    const bars = S.tl.bars;
    const i = barAt(Math.max(0, t));
    const b = bars[i];
    const x = b.x * S.geo.w;
    const y = b.y * S.geo.h;
    const w = b.w * S.geo.w;
    const h = b.h * S.geo.h;
    const pad = barPad(b);
    // 좌우도 2px씩 여유를 두어 마디줄·붙임줄 끝이 상자 선에 닿지 않게 한다.
    const left = Math.max(0, x - 2);
    const top = Math.max(0, y - pad.up);
    const right = Math.min(S.geo.w, x + w + 2);
    const bottom = y + h + pad.dn;
    const c = D.cursor;
    // 재생 중이거나 사용자가 직접 마디를 짚었을 때만 보인다. 최초 진입·정지 상태에서는 숨김.
    // '마디 표시'를 끈 경우와 실전 테스트 중에는 악보 위에 아무것도 그리지 않는다.
    const showBar = S.cursorEnabled && !Ex.on && (S.playing || S.cursorOn);
    c.style.opacity = showBar ? '' : '0';
    c.style.transform = `translate(${left.toFixed(1)}px,${top.toFixed(1)}px)`;
    c.style.width = (right - left).toFixed(1) + 'px';
    c.style.height = (bottom - top).toFixed(1) + 'px';
    if (S.playing && showBar && i !== S.lastBar) {
      S.lastBar = i;
      ensureVisible(i);
    }
    if (force) S.lastBar = i;
    // A–B 표시
    D.markA.hidden = S.ab.a == null;
    D.markB.hidden = S.ab.b == null;
    if (S.ab.a != null) placeMark(D.markA, S.ab.a);
    if (S.ab.b != null) placeMark(D.markB, S.ab.b);
  }

  function placeMark(el, i) {
    const b = barBox(i);
    const pad = barPad(b);
    el.style.transform = `translate(${(b.x * S.geo.w).toFixed(1)}px,${(b.y * S.geo.h - pad.up).toFixed(1)}px)`;
  }

  function ensureVisible(i) {
    const st = D.stage, b = S.tl.bars[i], sys = S.tl.systems[b.s];
    const top = D.img.offsetTop + sys.y0 * D.img.clientHeight - 24;
    const bot = D.img.offsetTop + sys.y1 * D.img.clientHeight + 24;
    const viewTop = st.scrollTop, viewBot = st.scrollTop + st.clientHeight;
    if (top < viewTop + 8 || bot > viewBot - 8) {
      st.scrollTo({ top: Math.max(0, top - st.clientHeight * 0.14), behavior: 'smooth' });
    }
  }

  /* ============================================================ 재생 */
  function currentPos() {
    if (Ex.phase === 'play') return Math.min(Ex.dur, (performance.now() - Ex.t0) / 1000);
    if (!S.playing) return S.pos;
    return S.anchorPos + (Sound.ctx.currentTime - S.anchorCtx) * S.speed;
  }

  function scheduleEvent(e, when) {
    // 모드(피아노/메트로놈)는 버스 게인으로 거른다. 두 소리를 항상 예약해 두면
    // 재생 중 모드를 바꿔도 이미 예약된 소리가 그 자리에서 살아나고,
    // 다시 스케줄하지 않으니 같은 박이 두 번 울리지 않는다.
    if (e.k === 'c') Sound.click(when, e.s);
    else Sound.note(e.midi, when, e.d / S.speed, e.v === 3 ? 1.0 : e.v === 1 ? 0.45 : 0.82);
  }

  // p 이후에 울릴 첫 이벤트로 예약 지점을 옮긴다 (배속·위치 변경 직후)
  function resyncFrom(p) {
    S.evIdx = 0;
    while (S.evIdx < S.events.length && S.events[S.evIdx].t <= p + 0.002) S.evIdx++;
  }

  function pump() {
    if (!S.playing) return;
    const now = Sound.ctx.currentTime;
    const pos = currentPos();
    // 백그라운드 탭에서 타이머가 늦게 깨어도 음이 빠지지 않게 1.5초 앞까지 미리 잡는다
    const horizon = pos + 1.5 * S.speed;
    // A–B: B마디 끝을 넘어서는 음은 미리 잡지 않는다 (반복할 때 B 뒤 소리가 새지 않게)
    let loopEnd = Infinity;
    const looping = S.ab.on && S.ab.a != null && S.ab.b != null;
    if (looping) {
      const bb = S.tl.bars[S.ab.b];
      loopEnd = bb.t + bb.d - 0.004;
    }
    let guard = 0;
    while (S.evIdx < S.events.length && guard++ < 600) {
      const e = S.events[S.evIdx];
      if (e.t > horizon) break;
      if (e.t >= loopEnd) break;
      // 이미 지나간 음: 0.5초 안쪽이면 늦게라도 바로 울리고, 그보다 오래됐으면 건너뛴다
      if (e.t < pos - 0.5) { S.evIdx++; continue; }
      const when = now + (e.t - pos) / S.speed;
      scheduleEvent(e, Math.max(when, now + 0.005));
      S.evIdx++;
    }
    // 끝
    if (pos > S.tl.dur + 0.25) { stop(true); return; }
    // A–B 반복: B마디 끝에 닿으면 A마디로 곧바로 되돌린다
    if (looping) {
      const bEnd = S.tl.bars[S.ab.b].t + S.tl.bars[S.ab.b].d;
      if (pos >= bEnd) { startAt(S.tl.bars[S.ab.a].t, false, 0.005); return; }
    }
    if (S.mic.on) sampleMic();
    S.pos = pos;
    drawCursor(pos);
    updateProgress(pos);
  }

  function startAt(pos, countIn, lead) {
    Sound.init();
    Sound.newBus();
    const from = countIn ? pos - S.tl.bars[barAt(Math.max(0, pos))].d : pos;
    S.anchorPos = from;
    S.anchorCtx = Sound.ctx.currentTime + (lead == null ? 0.06 : lead);
    S.evIdx = 0;
    while (S.evIdx < S.events.length && S.events[S.evIdx].t < from - 0.001) S.evIdx++;
    S.playing = true;
    S.cursorOn = true;
    S.lastBar = -1;
    S.noteIdx = 0;
    D.play.classList.add('is-playing');
    D.play.querySelector('b').textContent = '정지';
    D.play.setAttribute('aria-label', '연주 정지');
    D.play.querySelector('#pPlayIcon').textContent = '■';
    if (!S.timerId) S.timerId = setInterval(pump, 40);
    pump();
    // 연주 중에는 화면이 꺼지지 않게 (Screen Wake Lock)
    if (window.ScreenWake) window.ScreenWake.hold('play', true);
  }

  // 재생 중 배속 변경: 울리던 소리는 그대로 두고, 아직 울리지 않은 예약만 취소해
  // 지금 위치를 새 배속의 기준점으로 다시 잡는다.
  function changeSpeed(v) {
    const p = S.playing ? currentPos() : S.pos;
    S.speed = v;
    if (S.playing) {
      const now = Sound.ctx.currentTime;
      Sound.cutAfter(now + 0.004);
      S.anchorPos = p;
      S.anchorCtx = now + 0.004;
      resyncFrom(p);
      pump();
    }
  }

  function play() {
    if (!S.tl || Ex.on) return;
    Sound.load().then((ok) => {
      if (!ok) { toast('피아노 음원을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.'); return; }
      newSession();
      const start = S.ab.on && S.ab.a != null ? S.tl.bars[S.ab.a].t : S.tl.bars[S.sel].t;
      startAt(start, S.mode !== 'piano');
    });
  }

  function stop(atEnd) {
    if (!S.playing) return;
    const p = currentPos();
    S.playing = false;
    if (window.ScreenWake) window.ScreenWake.hold('play', false);
    S.pos = atEnd ? S.tl.dur : p;
    clearInterval(S.timerId);
    S.timerId = 0;
    Sound.panic();
    if (Sound.bus) { try { Sound.bus.disconnect(); } catch (e) {} Sound.bus = null; }
    S.noteIdx = 0;
    D.play.classList.remove('is-playing');
    D.play.querySelector('b').textContent = '연주';
    D.play.setAttribute('aria-label', '연주 시작');
    D.play.querySelector('#pPlayIcon').textContent = '▶';
    if (atEnd) { S.sel = 0; S.cursorOn = false; drawCursor(0); updateProgress(0); S.pos = 0; }
    else {
      S.sel = S.tl ? barAt(S.pos) : 0;   // 멈춘 그 마디에서 이어서 시작하도록
      S.cursorOn = true;                 // 일시정지는 멈춘 곳을 보여 준다
      drawCursor(S.pos); updateProgress(S.pos);
    }
    if (S.mic.on && S.session && S.session.samples > 30) showResult();
    else if (S.mic.on && S.session) S.session = null;
  }

  function seekMeasure(i) {
    S.sel = clamp(i, 0, S.tl.bars.length - 1);
    const t = S.tl.bars[S.sel].t;
    S.pos = t;
    S.cursorOn = true;
    S.noteIdx = 0;                 // 마이크 음정 판정 캐시도 새 위치에서 다시 센다
    if (S.playing) { startAt(t, false); }
    else { drawCursor(t); updateProgress(t); }
  }

  function updateProgress(t) {
    const total = S.tl ? S.tl.dur : 0;
    const ratio = total ? clamp(t / total, 0, 1) : 0;
    D.fill.style.width = (ratio * 100).toFixed(2) + '%';
    D.time.textContent = fmt(t);
    // 위치 슬라이더의 접근성 값도 같이 움직인다
    if (D.seek) {
      D.seek.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
      D.seek.setAttribute('aria-valuemin', '0');
      D.seek.setAttribute('aria-valuemax', '100');
      D.seek.setAttribute('aria-valuetext', fmt(t) + ' / ' + fmt(total));
    }
  }

  /* ============================================================ 마이크 음정 */
  function noteIndexAt(t) {
    const notes = S.tl.notes;
    let i = S.noteIdx || 0;
    const ms = t * 1000;
    if (i > 0 && notes[i - 1][0] > ms) i = 0;
    while (i < notes.length && notes[i][0] <= ms) i++;
    S.noteIdx = i;
    // 현재 울리는 음: 거슬러 올라가 t를 품고 있는 본음을 찾는다.
    // 장식음(v === 1)은 판정에서 빼 본음 음정만 재도록 한다.
    for (let j = i - 1, seen = 0; j >= 0 && seen < 12; j--, seen++) {
      const n = notes[j];
      if (n[4] === 1) continue;
      if (ms >= n[0] && ms < n[0] + Math.max(120, n[1])) return n;
    }
    return null;
  }

  function initAnalyser(stream) {
    Sound.init();
    const ctx = Sound.ctx;
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 4096;
    an.smoothingTimeConstant = 0;
    src.connect(an);
    S.mic.analyser = an;
    S.mic.buf = new Float32Array(an.fftSize);
  }

  // McLeod NSDF 기반 피치 검출
  function detectPitch(buf, sr) {
    const N = buf.length;
    let rms = 0;
    for (let i = 0; i < N; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / N);
    if (rms < 0.008) return 0;
    const minLag = Math.floor(sr / 1300);
    const maxLag = Math.min(Math.floor(sr / 120), Math.floor(N / 2));
    const nsdf = new Float32Array(maxLag + 2);
    for (let lag = minLag; lag <= maxLag; lag++) {
      let ac = 0, m = 0;
      const n = N - lag;
      for (let i = 0; i < n; i++) {
        const a = buf[i], b = buf[i + lag];
        ac += a * b;
        m += a * a + b * b;
      }
      nsdf[lag] = m > 1e-9 ? (2 * ac) / m : 0;
    }
    // 첫 양의 구간에서 가장 큰 봉우리
    let lag = -1, best = 0.0001;
    let started = false;
    for (let i = minLag; i <= maxLag; i++) {
      if (nsdf[i] > 0.15) started = true;
      if (started && nsdf[i] > nsdf[i - 1] && nsdf[i] >= nsdf[i + 1]) {
        if (nsdf[i] > best) { best = nsdf[i]; lag = i; }
        if (best > 0.92 && i > minLag + 4) break;
      }
    }
    if (lag < 0 || best < 0.55) return 0;
    // 포물선 보정
    const y0 = nsdf[lag - 1], y1 = nsdf[lag], y2 = nsdf[lag + 1];
    const denom = 2 * (2 * y1 - y0 - y2);
    const delta = denom !== 0 ? (y2 - y0) / denom : 0;
    const trueLag = lag + clamp(delta, -0.5, 0.5);
    return sr / trueLag;
  }

  function sampleMic() {
    const an = S.mic.analyser;
    if (!an || !S.tl) return;
    const now = performance.now();
    if (S.mic.lastT && now - S.mic.lastT < 55) return;
    S.mic.lastT = now;
    an.getFloatTimeDomainData(S.mic.buf);
    const t = currentPos();
    const n = noteIndexAt(t);
    const f = detectPitch(S.mic.buf, Sound.ctx.sampleRate);
    const sess = S.session;
    if (!sess) return;
    if (!n || !f) {
      D.hud.classList.toggle('is-idle', !n);
      return;
    }
    const target = hzOf(n[2]);
    const cents = 1200 * Math.log2(f / target);
    if (!isFinite(cents) || Math.abs(cents) > 120) return;      // 옥타브 오류·다른 소리 제외
    const m = n[3];
    const s = sess.measures[m] || (sess.measures[m] = { sum: 0, sum2: 0, cnt: 0, bad: 0 });
    s.sum += cents; s.sum2 += cents * cents; s.cnt++;
    if (Math.abs(cents) > 35) s.bad++;
    sess.sum += cents; sess.sum2 += cents * cents; sess.samples++;
    if (Math.abs(cents) <= 20) sess.good++;
    else if (Math.abs(cents) <= 40) sess.ok++;
    else sess.off++;
    // 화면 표시
    D.hud.classList.remove('is-idle');
    D.hud.classList.toggle('is-good', Math.abs(cents) <= 20);
    D.hud.classList.toggle('is-sharp', cents > 20);
    D.hud.classList.toggle('is-flat', cents < -20);
    D.hudNote.textContent = noteName(n[2]);
    D.hudCent.textContent = (cents > 0 ? '+' : '') + Math.round(cents) + '¢';
    D.hudNeedle.style.transform = 'translateX(' + clamp(cents / 50, -1, 1) * 46 + 'px)';
  }

  function resetSessionIfNeeded() {
    if (!S.session) newSession();
  }
  function newSession() {
    S.session = { measures: {}, sum: 0, sum2: 0, samples: 0, good: 0, ok: 0, off: 0 };
  }

  async function micToggle() {
    if (S.mic.on) {
      micOff();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('이 브라우저에서는 마이크를 쓸 수 없어요.');
      return;
    }
    Sound.init();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      S.mic.stream = stream;
      initAnalyser(stream);
      S.mic.on = true;
      newSession();
      D.mic.classList.add('is-on');
      D.mic.setAttribute('aria-pressed', 'true');
      syncMicButtons();
      D.hud.hidden = false;
      D.hud.classList.add('is-idle');
      toast('음정 체크를 켰습니다. 연주가 끝나면 점수와 코멘트를 보여 드려요.');
    } catch (e) {
      // 한 줄 안내: 주소창의 자물쇠(권한) 아이콘에서 마이크를 허용
      toast('마이크가 막혀 있어요. 주소창의 자물쇠 아이콘 → 마이크를 ‘허용’으로 바꾼 뒤 다시 눌러 주세요.');
    }
  }

  function micOff() {
    S.mic.on = false;
    if (S.mic.stream) S.mic.stream.getTracks().forEach((t) => t.stop());
    S.mic.stream = null;
    S.mic.analyser = null;
    D.mic.classList.remove('is-on');
    D.mic.setAttribute('aria-pressed', 'false');
    D.hud.hidden = true;
    syncMicButtons();
    if (S.session && S.session.samples > 30) showResult();
  }

  // 실전 테스트 패널의 음정 체크 버튼도 같은 상태를 보여 준다
  function syncMicButtons() {
    if (!D.exMic) return;
    D.exMic.classList.toggle('is-on', !!S.mic.on);
    D.exMic.setAttribute('aria-pressed', S.mic.on ? 'true' : 'false');
  }

  /* ============================================================ 결과 */
  function showResult() {
    const q = S.session;
    if (!q || !q.samples) return;
    const total = q.good + q.ok + q.off || 1;
    const score = Math.round(100 * (q.good + 0.5 * q.ok) / total);
    const mean = q.sum / q.samples;
    const sd = Math.sqrt(Math.max(0, q.sum2 / q.samples - mean * mean));
    D.rcScore.textContent = score;
    D.rcSub.textContent = `${S.piece.no}번 ${S.piece.title} · ${q.samples}회 측정`;
    const lines = [];
    if (Math.abs(mean) <= 10) lines.push(`음정 중심이 안정적입니다. 평균 <b>${mean > 0 ? '+' : ''}${mean.toFixed(0)}센트</b>.`);
    else if (mean < 0) lines.push(`전체적으로 <b>낮게</b> 잡혔습니다 (평균 ${mean.toFixed(0)}센트). 숨을 조금 더 모아 보세요.`);
    else lines.push(`전체적으로 <b>높게</b> 잡혔습니다 (평균 +${mean.toFixed(0)}센트). 입김을 조금 풀어 보세요.`);
    if (sd > 28) lines.push(`음마다 흔들림이 큽니다 (편차 ±${sd.toFixed(0)}센트). 느린 속도(0.75×)로 한 번 더.`);
    // 흔들린 구간
    const worst = Object.entries(q.measures)
      .filter(([, v]) => v.cnt >= 4)
      .map(([m, v]) => ({ m: +m, mean: v.sum / v.cnt, abs: Math.abs(v.sum / v.cnt), bad: v.bad / v.cnt }))
      .filter((x) => x.abs > 25 || x.bad > 0.4)
      .sort((a, b) => (b.abs + b.bad * 60) - (a.abs + a.bad * 60))
      .slice(0, 3);
    if (worst.length) {
      const ranges = worst.map((x) => `${x.m}마디(${x.mean > 0 ? '+' : ''}${x.mean.toFixed(0)}¢)`).join(', ');
      lines.push(`흔들린 곳: <b>${ranges}</b> — 그 마디만 A–B로 묶어 반복해 보세요.`);
    } else if (score >= 80) {
      lines.push('흔들린 마디가 거의 없습니다. 템포를 한 단계 올려 보세요.');
    }
    if (score >= 90) lines.push('초견으로 이 정도면 아주 좋습니다. 바로 다음 곡으로.');
    D.rcLines.innerHTML = lines.map((t) => `<li>${t}</li>`).join('');
    // 마디별 눈금
    const bars = S.tl.bars;
    const step = Math.max(1, Math.ceil(bars.length / 60));
    let ticks = '';
    for (let i = 0; i < bars.length; i += step) {
      const v = q.measures[bars[i].n];
      let cls = 'none';
      if (v && v.cnt) {
        const a = Math.abs(v.sum / v.cnt);
        cls = a <= 20 ? 'good' : a <= 40 ? 'mid' : 'bad';
      }
      ticks += `<i class="${cls}"></i>`;
    }
    D.rcTicks.innerHTML = ticks;
    D.rc.hidden = false;
    S.result = score;
  }

  /* ============================================================ 조율 */
  const TONIC = { '-6': 'G♭', '-5': 'D♭', '-4': 'A♭', '-3': 'E♭', '-2': 'B♭',
                  '-1': 'F', '0': 'C', '1': 'G', '2': 'D' };
  const TONIC_PC = { 'G♭': 6, 'D♭': 1, 'A♭': 8, 'E♭': 3, 'B♭': 10,
                     'F': 5, 'C': 0, 'G': 7, 'D': 2 };

  function updateTune() {
    const a4 = S.a4;
    D.tpA4.textContent = a4.toFixed(1);
    D.tuneHz.textContent = a4.toFixed(0);
    if (S.piece) {
      const name = TONIC[String(S.piece.fifths)] || '—';
      const pc = TONIC_PC[name];
      // 으뜸음은 언제나 가운데 음역(C4~B4). D♭도 D♭4(61, ~277Hz)로 잡는다
      const midi = pc == null ? 69 : 60 + pc;
      D.tpTonic.textContent = midi ? noteName(midi) : '—';
      D.tpTonic.dataset.midi = midi;
    }
    D.tpBb5.textContent = 'B♭5 · ' + hzOf(82).toFixed(1) + 'Hz';
    D.tpBb4.textContent = 'B♭4 · ' + hzOf(70).toFixed(1) + 'Hz';
    D.tpBb3.textContent = 'B♭3 · ' + hzOf(58).toFixed(1) + 'Hz';
  }

  function playTone(which) {
    Sound.init();
    const a4 = S.a4;
    const now = Sound.ctx.currentTime + 0.03;
    if (which === 'a4') Sound.tone(a4, now, 1.8, 0.14);
    else if (which === 'bb5') Sound.tone(hzOf(82), now, 1.8, 0.14);
    else if (which === 'bb4') Sound.tone(hzOf(70), now, 1.8, 0.14);
    else if (which === 'bb3') Sound.tone(hzOf(58), now, 1.8, 0.14);
    else if (which === 'tonic') {
      const midi = +(D.tpTonic.dataset.midi || 72);
      Sound.tone(hzOf(midi), now, 1.8, 0.14);
    }
  }

  /* ============================================================ 집중 연습 */
  function setFocus(on) {
    S.focus = on;
    D.modal.classList.toggle('is-focus', on);
    D.focusExit.hidden = !on;
    if (D.focusX) D.focusX.hidden = !on;
    if (on) {
      window.scrollTo(0, 0);
      D.stage.scrollTop = 0;
      D.stage.scrollLeft = 0;
      setTimeout(() => { D.stage.scrollTop = 0; syncGeometry(); }, 60);
      // 브라우저 정책·기기 제약으로 실패해도 오류 없이 CSS 풀스크린을 그대로 쓴다
      if (!document.fullscreenElement && !document.webkitFullscreenElement && D.modal.requestFullscreen) {
        try {
          const p = D.modal.requestFullscreen({ navigationUI: 'hide' });
          if (p && p.catch) p.catch(() => {});
        } catch (e) { /* CSS 풀스크린 유지 */ }
      }
    } else {
      clearInterval(S.countdownId);
      S.countdownId = 0;
      D.timerEl.classList.remove('is-show');
      D.modal.classList.remove('is-counting');
      if (document.fullscreenElement && document.exitFullscreen) {
        try { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
      } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
        try { document.webkitExitFullscreen(); } catch (e) {}
      }
    }
    setTimeout(syncGeometry, 80);
  }

  /* ============================================================ 실전 테스트
     30초 읽기 → 신호음·"시작하세요!" → 피아노·메트로놈·마디 표시 없이
     곡의 연주 시간(timeline.dur)만큼 마이너스 스톱워치 → 종료 신호음 */
  const EX_READ_SEC = 30;            // 기본 준비 시간 (일반 실전 테스트)
  // 모의고사 탭에서는 준비 시간(0·10·20·30초)과 시작 방식을 고를 수 있다
  let EX_PREP_SEC = 30;
  let EX_SOUND = 'silent';           // 'silent' 실전 테스트 · 'metro' 예비박+메트로놈
  const Ex = { on: false, phase: 'idle', readLeft: 0, readEnd: 0, readId: 0, tickId: 0,
               goId: 0, waitCount: 0, t0: 0, dur: 0 };

  const mmss = (sec) => {
    const s = Math.max(0, Math.round(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  function exDom() {
    D.exPanel = $('#examPanel');
    D.exMain = $('#exMain');
    D.exSub = $('#exSub');
    D.exSkip = $('#exSkip');
    D.exStop = $('#exStop');
    D.exDone = $('#exDone');
    D.exFocus = $('#exFocus');
    D.exAgain = $('#exAgain');
    D.exRetry = $('#exRetry');
    D.exClose = $('#exClose');
    D.exMic = $('#exMic');
    D.exNext = $('#exNext');
    D.exAssess = $('#exAssess');
    D.exReport = $('#exReport');
    D.breath = $('#breathLayer');
    D.breathBtn = $('#pBreath');
    D.hardChips = $('#hardChips');
  }

  function exReset() {
    clearInterval(Ex.readId); Ex.readId = 0;
    clearInterval(Ex.tickId); Ex.tickId = 0;
    clearTimeout(Ex.goId); Ex.goId = 0;
    if (window.ScreenWake) window.ScreenWake.hold('exam', false);
    Ex.on = false; Ex.phase = 'idle'; Ex.waitCount = 0; Ex.readEnd = 0;
    S.noteIdx = 0;
    if (D.exPanel) D.exPanel.hidden = true;
    if (D.exAssess) D.exAssess.hidden = false;
    if (D.exReport) D.exReport.hidden = true;
    if (D.modal) D.modal.classList.remove('is-exam');
  }

  function exShow(phase) {
    Ex.phase = phase;
    D.modal.classList.add('is-exam');
    D.exPanel.hidden = false;
    D.exPanel.dataset.phase = phase;
    syncGeometry();
  }

  function setMode(mode) {
    S.mode = mode;
    Sound.setModeGains(mode);
    if (D.modeEl) D.modeEl.querySelectorAll('button').forEach((x) => {
      x.classList.toggle('is-active', x.dataset.mode === mode);
    });
  }

  function examPrefs() {
    // 실전·모의고사 탭에서 연 시험이면 그 화면의 준비 시간·시작 방식을 따른다
    const app = window.LoungeApp;
    if (app && typeof app.examPrefs === 'function') {
      const p = app.examPrefs();
      if (p) return p;
    }
    return { prep: EX_READ_SEC, mode: 'silent' };
  }

  function startExam(prepSec, sound) {
    if (!S.piece) return;
    const pref = examPrefs();
    // 클릭 이벤트 객체가 그대로 들어오는 옛 호출도 안전하게 걸러 낸다
    const prep = (typeof prepSec === 'number' && isFinite(prepSec)) ? prepSec : pref.prep;
    EX_PREP_SEC = Math.max(0, Math.round(prep));
    const snd = (sound === 'metro' || sound === 'pitch') ? sound
      : (sound === 'silent' ? 'silent' : pref.mode);
    EX_SOUND = snd === 'metro' ? 'metro' : snd === 'pitch' ? 'pitch' : 'silent';
    exReset();
    if (S.playing) stop(false);
    if (S.focus) setFocus(false);
    S.cursorOn = false;
    if (D.cursor) D.cursor.style.opacity = '0';
    resetAB();
    S.sel = 0; S.pos = 0; S.session = null; S.noteIdx = 0;
    if (D.rc) D.rc.hidden = true;
    if (D.tunePop) D.tunePop.hidden = true;
    updateProgress(0);
    Ex.on = true;
    D.stage.scrollTop = 0;
    D.stage.scrollLeft = 0;
    exRead();
  }

  function exRead() {
    exShow('read');
    Ex.readLeft = EX_PREP_SEC;
    // 준비 시간은 performance.now() 기준 — 탭이 백그라운드로 가 인터벌이 늦어도 오차 없이 맞춘다
    Ex.readEnd = performance.now() + EX_PREP_SEC * 1000;
    D.exMain.textContent = String(Ex.readLeft);
    D.exSub.textContent = '초 동안 악보를 읽으세요';
    Sound.panic();
    if (EX_PREP_SEC <= 0) {
      // '바로 시작' — 타임라인이 오면 곧장 시작 (exGo 가 도착을 기다린다)
      D.exMain.textContent = '0';
      D.exSub.textContent = '바로 시작합니다';
      exGo();
      return;
    }
    clearInterval(Ex.readId);
    const tickRead = () => {
      const leftMs = Ex.readEnd - performance.now();
      const left = Math.max(0, Math.ceil(leftMs / 1000));
      if (left !== Ex.readLeft) {
        Ex.readLeft = left;
        if (left > 0) D.exMain.textContent = String(left);
      }
      if (leftMs <= 0) {
        clearInterval(Ex.readId); Ex.readId = 0;
        exGo();
      }
    };
    Ex.readId = setInterval(tickRead, 200);
    tickRead();
  }

  function exGo() {
    if (Ex.phase !== 'read') return;
    if (!S.tl) {
      // 타임라인이 아직 도착하지 않았으면 잠깐 기다린다 (건너뛰기 직후 등)
      if (Ex.waitCount++ < 20) { Ex.goId = setTimeout(exGo, 200); return; }
      toast('이 곡의 연주 데이터를 불러오지 못해 실전 테스트를 시작할 수 없어요.');
      exReset();
      return;
    }
    clearInterval(Ex.readId); Ex.readId = 0;
    Ex.dur = S.tl.dur;
    if (EX_SOUND === 'metro') {
      // 준비 시간이 끝나면 예비박 + 메트로놈으로 바로 연주를 시작한다
      exReset();
      setMode('metro');
      S.sel = 0;
      play();
      toast('예비박과 메트로놈에 맞춰 시작했습니다.');
      return;
    }
    if (EX_SOUND === 'pitch') {
      // 시작음만 듣기: 첫 본음 하나만 들려주고 소리 없이 시작
      exShow('go');
      D.exMain.textContent = '시작음만 듣기';
      D.exSub.textContent = `제한 시간 ${mmss(Ex.dur)} · 첫 음만 듣고 소리 없이`;
      Sound.init();
      if (Sound.ctx) {
        if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
        const first = (S.tl.notes || []).find((n) => n[4] !== 1);
        if (first) Sound.note(first[2], Sound.ctx.currentTime + 0.05, 0.9, 0.85);
      }
      Ex.goId = setTimeout(() => { if (Ex.on && Ex.phase === 'go') exPlay(); }, 1800);
      return;
    }
    exShow('go');
    D.exMain.textContent = '시작하세요!';
    D.exSub.textContent = `제한 시간 ${mmss(Ex.dur)} · 피아노·메트로놈·마디 표시 없이`;
    Sound.init();
    if (Sound.ctx) {
      if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
      const now = Sound.ctx.currentTime + 0.02;
      Sound.tone(1318.5, now, 0.16, 0.22);
      Sound.tone(1760, now + 0.2, 0.26, 0.22);
    }
    Ex.goId = setTimeout(() => { if (Ex.on && Ex.phase === 'go') exPlay(); }, 1500);
  }

  function exPlay() {
    exShow('play');
    Ex.t0 = performance.now();
    D.exSub.textContent = '남은 시간 · 피아노·메트로놈·마디 표시 없이';
    if (S.mic.on) newSession();
    // 소리 없이 연주하는 실전 테스트 중에도 화면이 꺼지지 않게
    if (window.ScreenWake) window.ScreenWake.hold('exam', true);
    clearInterval(Ex.tickId);
    Ex.tickId = setInterval(exTick, 100);
    exTick();
  }

  function exTick() {
    if (Ex.phase !== 'play') return;
    const left = Math.max(0, Ex.dur - (performance.now() - Ex.t0) / 1000);
    D.exMain.textContent = left > 0.05 ? '-' + mmss(Math.ceil(left)) : mmss(0);
    if (S.mic.on) sampleMic();
    if (left <= 0) exEnd('timeout');
  }

  function exEnd(reason) {
    // reason: 'timeout'(제한 시간 만료) · 'finish'(다 쳤어요) · 'abort'(중단)
    if (window.ScreenWake) window.ScreenWake.hold('exam', false);
    if (reason === false) reason = 'timeout';
    if (reason === true) reason = 'abort';
    const wasPlay = Ex.phase === 'play';
    if (reason === 'finish' && !wasPlay) reason = 'abort';
    clearInterval(Ex.tickId); Ex.tickId = 0;
    clearTimeout(Ex.goId); Ex.goId = 0;
    const used = wasPlay ? Math.min(Ex.dur, (performance.now() - Ex.t0) / 1000) : 0;
    exShow('done');
    Sound.init();
    if (Sound.ctx) {
      if (Sound.ctx.state === 'suspended') Sound.ctx.resume();
      const now = Sound.ctx.currentTime + 0.02;
      if (reason === 'abort') {
        Sound.tone(659.3, now, 0.18, 0.2);
        Sound.tone(523.3, now + 0.22, 0.32, 0.2);
      } else {
        Sound.tone(880, now, 0.16, 0.22);
        Sound.tone(880, now + 0.24, 0.16, 0.22);
        Sound.tone(659.3, now + 0.52, 0.42, 0.22);
      }
    }
    if (reason === 'abort') {
      D.exMain.textContent = '연주 중단';
      D.exSub.textContent = Ex.dur > 0
        ? `제한 시간 ${mmss(Ex.dur)} 중 ${mmss(used)} 연주`
        : '읽기 단계에서 중단했습니다';
      // 중단한 시험은 자가진단·기록 대상이 아니다
      if (D.exAssess) D.exAssess.hidden = true;
    } else if (reason === 'finish') {
      const left = Math.max(0, Ex.dur - used);
      D.exMain.textContent = '연주 마침';
      D.exSub.textContent = `실제 소요 ${mmss(used)} · 제한 시간 ${mmss(Ex.dur)}`
        + (left >= 1 ? ` (${mmss(left)} 남음)` : '');
    } else {
      D.exMain.textContent = '제한 시간 종료';
      D.exSub.textContent = `제한 시간 ${mmss(Ex.dur)} · 끝까지 연주했습니다`;
    }
    if (S.mic.on && S.session && S.session.samples > 30) showResult();
    else if (S.mic.on) D.exSub.textContent += ' · 음정 표본이 적어 점수는 생략';
    // 한 장 요약 리포트 (끝까지 연주·제한 시간 종료만)
    showExamReport(reason, used);
    // 바깥(app.js)에서 진도·자가진단을 기록할 수 있게 알린다
    if (window.LoungePlayerHooks && typeof window.LoungePlayerHooks.examEnd === 'function') {
      try { window.LoungePlayerHooks.examEnd(reason, S.piece); } catch (e) { /* 기록 실패는 연주를 막지 않는다 */ }
    }
  }

  function showExamReport(reason, used) {
    const box = D.exReport;
    if (!box) return;
    if (reason === 'abort') { box.hidden = true; return; }
    const shake = [];
    if (S.session && S.session.measures) {
      Object.keys(S.session.measures).forEach((m) => {
        const v = S.session.measures[m];
        if (!v.cnt || v.cnt < 3) return;
        const cents = Math.abs(v.sum / v.cnt);
        const bad = v.bad / v.cnt;
        if (cents > 25 || bad > 0.4) shake.push({ m: +m + 1, cents: Math.round(v.sum / v.cnt) });
      });
    }
    shake.sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
    const shakeTxt = !S.mic.on
      ? '음정 체크를 켜지 않아 재지 않았습니다'
      : shake.length
        ? shake.slice(0, 4).map((x) => `${x.m}마디(${x.cents > 0 ? '+' : ''}${x.cents}¢)`).join(' · ')
        : '눈에 띄게 흔들린 마디 없음';
    const hard = (S.hardSpots || []).slice(0, 2).map((h) => `${h.a + 1}–${h.b + 1}마디 ${h.label}`).join(' · ');
    const left = Math.max(0, Ex.dur - used);
    const result = reason === 'finish'
      ? `끝까지 연주 · ${left >= 1 ? mmss(left) + ' 남음' : '제한 시간과 같음'}`
      : '제한 시간 종료 — 끝까지 연주하지 못했습니다';
    box.hidden = false;
    box.innerHTML = '<div class="xr-head">시험 리포트</div>'
      + `<div class="xr-grid">`
      + `<div><span>소요</span><b>${mmss(used)}</b> <i>/ 제한 ${mmss(Ex.dur)}</i></div>`
      + `<div><span>결과</span><b>${result}</b></div>`
      + `<div><span>흔들린 마디</span><b>${shakeTxt}</b></div>`
      + `<div><span>난구간</span><b>${hard || '없음'}</b></div>`
      + `<div><span>자가진단</span><b id="xrAssess">아래에서 고르면 기록됩니다</b></div>`
      + '</div>';
  }

  /* ============================================================ A–B 구간 반복 */
  // 곡을 새로 열거나 시험을 시작할 때 구간 상태(S.ab)와 버튼 표시를 함께 되돌린다.
  // 클래스(is-on)만 지우면 style.css 의 [aria-pressed="true"] 규칙 때문에 버튼이 눌린 채로 남는다.
  function resetAB() {
    S.ab = { a: null, b: null, on: false };
    if (D.ab) {
      D.ab.classList.remove('is-on');
      D.ab.setAttribute('aria-pressed', 'false');
      D.ab.textContent = 'A–B';
    }
    if (D.markA) D.markA.hidden = true;
    if (D.markB) D.markB.hidden = true;
  }

  /* ============================================================ 마디 표시 켜기/끄기 */
  // 끄면 악보 위 마디 배경 상자를 그리지 않는다. 소리·진행 바·A–B 마커·음정 체크는 그대로.
  function setCursor(on, silent) {
    S.cursorEnabled = !!on;
    try { localStorage.setItem('dg_cursor', on ? '1' : '0'); } catch (e) {}
    if (D.cursorBtn) {
      D.cursorBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      D.cursorBtn.classList.toggle('is-off', !on);
      D.cursorBtn.textContent = on ? '마디 표시 켬' : '마디 표시 끔';
    }
    if (!on) {
      if (D.cursor) D.cursor.style.opacity = '0';
    } else if (S.tl) {
      S.lastBar = -1;                       // 켜는 순간 지금 위치로 다시 따라가게
      drawCursor(S.playing ? currentPos() : S.pos, true);
    }
    if (!silent) {
      toast(on
        ? '마디 표시를 켰습니다.'
        : '마디 표시를 껐습니다. 소리·진행 바·A–B는 그대로 동작합니다.');
    }
  }

  /* ============================================================ UI */
  let toastTimer = 0;
  function toast(msg) {
    let el = $('#pToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pToast';
      el.className = 'p-toast';
      D.modal.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('is-show');
      setTimeout(() => { if (!el.classList.contains('is-show')) el.textContent = ''; }, 400);
    }, 3600);
  }

  function bind() {
    D.play.addEventListener('click', () => {
      if (S.playing) stop(false); else play();
    });
    D.modeEl.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        // 예약된 소리는 그대로 두고 게인만 바꾼다 → 울리던 음이 끊기지 않고 박도 겹치지 않는다
        setMode(b.dataset.mode);
      });
    });
    D.speedEl.querySelectorAll('button').forEach((b) => {
      b.addEventListener('click', () => {
        changeSpeed(+b.dataset.speed);
        D.speedEl.querySelectorAll('button').forEach((x) => x.classList.toggle('is-active', x === b));
      });
    });
    D.ab.addEventListener('click', () => {
      // 재생 중에는 선택 마디(S.sel)가 아니라 지금 연주 중인 마디를 A·B로 잡는다
      const cur = S.playing ? barAt(currentPos()) : S.sel;
      if (S.ab.a == null) { S.ab.a = cur; toast('A 지점: ' + (cur + 1) + '마디'); }
      else if (S.ab.b == null) {
        if (cur < S.ab.a) { const t = S.ab.a; S.ab.a = cur; S.ab.b = t; }
        else S.ab.b = cur;
        S.ab.on = true;
        D.ab.classList.add('is-on'); D.ab.setAttribute('aria-pressed', 'true');
        toast(`B 지점: ${S.ab.b + 1}마디 · ${S.ab.a + 1}~${S.ab.b + 1}마디 구간 반복 중`);
      }
      else { resetAB(); toast('구간 반복을 해제했습니다.'); }
      drawCursor(S.pos, true);
    });
    D.mic.addEventListener('click', micToggle);
    if (D.cursorBtn) D.cursorBtn.addEventListener('click', () => setCursor(!S.cursorEnabled));
    if (D.breathBtn) D.breathBtn.addEventListener('click', () => setBreath(!S.breathOn));
    if (D.hardChips) D.hardChips.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-spot]');
      if (!chip) return;
      const spot = (S.hardSpots || [])[+chip.dataset.spot];
      if (spot) setABRange(spot.a, spot.b);
    });
    D.tune.addEventListener('click', () => {
      if (!D.tunePop.hidden) { D.tunePop.hidden = true; return; }
      updateTune();
      D.tunePop.hidden = false;
    });
    $('#tuneClose').addEventListener('click', () => { D.tunePop.hidden = true; });
    D.tpSlider.addEventListener('input', () => {
      S.a4 = +D.tpSlider.value;
      updateTune();
      try { localStorage.setItem('dg_a4', String(S.a4)); } catch (e) {}
    });
    D.tunePop.querySelectorAll('[data-tone]').forEach((b) => {
      b.addEventListener('click', () => playTone(b.dataset.tone));
    });
    D.focus.addEventListener('click', () => {
      if (Ex.on) return;
      // 집중 연습은 바로 시작 — 30초 대기 없이 연주 도구를 그대로 쓸 수 있다
      if (!S.focus) setFocus(true);
      toast('집중 연습 화면입니다. 아래 연주 버튼으로 바로 시작하세요.');
    });
    D.focusExit.addEventListener('click', () => setFocus(false));
    $('#pFocusX').addEventListener('click', () => setFocus(false));
    // 실전 테스트
    if (D.exSkip) D.exSkip.addEventListener('click', () => {
      if (Ex.phase !== 'read') return;
      clearInterval(Ex.readId); Ex.readId = 0;
      exGo();
    });
    if (D.exStop) D.exStop.addEventListener('click', () => { if (Ex.on) exEnd('abort'); });
    // 제한 시간 전에 연주를 마쳤을 때 — 바로 종료하고 실제 소요 시간을 보여 준다
    if (D.exDone) D.exDone.addEventListener('click', () => { if (Ex.on && Ex.phase === 'play') exEnd('finish'); });
    // 완료 화면: 이 곡을 일반 집중 연습으로 이어서
    if (D.exFocus) D.exFocus.addEventListener('click', () => {
      exReset();
      if (D.rc) D.rc.hidden = true;
      setFocus(true);
      toast('집중 연습 화면입니다. 아래 연주 버튼으로 바로 시작하세요.');
    });
    if (D.exAgain) D.exAgain.addEventListener('click', () => {
      const cur = S.piece ? S.piece.no : null;
      if (window.LoungeApp && window.LoungeApp.nextRandom) window.LoungeApp.nextRandom(cur);
      else if (window.LoungeApp && window.LoungeApp.startExamRandom) window.LoungeApp.startExamRandom(cur);
      else startExam();
    });
    if (D.exNext) D.exNext.addEventListener('click', () => {
      if (window.LoungeApp && window.LoungeApp.startMockRandom) {
        window.LoungeApp.startMockRandom(S.piece ? S.piece.no : null);
      }
    });
    if (D.exRetry) D.exRetry.addEventListener('click', () => startExam());
    if (D.exClose) D.exClose.addEventListener('click', () => {
      exReset();
      toast('실전 테스트를 마쳤습니다. 악보 도구를 그대로 쓸 수 있어요.');
    });
    if (D.exMic) D.exMic.addEventListener('click', micToggle);
    const examBtn = $('#pExam');
    if (examBtn) examBtn.addEventListener('click', () => startExam());
    $('#rcClose').addEventListener('click', () => { D.rc.hidden = true; });
    $('#rcDismiss').addEventListener('click', () => { D.rc.hidden = true; });
    $('#rcAgain').addEventListener('click', () => { D.rc.hidden = true; S.sel = 0; newSession(); play(); });
    // 진행 바 클릭 이동
    D.seek.addEventListener('click', (e) => {
      if (!S.tl) return;
      const r = D.seek.getBoundingClientRect();
      const t = clamp((e.clientX - r.left) / r.width, 0, 1) * S.tl.dur;
      seekMeasure(barAt(t));
    });
    // 악보 클릭 → 그 마디부터
    D.stage.addEventListener('click', (e) => {
      if (!S.tl || !S.geo.w || Ex.on) return;
      if (Math.abs(e.clientX - S.dragX) > 8 || Math.abs(e.clientY - S.dragY) > 8) return;
      const r = D.img.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const fy = (e.clientY - r.top) / r.height;
      const bars = S.tl.bars;
      let best = -1, bestD = 1e9;
      bars.forEach((b, i) => {
        const dx = Math.max(b.x - fx, 0, fx - (b.x + b.w));
        const dy = Math.max(b.y - fy, 0, fy - (b.y + b.h));
        const d = dx * 3 + dy;
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best >= 0 && bestD < 0.05) seekMeasure(best);
    });
    D.stage.addEventListener('pointerdown', (e) => { S.dragX = e.clientX; S.dragY = e.clientY; });
    // 키보드
    window.addEventListener('keydown', (e) => {
      if (!S.tl || !D.modal.classList.contains('is-open')) return;
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (Ex.on) {                       // 시험 중에는 연주·마디 이동 단추를 받지 않는다
        if (e.code === 'Space') e.preventDefault();
        return;
      }
      if (e.code === 'Space') { e.preventDefault(); if (S.playing) stop(false); else play(); }
      if (e.key === '[' && S.tl) seekMeasure(barAt(S.pos) - 1);
      if (e.key === ']' && S.tl) seekMeasure(barAt(S.pos) + 1);
    });
    // 30초 타이머 버튼 (집중 연습 진입시)
    setInterval(() => {
      if (S.playing && S.tl) updateProgress(currentPos());
    }, 250);
    // iOS·백그라운드에서 돌아오면 잠든 오디오 컨텍스트를 깨운다
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Sound.ctx && Sound.ctx.state === 'suspended') Sound.ctx.resume();
    });
  }

  /* ============================================================ 열기/닫기 */
  function open(piece) {
    D.modal = $('#modal');
    D.stage = $('#stage');
    D.img = $('#mImg');
    D.layer = $('#playLayer');
    D.cursor = $('#pCursor');
    D.markA = $('#pMarkA');
    D.markB = $('#pMarkB');
    D.play = $('#pPlay');
    D.modeEl = $('#pModeSeg');
    D.speedEl = $('#pSpeed');
    D.ab = $('#pAB');
    D.cursorBtn = $('#pCursorBtn');
    D.mic = $('#pMic');
    D.tune = $('#pTune');
    D.tuneHz = $('#pTuneHz');
    D.focus = $('#pFocus');
    D.focusExit = $('#pFocusExit');
    D.seek = $('#pSeek');
    D.fill = $('#pSeekFill');
    D.time = $('#pTime');
    D.total = $('#pTotal');
    D.hud = $('#pitchHud');
    D.hudNote = $('#phNote');
    D.hudCent = $('#phCent');
    D.hudNeedle = $('#phNeedle');
    D.timerEl = $('#focusTimer');
    D.focusX = $('#pFocusX');
    D.rc = $('#resultCard');
    D.rcScore = $('#rcScore');
    D.rcSub = $('#rcSub');
    D.rcLines = $('#rcLines');
    D.rcTicks = $('#rcTicks');
    D.tunePop = $('#tunePop');
    D.tpA4 = $('#tpA4');
    D.tpSlider = $('#tpSlider');
    D.tpTonic = $('#tpTonic');
    D.tpBb5 = $('#tpBb5');
    D.tpBb4 = $('#tpBb4');
    D.tpBb3 = $('#tpBb3');
    exDom();
    if (!bind.done) { bind(); bind.done = true; }
    try {
      const v = parseFloat(localStorage.getItem('dg_a4'));
      if (isFinite(v) && v >= 435 && v <= 455) {
        S.a4 = v;
        D.tpSlider.value = String(v);
      } else {
        S.a4 = 442;               // 저장된 값이 깨졌으면 기본 442Hz로 돌린다
        D.tpSlider.value = '442';
      }
      const cur = localStorage.getItem('dg_cursor');
      if (cur != null) S.cursorEnabled = cur !== '0';   // 저장된 설정(기본 ON)
      S.breathOn = localStorage.getItem('dg_breath') === '1';
    } catch (e) {}

    stop(false);
    exReset();
    S.piece = piece;
    S.tl = null;
    S.sel = 0;
    S.pos = 0;
    S.cursorOn = false;
    resetAB();
    S.session = null;
    D.rc.hidden = true;
    D.tunePop.hidden = true;
    D.total.textContent = '0:00';
    updateProgress(0);
    D.cursor.style.opacity = '0';
    setCursor(S.cursorEnabled, true);      // 버튼 표시만 맞춘다 (타임라인은 아직 없음)
    setBreath(S.breathOn, true);
    S.breaths = []; S.hardSpots = [];
    if (D.hardChips) { D.hardChips.hidden = true; D.hardChips.innerHTML = ''; }
    updateTune();
    Sound.load();
    loadTimeline(piece.no).then((tl) => {
      if (!S.piece || S.piece.no !== piece.no) return;
      if (!tl) { D.cursor.style.opacity = '0'; toast('이 곡의 연주 데이터를 불러오지 못했어요.'); return; }
      S.tl = tl;
      S.events = buildEvents(tl);
      S.breaths = computeBreaths(tl);
      S.hardSpots = computeHardSpots(tl);
      renderBreath();
      renderHardChips();
      D.total.textContent = fmt(tl.dur);
      S.sel = 0;
      S.cursorOn = false;              // ▶ 연주를 누르기 전에는 마디 표시 없음
      D.cursor.style.opacity = '0';
      drawCursor(0, true);
      syncGeometry();
    });
  }

  function close() {
    exReset();
    stop(false);
    if (S.mic.on) micOff();
    if (S.focus) setFocus(false);
    S.piece = null; S.tl = null; S.events = [];
    resetAB();
    D.rc.hidden = true; D.tunePop.hidden = true;
    clearInterval(S.countdownId);
    if (D.timerEl) D.timerEl.classList.remove('is-show');
  }

  return { open, close, syncGeometry, setFocus, startExam, endExam: () => exEnd(true),
           setMode,
           examActive: () => Ex.on,
           _S: S, _Ex: Ex, _Sound: Sound, _barAt: barAt, _draw: drawCursor };
})();
