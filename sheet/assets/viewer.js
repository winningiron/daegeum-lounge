/* 대금 명인 라운지 — 원본 악보 뷰어 (공용)
   · 보기: 쪽 이미지 이어보기(WebP) · 쪽 넘김 · 확대(화면 폭/125/150/200/300%) · 전체화면
   · 연습: ▶ 스크롤 시작(속도) · 메트로놈(BPM −/＋ · 박자) · Screen Wake Lock
   · 보내기: 📤 공유 / 보내기(Web Share → 안 되면 링크 복사) · 🔗 링크 복사 · 📖 PDF 열기 · ⬇ PDF 저장
   페이지마다 <script>window.__SHEET__ = { pages, title, bpm, meter, ... }</script> 로 설정을 받는다. */
(function () {
  "use strict";
  var P = window.__SHEET__ || {};
  var $ = function (id) { return document.getElementById(id); };
  var figEls = Array.prototype.slice.call(document.querySelectorAll("#pages .page"));
  var TOTAL = Number(P.pages) || figEls.length || 1;

  var stage = $("stage"), pages = $("pages");
  var btnPrev = $("btnPrev"), btnNext = $("btnNext"), curPageEl = $("curPage"), totalPagesEl = $("totalPages");
  var btnZoomIn = $("btnZoomIn"), btnZoomOut = $("btnZoomOut"), zlabel = $("zlabel");
  var btnShare = $("btnShare"), btnShare2 = $("btnShare2"), btnCopy = $("btnCopy");
  var btnFs = $("btnFs"), fsExit = $("fsExit");
  var btnAuto = $("btnAuto"), speedRange = $("scrollSpeed"), speedOut = $("speedOut");
  var btnMetro = $("btnMetro"), bpmDown = $("bpmDown"), bpmUp = $("bpmUp"), bpmValEl = $("bpmVal"), bpmUnitEl = $("bpmUnit"), meterSel = $("meterSel");
  var dotsEl = $("dots"), toastEl = $("toast"), toolbarEl = $("toolbar");

  if (totalPagesEl) totalPagesEl.textContent = TOTAL;
  var page = 1;

  /* ---------------- toast / copy ---------------- */
  var toastTimer = 0;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove("is-on"); }, 2400);
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    ta.style.top = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  function pageUrl() { return location.href.split("#")[0] + "#p=" + page; }
  function doCopy() {
    copyText(pageUrl()).then(function (ok) {
      showToast(ok ? ("링크를 복사했습니다 · " + page + "쪽") : "링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.");
    });
  }
  function doShare() {
    var url = pageUrl();
    var title = (P.title ? P.title + " · " : "") + "대금 명인 라운지";
    if (navigator.share) {
      try {
        var r = navigator.share({ title: title, text: title, url: url });
        if (r && typeof r.then === "function") {
          r.then(function () { showToast("공유했습니다"); }, function (err) {
            if (err && err.name === "AbortError") return;
            doCopy();
          });
        }
        return;
      } catch (e) { /* 아래 링크 복사로 */ }
    }
    doCopy();
  }
  if (btnShare) btnShare.addEventListener("click", doShare);
  if (btnShare2) btnShare2.addEventListener("click", doShare);
  if (btnCopy) btnCopy.addEventListener("click", doCopy);

  /* ---------------- scroll helpers (일반 창 ↔ 전체화면) ---------------- */
  function isFs() { return document.body.classList.contains("is-fs"); }
  function scroller() { return isFs() ? stage : null; }
  function getY() { var s = scroller(); if (s) return s.scrollTop; return window.pageYOffset || document.documentElement.scrollTop || 0; }
  function setY(y) { var s = scroller(); if (s) s.scrollTop = Math.max(0, y); else window.scrollTo(0, Math.max(0, y)); }
  function maxY() {
    var s = scroller();
    if (s) return Math.max(0, s.scrollHeight - s.clientHeight);
    return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  }
  function stickyH() { if (isFs()) return 0; return toolbarEl ? toolbarEl.offsetHeight : 0; }
  function pageTop(n) {
    var fig = figEls[n - 1];
    if (!fig) return 0;
    var r = fig.getBoundingClientRect();
    var s = scroller();
    if (s) { var sr = s.getBoundingClientRect(); return r.top - sr.top + s.scrollTop; }
    return r.top + getY();
  }

  /* ---------------- dots ---------------- */
  if (dotsEl) {
    dotsEl.innerHTML = "";
    for (var di = 1; di <= TOTAL; di++) {
      (function (n) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "dot";
        b.textContent = n;
        b.setAttribute("aria-label", n + "쪽");
        b.addEventListener("click", function () { goPage(n); });
        dotsEl.appendChild(b);
      })(di);
    }
  }
  function paintDots() {
    if (!dotsEl) return;
    Array.prototype.forEach.call(dotsEl.children, function (b, k) {
      if (k + 1 === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
  }

  /* ---------------- zoom ---------------- */
  var ZOOMS = [1, 1.25, 1.5, 2, 3];
  var ZLABEL = ["화면 폭", "125%", "150%", "200%", "300%"];
  var zi = 0;
  function applyZoom() {
    if (pages) pages.style.setProperty("--pz", String(ZOOMS[zi]));
    if (zlabel) zlabel.textContent = ZLABEL[zi];
    if (btnZoomOut) btnZoomOut.disabled = zi === 0;
    if (btnZoomIn) btnZoomIn.disabled = zi === ZOOMS.length - 1;
  }
  function zoomBy(d) {
    var next = Math.max(0, Math.min(ZOOMS.length - 1, zi + d));
    if (next === zi) return;
    zi = next;
    applyZoom();
  }
  if (btnZoomIn) btnZoomIn.addEventListener("click", function () { zoomBy(1); });
  if (btnZoomOut) btnZoomOut.addEventListener("click", function () { zoomBy(-1); });

  /* ---------------- page nav ---------------- */
  function scrollToPage(n, smooth) {
    var y = Math.max(0, pageTop(n) - stickyH() - 6);
    var behavior = smooth === false ? "auto" : "smooth";
    var s = scroller();
    if (s) s.scrollTo({ top: y, behavior: behavior });
    else window.scrollTo({ top: y, behavior: behavior });
  }
  function goPage(n, opts) {
    opts = opts || {};
    n = Math.max(1, Math.min(TOTAL, n | 0));
    page = n;
    if (curPageEl) curPageEl.textContent = n;
    if (btnPrev) btnPrev.disabled = n === 1;
    if (btnNext) btnNext.disabled = n === TOTAL;
    paintDots();
    scrollToPage(n, opts.smooth !== false);
    if (stage) stage.scrollLeft = 0;
    if (!opts.noHash && history.replaceState) {
      try { history.replaceState(null, "", location.pathname + location.search + "#p=" + n); } catch (e) { /* 무시 */ }
    }
  }
  if (btnPrev) btnPrev.addEventListener("click", function () { goPage(page - 1); });
  if (btnNext) btnNext.addEventListener("click", function () { goPage(page + 1); });

  var scrollPending = false;
  function onScroll() {
    if (scrollPending) return;
    scrollPending = true;
    requestAnimationFrame(function () {
      scrollPending = false;
      var y = getY() + stickyH() + 40;
      var p = 1;
      for (var i = 0; i < TOTAL; i++) {
        if (pageTop(i + 1) <= y) p = i + 1; else break;
      }
      if (getY() >= maxY() - 4) p = TOTAL;
      if (p !== page) {
        page = p;
        if (curPageEl) curPageEl.textContent = p;
        if (btnPrev) btnPrev.disabled = p === 1;
        if (btnNext) btnNext.disabled = p === TOTAL;
        paintDots();
      }
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  if (stage) stage.addEventListener("scroll", function () { if (isFs()) onScroll(); }, { passive: true });

  function pageFromHash() {
    var m = /(?:^|[#&])p=(\d+)/.exec(location.hash);
    return m ? parseInt(m[1], 10) : 1;
  }
  window.addEventListener("hashchange", function () {
    var n = pageFromHash();
    if (n !== page) goPage(n, { noHash: true });
  });

  /* ---------------- fullscreen ---------------- */
  function enterFs() {
    if (isFs()) return;
    var keep = page;
    document.body.classList.add("is-fs");
    if (btnFs) btnFs.setAttribute("aria-expanded", "true");
    if (window.ScreenWake) window.ScreenWake.hold("fs", true);
    var de = document.documentElement;
    try {
      if (de.requestFullscreen) { var pr = de.requestFullscreen({ navigationUI: "hide" }); if (pr && pr.catch) pr.catch(function () {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (e) { /* Fullscreen API 미지원·거부 시 CSS 전체화면으로 계속 */ }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        applyZoom();
        goPage(keep, { smooth: false, noHash: true });
        autoY = getY(); autoSet = autoY; autoLast = 0;
      });
    });
  }
  function exitFs() {
    if (!isFs()) return;
    var keep = page;
    document.body.classList.remove("is-fs");
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    if (window.ScreenWake) window.ScreenWake.hold("fs", false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) { var pr = document.exitFullscreen(); if (pr && pr.catch) pr.catch(function () {}); }
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) { /* 무시 */ }
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        applyZoom();
        goPage(keep, { smooth: false, noHash: true });
        autoY = getY(); autoSet = autoY; autoLast = 0;
      });
    });
  }
  document.addEventListener("fullscreenchange", function () {
    if (isFs() && !document.fullscreenElement) exitFs();
  });
  document.addEventListener("webkitfullscreenchange", function () {
    if (isFs() && !document.webkitFullscreenElement) exitFs();
  });
  if (btnFs) btnFs.addEventListener("click", function () { if (isFs()) exitFs(); else enterFs(); });
  if (fsExit) fsExit.addEventListener("click", exitFs);

  /* ---------------- keyboard ---------------- */
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t && t.tagName && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if (e.key === "ArrowLeft") { goPage(page - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { goPage(page + 1); e.preventDefault(); }
    else if (e.key === "+" || e.key === "=") { zoomBy(1); e.preventDefault(); }
    else if (e.key === "-" || e.key === "_") { zoomBy(-1); e.preventDefault(); }
    else if (e.key === "Escape" && isFs()) { exitFs(); }
    else if (e.code === "Space" && !(t && t.tagName === "BUTTON")) { toggleAuto(); e.preventDefault(); }
  });

  /* ---------------- 자동 스크롤 ---------------- */
  var BASE_PERPAGE_S = 45;      // 1.0× 일 때 한 쪽을 내려가는 시간(초)
  var autoOn = false, autoRaf = 0, autoLast = 0, autoY = 0, autoSet = 0;

  function getRate() { var v = speedRange ? parseFloat(speedRange.value) : 1; return (v > 0) ? v : 1; }
  function fmtRate(r) { return String(Math.round(r * 100) / 100) + "×"; }
  function paintSpeed() { if (speedOut) speedOut.textContent = fmtRate(getRate()); }
  function autoSpeed() {
    var avg = (pages ? pages.scrollHeight : 1000) / TOTAL;
    if (!(avg > 50)) avg = 1000;
    return avg / (BASE_PERPAGE_S / getRate());   // px / s
  }
  function paintAuto() {
    if (!btnAuto) return;
    btnAuto.textContent = autoOn ? "⏸ 정지" : "▶ 스크롤 시작";
    btnAuto.setAttribute("aria-pressed", autoOn ? "true" : "false");
    btnAuto.setAttribute("aria-label", autoOn ? "스크롤 정지" : "스크롤 시작");
    btnAuto.classList.toggle("on", autoOn);
  }
  function autoStep(t) {
    if (!autoOn) return;
    if (!autoLast) autoLast = t;
    var dt = (t - autoLast) / 1000;
    autoLast = t;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.25) dt = 0.25;
    var actual = getY();
    if (Math.abs(actual - autoSet) > 2) { autoY = actual; }   // 손으로 옮긴 자리에서 이어감
    autoY += autoSpeed() * dt;
    var mx = maxY();
    if (autoY >= mx) { setY(mx); autoSet = getY(); autoStop(true); return; }
    setY(autoY); autoSet = getY();
    autoRaf = requestAnimationFrame(autoStep);
  }
  function autoStart() {
    if (autoOn) return;
    if (getY() >= maxY() - 4) { setY(0); autoY = 0; }
    autoOn = true; autoLast = 0; autoY = getY(); autoSet = autoY;
    paintAuto();
    autoRaf = requestAnimationFrame(autoStep);
    if (window.ScreenWake) window.ScreenWake.hold("autoscroll", true);
  }
  function autoStop(ended) {
    if (!autoOn) return;
    autoOn = false;
    if (autoRaf) cancelAnimationFrame(autoRaf);
    autoRaf = 0; autoLast = 0;
    paintAuto();
    if (window.ScreenWake) window.ScreenWake.hold("autoscroll", false);
    if (ended) showToast("마지막 쪽까지 왔습니다");
  }
  function toggleAuto() { if (autoOn) autoStop(false); else autoStart(); }
  if (btnAuto) btnAuto.addEventListener("click", toggleAuto);
  if (speedRange) speedRange.addEventListener("input", paintSpeed);

  /* ---------------- 메트로놈 ---------------- */
  var METERS = {
    "4/4": { pat: [2, 0, 1, 0], unit: "♩" },
    "3/4": { pat: [2, 0, 0], unit: "♩" },
    "2/4": { pat: [2, 0], unit: "♩" },
    "6/8": { pat: [2, 1], unit: "♩." },
    "9/8": { pat: [2, 1, 1], unit: "♩." },
    "12/8": { pat: [2, 1, 1, 1], unit: "♩." }
  };
  var bpm = Math.max(30, Math.min(240, Math.round(Number(P.bpm) || 60)));
  var ac = null, metroOn = false, metroTimer = 0, nextT = 0, beat = 0;

  if (meterSel && P.meter && METERS[P.meter]) meterSel.value = P.meter;
  function meter() { return METERS[meterSel ? meterSel.value : "4/4"] || METERS["4/4"]; }
  function paintBpm() {
    if (bpmValEl) bpmValEl.textContent = bpm;
    if (bpmUnitEl) bpmUnitEl.textContent = meter().unit;
  }
  function paintMetro() {
    if (!btnMetro) return;
    btnMetro.setAttribute("aria-pressed", metroOn ? "true" : "false");
    btnMetro.setAttribute("aria-label", metroOn ? "메트로놈 끄기" : "메트로놈 켜기");
  }
  function ensureAC() {
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ac = new AC(); } catch (e) { ac = null; }
    }
    if (ac && ac.state === "suspended") { try { ac.resume(); } catch (e) {} }
    return ac;
  }
  function clickAt(t, w) {
    if (!ac) return;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = "square";
    o.frequency.value = (w === 2) ? 1320 : (w === 1) ? 990 : 820;
    var peak = (w === 2) ? 0.42 : (w === 1) ? 0.26 : 0.18;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    o.connect(g);
    g.connect(ac.destination);
    o.start(t);
    o.stop(t + 0.07);
  }
  function sched() {
    if (!metroOn || !ac) return;
    var now = ac.currentTime;
    if (nextT < now) nextT = now + 0.06;
    while (nextT < now + 0.2) {
      var m = meter();
      var w = m.pat[beat % m.pat.length];
      clickAt(nextT, w);
      beat++;
      nextT += 60 / bpm;
    }
    metroTimer = setTimeout(sched, 32);
  }
  function metroStart() {
    if (metroOn) return;
    if (!ensureAC()) { showToast("이 브라우저에서는 소리를 낼 수 없습니다."); return; }
    metroOn = true; beat = 0; nextT = 0;
    sched();
    paintMetro();
    if (window.ScreenWake) window.ScreenWake.hold("metro", true);
  }
  function metroStop() {
    if (!metroOn) return;
    metroOn = false;
    clearTimeout(metroTimer); metroTimer = 0;
    paintMetro();
    if (window.ScreenWake) window.ScreenWake.hold("metro", false);
  }
  function toggleMetro() { if (metroOn) metroStop(); else metroStart(); }
  if (btnMetro) btnMetro.addEventListener("click", toggleMetro);

  function bindRepeat(btn, fn) {
    if (!btn) return;
    var to = 0, iv = 0;
    function stop() { clearTimeout(to); clearInterval(iv); to = 0; iv = 0; }
    btn.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      fn();
      to = setTimeout(function () { iv = setInterval(fn, 65); }, 420);
    });
    ["pointerup", "pointercancel", "pointerleave", "blur"].forEach(function (ev) { btn.addEventListener(ev, stop); });
    btn.addEventListener("click", function (e) { if (e.detail === 0) fn(); });   // 키보드 Enter/Space
  }
  function setBpm(v) { bpm = Math.max(30, Math.min(240, v)); paintBpm(); }
  bindRepeat(bpmDown, function () { setBpm(bpm - 1); });
  bindRepeat(bpmUp, function () { setBpm(bpm + 1); });
  if (meterSel) meterSel.addEventListener("change", function () { beat = 0; paintBpm(); });

  /* ---------------- boot ---------------- */
  applyZoom();
  paintSpeed();
  paintBpm();
  paintAuto();
  paintMetro();
  goPage(pageFromHash(), { smooth: false, noHash: true });
  window.addEventListener("resize", function () {
    if (autoOn) { autoY = getY(); autoSet = autoY; }
  });
  window.addEventListener("load", function () { onScroll(); });

  window.SheetViewer = {
    state: function () {
      return {
        page: page, pages: TOTAL, autoOn: autoOn, rate: getRate(), speedPxSec: Math.round(autoSpeed() * 10) / 10,
        fs: isFs(), zoom: ZOOMS[zi], bpm: bpm, metroOn: metroOn,
        meter: meterSel ? meterSel.value : null, y: Math.round(getY()), maxY: Math.round(maxY()),
        wake: window.ScreenWake ? window.ScreenWake.held : null
      };
    },
    goPage: function (n) { goPage(n, { smooth: false }); },
    autoStart: autoStart, autoStop: autoStop, enterFs: enterFs, exitFs: exitFs
  };
})();
