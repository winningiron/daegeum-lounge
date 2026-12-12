/* 이생강류 대금산조 — 실시간 음높이(피치) 시프터 (WSOLA 방식)
   ────────────────────────────────────────────────────────────────
   · 실제 음원(🎧)을 들으며 내 대금에 맞춰 음높이만 ±2반음 옮긴다.
   · 재생 속도는 <audio> 요소의 playbackRate 가 맡고(브라우저가 음높이를 보존한다),
     이 모듈은 음높이만 따로 옮긴다 → 속도와 음높이가 서로 간섭하지 않는다.
   · 같은 파일을 두 곳에서 함께 쓴다.
       1) AudioWorklet 스레드: registerProcessor("pitch-shift")  (모바일 Chrome·Safari)
       2) 메인 스레드(구형 브라우저 폴백): window.PitchShift.createFallback() → ScriptProcessor
   · 외부 라이브러리 없음(CDN 장애 없이 오프라인 동작).
   ────────────────────────────────────────────────────────────────
   알고리즘: 프레임 N(23ms)·홉 N/2·Hann 창의 겹침덧셈(OLA).
     프레임 k 는 출력 [kH, kH+N) 에 놓고, 그 안에서 입력을 a배 속도로
     읽어(선형보간) 음높이를 a배로 만든다. 입력을 읽는 시작점은 kH 근처
     ±tol 안에서 '앞 프레임의 이어짐'과 가장 비슷한 곳(상호상관)을 골라
     파형이 어긋나 들리지 않게 한다(WSOLA). 홉은 N/2 로 고정이라
     겹침 창 합이 언제나 정확히 1 → 음높이를 바꾸는 순간에도 클릭이 없다.
   출력은 H표본 블록 단위로 만든다(프레임 앞절반 + 앞 프레임 뒷절반). */
(function (global) {
  "use strict";

  var TAU = Math.PI * 2;

  function PitchShiftCore(sampleRate, opts) {
    opts = opts || {};
    var N = opts.frame || 1024;
    if (N % 2) N++;
    this.sr = sampleRate || 44100;
    this.N = N;
    this.H = N >> 1;
    this.tol = opts.tol || 192;              // 상호상관 탐색 범위(±표본)
    this.ol = opts.ol || 320;                // 상호상관 창(표본, 낮은 음 한 주기 이상)
    this.win = new Float32Array(N);
    for (var j = 0; j < N; j++) this.win[j] = 0.5 - 0.5 * Math.cos(TAU * j / N);

    this.fr = new Float32Array(N);           // 지금 프레임(창을 곱한 입력)
    this.tail = new Float32Array(this.H);    // 앞 프레임의 뒷절반
    this.blk = new Float32Array(this.H);     // 지금 내보낼 출력 블록
    this.ref = new Float32Array(this.ol);    // 앞 프레임 겹침 구간 파형

    // 프레임 하나를 만들려면 읽기 시작점에서 a*N 표본까지 입력이 미리 있어야 한다.
    // 최대 비율(1.15배)을 넣어 두어 음높이를 올리는 순간에도 밀리지 않게 한다.
    this.need = this.tol + Math.ceil(1.15 * N) + 2;
    this.delay = this.need + 4;              // 그만큼 출력이 늦게 나간다

    var rin = 1;
    while (rin < 8192 + this.need + N) rin <<= 1;   // 한 번에 8192표본이 들어와도 넉넉히
    this.inRing = new Float32Array(rin);
    this.inMask = rin - 1;
    this.reset(1);
  }

  PitchShiftCore.prototype.reset = function (ratio) {
    this.inRing.fill(0);
    this.fr.fill(0);
    this.tail.fill(0);
    this.blk.fill(0);
    this.ref.fill(0);
    this.inAbs = 0;            // 지금까지 들어온 입력 표본 수
    this.outPos = -this.delay; // 다음에 내보낼 출력 위치(음수 = 지연분)
    this.ideal = -this.H;      // 다음 프레임의 기준 시작 위치
    this.blkK = -2;            // blk 가 담고 있는 블록 번호
    this.hasPrev = false;
    this.underruns = 0;        // 입력이 모자라 비운 표본 수(정상 재생 중에는 0)
    this.a = ratio || 1;       // 지금 적용 중인 음높이 비율(부드럽게 따라감)
    this.aTarget = ratio || 1;
    this.sa = -this.H;
    return this;
  };

  PitchShiftCore.prototype.setRatio = function (r) {
    r = Number(r);
    if (!(r > 0.25 && r < 4)) return;
    if (r === this.aTarget) return;
    this.aTarget = r;
    if (!this.hasPrev) this.a = r;           // 첫 프레임은 바로 적용
  };

  // 입력 링에서 소수 위치를 선형보간으로 읽는다
  PitchShiftCore.prototype._read = function (pos) {
    var i = Math.floor(pos), f = pos - i;
    var m = this.inMask, r = this.inRing;
    var x0 = r[i & m], x1 = r[(i + 1) & m];
    return x0 + (x1 - x0) * f;
  };

  // 프레임 하나를 창 곱한 입력으로 만든다(출력 위치는 ideal…ideal+N)
  PitchShiftCore.prototype._renderFrame = function () {
    var N = this.N, H = this.H, tol = this.tol, ol = this.ol, ref = this.ref;
    var step = 0.008, tgt = this.aTarget;
    if (tgt > this.a + step) this.a += step;
    else if (tgt < this.a - step) this.a -= step;
    else this.a = tgt;
    var a = this.a, ideal = this.ideal, sa = ideal, d, t;

    // 앞 프레임이 끝난 지점과 파형이 가장 잘 이어지는 읽기 시작점 찾기
    if (this.hasPrev && Math.abs(a - 1) > 1e-4) {
      var refE = 0;
      for (t = 0; t < ol; t++) refE += ref[t] * ref[t];
      if (refE > 1e-7) {                       // 무음 구간에서는 탐색하지 않는다
        var sc = new Float64Array(2 * tol + 1);
        var best = -Infinity, bi = tol;
        // d = 0(원래 자리)부터 평가해, 동점이면 원래 자리를 고른다
        for (var n = 0; n <= tol; n += 2) {
          for (var sign = (n === 0 ? 1 : 0); sign < 2; sign++) {
            d = n === 0 ? 0 : (sign ? -n : n);
            var s = ideal + d, num = 0, den = 0;
            for (t = 0; t < ol; t += 2) {
              var v = this._read(s + a * t);
              num += v * ref[t];
              den += v * v;
            }
            var S = den > 1e-9 ? num / Math.sqrt(den) : 0;
            sc[d + tol] = S;
            if (S > best) { best = S; bi = d + tol; }
          }
        }
        var delta = bi - tol;
        // 봉우리를 포물선으로 보간해 표본 이하 정밀도까지 맞춘다
        if (bi >= 2 && bi <= 2 * tol - 2) {
          var y0 = sc[bi - 2], y1 = sc[bi], y2 = sc[bi + 2];
          var den2 = y0 - 2 * y1 + y2;
          if (Math.abs(den2) > 1e-12) {
            var off = (y0 - y2) / den2;
            if (isFinite(off) && Math.abs(off) <= 2) delta += off;
          }
        }
        sa = ideal + delta;
      }
    }

    var w = this.win, fr = this.fr, j;
    for (j = 0; j < N; j++) fr[j] = w[j] * this._read(sa + a * j);
    for (j = 0; j < ol; j++) ref[j] = this._read(sa + a * (H + j));  // 다음 프레임이 이어받을 기준
    this.sa = sa;
    this.hasPrev = true;
  };

  // 출력 블록 하나(H표본)를 만든다: 이번 프레임 앞절반 + 앞 프레임 뒷절반
  PitchShiftCore.prototype._produce = function () {
    this._renderFrame();
    var H = this.H, fr = this.fr, tail = this.tail, blk = this.blk, j;
    for (j = 0; j < H; j++) blk[j] = fr[j] + tail[j];
    for (j = 0; j < H; j++) tail[j] = fr[H + j];
    this.ideal += H;
    this.blkK += 1;
  };

  /* 입력 n표본을 받아 같은 수의 출력을 낸다.
     입력이 없으면(null) 무음 n표본으로 처리한다. */
  PitchShiftCore.prototype.process = function (inp, out, n) {
    n = n || (inp ? inp.length : out.length);
    var rin = this.inRing, im = this.inMask, base = this.inAbs, i;
    if (inp) {
      for (i = 0; i < n; i++) rin[(base + i) & im] = inp[i];
    } else {
      for (i = 0; i < n; i++) rin[(base + i) & im] = 0;
    }
    this.inAbs = base + n;

    var H = this.H, blk = this.blk, p0 = this.outPos, under = 0, guard = 0;
    for (var k = 0; k < n; k++) {
      var p = p0 + k;
      if (p < 0) { out[k] = 0; continue; }          // 지연분(맨 처음)
      var bi = Math.floor(p / H);
      while (this.blkK < bi && guard++ < 1048576) {
        if (this.inAbs < this.ideal + this.need) break;   // 아직 입력이 모자람
        this._produce();
      }
      if (this.blkK < bi) { out[k] = 0; under++; continue; }
      out[k] = blk[p - bi * H];
    }
    this.underruns += under;
    this.outPos = p0 + n;
    return out;
  };

  global.PitchShiftCore = PitchShiftCore;

  /* ── AudioWorklet (모바일 Chrome·Safari) ───────────────────────── */
  if (typeof AudioWorkletProcessor !== "undefined" && typeof registerProcessor === "function") {
    var PitchShiftProcessor = class extends AudioWorkletProcessor {
      constructor(options) {
        super();
        var o = (options && options.processorOptions) || {};
        this.core = new PitchShiftCore(sampleRate, { frame: o.frame || 1024 });
        this.mono = new Float32Array(128);
        this.mix = new Float32Array(128);
        this.port.onmessage = (e) => {
          var d = e.data || {};
          if (typeof d.ratio === "number") this.core.setRatio(d.ratio);
          if (d.reset) this.core.reset(this.core.aTarget);
          if (d.probe) this.port.postMessage({
            ok: true, kind: "worklet", a: this.core.a, aTarget: this.core.aTarget,
            delay: this.core.delay, underruns: this.core.underruns
          });
        };
      }
      process(inputs, outputs) {
        var out = outputs[0];
        if (!out || !out.length) return true;
        var n = out[0].length;
        if (this.mix.length !== n) { this.mix = new Float32Array(n); this.mono = new Float32Array(n); }
        var mono = this.mono, inp = inputs[0], ch, i;
        if (!inp || !inp.length) {
          this.core.process(null, mono, n);
        } else if (inp.length === 1) {
          this.core.process(inp[0], mono, n);
        } else {
          var mix = this.mix;
          mix.set(inp[0]);
          for (ch = 1; ch < inp.length; ch++) {
            var d = inp[ch];
            for (i = 0; i < n; i++) mix[i] += d[i];
          }
          var g = 1 / inp.length;
          for (i = 0; i < n; i++) mix[i] *= g;
          this.core.process(mix, mono, n);
        }
        for (var o = 0; o < out.length; o++) out[o].set(mono);
        return true;
      }
    };
    registerProcessor("pitch-shift", PitchShiftProcessor);
  }

  /* ── ScriptProcessor 폴백 (AudioWorklet 없는 브라우저) ─────────── */
  if (typeof window !== "undefined") {
    window.PitchShift = {
      createFallback: function (ctx, ratio, bufferSize) {
        var size = bufferSize || 4096;
        var node = ctx.createScriptProcessor(size, 1, 2);
        var core = new PitchShiftCore(ctx.sampleRate, { frame: 1024 });
        core.setRatio(ratio || 1);
        var mono = new Float32Array(size);
        node.onaudioprocess = function (e) {
          var inb = e.inputBuffer, outb = e.outputBuffer, len = outb.length;
          if (mono.length !== len) mono = new Float32Array(len);
          core.process(inb.numberOfChannels ? inb.getChannelData(0) : null, mono, len);
          for (var c = 0; c < outb.numberOfChannels; c++) outb.getChannelData(c).set(mono);
        };
        node.core = core;
        node.kind = "script";
        return node;
      }
    };
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
