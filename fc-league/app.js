/* ⚽ FC 미니리그 라운지 — app.js
 * Firebase RTDB 실시간 동기화 + localStorage 폴백, 전수 시뮬레이션 순위, Gemini 스크린샷 인식
 */
(function () {
  'use strict';

  // ─────────────────────────── 상수
  var LS_STATE = 'fcleague.state.v1';
  var LS_DIRTY = 'fcleague.dirty.v1';
  var LS_FB = 'fcleague.fb.v1';
  var LS_GEMINI = 'fcleague.gemini.v1';
  var LS_LOCAL = 'fcleague.local.v1';
  var LS_ROSTER = 'fcleague.roster.v1';
  var SS_CEREMONY = 'fcleague.ceremony.v1';
  var LS_THEME = 'fcleague.theme.v1';
  var FB_PATH = 'fc-league/state';
  var FB_VER = '10.12.2';
  var SIM_LIMIT = 60000;

  // ─────────────────────────── 기본 연결 (승철 님 Firebase 프로젝트 fc-league-sync)
  // 이 라운지 전용 Firebase. 별도 설정(#cfg=·localStorage)이 없으면 이 값으로 바로 실시간 동기화된다.
  // 친구들은 링크만 열면 되고, 설정 모달의 [연결 해제]를 누른 브라우저만 로컬 테스트 모드로 남는다.
  var DEFAULT_FB = {
    apiKey: 'AIzaSyBoXgzu-pdP68Fqv5j_hx3Ki8dtEuZhoQU',
    authDomain: 'fc-league-sync.firebaseapp.com',
    databaseURL: 'https://fc-league-sync-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'fc-league-sync',
    storageBucket: 'fc-league-sync.firebasestorage.app',
    messagingSenderId: '625282427868',
    appId: '1:625282427868:web:c81a9c4c827d4dde35fd19'
  };
  var LS_FB_OFF = 'fcleague.fboff.v1'; // 설정 모달에서 [연결 해제]를 누른 브라우저 표시

  var PRESETS = [
    { name: '승철', aliases: ['중요무형유산', 'winningiron'] },
    { name: '재혁', aliases: ['산토리생맥주'] },
    { name: '길룡', aliases: ['나는나는룡'] },
    { name: '석주', aliases: ['번뇌의삶'] }
  ];

  // 새 리그 참가자 칩 풀 (기본 4명 + 자주 하는 사람). 직접 추가한 이름도 여기에 합쳐진다.
  var POOL = [
    { name: '승철', aliases: ['중요무형유산', 'winningiron'] },
    { name: '석주', aliases: ['번뇌의삶'] },
    { name: '길룡', aliases: ['나는나는룡'] },
    { name: '재혁', aliases: ['산토리생맥주'] },
    { name: '승현', aliases: [] },
    { name: '건희', aliases: [] },
    { name: '병철', aliases: [] }
  ];

  var OCR_PROMPT = [
    'You are reading an EA Sports FC Online (FIFA) match highlight screenshot.',
    'Return ONLY JSON: {"score_left":number|null,"score_right":number|null,"player_left":string|null,"player_right":string|null,"confidence":"high"|"low"}.',
    'The final score is the pair of very large white numbers in the middle of the image (e.g. "6 - 2").',
    'player_left / player_right are the club-owner nicknames printed under each club crest (e.g. "267 산토리생맥주").',
    'IMPORTANT: small numbers printed next to a nickname are user levels (e.g. 267, 567, 1472, 887) — never treat them as scores.',
    'Ignore goal-scorer names and minute numbers at the bottom.'
  ].join(' ');

  // ─────────────────────────── 유틸
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function uid() { return Math.random().toString(36).slice(2, 9); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function signed(n) { return (n > 0 ? '+' : '') + n; }
  function pct(p) {
    if (!isFinite(p)) return '—';
    var v = p * 100;
    if (v === 0 || v === 100) return Math.round(v) + '%';
    return (Math.round(v * 10) / 10).toFixed( Math.round(v*10)%10===0 ? 0 : 1 ) + '%';
  }
  function kstDate(d) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
  }
  function kstMonth() { return kstDate().slice(0, 7); }
  function timeLabel(ms) {
    if (!ms) return '';
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  }
  function autoName(dateStr, round) {
    var p = dateStr.split('-');
    return p[0] + '년 ' + Number(p[1]) + '월 ' + Number(p[2]) + '일 ' + round + '차 리그';
  }
  function normText(s) { return String(s || '').toLowerCase().replace(/[0-9\s\-_.·]+/g, ''); }
  function b64enc(s) {
    var bytes = new TextEncoder().encode(s), bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function b64dec(s) {
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    var bin = atob(s), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 2400);
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 400);
  }

  // ─────────────────────────── 상태
  var state = null;
  var fbStatus = 'off'; // off | connecting | live | err
  var fbApp = null, rtdb = null, fbConnRef = null, fbWatching = false, fbCfgActive = null;
  var scoreState = { matchId: null, a: null, b: null };
  var pendingCapture = null;
  var draftParticipants = null;
  var rosterPromptAuto = false; // 참가자 선택 창을 첫 방문 때문에 자동으로 띄웠는지(서버 리그가 오면 닫아 준다)
  var hallMonth = kstMonth();
  var cache = { key: '', rows: null };
  var booted = false;
  var hadLocalState = false; // 이 브라우저에 저장된 리그가 이미 있었는지
  var dirty = false;         // 이 브라우저에서 아직 원격에 못 보낸 변경이 있는지

  function localCfg() {
    try { return JSON.parse(localStorage.getItem(LS_LOCAL) || '{}') || {}; } catch (e) { return {}; }
  }
  function setLocalCfg(patch) {
    var o = localCfg();
    Object.keys(patch).forEach(function (k) { o[k] = patch[k]; });
    try { localStorage.setItem(LS_LOCAL, JSON.stringify(o)); } catch (e) {}
  }
  // 누구나 결과 입력·수정·순서 변경 가능 (PIN 잠금 없음)
  function canEdit() { return true; }
  function editorName() { return localCfg().adminName || '참가자'; }

  // ─────────────────────────── 테마 (라이트 기본 / 다크 전환)
  function currentTheme() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }
  function applyTheme(t, persist) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#080b11' : '#f2f5f9');
    var b = $('#btnTheme');
    if (b) {
      var label = t === 'dark' ? '라이트 테마로 전환' : '다크 테마로 전환';
      b.textContent = t === 'dark' ? '☀️' : '🌙';
      b.setAttribute('aria-label', label);
      b.title = label;
    }
    if (persist) { try { localStorage.setItem(LS_THEME, t); } catch (e) {} }
  }

  function freshLeague(participants, opts) {
    opts = opts || {};
    var date = opts.date || kstDate();
    var round = opts.round || 1;
    return {
      id: uid(),
      name: opts.name || autoName(date, round),
      date: date,
      round: round,
      createdAt: Date.now(),
      participants: participants.map(function (p) { return { id: p.id, name: p.name, aliases: (p.aliases || []).slice(), late: !!p.late }; }),
      matches: buildSchedule(participants, round),
      defendingChampion: opts.defendingChampion || null,
      placeholder: !!opts.placeholder,
      closed: false
    };
  }
  function freshState() {
    var parts = PRESETS.map(function (p) { return { id: uid(), name: p.name, aliases: p.aliases.slice(), late: false }; });
    // placeholder: 실제로 시작한 리그가 아니라, 첫 방문에서 참가자를 고르기 전의 임시 판
    return { league: freshLeague(parts, { round: 1, placeholder: true }), history: [], log: [], updatedAt: Date.now(), rev: 0 };
  }
  function migrate(s) {
    if (!s || !s.league) return freshState();
    s.history = Array.isArray(s.history) ? s.history : [];
    s.log = Array.isArray(s.log) ? s.log : [];
    s.league.participants = Array.isArray(s.league.participants) ? s.league.participants : [];
    s.league.matches = Array.isArray(s.league.matches) ? s.league.matches : [];
    s.league.matches.forEach(function (m, i) {
      if (typeof m.no !== 'number') m.no = i + 1;
      if (!m.id) m.id = uid();
      if (!m.history) m.history = [];
      if (m.status !== 'done') m.status = 'pending';
    });
    s.rev = s.rev || 0;
    s.updatedAt = s.updatedAt || Date.now();
    return s;
  }
  function loadState() {
    try {
      var raw = localStorage.getItem(LS_STATE);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.league) { hadLocalState = true; return migrate(s); }
      }
    } catch (e) { /* 손상된 저장값은 새로 시작 */ }
    return freshState();
  }
  function readDirty() {
    try { return localStorage.getItem(LS_DIRTY) === '1'; } catch (e) { return false; }
  }
  function setDirty(v) {
    dirty = !!v;
    try { localStorage.setItem(LS_DIRTY, dirty ? '1' : '0'); } catch (e) {}
  }
  function saveLocal() {
    try {
      localStorage.setItem(LS_STATE, JSON.stringify(state));
    } catch (e) {
      // 용량 초과 → 오래된 리그 썸네일부터 정리
      state.history.forEach(function (h) { (h.matches || []).forEach(function (m) { m.thumb = null; }); });
      try { localStorage.setItem(LS_STATE, JSON.stringify(state)); } catch (e2) { console.warn('저장 공간 부족'); }
    }
  }
  function persist(opts) {
    opts = opts || {};
    state.updatedAt = Date.now();
    state.rev = (state.rev || 0) + 1;
    saveLocal();
    if (!opts.remote) { setDirty(true); pushRemote(); }
  }
  function addLog(text) {
    state.log.unshift({ at: Date.now(), by: editorName(), text: text });
    state.log = state.log.slice(0, 120);
  }

  // ─────────────────────────── Firebase
  // 이 브라우저에 직접 저장한 설정(localStorage)만 읽는다.
  function storedFbCfg() {
    try {
      var raw = localStorage.getItem(LS_FB);
      var o = raw ? JSON.parse(raw) : null;
      if (o && o.databaseURL && o.apiKey) return o;
    } catch (e) {}
    return null;
  }
  function fbOff() {
    try { return localStorage.getItem(LS_FB_OFF) === '1'; } catch (e) { return false; }
  }
  function setFbOff(v) {
    try {
      if (v) localStorage.setItem(LS_FB_OFF, '1');
      else localStorage.removeItem(LS_FB_OFF);
    } catch (e) {}
  }
  function isDefaultCfg(cfg) { return !!cfg && fbConfigKey(cfg) === fbConfigKey(DEFAULT_FB); }
  // 연결 설정 우선순위: ① 이 브라우저에 저장한 설정 → ② [연결 해제]로 끈 브라우저는 없음 → ③ 내장 기본 연결
  function getFbCfg() {
    var o = storedFbCfg();
    if (o) return o;
    if (fbOff()) return null;
    return DEFAULT_FB;
  }
  function hashCfg() {
    var m = (location.hash || '').match(/cfg=([^&]+)/);
    if (!m) return null;
    try {
      var o = JSON.parse(b64dec(decodeURIComponent(m[1])));
      if (o && o.databaseURL && o.apiKey) return o;
    } catch (e) {}
    return null;
  }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = res;
      s.onerror = function () { rej(new Error('script load failed')); };
      document.head.appendChild(s);
    });
  }
  function fbWidget(cfg) {
    return {
      apiKey: cfg.apiKey,
      authDomain: cfg.authDomain || (cfg.projectId ? cfg.projectId + '.firebaseapp.com' : undefined),
      databaseURL: cfg.databaseURL,
      projectId: cfg.projectId || undefined,
      storageBucket: cfg.storageBucket || undefined,
      messagingSenderId: cfg.messagingSenderId || undefined,
      appId: cfg.appId || undefined
    };
  }
  function fbConfigKey(cfg) { return cfg ? [cfg.apiKey, cfg.databaseURL, cfg.projectId].join('|') : ''; }

  function initFirebase(cfg) {
    if (!cfg) { fbStatus = 'off'; return Promise.resolve(false); }
    if (fbWatching && fbCfgActive === fbConfigKey(cfg)) return Promise.resolve(true);
    fbStatus = 'connecting';
    renderHeader();
    return loadScript('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-app-compat.js')
      .then(function () { return loadScript('https://www.gstatic.com/firebasejs/' + FB_VER + '/firebase-database-compat.js'); })
      .then(function () {
        // 설정을 바꿔 다시 연결할 때 이전 앱을 먼저 정리한다(기본 앱 이름 충돌 방지).
        // delete()가 동기 예외를 던져도(이미 정리된 앱 등) 연결 자체는 계속 진행한다.
        var dispose;
        try { dispose = fbApp ? Promise.resolve(fbApp.delete()).catch(function () {}) : Promise.resolve(); }
        catch (e) { dispose = Promise.resolve(); }
        return dispose.then(function () {
          fbApp = window.firebase.initializeApp(fbWidget(cfg));
          rtdb = window.firebase.database();
          fbCfgActive = fbConfigKey(cfg);
          fbWatching = true;
          var firstSnap = true;
          var connTimer = setTimeout(function () {
            if (fbStatus === 'connecting') { fbStatus = 'err'; renderHeader(); }
          }, 9000);

          fbConnRef = rtdb.ref('.info/connected');
          fbConnRef.on('value', function (snap) {
            var was = fbStatus;
            fbStatus = snap.val() === true ? 'live' : (was === 'err' ? 'err' : 'connecting');
            if (snap.val() === true) clearTimeout(connTimer);
            renderHeader();
          });

          rtdb.ref(FB_PATH).on('value', function (snap) {
            var val = snap.val();
            if (!val || !val.league) {
              // 원격이 비어 있으면 이 브라우저의 실제 리그를 올려 둔다.
              // 참가자를 고르기 전의 임시 판(placeholder)은 올리지 않는다 — 서버는 빈 채로 두고,
              // 리그를 시작할 때(첫 저장) 올라간다.
              if (firstSnap) {
                firstSnap = false;
                clearTimeout(connTimer);
                var isPh = !!(state.league && state.league.placeholder);
                if (!isPh && (dirty || hadLocalState)) pushRemote();
              }
              return;
            }
            var incoming = Number(val.updatedAt) || 0;
            if (firstSnap) {
              firstSnap = false;
              clearTimeout(connTimer);
              // 이 브라우저에서 아직 못 보낸 수정이 있고 그게 더 최신일 때만 올리고,
              // 그 외에는 원격 데이터를 받아들인다(새 기기가 기본 리그로 덮어쓰는 사고 방지).
              // 참가자를 고르기 전의 임시 판은 절대 서버 데이터를 덮어쓰지 않는다.
              var ph = !!(state.league && state.league.placeholder);
              if (!ph && dirty && (state.updatedAt || 0) > incoming) pushRemote();
              else applyIncoming(val, { detect: false });
              return;
            }
            // 다른 참가자가 입력한 변경 → 화면 반영 + 결과 팝업
            if (incoming > (state.updatedAt || 0)) applyIncoming(val, {});
          }, function () {
            clearTimeout(connTimer);
            fbStatus = 'err';
            renderHeader();
          });
          return true;
        });
      })
      .catch(function () {
        fbStatus = 'err';
        renderHeader();
        return false;
      });
  }
  function pushRemote() {
    if (!rtdb) return;
    rtdb.ref(FB_PATH).set(state).then(function () {
      setDirty(false);
    }).catch(function () {
      fbStatus = 'err';
      renderHeader();
    });
  }

  // ─────────────────────────── 원격/다른 탭 변경 반영
  // 이전 상태와 새 상태를 비교해 새로 끝났거나 점수가 바뀐 경기를 찾는다.
  function changedMatches(prev, next) {
    if (!prev || !prev.league || !next || !next.league) return [];
    if (prev.league.id !== next.league.id) return []; // 새 리그 시작은 팝업 없음
    var before = {};
    (prev.league.matches || []).forEach(function (m) { before[m.id] = m; });
    var out = [];
    (next.league.matches || []).forEach(function (m) {
      var b = before[m.id];
      if (!b) return;
      var was = b.status === 'done' ? (b.scoreA + '-' + b.scoreB) : null;
      var now = m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : null;
      if (now && now !== was) out.push({ match: m, edited: !!was });
    });
    return out;
  }

  function applyIncoming(next, opts) {
    opts = opts || {};
    var change = null;
    if (opts.detect !== false) {
      var list = changedMatches(state, next);
      if (list.length) {
        var primary = list[list.length - 1];
        change = { match: primary.match, edited: primary.edited, remote: opts.remote !== false, count: list.length };
      }
    }
    state = migrate(next);
    cache = { key: '', rows: null };
    saveLocal();
    setDirty(false);
    // 첫 방문이라 자동으로 떠 있던 참가자 선택 창은, 서버에서 실제 리그가 도착하면 닫아 준다
    // (아무것도 고르지 않았을 때만 — 고르는 중이면 그대로 둔다).
    if (rosterPromptAuto && next.league && !next.league.placeholder) {
      var picking = (draftParticipants || []).some(function (p) { return p.checked; }) ||
        String(($('#newParticipantName') || {}).value || '').trim() !== '';
      var mEl = $('#modalNewLeague');
      if (!picking && mEl && mEl.classList.contains('open')) closeModal('modalNewLeague');
      rosterPromptAuto = false;
    }
    renderAll();
    if (change) notifyResult(change, { ceremony: true });
    return change;
  }

  // ─────────────────────────── 대진표
  function pairList(ids, rotation) {
    var arr = ids.slice();
    if (arr.length % 2 === 1) arr.push(null);
    var n = arr.length;
    if (n < 4) return arr.length === 2 && arr[0] && arr[1] ? [[arr[0], arr[1]]] : [];
    if (rotation > 0) {
      var tail = arr.slice(1), k = rotation % tail.length;
      arr = [arr[0]].concat(tail.slice(k), tail.slice(0, k));
    }
    var pairs = [];
    for (var r = 0; r < n - 1; r++) {
      for (var i = 0; i < n / 2; i++) {
        var a = arr[i], b = arr[n - 1 - i];
        if (a && b) pairs.push([a, b]);
      }
      arr.splice(1, 0, arr.pop());
    }
    return pairs;
  }

  function orderPairs(pairs, participants, roundNo) {
    var late = {};
    participants.forEach(function (p) { if (p.late) late[p.id] = true; });
    var remaining = pairs.map(function (p, i) { return { pair: p, i: i }; });
    var seq = [];
    var n = pairs.length;
    for (var pos = 0; pos < n; pos++) {
      var frac = n > 1 ? pos / (n - 1) : 0;
      var best = null, bestCost = Infinity;
      for (var ci = 0; ci < remaining.length; ci++) {
        var cand = remaining[ci], a = cand.pair[0], b = cand.pair[1];
        var hasLate = !!(late[a] || late[b]);
        var bothLate = !!(late[a] && late[b]);
        var cost = 0;
        if (hasLate) cost += Math.max(0, 0.55 - frac) * 42;
        else cost += Math.max(0, frac - 0.5) * 8;
        if (bothLate) cost += Math.max(0, 0.8 - frac) * 14;
        // 3연전 회피
        var m1 = seq[pos - 1] || null, m2 = seq[pos - 2] || null;
        var two = 0, back = 0;
        [a, b].forEach(function (p) {
          if (m1 && m2 && m1.indexOf(p) >= 0 && m2.indexOf(p) >= 0) two++;
          if (m1 && m1.indexOf(p) >= 0) back++;
        });
        if (two === 2) cost += 300;
        else if (two === 1) cost += 110;
        if (back === 2) cost += 9;
        else if (back === 1) cost += 3;
        // 라운드마다 순서가 달라지도록 결정적 지터
        cost += cand.i * 0.001 + (((cand.i + roundNo * 7) % 5) * 0.0004);
        if (cost < bestCost) { bestCost = cost; best = cand; }
      }
      seq.push(best.pair);
      remaining.splice(remaining.indexOf(best), 1);
    }
    return seq;
  }

  function buildSchedule(participants, roundNo) {
    var ids = participants.map(function (p) { return p.id; });
    var pairs = pairList(ids, (roundNo - 1) * 2);
    var ordered = orderPairs(pairs, participants, roundNo);
    return ordered.map(function (pr, i) {
      return {
        id: uid(), no: i + 1, a: pr[0], b: pr[1],
        status: 'pending', scoreA: null, scoreB: null,
        thumb: null, updatedAt: null, updatedBy: null, history: []
      };
    });
  }

  // ─────────────────────────── 순위 계산
  function computeTable(L) {
    var rows = L.participants.map(function (p) {
      return { id: p.id, name: p.name, aliases: p.aliases || [], played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0, results: [] };
    });
    var byId = {};
    rows.forEach(function (r) { byId[r.id] = r; });
    (L.matches || []).forEach(function (m) {
      if (m.status !== 'done') return;
      var A = byId[m.a], B = byId[m.b];
      if (!A || !B) return;
      var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
      A.played++; B.played++;
      A.gf += sa; A.ga += sb; B.gf += sb; B.ga += sa;
      if (sa > sb) { A.w++; B.l++; A.pts += 3; A.results.push('W'); B.results.push('L'); }
      else if (sa < sb) { B.w++; A.l++; B.pts += 3; B.results.push('W'); A.results.push('L'); }
      else { A.d++; B.d++; A.pts++; B.pts++; A.results.push('D'); B.results.push('D'); }
    });
    rows.forEach(function (r) { r.gd = r.gf - r.ga; r.streak = streakOf(r.results); });
    return rankRows(rows, L.matches || []);
  }

  function streakOf(results) {
    if (!results.length) return null;
    var last = results[results.length - 1], n = 0;
    for (var i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
    if (last === 'W') return { txt: '🔥' + n + '연승', cls: 'hot' };
    if (last === 'L') return { txt: '❄️' + n + '연패', cls: 'cold' };
    return { txt: '➖' + n + '무', cls: 'second' };
  }

  function sortH2H(group, matches) {
    var ids = group.map(function (g) { return g.id; });
    var mini = {};
    group.forEach(function (g) { mini[g.id] = { pts: 0, gd: 0, gf: 0 }; g.h2h = null; });
    (matches || []).forEach(function (m) {
      if (m.status !== 'done') return;
      if (ids.indexOf(m.a) < 0 || ids.indexOf(m.b) < 0) return;
      var A = mini[m.a], B = mini[m.b];
      var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
      A.gf += sa; B.gf += sb; A.gd += sa - sb; B.gd += sb - sa;
      if (sa > sb) A.pts += 3; else if (sa < sb) B.pts += 3; else { A.pts++; B.pts++; }
    });
    group.forEach(function (g) { g.h2h = mini[g.id]; });
    return group.slice().sort(function (x, y) {
      return (y.h2h.pts - x.h2h.pts) || (y.h2h.gd - x.h2h.gd) || (y.h2h.gf - x.h2h.gf) ||
        (y.pts - x.pts) || (y.gd - x.gd) || (y.gf - x.gf);
    });
  }

  function sameH2H(a, b) {
    if (!a.h2h || !b.h2h) return true;
    return a.h2h.pts === b.h2h.pts && a.h2h.gd === b.h2h.gd && a.h2h.gf === b.h2h.gf;
  }

  function rankRows(rows, matches) {
    rows.sort(function (a, b) {
      return (b.pts - a.pts) || (b.gd - a.gd) || (b.gf - a.gf) ||
        String(a.name).localeCompare(String(b.name), 'ko');
    });
    var out = [], i = 0;
    while (i < rows.length) {
      var j = i;
      while (j + 1 < rows.length && rows[j + 1].pts === rows[i].pts && rows[j + 1].gd === rows[i].gd && rows[j + 1].gf === rows[i].gf) j++;
      var group = rows.slice(i, j + 1);
      if (group.length > 1 && matches && matches.length) group = sortH2H(group, matches);
      out = out.concat(group);
      i = j + 1;
    }
    var rank = 0, prev = null;
    out.forEach(function (r, idx) {
      var same = prev && prev.pts === r.pts && prev.gd === r.gd && prev.gf === r.gf && sameH2H(prev, r);
      if (!same) rank = idx + 1;
      r.rank = rank;
      prev = r;
    });
    return out;
  }

  function applyOutcome(byId, vm, m, o) {
    var A = byId[m.a], B = byId[m.b];
    if (!A || !B) return;
    if (o === 0) { A.pts += 3; A.gd += 1; A.gf += 1; vm.push({ a: m.a, b: m.b, sa: 1, sb: 0, status: 'done' }); }
    else if (o === 1) { A.pts += 1; B.pts += 1; vm.push({ a: m.a, b: m.b, sa: 0, sb: 0, status: 'done' }); }
    else { B.pts += 3; B.gd += 1; B.gf += 1; vm.push({ a: m.a, b: m.b, sa: 0, sb: 1, status: 'done' }); }
  }

  function analyzeLeague(L) {
    var rows = computeTable(L);
    var pending = (L.matches || []).filter(function (m) { return m.status !== 'done'; });
    var done = (L.matches || []).filter(function (m) { return m.status === 'done'; });
    if (!pending.length) {
      rows.forEach(function (r) { r.prob = r.rank === 1 ? 1 : 0; r.minRank = r.rank; r.maxRank = r.rank; r.estimated = false; });
      return rows;
    }
    var total = Math.pow(3, pending.length);
    var exhaustive = total <= SIM_LIMIT;
    var iters = exhaustive ? total : 12000;
    var acc = {};
    rows.forEach(function (r) { acc[r.id] = { win: 0, min: 99, max: 0 }; });
    var rnd = mulberry32(987654321);
    for (var it = 0; it < iters; it++) {
      var sim = rows.map(function (r) { return { id: r.id, name: r.name, pts: r.pts, gd: r.gd, gf: r.gf }; });
      var byId = {};
      sim.forEach(function (s) { byId[s.id] = s; });
      var vm = [];
      if (exhaustive) {
        var x = it;
        for (var pi = 0; pi < pending.length; pi++) {
          var o = x % 3; x = (x - o) / 3;
          applyOutcome(byId, vm, pending[pi], o);
        }
      } else {
        for (var pj = 0; pj < pending.length; pj++) applyOutcome(byId, vm, pending[pj], Math.floor(rnd() * 3));
      }
      var ranked = rankRows(sim, done.concat(vm));
      var champCount = 0;
      for (var rc = 0; rc < ranked.length; rc++) if (ranked[rc].rank === 1) champCount++;
      var share = champCount ? 1 / champCount : 0;
      for (var ri = 0; ri < ranked.length; ri++) {
        var r = ranked[ri], a = acc[r.id];
        if (r.rank === 1) a.win += share;
        if (r.rank < a.min) a.min = r.rank;
        if (r.rank > a.max) a.max = r.rank;
      }
    }
    rows.forEach(function (r) {
      var a = acc[r.id];
      r.prob = a.win / iters;
      r.minRank = a.min;
      r.maxRank = a.max;
      r.estimated = !exhaustive;
    });
    return rows;
  }

  function rankedRows() {
    var L = state.league;
    var key = L.id + '|' + L.participants.map(function (p) { return p.id; }).join(',') + '|' +
      L.matches.map(function (m) { return m.a + ':' + (m.status === 'done' ? m.scoreA + '-' + m.scoreB : 'p') + ':' + m.b; }).join('|');
    if (cache.key === key && cache.rows) return cache.rows;
    var rows = analyzeLeague(L);
    cache = { key: key, rows: rows };
    return rows;
  }
  function invalidate() { cache = { key: '', rows: null }; }

  function badgeFor(r, allDone) {
    if (allDone) {
      if (r.rank === 1) return { cls: 'champ', text: '🏆 우승' };
      if (r.rank === 2) return { cls: 'second', text: '🥈 준우승' };
      return null;
    }
    if (r.minRank === 1 && r.maxRank === 1) return { cls: 'champ', text: '🏆 우승 확정' };
    if (r.minRank > 1) {
      if (r.minRank === 2 && r.maxRank === 2) return { cls: 'second', text: '🥈 2위 확정' };
      return { cls: 'out', text: '❌ 우승 불가' };
    }
    return null;
  }

  // ─────────────────────────── 헬퍼
  function participant(id) {
    var L = state.league;
    for (var i = 0; i < L.participants.length; i++) if (L.participants[i].id === id) return L.participants[i];
    return { name: '—', aliases: [] };
  }
  function pName(id) { return participant(id).name; }
  function pNameIn(L, id) {
    for (var i = 0; i < (L.participants || []).length; i++) if (L.participants[i].id === id) return L.participants[i].name;
    return '—';
  }
  function matchById(id) {
    var L = state.league;
    for (var i = 0; i < L.matches.length; i++) if (L.matches[i].id === id) return L.matches[i];
    return null;
  }
  function isDefending(pid) {
    var dc = state.league.defendingChampion;
    if (!dc) return false;
    var name = pName(pid);
    return dc.split('·').map(function (s) { return s.trim(); }).indexOf(name) >= 0;
  }
  function allDone(L) { return (L.matches || []).length > 0 && L.matches.every(function (m) { return m.status === 'done'; }); }
  function guessParticipant(text) {
    var t = normText(text);
    if (!t) return null;
    var best = null, bestLen = 0;
    state.league.participants.forEach(function (p) {
      var cands = [p.name].concat(p.aliases || []);
      cands.forEach(function (c) {
        var n = normText(c);
        if (n && n.length > bestLen && (t.indexOf(n) >= 0 || n.indexOf(t) >= 0)) { best = p; bestLen = n.length; }
      });
    });
    return best;
  }

  // ─────────────────────────── 렌더: 헤더
  function renderHeader() {
    var L = state.league;
    document.title = '⚽ ' + L.name + ' · FC 미니리그 라운드';
    $('#leagueTitle').textContent = L.name;
    $('#roundChip').textContent = L.round + '차 리그';
    var done = L.matches.filter(function (m) { return m.status === 'done'; }).length;
    $('#progressText').textContent = done + ' / ' + L.matches.length + '경기 완료';
    $('#progressBar').style.width = (L.matches.length ? (done / L.matches.length) * 100 : 0) + '%';
    $('#defendingChip').textContent = L.defendingChampion ? '디펜딩 챔피언 ' + L.defendingChampion : '디펜딩 챔피언 —';

    var chip = $('#modeChip');
    if (fbStatus === 'live') { chip.className = 'mode-chip live'; chip.textContent = '📡 실시간 동기화'; }
    else if (fbStatus === 'connecting') { chip.className = 'mode-chip'; chip.textContent = '⏳ 연결 중…'; }
    else if (fbStatus === 'err') { chip.className = 'mode-chip err'; chip.textContent = '⚠️ 동기화 오류 · 로컬 저장'; }
    else { chip.className = 'mode-chip'; chip.textContent = '💾 로컬 테스트 모드'; }

    document.body.classList.add('is-admin');
    renderFoot();
  }

  // ─────────────────────────── 렌더: 중계
  function matchCardHTML(m, kind) {
    var L = state.league;
    var A = participant(m.a), B = participant(m.b);
    var done = m.status === 'done';
    var tags = [];
    if (m.no === 1) tags.push('<span class="mc-tag">개막전</span>');
    if (m.no === L.matches.length) tags.push('<span class="mc-tag">최종전</span>');
    if (isDefending(m.a) || isDefending(m.b)) tags.push('<span class="mc-tag">디펜딩 챔피언 출전</span>');
    var score = done
      ? m.scoreA + '<i style="font-style:normal;color:var(--muted)"> : </i>' + m.scoreB
      : '<span class="vs">VS</span>';
    var label = kind === 'now' ? ('🔥 NOW · ' + m.no + '경기') : ('⏭️ NEXT · ' + m.no + '경기');
    return '' +
      '<div class="mc-top"><span class="mc-label">' + label + '</span><div class="row" style="gap:4px;flex-wrap:wrap;justify-content:flex-end">' + tags.join('') + '</div></div>' +
      '<div class="mc-body">' +
        '<div class="side"><div class="nm">' + esc(A.name) + '</div><div class="ali">' + esc((A.aliases || []).join(', ')) + '</div></div>' +
        '<div class="sc">' + score + '</div>' +
        '<div class="side right"><div class="nm">' + esc(B.name) + '</div><div class="ali">' + esc((B.aliases || []).join(', ')) + '</div></div>' +
      '</div>' +
      '<div class="mc-foot">' +
        '<span class="mc-note">' + (done ? '경기 종료' : '대기 중') + ' · 대진 ' + m.no + '/' + L.matches.length + '</span>' +
        (canEdit() ? '<button class="btn sm ' + (kind === 'now' ? 'primary' : 'ghost') + '" data-act="openScore" data-m="' + m.id + '" type="button">' + (done ? '✏️ 수정' : '📝 결과 입력') + '</button>' : '') +
      '</div>';
  }

  function renderNowNext(rows) {
    var L = state.league;
    var nowEl = $('#nowCard'), nextEl = $('#nextCard');
    var pending = L.matches.filter(function (m) { return m.status !== 'done'; });
    if (!L.matches.length) {
      nowEl.className = 'match-card now';
      nowEl.innerHTML = '<div class="mc-top"><span class="mc-label">리그 준비</span></div><div class="mc-foot"><span class="mc-note">아직 대진이 없습니다.</span></div>';
      nextEl.innerHTML = '';
      return;
    }
    if (!pending.length) {
      var champs = rows.filter(function (r) { return r.rank === 1; });
      nowEl.className = 'match-card now';
      nowEl.innerHTML =
        '<div class="mc-top"><span class="mc-label">🏁 LEAGUE FINISHED</span><span class="mc-tag">' + L.matches.length + '경기 완료</span></div>' +
        '<div class="mc-body" style="grid-template-columns:1fr">' +
          '<div class="side"><div class="nm" style="font-size:24px;white-space:normal;line-height:1.25">🏆 ' + esc(champs.map(function (c) { return c.name; }).join(' · ')) + '</div>' +
          '<div class="ali">' + (champs.length > 1 ? '공동 우승' : '우승') + ' · 승점 ' + (champs[0] ? champs[0].pts : 0) + ' · 득실 ' + signed(champs[0] ? champs[0].gd : 0) + '</div></div>' +
        '</div>' +
        '<div class="mc-foot"><span class="mc-note">' + esc(L.name) + '</span>' +
          '<div class="row gap"><button class="btn sm ghost" data-act="ceremony" type="button">🎉 세레머니</button>' +
          '<button class="btn sm ghost" data-act="copy" type="button">📋 복사</button></div></div>';
      nextEl.className = 'match-card next';
      nextEl.innerHTML = '';
      return;
    }
    nowEl.className = 'match-card now';
    nowEl.innerHTML = matchCardHTML(pending[0], 'now');
    nextEl.className = 'match-card next';
    nextEl.innerHTML = pending[1]
      ? matchCardHTML(pending[1], 'next')
      : '<div class="mc-top"><span class="mc-label">⏭️ NEXT</span></div><div class="mc-foot"><span class="mc-note">다음 경기 없음 — 이 경기가 마지막입니다</span></div>';
  }

  function renderStandings(rows) {
    var L = state.league;
    var done = allDone(L);
    if (!rows.length) {
      $('#standingsBody').innerHTML = '<tr><td colspan="11" style="padding:18px;color:var(--muted)">참가자가 없습니다</td></tr>';
      return;
    }
    var nonePlayed = !done && rows.every(function (r) { return r.played === 0; });
    var html = '';
    rows.forEach(function (r) {
      var b = badgeFor(r, done), st = r.streak;
      var gdCls = r.gd > 0 ? 'gdpos' : (r.gd < 0 ? 'gdneg' : '');
      var rankTxt = nonePlayed ? '–' : r.rank;
      var badges = (b ? '<span class="badge ' + b.cls + '">' + b.text + '</span>' : '') +
        (st ? '<span class="badge ' + st.cls + '">' + st.txt + '</span>' : '') +
        (done ? '' : '<span class="prob">🎯 ' + pct(r.prob) + '</span>');
      html += '<tr class="prow-main' + (r.rank === 1 && r.played > 0 ? ' top' : '') + '">' +
        '<td class="rk">' + rankTxt + '</td>' +
        '<td class="pname"><span class="nm-txt">' + esc(r.name) + '</span>' +
          '<small>' + esc((r.aliases || []).join(', ')) + '</small></td>' +
        '<td>' + r.played + '</td>' +
        '<td class="pts">' + r.pts + '</td>' +
        '<td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td>' +
        '<td>' + r.gf + '</td><td>' + r.ga + '</td>' +
        '<td class="' + gdCls + '">' + signed(r.gd) + '</td>' +
        '<td class="badge-cell">' + badges + '</td></tr>';
      if (badges) {
        html += '<tr class="badge-row"><td colspan="10"><span class="mini-badges">' + badges + '</span></td></tr>';
      }
    });
    $('#standingsBody').innerHTML = html;
  }

  // ─────────────────────────── 렌더: 일정
  function matchRowsHTML() {
    var L = state.league;
    if (!L.matches.length) return '<div class="empty">대진이 없습니다.</div>';
    return L.matches.map(function (m) {
      var done = m.status === 'done';
      var A = participant(m.a), B = participant(m.b);
      var tags = [];
      if (m.no === 1) tags.push('<span class="tag lime">개막전</span>');
      if (m.no === L.matches.length) tags.push('<span class="tag">최종전</span>');
      if (isDefending(m.a) || isDefending(m.b)) tags.push('<span class="tag gold">디펜딩 챔피언</span>');
      tags.push(done ? '<span class="tag lime">완료</span>' : '<span class="tag">대기</span>');
      var pair;
      if (done) {
        var aw = m.scoreA > m.scoreB, bw = m.scoreB > m.scoreA;
        pair = '<span class="' + (aw ? 'win' : 'lose') + '">' + esc(A.name) + '</span>' +
          '<span class="sc-small">' + m.scoreA + ' : ' + m.scoreB + '</span>' +
          '<span class="' + (bw ? 'win' : 'lose') + '">' + esc(B.name) + '</span>';
      } else {
        pair = '<span>' + esc(A.name) + '</span><span class="sc-small muted">vs</span><span>' + esc(B.name) + '</span>';
      }
      return '<div class="mrow ' + (done ? 'done' : 'pending') + '">' +
        '<div class="mno">' + m.no + '<em>' + (done ? 'FT' : '예정') + '</em></div>' +
        '<div class="teams"><div class="pair">' + pair + '</div><div class="meta">' + tags.join('') +
          (done && m.updatedAt ? '<span class="tag">' + timeLabel(m.updatedAt) + '</span>' : '') + '</div></div>' +
        '<div class="mact">' +
          (m.thumb ? '<img class="thumb" src="' + m.thumb + '" alt="' + m.no + '경기 캡처" data-act="zoom" data-src="' + m.id + '">' : '') +
          (canEdit() && !done ? '<div class="arrows"><button class="btn ghost" data-act="up" data-m="' + m.id + '" type="button" aria-label="위로">▲</button><button class="btn ghost" data-act="down" data-m="' + m.id + '" type="button" aria-label="아래로">▼</button></div>' : '') +
          (canEdit() ? '<button class="btn ghost" data-act="openScore" data-m="' + m.id + '" type="button">' + (done ? '✏️ 수정' : '📝 입력') + '</button>' : '') +
        '</div></div>';
    }).join('');
  }

  function renderSchedule() {
    var L = state.league;
    var html = matchRowsHTML();
    var el = $('#scheduleList');
    if (el) el.innerHTML = html;
    var live = $('#liveScheduleList');
    if (live) live.innerHTML = html;
    var cnt = $('#liveScheduleCount');
    if (cnt) cnt.textContent = L.matches.length ? ('1~' + L.matches.length + '경기') : '경기';
  }

  // ─────────────────────────── 렌더: 전당
  function hallRows(month) {
    var leagues = state.history.slice();
    if (allDone(state.league)) leagues = leagues.concat([state.league]);
    var agg = {};
    leagues.forEach(function (lg) {
      if (!lg || !lg.participants || !lg.matches) return;
      if ((lg.date || '').slice(0, 7) !== month) return;
      if (!allDone(lg)) return;
      var table = computeTable(lg);
      table.forEach(function (r) {
        var k = r.name;
        if (!agg[k]) agg[k] = { name: k, wins: 0, seconds: 0, pts: 0, gd: 0, leagues: 0 };
        agg[k].leagues++;
        agg[k].pts += r.pts;
        agg[k].gd += r.gd;
        if (r.rank === 1) agg[k].wins++;
        if (r.rank === 2) agg[k].seconds++;
      });
    });
    return Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) {
      return (b.wins - a.wins) || (b.seconds - a.seconds) || (b.pts - a.pts) || (b.gd - a.gd) || a.name.localeCompare(b.name, 'ko');
    });
  }

  function renderHall() {
    var p = hallMonth.split('-');
    $('#hallMonth').textContent = p[0] + '년 ' + Number(p[1]) + '월';
    var rows = hallRows(hallMonth);
    var el = $('#hallList');
    if (!rows.length) {
      el.innerHTML = '<div class="empty">이 달에 끝난 리그가 아직 없습니다.<br>리그를 마치면 우승왕이 여기에 기록됩니다.</div>';
      return;
    }
    var medals = ['🥇', '🥈', '🥉'];
    el.innerHTML = rows.map(function (r, i) {
      return '<div class="hrow">' +
        '<div class="medal">' + (medals[i] || '·') + '</div>' +
        '<div class="who"><div class="nm">' + esc(r.name) + '</div>' +
          '<div class="sub">우승 ' + r.wins + '회 · 준우승 ' + r.seconds + '회 · ' + r.leagues + '개 리그</div></div>' +
        '<div class="stat"><b>' + r.wins + '</b>우승 · 승점 ' + r.pts + '<br>득실 ' + signed(r.gd) + '</div>' +
        '</div>';
    }).join('');
  }

  // ─────────────────────────── 렌더: 기록
  function renderHistory() {
    var el = $('#historyList');
    var items = state.history.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || (b.closedAt || 0) - (a.closedAt || 0);
    });
    if (!items.length) {
      el.innerHTML = '<div class="empty">아직 지난 리그 기록이 없습니다.<br>다음 리그를 시작하면 이곳에 보관됩니다.</div>';
      return;
    }
    el.innerHTML = items.map(function (lg) {
      var L = migrateHistory(lg);
      var table = computeTable(L);
      var champs = table.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; });
      var complete = allDone(L);
      return '<div class="hcard">' +
        '<div class="hc-top"><h3>' + esc(L.name) + '</h3><span>' + esc(L.date || '') + (complete ? '' : ' · 중단') + '</span></div>' +
        '<div class="champ-line">' + (complete ? '🏆 ' + esc(champs.join(' · ')) : '⚠️ 중단된 리그 — 월 집계 제외') + '</div>' +
        '<table><thead><tr><th>#</th><th>참가자</th><th>승점</th><th>승</th><th>무</th><th>패</th><th>득실</th></tr></thead><tbody>' +
          table.map(function (r) {
            return '<tr><td>' + r.rank + '</td><td>' + esc(r.name) + '</td><td><b>' + r.pts + '</b></td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td><td>' + signed(r.gd) + '</td></tr>';
          }).join('') +
        '</tbody></table>' +
        '<details><summary>경기 스코어 보기</summary><div class="score-list">' +
          L.matches.map(function (m) {
            return '<div>' + m.no + '. ' + esc(pNameIn(L, m.a)) + ' ' + (m.status === 'done' ? (m.scoreA + ' : ' + m.scoreB) : 'vs') + ' ' + esc(pNameIn(L, m.b)) + '</div>';
          }).join('') +
        '</div></details></div>';
    }).join('');
  }
  function migrateHistory(lg) {
    var L = JSON.parse(JSON.stringify(lg));
    L.participants = L.participants || [];
    L.matches = (L.matches || []).map(function (m, i) {
      if (typeof m.no !== 'number') m.no = i + 1;
      return m;
    });
    return L;
  }

  // ─────────────────────────── 렌더: 전체
  function renderFoot() {
    var foot = $('#settingsFoot');
    if (!foot) return;
    foot.textContent = '현재 모드: ' + (fbStatus === 'live' ? '실시간 동기화' : (fbStatus === 'err' ? '동기화 오류(로컬 저장)' : '로컬 테스트 모드')) +
      ' · 보관된 리그 ' + ((state && state.history) || []).length + '개 · 모든 데이터는 이 브라우저와 Firebase에만 저장됩니다.';
  }

  function renderAll() {
    renderHeader();
    var rows = rankedRows();
    renderNowNext(rows);
    renderStandings(rows);
    renderSchedule();
    renderHall();
    renderHistory();
    $('#shareUrl').value = shareUrlBuild();
    renderFoot();
    if (canEdit()) refreshSettingsInputs();
    var gl = $('#globalLog');
    if (gl) {
      gl.innerHTML = (state.log || []).length
        ? state.log.slice(0, 25).map(function (l) { return '<li>' + timeLabel(l.at) + ' · ' + esc(l.by || '참가자') + ' — ' + esc(l.text) + '</li>'; }).join('')
        : '<li>아직 수정 이력이 없습니다.</li>';
    }
  }

  // ─────────────────────────── 점수·경기 조작
  function openScore(matchId) {
    var m = matchById(matchId);
    if (!m) return;
    scoreState = { matchId: m.id, a: m.a, b: m.b };
    var sel = $('#scoreMatchSelect');
    sel.innerHTML = state.league.matches.map(function (x) {
      return '<option value="' + x.id + '"' + (x.id === m.id ? ' selected' : '') + '>' + x.no + '경기 · ' + esc(pName(x.a)) + ' vs ' + esc(pName(x.b)) + (x.status === 'done' ? ' (' + x.scoreA + '-' + x.scoreB + ')' : '') + '</option>';
    }).join('');
    $('#seScoreA').value = m.status === 'done' ? m.scoreA : 0;
    $('#seScoreB').value = m.status === 'done' ? m.scoreB : 0;
    pendingCapture = null;
    updateScoreNames();
    setCapturePreview(m.thumb || null);
    renderMatchLog(m);
    $('#ocrStatus').textContent = 'AI 인식 결과는 저장 전 반드시 확인하세요. 레벨 숫자(예: 1472)는 무시합니다.';
    openModal('modalScore');
  }

  function updateScoreNames() {
    $('#seNameA').textContent = pName(scoreState.a);
    $('#seNameB').textContent = pName(scoreState.b);
  }

  function setCapturePreview(src) {
    var img = $('#capturePreview'), empty = $('#captureEmpty');
    if (src) {
      img.src = src; img.hidden = false; empty.style.display = 'none';
    } else {
      img.hidden = true; img.removeAttribute('src'); empty.style.display = 'grid';
    }
  }

  function renderMatchLog(m) {
    var ul = $('#matchLog');
    if (!m || !m.history || !m.history.length) { ul.innerHTML = '<li>아직 수정 이력이 없습니다.</li>'; return; }
    ul.innerHTML = m.history.map(function (h) {
      return '<li>' + timeLabel(h.at) + ' · ' + esc(h.by || '참가자') + ' — ' + esc(h.text) + '</li>';
    }).join('');
  }

  function pushMatchLog(m, text) {
    m.history = m.history || [];
    m.history.unshift({ at: Date.now(), by: editorName(), text: text });
    m.history = m.history.slice(0, 40);
  }

  function adjustScore(side, delta) {
    var el = side === 'a' ? $('#seScoreA') : $('#seScoreB');
    var v = parseInt(el.value, 10);
    if (!isFinite(v)) v = 0;
    el.value = Math.max(0, Math.min(99, v + delta));
  }

  function swapTeams() {
    var t = scoreState.a; scoreState.a = scoreState.b; scoreState.b = t;
    var va = $('#seScoreA').value;
    $('#seScoreA').value = $('#seScoreB').value;
    $('#seScoreB').value = va;
    updateScoreNames();
  }

  function confirmScore() {
    var m = matchById(scoreState.matchId);
    if (!m) return;
    var sa = parseInt($('#seScoreA').value, 10), sb = parseInt($('#seScoreB').value, 10);
    if (!isFinite(sa) || !isFinite(sb) || sa < 0 || sb < 0 || sa > 99 || sb > 99) { toast('점수를 0~99 사이로 입력해 주세요'); return; }
    var wasDone = m.status === 'done';
    var prev = wasDone ? (m.scoreA + '-' + m.scoreB) : '미입력';
    var teamsChanged = m.a !== scoreState.a;
    var capture = pendingCapture;
    m.a = scoreState.a; m.b = scoreState.b;
    m.scoreA = sa; m.scoreB = sb; m.status = 'done';
    m.updatedAt = Date.now(); m.updatedBy = editorName();
    var msg = prev + ' → ' + sa + '-' + sb + (teamsChanged ? ' · 좌우 팀 변경' : '');
    if (capture) msg += ' · 캡처 첨부';
    var finish = function (thumb) {
      if (thumb) m.thumb = thumb;
      pushMatchLog(m, msg);
      addLog(m.no + '경기 ' + pName(m.a) + ' ' + sa + '-' + sb + ' ' + pName(m.b) + ' 저장');
      persist(); invalidate(); renderAll();
      closeModal('modalScore');
      // 저장 직후 결과 + 다음 경기 안내 팝업(4.5초 뒤 자동 종료, 우승 확정 시 팝업 뒤에 세레머니)
      notifyResult({ match: m, edited: wasDone, remote: false }, { ceremony: true });
    };
    if (capture) resizeImage(capture, 520, 0.62).then(finish);
    else finish(null);
  }

  function clearScore(matchId) {
    var m = matchById(matchId);
    if (!m) return;
    confirmDialog('결과 초기화', m.no + '경기 ' + pName(m.a) + ' vs ' + pName(m.b) + '의 결과를 지울까요?\n썸네일은 남겨 둡니다.', '초기화').then(function (ok) {
      if (!ok) return;
      var prev = m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : '미입력';
      m.status = 'pending'; m.scoreA = null; m.scoreB = null; m.updatedAt = Date.now(); m.updatedBy = editorName();
      pushMatchLog(m, '결과 초기화 (' + prev + ')');
      addLog(m.no + '경기 결과 초기화');
      persist(); invalidate(); renderAll();
      renderMatchLog(m);
      openScore(m.id);
      toast('결과를 초기화했습니다');
    });
  }

  function moveMatch(matchId, dir) {
    var L = state.league;
    var i = -1;
    L.matches.forEach(function (m, k) { if (m.id === matchId) i = k; });
    if (i < 0) return;
    var j = i + dir;
    if (j < 0 || j >= L.matches.length) return;
    if (L.matches[i].status === 'done' || L.matches[j].status === 'done') { toast('이미 끝난 경기는 순서를 바꿀 수 없어요'); return; }
    var label = pName(L.matches[i].a) + ' vs ' + pName(L.matches[i].b);
    var t = L.matches[i]; L.matches[i] = L.matches[j]; L.matches[j] = t;
    L.matches.forEach(function (m, k) { m.no = k + 1; });
    addLog('경기 순서 변경 — ' + label + ' → ' + (j + 1) + '경기');
    persist(); invalidate(); renderAll();
    toast('경기 순서를 바꿨습니다 · NOW/NEXT 갱신');
  }

  // ─────────────────────────── 결과 텍스트
  function buildResultText() {
    var L = state.league;
    var rows = rankedRows();
    var complete = allDone(L);
    var lines = [];
    lines.push(L.name + (complete ? ' 최종 결과 ⚽' : ' 중간 순위 ⚽'));
    lines.push('');
    if (complete) {
      var champs = rows.filter(function (r) { return r.rank === 1; });
      if (champs.length) {
        lines.push('🏆 우승: ' + champs.map(function (c) { return c.name; }).join(', ') + ' (승점 ' + champs[0].pts + ' · 득실 ' + signed(champs[0].gd) + ')');
        var second = rows.filter(function (r) { return r.rank === 2; })[0];
        if (second) lines.push('🥈 준우승: ' + second.name + ' (승점 ' + second.pts + ' · 득실 ' + signed(second.gd) + ')');
      }
    }
    lines.push('');
    lines.push('📊 순위');
    rows.forEach(function (r) {
      lines.push(r.rank + '. ' + r.name + ' — ' + r.pts + '점 ' + r.w + '승 ' + r.d + '무 ' + r.l + '패 (득실 ' + signed(r.gd) + ')');
    });
    lines.push('');
    lines.push('⚽ 경기 결과');
    L.matches.forEach(function (m) {
      lines.push(m.no + '. ' + pName(m.a) + ' ' + (m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : 'vs') + ' ' + pName(m.b));
    });
    lines.push('');
    lines.push('한 줄 총평: ' + headline(rows, complete));
    return lines.join('\n');
  }

  function headline(rows, complete) {
    if (!rows.length) return '경기를 기다리는 중입니다.';
    if (!complete) {
      var lead = rows[0];
      return lead.name + ', 승점 ' + lead.pts + '로 선두 (남은 경기 주목!)';
    }
    var champ = rows[0];
    var second = rows.filter(function (r) { return r.rank === 2; })[0];
    if (rows.filter(function (r) { return r.rank === 1; }).length > 1) {
      return rows.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }).join('·') + ' 공동 우승!';
    }
    if (!second) return champ.name + ' 우승!';
    var gap = champ.pts - second.pts;
    if (gap === 0) return champ.name + ', ' + second.name + '와 승점 동률 끝에 득실 ' + signed(champ.gd) + '로 극적 우승!';
    if (gap <= 1) return champ.name + ', ' + second.name + '와 ' + gap + '점 차 접전 끝 우승!';
    return champ.name + ', 승점 ' + champ.pts + ' (2위 ' + second.name + ' ' + second.pts + '점)로 우승!';
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }
  function copyResults() {
    return copyText(buildResultText()).then(function (ok) {
      toast(ok ? '결과를 복사했습니다. 단톡방에 붙여넣으세요!' : '복사하지 못했어요. 화면에서 직접 선택해 주세요.');
      return ok;
    });
  }

  // ─────────────────────────── 결과 · 다음 경기 안내 팝업
  var POP_MS = 4500;
  var popTimer = null, popOnClose = null, lastPopInfo = null;

  function nextPendingMatch(L) {
    var ms = (L && L.matches) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i].status !== 'done') return ms[i];
    return null;
  }

  function hideResultPop() {
    var el = $('#resultPop');
    if (!el || !el.classList.contains('show')) return;
    el.classList.remove('show');
    el.setAttribute('aria-hidden', 'true');
    clearTimeout(popTimer); popTimer = null;
    var cb = popOnClose; popOnClose = null;
    if (cb) setTimeout(cb, 240);
  }

  function showResultPop(change, onClose) {
    var el = $('#resultPop');
    if (!el || !change || !change.match) return;
    var L = state.league;
    var m = change.match;
    var a = pName(m.a), b = pName(m.b);
    var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
    var next = nextPendingMatch(L);

    lastPopInfo = {
      at: Date.now(), no: m.no, a: a, b: b, sa: sa, sb: sb, edited: !!change.edited,
      next: next ? { no: next.no, a: pName(next.a), b: pName(next.b) } : null
    };

    $('#rpKicker').textContent = change.edited ? '✏️ 결과 수정 반영' : '경기 종료';
    var byEl = $('#rpBy'), by = String(m.updatedBy || '').trim();
    byEl.textContent = change.remote ? (by && by !== editorName() ? by + ' 님이 입력' : '다른 기기에서 반영') : '';
    byEl.hidden = !change.remote;

    $('#rpNameA').textContent = a;
    $('#rpNameB').textContent = b;
    $('#rpScoreA').textContent = sa;
    $('#rpScoreB').textContent = sb;
    $('#rpNameA').className = 'rp-nm' + (sa > sb ? ' win' : '');
    $('#rpNameB').className = 'rp-nm' + (sb > sa ? ' win' : '');
    $('#rpScoreA').className = sa > sb ? 'win' : (sa < sb ? 'lose' : '');
    $('#rpScoreB').className = sb > sa ? 'win' : (sb < sa ? 'lose' : '');

    var result = sa > sb ? a + ' 승리' : (sb > sa ? b + ' 승리' : '무승부');
    $('#rpResult').textContent = m.no + '경기 · ' + result + (change.count > 1 ? ' 외 ' + (change.count - 1) + '경기' : '');

    var box = $('#rpNext'), lbl = $('#rpNextLbl'), mt = $('#rpNextMatch');
    if (next) {
      box.className = 'rp-next';
      lbl.textContent = '⏭️ 다음 경기 진행하세요!';
      mt.textContent = next.no + '경기 · ' + pName(next.a) + ' vs ' + pName(next.b);
    } else {
      box.className = 'rp-next finished';
      lbl.textContent = '🏆 모든 경기 종료!';
      mt.textContent = '최종 순위를 확인하세요';
    }

    clearTimeout(popTimer);
    popOnClose = onClose || null;
    el.classList.add('show');
    el.setAttribute('aria-hidden', 'false');
    var bar = $('#rpBar');
    bar.style.transition = 'none';
    bar.style.width = '100%';
    void bar.offsetWidth;
    bar.style.transition = 'width ' + POP_MS + 'ms linear';
    bar.style.width = '0%';
    popTimer = setTimeout(hideResultPop, POP_MS);
  }

  function notifyResult(change, opts) {
    opts = opts || {};
    showResultPop(change, opts.ceremony ? function () { maybeCeremony(); } : null);
  }

  // ─────────────────────────── 세레머니
  function maybeCeremony() {
    var L = state.league;
    var rows = rankedRows();
    var complete = allDone(L);
    var champs;
    if (complete) champs = rows.filter(function (r) { return r.rank === 1; });
    else champs = rows.filter(function (r) { return r.minRank === 1 && r.maxRank === 1; });
    if (!champs.length) return;
    var key = L.id + ':' + champs.map(function (c) { return c.name; }).join(',') + ':' + (complete ? 'F' : 'C');
    try { if (sessionStorage.getItem(SS_CEREMONY) === key) return; sessionStorage.setItem(SS_CEREMONY, key); } catch (e) {}
    showCeremony(champs, rows, complete);
  }

  function showCeremony(champs, rows, complete) {
    var names = champs.map(function (c) { return c.name; });
    $('#ceremonyKicker').textContent = complete ? 'CHAMPION' : '우승 확정';
    $('#ceremonyName').textContent = names.join(' · ');
    $('#ceremonyLine').textContent = complete ? '리그 우승을 축하합니다!' : '남은 경기 결과와 상관없이 우승을 확정했습니다!';
    $('#ceremonyStats').innerHTML =
      '<div><b>' + champs[0].pts + '</b>승점</div>' +
      '<div><b>' + signed(champs[0].gd) + '</b>득실</div>' +
      '<div><b>' + champs[0].w + '</b>승</div>';
    var colors = ['#c6ff3d', '#ffd23b', '#49b8ff', '#ff4060', '#ffffff'];
    var box = $('#confetti');
    box.innerHTML = '';
    for (var i = 0; i < 34; i++) {
      var s = document.createElement('i');
      s.style.left = Math.random() * 100 + '%';
      s.style.background = colors[i % colors.length];
      s.style.animationDelay = (Math.random() * 1.6).toFixed(2) + 's';
      s.style.animationDuration = (1.6 + Math.random() * 1.6).toFixed(2) + 's';
      s.style.transform = 'rotate(' + Math.floor(Math.random() * 360) + 'deg)';
      box.appendChild(s);
    }
    openModal('modalCeremony');
  }

  // ─────────────────────────── 리그 생성
  function archiveCurrent() {
    var L = state.league;
    if (!L || !L.matches.length) return;
    if (!L.matches.some(function (m) { return m.status === 'done'; })) return; // 아직 한 경기도 없으면 보관하지 않음
    var copy = JSON.parse(JSON.stringify(L));
    copy.matches = copy.matches.map(function (m) { var c = JSON.parse(JSON.stringify(m)); c.thumb = null; return c; });
    copy.closed = true; copy.closedAt = Date.now();
    copy.complete = allDone(copy);
    var table = computeTable(copy);
    copy.champion = table.filter(function (r) { return r.rank === 1; }).map(function (r) { return { name: r.name, pts: r.pts, gd: r.gd }; });
    state.history.unshift(copy);
    state.history = state.history.slice(0, 60);
  }

  function startNextLeague() {
    var L = state.league;
    if (!L.matches.filter(function (m) { return m.status === 'done'; }).length) {
      toast('아직 치른 경기가 없습니다');
      return;
    }
    var done = allDone(L);
    var table = rankedRows();
    var champs = table.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; });
    var msg = done
      ? '리그를 마감하고 ' + (champs.join(' · ') || '우승자') + '을(를) 디펜딩 챔피언으로 ' + (L.round + 1) + '차 리그를 시작할까요?\n같은 멤버로 새 대진이 짜입니다.'
      : '아직 경기가 남아 있습니다. 지금 리그를 중단하고 ' + (L.round + 1) + '차 리그를 시작할까요?\n현재 리그는 기록에 "중단"으로 보관됩니다.';
    confirmDialog('다음 리그 시작', msg, '시작').then(function (ok) {
      if (!ok) return;
      var parts = L.participants.map(function (p) { return { id: p.id, name: p.name, aliases: (p.aliases || []).slice(), late: false }; });
      archiveCurrent();
      var next = freshLeague(parts, {
        round: L.round + 1,
        date: kstDate(),
        defendingChampion: done && champs.length ? champs.join(' · ') : L.defendingChampion,
        name: autoName(kstDate(), L.round + 1)
      });
      state.league = next;
      addLog((L.name) + ' 마감 → ' + next.name + ' 시작');
      persist(); invalidate(); renderAll();
      closeModal('modalCeremony');
      toast(next.name + ' 시작!');
    });
  }

  function loadRoster() {
    try {
      var raw = localStorage.getItem(LS_ROSTER);
      var o = raw ? JSON.parse(raw) : null;
      if (o && Array.isArray(o.draft)) {
        var list = o.draft.filter(function (p) { return p && String(p.name || '').trim(); });
        if (list.length) return list;
      }
    } catch (e) {}
    return null;
  }
  function saveRoster() {
    try {
      var data = draftParticipants.slice(0, 24).map(function (p) {
        return { name: p.name, aliases: (p.aliases || []).slice(0, 6), late: !!p.late, checked: !!p.checked };
      });
      localStorage.setItem(LS_ROSTER, JSON.stringify({ draft: data, at: Date.now() }));
    } catch (e) {}
  }

  function openNewLeague(opts) {
    opts = opts || {};
    rosterPromptAuto = !!opts.fresh; // 첫 방문에서 자동으로 띄운 참가자 선택 창인지
    var L = state.league;
    var today = kstDate();
    $('#newDate').value = today;
    var existing = state.history.filter(function (h) { return h.date === today; }).length + (L.date === today && !L.placeholder ? 1 : 0);
    $('#newName').value = autoName(today, existing + 1);

    var saved = loadRoster();
    if (saved) {
      draftParticipants = saved.map(function (p) {
        return { name: String(p.name).trim(), aliases: (p.aliases || []).slice(), late: !!p.late, checked: !!p.checked };
      });
      if (opts.fresh) draftParticipants.forEach(function (p) { p.checked = false; });
    } else {
      draftParticipants = POOL.map(function (p) { return { name: p.name, aliases: p.aliases.slice(), late: false, checked: false }; });
    }

    // 지금 리그의 멤버는 기본으로 선택해 둔다 (첫 방문·새로 시작한 판은 비워 둠)
    if (!opts.fresh) {
      L.participants.forEach(function (p) {
        var found = null;
        draftParticipants.forEach(function (d) { if (d.name === p.name) found = d; });
        if (found) {
          found.checked = true;
          if (!(found.aliases || []).length) found.aliases = (p.aliases || []).slice();
        } else {
          draftParticipants.push({ name: p.name, aliases: (p.aliases || []).slice(), late: !!p.late, checked: true });
        }
      });
    }
    renderRoster();
    openModal('modalNewLeague');
  }

  function poolWithDraft() {
    var list = POOL.map(function (p) { return { name: p.name, aliases: p.aliases.slice() }; });
    (draftParticipants || []).forEach(function (d) {
      var found = false;
      list.forEach(function (p) { if (p.name === d.name) found = true; });
      if (!found) list.push({ name: d.name, aliases: (d.aliases || []).slice() });
    });
    return list;
  }

  function renderRoster() {
    var chips = $('#rosterChips');
    if (!chips) return;
    var on = {};
    (draftParticipants || []).forEach(function (d) { if (d.checked) on[d.name] = true; });
    chips.innerHTML = poolWithDraft().map(function (p) {
      var sel = !!on[p.name];
      return '<button class="rchip' + (sel ? ' on' : '') + '" data-chip="' + esc(p.name) + '" type="button" aria-pressed="' + (sel ? 'true' : 'false') + '">' +
        (sel ? '✓ ' : '+ ') + esc(p.name) + '</button>';
    }).join('');

    var rows = '';
    var n = 0;
    (draftParticipants || []).forEach(function (p, i) {
      if (!p.checked) return;
      n++;
      rows += '<div class="prow roster-row">' +
        '<div class="pinfo"><div class="pname">' + esc(p.name) + '</div>' +
          '<input class="pali" data-draft="aliases" data-i="' + i + '" value="' + esc((p.aliases || []).join(', ')) + '" placeholder="별칭1, 별칭2 (선택)"></div>' +
        '<label class="late"><input type="checkbox" data-draft="late" data-i="' + i + '"' + (p.late ? ' checked' : '') + '>늦게 합류</label>' +
        '<button class="btn ghost sm" data-draft="remove" data-i="' + i + '" type="button" aria-label="' + esc(p.name) + ' 빼기">✕</button>' +
        '</div>';
    });
    $('#newParticipants').innerHTML = rows || '<div class="empty" style="padding:14px">위에서 오늘 함께하는 참가자를 눌러 주세요</div>';

    var games = n >= 2 ? n * (n - 1) / 2 : 0;
    $('#rosterCount').textContent = n + '명 선택';
    $('#rosterSummary').className = 'roster-summary' + (n < 2 ? ' warn' : '');
    $('#rosterSummary').textContent = n < 2
      ? '2명 이상 선택하면 풀리그 대진이 짜집니다'
      : n + '명 풀리그 · ' + games + '경기 (모두 한 번씩 맞대결)';
    var btn = $('#btnCreateLeague');
    if (btn) btn.disabled = n < 2;
  }

  function toggleChip(name, force) {
    var d = null;
    (draftParticipants || []).forEach(function (x) { if (x.name === name) d = x; });
    if (!d) { d = { name: name, aliases: [], late: false, checked: false }; draftParticipants.push(d); }
    d.checked = (typeof force === 'boolean') ? force : !d.checked;
    renderRoster();
  }

  function addParticipantFromInput() {
    var name = ($('#newParticipantName').value || '').trim();
    if (!name) return;
    var exists = false;
    (draftParticipants || []).forEach(function (p) { if (p.name === name) exists = true; });
    if (!exists) draftParticipants.push({ name: name, aliases: [], late: false, checked: true });
    else toggleChip(name, true);
    $('#newParticipantName').value = '';
    saveRoster();
    renderRoster();
    toast(name + ' 추가');
  }

  // ─────────────────────────── 대진 추첨 연출(두루루루)
  var drawTimer = null;

  function runDrawAnimation(parts, done) {
    var veil = $('#drawVeil'), slots = $('#drawSlots');
    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (!veil || !slots || reduce) { done(); return; }

    var names = parts.map(function (p) { return p.name; });
    var rows = Math.min(3, Math.max(1, Math.floor(names.length / 2)));
    var html = '';
    for (var i = 0; i < rows; i++) {
      html += '<div class="draw-slot"><span class="ds-no">' + (i + 1) + '경기</span>' +
        '<span class="ds-a">—</span><i>vs</i><span class="ds-b">—</span></div>';
    }
    slots.innerHTML = html;
    $('#drawSub').textContent = names.length + '명 · 대진을 섞는 중…';
    veil.classList.add('show');
    veil.setAttribute('aria-hidden', 'false');
    var btn = $('#btnCreateLeague');
    if (btn) btn.disabled = true;

    var A = Array.prototype.slice.call(slots.querySelectorAll('.ds-a'));
    var B = Array.prototype.slice.call(slots.querySelectorAll('.ds-b'));
    var t0 = Date.now(), DUR = 1500;

    function paint() {
      var pool = names.slice();
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      for (var k = 0; k < A.length; k++) {
        A[k].textContent = pool[(k * 2) % pool.length] || '—';
        B[k].textContent = pool[(k * 2 + 1) % pool.length] || '—';
      }
    }
    paint();
    clearInterval(drawTimer);
    drawTimer = setInterval(function () {
      if (Date.now() - t0 >= DUR) {
        clearInterval(drawTimer); drawTimer = null;
        veil.classList.remove('show');
        veil.setAttribute('aria-hidden', 'true');
        setTimeout(done, 220);
        return;
      }
      paint();
    }, 80);
  }

  function createLeagueFromDraft() {
    var parts = (draftParticipants || []).filter(function (p) { return p.checked && String(p.name || '').trim(); });
    if (parts.length < 2) { toast('참가자를 2명 이상 선택해 주세요'); return; }
    saveRoster();
    runDrawAnimation(parts, function () { finalizeLeague(parts); });
  }

  function finalizeLeague(parts) {
    var date = $('#newDate').value || kstDate();
    var name = ($('#newName').value || '').trim() || autoName(date, state.league.round + 1);
    var round = state.league.round;
    var m = name.match(/(\d+)\s*차/);
    if (m) round = parseInt(m[1], 10) || round;
    var built = parts.map(function (p) {
      return { id: uid(), name: String(p.name).trim(), aliases: (p.aliases || []).map(function (a) { return String(a).trim(); }).filter(Boolean), late: !!p.late };
    });
    var prevDone = allDone(state.league);
    var prevChamps = prevDone ? rankedRows().filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }) : [];
    var prevName = state.league.name;
    archiveCurrent();
    var next = freshLeague(built, {
      round: round,
      date: date,
      name: name,
      defendingChampion: prevChamps.length ? prevChamps.join(' · ') : state.league.defendingChampion
    });
    state.league = next;
    addLog(prevName + ' 보관 → ' + next.name + ' 시작 (' + built.length + '명)');
    saveRoster();
    persist(); invalidate(); renderAll();
    closeModal('modalNewLeague');
    toast(next.name + ' 시작! ' + built.length + '명 · ' + next.matches.length + '경기');
  }

  // ─────────────────────────── OCR
  function resizeImage(dataUrl, maxW, quality) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var scale = Math.min(1, (maxW || 520) / (img.width || 1));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * scale));
          c.height = Math.max(1, Math.round(img.height * scale));
          var ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', quality || 0.62));
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function fileToDataUrl(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(String(r.result)); };
      r.onerror = function () { rej(new Error('read failed')); };
      r.readAsDataURL(file);
    });
  }

  function handleCaptureFile(file) {
    if (!file || !/^image\//.test(file.type)) { toast('이미지 파일만 올릴 수 있습니다'); return; }
    fileToDataUrl(file).then(function (url) {
      return resizeImage(url, 900, 0.8);
    }).then(function (small) {
      pendingCapture = small;
      setCapturePreview(small);
      toast('스크린샷을 불러왔습니다');
    }).catch(function () { toast('이미지를 읽지 못했습니다'); });
  }

  function geminiConfig() {
    var key = '', model = 'gemini-2.0-flash';
    try {
      var o = JSON.parse(localStorage.getItem(LS_GEMINI) || '{}');
      key = o.key || ''; model = o.model || model;
    } catch (e) {}
    return { key: key, model: model };
  }

  function runOcr() {
    var cfg = geminiConfig();
    if (!cfg.key) { closeModal('modalScore'); openSettings(); toast('Gemini API 키를 먼저 저장해 주세요'); return; }
    if (!pendingCapture) { toast('먼저 스크린샷을 올리거나 Ctrl+V로 붙여넣어 주세요'); return; }
    var mime = (pendingCapture.match(/^data:(image\/[a-z+]+);/) || [])[1] || 'image/jpeg';
    var b64 = pendingCapture.split(',')[1];
    var status = $('#ocrStatus');
    status.textContent = '✨ Gemini가 스크린샷을 읽는 중…';
    var btn = $('#btnOcr'); btn.disabled = true;
    var body = {
      contents: [{ parts: [{ text: OCR_PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    };
    fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(cfg.model) + ':generateContent?key=' + encodeURIComponent(cfg.key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (!res.ok) return res.text().then(function (t) { throw new Error('API ' + res.status + ' ' + t.slice(0, 120)); });
      return res.json();
    }).then(function (j) {
      var txt = '';
      try { txt = j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join(''); } catch (e) { txt = ''; }
      txt = txt.replace(/```json/gi, '').replace(/```/g, '').trim();
      var data = JSON.parse(txt);
      var l = data.score_left, r = data.score_right;
      if (typeof l !== 'number' || typeof r !== 'number') throw new Error('점수를 읽지 못했습니다');
      var guessL = data.player_left ? guessParticipant(data.player_left) : null;
      var guessR = data.player_right ? guessParticipant(data.player_right) : null;
      var swapped = false;
      if (guessL && guessR) {
        if (guessL.id === scoreState.b && guessR.id === scoreState.a) {
          swapTeams(); swapped = true;
          var tmp = guessL; guessL = guessR; guessR = tmp;
        }
      } else if (guessL && guessL.id === scoreState.b) {
        swapTeams(); swapped = true; guessR = guessL; guessL = null;
      } else if (guessR && guessR.id === scoreState.a) {
        swapTeams(); swapped = true; guessL = guessR; guessR = null;
      }
      $('#seScoreA').value = l;
      $('#seScoreB').value = r;
      var names = [];
      if (data.player_left) names.push('왼쪽 "' + data.player_left + '"' + (guessL ? ' → ' + guessL.name : ''));
      if (data.player_right) names.push('오른쪽 "' + data.player_right + '"' + (guessR ? ' → ' + guessR.name : ''));
      status.innerHTML = '✨ AI 인식: <b>' + l + ' : ' + r + '</b>' +
        (names.length ? ' · ' + esc(names.join(' / ')) : '') +
        (swapped ? ' · 화면 방향에 맞춰 좌우를 바꿨습니다' : '') +
        ' — 확인 후 [확정 저장]을 누르세요.';
    }).catch(function (err) {
      status.textContent = '⚠️ 인식 실패: ' + (err && err.message ? err.message : '알 수 없는 오류') + ' — 점수를 직접 입력해 주세요.';
    }).then(function () {
      btn.disabled = false;
    });
  }

  // ─────────────────────────── 모달
  function openModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.add('open');
    el.setAttribute('aria-hidden', 'false');
    var box = el.querySelector('.modal-box');
    if (box) box.scrollTop = 0; // 열 때마다 맨 위부터
  }
  function closeModal(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('open');
    el.setAttribute('aria-hidden', 'true');
  }
  function confirmDialog(title, text, okLabel) {
    return new Promise(function (resolve) {
      $('#confirmTitle').textContent = title;
      $('#confirmText').textContent = text;
      $('#confirmYes').textContent = okLabel || '확인';
      openModal('modalConfirm');
      var done = false;
      function finish(v) {
        if (done) return; done = true;
        closeModal('modalConfirm');
        $('#confirmYes').onclick = null; $('#confirmNo').onclick = null;
        resolve(v);
      }
      $('#confirmYes').onclick = function () { finish(true); };
      $('#confirmNo').onclick = function () { finish(false); };
    });
  }

  // ─────────────────────────── 설정
  function openSettings() {
    refreshSettingsInputs();
    openModal('modalSettings');
  }
  function refreshSettingsInputs() {
    var cfg = getFbCfg() || {};
    $('#fbApiKey').value = cfg.apiKey || '';
    $('#fbDatabaseURL').value = cfg.databaseURL || '';
    $('#fbProjectId').value = cfg.projectId || '';
    var note = $('#fbDefaultNote');
    if (note) {
      // 기본 연결을 쓰고 있을 뿐이면 위 안내 문단과 겹치므로 비워 둔다.
      note.textContent = fbOff()
        ? '이 브라우저는 연결을 해제해 로컬 테스트 모드입니다. [기본 설정]을 누르면 이 라운지 기본 연결로 다시 붙습니다.'
        : (storedFbCfg() ? '이 브라우저에 저장한 설정으로 연결합니다. [기본 설정]을 누르면 내장 기본 연결(fc-league-sync)로 돌아갑니다.' : '');
      note.hidden = !note.textContent;
    }
    var g = geminiConfig();
    $('#geminiKey').value = g.key || '';
    $('#geminiModel').value = g.model || 'gemini-2.0-flash';
    $('#adminName').value = localCfg().adminName || '';
    $('#shareUrl').value = shareUrlBuild();
  }
  function detachFirebase() {
    if (fbConnRef) { try { fbConnRef.off(); } catch (e) {} fbConnRef = null; }
    if (rtdb) { try { rtdb.ref(FB_PATH).off(); } catch (e) {} }
    fbWatching = false; fbCfgActive = null; fbStatus = 'off';
  }
  function saveFb() {
    var cfg = {
      apiKey: $('#fbApiKey').value.trim(),
      databaseURL: $('#fbDatabaseURL').value.trim().replace(/\/$/, ''),
      projectId: $('#fbProjectId').value.trim()
    };
    if (!cfg.apiKey || !cfg.databaseURL) {
      try { localStorage.removeItem(LS_FB); } catch (e) {}
      setFbOff(true); // 비운 뒤 내장 기본 연결로 저절로 되돌아가지 않게 이 브라우저는 로컬 모드로 둔다
      detachFirebase();
      toast('Firebase 연결을 해제했습니다 · 로컬 테스트 모드');
      renderAll();
      return;
    }
    try { localStorage.setItem(LS_FB, JSON.stringify(cfg)); } catch (e) {}
    setFbOff(false);
    initFirebase(cfg).then(function (ok) {
      if (ok) {
        toast('Firebase에 연결했습니다');
        if (canEdit()) pushRemote();
      } else {
        toast('연결하지 못했습니다. databaseURL과 규칙을 확인하세요');
      }
      renderAll();
    });
  }
  // 내장 기본 연결로 되돌린다(직접 넣은 설정·연결 해제를 모두 지우고 기본 프로젝트에 붙인다)
  function useDefaultFb() {
    try { localStorage.removeItem(LS_FB); } catch (e) {}
    setFbOff(false);
    refreshSettingsInputs();
    initFirebase(DEFAULT_FB).then(function (ok) {
      toast(ok ? '기본 연결(fc-league-sync)로 연결했습니다' : '기본 연결에 실패했습니다 — 잠시 뒤 다시 시도해 주세요');
      renderAll();
    });
  }
  function testFb() {
    var cfg = {
      apiKey: $('#fbApiKey').value.trim(),
      databaseURL: $('#fbDatabaseURL').value.trim().replace(/\/$/, ''),
      projectId: $('#fbProjectId').value.trim()
    };
    if (!cfg.apiKey || !cfg.databaseURL) { toast('apiKey와 databaseURL을 입력해 주세요'); return; }
    toast('연결을 확인하는 중…');
    var url = cfg.databaseURL + '/fc-league/state.json?shallow=true';
    fetch(url, { cache: 'no-store' }).then(function (res) {
      if (res.status === 401 || res.status === 403) throw new Error('권한이 없습니다(규칙 확인)');
      if (!res.ok && res.status !== 404) throw new Error('HTTP ' + res.status);
      toast('연결 성공! 이제 [저장]을 누르세요');
    }).catch(function (e) {
      toast('연결 실패: ' + (e.message || 'databaseURL 확인').slice(0, 60));
    });
  }
  function shareUrlBuild() {
    var base = location.origin + location.pathname;
    var cfg = getFbCfg();
    // 내장 기본 연결은 링크에 담지 않는다 — 링크만 열면 앱이 스스로 붙으므로 주소가 짧고 깔끔하다.
    if (cfg && cfg.databaseURL && cfg.apiKey && !isDefaultCfg(cfg)) {
      try { return base + '#cfg=' + b64enc(JSON.stringify({ apiKey: cfg.apiKey, databaseURL: cfg.databaseURL, projectId: cfg.projectId || '' })); } catch (e) {}
    }
    return base;
  }
  function clearFb() {
    try { localStorage.removeItem(LS_FB); } catch (e) {}
    setFbOff(true);
    detachFirebase();
    toast('Firebase 연결을 해제했습니다 · 로컬 테스트 모드');
    renderAll();
  }
  function saveGemini() {
    try { localStorage.setItem(LS_GEMINI, JSON.stringify({ key: $('#geminiKey').value.trim(), model: $('#geminiModel').value })); } catch (e) {}
    toast('Gemini 설정을 저장했습니다');
  }
  function saveAdminSettings() {
    var name = $('#adminName').value.trim();
    setLocalCfg({ adminName: name });
    toast('수정 이력에 남길 이름을 저장했습니다');
  }

  // ─────────────────────────── 초기화
  function boot() {
    // 구버전 캐시 HTML 방어: 1.2.0 이전 index.html이 캐시에 남아 있으면 새 기본 연결 안내·버튼이 없다.
    // 이 경우 1회만 강제 새로고침해서 새 HTML/JS를 받아오게 한다(무한 새로고침 방지 플래그).
    if (!$('#rosterChips') || !$('#fbDefaultNote')) {
      var RK = 'fcleague.reload.v120';
      var done = false;
      try { done = sessionStorage.getItem(RK) === '1'; } catch (e) {}
      if (!done) {
        try { sessionStorage.setItem(RK, '1'); } catch (e) {}
        location.replace(location.pathname + '?r=' + Date.now());
        return;
      }
    }
    state = loadState();
    setDirty(readDirty());
    // 공유 링크의 Firebase 설정 (내장 기본 연결과 같은 값이면 그대로 둔다)
    var hc = hashCfg();
    if (hc && !isDefaultCfg(hc) && fbConfigKey(hc) !== fbConfigKey(storedFbCfg())) {
      try { localStorage.setItem(LS_FB, JSON.stringify(hc)); } catch (e) {}
      setFbOff(false);
    }
    saveLocal();
    applyTheme(currentTheme());
    bindEvents();
    renderAll();
    var cfg = getFbCfg();
    var promptRoster = function () {
      // 첫 방문(임시 판 상태)이면 오늘 참가자를 고르게 한다
      if (!state || !state.league || !state.league.placeholder) return;
      if (document.querySelector('.modal.open')) return;
      openNewLeague({ fresh: true });
    };
    if (cfg) initFirebase(cfg).then(function () { renderAll(); setTimeout(promptRoster, 700); });
    else setTimeout(promptRoster, 700);
    document.body.classList.add('is-admin');
    booted = true;
    setTimeout(function () { maybeCeremony(); }, 500);
  }

  // ─────────────────────────── 이벤트
  function bindEvents() {
    // 탭
    $$('.tabbar .tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('.tabbar .tab').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var tab = btn.getAttribute('data-tab');
        $$('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
        var panel = $('#tab-' + tab);
        if (panel) panel.classList.add('active');
        if (tab === 'hall') renderHall();
        if (tab === 'history') renderHistory();
        if (tab === 'schedule') renderSchedule();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // 전역 클릭
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) {
        var modal = closer.closest('.modal');
        if (modal) closeModal(modal.id);
        return;
      }
      if (e.target.classList && e.target.classList.contains('modal')) {
        if (e.target.classList.contains('ceremony') || e.target.classList.contains('zoom')) closeModal(e.target.id);
        else if (!e.target.closest('.modal-box')) closeModal(e.target.id);
        return;
      }
      var el = e.target.closest('[data-act]');
      if (!el) return;
      var act = el.getAttribute('data-act');
      var id = el.getAttribute('data-m');
      if (act === 'openScore') { openScore(id); }
      else if (act === 'up') moveMatch(id, -1);
      else if (act === 'down') moveMatch(id, 1);
      else if (act === 'zoom') {
        var m = matchById(el.getAttribute('data-src'));
        if (m && m.thumb) { $('#zoomImg').src = m.thumb; openModal('modalZoom'); }
      }
      else if (act === 'copy') copyResults();
      else if (act === 'ceremony') {
        var rows = rankedRows();
        showCeremony(rows.filter(function (r) { return r.rank === 1; }), rows, true);
      }
      else if (act === 'openDelete') clearScore(id);
    });

    // 헤더
    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnTheme').addEventListener('click', function () {
      var next = currentTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
      toast(next === 'dark' ? '다크 테마로 바꿨습니다' : '라이트 테마로 바꿨습니다');
    });
    $('#btnShare').addEventListener('click', function () {
      var url = shareUrlBuild();
      copyText(url).then(function (ok) { toast(ok ? '관전자 공유 링크를 복사했습니다' : '복사하지 못했어요'); });
    });
    $('#btnCopy').addEventListener('click', copyResults);
    $('#btnNextLeague').addEventListener('click', startNextLeague);
    $('#btnNewLeague').addEventListener('click', function () { openNewLeague(); });
    $('#btnCreateLeague').addEventListener('click', createLeagueFromDraft);

    // 설정
    $('#btnFbSave').addEventListener('click', saveFb);
    $('#btnFbTest').addEventListener('click', testFb);
    $('#btnFbClear').addEventListener('click', clearFb);
    var btnFbDefaultEl = $('#btnFbDefault');
    if (btnFbDefaultEl) btnFbDefaultEl.addEventListener('click', useDefaultFb);
    $('#btnSaveGemini').addEventListener('click', saveGemini);
    $('#btnSaveAdmin').addEventListener('click', saveAdminSettings);
    $('#btnCopyRules').addEventListener('click', function () {
      copyText($('#rulesSnippet').textContent).then(function (ok) { toast(ok ? '규칙을 복사했습니다' : '복사 실패'); });
    });
    $('#btnCopyShare').addEventListener('click', function () {
      copyText($('#shareUrl').value).then(function (ok) { toast(ok ? '공유 링크를 복사했습니다' : '복사 실패'); });
    });
    var rpCloseEl = $('#rpClose');
    if (rpCloseEl) rpCloseEl.addEventListener('click', hideResultPop);
    $('#btnExport').addEventListener('click', function () {
      download('fc-league-' + kstDate() + '.json', JSON.stringify(state, null, 2));
      toast('백업 파일을 내려받았습니다');
    });
    $('#btnImport').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var data = JSON.parse(String(r.result));
          if (!data || !data.league) throw new Error('invalid');
          state = migrate(data);
          setDirty(true);
          persist(); invalidate(); renderAll();
          toast('데이터를 가져왔습니다');
        } catch (err) { toast('파일 형식이 맞지 않습니다'); }
      };
      r.readAsText(f);
      e.target.value = '';
    });
    $('#btnResetAll').addEventListener('click', function () {
      confirmDialog('전체 초기화', '이 브라우저의 리그 데이터를 모두 지우고 처음 상태로 돌아갑니다.\n(Firebase에 연결되어 있으면 다시 서버 데이터를 받아옵니다. 백업하지 않았다면 되돌릴 수 없습니다)', '초기화').then(function (ok) {
        if (!ok) return;
        try { localStorage.removeItem(LS_STATE); localStorage.removeItem(LS_DIRTY); } catch (e) {}
        location.reload();
      });
    });

    // 참가자 선택(칩) · 늦게 합류 · 별칭 (구버전 HTML 캐시에서는 요소가 없으므로 널 체크)
    var rosterChipsEl = $('#rosterChips');
    if (rosterChipsEl) rosterChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-chip]');
      if (!b) return;
      toggleChip(b.getAttribute('data-chip'));
    });
    var newParticipantsEl = $('#newParticipants');
    if (newParticipantsEl) newParticipantsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-draft="remove"]');
      if (!b) return;
      var i = Number(b.getAttribute('data-i'));
      if (draftParticipants && draftParticipants[i]) draftParticipants[i].checked = false;
      renderRoster();
    });
    if (newParticipantsEl) newParticipantsEl.addEventListener('input', function (e) {
      var t = e.target, i = Number(t.getAttribute('data-i'));
      var kind = t.getAttribute('data-draft');
      if (!draftParticipants || !draftParticipants[i]) return;
      if (kind === 'aliases') draftParticipants[i].aliases = t.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      if (kind === 'late') draftParticipants[i].late = t.checked;
    });
    var btnAddParticipantEl = $('#btnAddParticipant');
    if (btnAddParticipantEl) btnAddParticipantEl.addEventListener('click', addParticipantFromInput);
    var newParticipantNameEl = $('#newParticipantName');
    if (newParticipantNameEl) newParticipantNameEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); addParticipantFromInput(); }
    });
    $('#newDate').addEventListener('change', function () {
      var d = this.value || kstDate();
      var n = state.history.filter(function (h) { return h.date === d; }).length + (state.league.date === d ? 1 : 0);
      $('#newName').value = autoName(d, n + 1);
    });

    // 점수 모달
    $('#scoreMatchSelect').addEventListener('change', function () { openScore(this.value); });
    $$('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var s = b.getAttribute('data-step');
        adjustScore(s.charAt(0), s.indexOf('+') >= 0 ? 1 : -1);
      });
    });
    $('#btnSwapTeams').addEventListener('click', swapTeams);
    $('#btnConfirmScore').addEventListener('click', confirmScore);
    $('#btnClearScore').addEventListener('click', function () { clearScore(scoreState.matchId); });
    $('#btnOcr').addEventListener('click', runOcr);
    $('#btnSaveThumb').addEventListener('click', function () {
      var m = matchById(scoreState.matchId);
      if (!m || !pendingCapture) { toast('저장할 스크린샷이 없습니다'); return; }
      resizeImage(pendingCapture, 520, 0.62).then(function (thumb) {
        m.thumb = thumb;
        pushMatchLog(m, '썸네일 저장');
        persist(); renderAll(); renderMatchLog(m);
        toast('썸네일을 저장했습니다');
      });
    });

    // 캡처
    var zone = $('#captureZone');
    $('#btnPickFile').addEventListener('click', function (e) { e.stopPropagation(); $('#captureFile').click(); });
    zone.addEventListener('click', function (e) { if (e.target === zone || e.target.id === 'captureEmpty' || e.target.id === 'capturePreview') $('#captureFile').click(); });
    $('#captureFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) handleCaptureFile(f);
      e.target.value = '';
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove('drag'); });
    });
    zone.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleCaptureFile(f);
    });
    document.addEventListener('paste', function (e) {
      if (!$('#modalScore').classList.contains('open')) return;
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image') === 0) {
          var f = items[i].getAsFile();
          if (f) { handleCaptureFile(f); e.preventDefault(); }
          return;
        }
      }
    });

    // 세레머니
    $('#btnCeremonyCopy').addEventListener('click', copyResults);
    $('#btnCeremonyClose').addEventListener('click', function () { closeModal('modalCeremony'); });

    // 전당 월 이동
    $('#hallPrev').addEventListener('click', function () { shiftMonth(-1); });
    $('#hallNext').addEventListener('click', function () { shiftMonth(1); });

    // 다른 탭/기기에서의 변경 반영
    window.addEventListener('storage', function (e) {
      if (e.key !== LS_STATE || !e.newValue) return;
      try {
        var s = JSON.parse(e.newValue);
        if (s && s.league && s.updatedAt > state.updatedAt) applyIncoming(s, { remote: true });
      } catch (err) {}
    });
  }

  function shiftMonth(delta) {
    var p = hallMonth.split('-');
    var d = new Date(Date.UTC(Number(p[0]), Number(p[1]) - 1 + delta, 1));
    hallMonth = d.toISOString().slice(0, 7);
    renderHall();
  }

  // ─────────────────────────── 시작
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // 검증용 (읽기 전용)
  window.__fcLeague = {
    get state() { return state; },
    get lastPopup() { return lastPopInfo; },
    get popupOpen() { var el = $('#resultPop'); return !!(el && el.classList.contains('show')); },
    get dirty() { return dirty; },
    get fbStatus() { return fbStatus; },
    buildResultText: buildResultText,
    rankedRows: rankedRows,
    theme: currentTheme,
    get fbCfg() { return getFbCfg(); },
    get usingDefaultFb() { return !storedFbCfg() && !fbOff(); },
    version: '1.2.0'
  };
})();
