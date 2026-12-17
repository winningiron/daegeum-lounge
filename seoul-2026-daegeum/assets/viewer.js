/* 지정곡 악보 뷰어 — 쪽 넘김 · 확대 · 전체보기 · PDF · 링크 복사 */
(function () {
  "use strict";
  var P = window.__PIECE__ || {};
  var TOTAL = P.pages || 1;
  var ZOOMS = [0, 1.25, 1.5, 2];          // 0 = 화면 폭 맞춤
  var ZLABEL = ["화면 폭", "125%", "150%", "200%"];
  var zi = 0;
  var page = 1;

  var $ = function (id) { return document.getElementById(id); };
  var img = $("pageImg");
  var stage = $("stage");
  var loading = $("loading");
  var curPage = $("curPage");
  var totalPages = $("totalPages");
  var btnPrev = $("btnPrev"), btnNext = $("btnNext");
  var btnZoomIn = $("btnZoomIn"), btnZoomOut = $("btnZoomOut"), zlabel = $("zlabel");
  var btnFs = $("btnFs"), btnShare = $("btnShare");
  var dots = $("dots");
  var fsbar = $("fsbar"), fsPrev = $("fsPrev"), fsNext = $("fsNext"), fsPage = $("fsPage"), fsTotal = $("fsTotal"), fsExit = $("fsExit");

  if (totalPages) totalPages.textContent = TOTAL;
  if (fsTotal) fsTotal.textContent = TOTAL;

  function pageSrc(n) { return (P.pagePattern || "pages/p{n}.webp").replace("{n}", n); }

  // ---------- dots ----------
  if (dots) {
    for (var i = 1; i <= TOTAL; i++) {
      (function (n) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "dot";
        b.textContent = n;
        b.setAttribute("aria-label", n + "쪽");
        b.addEventListener("click", function () { go(n); });
        dots.appendChild(b);
      })(i);
    }
  }

  // ---------- zoom ----------
  function baseWidth() {
    var cs = getComputedStyle(stage);
    var w = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var maxFit = Math.min(window.innerWidth - 24, 1100);
    return Math.max(120, Math.min(w, maxFit));
  }
  function applyZoom(keepCenter) {
    var w = zi === 0 ? baseWidth() : Math.round(baseWidth() * ZOOMS[zi]);
    img.style.width = w + "px";
    if (zlabel) zlabel.textContent = ZLABEL[zi];
    if (btnZoomOut) btnZoomOut.disabled = zi === 0;
    if (btnZoomIn) btnZoomIn.disabled = zi === ZOOMS.length - 1;
    if (keepCenter && zi > 0) {
      stage.scrollLeft = Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    } else if (zi === 0) {
      stage.scrollLeft = 0;
    }
  }
  function zoomBy(d) {
    var next = Math.max(0, Math.min(ZOOMS.length - 1, zi + d));
    if (next === zi) return;
    zi = next;
    applyZoom(true);
  }
  if (btnZoomIn) btnZoomIn.addEventListener("click", function () { zoomBy(1); });
  if (btnZoomOut) btnZoomOut.addEventListener("click", function () { zoomBy(-1); });

  // ---------- page nav ----------
  function go(n, fromHash) {
    n = Math.max(1, Math.min(TOTAL, n));
    page = n;
    if (img.getAttribute("src") !== pageSrc(n)) {
      img.classList.add("is-loading");
      if (loading) loading.classList.add("is-on");
      img.src = pageSrc(n);
      img.alt = (P.title || "악보") + " " + n + "쪽";
    }
    if (curPage) curPage.textContent = n;
    if (fsPage) fsPage.textContent = n;
    if (btnPrev) btnPrev.disabled = n === 1;
    if (btnNext) btnNext.disabled = n === TOTAL;
    if (fsPrev) fsPrev.disabled = n === 1;
    if (fsNext) fsNext.disabled = n === TOTAL;
    if (dots) Array.prototype.forEach.call(dots.children, function (b, k) {
      if (k + 1 === n) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    if (!fromHash && history.replaceState) {
      history.replaceState(null, "", location.pathname + location.search + "#p=" + n);
    }
    stage.scrollLeft = zi === 0 ? 0 : Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
    if (zi === 0) window.scrollTo({ top: 0, behavior: "auto" });
    // 다음 쪽 미리 받기
    if (n < TOTAL) { var pre = new Image(); pre.src = pageSrc(n + 1); }
    if (n > 1) { var pre2 = new Image(); pre2.src = pageSrc(n - 1); }
  }
  img.addEventListener("load", function () {
    img.classList.remove("is-loading");
    if (loading) loading.classList.remove("is-on");
    applyZoom(false);
    stage.scrollLeft = zi === 0 ? 0 : Math.max(0, (stage.scrollWidth - stage.clientWidth) / 2);
  });
  img.addEventListener("error", function () {
    if (loading) { loading.classList.add("is-on"); loading.textContent = "악보 이미지를 불러오지 못했습니다."; }
  });
  if (btnPrev) btnPrev.addEventListener("click", function () { go(page - 1); });
  if (btnNext) btnNext.addEventListener("click", function () { go(page + 1); });
  if (fsPrev) fsPrev.addEventListener("click", function () { go(page - 1); });
  if (fsNext) fsNext.addEventListener("click", function () { go(page + 1); });

  function pageFromHash() {
    var m = /(?:^|[#&])p=(\d+)/.exec(location.hash);
    return m ? parseInt(m[1], 10) : 1;
  }
  window.addEventListener("hashchange", function () {
    var n = pageFromHash();
    if (n !== page) go(n, true);
  });

  // ---------- keyboard ----------
  document.addEventListener("keydown", function (e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (e.key === "ArrowLeft") { go(page - 1); e.preventDefault(); }
    else if (e.key === "ArrowRight") { go(page + 1); e.preventDefault(); }
    else if (e.key === "+" || e.key === "=") { zoomBy(1); e.preventDefault(); }
    else if (e.key === "-" || e.key === "_") { zoomBy(-1); e.preventDefault(); }
    else if (e.key === "Escape" && isFs()) { exitFs(); }
  });

  // ---------- swipe (화면 폭 모드에서만) ----------
  var tx = 0, ty = 0, tracking = false;
  stage.addEventListener("touchstart", function (e) {
    if (e.touches.length !== 1) { tracking = false; return; }
    if (zi !== 0) { tracking = false; return; }
    tracking = true;
    tx = e.touches[0].clientX; ty = e.touches[0].clientY;
  }, { passive: true });
  stage.addEventListener("touchend", function (e) {
    if (!tracking) return;
    tracking = false;
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    var dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) go(page + 1); else go(page - 1);
    }
  }, { passive: true });

  // ---------- fullscreen ----------
  function isFs() { return document.body.classList.contains("is-fs"); }
  function enterFs() {
    if (isFs()) return;
    if (window.ScreenWake) window.ScreenWake.hold("fs", true);   // 전체화면으로 악보를 보는 동안 화면 유지
    document.body.classList.add("is-fs");
    if (fsbar) fsbar.hidden = false;
    if (btnFs) btnFs.setAttribute("aria-expanded", "true");
    var de = document.documentElement;
    try {
      if (de.requestFullscreen) { var p = de.requestFullscreen({ navigationUI: "hide" }); if (p && p.catch) p.catch(function () {}); }
      else if (de.webkitRequestFullscreen) de.webkitRequestFullscreen();
    } catch (err) {}
    requestAnimationFrame(function () { applyZoom(false); });
  }
  function exitFs() {
    if (!isFs()) return;
    if (window.ScreenWake) window.ScreenWake.hold("fs", false);
    document.body.classList.remove("is-fs");
    if (fsbar) fsbar.hidden = true;
    if (btnFs) btnFs.setAttribute("aria-expanded", "false");
    try {
      if (document.fullscreenElement && document.exitFullscreen) { var p = document.exitFullscreen(); if (p && p.catch) p.catch(function () {}); }
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (err) {}
    requestAnimationFrame(function () { applyZoom(false); });
  }
  document.addEventListener("fullscreenchange", function () {
    if (isFs() && !document.fullscreenElement) exitFs();
  });
  document.addEventListener("webkitfullscreenchange", function () {
    if (isFs() && !document.webkitFullscreenElement) exitFs();
  });
  if (btnFs) btnFs.addEventListener("click", function () { if (isFs()) exitFs(); else enterFs(); });
  if (fsExit) fsExit.addEventListener("click", exitFs);

  // ---------- share ----------
  var toast = $("toast"), toastTimer = 0;
  function showToast(msg) {
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toast.classList.remove("is-on"); }, 2200);
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (err) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }
  if (btnShare) btnShare.addEventListener("click", function () {
    var url = location.href.split("#")[0] + "#p=" + page;
    copyText(url).then(function (ok) {
      showToast(ok ? "쪽 링크를 복사했습니다 · " + page + "쪽" : "링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.");
    });
  });

  // ---------- resize ----------
  var rzTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(rzTimer);
    rzTimer = setTimeout(function () { applyZoom(false); }, 120);
  });

  // ---------- boot ----------
  go(pageFromHash() || 1, true);
})();
