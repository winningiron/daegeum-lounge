/* 화면 꺼짐 방지 — Screen Wake Lock
   연주·자동 스크롤·전체화면 악보처럼 화면을 계속 봐야 하는 동안 화면이 어두워지거나 꺼지지 않게 한다.

   - ScreenWake.hold('이름', true/false) 로 이유를 켜고 끈다. 여러 이유가 동시에 켜져 있으면
     하나라도 남아 있는 동안 화면 잠금을 유지한다(재생 중에 전체화면을 열고 닫아도 끊기지 않는다).
   - 정지 직후 잠깐(0.8초) 안에 다시 켜지면(배속 변경·구간 반복의 pause→start) 풀었다 잡지 않는다.
   - 탭이 다시 보이면(visibilitychange) 켜 둘 이유가 남아 있을 때 스스로 다시 잡는다.
     브라우저는 화면이 가려지면 잠금을 스스로 풀기 때문이다.
   - 지원하지 않는 브라우저(iOS 16.4 미만 등)·권한 거절·배터리 세이버에서도 조용히 넘어가
     재생·스크롤 동작에는 아무 영향이 없다. */
(function () {
  "use strict";
  if (window.ScreenWake) return;

  var GRACE = 800;                 // 정지 뒤 다시 켤 때까지 기다려 주는 시간(ms)
  var held = Object.create(null);  // 지금 켜 둘 이유들
  var count = 0;
  var sentinel = null;             // 잡아 둔 WakeLockSentinel
  var pending = false;             // request() 응답을 기다리는 중
  var offTimer = 0;

  function api() {
    try {
      return (typeof navigator !== "undefined" && navigator.wakeLock &&
              typeof navigator.wakeLock.request === "function") ? navigator.wakeLock : null;
    } catch (e) { return null; }
  }

  function request() {
    if (!count || document.visibilityState !== "visible") return;
    if (sentinel || pending) return;
    var wl = api();
    if (!wl) return;
    pending = true;
    var p;
    try { p = wl.request("screen"); }
    catch (e) { pending = false; return; }
    if (!p || typeof p.then !== "function") { pending = false; return; }
    p.then(function (s) {
      pending = false;
      sentinel = s || null;
      if (!sentinel) return;
      try {
        sentinel.addEventListener("release", function () {
          // 브라우저가 스스로 푼 경우(화면 가림·배터리) — 돌아왔을 때 다시 잡는다
          if (sentinel === s) sentinel = null;
        });
      } catch (e) { /* addEventListener 없는 목 구현 */ }
      if (!count) releaseNow();     // 기다리는 사이 연주가 끝났으면 바로 놓아 준다
    }, function () {
      pending = false;              // 권한 거절·저전력 모드 등: 조용히 포기
    });
  }

  function releaseNow() {
    var s = sentinel;
    sentinel = null;
    if (!s) return;
    try {
      var p = s.release();
      if (p && typeof p.catch === "function") p.catch(function () {});
    } catch (e) { /* 무시 */ }
  }

  function hold(name, on) {
    name = String(name || "hold");
    if (on) {
      if (offTimer) { clearTimeout(offTimer); offTimer = 0; }
      if (!held[name]) { held[name] = true; count++; }
      request();
      return;
    }
    if (held[name]) { delete held[name]; count--; }
    if (count || offTimer) return;
    offTimer = setTimeout(function () {
      offTimer = 0;
      if (!count) releaseNow();
    }, GRACE);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") request();
  });
  window.addEventListener("pageshow", function () { request(); });
  window.addEventListener("pagehide", function () { releaseNow(); });

  window.ScreenWake = {
    hold: hold,
    on: function (name) { hold(name, true); },
    off: function (name) { hold(name, false); },
    request: request,
    release: releaseNow,
    get supported() { return !!api(); },
    get active() { return count > 0; },
    get locked() { return !!sentinel; },
    get held() { return Object.keys(held); }
  };
})();
