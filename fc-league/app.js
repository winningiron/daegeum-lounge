/* ⚽ FC 미니리그 라운지 — app.js
 * Firebase RTDB 실시간 동기화 + localStorage 폴백, 전수 시뮬레이션 순위, Gemini 스크린샷 인식
 */
(function () {
  'use strict';

  // ─────────────────────────── 상수
  var APP_VERSION = '1.7.9'; // 화면 표기·검증용 단일 출처
  var LS_STATE = 'fcleague.state.v1';
  var LS_DIRTY = 'fcleague.dirty.v1';
  var LS_FB = 'fcleague.fb.v1';
  var LS_GEMINI = 'fcleague.gemini.v1';
  var LS_LOCAL = 'fcleague.local.v1';
  var LS_ROSTER = 'fcleague.roster.v1';
  var LS_CER_SEEN = 'fcleague.ceremonySeen.v1'; // 한 번 본/다시 보지 않은 우승 세레머니 (key · 리그 id)
  var LS_NEWS = 'fcleague.news.v1';             // 업데이트 안내를 닫은 버전
  var LS_THEME = 'fcleague.theme.v1';
  var LS_FOCUS = 'fcleague.focus.v1';           // 순위표에서 탭한 '내 이름' (이 기기 기준)
  var LS_UNDO = 'fcleague.undo.v1';             // 방금 저장한 점수 되돌리기 기록
  var LS_GOALFX = 'fcleague.goalfx.v1';         // 골 축하 애니메이션 켜기/끄기 (이 기기)
  var LS_ACT = 'fcleague.act.v1';               // 마지막으로 재생한 액션 애니메이션 id (새로고침 후 재재생 방지)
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

  // 친선경기 멘트 풀 — 한 친선경기 안에서 중복 없이 배정된다.
  var EVENT_REMARKS = [
    '단두대 매치! 진 사람이 음료 쏘기?',
    '자존심 걸린 리벤지 매치!',
    '오늘 밤 마지막 설욕전!',
    '우정 파괴 주의보 발령!',
    '이긴 사람이 리모컨 권리 획득',
    '패배자는 다음 판 대기 1순위',
    '무승부면 둘 다 손해인 매치',
    '여기서 지면 단톡방 3일 조용히',
    '전반 5분 안에 끝내야 하는 매치',
    '이번 판은 진짜 진짜 마지막',
    '패배자, 다음 리그 시드 배정 불이익',
    '형님 매치 — 예의는 없습니다',
    '골 넣어도 세리머니 금지 매치',
    '한 골 차 승부 예상 (본인들 기준)',
    '이 경기 승자, 오늘의 주인공',
    '지면 바로 리매치 신청 가능',
    '오늘의 떡밥 제조 매치',
    '리그 순위는 잊고 명예만 걸고',
    '아무도 기억 못 하는 승부, 본인들은 기억함',
    '여기서 이기면 오늘 다 이긴 기분',
    '지는 쪽이 다음 판 심판',
    '감독 경질 위기 매치',
    '몸은 지쳤지만 자존심은 산 매치',
    '이번 판 결과로 내기 음료 확정',
    '두 골 차 이상이면 자랑 허용',
    '패배 시 다음 판 유니폼 교체',
    '무조건 공격, 수비 금지 매치',
    '슈팅 0개면 벌칙 (본인들 규정)',
    '명예 회복 or 완전 몰락',
    '오늘의 마지막 판, 뒤끝 금지',
    '이기는 사람이 오늘 연습 종료 선언',
    '여기서 지면 오늘 운세 탓으로 확정'
  ];

  // ─────────────────────────── 🏆 시상식 테마 20종
  // 매달 새 테마를 추가하려면 아래 배열 끝에 같은 모양의 객체를 하나 더 붙이면 됩니다.
  // (id·name·kicker·motto·색 토큰·motif·reveal 만 맞추면 연출은 자동으로 따라갑니다)
  //  · bg/beam/accent/ink/card/line : 배경·스포트라이트·강조색·글자·카드 색
  //  · medal[0..2] : 1·2·3위 카드 테두리와 메달 색(금·은·동 기본)
  //  · confetti : 1위 등장 때 터지는 색, motif : 배경 무늬, reveal : 카드 등장 방식
  var CEREMONY_THEMES = [
    { id: 'classic-gold', name: '클래식 골드', kicker: 'OGFC AWARDS', motto: '빛나는 오늘의 주인공',
      bg: 'radial-gradient(120% 90% at 50% -6%, #4a3206 0%, #171006 52%, #050409 100%)',
      beam: 'rgba(255,209,59,.42)', accent: '#ffd23b', ink: '#fff8e1', card: 'rgba(52,37,7,.86)', line: 'rgba(255,210,59,.5)',
      medal: ['#ffd23b', '#cfd6e2', '#c98a4b'], confetti: ['#ffd23b', '#ffe9a3', '#ffffff', '#c9a227'], motif: 'rays', reveal: 'flip' },
    { id: 'neon-night', name: '네온 나이트', kicker: 'NEON NIGHT CUP', motto: '불빛 아래 세워진 이름',
      bg: 'radial-gradient(110% 80% at 50% 0%, #08303a 0%, #06121f 55%, #03060c 100%)',
      beam: 'rgba(52,211,153,.4)', accent: '#4ee6c0', ink: '#e9fffb', card: 'rgba(6,38,44,.86)', line: 'rgba(78,230,192,.5)',
      medal: ['#4ee6c0', '#9fd7ff', '#d08b5b'], confetti: ['#4ee6c0', '#22d3ee', '#a7f3d0', '#ffffff'], motif: 'grid', reveal: 'zoom' },
    { id: 'stadium-light', name: '스타디움 라이트', kicker: 'STADIUM LIGHTS', motto: '관중석이 부르는 이름',
      bg: 'radial-gradient(120% 90% at 50% -10%, #1d3d1f 0%, #0c1a10 55%, #04070a 100%)',
      beam: 'rgba(226,255,226,.38)', accent: '#8ef07a', ink: '#f2fff0', card: 'rgba(14,40,20,.84)', line: 'rgba(142,240,122,.45)',
      medal: ['#f5d76e', '#dfe6ee', '#c98a4b'], confetti: ['#8ef07a', '#e8ffe0', '#ffffff'], motif: 'rays', reveal: 'flip' },
    { id: 'retro-80s', name: '레트로 80s', kicker: 'RETRO 80s', motto: '테이프가 돌아가는 밤',
      bg: 'linear-gradient(180deg, #2b0b3a 0%, #12061f 55%, #05030a 100%)',
      beam: 'rgba(255,64,160,.38)', accent: '#ff5cc8', ink: '#ffe9fb', card: 'rgba(48,10,58,.86)', line: 'rgba(255,92,200,.5)',
      medal: ['#ffd23b', '#c9d7ff', '#ff9a58'], confetti: ['#ff5cc8', '#33e1ff', '#ffd23b', '#ffffff'], motif: 'grid', reveal: 'slide' },
    { id: 'ice-blue', name: '아이스 블루', kicker: 'ICE CUP', motto: '차갑게 빛나는 승자의 자리',
      bg: 'radial-gradient(120% 90% at 50% 0%, #123a5c 0%, #081725 55%, #03070f 100%)',
      beam: 'rgba(147,214,255,.4)', accent: '#9bd8ff', ink: '#eef8ff', card: 'rgba(12,40,62,.86)', line: 'rgba(155,216,255,.5)',
      medal: ['#d7ecff', '#bfe3ff', '#a5b8c9'], confetti: ['#9bd8ff', '#e8f6ff', '#ffffff'], motif: 'snow', reveal: 'drop' },
    { id: 'red-carpet', name: '레드 카펫', kicker: 'RED CARPET', motto: '오늘 밤의 주연은 당신',
      bg: 'radial-gradient(120% 90% at 50% -8%, #5b0d14 0%, #1d0509 55%, #060305 100%)',
      beam: 'rgba(255,196,120,.35)', accent: '#ffcf8a', ink: '#fff4e8', card: 'rgba(58,10,16,.88)', line: 'rgba(255,207,138,.5)',
      medal: ['#ffd76a', '#e6e9f0', '#cf8f5c'], confetti: ['#ffcf8a', '#ff4d6d', '#ffffff'], motif: 'rays', reveal: 'slide' },
    { id: 'sakura', name: '사쿠라', kicker: 'SAKURA CUP', motto: '꽃잎이 내리는 순간',
      bg: 'radial-gradient(120% 90% at 50% 0%, #4a2333 0%, #1b0e17 55%, #070408 100%)',
      beam: 'rgba(255,182,206,.4)', accent: '#ffb6ce', ink: '#fff2f6', card: 'rgba(56,24,36,.86)', line: 'rgba(255,182,206,.5)',
      medal: ['#ffe0a8', '#f6e7ef', '#d9a48c'], confetti: ['#ffb6ce', '#ffe0ea', '#ffffff'], motif: 'snow', reveal: 'drop' },
    { id: 'midnight-purple', name: '미드나잇 퍼플', kicker: 'MIDNIGHT CUP', motto: '자정이 지나도 남는 이름',
      bg: 'radial-gradient(120% 90% at 50% -6%, #2c1a5e 0%, #120a2a 55%, #05030c 100%)',
      beam: 'rgba(167,139,250,.4)', accent: '#b8a6ff', ink: '#f1ecff', card: 'rgba(30,17,66,.88)', line: 'rgba(184,166,255,.5)',
      medal: ['#ffd23b', '#cfc6f0', '#c98a4b'], confetti: ['#b8a6ff', '#7c5cff', '#ffffff'], motif: 'stars', reveal: 'flip' },
    { id: 'aurora', name: '오로라', kicker: 'AURORA CUP', motto: '하늘 전체가 축하합니다',
      bg: 'linear-gradient(180deg, #04221f 0%, #0a1330 55%, #05040e 100%)',
      beam: 'rgba(74,222,198,.38)', accent: '#6ef0c8', ink: '#eafff9', card: 'rgba(8,32,36,.86)', line: 'rgba(110,240,200,.5)',
      medal: ['#a7ffd8', '#a8c8ff', '#c98a4b'], confetti: ['#6ef0c8', '#8b7cff', '#ffffff'], motif: 'stars', reveal: 'zoom' },
    { id: 'fireworks', name: '불꽃놀이', kicker: 'FIREWORKS', motto: '오늘 하늘은 우리 것',
      bg: 'radial-gradient(120% 90% at 50% 0%, #3a1706 0%, #170806 55%, #060304 100%)',
      beam: 'rgba(255,158,64,.4)', accent: '#ffb347', ink: '#fff3e6', card: 'rgba(54,20,6,.88)', line: 'rgba(255,179,71,.5)',
      medal: ['#ffd23b', '#e8e2d6', '#d98d4b'], confetti: ['#ffb347', '#ff5c4d', '#ffd23b', '#ffffff'], motif: 'rays', reveal: 'zoom' },
    { id: 'crystal', name: '크리스탈', kicker: 'CRYSTAL CUP', motto: '맑게 빛나는 우승의 순간',
      bg: 'radial-gradient(120% 90% at 50% 0%, #26323f 0%, #101820 55%, #04060a 100%)',
      beam: 'rgba(224,240,255,.45)', accent: '#dcecff', ink: '#f4faff', card: 'rgba(30,42,56,.8)', line: 'rgba(220,236,255,.55)',
      medal: ['#f5f0c8', '#dbe7f3', '#c8a58c'], confetti: ['#dcecff', '#a7c7ff', '#ffffff'], motif: 'none', reveal: 'drop' },
    { id: 'vintage-paper', name: '빈티지 신문', kicker: 'THE OGFC TIMES', motto: '내일 신문 1면의 주인공',
      bg: 'radial-gradient(120% 90% at 50% 0%, #3d3226 0%, #1a1510 55%, #070605 100%)',
      beam: 'rgba(226,205,164,.35)', accent: '#e6d3ae', ink: '#fdf6e8', card: 'rgba(52,43,32,.9)', line: 'rgba(230,211,174,.5)',
      medal: ['#e8c979', '#dcd6c8', '#c08d5f'], confetti: ['#e6d3ae', '#ffffff', '#c08d5f'], motif: 'dots', reveal: 'slide' },
    { id: 'cyber-punk', name: '사이버 펑크', kicker: 'CYBER LEAGUE', motto: '회로 위에 새긴 이름',
      bg: 'radial-gradient(120% 90% at 50% 0%, #2a2404 0%, #0e1214 55%, #03050a 100%)',
      beam: 'rgba(250,240,80,.36)', accent: '#f5e04b', ink: '#f7ffe8', card: 'rgba(20,28,30,.9)', line: 'rgba(50,240,255,.5)',
      medal: ['#f5e04b', '#9fe8ff', '#d08b5b'], confetti: ['#f5e04b', '#32f0ff', '#ff3d7f', '#ffffff'], motif: 'grid', reveal: 'zoom' },
    { id: 'trophy-room', name: '트로피 룸', kicker: 'HALL OF FAME', motto: '이 트로피에 이름이 남습니다',
      bg: 'radial-gradient(120% 90% at 50% 0%, #3a2c07 0%, #14100a 55%, #050409 100%)',
      beam: 'rgba(255,220,140,.4)', accent: '#ffdf8f', ink: '#fff8e6', card: 'rgba(44,34,10,.88)', line: 'rgba(255,223,143,.5)',
      medal: ['#ffd23b', '#d8dbe2', '#c98a4b'], confetti: ['#ffdf8f', '#ffd23b', '#ffffff'], motif: 'rays', reveal: 'flip' },
    { id: 'winter-star', name: '겨울 성야', kicker: 'WINTER NIGHT', motto: '가장 반짝인 사람',
      bg: 'radial-gradient(120% 90% at 50% -10%, #152b46 0%, #0a1424 55%, #03060d 100%)',
      beam: 'rgba(200,226,255,.38)', accent: '#cfe3ff', ink: '#f2f8ff', card: 'rgba(18,32,52,.88)', line: 'rgba(207,227,255,.5)',
      medal: ['#ffe9a8', '#dbe9ff', '#c2a58c'], confetti: ['#cfe3ff', '#ffffff', '#ffe9a8'], motif: 'snow', reveal: 'drop' },
    { id: 'carnival', name: '열대 축제', kicker: 'CARNIVAL CUP', motto: '오늘만큼은 다 같이 축제',
      bg: 'linear-gradient(180deg, #104a3a 0%, #0a241f 55%, #04090a 100%)',
      beam: 'rgba(255,214,102,.4)', accent: '#ffd666', ink: '#fffaf0', card: 'rgba(10,54,44,.86)', line: 'rgba(255,214,102,.5)',
      medal: ['#ffd666', '#ffe9c2', '#d98d6b'], confetti: ['#ffd666', '#ff6f61', '#41d39a', '#ffffff'], motif: 'dots', reveal: 'slide' },
    { id: 'mono-film', name: '흑백 영화', kicker: 'BLACK & WHITE', motto: '고전 영화의 마지막 장면',
      bg: 'linear-gradient(180deg, #1c1c1c 0%, #0d0d0d 55%, #040404 100%)',
      beam: 'rgba(255,255,255,.34)', accent: '#f2f2f2', ink: '#ffffff', card: 'rgba(34,34,34,.9)', line: 'rgba(255,255,255,.45)',
      medal: ['#f2e6c8', '#dcdcdc', '#b08a6b'], confetti: ['#ffffff', '#cccccc', '#f2e6c8'], motif: 'none', reveal: 'flip' },
    { id: 'cosmic', name: '코스믹', kicker: 'COSMIC CUP', motto: '우주에서도 보이는 우승',
      bg: 'radial-gradient(120% 90% at 50% 0%, #241a4d 0%, #0a0a1e 55%, #03030a 100%)',
      beam: 'rgba(160,148,255,.42)', accent: '#b9b0ff', ink: '#f2f0ff', card: 'rgba(24,20,52,.9)', line: 'rgba(185,176,255,.5)',
      medal: ['#ffe066', '#c9d6ff', '#d1936b'], confetti: ['#b9b0ff', '#7bf1ff', '#ffffff', '#ffe066'], motif: 'stars', reveal: 'zoom' },
    { id: 'black-gold', name: '블랙 & 골드', kicker: 'BLACK GOLD', motto: '조용히, 그러나 압도적으로',
      bg: 'radial-gradient(120% 90% at 50% 0%, #2a2208 0%, #0b0b0b 55%, #030303 100%)',
      beam: 'rgba(240,200,80,.42)', accent: '#f0c850', ink: '#fff6d8', card: 'rgba(20,20,18,.92)', line: 'rgba(240,200,80,.5)',
      medal: ['#f0c850', '#cfcfcf', '#b98a5b'], confetti: ['#f0c850', '#ffffff', '#8a6a1f'], motif: 'rays', reveal: 'slide' },
    { id: 'cheering-stand', name: '응원석', kicker: 'CHEERING STAND', motto: '함께 불러 준 이름',
      bg: 'radial-gradient(120% 90% at 50% 0%, #4a1010 0%, #1c0808 55%, #060303 100%)',
      beam: 'rgba(255,120,120,.4)', accent: '#ff8a8a', ink: '#fff0f0', card: 'rgba(52,14,14,.88)', line: 'rgba(255,138,138,.5)',
      medal: ['#ffd23b', '#e7e7e7', '#c98a4b'], confetti: ['#ff8a8a', '#ffd23b', '#ffffff'], motif: 'dots', reveal: 'drop' }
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
  function kstStamp() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  // 받침 유무에 맞춘 조사 (예: 승철이 / 승현이 / 재혁이)
  function josa(name, withB, without) {
    var t = String(name || '').trim();
    if (!t) return without;
    var code = t.charCodeAt(t.length - 1);
    if (code < 0xac00 || code > 0xd7a3) return withB;
    return ((code - 0xac00) % 28) ? withB : without;
  }
  function timeLabel(ms) {
    if (!ms) return '';
    return new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(ms));
  }
  // 2026-12-16 — 차수는 '월 단위'다. 이름은 `2026년 12월 1차 리그`처럼 연·월 + N차로 짓고,
  //  같은 달이면 날짜가 바뀌어도 차수가 이어지며(12/13 2차 → 12/16 3차), 달이 바뀌면 1차부터 다시 센다.
  function autoName(dateStr, round) {
    var p = String(dateStr || '').split('-');
    return Number(p[0]) + '년 ' + Number(p[1]) + '월 ' + round + '차 리그';
  }
  function monthKeyOf(date) { return String(date || '').slice(0, 7); }
  // ── 차수(1차·2차 리그) 겹침 방지 — 같은 달(YYYY-MM) 기준 ─────────────
  // 같은 달에 이미 있는 리그(기록 + 현재 리그)를 오래된 순으로 세어, 새 리그는 그다음 번호를 쓴다.
  // 번호를 '센 개수 + 1'로 두면, 예전에 날짜별로 매겨진 기록이 섞여 있어도 화면의 1·2·3차 표시와 어긋나지 않는다.
  function roundOfName(name) {
    var m = String(name || '').match(/(\d+)\s*차/);
    return m ? (parseInt(m[1], 10) || 0) : 0;
  }
  function monthLeaguesOn(date, excludeId) {
    var mk = monthKeyOf(date), list = [], seen = {};
    if (!state) return list;
    (state.history || []).forEach(function (h) {
      if (!h || (h.id && h.id === excludeId)) return;
      if (monthKeyOf(h.date) !== mk) return;
      if (h.id && seen[h.id]) return;
      if (h.id) seen[h.id] = true;
      list.push(h);
    });
    var L = state.league;
    if (L && !L.placeholder && monthKeyOf(L.date) === mk && L.id !== excludeId && !(L.id && seen[L.id])) list.push(L);
    return list;
  }
  function nextRoundFor(date) { return monthLeaguesOn(date, null).length + 1; }
  // 넘겨받은 차수가 이미 쓰였거나(그 달의 리그 수보다 작거나 같거나) 비어 있으면 그 달의 다음 번호로 맞춘다.
  function fixRoundCollision(date, round, name, excludeId) {
    round = Number(round) || 0;
    var used = monthLeaguesOn(date, excludeId).length;
    if (!round || round <= used) {
      round = used + 1;
      if (/(\d+)\s*차/.test(String(name || ''))) name = String(name).replace(/(\d+)\s*차/, round + '차');
      else if (!String(name || '').trim()) name = autoName(date, round);
    }
    return { round: round, name: name };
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
  // 무작위 순서 뽑기 도구 — 대진 추첨에 쓴다(우승 확률 시뮬레이션은 mulberry32 고정 시드).
  function rndInt(n) { return n > 0 ? Math.floor(Math.random() * n) : 0; }
  function shuffled(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = rndInt(i + 1), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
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
  var hallMonth = kstMonth();
  var cache = { key: '', rows: null };
  var booted = false;
  var hadLocalState = false; // 이 브라우저에 저장된 리그가 이미 있었는지
  var awaitingSync = false;  // 첫 스냅샷 전 — 로컬 캐시도 없을 때 로딩 카드만 보여 준다
  var dirty = false;         // 이 브라우저에서 아직 원격에 못 보낸 변경이 있는지
  var focusPlayer = '';      // 이름 탭으로 강조 중인 참가자 ('' = 없음)
  var quickDraft = {};       // 카드 안 빠른 입력 임시값 (kind:id → {a,b})
  var quickEdited = {};      // 사용자가 직접 고친 칸 (kind:id → true) — 실시간 골 값이 덮어쓰지 않는다
  var quickOpen = {};        // 카드 안 빠른 입력 줄을 펼친 상태
  var undoStack = [];        // 방금 저장한 점수 되돌리기 (최근 12건)
  var goalOpen = {};         // 카드에서 실시간 골 줄을 펼친 경기 (id → true)
  var goalShown = {};        // 이미 축하를 띄운 골 번호 (경기 id → n) — 같은 골을 두 번 띄우지 않는다
  var goalTimer = null;      // 골 축하 오버레이 내려 주는 타이머
  var addKeepNow = true;     // 인원 추가 창: 진행 중인 경기를 그대로 둘지(true) 전체 재편성할지(false)
  var addRounds = null;      // 인원 추가 창에서 같이 바꿀 라운드(1|2) — null이면 지금 리그 그대로
  var roundTarget = 1;       // 라운드 조정 창에서 고른 라운드
  var dropPick = '';         // 인원 제외 창에서 고른 참가자 id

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
    if (meta) meta.setAttribute('content', t === 'dark' ? '#0b090b' : '#faf6f0');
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
    var rounds = opts.rounds === 2 ? 2 : 1;
    return {
      id: uid(),
      name: opts.name || autoName(date, round),
      date: date,
      round: round,
      rounds: rounds,
      createdAt: Date.now(),
      participants: participants.map(function (p) { return { id: p.id, name: p.name, aliases: (p.aliases || []).slice(), late: !!p.late }; }),
      matches: Array.isArray(opts.matches) ? opts.matches : buildSchedule(participants, round, rounds),
      defendingChampion: opts.defendingChampion || null,
      out: [], // 진행 중 제외된 참가자 — 완료 경기 표시용(순위표에는 없음)
      placeholder: !!opts.placeholder,
      closed: false
    };
  }
  function freshState() {
    // placeholder: 실제로 시작한 리그가 아니라, 첫 방문에서 참가자를 고르기 전의 임시 판
    return { league: emptyBoard(), drawing: null, actionAnim: null, history: [], log: [], event: null, event22: null, eventHistory: [], party: null, profiles: {}, suggests: [], trash: null, updatedAt: Date.now(), rev: 0 };
  }
  // 아직 시작한 리그가 없는 빈 판(첫 방문·현재 리그 지운 뒤). 대진·참가자는 비워 두고 안내만 띄운다.
  function emptyBoard() {
    var parts = PRESETS.map(function (p) { return { id: uid(), name: p.name, aliases: p.aliases.slice(), late: false }; });
    var L = freshLeague(parts, { round: 1, placeholder: true });
    L.name = '리그 준비 중';
    L.matches = []; // 빈 판에는 대진이 없다 — 화면에는 안내·시작 버튼만
    return L;
  }
  // 실시간 추첨(state.drawing) 값 정리 — 형식이 깨졌거나 참가자가 2명 미만이면 없는 것으로 본다.
  function sanitizeDrawing(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    var startedAt = Number(d.startedAt) || 0;
    if (!startedAt) return null;
    var names = Array.isArray(d.names) ? d.names.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean) : [];
    if (names.length < 2) return null;
    // 연출 마지막에 멈출 대진 줄(앞 3경기) — 생성 측이 미리 계산해 함께 올려 두면 모든 화면이 같은 이름으로 멈춘다.
    var rows = [];
    if (Array.isArray(d.rows)) {
      d.rows.slice(0, 3).forEach(function (r) {
        if (!Array.isArray(r) || r.length < 2) return;
        var a = String(r[0] == null ? '' : r[0]).trim();
        var b = String(r[1] == null ? '' : r[1]).trim();
        if (a && b) rows.push([a, b]);
      });
    }
    return {
      id: d.id || uid(),
      kind: d.kind === 'event' ? 'event' : (d.kind === 'event22' ? 'event22' : 'league'),
      title: String(d.title || ''),
      names: names,
      rows: rows,
      matchCount: Number(d.matchCount) || 0,
      roundMode: Number(d.roundMode) === 2 ? 2 : 1,
      startedAt: startedAt,
      by: String(d.by || '')
    };
  }
  // 🏆 시상식 동시 팝업(state.party) 값 정리 — id·시작시각이 없으면 없는 것으로 본다.
  function sanitizeParty(p) {
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    var startedAt = Number(p.startedAt) || 0;
    if (!startedAt) return null;
    var theme = Number(p.theme);
    if (!(theme >= 0 && theme < CEREMONY_THEMES.length)) theme = 0;
    return {
      id: String(p.id || uid()),
      theme: theme,
      startedAt: startedAt,
      by: String(p.by || ''),
      leagueId: String(p.leagueId || ''),
      closedAt: Number(p.closedAt) || 0
    };
  }
  // ⚔️ 2:2 팀전(state.event22) 값 정리
  function sanitize22(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
    function side(o) {
      if (!o || typeof o !== 'object') return null;
      var names = Array.isArray(o.names) ? o.names.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean) : [];
      if (names.length !== 2) return null;
      var team = String(o.team || '');
      if (!TEAM_BY_ID[team] || team === 'club') team = 'club';
      // owner = 그 팀을 쓰는 사람(짝지어진 둘 중 한 명). 예전 저장값에는 없을 수 있다.
      var owner = String(o.owner || '').trim();
      if (owner && names.indexOf(owner) < 0) owner = '';
      return { names: names, team: team, owner: owner };
    }
    var a = side(e.a), b = side(e.b);
    if (!a || !b) return null;
    return {
      id: String(e.id || uid()),
      createdAt: Number(e.createdAt) || Date.now(),
      by: String(e.by || ''),
      pool: Array.isArray(e.pool) ? e.pool.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean) : [],
      a: a, b: b
    };
  }
  // 🎲 친선경기 기록(state.eventHistory) — '친선 종료 (기록으로 보내기)'로 보관한 결과. 기존 저장값에는 없다.
  function sanitizeEvSide(o) {
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    var names = Array.isArray(o.names) ? o.names.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean) : [];
    if (!names.length) return null;
    return { names: names.slice(0, 2), team: String(o.team || ''), owner: String(o.owner || '') };
  }
  function sanitizeEventHistory(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (r) { return r && typeof r === 'object' && !Array.isArray(r); }).map(function (r) {
      var at = Number(r.at) || 0;
      var out = {
        id: String(r.id || uid()),
        at: at,
        date: String(r.date || (at ? kstDate(new Date(at)) : kstDate())).slice(0, 10),
        mode: r.mode === '2v2' ? '2v2' : '1v1',
        by: String(r.by || ''),
        bet: String(r.bet || ''),
        total: Math.max(0, Number(r.total) || 0),
        done: Math.max(0, Number(r.done) || 0),
        players: Array.isArray(r.players) ? r.players.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean).slice(0, 24) : [],
        entries: [],
        rank: [],
        winners: Array.isArray(r.winners) ? r.winners.map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean).slice(0, 8) : [],
        teamA: sanitizeEvSide(r.teamA),
        teamB: sanitizeEvSide(r.teamB)
      };
      if (Array.isArray(r.entries)) {
        out.entries = r.entries.slice(0, 24).map(function (e, i) {
          if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
          return {
            no: Number(e.no) || (i + 1),
            a: String(e.a == null ? '' : e.a),
            b: String(e.b == null ? '' : e.b),
            status: e.status === 'done' ? 'done' : 'pending',
            scoreA: Number(e.scoreA) || 0,
            scoreB: Number(e.scoreB) || 0
          };
        }).filter(Boolean);
      }
      if (Array.isArray(r.rank)) {
        out.rank = r.rank.slice(0, 24).map(function (x) {
          if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
          return {
            rank: Number(x.rank) || 0,
            name: String(x.name == null ? '' : x.name),
            played: Number(x.played) || 0,
            pts: Number(x.pts) || 0,
            w: Number(x.w) || 0,
            d: Number(x.d) || 0,
            l: Number(x.l) || 0,
            gf: Number(x.gf) || 0,
            ga: Number(x.ga) || 0,
            gd: Number(x.gd) || 0,
            ppg: Number(x.ppg) || 0
          };
        }).filter(Boolean);
      }
      return out;
    }).slice(0, 40);
  }
  // 실시간 골(live)·골 번호(goal) 값 정리 — 끝나지 않은 경기/판에만 남긴다.
  function sanitizeLive(item) {
    if (item.status === 'done') { delete item.live; delete item.goal; return; }
    if (item.live && typeof item.live === 'object' && !Array.isArray(item.live)) {
      item.live = {
        a: Math.max(0, Math.min(99, Number(item.live.a) || 0)),
        b: Math.max(0, Math.min(99, Number(item.live.b) || 0)),
        at: Number(item.live.at) || 0,
        by: String(item.live.by || '')
      };
    } else delete item.live;
    if (item.goal && typeof item.goal === 'object' && !Array.isArray(item.goal)) {
      item.goal = {
        n: Number(item.goal.n) || 0,
        side: item.goal.side === 'b' ? 'b' : 'a',
        at: Number(item.goal.at) || 0,
        by: String(item.goal.by || '')
      };
    } else delete item.goal;
  }
  function migrateEvent(ev) {
    if (!ev || !Array.isArray(ev.entries) || !ev.entries.length) return null;
    ev.id = ev.id || uid();
    ev.createdAt = ev.createdAt || Date.now();
    ev.players = Array.isArray(ev.players) ? ev.players : [];
    ev.entries.forEach(function (e, i) {
      e.no = i + 1;
      if (!e.id) e.id = uid();
      if (!e.history) e.history = [];
      if (e.status !== 'done') e.status = 'pending';
      if (!e.note) e.note = '';
      sanitizeLive(e); // 친선경기도 리그처럼 실시간 골을 쓴다
    });
    ev.count = ev.entries.length;
    return ev;
  }
  // 🗑️ 방금 지운 것(state.trash) — 실수로 지웠을 때 어느 기기에서든 되돌릴 수 있게 한 건만 보관한다.
  function sanitizeTrash(t) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
    if (['league', 'event', 'event22'].indexOf(t.kind) < 0) return null;
    if (!t.data || typeof t.data !== 'object' || Array.isArray(t.data)) return null;
    return { kind: t.kind, label: String(t.label || '').slice(0, 80), at: Number(t.at) || 0, by: String(t.by || ''), data: t.data };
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
      // 실시간 골(live)은 아직 끝나지 않은 경기에만 남긴다 — 완료된 경기의 결과가 기준이다.
      sanitizeLive(m);
    });
    s.league.rounds = s.league.rounds === 2 ? 2 : 1;
    // 진행 중 제외한 참가자 — 완료 경기 이름 표시만 위해 남긴다(순위표에서는 빠진다).
    s.league.out = Array.isArray(s.league.out) ? s.league.out.filter(function (x) { return x && x.id && x.name; })
      .map(function (x) { return { id: String(x.id), name: String(x.name), at: Number(x.at) || 0 }; }) : [];
    // 건의사항 게시판 글
    s.suggests = Array.isArray(s.suggests) ? s.suggests.filter(function (x) { return x && x.id && String(x.text || '').trim(); })
      .map(function (x) {
        return { id: String(x.id), name: String(x.name || ''), text: String(x.text || ''), at: Number(x.at) || Date.now() };
      }).sort(function (a, b) { return b.at - a.at; }).slice(0, 200) : [];
    s.trash = sanitizeTrash(s.trash);
    s.event = migrateEvent(s.event);
    s.eventHistory = sanitizeEventHistory(s.eventHistory);
    s.drawing = sanitizeDrawing(s.drawing);
    s.actionAnim = sanitizeActionAnim(s.actionAnim);
    s.party = sanitizeParty(s.party);
    s.event22 = sanitize22(s.event22);
    s.profiles = (s.profiles && typeof s.profiles === 'object' && !Array.isArray(s.profiles)) ? s.profiles : {};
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
            endBootSync();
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
                endBootSync();
              }
              return;
            }
            var incoming = Number(val.updatedAt) || 0;
            if (firstSnap) {
              firstSnap = false;
              clearTimeout(connTimer);
              // 로딩 카드를 먼저 걷어 두면 아래 applyIncoming의 렌더가 바로 본 화면으로 그려진다.
              awaitingSync = false;
              // 이 브라우저에서 아직 못 보낸 수정이 있고 그게 더 최신일 때만 올리고,
              // 그 외에는 원격 데이터를 받아들인다(새 기기가 기본 리그로 덮어쓰는 사고 방지).
              // 참가자를 고르기 전의 임시 판은 절대 서버 데이터를 덮어쓰지 않는다.
              var ph = !!(state.league && state.league.placeholder);
              if (!ph && dirty && (state.updatedAt || 0) > incoming) pushRemote();
              else applyIncoming(val, { detect: false });
              renderAll();
              return;
            }
            // 다른 참가자가 입력한 변경 → 화면 반영 + 결과 팝업
            if (incoming > (state.updatedAt || 0)) applyIncoming(val, {});
          }, function () {
            clearTimeout(connTimer);
            fbStatus = 'err';
            renderHeader();
            endBootSync();
          });
          return true;
        });
      })
      .catch(function () {
        fbStatus = 'err';
        renderHeader();
        endBootSync();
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

  // 첫 스냅샷(로딩 카드) 해제 — 데이터를 적용한 뒤 본 화면을 그린다.
  function endBootSync() {
    if (!awaitingSync) return;
    awaitingSync = false;
    renderAll();
  }

  // ─────────────────────────── 원격/다른 탭 변경 반영
  // 이전 상태와 새 상태를 비교해 새로 끝났거나 점수가 바뀐 경기를 찾는다.
  function changedMatches(prev, next) {
    if (!prev || !next) return [];
    var out = [];
    // 리그 경기 (새 리그 시작은 팝업 없음)
    if (prev.league && next.league && prev.league.id === next.league.id) {
      var before = {};
      (prev.league.matches || []).forEach(function (m) { before[m.id] = m; });
      (next.league.matches || []).forEach(function (m) {
        var b = before[m.id];
        if (!b) return;
        var was = b.status === 'done' ? (b.scoreA + '-' + b.scoreB) : null;
        var now = m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : null;
        if (now && now !== was) out.push({ match: m, edited: !!was, kind: 'league' });
      });
    }
    // 친선경기
    var evBefore = {};
    ((prev.event && prev.event.entries) || []).forEach(function (e) { evBefore[e.id] = e; });
    ((next.event && next.event.entries) || []).forEach(function (e) {
      var b = evBefore[e.id];
      if (!b) return;
      var was = b.status === 'done' ? (b.scoreA + '-' + b.scoreB) : null;
      var now = e.status === 'done' ? (e.scoreA + '-' + e.scoreB) : null;
      if (now && now !== was) out.push({ match: e, edited: !!was, kind: 'event' });
    });
    return out;
  }

  function applyIncoming(next, opts) {
    opts = opts || {};
    var prevParty = state.party;
    var change = null;
    var goalEv = null;
    if (opts.detect !== false) {
      // 다른 화면에서 올린 실시간 골 — 스코어 반영과 함께 같은 축하 연출을 띄운다.
      var goals = changedGoals(state, next);
      if (goals.length) goalEv = goals[goals.length - 1];
      var list = changedMatches(state, next);
      if (list.length) {
        var primary = list[list.length - 1];
        change = { match: primary.match, edited: primary.edited, remote: opts.remote !== false, count: list.length, kind: primary.kind };
        // 다른 화면에서 점수가 바뀐 경기는 카드의 임시 입력값을 버리고, 그 경기의 되돌리기도 지운다(남의 결과를 덮어쓰지 않게)
        var changedIds = list.map(function (c) { return (c.kind === 'event' ? 'event' : 'league') + ':' + c.match.id; });
        changedIds.forEach(function (k) { delete quickDraft[k]; delete quickEdited[k]; quickOpen[k] = false; });
        if (opts.remote !== false && undoStack.length) {
          var before = undoStack.length;
          undoStack = undoStack.filter(function (u) { return changedIds.indexOf(qKeyOf(u.kind, u.id)) < 0; });
          if (undoStack.length !== before) { saveUndo(); updateUndoBtn(); }
        }
      }
    }
    // v1.7.6 — 구버전 앱을 열어 둔 기기가 eventHistory 없이 저장해도 보관해 둔 친선경기 기록을 잃지 않는다.
    if (next && !Array.isArray(next.eventHistory) && (state.eventHistory || []).length) next.eventHistory = state.eventHistory;
    state = migrate(next);
    cache = { key: '', rows: null };
    saveLocal();
    setDirty(false);
    renderAll();
    if (change) notifyResult(change);
    if (goalEv) {
      var gm = resolveMatch(goalEv.item.id, goalEv.kind);
      var gn = (gm && gm.goal && gm.goal.n) || (goalEv.item.goal && goalEv.item.goal.n) || 0;
      if (gm && gn > (goalShown[gm.id] || 0)) {
        goalShown[gm.id] = gn;
        playGoal(gm, (gm.goal && gm.goal.side) || 'a', false, goalEv.kind);
      }
    }
    syncPartyUI(prevParty);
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

  // 대진 순서 — 🎲 리그 시작을 누를 때마다 실제로 새로 뽑는다.
  //  · 규칙1: 늦게 합류한 참가자의 경기는 뒤쪽으로 밀어 둔다
  //  · 규칙2: 같은 사람이 3경기 연속 나오는 '3연전'은 가능한 한 만들지 않는다
  //  · 그 두 규칙을 지키는 순서들 가운데 하나를 무작위로 고른다
  //    → 같은 인원·같은 조합이어도 첫 경기부터 순서가 매번 달라진다(3명 1라운드도 3! 가지 순서).
  function orderPairs(pairs, participants, roundNo, recent) {
    var late = {};
    participants.forEach(function (p) { if (p.late) late[p.id] = true; });
    var n = pairs.length;
    if (n <= 1) return pairs.slice();
    // 직전에 이미 치렀거나 그대로 두는 경기 2개 — 남은 일정 첫 경기가 그것들과 이어 3연전이 되지 않게 한다.
    var prior = (Array.isArray(recent) ? recent.slice(-2) : []).filter(function (r) { return Array.isArray(r) && r.length >= 2; });

    // 순서 하나의 비용 — 낮을수록 규칙에 맞는 순서
    function costOf(seq) {
      var sum = 0, span = n > 1 ? n - 1 : 1;
      var full = prior.concat(seq);
      for (var pos = 0; pos < seq.length; pos++) {
        var f = prior.length + pos;
        var a = seq[pos][0], b = seq[pos][1], frac = pos / span;
        var la = !!late[a], lb = !!late[b];
        if (la || lb) {
          if (frac < 0.55) sum += (0.55 - frac) * 42;
          if (la && lb && frac < 0.8) sum += (0.8 - frac) * 14;
        } else if (frac > 0.5) sum += (frac - 0.5) * 4;
        if (f >= 1) {
          // 3연전 회피 — 바로 앞 두 경기에 같은 사람이 또 나오면 벌점
          var m1 = full[f - 1], m2 = f >= 2 ? full[f - 2] : null;
          var a1 = (m1[0] === a || m1[1] === a), b1 = (m1[0] === b || m1[1] === b);
          var twos = 0, backs = (a1 ? 1 : 0) + (b1 ? 1 : 0);
          if (m2) {
            if (a1 && (m2[0] === a || m2[1] === a)) twos++;
            if (b1 && (m2[0] === b || m2[1] === b)) twos++;
          }
          if (twos === 2) sum += 300;
          else if (twos === 1) sum += 110;
          if (backs === 2) sum += 6;
          else if (backs === 1) sum += 2;
        }
      }
      return sum;
    }
    // 앞(전반 50% 안쪽)에 나온 늦게 합류 경기 수 — 작을수록 규칙에 맞다
    function lateEarly(seq) {
      var c = 0, span = n > 1 ? n - 1 : 1;
      for (var pos = 0; pos < seq.length; pos++) {
        if (pos / span >= 0.5) continue;
        if (late[seq[pos][0]] || late[seq[pos][1]]) c++;
      }
      return c;
    }
    // 3연전에 끼인 사람 수 — 0이면 3연전 없음 (직전 완료 경기와 이어지는 경우도 센다)
    function tripleCount(seq) {
      var bad = 0;
      var full = prior.concat(seq);
      for (var pos = 2; pos < full.length; pos++) {
        var m1 = full[pos - 1], m2 = full[pos - 2], cur = full[pos];
        [cur[0], cur[1]].forEach(function (p) {
          if (m1.indexOf(p) >= 0 && m2.indexOf(p) >= 0) bad++;
        });
      }
      return bad;
    }
    // 무작위 순서에서 시작해 두 경기를 맞바꿔 보며 개선한다(같은 비용이면 받아들여 여러 순서를 훑는다)
    function polish(seq) {
      var cur = seq.slice(), best = costOf(cur);
      var steps = Math.min(3000, Math.max(90, n * n * 3));
      for (var s = 0; s < steps; s++) {
        var i = rndInt(n), j = rndInt(n);
        if (i === j) continue;
        var cand = cur.slice(), t = cand[i]; cand[i] = cand[j]; cand[j] = t;
        var c = costOf(cand);
        if (c <= best) { cur = cand; best = c; }
      }
      return cur;
    }

    // 인원이 많을수록 시도 횟수를 줄여도 충분히 섞인다(리그 시작을 누를 때 멈짓임이 없도록)
    var tries = n <= 4 ? 24 : n <= 8 ? 16 : n <= 14 ? 10 : 8;
    var bestTriple = Infinity, bestEarly = Infinity, pool = [];
    for (var t = 0; t < tries; t++) {
      var seq = polish(shuffled(pairs));
      var tri = tripleCount(seq);
      if (tri > bestTriple) continue;
      var early = lateEarly(seq);
      if (tri < bestTriple) { bestTriple = tri; bestEarly = early; pool = []; }
      if (early > bestEarly) continue;
      if (early < bestEarly) { bestEarly = early; pool = []; }
      pool.push({ seq: seq, cost: costOf(seq) });
    }
    var minCost = Infinity;
    pool.forEach(function (e) { if (e.cost < minCost) minCost = e.cost; });
    // 3연전은 똑같이 피하면서 늦게 합류 배치가 크게 나빠지지 않는 순서 중 하나를 무작위로
    var ok = pool.filter(function (e) { return e.cost <= minCost + 8; });
    if (!ok.length) ok = pool;
    return ok[rndInt(ok.length)].seq;
  }

  function buildSchedule(participants, roundNo, rounds) {
    // 참가자 줄 세우기와 회전 시작점을 매번 섞는다 → 대진 짜임의 출발점부터 달라진다
    var ids = shuffled(participants.map(function (p) { return p.id; }));
    var pairs = pairList(ids, ids.length > 2 ? rndInt(ids.length) : 0);
    if (rounds === 2 && pairs.length > 1) {
      // 2라운드: 같은 상대와 한 번 더(좌우는 아래 홈·원정 단계에서 맞바꾼다). 순서는 함께 섞는다.
      var second = pairs.map(function (pr) { return [pr[0], pr[1]]; });
      pairs = shuffled(pairs.concat(second));
    }
    var ordered = orderPairs(pairs, participants, roundNo);
    // 홈·원정도 매번 무작위. 2라운드는 같은 상대의 두 번째 경기에서 좌우를 맞바꾼다.
    var firstSide = {};
    return ordered.map(function (pr, i) {
      var key = pr[0] < pr[1] ? pr[0] + '|' + pr[1] : pr[1] + '|' + pr[0];
      var side;
      if (firstSide[key]) side = firstSide[key] === 1 ? 2 : 1;
      else { side = Math.random() < 0.5 ? 1 : 2; firstSide[key] = side; }
      return {
        id: uid(), no: i + 1,
        a: side === 1 ? pr[0] : pr[1],
        b: side === 1 ? pr[1] : pr[0],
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
      if (!A && !B) return;
      var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
      // 한쪽만 남은 경우(진행 중 제외된 참가자와의 완료 경기)에도 남은 쪽 기록은 그대로 센다.
      if (A) {
        A.played++; A.gf += sa; A.ga += sb;
        if (sa > sb) { A.w++; A.pts += 3; A.results.push('W'); }
        else if (sa < sb) { A.l++; A.results.push('L'); }
        else { A.d++; A.pts++; A.results.push('D'); }
      }
      if (B) {
        B.played++; B.gf += sb; B.ga += sa;
        if (sb > sa) { B.w++; B.pts += 3; B.results.push('W'); }
        else if (sb < sa) { B.l++; B.results.push('L'); }
        else { B.d++; B.pts++; B.results.push('D'); }
      }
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

  // ─────────────────────────── 동률 시 다득점 우선 안내 (v1.7.7)
  // 정렬 기준: 승점 → 득실차 → 다득점(득점) → 승자승. 승점과 득실차가 같은데 득점에서 갈린 쌍을 찾는다.
  // (rows 는 이미 그 기준으로 정렬된 순위표 순서여야 한다 — computeTable/rankedRows/저장된 rank[])
  function gfTieInfo(rows) {
    var items = [], byRow = {};
    var group = [], curKey = null;
    var flush = function () {
      if (group.length > 1) {
        for (var i = 0; i < group.length - 1; i++) {
          var hi = group[i], lo = group[i + 1];
          if (hi.gf > lo.gf) {
            var it = {
              hi: hi, lo: lo,
              text: hi.name + ' ' + hi.gf + '득 > ' + lo.name + ' ' + lo.gf + '득'
            };
            items.push(it);
            byRow[hi.id != null ? hi.id : hi.name] = it;
          }
        }
      }
      group = [];
    };
    (rows || []).forEach(function (r) {
      if (!r || !((Number(r.played) || 0) > 0)) return;
      var k = r.pts + '|' + r.gd;
      if (k !== curKey) { flush(); curKey = k; }
      group.push(r);
    });
    flush();
    return { items: items, byRow: byRow };
  }
  function tieNoteHTML(tb) {
    if (!tb || !tb.items.length) return '';
    var it0 = tb.items[0];
    var pairs = tb.items.map(function (x) {
      return '<span class="tie-pair"><b>' + esc(x.hi.name) + ' ' + x.hi.gf + '득</b><i>&gt;</i><span>' + esc(x.lo.name) + ' ' + x.lo.gf + '득</span></span>';
    }).join('<span class="tie-sep"> · </span>');
    var sameLine = tb.items.every(function (x) { return x.hi.pts === it0.hi.pts && x.hi.gd === it0.hi.gd; });
    var sub = sameLine
      ? ('승점 ' + it0.hi.pts + ' · 득실 ' + signed(it0.hi.gd) + ' 동률 → 다득점으로 순위 결정')
      : '승점·득실차 동률 → 다득점으로 순위 결정';
    return '<span class="tie-line"><span class="tie-tag">⚖️ 동률 시 다득점 우선</span> ' + pairs + '</span>' +
      '<span class="tie-sub">' + sub + '</span>';
  }
  function renderTieNote(el, tb) {
    if (!el) return;
    if (!tb || !tb.items.length) { el.innerHTML = ''; el.hidden = true; return; }
    el.innerHTML = tieNoteHTML(tb);
    el.hidden = false;
  }
  function tieAdvChip(it) {
    if (!it) return '';
    return '<span class="badge tieadv" title="승점·득실차 동률 · 다득점 우선: ' + esc(it.text) + '">다득점 우위</span>';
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

  // ─────────────────────────── 🎯 막경기 경우의 수
  // 마지막 1경기가 남았을 때, 실제 순위 결정 기준(승점 → 득실 → 다득점 → 승자승)으로
  // 그 경기의 모든 스코어(0~6골)를 계산해 '어떤 결과면 몇 위'인지 실제로 가능한 경우만 보여 준다.
  // (분석 확률(pct)은 1-0·0-0 가정값이라 여기서는 쓰지 않고, 진짜 점수판을 하나씩 돌려 본다)
  var SCN_MAXG = 6;

  function scnTable(L, m, sa, sb) {
    var done = (L.matches || []).filter(function (x) { return x.status === 'done'; });
    var vm = { id: m.id, no: m.no, a: m.a, b: m.b, scoreA: sa, scoreB: sb, status: 'done' };
    return computeTable({ participants: L.participants, matches: done.concat([vm]) });
  }
  function scnVal(k) {
    if (k === 'D') return 0;
    if (k === 'AW') return 1;
    if (k === 'BW') return -1;
    return (k.charAt(0) === 'W' ? 1 : -1) * Number(k.slice(1));
  }
  var SCN_ORDER = ['W6', 'W5', 'W4', 'W3', 'W2', 'W1', 'D', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'];
  var SCN_IDLE_ORDER = ['AW', 'D', 'BW'];

  // 연속한 같은 결과 묶음으로 압축 (예: W6~W3 → '3골차 이상 승리')
  function scnGroups(order, byClass) {
    var groups = [];
    order.forEach(function (c) {
      var info = byClass[c];
      if (!info) return;
      var key = info.ranks.join(',');
      var last = groups[groups.length - 1];
      if (last && last.key === key) last.to = c;
      else groups.push({ from: c, to: c, key: key, ranks: info.ranks.slice(), tie: info.tie });
    });
    return groups;
  }

  function scnPhrase(from, to, aName, bName, isIdle) {
    if (isIdle) {
      if (from === 'AW' && to === 'BW') return '어떤 결과든';
      if (from === 'AW' && to === 'D') return aName + ' 무승부 이상';
      if (from === 'D' && to === 'BW') return bName + ' 무승부 이상';
      if (from === 'D') return '무승부';
      if (from === 'AW') return aName + ' 승리';
      return bName + ' 승리';
    }
    var hi = scnVal(from), lo = scnVal(to);
    if (hi > 0 && lo > 0) {
      if (hi === 6 && lo === 1) return '승리';
      if (hi === 6) return lo + '골차 이상 승리';
      if (hi === lo) return hi + '골차 승리';
      return lo + '~' + hi + '골차 승리';
    }
    if (hi > 0 && lo === 0) return (hi === 6 ? '무승부 이상' : hi + '골차 이상 승리·무승부');
    if (hi > 0 && lo < 0) {
      if (hi === 6 && lo === -6) return '어떤 결과든';
      if (hi === -lo) return hi + '골차 이내 승부';
      return hi + '골차 승리 ~ ' + (-lo) + '골차 패배';
    }
    if (hi === 0) {
      if (lo === 0) return '무승부';
      if (lo === -1) return '무승부·1골차 패배';
      if (lo === -6) return '무승부 이하';
      return '무승부·' + (-lo) + '골차 이하 패배';
    }
    var d1 = -hi, d2 = -lo;
    if (d1 === 1 && d2 === 6) return '패배';
    if (d2 === 6) return d1 + '골차 이상 패배';
    if (d1 === d2) return d1 + '골차 패배';
    return d1 + '~' + d2 + '골차 패배';
  }

  function scnRankTxt(ranks, tie) {
    var r = ranks.slice().sort(function (a, b) { return a - b; });
    if (!r.length) return '—';
    if (r.length === 1) return r[0] + '위' + (tie ? ' (공동)' : '');
    return r[0] + '~' + r[r.length - 1] + '위';
  }

  function lastMatchScenario(L) {
    var ms = (L && L.matches) || [];
    var pending = ms.filter(function (m) { return m.status !== 'done'; });
    if (pending.length !== 1) return null;
    if (!ms.some(function (m) { return m.status === 'done'; })) return null;
    var m = pending[0];
    if (!m.a || !m.b) return null;
    var aName = pNameIn(L, m.a), bName = pNameIn(L, m.b);
    var samples = [];
    for (var sa = 0; sa <= SCN_MAXG; sa++) {
      for (var sb = 0; sb <= SCN_MAXG; sb++) {
        var table = scnTable(L, m, sa, sb);
        var byId = {}, count = {};
        table.forEach(function (r) { byId[r.id] = r; count[r.rank] = (count[r.rank] || 0) + 1; });
        samples.push({ sa: sa, sb: sb, byId: byId, count: count });
      }
    }
    var lines = [], fixed = [];
    (L.participants || []).forEach(function (p) {
      var inMatch = p.id === m.a || p.id === m.b;
      var side = p.id === m.a ? 'a' : 'b';
      var byClass = {};
      samples.forEach(function (s) {
        var diff = side === 'a' ? s.sa - s.sb : s.sb - s.sa;
        var c = inMatch ? (diff > 0 ? 'W' + Math.min(diff, 6) : (diff === 0 ? 'D' : 'L' + Math.min(-diff, 6)))
                        : (s.sa > s.sb ? 'AW' : (s.sa < s.sb ? 'BW' : 'D'));
        var r = s.byId[p.id];
        if (!r) return;
        if (!byClass[c]) byClass[c] = { ranks: [], tie: true };
        if (byClass[c].ranks.indexOf(r.rank) < 0) byClass[c].ranks.push(r.rank);
        if (!(s.count[r.rank] > 1)) byClass[c].tie = false;
      });
      var groups = scnGroups(inMatch ? SCN_ORDER : SCN_IDLE_ORDER, byClass);
      if (!groups.length) return;
      var varies = groups.length > 1 || groups[0].ranks.length > 1;
      if (!varies) {
        fixed.push({ name: p.name, rank: groups[0].ranks[0], tie: groups[0].tie });
        return;
      }
      lines.push({
        name: p.name, inMatch: inMatch,
        items: groups.map(function (g) {
          return { cond: scnPhrase(g.from, g.to, aName, bName, !inMatch), rank: scnRankTxt(g.ranks, g.tie) };
        })
      });
    });
    lines.sort(function (x, y) { return (y.inMatch ? 1 : 0) - (x.inMatch ? 1 : 0); });
    return { match: m, aName: aName, bName: bName, lines: lines, fixed: fixed };
  }

  var scnCache = { key: '', scn: null };
  function lastMatchScenarioCached(L) {
    var key = [L.id, (L.matches || []).map(function (m) {
      return m.id + ':' + m.a + ':' + (m.status === 'done' ? m.scoreA + '-' + m.scoreB : 'p') + ':' + m.b;
    }).join('|')].join('#');
    if (scnCache.key === key) return scnCache.scn;
    var scn = lastMatchScenario(L);
    scnCache = { key: key, scn: scn };
    return scn;
  }

  function scenarioHTML(scn) {
    if (!scn || !scn.lines.length) return '';
    var rows = scn.lines.map(function (ln) {
      return '<div class="scn-row' + (ln.inMatch ? ' in' : '') + '">' +
        '<div class="scn-nm">' + emblemSVG(ln.name, 17) + '<span>' + esc(ln.name) + '</span>' +
          (ln.inMatch ? '<em class="scn-tag">오늘 경기</em>' : '') + '</div>' +
        '<div class="scn-items">' + ln.items.map(function (it) {
          return '<div class="scn-it"><span class="scn-c">' + esc(it.cond) + '</span><span class="scn-ar">→</span><b class="scn-rk">' + esc(it.rank) + '</b></div>';
        }).join('') + '</div></div>';
    }).join('');
    var fixedTxt = scn.fixed.filter(function (f) { return f.rank; }).map(function (f) {
      return esc(f.name) + ' <b>' + f.rank + '위</b>' + (f.tie ? '(공동)' : '');
    }).join(' · ');
    return '<article class="scn-card" id="scnCard" aria-label="막경기 경우의 수">' +
      '<div class="scn-head"><b>🎯 막경기 경우의 수</b>' +
        '<span class="scn-sub">' + esc(scn.aName) + ' vs ' + esc(scn.bName) + ' · 마지막 ' + scn.match.no + '경기</span></div>' +
      rows +
      (fixedTxt ? '<div class="scn-fixed">결과와 상관없이 확정 · ' + fixedTxt + '</div>' : '') +
      '<p class="scn-note">※ 남은 마지막 1경기의 모든 스코어(0~' + SCN_MAXG + '골)를 실제 순위 기준(승점 → 득실 → 다득점 → 승자승)으로 계산했습니다. 골차가 같으면 다득점·승자승까지 반영합니다.</p>' +
      '</article>';
  }

  // ─────────────────────────── 헬퍼
  function participant(id) {
    var L = state.league;
    for (var i = 0; i < L.participants.length; i++) if (L.participants[i].id === id) return L.participants[i];
    // 진행 중 제외된 사람 — 완료된 경기의 이름은 그대로 보여 준다(순위표에는 없다).
    var out = L.out || [];
    for (var j = 0; j < out.length; j++) if (out[j].id === id) return { id: out[j].id, name: out[j].name, aliases: [], out: true };
    return { name: '—', aliases: [] };
  }
  function pName(id) { return participant(id).name; }
  function pNameIn(L, id) {
    for (var i = 0; i < (L.participants || []).length; i++) if (L.participants[i].id === id) return L.participants[i].name;
    var out = (L && L.out) || [];
    for (var j = 0; j < out.length; j++) if (out[j].id === id) return out[j].name;
    return '—';
  }
  function matchById(id) {
    var L = state.league;
    for (var i = 0; i < L.matches.length; i++) if (L.matches[i].id === id) return L.matches[i];
    return null;
  }
  function eventById(id) {
    var ev = state.event;
    if (!ev || !ev.entries) return null;
    for (var i = 0; i < ev.entries.length; i++) if (ev.entries[i].id === id) return ev.entries[i];
    return null;
  }
  function evPlayer(id) {
    var ps = (state.event && state.event.players) || [];
    for (var i = 0; i < ps.length; i++) if (ps[i] === id || (ps[i] && ps[i].id === id)) return ps[i];
    return null;
  }
  // 친선경기는 좌우를 참가자 '이름'으로 저장한다 (리그 참가자 id에 얹이지 않음)
  function evName(x) { return String(x == null || x === '' ? '—' : x); }
  function resolveMatch(id, kind) { return kind === 'event' ? eventById(id) : matchById(id); }
  // 리그 경기(id)와 친선경기(id)를 같은 방식으로 이름으로 바꾼다
  function sideName(kind, id) { return kind === 'event' ? evName(id) : pName(id); }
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

  // ─────────────────────────── 참가자 집중 (이름 탭 → 내 경기 강조 · 자력 우승 조건)
  function savedFocus() { try { return localStorage.getItem(LS_FOCUS) || ''; } catch (e) { return ''; } }
  function setFocusName(name) {
    var nm = String(name == null ? '' : name).trim();
    focusPlayer = (nm && nm === focusPlayer) ? '' : nm;
    try { localStorage.setItem(LS_FOCUS, focusPlayer); } catch (e) {}
    quickDraft = {}; quickOpen = {};
    renderAll();
    if (focusPlayer) toast(focusPlayer + ' 경기만 강조 · 이름을 다시 누르면 해제');
  }
  function clearFocus() {
    focusPlayer = '';
    try { localStorage.setItem(LS_FOCUS, ''); } catch (e) {}
    renderAll();
  }
  // 남은 경기 기준 '자력 우승 / 순위 상승' 한 줄 — 승점만 계산한 참고값(순위 결정은 승점·득실·다득점·승자승).
  function titleCondition(row, rows) {
    var L = state.league;
    var ms = L.matches || [];
    function remOf(id) {
      return ms.filter(function (m) { return m.status !== 'done' && (m.a === id || m.b === id); });
    }
    if (!ms.length) return '';
    if (allDone(L)) {
      if (row.rank === 1) return '🏆 최종 우승! 리그가 끝났습니다';
      var above = rows.filter(function (r) { return r.rank === row.rank - 1; })[0];
      var gapDone = above ? above.pts - row.pts : 0;
      return '🏁 최종 ' + row.rank + '위' + (above ? ' · ' + (row.rank - 1) + '위까지 승점 ' + gapDone + ' 차' : '');
    }
    var myRem = remOf(row.id).length;
    var myMax = row.pts + 3 * myRem;
    var worst = null, need = 0;
    rows.forEach(function (r) {
      if (r.id === row.id) return;
      var rmax = r.pts + 3 * remOf(r.id).length;
      var d = rmax - myMax + 1; // 이만큼 승점을 잃어야 내 최대 승점을 넘지 못한다
      if (d > need) { need = d; worst = r; }
    });
    if (!myRem) {
      return '🏁 남은 경기 없음 · 현재 ' + row.rank + '위 (다른 경기 결과 대기)';
    }
    if (need <= 0) return '🏆 남은 ' + myRem + '경기 전승하면 <b>자력 우승</b>';
    var worstRem = worst ? remOf(worst.id).length : 0;
    if (need > worstRem * 3) {
      var up = rows.filter(function (r) { return r.rank === row.rank - 1; })[0];
      if (row.minRank === 1) return '🎯 우승 다툼 중 · 전승해도 경쟁자 승점 손실이 필요해요';
      return '🔼 ' + (up ? up.name + '까지 승점 ' + (up.pts - row.pts) + ' 차 · ' : '') + '전승하면 최고 ' + row.minRank + '위';
    }
    var dropTxt = need <= 2 ? '1무 이상' : (need <= 3 ? '1패 이상' : Math.ceil(need / 3) + '패 이상');
    return '🏆 전승 + ' + esc(worst.name) + josa(worst.name, '이', '가') + ' ' + dropTxt + '이면 <b>자력 우승</b>';
  }

  function renderFocusBar(rows) {
    var bar = $('#focusBar');
    if (!bar) return;
    var row = null;
    if (focusPlayer) rows.forEach(function (r) { if (r.name === focusPlayer) row = r; });
    if (!row) {
      if (focusPlayer) { focusPlayer = ''; try { localStorage.setItem(LS_FOCUS, ''); } catch (e) {} }
      bar.hidden = true;
      return;
    }
    var nx = nextOpponent(row);
    var cond = titleCondition(row, rows);
    bar.innerHTML = '<button class="fbx" data-act="focusclear" type="button" aria-label="강조 해제">✕</button>' +
      '<div class="fb-main">' +
        '<div class="fb-l1">' + emblemSVG(row.name, 18) + '<span>' + esc(row.name) + '</span>' +
          '<span class="fb-rank">' + row.rank + '위</span>' +
          '<span class="fb-sub">승점 ' + row.pts + ' · ' + row.played + '경기 · ' +
            (nx ? '다음 <b>' + esc(pName(nx.id)) + '</b> (' + nx.no + '경기)' : '남은 경기 없음') + '</span></div>' +
        (cond ? '<div class="fb-cond">' + cond + '</div>' : '') +
      '</div>';
    bar.hidden = false;
  }

  // ─────────────────────────── 카드 안 빠른 점수 입력 (+ / − · 저장)
  function qKeyOf(kind, id) { return (kind === 'event' ? 'event' : 'league') + ':' + id; }
  function qBase(m) {
    var lv = (m && m.status !== 'done') ? liveScoreOf(m) : null; // 실시간 골이 있으면 그 값에서 시작
    return { a: m && m.status === 'done' ? (Number(m.scoreA) || 0) : (lv ? lv.a : 0),
             b: m && m.status === 'done' ? (Number(m.scoreB) || 0) : (lv ? lv.b : 0) };
  }
  // 빠른 입력 칸의 현재 값 — 사용자가 직접 고친 칸이 아니면 항상 기준값(실시간 골)을 따라간다.
  //  · v1.7.1: 실시간 골로 0:4까지 올린 뒤 [✅ 저장]을 누르면 0:0이 저장되던 버그 수정.
  //    원인: 카드가 그려질 때 만들어진 0:0 임시값이 골이 올라가도 그대로 남아 있었다.
  function qDraft(kind, id, m) {
    var k = qKeyOf(kind, id);
    var b = qBase(m);
    var d = quickDraft[k];
    if (!d || !quickEdited[k]) {
      d = { a: b.a, b: b.b };
      quickDraft[k] = d;
    }
    return d;
  }
  // 실시간 골(+1/−1) — 화면에 펼쳐진 수동 입력 칸도 올린 점수로 즉시 맞춘다.
  function qSyncLive(kind, id, m) {
    var k = qKeyOf(kind, id);
    var b = qBase(m);
    if (!quickEdited[k]) { quickDraft[k] = { a: b.a, b: b.b }; }
    var row = document.querySelector('[data-qrow="' + k + '"]');
    if (!row) return;
    ['a', 'b'].forEach(function (sd) {
      var inp = row.querySelector('.qs-num[data-side="' + sd + '"]');
      if (inp) inp.value = quickDraft[k][sd];
    });
    qSyncDirty(kind, id, m);
  }
  function qIsDirty(kind, id, m) {
    var d = qDraft(kind, id, m), b = qBase(m);
    return m.status !== 'done' || d.a !== b.a || d.b !== b.b;
  }
  function qSyncDirty(kind, id, m) {
    var row = document.querySelector('[data-qrow="' + qKeyOf(kind, id) + '"]');
    if (!row) return;
    var btn = row.querySelector('.qs-save');
    if (btn) btn.classList.toggle('dirty', qIsDirty(kind, id, m));
  }
  function qRowHTML(kind, m, nameA, nameB, open) {
    var d = qDraft(kind, m.id, m);
    var k = qKeyOf(kind, m.id);
    function side(sd, nm, v) {
      return '<div class="qs-side">' +
        '<button class="qs-btn" data-act="qstep" data-kind="' + kind + '" data-q="' + m.id + '" data-side="' + sd + '" data-d="-1" type="button" aria-label="' + esc(nm) + ' 점수 1 빼기">−</button>' +
        '<input class="qs-num" data-q="' + m.id + '" data-kind="' + kind + '" data-side="' + sd + '" inputmode="numeric" value="' + v + '" aria-label="' + esc(nm) + ' 점수">' +
        '<button class="qs-btn" data-act="qstep" data-kind="' + kind + '" data-q="' + m.id + '" data-side="' + sd + '" data-d="1" type="button" aria-label="' + esc(nm) + ' 점수 1 더하기">+</button>' +
        '</div>';
    }
    return '<div class="tl-quick' + (open ? ' on' : '') + '" data-qrow="' + k + '">' +
      side('a', nameA, d.a) + '<span class="qs-sep">:</span>' + side('b', nameB, d.b) +
      '<button class="btn qs-save' + (qIsDirty(kind, m.id, m) ? ' dirty' : '') + '" data-act="qsave" data-kind="' + kind + '" data-q="' + m.id + '" type="button">✅ 저장</button>' +
      '</div>';
  }
  function qToggle(kind, id) {
    kind = kind === 'event' ? 'event' : 'league';
    var k = qKeyOf(kind, id);
    var m = resolveMatch(id, kind);
    if (!m) return;
    var rowNow = document.querySelector('[data-qrow="' + k + '"]');
    var isOpen = rowNow ? rowNow.classList.contains('on') : !!quickOpen[k];
    if (isOpen) { quickOpen[k] = false; delete quickDraft[k]; delete quickEdited[k]; }
    else { quickOpen[k] = true; quickDraft[k] = qBase(m); delete quickEdited[k]; }
    if (kind === 'event') renderEvent(); else renderTimeline(rankedRows());
    var row = document.querySelector('[data-qrow="' + k + '"]');
    if (row && quickOpen[k]) {
      var inp = row.querySelector('.qs-num');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  function qStep(kind, id, sd, delta) {
    kind = kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(id, kind);
    if (!m) return;
    quickEdited[qKeyOf(kind, id)] = true; // 직접 고친 칸 — 실시간 골 값으로 덮지 않는다
    var d = qDraft(kind, id, m);
    d[sd] = Math.max(0, Math.min(99, (Number(d[sd]) || 0) + delta));
    var row = document.querySelector('[data-qrow="' + qKeyOf(kind, id) + '"]');
    if (row) {
      var inp = row.querySelector('.qs-num[data-side="' + sd + '"]');
      if (inp) inp.value = d[sd];
    }
    qSyncDirty(kind, id, m);
  }
  function qTyped(el) {
    var kind = el.getAttribute('data-kind') === 'event' ? 'event' : 'league';
    var id = el.getAttribute('data-q');
    var sd = el.getAttribute('data-side');
    var m = resolveMatch(id, kind);
    if (!m) return;
    quickEdited[qKeyOf(kind, id)] = true; // 직접 고친 칸
    var d = qDraft(kind, id, m);
    var v = parseInt(String(el.value).replace(/[^0-9]/g, ''), 10);
    d[sd] = isFinite(v) ? Math.max(0, Math.min(99, v)) : 0;
    qSyncDirty(kind, id, m);
  }
  function qSave(kind, id) {
    kind = kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(id, kind);
    if (!m) return;
    // 실시간 골이 올라간 경기는 그 값을 기준으로 저장한다(직접 고친 칸이 있을 때만 그 값을 쓴다).
    var d = qDraft(kind, id, m);
    var k = qKeyOf(kind, id);
    var a = Number(d.a) || 0, b = Number(d.b) || 0;
    // 저장하면 입력 줄은 접는다(commitScore 안에서 다시 그리므로 미리 정리). 실패하면 되돌린다.
    delete quickDraft[k]; delete quickEdited[k]; delete quickOpen[k];
    var ok = commitScore(kind, m, a, b, { note: '카드에서 바로 입력' });
    if (!ok) { quickDraft[k] = { a: a, b: b }; quickEdited[k] = true; quickOpen[k] = true; }
  }

  // ─────────────────────────── 실시간 골 (+1 / −1) · 축하 애니메이션
  //  · 진행 중이거나 열린 경기에서 관전자·득점자가 카드 안에서 바로 +1(골)을 올린다.
  //  · 올린 즉시 Firebase 로 전체 상태가 저장되어, 보고 있던 모든 화면의 스코어가 같이 올라간다.
  //  · 골이 올라가면 1.9초짜리 가벼운 축하 연출(배너 + 스코프 펄스 + 불꽃)이 모든 화면에 뜬다(기기별로 끌 수 있음).
  function goalFxOn() {
    try { return localStorage.getItem(LS_GOALFX) !== '0'; } catch (e) { return true; }
  }
  function refreshGoalFxUI() {
    var chk = $('#goalFxChk');
    if (chk) chk.checked = goalFxOn();
  }
  function setGoalFx(on) {
    try { localStorage.setItem(LS_GOALFX, on ? '1' : '0'); } catch (e) {}
    refreshGoalFxUI();
    toast(on ? '골 축하 애니메이션을 켰습니다' : '골 축하 애니메이션을 껐습니다 · 스코어는 그대로 올라갑니다');
  }
  // 실시간 골 스코어 (없으면 null) — 아직 결과로 확정되지 않은 값
  function liveScoreOf(m) {
    if (!m || !m.live || m.status === 'done') return null;
    return {
      a: Math.max(0, Math.min(99, Number(m.live.a) || 0)),
      b: Math.max(0, Math.min(99, Number(m.live.b) || 0))
    };
  }
  function goalRowHTML(m, nameA, nameB, open, kind) {
    kind = kind === 'event' ? 'event' : 'league';
    var lv = liveScoreOf(m);
    function side(sd, nm) {
      return '<div class="gl-side">' +
        '<span class="gl-nm">' + esc(nm) + '</span>' +
        '<div class="gl-btns">' +
          '<button class="gl-btn plus" data-act="goal" data-kind="' + kind + '" data-g="' + m.id + '" data-side="' + sd + '" data-d="1" type="button" aria-label="' + esc(nm) + ' 골 +1">⚽ +1</button>' +
          '<button class="gl-btn minus" data-act="goal" data-kind="' + kind + '" data-g="' + m.id + '" data-side="' + sd + '" data-d="-1" type="button" aria-label="' + esc(nm) + ' 골 하나 되돌리기">−1</button>' +
        '</div></div>';
    }
    return '<div class="tl-goal' + (open ? ' on' : '') + '">' +
      '<div class="gl-head">' +
        '<span class="gl-tag">⚽ 실시간 골</span>' +
        (lv ? '<span class="gl-live" aria-label="실시간 골 스코어 ' + lv.a + ' 대 ' + lv.b + '"><i class="gl-dot" aria-hidden="true"></i>' + lv.a + ' : ' + lv.b + '</span>' : '<span class="gl-hint">골이 들어가면 +1</span>') +
      '</div>' +
      '<div class="gl-sides">' + side('a', nameA) + side('b', nameB) + '</div>' +
      '<button class="btn sm gl-end" data-act="goalend" data-kind="' + kind + '" data-g="' + m.id + '" type="button">✅ 이 스코어로 경기 종료</button>' +
      '</div>';
  }
  function goalToggle(id, kind) {
    kind = kind === 'event' ? 'event' : 'league';
    var k = String(id);
    goalOpen[k] = !goalOpen[k];
    if (kind === 'event') renderEvent(); else renderTimeline(rankedRows());
  }
  function goalTap(id, side, delta, kind) {
    kind = kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(id, kind);
    if (!m) return;
    if (m.status === 'done') { toast('이미 끝난 경기입니다 · ✏️ 수정으로 고칠 수 있어요'); return; }
    side = side === 'b' ? 'b' : 'a';
    delta = delta > 0 ? 1 : -1;
    var cur = liveScoreOf(m) || { a: 0, b: 0 };
    var next = Math.max(0, Math.min(99, cur[side] + delta));
    if (next === cur[side]) { toast(delta > 0 ? '99골까지만 올릴 수 있어요' : '0골 아래로는 내릴 수 없어요'); return; }
    var at = Date.now();
    m.live = side === 'a' ? { a: next, b: cur.b, at: at, by: editorName() } : { a: cur.a, b: next, at: at, by: editorName() };
    if (delta > 0) {
      m.goal = { n: ((m.goal && m.goal.n) || 0) + 1, side: side, at: at, by: editorName() };
      goalShown[m.id] = m.goal.n; // 내 화면에서 올린 골은 여기서 한 번만 띄운다
    }
    pushMatchLog(m, (delta > 0 ? '⚽ 골 +1' : '↩ 골 −1') + ' · ' + sideName(kind, side === 'a' ? m.a : m.b) + ' · ' + m.live.a + '-' + m.live.b);
    // 카드 하단 수동 입력 칸도 올린 점수로 즉시 맞춘다(그대로 두면 [✅ 저장]이 예전 0:0을 저장한다).
    qSyncLive(kind, m.id, m);
    // 골은 순위표(완료 경기 기준)를 바꾸지 않으므로 순위 계산 캐시는 그대로 둔다.
    persist(); renderAll();
    if (delta > 0) playGoal(m, side, true, kind);
    else toast('골을 하나 뺐습니다 · ' + m.live.a + ' : ' + m.live.b);
  }
  function goalEnd(id, kind) {
    kind = kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(id, kind);
    if (!m) return;
    if (m.status === 'done') { openScore(m.id, kind); return; }
    var lv = liveScoreOf(m) || { a: 0, b: 0 };
    var unit = kind === 'event' ? '판' : '경기';
    var msg = m.no + unit + ' · ' + sideName(kind, m.a) + ' ' + lv.a + '-' + lv.b + ' ' + sideName(kind, m.b) + '\n' +
      (m.live ? '이 스코어를 결과로 저장하고 마칩니다.' : '아직 골이 없습니다. 0-0으로 저장할까요?');
    confirmDialog('경기 종료', msg, '저장').then(function (ok) {
      if (!ok) return;
      commitScore(kind, m, lv.a, lv.b, { note: '실시간 골로 마무리' });
    });
  }
  // 골 축하 — 화면 가운데 짧은 배너(1.9초) + 스코어 펄스 + 불꽃 조각
  function playGoal(m, side, local, kind) {
    if (!m || !goalFxOn()) return;
    kind = kind === 'event' ? 'event' : 'league';
    var box = $('#goalFx');
    if (!box) return;
    var scorer = side === 'b' ? sideName(kind, m.b) : sideName(kind, m.a);
    var lv = liveScoreOf(m) || { a: 0, b: 0 };
    var who = (m.goal && m.goal.by) || '';
    $('#gfTeam').innerHTML = esc(scorer) + '<span class="gf-goal"> 득점!</span>';
    $('#gfScore').textContent = lv.a + ' : ' + lv.b;
    $('#gfSub').textContent = m.no + (kind === 'event' ? '판' : '경기') + ' · ' + (local ? '내가 올림' : (who && who !== editorName() ? who + ' 님이 올림' : '관전자가 올림'));
    var burst = $('#gfBurst');
    if (burst) {
      burst.innerHTML = '';
      var colors = ['#c6ff3d', '#ffd23b', '#49b8ff', '#ff4060', '#b3122b', '#0d7a53'];
      for (var i = 0; i < 18; i++) {
        var s = document.createElement('i');
        var ang = (Math.PI * 2 * i) / 18 + Math.random() * 0.35;
        var dist = 70 + Math.random() * 90;
        s.style.setProperty('--tx', Math.cos(ang) * dist + 'px');
        s.style.setProperty('--ty', Math.sin(ang) * dist + 'px');
        s.style.background = colors[i % colors.length];
        s.style.animationDelay = (Math.random() * 0.18).toFixed(2) + 's';
        burst.appendChild(s);
      }
    }
    box.classList.add('show');
    box.setAttribute('aria-hidden', 'false');
    clearTimeout(goalTimer);
    goalTimer = setTimeout(function () {
      box.classList.remove('show');
      box.setAttribute('aria-hidden', 'true');
    }, 1900);
  }
  // 다른 화면에서 올린 골 찾기 (원격 스냅샷 반영 때 축하를 함께 띄운다) — 리그 경기 · 친선경기 모두
  function changedGoals(prev, next) {
    if (!prev || !next) return [];
    var out = [];
    function scan(beforeList, afterList, kind) {
      var before = {};
      (beforeList || []).forEach(function (m) { before[m.id] = (m.goal && m.goal.n) || 0; });
      (afterList || []).forEach(function (m) {
        var was = before[m.id];
        if (was === undefined) return;
        var now = (m.goal && m.goal.n) || 0;
        if (now > was) out.push({ item: m, kind: kind });
      });
    }
    if (prev.league && next.league && prev.league.id === next.league.id) scan(prev.league.matches, next.league.matches, 'league');
    if (prev.event && next.event && prev.event.id === next.event.id) scan(prev.event.entries, next.event.entries, 'event');
    return out;
  }

  // ─────────────────────────── 점수 저장 · 되돌리기
  function loadUndo() {
    try {
      var a = JSON.parse(localStorage.getItem(LS_UNDO) || '[]');
      undoStack = Array.isArray(a) ? a.slice(0, 12) : [];
    } catch (e) { undoStack = []; }
  }
  function saveUndo() { try { localStorage.setItem(LS_UNDO, JSON.stringify(undoStack.slice(0, 12))); } catch (e) {} }
  function pushUndo(kind, m, prev, prevTxt) {
    undoStack.unshift({ kind: kind, id: m.id, no: m.no, prev: prev, prevTxt: prevTxt, cur: (prev.status === 'done' ? prev.scoreA + '-' + prev.scoreB : '미입력'), at: Date.now() });
    undoStack = undoStack.slice(0, 12);
    saveUndo();
    updateUndoBtn();
  }
  function updateUndoBtn() {
    var b = $('#btnUndoScore');
    if (!b) return;
    var u = undoStack[0];
    if (!u) { b.hidden = true; return; }
    b.hidden = false;
    b.textContent = '↩️ 되돌리기 · ' + (u.kind === 'event' ? '친선 ' + u.no + '판' : u.no + '경기') + ' ' + u.prevTxt + '로';
  }
  function undoScore() {
    var u = undoStack[0];
    if (!u) { toast('되돌릴 저장이 없습니다'); return; }
    var m = resolveMatch(u.id, u.kind);
    if (!m) {
      undoStack.shift(); saveUndo(); updateUndoBtn();
      toast('그 경기를 찾을 수 없어 되돌리기를 비웠습니다');
      return;
    }
    var p = u.prev || {};
    var lbl = (u.kind === 'event' ? '친선 ' + u.no + '판' : u.no + '경기');
    m.a = p.a != null ? p.a : m.a;
    m.b = p.b != null ? p.b : m.b;
    m.scoreA = p.scoreA == null ? null : p.scoreA;
    m.scoreB = p.scoreB == null ? null : p.scoreB;
    m.status = p.status === 'done' ? 'done' : 'pending';
    if (m.status !== 'done') { m.scoreA = null; m.scoreB = null; }
    if ('thumb' in p) m.thumb = p.thumb;
    m.updatedAt = Date.now(); m.updatedBy = editorName();
    pushMatchLog(m, '되돌리기 → ' + u.prevTxt);
    addLog(lbl + ' 결과 되돌리기 (' + u.prevTxt + ')');
    undoStack.shift(); saveUndo();
    persist(); invalidate(); renderAll(); updateUndoBtn(); hideResultPop();
    toast(lbl + ' 결과를 되돌렸습니다' + (m.status === 'done' ? '' : ' · 미입력 상태'));
  }

  function commitScore(kind, m, sa, sb, opts) {
    opts = opts || {};
    kind = kind === 'event' ? 'event' : 'league';
    if (!isFinite(sa) || !isFinite(sb) || sa < 0 || sb < 0 || sa > 99 || sb > 99) { toast('점수를 0~99 사이로 입력해 주세요'); return false; }
    var wasDone = m.status === 'done';
    var prev = { a: m.a, b: m.b, scoreA: m.scoreA, scoreB: m.scoreB, status: m.status };
    var prevTxt = wasDone ? (m.scoreA + '-' + m.scoreB) : '미입력';
    var na = opts.a != null ? opts.a : m.a, nb = opts.b != null ? opts.b : m.b;
    var teamsChanged = (na !== m.a || nb !== m.b);
    m.a = na; m.b = nb;
    m.scoreA = sa; m.scoreB = sb; m.status = 'done';
    // 결과가 확정되면 그 경기의 실시간 골 값은 더 이상 쓰지 않는다(결과가 기준).
    delete m.live; delete m.goal; delete goalOpen[m.id];
    m.updatedAt = Date.now(); m.updatedBy = editorName();
    if (opts.thumb) m.thumb = opts.thumb;
    var msg = prevTxt + ' → ' + sa + '-' + sb + (teamsChanged ? ' · 좌우 팀 변경' : '') +
      (opts.capture ? ' · 캡처 첨부' : '') + (opts.note ? ' · ' + opts.note : '');
    pushMatchLog(m, msg);
    addLog((kind === 'event' ? '친선 ' + m.no + '판 ' : m.no + '경기 ') + sideName(kind, m.a) + ' ' + sa + '-' + sb + ' ' + sideName(kind, m.b) + ' 저장');
    pushUndo(kind, m, prev, prevTxt);
    persist(); invalidate(); renderAll();
    notifyResult({ match: m, edited: wasDone, remote: false, kind: kind, count: 1, undo: true });
    return true;
  }

  // ─────────────────────────── 렌더: 헤더
  function renderHeader() {
    var L = state.league;
    // 헤더도 기록 탭과 같은 월 단위 차수를 보여 준다(저장된 round 값은 그대로).
    var cur = currentDisplay();
    document.title = awaitingSync ? '⚽ FC 미니리그 라운지' : ('⚽ ' + cur.name + ' · FC 미니리그 라운드');
    $('#leagueTitle').textContent = cur.name;
    $('#roundChip').textContent = cur.round + '차 리그' + (L.rounds === 2 ? ' · 2라운드' : '');
    var done = L.matches.filter(function (m) { return m.status === 'done'; }).length;
    // ✅ 리그 종료 — 한 경기라도 치렀으면 보인다(모든 경기를 마쳤으면 종료 배너에도 같이 뜼다).
    var btnFinish = $('#btnFinishLeague');
    if (btnFinish) {
      btnFinish.hidden = !(L.matches.length && !L.placeholder && done > 0);
      btnFinish.classList.toggle('is-complete', !!(L.matches.length && !L.placeholder && done === L.matches.length));
    }
    $('#progressText').textContent = done + ' / ' + L.matches.length + '경기 완료';
    $('#progressBar').style.width = (L.matches.length ? (done / L.matches.length) * 100 : 0) + '%';
    $('#defendingChip').textContent = L.defendingChampion ? '디펜딩 챔피언 ' + L.defendingChampion : '디펜딩 챔피언 —';
    var verEl = $('#verChip');
    if (verEl) { verEl.textContent = 'v' + APP_VERSION; verEl.title = '앱 버전 ' + APP_VERSION + ' · 업데이트 내역 보기'; }

    // 하단 탭 LIVE 깜빡이 — 리그와 친선경기를 각각 따로 판단한다.
    //  · 리그 탭: 실제 리그가 진행 중(임시 판 아님 · 종료 전 · 대기 경기 1경기 이상)일 때만
    //  · 친선경기 탭: 친선경기가 열려 있고(미완료 판 1판 이상)일 때만
    //  리그가 모두 끝나면 리그 탭 LIVE는 꺼지고, 친선만 남아 있으면 친선경기 탭에만 LIVE가 뜬다.
    var tabLive = $('#tabLiveBadge');
    if (tabLive) tabLive.hidden = !leagueInProgress(L);
    var tabLiveEv = $('#tabLiveBadgeEvent');
    if (tabLiveEv) tabLiveEv.hidden = !eventInProgress(state.event);
    var whileDraw = $('#btnClearLeague');
    if (whileDraw) whileDraw.style.display = L.placeholder ? 'none' : ''; // 빈 판에서는 지울 리그가 없다
    // 진행 중에만 '인원 추가' — 끝난 리그는 다음 리그에서 고른다.
    var canManage = !!(L.matches.length && !L.placeholder && L.matches.some(function (m) { return m.status !== 'done'; }));
    var btnAdd = $('#btnAddPlayer');
    if (btnAdd) btnAdd.hidden = !canManage;
    var btnDrop = $('#btnDropPlayer');
    if (btnDrop) btnDrop.hidden = !(canManage && (L.participants || []).length > 2);
    var btnRound = $('#btnRoundAdjust');
    if (btnRound) btnRound.hidden = !canManage;

    var chip = $('#modeChip');
    if (fbStatus === 'live') { chip.className = 'mode-chip live'; chip.textContent = '📡 실시간 동기화'; }
    else if (fbStatus === 'connecting') { chip.className = 'mode-chip'; chip.textContent = '⏳ 연결 중…'; }
    else if (fbStatus === 'err') { chip.className = 'mode-chip err'; chip.textContent = '⚠️ 동기화 오류 · 로컬 저장'; }
    else { chip.className = 'mode-chip'; chip.textContent = '💾 로컬 테스트 모드'; }

    document.body.classList.add('is-admin');
    renderFoot();
  }

  // 리그 진행 중 = 임시 판이 아니고, 아직 마감 전이며, 대기 경기가 한 경기 이상 남아 있다.
  function leagueInProgress(L) {
    if (!L || L.placeholder || L.closed) return false;
    var ms = L.matches || [];
    if (!ms.length) return false;
    return ms.some(function (m) { return m.status !== 'done'; });
  }
  // 친선경기 진행 중 = 친선경기가 열려 있고, 미완료 판이 한 판 이상 남아 있다.
  function eventInProgress(ev) {
    if (!ev) return false;
    var es = ev.entries || [];
    if (!es.length) return false;
    return es.some(function (e) { return e.status !== 'done'; });
  }

  // ─────────────────────────── 엠블럼 · 폼 · 다음 상대
  // 참가자별 미니 클럽 엠블럼(방패 SVG). 이름만 있으면 색·이니셜이 정해진다.
  var EMBLEMS = {
    '승철': { c1: '#f0b429', c2: '#8a4b06', mark: '승' },
    '길룡': { c1: '#0ea46b', c2: '#04553a', mark: '룡' },
    '석주': { c1: '#2f7cf6', c2: '#123c7d', mark: '석' },
    '재혁': { c1: '#e0453f', c2: '#7a1410', mark: '재' },
    '승현': { c1: '#8b5cf6', c2: '#3f2a7a', mark: '현' },
    '건희': { c1: '#0f8f8f', c2: '#064a4a', mark: '건' },
    '병철': { c1: '#64748b', c2: '#2b3646', mark: '병' }
  };
  function emblemFor(name) {
    var key = String(name == null ? '' : name).trim();
    if (EMBLEMS[key]) return EMBLEMS[key];
    var h = 0;
    for (var i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360;
    return { c1: 'hsl(' + h + ',58%,45%)', c2: 'hsl(' + h + ',58%,26%)', mark: key.charAt(0) || '?' };
  }
  function emblemSVG(name, size) {
    var prof = playerProfile(name);
    if (prof && prof.team && TEAM_BY_ID[prof.team]) return teamEmblemSVG(prof.team, size);
    var e = emblemFor(name), s = size || 22;
    return '<svg class="emb" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<path d="M12 1.6 21.6 4.6v8.1c0 4.6-4 8.4-9.6 10.1C6.4 21.1 2.4 17.3 2.4 12.7V4.6Z" fill="' + e.c1 + '" stroke="' + e.c2 + '" stroke-width="1.3" stroke-linejoin="round"/>' +
      '<path d="M12 4.3 19 6.4v6.3c0 3.2-2.9 6-7 7.4-4.1-1.4-7-4.2-7-7.4V6.4Z" fill="' + e.c2 + '" opacity=".26"/>' +
      '<text x="12" y="15.4" text-anchor="middle" font-size="9.6" font-weight="900" fill="#fff" font-family="Pretendard,system-ui,-apple-system,sans-serif">' + esc(e.mark) + '</text>' +
      '</svg>';
  }
  // 최근 5경기 폼 (오래된 → 최신) · 0경기면 휑하게 비지 않게 깔끔한 — 표시
  function formHTML(results) {
    var last = (results || []).slice(-5);
    if (!last.length) return '<span class="form-empty">—</span>';
    return '<span class="form">' + last.map(function (v) {
      return '<i class="f-' + v + '">' + (v === 'W' ? '승' : v === 'D' ? '무' : '패') + '</i>';
    }).join('') + '</span>';
  }
  // 이 참가자의 가장 앞선 대기 경기 상대
  function nextOpponent(r) {
    var ms = state.league.matches || [];
    for (var i = 0; i < ms.length; i++) {
      var m = ms[i];
      if (m.status === 'done') continue;
      if (m.a === r.id) return { id: m.b, no: m.no };
      if (m.b === r.id) return { id: m.a, no: m.no };
    }
    return null;
  }

  // ─────────────────────────── 팀 엠블럼 프리셋 · 선수 프로필(아이디/팀)
  var TEAMS = [
    { id: 'barcelona', name: '바르셀로나', bg: '#a50044', fg: '#004d98', mark: 'FCB', motif: 'stripes' },
    { id: 'atletico', name: '아틀레티코', bg: '#cb3524', fg: '#ffffff', mark: 'ATM', motif: 'stripes' },
    { id: 'real', name: '레알 마드리드', bg: '#f6f7f9', fg: '#c9a227', mark: 'RMA', motif: 'band', ink: '#1b2a4a' },
    { id: 'argentina', name: '아르헨티나', bg: '#7cb9e8', fg: '#ffffff', mark: 'ARG', motif: 'stripes', ink: '#123a63' },
    { id: 'brazil', name: '브라질', bg: '#ffdf00', fg: '#009c3b', mark: 'BRA', motif: 'diamond', ink: '#0b3d1f' },
    { id: 'mancity', name: '맨체스터 시티', bg: '#6cabdd', fg: '#1c2c5b', mark: 'MCI', motif: 'circle', ink: '#1c2c5b' },
    { id: 'liverpool', name: '리버풀', bg: '#c8102e', fg: '#f6eb61', mark: 'LFC', motif: 'band' },
    { id: 'arsenal', name: '아스널', bg: '#ef0107', fg: '#ffffff', mark: 'ARS', motif: 'band', ink: '#063672' },
    { id: 'chelsea', name: '첼시', bg: '#034694', fg: '#ffffff', mark: 'CHE', motif: 'circle' },
    { id: 'tottenham', name: '토트넘', bg: '#f7f8fa', fg: '#132257', mark: 'TOT', motif: 'band', ink: '#132257' },
    { id: 'bayern', name: '바이에른 뮌헨', bg: '#dc052d', fg: '#ffffff', mark: 'FCB', motif: 'band', ink: '#0066b2' },
    { id: 'psg', name: 'PSG', bg: '#0b1f45', fg: '#da291c', mark: 'PSG', motif: 'stripes' },
    { id: 'korea', name: '대한민국', bg: '#f7f8fa', fg: '#cd2e3a', mark: 'KOR', motif: 'circle', ink: '#0047a0' },
    { id: 'france', name: '프랑스', bg: '#1f3a93', fg: '#ffffff', mark: 'FRA', motif: 'stripes' },
    { id: 'england', name: '잉글랜드', bg: '#f7f8fa', fg: '#ce1124', mark: 'ENG', motif: 'cross', ink: '#1f3a93' },
    { id: 'portugal', name: '포르투갈', bg: '#046a38', fg: '#da291c', mark: 'POR', motif: 'band', ink: '#ffd700' },
    { id: 'benfica', name: 'SL 벤피카', bg: '#e83030', fg: '#ffffff', mark: 'SLB', motif: 'split', ink: '#ffd432' },
    { id: 'milan', name: 'AC 밀란', bg: '#111111', fg: '#fb090b', mark: 'ACM', motif: 'stripes' },
    { id: 'club', name: '기본 클럽', bg: '#475569', fg: '#94a3b8', mark: 'FC', motif: 'plain' }
  ];
  var TEAM_BY_ID = {};
  TEAMS.forEach(function (t) { TEAM_BY_ID[t.id] = t; });
  var SHIELD_PATH = 'M12 1.6 21.6 4.6v8.1c0 4.6-4 8.4-9.6 10.1C6.4 21.1 2.4 17.3 2.4 12.7V4.6Z';

  // 기본 아이디·팀 (설정에서 바꾸면 state.profiles에 저장되어 모두에게 동기화된다)
  var DEFAULT_PROFILES = {
    '승철': { nick: '중요무형유산', team: 'barcelona', altNick: 'winningiron', altTeam: 'atletico' },
    '길룡': { nick: '나는나는룡', team: 'real' },
    '재혁': { nick: '산토리생맥주', team: 'argentina' },
    '석주': { nick: '번뇌의삶', team: 'brazil' },
    '승현': { nick: '그는드릴같았다', team: 'brazil' },
    '건희': { nick: '따따구궁', team: 'real' },
    '병철': { nick: '', team: 'bayern' }
  };

  function teamName(id) { var t = TEAM_BY_ID[id]; return t ? t.name : TEAM_BY_ID.club.name; }
  function isDarkHex(hex) {
    var h = String(hex || '').replace('#', '');
    if (h.length !== 6) return true;
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 150;
  }
  function playerProfile(name) {
    var key = String(name == null ? '' : name).trim();
    var def = DEFAULT_PROFILES[key] || null;
    var p = { nick: def ? def.nick : '', team: def ? def.team : 'club' };
    if (def && def.altNick) { p.altNick = def.altNick; p.altTeam = def.altTeam; }
    var saved = (state && state.profiles && state.profiles[key]) || null;
    if (saved) {
      if (typeof saved.nick === 'string') p.nick = saved.nick;
      if (saved.team) p.team = saved.team;
      if (typeof saved.altNick === 'string') p.altNick = saved.altNick;
      if (saved.altTeam) p.altTeam = saved.altTeam;
    }
    return p;
  }
  // 표시용 아이디: 프로필 닉네임 → 참가자 별칭 순
  function nickOf(name) {
    var p = playerProfile(name);
    if (p.nick) return p.nick;
    var parts = (state && state.league && state.league.participants) || [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].name === name && parts[i].aliases && parts[i].aliases.length) return parts[i].aliases.join(', ');
    }
    return '';
  }

  function teamEmblemSVG(teamId, size) {
    var t = TEAM_BY_ID[teamId] || TEAM_BY_ID.club;
    var s = size || 22;
    var cid = 'em' + uid();
    var ink = t.ink || '#ffffff';
    var motif = '';
    if (t.motif === 'stripes') {
      motif = '<rect x="4.4" y="2.6" width="3.2" height="19.2" fill="' + t.fg + '" opacity=".9"/>' +
        '<rect x="10.4" y="2.6" width="3.2" height="19.6" fill="' + t.fg + '" opacity=".9"/>' +
        '<rect x="16.4" y="2.6" width="3.2" height="19.2" fill="' + t.fg + '" opacity=".9"/>';
    } else if (t.motif === 'band') {
      motif = '<rect x="1.6" y="12.2" width="20.8" height="5.2" fill="' + t.fg + '" opacity=".92"/>';
    } else if (t.motif === 'cross') {
      motif = '<rect x="10.5" y="1.6" width="3" height="21.2" fill="' + t.fg + '" opacity=".92"/>' +
        '<rect x="1.6" y="9.6" width="20.8" height="3" fill="' + t.fg + '" opacity=".92"/>';
    } else if (t.motif === 'diamond') {
      motif = '<path d="M12 8.4 18.2 14.9 12 21.4 5.8 14.9Z" fill="' + t.fg + '" opacity=".95"/>';
    } else if (t.motif === 'circle') {
      motif = '<circle cx="12" cy="15.2" r="5.2" fill="' + t.fg + '" opacity=".92"/>';
    } else if (t.motif === 'split') {
      motif = '<rect x="12" y="1.6" width="12" height="22.4" fill="' + t.fg + '"/>';
    }
    var markSize = t.mark.length >= 3 ? 7 : 8.6;
    var halo = isDarkHex(ink) ? 'rgba(255,255,255,.55)' : 'rgba(0,0,0,.32)';
    return '<svg class="emb emb-team" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
      '<defs><clipPath id="' + cid + '"><path d="' + SHIELD_PATH + '"/></clipPath></defs>' +
      '<path d="' + SHIELD_PATH + '" fill="' + t.bg + '"/>' +
      '<g clip-path="url(#' + cid + ')">' + motif + '</g>' +
      '<path d="' + SHIELD_PATH + '" fill="none" stroke="rgba(15,23,42,.35)" stroke-width="1.2" stroke-linejoin="round"/>' +
      '<text x="12" y="16.9" text-anchor="middle" font-size="' + markSize + '" font-weight="900" fill="' + ink + '"' +
        ' stroke="' + halo + '" stroke-width="1.5" paint-order="stroke"' +
        ' font-family="Pretendard,system-ui,-apple-system,sans-serif">' + esc(t.mark) + '</text>' +
      '</svg>';
  }

  // ─────────────────────────── 렌더: 리그 (실시간 순위 → 1~N경기 타임라인)
  function tlTags(m) {
    var L = state.league;
    var tags = [];
    if (m.no === 1) tags.push('<span class="tl-tag lime">개막전</span>');
    if (m.no === L.matches.length) tags.push('<span class="tl-tag">최종전</span>');
    if (isDefending(m.a) || isDefending(m.b)) tags.push('<span class="tl-tag gold">디펜딩</span>');
    // 진행 중 제외된 사람과 치른 완료 경기 — 기록은 남기되 순위표에는 들어가지 않는다.
    if (m.status === 'done' && ((L.out || []).some(function (o) { return o.id === m.a; }) || (L.out || []).some(function (o) { return o.id === m.b; }))) {
      tags.push('<span class="tl-tag">제외 경기</span>');
    }
    return tags.join('');
  }

  // 1경기부터 마지막 경기까지 한 줄씩. 3열 대칭 스코어보드
  // [홈 엠블럼·이름] [상태·스코어] [원정 엠블럼·이름] — 좌우가 절대 한쪽으로 쏠리지 않게.
  function timelineCardHTML(m, kind) {
    var A = participant(m.a), B = participant(m.b);
    var done = m.status === 'done';
    var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
    var aw = done && sa > sb, bw = done && sb > sa;
    var lv = liveScoreOf(m); // 실시간으로 올라간 골 (아직 결과 저장 전)
    var tags = tlTags(m);
    var liveNow = !done && (kind === 'now' || !!lv); // 지금 돌아가는 경기 — 중앙 점수·배지 강조
    var top;
    if (done) top = '<span class="tl-state">종료 · ' + m.no + '경기</span>';
    else if (liveNow) top = '<span class="tl-live"><i class="tl-dot" aria-hidden="true"></i>LIVE · 경기중</span>';
    else if (kind === 'next') top = '<span class="tl-state next">NEXT · ' + m.no + '경기</span>';
    else top = '<span class="tl-state">' + m.no + '경기 · 대기</span>';
    var mid = done
      ? '<span class="tl-score"><b class="' + (aw ? 'w' : '') + '">' + sa + '</b><i>-</i><b class="' + (bw ? 'w' : '') + '">' + sb + '</b></span>'
      : lv
        ? '<span class="tl-score live" aria-label="실시간 스코어 ' + lv.a + ' 대 ' + lv.b + '"><b class="' + (lv.a > lv.b ? 'w' : '') + '">' + lv.a + '</b><i>:</i><b class="' + (lv.b > lv.a ? 'w' : '') + '">' + lv.b + '</b></span>'
        : '<span class="tl-vs">VS</span>';
    var arrows = (!done && state.league.matches.length > 1)
      ? '<div class="arrows"><button class="btn ghost" data-act="up" data-m="' + m.id + '" type="button" aria-label="위로">▲</button><button class="btn ghost" data-act="down" data-m="' + m.id + '" type="button" aria-label="아래로">▼</button></div>'
      : '';
    var btn = canEdit()
      ? (kind === 'now'
        ? '<button class="btn primary sm" data-act="openScore" data-m="' + m.id + '" type="button">📝 결과 입력</button>'
        : '<button class="btn ghost sm" data-act="openScore" data-m="' + m.id + '" type="button">' + (done ? '✏️ 수정' : '📝 입력') + '</button>')
      : '';
    var thumb = m.thumb ? '<img class="tl-thumb" src="' + m.thumb + '" alt="' + m.no + '경기 캡처" data-act="zoom" data-src="' + m.id + '">' : '';
    var meta = done
      ? (m.updatedAt ? timeLabel(m.updatedAt) + ' 저장' : '경기 종료')
      : (kind === 'now' ? '지금 이 경기' : kind === 'next' ? '바로 다음 차례' : '대기 중');
    var isFocus = !!focusPlayer && (A.name === focusPlayer || B.name === focusPlayer);
    var cardCls = 'tl-card ' + kind + (lv ? ' has-live' : '') + (liveNow ? ' is-live' : '') + (focusPlayer ? (isFocus ? ' focus' : ' dim') : '');
    var qk = qKeyOf('league', m.id);
    var open = quickOpen[qk] === undefined ? false : !!quickOpen[qk];
    var gOpen = goalOpen[m.id] === undefined ? (kind === 'now' && !done) : !!goalOpen[m.id];
    var goalBtn = (!done && canEdit() && !gOpen)
      ? '<button class="btn ghost sm" data-act="goaltoggle" data-g="' + m.id + '" type="button" aria-label="' + m.no + '경기 실시간 골 입력" title="실시간 골 입력">⚽</button>'
      : '';
    return '<article class="' + cardCls + '">' +
      (tags ? '<div class="tl-tags">' + tags + '</div>' : '') +
      '<div class="tl-board">' +
        '<div class="tl-team l"><span class="emb-wrap">' + emblemSVG(A.name, 32) + '</span>' +
          '<button class="tl-nm-btn" data-act="focus" data-name="' + esc(A.name) + '" type="button" title="' + esc(A.name) + ' 경기만 강조"><span class="tl-nm' + (bw ? ' dim' : '') + '">' + esc(A.name) + '</span></button>' +
          '<span class="tl-ali">' + esc(nickOf(A.name)) + '</span></div>' +
        '<div class="tl-center"><button class="tl-score-btn" data-act="qtoggle" data-kind="league" data-q="' + m.id + '" type="button" aria-label="' + m.no + '경기 점수 직접 입력" title="눌러서 직접 입력">' + top + mid + '</button></div>' +
        '<div class="tl-team r"><span class="emb-wrap">' + emblemSVG(B.name, 32) + '</span>' +
          '<button class="tl-nm-btn" data-act="focus" data-name="' + esc(B.name) + '" type="button" title="' + esc(B.name) + ' 경기만 강조"><span class="tl-nm' + (aw ? ' dim' : '') + '">' + esc(B.name) + '</span></button>' +
          '<span class="tl-ali">' + esc(nickOf(B.name)) + '</span></div>' +
      '</div>' +
      (done ? '' : goalRowHTML(m, A.name, B.name, gOpen, 'league')) +
      qRowHTML('league', m, A.name, B.name, open) +
      '<div class="tl-foot"><span class="tl-meta">' + meta + '</span>' +
        '<div class="tl-acts">' + thumb + arrows + goalBtn + btn + '</div></div>' +
      '</article>';
  }

  // v1.7.4 — 시상식(우승 배너)은 경기 목록 '바로 아래'(하단 액션 버튼 위)에 붙는다.
  //  마지막 경기를 저장한 사람이 화면을 위로 올리지 않아도 그 자리에서 우승을 보게 하려는 것.
  function finishBannerHTML(rows) {
    var champs = rows.filter(function (r) { return r.rank === 1; });
    var name = champs.map(function (c) { return c.name; }).join(' · ');
    var pts = champs[0] ? champs[0].pts : 0;
    var gd = champs[0] ? champs[0].gd : 0;
    return '<div class="tl-finish" id="finishBanner">' +
      '<div class="tf-top">🏁 LEAGUE FINISHED</div>' +
      '<div class="tf-name">🏆 ' + esc(name) + '</div>' +
      '<div class="tf-sub">' + (champs.length > 1 ? '공동 우승' : '우승') + ' · 승점 ' + pts + ' · 득실 ' + signed(gd) + '</div>' +
      '<div class="tf-acts">' +
        '<button class="btn sm primary" data-act="finishLeague" type="button">✅ 리그 종료 (기록으로 보내기)</button>' +
        '<button class="btn sm" data-act="awards" type="button">🏆 시상식</button>' +
        '<button class="btn sm ghost" data-act="ceremony" type="button">🎉 세레머니</button>' +
        '<button class="btn sm ghost" data-act="copy" type="button">📋 결과 복사</button>' +
        '<button class="btn sm ghost" data-act="openEvent" type="button">🎲 친선경기</button>' +
      '</div></div>';
  }

  function emptyStartHTML() {
    return '<div class="tl-hint">아직 시작한 리그가 없습니다.' +
      '<span class="tl-hint-acts">' +
        '<button class="btn primary sm" data-act="newLeague" type="button">➕ 새 리그 만들기</button>' +
        '<button class="btn ghost sm" data-act="openEvent" type="button">🎲 친선경기</button>' +
      '</span></div>';
  }

  function renderTimeline(rows) {
    var L = state.league;
    var el = $('#matchTimeline');
    if (!el) return;
    var n = L.matches.length;
    var demo = !!L.placeholder; // 아직 시작하지 않은 임시 판 — 진행 중 강조 없이
    var sub = $('#timelineSub');
    if (sub) sub.textContent = n ? ('1~' + n + '경기') : '';
    if (!n) {
      el.innerHTML = demo
        ? emptyStartHTML()
        : '<div class="empty">아직 대진이 없습니다.<br><b>➕ 새 리그</b>로 1경기부터 시작하세요.</div>';
      return;
    }
    var pending = L.matches.filter(function (m) { return m.status !== 'done'; });
    var nowId = demo ? null : (pending[0] ? pending[0].id : null);
    var nextId = demo ? null : (pending[1] ? pending[1].id : null);
    var html = '';
    if (demo) html += emptyStartHTML();
    var scn = demo ? null : lastMatchScenarioCached(L);
    L.matches.forEach(function (m) {
      var kind = m.status === 'done' ? 'done' : (m.id === nowId ? 'now' : (m.id === nextId ? 'next' : 'up'));
      html += timelineCardHTML(m, kind);
      if (scn && m.id === scn.match.id) html += scenarioHTML(scn);
    });
    // v1.7.4 — 모든 경기가 끝나면 우승 배너를 마지막 경기 카드 아래(하단 버튼 위)에 붙인다.
    if (!pending.length) html += finishBannerHTML(rows);
    el.innerHTML = html;
  }

  function renderStandings(rows) {
    var L = state.league;
    var done = allDone(L);
    var demo = !!L.placeholder;
    var tb = gfTieInfo(rows);
    renderTieNote($('#standingsTie'), tb);
    if (!rows.length) {
      $('#standingsBody').innerHTML = '<tr><td colspan="13" style="padding:18px;color:var(--muted)">참가자가 없습니다</td></tr>';
      return;
    }
    if (!L.matches.length && demo) {
      // 빈 판: 순위표 숫자를 늘어놓지 않고 안내 한 줄만
      $('#standingsBody').innerHTML = '<tr><td colspan="13" style="padding:16px;color:var(--muted)">아직 리그가 없습니다 · <b>➕ 새 리그 만들기</b>로 시작하세요</td></tr>';
      return;
    }
    var rankCount = {};
    rows.forEach(function (r) { rankCount[r.rank] = (rankCount[r.rank] || 0) + 1; });
    var html = '';
    rows.forEach(function (r) {
      var b = badgeFor(r, done), st = r.streak;
      var adv = tb.byRow[r.id];
      var gdCls = r.gd > 0 ? 'gdpos' : (r.gd < 0 ? 'gdneg' : '');
      // 동률은 '–' 대신 공동 순위 숫자로 (같은 순위 참가자가 2명 이상이면 점선 밑줄 + 툴팁)
      var joint = (rankCount[r.rank] || 0) > 1;
      var rankTxt = joint
        ? '<span class="rk-tie" title="공동 ' + r.rank + '위" aria-label="공동 ' + r.rank + '위">' + r.rank + '</span>'
        : String(r.rank);
      var nx = nextOpponent(r);
      var form = formHTML(r.results);
      var badges = (b ? '<span class="badge ' + b.cls + '">' + b.text + '</span>' : '') +
        (adv ? tieAdvChip(adv) : '') +
        (st ? '<span class="badge ' + st.cls + '">' + st.txt + '</span>' : '') +
        (done || demo ? '' : '<span class="prob">🎯 ' + pct(r.prob) + '</span>');
      var isFocus = !!focusPlayer && r.name === focusPlayer;
      var rowCls = 'prow-main' + (r.rank === 1 && r.played > 0 ? ' top' : '') + (isFocus ? ' focus' : (focusPlayer ? ' dim' : ''));
      html += '<tr class="' + rowCls + '">' +
        '<td class="rk">' + rankTxt + '</td>' +
        '<td class="pname"><button class="nm-btn" data-act="focus" data-name="' + esc(r.name) + '" type="button" aria-pressed="' + (isFocus ? 'true' : 'false') + '" title="' + esc(r.name) + ' 경기만 강조">' + emblemSVG(r.name, 20) +
          '<span class="nm-txt">' + esc(r.name) + '</span></button>' +
          '<small>' + esc(nickOf(r.name)) + '</small></td>' +
        '<td>' + r.played + '</td>' +
        '<td class="pts">' + r.pts + '</td>' +
        '<td class="wcell' + (r.w ? '' : ' z') + '">' + r.w + '</td>' +
        '<td class="dcell' + (r.d ? '' : ' z') + '">' + r.d + '</td>' +
        '<td class="lcell' + (r.l ? '' : ' z') + '">' + r.l + '</td>' +
        '<td class="gfcell' + (adv ? ' tiehi' : '') + '" title="득점' + (adv ? ' · 다득점 우위' : '') + '">' + r.gf + '</td>' +
        '<td class="gacell" title="실점">' + r.ga + '</td>' +
        '<td class="' + gdCls + '">' + signed(r.gd) + '</td>' +
        '<td class="fcell">' + form + '</td>' +
        '<td class="nxcell">' + (nx
          ? '<span class="nx">' + emblemSVG(pName(nx.id), 16) + '<b>' + esc(pName(nx.id)) + '</b><em>' + nx.no + '경기</em></span>'
          : '<span class="muted">—</span>') + '</td>' +
        '<td class="badge-cell">' + badges + '</td></tr>';
      if (badges || form || nx) {
        html += '<tr class="badge-row' + (focusPlayer && !isFocus ? ' dim' : '') + '"><td colspan="10"><span class="mini-badges">' + badges +
          '<span class="mini-form">' + form + '</span>' +
          (nx ? '<span class="mini-nx">다음 <b>' + esc(pName(nx.id)) + '</b></span>' : '') +
          '</span></td></tr>';
      }
    });
    $('#standingsBody').innerHTML = html;
  }

  // ─────────────────────────── 친선경기 순위 — 참가자마다 경기 수가 달라도 공정하게
  //  기준: 경기당 승점(승점÷경기) › 경기당 득실차 › 경기당 득점 › 승리 수 › 이름
  function eventTable(ev) {
    var names = [];
    var push = function (n) {
      var k = String(n == null ? '' : n).trim();
      if (k && k !== '—' && names.indexOf(k) < 0) names.push(k);
    };
    ((ev && ev.players) || []).forEach(push);
    ((ev && ev.entries) || []).forEach(function (e) { push(e.a); push(e.b); });
    var rows = names.map(function (n) {
      return { name: n, played: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, pts: 0 };
    });
    var by = {};
    rows.forEach(function (r) { by[r.name] = r; });
    ((ev && ev.entries) || []).forEach(function (e) {
      if (e.status !== 'done') return;
      var A = by[String(e.a == null ? '' : e.a).trim()], B = by[String(e.b == null ? '' : e.b).trim()];
      var sa = Number(e.scoreA) || 0, sb = Number(e.scoreB) || 0;
      if (A) {
        A.played++; A.gf += sa; A.ga += sb;
        if (sa > sb) { A.w++; A.pts += 3; } else if (sa < sb) A.l++; else { A.d++; A.pts++; }
      }
      if (B) {
        B.played++; B.gf += sb; B.ga += sa;
        if (sb > sa) { B.w++; B.pts += 3; } else if (sb < sa) B.l++; else { B.d++; B.pts++; }
      }
    });
    rows.forEach(function (r) {
      r.gd = r.gf - r.ga;
      r.ppg = r.played ? r.pts / r.played : -1;
      r.gdpg = r.played ? r.gd / r.played : 0;
      r.gfpg = r.played ? r.gf / r.played : 0;
    });
    rows.sort(function (a, b) {
      return (b.ppg - a.ppg) || (b.gdpg - a.gdpg) || (b.gfpg - a.gfpg) || (b.w - a.w) ||
        String(a.name).localeCompare(String(b.name), 'ko');
    });
    var rank = 0, prev = null;
    rows.forEach(function (r, i) {
      var same = prev && Math.abs(prev.ppg - r.ppg) < 1e-9 && Math.abs(prev.gdpg - r.gdpg) < 1e-9 && Math.abs(prev.gfpg - r.gfpg) < 1e-9;
      if (!same) rank = i + 1;
      r.rank = rank;
      prev = r;
    });
    return rows;
  }
  function eventAllDone(ev) {
    return !!(ev && (ev.entries || []).length) && ev.entries.every(function (e) { return e.status === 'done'; });
  }
  function eventLeaders(ev) {
    return eventTable(ev).filter(function (r) { return r.rank === 1 && r.played > 0; });
  }

  // 친선경기 순위 — 리그 순위표와 같은 풀 스탯 표(승·무·패·득·실·득실차·승점·경기당 승점).
  //  결과가 들어오는 대로 바로 바뀌고, 표라서 모바일에서도 한눈에 들어온다.
  function renderEventRank(ev) {
    var box = $('#evRankBox');
    if (!box) return;
    if (!ev || !(ev.entries || []).length) { box.hidden = true; return; }
    box.hidden = false;
    var rows = eventTable(ev);
    var doneN = ev.entries.filter(function (e) { return e.status === 'done'; }).length;
    var st = $('#evRankState');
    if (st) st.textContent = doneN + '/' + ev.entries.length + '판 반영' + (doneN < ev.entries.length ? ' · 진행 중' : ' · 종료');
    // v1.7.4 — 우승 배너는 순위표 안이 아니라 경기 목록 바로 아래(#evFinish)에서 그린다.
    var body = $('#evRankBody');
    if (!body) return;
    var rankCount = {};
    rows.forEach(function (r) { rankCount[r.rank] = (rankCount[r.rank] || 0) + 1; });
    body.innerHTML = rows.map(function (r) {
      var joint = (rankCount[r.rank] || 0) > 1;
      var rankTxt = joint
        ? '<span class="rk-tie" title="공동 ' + r.rank + '위" aria-label="공동 ' + r.rank + '위">' + r.rank + '</span>'
        : String(r.rank);
      var gdCls = r.gd > 0 ? 'gdpos' : (r.gd < 0 ? 'gdneg' : '');
      return '<tr class="ev-row' + (r.rank === 1 && r.played > 0 ? ' top' : '') + '">' +
        '<td class="rk">' + rankTxt + '</td>' +
        '<td class="pname ev-pname"><span class="nm-row">' + emblemSVG(r.name, 18) +
          '<span class="ev-nm">' + esc(r.name) + '</span></span></td>' +
        '<td>' + r.played + '</td>' +
        '<td class="pts">' + r.pts + '</td>' +
        '<td class="wcell' + (r.w ? '' : ' z') + '">' + r.w + '</td>' +
        '<td class="dcell' + (r.d ? '' : ' z') + '">' + r.d + '</td>' +
        '<td class="lcell' + (r.l ? '' : ' z') + '">' + r.l + '</td>' +
        '<td class="ev-gf">' + r.gf + '</td><td class="ev-ga">' + r.ga + '</td>' +
        '<td class="' + gdCls + '">' + signed(r.gd) + '</td>' +
        '<td class="ev-ppg">' + (r.played ? r.ppg.toFixed(2) : '—') + '</td></tr>';
    }).join('');
  }

  // v1.7.4 — 친선경기도 마지막 판이 끝나면 우승 배너를 경기 목록 바로 아래(하단 버튼 위)에.
  //  리그 종료 배너와 같은 모양(.tl-finish)으로 맞춰 두 탭이 같은 자리에서 같은 것을 보여 준다.
  function eventFinishHTML(ev) {
    var leads = eventLeaders(ev);
    if (!leads.length) return '';
    var lead = leads[0];
    return '<div class="tl-finish ev-finish" id="evFinishBanner">' +
      '<div class="tf-top">🏁 FRIENDLY FINISHED</div>' +
      '<div class="tf-name">🏆 ' + leads.map(function (r) { return esc(r.name); }).join(' · ') + '</div>' +
      '<div class="tf-sub">' + (leads.length > 1 ? '공동 우승' : '우승') + ' · ' +
        lead.w + '승 ' + lead.d + '무 ' + lead.l + '패 (' + lead.played + '판) · 경기당 승점 ' + lead.ppg.toFixed(2) + '</div>' +
      '<div class="tf-acts">' +
        '<button class="btn sm primary" data-act="finishEvent" type="button">✅ 친선 종료 (기록으로 보내기)</button>' +
        '<button class="btn sm ghost" data-act="copy" type="button">📋 결과 복사</button>' +
        '<button class="btn sm ghost" data-act="eventReroll" type="button">🔄 다시 뽑기</button>' +
      '</div></div>';
  }

  // ─────────────────────────── 렌더: 친선경기
  function renderEvent() {
    var ev = state.event;
    var has = !!(ev && ev.entries && ev.entries.length);
    var nowEl = $('#eventNow');
    if (nowEl) nowEl.hidden = !has;
    var emptyEl = $('#eventEmpty');
    if (emptyEl) emptyEl.hidden = has;
    // 뽑기 전에만 보이는 예시 미리보기 카드
    var pv = $('#evPreview');
    if (pv) pv.hidden = has;
    renderEventPicker();
    renderEvent22(); // 1:1 친선경기가 없어도 2:2 보드는 항상 최신 상태로
    renderEventRank(ev);
    renderEvAdd();
    var finBtn = $('#btnFinishEvent');
    if (finBtn) finBtn.hidden = !(has && (ev.entries || []).some(function (e) { return e.status === 'done'; }));
    if (!has) {
      var list0 = $('#eventList');
      if (list0) list0.innerHTML = '';
      var fin0 = $('#evFinish');
      if (fin0) fin0.innerHTML = '';
      var ap0 = $('#evAddPanel');
      if (ap0) ap0.hidden = true;
      return;
    }
    var sub = $('#eventSub');
    if (sub) sub.textContent = ev.entries.length + '판 · ' + (ev.players || []).length + '명';
    var by = $('#eventBy');
    if (by) by.textContent = (ev.by ? ev.by + ' · ' : '') + timeLabel(ev.createdAt);
    renderEventBet();
    var pendingSeen = false;
    $('#eventList').innerHTML = ev.entries.map(function (e) {
      var done = e.status === 'done';
      var sa = Number(e.scoreA) || 0, sb = Number(e.scoreB) || 0;
      var isNow = !done && !pendingSeen;
      if (isNow) pendingSeen = true;
      var top = done
        ? '<span class="tl-state">종료 · ' + e.no + '판</span>'
        : (isNow ? '<span class="tl-live"><i class="tl-dot" aria-hidden="true"></i>LIVE · 경기중</span>' : '<span class="tl-state">' + e.no + '판 · 대기</span>');
      var lv = done ? null : liveScoreOf(e); // 친선경기도 실시간 골을 카드 중앙에 크게
      var mid = done
        ? '<span class="tl-score ev"><b class="' + (sa > sb ? 'w' : '') + '">' + sa + '</b><i>-</i><b class="' + (sb > sa ? 'w' : '') + '">' + sb + '</b></span>'
        : (lv
          ? '<span class="tl-score ev live" aria-label="실시간 스코어 ' + lv.a + ' 대 ' + lv.b + '"><b class="' + (lv.a > lv.b ? 'w' : '') + '">' + lv.a + '</b><i>:</i><b class="' + (lv.b > lv.a ? 'w' : '') + '">' + lv.b + '</b></span>'
          : '<span class="tl-vs">VS</span>');
      var btn = canEdit()
        ? '<button class="btn ghost sm" data-act="openEventScore" data-e="' + e.id + '" type="button">' + (done ? '✏️ 수정' : '📝 결과 입력') + '</button>'
        : '';
      var na = evName(e.a), nb = evName(e.b);
      var evK = qKeyOf('event', e.id);
      var evOpen = quickOpen[evK] === undefined ? isNow : !!quickOpen[evK];
      // 리그 경기처럼 친선경기도 실시간 골(+1/−1)과 골 축하를 쓴다.
      var gOpen = goalOpen[e.id] === undefined ? isNow : !!goalOpen[e.id];
      var goalBtn = (!done && canEdit() && !gOpen)
        ? '<button class="btn ghost sm" data-act="goaltoggle" data-kind="event" data-g="' + e.id + '" type="button" aria-label="' + e.no + '판 실시간 골 입력" title="실시간 골 입력">⚽</button>'
        : '';
      var arrows = (!done && ev.entries.length > 1)
        ? '<div class="arrows"><button class="btn ghost" data-act="evup" data-e="' + e.id + '" type="button" aria-label="위로">▲</button><button class="btn ghost" data-act="evdown" data-e="' + e.id + '" type="button" aria-label="아래로">▼</button></div>'
        : '';
      return '<article class="ev-card' + (isNow ? ' now is-live' : '') + (lv ? ' has-live' : '') + '">' +
        '<div class="ev-note">“' + esc(e.note || '') + '”</div>' +
        '<div class="tl-board">' +
          '<div class="tl-team l"><span class="emb-wrap">' + emblemSVG(na, 26) + '</span>' +
            '<span class="tl-nm' + (done && sb > sa ? ' dim' : '') + '">' + esc(na) + '</span></div>' +
          '<div class="tl-center"><button class="tl-score-btn" data-act="qtoggle" data-kind="event" data-q="' + e.id + '" type="button" aria-label="' + e.no + '판 점수 바로 입력" title="눌러서 바로 입력">' + top + mid + '</button></div>' +
          '<div class="tl-team r"><span class="emb-wrap">' + emblemSVG(nb, 26) + '</span>' +
            '<span class="tl-nm' + (done && sa > sb ? ' dim' : '') + '">' + esc(nb) + '</span></div>' +
        '</div>' +
        (done ? '' : goalRowHTML(e, na, nb, gOpen, 'event')) +
        qRowHTML('event', e, na, nb, evOpen) +
        '<div class="tl-foot"><span class="tl-meta">' + (done && e.updatedAt ? timeLabel(e.updatedAt) + ' 저장' : (isNow ? '지금 차례' : '대기')) + '</span>' +
          '<div class="tl-acts">' + arrows + goalBtn + btn + '</div></div>' +
        '</article>';
    }).join('');
    // v1.7.4 — 마지막 판까지 끝나면 경기 목록 바로 아래(하단 버튼 위)에 우승 배너
    var fin = $('#evFinish');
    if (fin) fin.innerHTML = eventAllDone(ev) ? eventFinishHTML(ev) : '';
  }

  // ─────────────────────────── 건의사항 게시판 (Firebase 상태에 함께 저장 · 실시간 공유)
  function renderSuggest() {
    var list = $('#suggList');
    var arr = (state && state.suggests) || [];
    var cnt = $('#suggCount');
    if (cnt) cnt.textContent = arr.length ? arr.length + '건' : '';
    var nameEl = $('#suggName');
    if (nameEl && !nameEl.value) nameEl.value = localCfg().adminName || '';
    if (!list) return;
    list.innerHTML = arr.length ? arr.map(function (s) {
      return '<article class="sugg-card">' +
        '<div class="sc-head"><b>' + esc(s.name || '이름 없음') + '</b>' +
          '<span class="sc-at">' + timeLabel(s.at) + '</span>' +
          '<button class="btn ghost sm sc-del" data-act="suggdel" data-id="' + esc(s.id) + '" type="button" aria-label="건의 삭제">✕</button></div>' +
        '<p class="sc-text">' + esc(s.text).replace(/\n/g, '<br>') + '</p></article>';
    }).join('') : '<div class="empty">아직 등록된 건의가 없습니다.<br>위에서 이름과 내용을 적고 <b>✍️ 등록</b>을 누르면 여기에 쌓입니다.</div>';
  }

  function addSuggest() {
    var name = (($('#suggName') || {}).value || '').trim();
    var text = (($('#suggText') || {}).value || '').trim();
    if (!text) { toast('내용을 적어 주세요'); return; }
    if (text.length > 1000) { toast('내용은 1000자까지 쓸 수 있습니다'); return; }
    if (!name) name = '익명';
    state.suggests = [{ id: uid(), name: name.slice(0, 20), text: text, at: Date.now() }].concat(state.suggests || []);
    $('#suggText').value = '';
    addLog('✍️ 건의사항 등록 — ' + name);
    persist(); renderAll();
    renderSuggest();
    toast('건의사항을 등록했습니다');
  }

  function deleteSuggest(id) {
    var it = (state.suggests || []).filter(function (s) { return s.id === id; })[0];
    if (!it) return;
    var brief = String(it.text || '').slice(0, 60);
    confirmDialog('건의 삭제', (it.name ? it.name + ': ' : '') + brief + (String(it.text || '').length > 60 ? '…' : '') + '\n이 글을 지울까요?', '지우기').then(function (ok) {
      if (!ok) return;
      state.suggests = (state.suggests || []).filter(function (s) { return s.id !== id; });
      addLog('✍️ 건의사항 삭제');
      persist(); renderAll();
      toast('건의사항을 지웠습니다');
    });
  }

  // ─────────────────────────── 렌더: 전당
  function hallRows(month) {
    var leagues = state.history.slice();
    var seen = {};
    leagues.forEach(function (h) { if (h && h.id) seen[h.id] = 1; });
    if (state.league && allDone(state.league) && !seen[state.league.id]) leagues = leagues.concat([state.league]); // 같은 리그 중복 집계 방지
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

  // ─────────────────────────── 이달의 어워드 (참가·다득점·철벽 수비·다승·무승부·기부천사)
  // 그 달(state.history + 현재 리그) 가운데 결과가 하나라도 난 리그만 센다. 진행 중인 리그도 포함.
  function monthLeagues(month) {
    var out = [];
    (state.history || []).forEach(function (lg) {
      if (lg && String(lg.date || '').slice(0, 7) === month) out.push(migrateHistory(lg));
    });
    var cur = state.league;
    if (cur && !cur.placeholder && String(cur.date || '').slice(0, 7) === month) {
      var dup = out.some(function (h) { return h.id && h.id === cur.id; });
      if (!dup) out.push(cur);
    }
    return out.filter(function (L) {
      return (L.matches || []).some(function (m) { return m.status === 'done'; });
    });
  }

  function monthAgg(month) {
    var agg = {};
    var ensure = function (name) {
      if (!agg[name]) agg[name] = { name: name, leagues: 0, matches: 0, goals: 0, conceded: 0, wins: 0, draws: 0, losses: 0 };
      return agg[name];
    };
    monthLeagues(month).forEach(function (L) {
      var byId = {};
      (L.participants || []).forEach(function (p) { byId[p.id] = p.name; ensure(p.name).leagues++; });
      (L.matches || []).forEach(function (m) {
        if (m.status !== 'done') return;
        var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
        var A = byId[m.a], B = byId[m.b];
        if (!A || !B) return;
        var a = ensure(A), b = ensure(B);
        a.matches++; b.matches++;
        a.goals += sa; a.conceded += sb;
        b.goals += sb; b.conceded += sa;
        if (sa > sb) { a.wins++; b.losses++; }
        else if (sa < sb) { b.wins++; a.losses++; }
        else { a.draws++; b.draws++; }
      });
    });
    return Object.keys(agg).map(function (k) { return agg[k]; });
  }

  // 후보 중 1위(공동 포함) — score가 같은 사람을 모두 돌려준다.
  function awardTop(list, score, filter) {
    var pool = list.filter(function (r) { return !filter || filter(r); });
    if (!pool.length) return [];
    var best = -Infinity;
    pool.forEach(function (r) { var v = score(r); if (v > best) best = v; });
    return pool.filter(function (r) { return score(r) === best; })
      .sort(function (a, b) { return (score(b) - score(a)) || a.name.localeCompare(b.name, 'ko'); });
  }

  function hallAwards(month) {
    var list = monthAgg(month);
    var defs = [
      { icon: '🗓️', name: '참가상',
        score: function (r) { return r.leagues * 1000 + r.matches; },
        desc: function (r) { return r.leagues + '회 참여 · ' + r.matches + '경기'; } },
      { icon: '⚽', name: '다득점상',
        score: function (r) { return r.goals; }, filter: function (r) { return r.goals > 0; },
        desc: function (r) { return '총 ' + r.goals + '골 · ' + r.matches + '경기'; } },
      { icon: '🧱', name: '철벽 수비상',
        score: function (r) { return -(r.conceded / r.matches); }, filter: function (r) { return r.matches >= 2; },
        desc: function (r) { return '경기당 ' + (r.conceded / r.matches).toFixed(2) + '실점 · ' + r.matches + '경기 ' + r.conceded + '실점'; } },
      { icon: '🔥', name: '다승왕',
        score: function (r) { return r.wins; }, filter: function (r) { return r.wins > 0; },
        desc: function (r) { return r.wins + '승 · ' + r.matches + '경기'; } },
      { icon: '🤝', name: '무승부 장인',
        score: function (r) { return r.draws; }, filter: function (r) { return r.draws > 0; },
        desc: function (r) { return r.draws + '무 · ' + r.matches + '경기'; } },
      { icon: '😇', name: '기부천사',
        score: function (r) { return r.conceded; }, filter: function (r) { return r.conceded > 0; },
        desc: function (r) { return r.conceded + '실점 · ' + r.matches + '경기'; } }
    ];
    return {
      hasData: list.length > 0,
      cards: defs.map(function (d) {
        var top = awardTop(list, d.score, d.filter);
        return { icon: d.icon, name: d.name, winners: top, desc: top.length ? d.desc(top[0]) : '' };
      })
    };
  }

  function renderHallAwards(month) {
    var el = $('#hallAwards');
    if (!el) return;
    var a = hallAwards(month);
    var word = month === kstMonth() ? '이달' : (Number(String(month).slice(5, 7)) + '월');
    if (!a.hasData) {
      el.innerHTML = '<div class="award-empty">' + word + ' 첫 리그가 끝나면 ' + word + '의 참가상·다득점상·철벽 수비상·다승왕·무승부 장인·기부천사가 여기에 걸립니다.</div>';
      return;
    }
    el.innerHTML = a.cards.map(function (c) {
      var shown = c.winners.slice(0, 3);
      var who = shown.length
        ? shown.map(function (w) {
            return '<span class="aw-p">' + emblemSVG(w.name, 18) + '<b>' + esc(w.name) + '</b></span>';
          }).join('') +
          (c.winners.length > shown.length ? '<span class="aw-more">외 ' + (c.winners.length - shown.length) + '명</span>' : '')
        : '<span class="aw-none">아직 없음</span>';
      return '<div class="award-card' + (shown.length ? '' : ' dim') + '">' +
        '<div class="aw-k">' + c.icon + ' ' + word + '의 ' + c.name + '</div>' +
        '<div class="aw-who">' + who + '</div>' +
        '<div class="aw-sub">' + (shown.length ? esc(c.desc) : '기록이 쌓이면 걸립니다') + '</div>' +
        '</div>';
    }).join('');
  }

  // ─────────────────────────── 1:1 상대 전적 (H2H)
  var h2hRange = 'month'; // 'month' | 'all'
  var h2hA = '';
  var h2hB = '';

  function h2hPlayerNames() {
    var names = [];
    var push = function (n) {
      var k = String(n == null ? '' : n).trim();
      if (k && names.indexOf(k) < 0) names.push(k);
    };
    var leagues = (state.history || []).slice();
    if (state.league && !state.league.placeholder) leagues.push(state.league);
    leagues.forEach(function (L) {
      ((L && L.participants) || []).forEach(function (p) { push(p.name); });
    });
    return names;
  }

  // 두 선수의 맞대결만 뽑는다 — 완료된 경기만, 점수는 항상 A 기준으로 정규화
  function h2hMatches(a, b, range) {
    var out = [];
    if (!a || !b || a === b) return out;
    var leagues = (state.history || []).slice();
    if (state.league && !state.league.placeholder) {
      var dup = leagues.some(function (h) { return h.id && h.id === state.league.id; });
      if (!dup) leagues.push(state.league);
    }
    leagues.forEach(function (L0) {
      var L = (L0 === state.league) ? L0 : migrateHistory(L0);
      if (range === 'month' && String(L.date || '').slice(0, 7) !== hallMonth) return;
      var byId = {};
      (L.participants || []).forEach(function (p) { byId[p.id] = p.name; });
      (L.matches || []).forEach(function (m) {
        if (m.status !== 'done') return;
        var na = byId[m.a], nb = byId[m.b];
        if (!na || !nb) return;
        var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
        if (na === a && nb === b) out.push({ gf: sa, ga: sb, at: m.updatedAt || 0 });
        else if (na === b && nb === a) out.push({ gf: sb, ga: sa, at: m.updatedAt || 0 });
      });
    });
    return out;
  }

  function h2hStats(list) {
    var s = { games: list.length, w: 0, d: 0, l: 0, gf: 0, ga: 0, gd: 0, rate: 0 };
    list.forEach(function (m) {
      s.gf += m.gf; s.ga += m.ga;
      if (m.gf > m.ga) s.w++; else if (m.gf < m.ga) s.l++; else s.d++;
    });
    s.gd = s.gf - s.ga;
    s.rate = s.games ? Math.round((s.w / s.games) * 100) : 0;
    return s;
  }

  function renderH2H() {
    var selA = $('#h2hA'), selB = $('#h2hB'), body = $('#h2hBody');
    if (!selA || !selB || !body) return;
    var names = h2hPlayerNames();
    if (!names.length) {
      selA.innerHTML = ''; selB.innerHTML = '';
      body.innerHTML = '<div class="h2h-empty">참가자가 생기면 1:1 전적이 집계됩니다.</div>';
      return;
    }
    if (names.indexOf(h2hA) < 0) h2hA = names.indexOf('승철') >= 0 ? '승철' : names[0];
    if (names.indexOf(h2hB) < 0 || h2hB === h2hA) {
      h2hB = '';
      for (var i = 0; i < names.length; i++) { if (names[i] !== h2hA) { h2hB = names[i]; break; } }
      if (!h2hB) h2hB = h2hA;
    }
    var opts = function (sel) {
      return names.map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === sel ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
    };
    if (selA.innerHTML !== opts(h2hA)) selA.innerHTML = opts(h2hA);
    if (selB.innerHTML !== opts(h2hB)) selB.innerHTML = opts(h2hB);
    $$('[data-h2h-range]').forEach(function (btn) {
      var r = btn.getAttribute('data-h2h-range');
      btn.classList.toggle('on', r === h2hRange);
      btn.setAttribute('aria-pressed', r === h2hRange ? 'true' : 'false');
      if (r === 'month') btn.textContent = hallMonth === kstMonth() ? '이번 달' : (Number(hallMonth.slice(5, 7)) + '월');
    });
    if (h2hA === h2hB) {
      body.innerHTML = '<div class="h2h-empty">서로 다른 두 선수를 골라 주세요.</div>';
      return;
    }
    var list = h2hMatches(h2hA, h2hB, h2hRange);
    var A = h2hStats(list);
    var B = { games: A.games, w: A.l, d: A.d, l: A.w, gf: A.ga, ga: A.gf, gd: -A.gd, rate: A.games ? Math.round((A.l / A.games) * 100) : 0 };
    var side = function (name, s, right) {
      return '<div class="h2h-side' + (right ? ' right' : '') + '">' +
        '<span class="h2h-who">' + emblemSVG(name, 22) + '<b>' + esc(name) + '</b></span>' +
        '<span class="h2h-rec"><em class="w">' + s.w + '</em>승 <em class="d">' + s.d + '</em>무 <em class="l">' + s.l + '</em>패</span>' +
        '<span class="h2h-rate">승률 <b>' + s.rate + '%</b></span>' +
        '<span class="h2h-gf">득 ' + s.gf + ' · 실 ' + s.ga + '</span>' +
        '</div>';
    };
    body.innerHTML = '<div class="h2h-card">' +
      side(h2hA, A, false) +
      '<div class="h2h-mid">' +
        '<div class="h2h-games"><b>' + A.games + '</b>경기</div>' +
        '<div class="h2h-goals"><b>' + A.gf + '</b><span>:</span><b>' + A.ga + '</b></div>' +
        '<div class="h2h-gd">득실 ' + signed(A.gd) + '</div>' +
      '</div>' +
      side(h2hB, B, true) +
      '</div>' +
      (A.games ? '' : '<div class="h2h-empty">' + (h2hRange === 'month' ? '이 달에는 ' : '아직 ') + esc(h2hA) + ' vs ' + esc(h2hB) + ' 맞대결 기록이 없습니다.</div>');
  }

  function renderHall() {
    var p = hallMonth.split('-');
    $('#hallMonth').textContent = p[0] + '년 ' + Number(p[1]) + '월';
    renderHallAwards(hallMonth);
    renderH2H();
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
  function historyCardHTML(L, opts) {
    opts = opts || {};
    var table = computeTable(L);
    var tb = gfTieInfo(table);
    var champs = table.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; });
    var complete = allDone(L);
    var hid = esc(L.id || '');
    var cur = !!opts.current;
    return '<div class="hcard' + (cur ? ' now' : '') + '" data-hid="' + hid + '">' +
      '<div class="hc-top"><h3>' + esc(opts.displayName || L.name) + '</h3><span class="hc-date">' + esc(L.date || '') + (cur ? ' · 현재 리그' : (complete ? '' : ' · 중단')) + '</span>' +
        (cur ? '' : '<button class="hc-dots" data-act="hmenu" data-id="' + hid + '" type="button" aria-label="기록 메뉴" aria-expanded="false">⋯</button>') +
      '</div>' +
      (cur ? '' : '<div class="hc-menu" hidden>' +
        '<button class="hc-del" data-act="hdel" data-id="' + hid + '" type="button">🗑️ 이 기록 삭제</button>' +
      '</div>') +
      '<div class="champ-line">' + (complete ? '🏆 ' + esc(champs.join(' · ')) : '⚠️ 중단된 리그 — 월 집계 제외') + '</div>' +
      '<table class="hc-table"><thead><tr><th>#</th><th>참가자</th><th>승점</th><th>승</th><th>무</th><th>패</th>' +
        '<th class="gf-th-h"><span class="gf-full">득점</span><span class="gf-short">득</span></th>' +
        '<th class="ga-th-h"><span class="gf-full">실점</span><span class="gf-short">실</span></th>' +
        '<th>득실</th></tr></thead><tbody>' +
        table.map(function (r) {
          var adv = tb.byRow[r.id];
          return '<tr' + (adv ? ' class="tiehi"' : '') + '><td>' + r.rank + '</td>' +
            '<td class="hc-nm">' + esc(r.name) + (adv ? tieAdvChip(adv) : '') + '</td>' +
            '<td><b>' + r.pts + '</b></td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td>' +
            '<td class="gfv' + (adv ? ' hi' : '') + '" title="득점">' + r.gf + '</td><td class="gav" title="실점">' + r.ga + '</td>' +
            '<td>' + signed(r.gd) + '</td></tr>';
        }).join('') +
      '</tbody></table>' +
      (tb.items.length ? '<div class="tie-note" role="note">' + tieNoteHTML(tb) + '</div>' : '') +
      '<div class="hc-acts">' +
        (complete ? '<button class="btn ghost sm" data-act="hcer" data-id="' + hid + '" type="button">🎉 세레머니</button>' : '') +
        (complete ? '<button class="btn ghost sm" data-act="awardsLocal" data-id="' + hid + '" type="button">🏆 시상식 다시보기</button>' : '') +
        '<button class="btn ghost sm" data-act="hdet" data-id="' + hid + '" type="button" aria-expanded="false">🔎 상세 보기</button>' +
      '</div>' +
      '<details class="hc-det"><summary>경기 스코어 보기</summary><div class="score-list">' +
        (L.matches || []).map(function (m) {
          return '<div>' + m.no + '. ' + esc(pNameIn(L, m.a)) + ' ' + (m.status === 'done' ? (m.scoreA + ' : ' + m.scoreB) : 'vs') + ' ' + esc(pNameIn(L, m.b)) + '</div>';
        }).join('') +
      '</div><div class="hc-det-note">※ 득점·실점은 위 경기 스코어에서 자동 집계했습니다.</div></details></div>';
  }

  // 같은 달 차수를 오래된 순서로 1·2·3차…로 다시 매져 보여 준다(저장값은 그대로).
  // 2026-12-16 — 월 단위로 바뀌면서, 예전 하루 단위 이름(‘2026년 12월 13일 2차 리그’)도
  //  이번 달 안에서 이어지는 ‘2026년 12월 N차 리그’로 표시만 바꿔 준다.
  var AUTO_LEAGUE_RE = /^\s*\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*\d+\s*차\s*리그\s*$/;
  var MONTH_LEAGUE_RE = /^\s*\d{4}\s*년\s*\d{1,2}\s*월\s*\d+\s*차\s*리그\s*$/;
  function displayLeagueName(name, date, round) {
    var nm = String(name || '').trim();
    if (!nm || AUTO_LEAGUE_RE.test(nm) || MONTH_LEAGUE_RE.test(nm)) return autoName(date, round);
    if (/(\d+)\s*차/.test(nm)) return nm.replace(/(\d+)\s*차/, round + '차');
    return nm; // 직접 지은 이름은 그대로 둔다
  }
  function displayNamesFor(items, current) {
    var all = (items || []).slice();
    if (current) all.push(current);
    var byMonth = {}, seen = {};
    all.forEach(function (L) {
      if (!L || !monthKeyOf(L.date)) return;
      if (L.id && seen[L.id]) return;
      if (L.id) seen[L.id] = true;
      var k = monthKeyOf(L.date);
      (byMonth[k] = byMonth[k] || []).push(L);
    });
    var out = {};
    Object.keys(byMonth).forEach(function (k) {
      var list = byMonth[k].slice().sort(function (a, b) {
        var d = String(a.date || '').localeCompare(String(b.date || ''));
        if (d) return d;
        var at = (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
        if (at) return at;
        return (Number(a.closedAt) || Number(a.createdAt) || 0) - (Number(b.closedAt) || Number(b.createdAt) || 0);
      });
      list.forEach(function (L, i) {
        if (L.id) out[L.id] = displayLeagueName(L.name, L.date, i + 1);
      });
    });
    return out;
  }
  // 지금 리그를 화면에 보일 이름·차수로 바꿔 준다(헤더·기록이 같은 번호를 쓰게).
  function currentDisplay() {
    var L = state.league;
    var disp = displayNamesFor(state.history || [], L);
    var name = (L && disp[L.id]) || (L && L.name) || '';
    var round = roundOfName(name) || (L && L.round) || 1;
    return { name: name, round: round };
  }

  function renderLeagueHistory() {
    var el = $('#historyList');
    if (!el) return;
    var items = state.history.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || (b.closedAt || 0) - (a.closedAt || 0);
    });
    var has = {};
    items.forEach(function (lg) { if (lg && lg.id) has[lg.id] = 1; });
    // 방금 끝난 현재 리그도 history 에 아직 안 들어갔을 뿐이지, 기록 목록 맨 위에 보여 준다(중복 없이).
    var nowCard = '';
    var L = state.league;
    var showCurrent = L && !L.placeholder && allDone(L) && L.matches && L.matches.length && !has[L.id];
    var dispNames = displayNamesFor(items, showCurrent ? L : null);
    if (showCurrent) {
      nowCard = historyCardHTML(migrateHistory(L), { current: true, displayName: dispNames[L.id] });
    }
    if (!items.length && !nowCard) {
      el.innerHTML = '<div class="empty">아직 지난 리그 기록이 없습니다.<br>다음 리그를 시작하면 이곳에 보관됩니다.</div>';
      return;
    }
    el.innerHTML = nowCard + items.map(function (lg) {
      return historyCardHTML(migrateHistory(lg), { displayName: dispNames[lg.id] });
    }).join('');
  }

  // 기록 탭 — 리그 기록과 친선경기 기록을 위의 전환 버튼으로 나눠 본다(v1.7.6).
  var histMode = 'league'; // 'league' | 'event'
  function renderHistory() {
    renderLeagueHistory();
    renderEventHistory();
    renderHistoryPane();
  }
  function renderHistoryPane() {
    var league = histMode !== 'event';
    var listL = $('#historyList'), listE = $('#eventHistoryList');
    if (listL) listL.hidden = !league;
    if (listE) listE.hidden = league;
    var seg = $('#histMode');
    if (seg) {
      seg.querySelectorAll('[data-histmode]').forEach(function (b) {
        var on = (b.getAttribute('data-histmode') === 'event') === !league;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    var title = $('#histTitle');
    if (title) title.textContent = league ? '과거 리그 기록' : '친선경기 기록';
    var cntL = $('#histLeagueCount');
    if (cntL) {
      // 리그 기록 목록과 같은 수를 보여 준다 — 방금 끝난 현재 리그도 기록 탭 맨 위에 함께 보이므로 더한다.
      var L = state.league;
      var extra = (L && !L.placeholder && allDone(L) && !(state.history || []).some(function (h) { return h && h.id === L.id; })) ? 1 : 0;
      cntL.textContent = ((state.history || []).length + extra) + '개';
    }
    var cntE = $('#histEventCount');
    if (cntE) cntE.textContent = ((state.eventHistory || []).length) + '건';
  }
  function evSideLine(side) {
    if (!side || !(side.names || []).length) return '—';
    var t = TEAM_BY_ID[side.team] || null;
    var own = side.owner ? ' · ' + esc(side.owner) + ' 팀' : '';
    return side.names.map(function (n) { return esc(n); }).join(' · ') +
      '<span class="muted small">' + (t ? ' (' + esc(t.name) + ')' : '') + own + '</span>';
  }
  // 친선경기 기록의 순위 행 — 옛 기록에 gf/ga가 없으면(image 둘 다 0) 판별 스코어에서 자동 집계한다.
  function eventHistoryRank(rec) {
    var rows = (rec.rank || []).map(function (r) {
      return { rank: Number(r.rank) || 0, name: r.name, played: Number(r.played) || 0, pts: Number(r.pts) || 0,
        w: Number(r.w) || 0, d: Number(r.d) || 0, l: Number(r.l) || 0,
        gf: Number(r.gf) || 0, ga: Number(r.ga) || 0, gd: Number(r.gd) || 0, ppg: Number(r.ppg) || 0 };
    });
    var hasAny = rows.some(function (r) { return r.gf || r.ga; });
    if (!hasAny && rec.mode !== '2v2' && (rec.entries || []).length) {
      var by = {};
      rows.forEach(function (r) { by[r.name] = r; r.played = 0; r.pts = 0; r.w = 0; r.d = 0; r.l = 0; r.gf = 0; r.ga = 0; });
      rec.entries.forEach(function (e) {
        if (e.status !== 'done') return;
        var A = by[e.a], B = by[e.b], sa = Number(e.scoreA) || 0, sb = Number(e.scoreB) || 0;
        if (A) { A.played++; A.gf += sa; A.ga += sb; if (sa > sb) { A.w++; A.pts += 3; } else if (sa < sb) A.l++; else { A.d++; A.pts++; } }
        if (B) { B.played++; B.gf += sb; B.ga += sa; if (sb > sa) { B.w++; B.pts += 3; } else if (sb < sa) B.l++; else { B.d++; B.pts++; } }
      });
      rows.forEach(function (r) { r.gd = r.gf - r.ga; r.ppg = r.played ? r.pts / r.played : 0; });
    }
    return rows;
  }
  function eventHistoryCardHTML(rec) {
    var hid = esc(rec.id || '');
    var is22 = rec.mode === '2v2';
    var doneN = Number(rec.done) || 0, totalN = Number(rec.total) || (rec.entries || []).length;
    var complete = is22 ? true : (totalN > 0 && doneN >= totalN);
    var modeTag = is22 ? '2 : 2 팀전' : '1 : 1 친선 · ' + doneN + '/' + totalN + '판';
    var winners = rec.winners || [];
    var top = (rec.rank || []).filter(function (r) { return r.rank === 1 && r.played > 0; })[0] || null;
    var champ = is22
      ? '<div class="champ-line">⚔️ ' + evSideLine(rec.teamA) + ' <b>vs</b> ' + evSideLine(rec.teamB) + '</div>'
      : (winners.length
        ? '<div class="champ-line">🏆 ' + esc(winners.join(' · ')) + (winners.length > 1 ? ' 공동 우승' : ' 우승') +
          (top ? ' · ' + top.w + '승 ' + top.d + '무 ' + top.l + '패 (' + top.played + '판) · 경기당 승점 ' + (Number(top.ppg) || 0).toFixed(2) : '') + '</div>'
        : '<div class="champ-line">' + (complete ? '— 기록 없음' : '⚠️ 중단된 친선경기') + '</div>');
    var erows = (!is22 && (rec.rank || []).length) ? eventHistoryRank(rec) : [];
    var table = erows.length
      ? '<table class="hc-table evh-table"><thead><tr><th>#</th><th>참가자</th><th>판</th><th>승점</th><th>승</th><th>무</th><th>패</th>' +
        '<th><span class="gf-full">득점</span><span class="gf-short">득</span></th>' +
        '<th><span class="gf-full">실점</span><span class="gf-short">실</span></th>' +
        '<th>득실</th></tr></thead><tbody>' +
        erows.map(function (r) {
          return '<tr><td>' + r.rank + '</td><td>' + esc(r.name) + '</td><td>' + r.played + '</td><td><b>' + r.pts + '</b></td><td>' + r.w + '</td><td>' + r.d + '</td><td>' + r.l + '</td>' +
            '<td title="득점">' + r.gf + '</td><td title="실점">' + r.ga + '</td><td>' + (r.gd > 0 ? '+' + r.gd : r.gd) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '';
    var scores = (rec.entries || []).length
      ? '<details class="hc-det"><summary>판별 스코어 보기</summary><div class="score-list">' +
        rec.entries.map(function (e) {
          return '<div>' + (e.no || '') + '. ' + esc(e.a) + ' ' + (e.status === 'done' ? (e.scoreA + ' : ' + e.scoreB) : 'vs') + ' ' + esc(e.b) + '</div>';
        }).join('') + '</div></details>'
      : '';
    return '<div class="hcard evh" data-ehid="' + hid + '">' +
      '<div class="hc-top"><h3>🎲 친선경기 <span class="evh-mode">' + esc(modeTag) + '</span></h3>' +
        '<span class="hc-date">' + esc(rec.date || '') + (complete ? '' : ' · 중단') + '</span>' +
        '<button class="hc-dots" data-act="evhmenu" data-id="' + hid + '" type="button" aria-label="기록 메뉴" aria-expanded="false">⋯</button>' +
      '</div>' +
      '<div class="hc-menu" hidden><button class="hc-del" data-act="evhdel" data-id="' + hid + '" type="button">🗑️ 이 기록 삭제</button></div>' +
      champ + table + scores + '</div>';
  }
  function renderEventHistory() {
    var el = $('#eventHistoryList');
    if (!el) return;
    var items = (state.eventHistory || []).slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || ((b.at || 0) - (a.at || 0));
    });
    if (!items.length) {
      el.innerHTML = '<div class="empty">아직 친선경기 기록이 없습니다.<br>친선경기를 마친 뒤 <b>✅ 친선 종료 (기록으로 보내기)</b>를 누르면 이곳에 보관됩니다.</div>';
      return;
    }
    el.innerHTML = items.map(eventHistoryCardHTML).join('');
  }
  function deleteEventHistory(id) {
    var rec = null;
    (state.eventHistory || []).forEach(function (r) { if (r && r.id === id) rec = r; });
    if (!rec) return;
    var nm = rec.mode === '2v2' ? '2:2 팀전' : ('친선경기 ' + (rec.done || 0) + '/' + (rec.total || 0) + '판');
    confirmDialog('기록 삭제', '“' + (rec.date || '') + ' ' + nm + '” 기록을 지울까요?\n이 브라우저와 Firebase에서 바로 사라집니다.', '삭제').then(function (ok) {
      if (!ok) return;
      state.eventHistory = (state.eventHistory || []).filter(function (r) { return !r || r.id !== id; });
      addLog('친선경기 기록 삭제 — ' + nm);
      persist(); invalidate(); renderAll();
      toast('기록을 삭제했습니다');
    });
  }
  function deleteHistory(id) {
    var lg = null;
    (state.history || []).forEach(function (h) { if (h.id === id) lg = h; });
    if (!lg) return;
    var nm = String(lg.name || '리그');
    confirmDialog('기록 삭제', '“' + nm + '” 기록을 지울까요?\n이 브라우저와 Firebase에서 바로 사라지고, 이달의 우승왕 집계에서도 빠집니다.', '삭제').then(function (ok) {
      if (!ok) return;
      state.history = state.history.filter(function (h) { return h.id !== id; });
      addLog('과거 리그 기록 삭제 — ' + nm);
      persist(); invalidate(); renderAll();
      toast('기록을 삭제했습니다');
    });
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
      ' · 보관된 리그 ' + ((state && state.history) || []).length + '개 · 모든 데이터는 이 브라우저와 Firebase에만 저장됩니다.' +
      ' · 앱 v' + APP_VERSION;
  }

  function renderAll() {
    // 첫 스냅샷 전(로컬 캐시 없음)에는 본 화면 대신 로딩 카드만 — '아직 시작한 리그가 없습니다'가 잠깐 새지 않게.
    var bootEl = $('#bootLoading');
    if (bootEl) bootEl.hidden = !awaitingSync;
    document.body.classList.toggle('is-booting', !!awaitingSync);
    renderHeader();
    syncDrawOverlay();
    syncActionAnim();
    var rows = rankedRows();
    renderStandings(rows);
    renderFocusBar(rows);
    renderTimeline(rows);
    renderEvent();
    renderTrash();
    updateUndoBtn();
    renderHall();
    renderHistory();
    renderSuggest();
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

  // ─────────────────────────── 점수·경기 조작 (리그 경기 · 친선경기 공통)
  function openScore(matchId, kind) {
    kind = kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(matchId, kind);
    if (!m) return;
    scoreState = { kind: kind, matchId: m.id, a: m.a, b: m.b };
    var sel = $('#scoreMatchSelect');
    if (kind === 'event') {
      var ev = state.event || { entries: [] };
      sel.innerHTML = ev.entries.map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === m.id ? ' selected' : '') + '>' + x.no + '판 · ' + esc(evName(x.a)) + ' vs ' + esc(evName(x.b)) + (x.status === 'done' ? ' (' + x.scoreA + '-' + x.scoreB + ')' : '') + '</option>';
      }).join('');
    } else {
      sel.innerHTML = state.league.matches.map(function (x) {
        return '<option value="' + x.id + '"' + (x.id === m.id ? ' selected' : '') + '>' + x.no + '경기 · ' + esc(pName(x.a)) + ' vs ' + esc(pName(x.b)) + (x.status === 'done' ? ' (' + x.scoreA + '-' + x.scoreB + ')' : '') + '</option>';
      }).join('');
    }
    var title = $('#scoreTitle');
    if (title) title.textContent = kind === 'event' ? '🎲 친선경기 결과 입력' : '📝 경기 결과 입력';
    var lvOpen = liveScoreOf(m);
    $('#seScoreA').value = m.status === 'done' ? m.scoreA : (lvOpen ? lvOpen.a : 0);
    $('#seScoreB').value = m.status === 'done' ? m.scoreB : (lvOpen ? lvOpen.b : 0);
    pendingCapture = null;
    updateScoreNames();
    setCapturePreview(m.thumb || null);
    renderMatchLog(m);
    $('#ocrStatus').textContent = 'AI 인식 결과는 저장 전 반드시 확인하세요. 레벨 숫자(예: 1472)는 무시합니다.';
    openModal('modalScore');
  }

  function updateScoreNames() {
    $('#seNameA').textContent = sideName(scoreState.kind, scoreState.a);
    $('#seNameB').textContent = sideName(scoreState.kind, scoreState.b);
  }

  function setCapturePreview(src) {
    var img = $('#capturePreview'), empty = $('#captureEmpty');
    if (src) {
      img.src = src; img.hidden = false; img.style.display = ''; empty.style.display = 'none';
    } else {
      img.hidden = true; img.style.display = 'none'; img.removeAttribute('src'); empty.style.display = 'grid';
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
    var kind = scoreState.kind === 'event' ? 'event' : 'league';
    var m = resolveMatch(scoreState.matchId, kind);
    if (!m) return;
    var sa = parseInt($('#seScoreA').value, 10), sb = parseInt($('#seScoreB').value, 10);
    if (!isFinite(sa) || !isFinite(sb) || sa < 0 || sb < 0 || sa > 99 || sb > 99) { toast('점수를 0~99 사이로 입력해 주세요'); return; }
    var capture = pendingCapture;
    var opts = { a: scoreState.a, b: scoreState.b, capture: !!capture };
    var finish = function (thumb) {
      if (thumb) opts.thumb = thumb;
      if (commitScore(kind, m, sa, sb, opts)) closeModal('modalScore');
    };
    if (capture) resizeImage(capture, 520, 0.62).then(finish);
    else finish(null);
  }

  function clearScore(matchId, kind) {
    kind = kind === 'event' ? 'event' : (scoreState.kind === 'event' ? 'event' : 'league');
    var m = resolveMatch(matchId, kind);
    if (!m) return;
    var na = sideName(kind, m.a), nb = sideName(kind, m.b);
    var lbl = kind === 'event' ? (m.no + '판') : (m.no + '경기');
    confirmDialog('결과 초기화', lbl + ' ' + na + ' vs ' + nb + '의 결과를 지울까요?\n썸네일은 남겨 둡니다.', '초기화').then(function (ok) {
      if (!ok) return;
      var prevTxt = m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : '미입력';
      var prevState = { a: m.a, b: m.b, scoreA: m.scoreA, scoreB: m.scoreB, status: m.status };
      m.status = 'pending'; m.scoreA = null; m.scoreB = null; m.updatedAt = Date.now(); m.updatedBy = editorName();
      delete m.live; delete m.goal;
      pushMatchLog(m, '결과 초기화 (' + prevTxt + ')');
      pushUndo(kind, m, prevState, prevTxt);
      addLog(lbl + ' 결과 초기화');
      persist(); invalidate(); renderAll();
      renderMatchLog(m);
      openScore(m.id, kind);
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
    toast('경기 순서를 바꿨습니다 · 타임라인 갱신');
  }

  // 친선경기 판 순서 변경 — 리그와 같은 규칙(끝난 판은 못 바꿈)
  function moveEvent(entryId, dir) {
    var ev = state.event;
    if (!ev) return;
    var i = -1;
    ev.entries.forEach(function (e, k) { if (e.id === entryId) i = k; });
    if (i < 0) return;
    var j = i + dir;
    if (j < 0 || j >= ev.entries.length) return;
    if (ev.entries[i].status === 'done' || ev.entries[j].status === 'done') { toast('이미 끝난 판은 순서를 바꿀 수 없어요'); return; }
    var label = evName(ev.entries[i].a) + ' vs ' + evName(ev.entries[i].b);
    var t = ev.entries[i]; ev.entries[i] = ev.entries[j]; ev.entries[j] = t;
    ev.entries.forEach(function (e, k) { e.no = k + 1; });
    addLog('친선경기 순서 변경 — ' + label + ' → ' + (j + 1) + '판');
    persist(); renderAll();
    toast('친선경기 순서를 바꿨습니다');
  }

  // ─────────────────────────── 결과 텍스트
  // 오늘의 MVP · 다득점 · 연승/연패 — 결과 복사 맨 위에 한 줄로
  function daySummaryLine(rows) {
    var played = rows.filter(function (r) { return r.played > 0; });
    if (!played.length) return '';
    var parts = ['🏅 MVP ' + rows[0].name + ' (' + rows[0].pts + '점)'];
    var top = played.slice().sort(function (a, b) { return (b.gf - a.gf) || (b.pts - a.pts); })[0];
    if (top && top.gf > 0) parts.push('⚽ 다득점 ' + top.name + ' ' + top.gf + '골');
    var bestW = null, bestL = null;
    rows.forEach(function (r) {
      var st = r.streak;
      if (!st) return;
      var n = parseInt(String(st.txt).replace(/[^0-9]/g, ''), 10) || 0;
      if (st.cls === 'hot' && n >= 2 && (!bestW || n > bestW.n)) bestW = { name: r.name, n: n };
      if (st.cls === 'cold' && n >= 2 && (!bestL || n > bestL.n)) bestL = { name: r.name, n: n };
    });
    if (bestW) parts.push('🔥 ' + bestW.n + '연승 ' + bestW.name);
    if (bestL) parts.push('❄️ ' + bestL.n + '연패 ' + bestL.name);
    return parts.join(' · ');
  }

  function buildResultText() {
    var L = state.league;
    var rows = rankedRows();
    var complete = allDone(L);
    var lines = [];
    lines.push(L.name + (complete ? ' 최종 결과 ⚽' : ' 중간 순위 ⚽'));
    var sum = daySummaryLine(rows);
    if (sum) lines.push(sum);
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
      lines.push(r.rank + '. ' + r.name + ' — ' + r.pts + '점 ' + r.w + '승 ' + r.d + '무 ' + r.l + '패 (득점 ' + r.gf + ' · 실점 ' + r.ga + ' · 득실 ' + signed(r.gd) + ')');
    });
    var tb = gfTieInfo(rows);
    if (tb.items.length) {
      lines.push('※ 동률 시 다득점 우선 — ' + tb.items.map(function (x) { return x.text; }).join(', '));
    }
    lines.push('');
    lines.push('⚽ 경기 결과');
    L.matches.forEach(function (m) {
      lines.push(m.no + '. ' + pName(m.a) + ' ' + (m.status === 'done' ? (m.scoreA + '-' + m.scoreB) : 'vs') + ' ' + pName(m.b));
    });
    if (state.event && state.event.entries && state.event.entries.length) {
      lines.push('');
      lines.push('🎲 친선경기');
      state.event.entries.forEach(function (e) {
        lines.push(e.no + '판. ' + evName(e.a) + ' ' + (e.status === 'done' ? (e.scoreA + '-' + e.scoreB) : 'vs') + ' ' + evName(e.b) + (e.note ? ' — ' + e.note : ''));
      });
      var et = eventTable(state.event);
      if (et.some(function (r) { return r.played > 0; })) {
        lines.push('');
        lines.push('📊 친선경기 순위 (경기당 승점 기준)');
        et.forEach(function (r) {
          lines.push(r.rank + '. ' + r.name + ' — ' + r.w + '승 ' + r.d + '무 ' + r.l + '패 · 승점 ' + r.pts +
            ' · 경기당 ' + (r.played ? r.ppg.toFixed(2) : '—') + ' (득점 ' + r.gf + ' · 실점 ' + r.ga + ' · 득실 ' + signed(r.gd) + ')');
        });
        if (eventAllDone(state.event)) {
          var leads = eventLeaders(state.event);
          if (leads.length) {
            lines.push('🏆 친선경기 우승: ' + leads.map(function (r) { return r.name; }).join(', ') +
              (leads.length > 1 ? ' (공동 우승)' : '') + ' — ' + leads[0].w + '승 ' + leads[0].d + '무 ' + leads[0].l + '패 · 경기당 승점 ' + leads[0].ppg.toFixed(2));
          }
        }
      }
    }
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
    if (gap === 0) {
      if (champ.gd === second.gd) return champ.name + ', ' + second.name + '와 승점·득실 동률 끝에 다득점 ' + champ.gf + '득으로 극적 우승!';
      return champ.name + ', ' + second.name + '와 승점 동률 끝에 득실 ' + signed(champ.gd) + '로 극적 우승!';
    }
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

  // ─────────────────────────── 이미지로 저장 (순위표 · 대진표)
  function imgTheme() {
    var dark = currentTheme() === 'dark';
    return {
      bg: dark ? '#0b090b' : '#faf6f0',
      card: dark ? '#171317' : '#fffdfa',
      line: dark ? '#332a2e' : '#e8dccb',
      soft: dark ? '#1f181c' : '#f8f0e4',
      tint: dark ? 'rgba(255,77,104,.16)' : 'rgba(179,18,43,.07)',
      txt: dark ? '#f4efe9' : '#1b1a20',
      muted: dark ? '#a89a93' : '#6f6559',
      accent: dark ? '#ff4d68' : '#b3122b',
      gold: dark ? '#f0c88c' : '#9c6b1c',
      green: dark ? '#4ade80' : '#0d7a53',
      amber: dark ? '#fbbf24' : '#b45309',
      red: dark ? '#f87171' : '#dc2626',
      blue: dark ? '#7db4ff' : '#1f4e8f'
    };
  }
  function imgFont(w, px) {
    return w + ' ' + px + 'px Pretendard,"Apple SD Gothic Neo","Malgun Gothic",system-ui,-apple-system,sans-serif';
  }
  function imgRound(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function imgFit(ctx, text, maxW) {
    var t = String(text == null ? '' : text);
    if (ctx.measureText(t).width <= maxW) return t;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }
  function imgHead(ctx, W, pad, t, mainTitle, sub, right) {
    ctx.fillStyle = t.accent;
    ctx.fillRect(0, 0, W, 8);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = imgFont('800', 18);
    ctx.fillStyle = t.accent;
    ctx.fillText('OGFC · EA SPORTS FC ONLINE', pad, 54);
    ctx.font = imgFont('900', 38);
    ctx.fillStyle = t.txt;
    ctx.fillText(imgFit(ctx, mainTitle, W - pad * 2 - 240), pad, 104);
    ctx.font = imgFont('700', 19);
    ctx.fillStyle = t.muted;
    ctx.fillText(sub, pad, 138);
    if (right) {
      ctx.textAlign = 'right';
      ctx.font = imgFont('800', 18);
      ctx.fillStyle = t.muted;
      ctx.fillText(right, W - pad, 54);
      ctx.font = imgFont('700', 17);
      ctx.fillStyle = t.accent;
      ctx.fillText('winningiron.github.io/daegeum-lounge/fc-league', W - pad, 138);
    }
    ctx.strokeStyle = t.line;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, 160);
    ctx.lineTo(W - pad, 160);
    ctx.stroke();
  }
  function imgNewCanvas(W, H, t) {
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    ctx.fillStyle = t.bg;
    ctx.fillRect(0, 0, W, H);
    return { c: c, ctx: ctx };
  }
  function drawStandingsCanvas() {
    var t = imgTheme();
    var rows = rankedRows();
    var L = state.league;
    var W = 1080, pad = 44, headH = 196, colH = 54, rowH = 60, footH = 96;
    var H = headH + colH + Math.max(1, rows.length) * rowH + footH;
    var o = imgNewCanvas(W, H, t), ctx = o.ctx;
    var done = L.matches.filter(function (m) { return m.status === 'done'; }).length;
    imgHead(ctx, W, pad, t, L.name + ' · 실시간 순위',
      (L.round + '차 리그' + (L.rounds === 2 ? ' · 2라운드' : '') + ' · ' + L.participants.length + '명 · ' + done + '/' + L.matches.length + '경기 완료'),
      kstStamp());

    // 머리글
    var top = headH;
    ctx.fillStyle = t.soft;
    ctx.fillRect(pad, top, W - pad * 2, colH);
    ctx.textBaseline = 'middle';
    var midY = top + colH / 2;
    ctx.font = imgFont('800', 18);
    ctx.fillStyle = t.muted;
    var cols = [
      { x: pad + 18, a: 'left', label: '#' },
      { x: pad + 84, a: 'left', label: '참가자' },
      { x: 560, a: 'center', label: '경기' },
      { x: 640, a: 'center', label: '승점' },
      { x: 740, a: 'center', label: '승 · 무 · 패' },
      { x: 848, a: 'center', label: '득점' },
      { x: 898, a: 'center', label: '실점' },
      { x: 965, a: 'center', label: '득실' }
    ];
    cols.forEach(function (col) { ctx.textAlign = col.a; ctx.fillText(col.label, col.x, midY); });

    // 줄
    rows.forEach(function (r, i) {
      var y = top + colH + i * rowH;
      if (r.rank === 1 && r.played > 0) {
        ctx.fillStyle = t.tint;
        ctx.fillRect(pad, y, W - pad * 2, rowH);
        ctx.fillStyle = t.accent;
        ctx.fillRect(pad, y, 5, rowH);
      } else if (i % 2 === 1) {
        ctx.fillStyle = 'rgba(128,110,90,.05)';
        ctx.fillRect(pad, y, W - pad * 2, rowH);
      }
      ctx.strokeStyle = t.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad, y + rowH);
      ctx.lineTo(W - pad, y + rowH);
      ctx.stroke();

      var cy = y + rowH / 2;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = imgFont('900', 25);
      ctx.fillStyle = (r.rank === 1 && r.played > 0) ? t.gold : t.muted;
      ctx.fillText(String(r.rank), pad + 18, cy);

      // 엠블럼 칩
      var e = emblemFor(r.name);
      imgRound(ctx, pad + 84, cy - 15, 30, 30, 8);
      ctx.fillStyle = e.c1; ctx.fill();
      ctx.font = imgFont('900', 15);
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
      ctx.fillText(String(e.mark || '').slice(0, 1), pad + 99, cy + 1);

      ctx.textAlign = 'left';
      ctx.font = imgFont('900', 26);
      ctx.fillStyle = t.txt;
      ctx.fillText(imgFit(ctx, r.name, 300), pad + 126, cy);

      ctx.textAlign = 'center';
      ctx.font = imgFont('800', 23);
      ctx.fillStyle = t.muted;
      ctx.fillText(String(r.played), 560, cy);

      ctx.font = imgFont('900', 30);
      ctx.fillStyle = t.accent;
      ctx.fillText(String(r.pts), 640, cy);

      var wdl = [
        { v: r.w, c: r.w ? t.green : t.muted, x: 700 },
        { v: r.d, c: r.d ? t.amber : t.muted, x: 740 },
        { v: r.l, c: r.l ? t.red : t.muted, x: 780 }
      ];
      ctx.font = imgFont('900', 24);
      wdl.forEach(function (w) { ctx.fillStyle = w.c; ctx.fillText(String(w.v), w.x, cy); });

      ctx.font = imgFont('900', 24);
      ctx.fillStyle = t.txt;
      ctx.fillText(String(r.gf), 848, cy);
      ctx.fillStyle = t.muted;
      ctx.fillText(String(r.ga), 898, cy);

      ctx.font = imgFont('900', 25);
      ctx.fillStyle = r.gd > 0 ? t.green : (r.gd < 0 ? t.red : t.muted);
      ctx.fillText(signed(r.gd), 965, cy);
    });

    // 아래 요약
    var fy = H - footH + 34;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = imgFont('800', 20);
    ctx.fillStyle = t.txt;
    var sum = daySummaryLine(rows) || '아직 경기 기록이 없습니다';
    ctx.fillText(imgFit(ctx, sum, W - pad * 2 - 60), pad, fy);
    ctx.font = imgFont('700', 17);
    ctx.fillStyle = t.muted;
    ctx.fillText(headline(rows, allDone(state.league)), pad, fy + 30);
    return o.c;
  }
  function drawBracketCanvas() {
    var t = imgTheme();
    var L = state.league;
    var rows = rankedRows();
    var ms = L.matches || [];
    var W = 1080, pad = 44, headH = 186, rowH = 58, footH = 96;
    var H = headH + Math.max(1, ms.length) * rowH + footH;
    var o = imgNewCanvas(W, H, t), ctx = o.ctx;
    var done = ms.filter(function (m) { return m.status === 'done'; }).length;
    var firstPending = null;
    for (var i = 0; i < ms.length; i++) { if (ms[i].status !== 'done') { firstPending = ms[i]; break; } }
    imgHead(ctx, W, pad, t, '경기 타임라인 · 대진표',
      (L.name + ' · ' + ms.length + '경기 (' + done + '경기 완료)'),
      kstStamp());

    if (!ms.length) {
      ctx.textAlign = 'center';
      ctx.font = imgFont('800', 24);
      ctx.fillStyle = t.muted;
      ctx.fillText('아직 대진이 없습니다', W / 2, headH + 40);
      return o.c;
    }
    var cy0 = headH;
    ctx.textBaseline = 'middle';
    ms.forEach(function (m, i) {
      var y = cy0 + i * rowH;
      var cy = y + rowH / 2;
      var isDone = m.status === 'done';
      var isNow = m === firstPending;
      if (isNow) { ctx.fillStyle = t.tint; ctx.fillRect(pad, y, W - pad * 2, rowH); }
      else if (i % 2 === 1) { ctx.fillStyle = 'rgba(128,110,90,.05)'; ctx.fillRect(pad, y, W - pad * 2, rowH); }
      ctx.strokeStyle = t.line; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pad, y + rowH); ctx.lineTo(W - pad, y + rowH); ctx.stroke();

      ctx.textAlign = 'left';
      ctx.font = imgFont('800', 19);
      ctx.fillStyle = t.muted;
      ctx.fillText(m.no + '경기', pad + 14, cy);

      var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
      ctx.textAlign = 'right';
      ctx.font = imgFont('900', 25);
      ctx.fillStyle = isDone && sa > sb ? t.green : t.txt;
      ctx.fillText(imgFit(ctx, pName(m.a), 300), 480, cy);

      ctx.textAlign = 'center';
      if (isDone) {
        ctx.font = imgFont('900', 27);
        ctx.fillStyle = t.txt;
        ctx.fillText(sa + ' : ' + sb, 560, cy);
      } else {
        ctx.font = imgFont('900', 20);
        ctx.fillStyle = t.muted;
        ctx.fillText('VS', 560, cy);
      }

      ctx.textAlign = 'left';
      ctx.font = imgFont('900', 25);
      ctx.fillStyle = isDone && sb > sa ? t.green : t.txt;
      ctx.fillText(imgFit(ctx, pName(m.b), 300), 640, cy);

      ctx.textAlign = 'right';
      ctx.font = imgFont('800', 18);
      ctx.fillStyle = isDone ? t.muted : (isNow ? t.accent : t.blue);
      ctx.fillText(isDone ? '종료' : (isNow ? '지금' : '대기'), W - pad - 14, cy);
    });

    var fy = H - footH + 34;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = imgFont('800', 20);
    ctx.fillStyle = t.txt;
    ctx.fillText(imgFit(ctx, daySummaryLine(rows) || '아직 경기 기록이 없습니다', W - pad * 2 - 60), pad, fy);
    ctx.font = imgFont('700', 17);
    ctx.fillStyle = t.muted;
    ctx.fillText(headline(rows, allDone(state.league)), pad, fy + 30);
    return o.c;
  }
  function saveCanvasFile(canvas, name) {
    try {
      canvas.toBlob(function (blob) {
        if (!blob) { toast('이미지를 만들지 못했습니다'); return; }
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
        toast('이미지를 저장했습니다 · 카톡에 붙여넣어 공유하세요');
      }, 'image/png');
    } catch (e) { toast('이미지를 만들지 못했습니다'); }
  }
  function saveStandingsImage() {
    if (!state.league.matches.length) { toast('저장할 순위표가 아직 없습니다'); return; }
    saveCanvasFile(drawStandingsCanvas(), 'fc리그-순위표-' + kstDate() + '.png');
  }
  function saveBracketImage() {
    if (!state.league.matches.length) { toast('저장할 대진표가 아직 없습니다'); return; }
    saveCanvasFile(drawBracketCanvas(), 'fc리그-대진표-' + kstDate() + '.png');
  }

  // ─────────────────────────── 결과 · 다음 경기 안내 팝업
  var POP_MS = 4500;
  var popTimer = null, popOnClose = null, lastPopInfo = null;

  function nextPendingMatch(L) {
    var ms = (L && L.matches) || [];
    for (var i = 0; i < ms.length; i++) if (ms[i].status !== 'done') return ms[i];
    return null;
  }
  function nextPendingEvent() {
    var es = (state.event && state.event.entries) || [];
    for (var i = 0; i < es.length; i++) if (es[i].status !== 'done') return es[i];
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
    var kind = change.kind === 'event' ? 'event' : 'league';
    var a = sideName(kind, m.a), b = sideName(kind, m.b);
    var sa = Number(m.scoreA) || 0, sb = Number(m.scoreB) || 0;
    var next = kind === 'event' ? nextPendingEvent() : nextPendingMatch(L);
    var unit = kind === 'event' ? '판' : '경기';

    lastPopInfo = {
      at: Date.now(), no: m.no, a: a, b: b, sa: sa, sb: sb, edited: !!change.edited, kind: kind,
      next: next ? { no: next.no, a: sideName(kind, next.a), b: sideName(kind, next.b) } : null
    };

    $('#rpKicker').textContent = kind === 'event'
      ? (change.edited ? '🎲 친선 결과 수정' : '🎲 친선경기 결과')
      : (change.edited ? '✏️ 결과 수정 반영' : '경기 종료');
    var byEl = $('#rpBy'), by = String(m.updatedBy || '').trim();
    byEl.textContent = change.remote ? (by && by !== editorName() ? by + ' 님이 입력' : '다른 기기에서 반영') : '';
    byEl.hidden = !change.remote;

    $('#rpNameA').textContent = a;
    $('#rpNameB').textContent = b;
    $('#rpScoreA').textContent = sa;
    $('#rpScoreB').textContent = sb;
    // 방금 결과는 상단에 컴팩트하게 — 이긴 쪽만 진하게, 진 쪽은 흐리게
    $('#rpNameA').className = 'rp-done-nm' + (sa > sb ? ' win' : '');
    $('#rpNameB').className = 'rp-done-nm right' + (sb > sa ? ' win' : '');
    $('#rpScoreA').className = sa > sb ? 'win' : '';
    $('#rpScoreB').className = sb > sa ? 'win' : '';
    var tagEl = $('#rpDoneTag');
    if (tagEl) tagEl.textContent = kind === 'event' ? '방금 친선' : '방금 결과';

    var result = sa > sb ? a + ' 승리' : (sb > sa ? b + ' 승리' : '무승부');
    $('#rpResult').textContent = (kind === 'event' ? '친선 ' : '') + m.no + unit + ' · ' + result + (change.count > 1 ? ' 외 ' + (change.count - 1) + '경기' : '');

    // v1.7.3 — 다음 경기 카드가 이 팝업의 주인공. 양 선수 이름·구단 엠블럼·VS를 크게.
    var box = $('#rpNext'), lbl = $('#rpNextLbl'), mt = $('#rpNextMatch');
    var teams = $('#rpNextTeams'), msg = $('#rpNextMsg');
    if (next) {
      var list = kind === 'event' ? ((state.event && state.event.entries) || []) : ((L && L.matches) || []);
      var remain = list.filter(function (x) { return x.status !== 'done'; }).length;
      var nA = sideName(kind, next.a), nB = sideName(kind, next.b);
      box.className = 'rp-next';
      lbl.innerHTML = '<span class="rp-next-kk">⏭️ NEXT MATCH</span><span class="rp-next-go">지금 바로 진행!</span>';
      if (teams) teams.hidden = false;
      msg.hidden = true; msg.textContent = '';
      $('#rpNextNameA').textContent = nA;
      $('#rpNextNameB').textContent = nB;
      $('#rpNextEmbA').innerHTML = emblemSVG(nA, 34);
      $('#rpNextEmbB').innerHTML = emblemSVG(nB, 34);
      mt.textContent = (kind === 'event' ? '친선 ' : '') + next.no + unit +
        (remain > 1 ? ' · 남은 ' + remain + unit : ' · 마지막 ' + unit);
    } else if (kind === 'event') {
      box.className = 'rp-next finished';
      lbl.innerHTML = '<span class="rp-next-kk">🎲 친선경기 모두 종료!</span>';
      if (teams) teams.hidden = true;
      msg.hidden = false; msg.textContent = '마지막 판까지 끝났습니다';
      mt.textContent = '수고하셨습니다 — 리그 순위에는 영향 없습니다';
    } else {
      box.className = 'rp-next finished';
      lbl.innerHTML = '<span class="rp-next-kk">🏆 모든 경기 종료!</span>';
      if (teams) teams.hidden = true;
      msg.hidden = false; msg.textContent = '모든 경기가 끝났습니다';
      mt.textContent = '이제 [🏆 시상식]으로 다 같이 보세요';
    }

    var uw = $('#rpUndoWrap');
    if (uw) uw.hidden = !(!change.remote && change.undo && undoStack.length);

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

  // v1.6.1 — 마지막 경기가 끝나도 🎉 우승 세레머니를 자동으로 띄우지 않는다(시상식과 겹치던 문제).
  // 다 같이 보는 건 종료 배너의 [🏆 시상식] 버튼으로 연다. 🎉 세레머니는 버튼을 눌렀을 때만 뜬다.
  function notifyResult(change) {
    showResultPop(change, null);
  }

  // ─────────────────────────── 업데이트 안내
  var UPDATE_NOTES = {
    version: '1.7.9',
    date: '2026-12-28',
    items: [
      { icon: '🦅', title: '팀 엠블럼에 SL 벤피카 · AC 밀란 추가', text: '⚙️ 설정 → 👕 선수 · 팀 관리의 팀 목록과 엠블럼 칩에 SL 벤피카(빨강·흰색 반반 방패 · SLB)와 AC 밀란(검정·빨강 줄무늬 방패 · ACM)이 새로 들어왔습니다. 드롭다운이나 엠블럼으로 고르기에서 고르면 순위표·경기 카드·2:2 팀전에 바로 반영됩니다. Firebase에 저장된 기존 팀·리그 기록은 바뀌지 않습니다.' }
    ]
  };

  function newsStore() {
    try { var o = JSON.parse(localStorage.getItem(LS_NEWS) || '{}') || {}; return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function newsShouldAuto() {
    var o = newsStore();
    if (o.never && String(o.never) === String(APP_VERSION)) return false;
    return o.v !== String(APP_VERSION);
  }
  function newsMark(never) {
    var o = newsStore();
    o.v = String(APP_VERSION);
    if (never) o.never = String(APP_VERSION);
    try { localStorage.setItem(LS_NEWS, JSON.stringify(o)); } catch (e) {}
  }
  // force=true면 사용자가 버전 표기·버전 안내를 직접 눌렀을 때(닫았어도 언제든 다시 열기)
  function showUpdateNotes(force) {
    if (!force && !newsShouldAuto()) return false;
    var list = $('#newsList');
    if (list) {
      list.innerHTML = UPDATE_NOTES.items.map(function (it) {
        return '<li><span class="nw-ic">' + it.icon + '</span><div class="nw-tx"><b>' + esc(it.title) + '</b><p>' + esc(it.text) + '</p></div></li>';
      }).join('');
    }
    var ver = $('#newsVersion');
    if (ver) ver.textContent = UPDATE_NOTES.date || ''; // 버전은 왼쪽 <b>에 이미 크게 표시된다
    openModal('modalNews');
    return true;
  }

  // ─────────────────────────── 세레머니
  function ceremonyStore() {
    try { var o = JSON.parse(localStorage.getItem(LS_CER_SEEN) || '{}') || {}; return (o && typeof o === 'object') ? o : {}; } catch (e) { return {}; }
  }
  function ceremonyList(name) {
    var o = ceremonyStore();
    return Array.isArray(o[name]) ? o[name].slice() : [];
  }
  function ceremonyRemember(name, val) {
    if (!val) return;
    var o = ceremonyStore();
    var arr = Array.isArray(o[name]) ? o[name].slice() : [];
    if (arr.indexOf(val) < 0) arr.push(val);
    o[name] = arr.slice(-80);
    try { localStorage.setItem(LS_CER_SEEN, JSON.stringify(o)); } catch (e) {}
  }
  function ceremonyKey(L, champs, complete) {
    return L.id + ':' + champs.map(function (c) { return c.name; }).join(',') + ':' + (complete ? 'F' : 'C');
  }
  var curCeremony = null; // 지금 떠 있는 세레머니 — 닫을 때 '다시 보지 않기'를 리그 단위로 기록

  function closeCeremony(never) {
    if (curCeremony) {
      if (curCeremony.key) ceremonyRemember('seen', curCeremony.key);
      if (never && curCeremony.leagueId) ceremonyRemember('never', curCeremony.leagueId);
    }
    curCeremony = null;
    closeModal('modalCeremony');
  }

  // 과거·마감 리그의 세레머니 다시 보기
  function showCeremonyForLeague(L) {
    if (!L) return;
    var rows = computeTable(L);
    var champs = rows.filter(function (r) { return r.rank === 1; });
    if (!champs.length) { toast('이 리그에는 우승 기록이 없습니다'); return; }
    var complete = allDone(L);
    showCeremony(champs, rows, complete, { key: ceremonyKey(L, champs, complete), leagueId: L.id });
  }

  // v1.6.1 — 자동으로는 어디서도 부르지 않는다. 🎉 세레머니는 종료 배너의 버튼을 눌렀을 때만 뜨고,
  // 마지막 경기 뒤 다 같이 보는 것은 [🏆 시상식] 하나로 정리했다. (아래 함수는 그 판단 로직을 남겨 둔 것)
  function maybeCeremony() {
    var L = state.league;
    // 아직 시작하지 않은 빈 판이나 한 경기도 치르지 않은 리그에서는 우승 연출을 띄우지 않는다
    // (모두 0승점으로 동률이라 전원 '우승 확정'으로 잘못 뜨던 문제).
    if (!L || L.placeholder) return;
    if (!(L.matches || []).some(function (m) { return m.status === 'done'; })) return;
    var rows = rankedRows();
    var complete = allDone(L);
    var champs;
    if (complete) champs = rows.filter(function (r) { return r.rank === 1; });
    else champs = rows.filter(function (r) { return r.minRank === 1 && r.maxRank === 1; });
    if (!champs.length) return;
    var key = ceremonyKey(L, champs, complete);
    // 그 리그를 '다시 보지 않기'로 정했거나, 이미 본 우승 화면이면 자동으로 띄우지 않는다.
    if (ceremonyList('never').indexOf(L.id) >= 0) return;
    if (ceremonyList('seen').indexOf(key) >= 0) return;
    showCeremony(champs, rows, complete, { key: key, leagueId: L.id });
  }

  // dropped: 세션 기억 대신 localStorage(LS_CER_SEEN)로 본 화면을 기억한다.
  function showCeremony(champs, rows, complete, ctx) {
    var names = champs.map(function (c) { return c.name; });
    if (ctx && ctx.key) ceremonyRemember('seen', ctx.key); // 한 번 띄운 화면은 새로고침해도 다시 안 뜨게
    curCeremony = ctx || null;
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

  // ─────────────────────────── 🏆 시상식 (20종 테마 · 접속한 모든 기기에 동시)
  // 경기가 모두 끝나면 생기는 [🏆 시상식] 버튼을 누르면 state.party 를 Firebase에 올리고,
  // 그 스냅샷을 받은 모든 기기가 같은 테마로 같은 순서(3위 → 2위 → 1위 → 전체 순위표)를 그린다.
  // 테마는 CEREMONY_THEMES(20종)에서 무작위로 골라 party.theme 에 담아 보내므로 모든 기기가 동일하다.
  // 연출 타임라인(초) — 0.0 암전·인트로 · 1.0 3위 · 2.5 2위 · 4.0 두구두구(1위 자리) · 6.2 1위 대폭발 · 7.4 최종 순위표.
  // 시작 시각(party.startedAt)에서 모두 계산하므로 접속한 모든 기기가 같은 순간에 같은 장면을 그린다.
  var AW_T = { third: 1000, second: 2500, drum: 4000, first: 6200, table: 7400 };
  var awTimers = [], awParty = null, awShownId = '', awBurstDone = false;

  function themeAt(i) {
    var n = CEREMONY_THEMES.length;
    var k = ((Math.floor(Number(i) || 0) % n) + n) % n;
    return { idx: k, t: CEREMONY_THEMES[k] };
  }
  function pickTheme() {
    var last = -1;
    try { last = Number(localStorage.getItem('fcleague.ceremony.theme.v1')); } catch (e) {}
    var n = CEREMONY_THEMES.length;
    var k = Math.floor(Math.random() * n);
    if (n > 1 && k === last) k = (k + 1 + Math.floor(Math.random() * (n - 1))) % n;
    try { localStorage.setItem('fcleague.ceremony.theme.v1', String(k)); } catch (e) {}
    return k;
  }
  function partyFresh(p) {
    if (!p || !p.startedAt || p.closedAt) return false;
    var age = Date.now() - Number(p.startedAt);
    return age > -3000 && age < 30000;
  }
  function leagueForParty(p) {
    if (!p) return null;
    var L = state.league;
    if (L && (!p.leagueId || p.leagueId === L.id)) return L;
    var found = null;
    (state.history || []).forEach(function (h) { if (h && h.id === p.leagueId) found = h; });
    return found ? migrateHistory(found) : null;
  }

  function awardsRows(L) {
    var rows = computeTable(L);
    var byRank = {};
    rows.forEach(function (r) { (byRank[r.rank] = byRank[r.rank] || []).push(r); });
    return { rows: rows, first: byRank[1] || [], second: byRank[2] || [], third: byRank[3] || [] };
  }

  // 위에서부터 1위(가장 크게) → 2위(중간) → 3위(작게) — 우승자가 맨 위에서 가장 눈에 띄게.
  // 등장은 반대로 3위 → 2위 → 1위 순서지만, 자리는 미리 잡아 두어 카드가 밀려 움직이지 않는다.
  function awCardsHTML(data, t) {
    var places = [
      { n: 1, rows: data.first, medal: t.medal[0], label: '우승', mark: '🏆', line: t.motto },
      { n: 2, rows: data.second, medal: t.medal[1], label: '준우승', mark: '🥈', line: '한 걸음만 더 밟은 준우승' },
      { n: 3, rows: data.third, medal: t.medal[2], label: '3위', mark: '🥉', line: '다음 시즌을 노리는 3위' }
    ];
    return places.filter(function (p) { return p.rows.length; }).map(function (p) {
      var names = p.rows.map(function (r) { return r.name; });
      var r0 = p.rows[0];
      var nicks = names.map(function (n) { return nickOf(n); }).filter(Boolean).join(' · ');
      return '<div class="aw-card p' + p.n + '" style="--medal:' + p.medal + '">' +
        '<div class="aw-card-in">' +
          '<div class="aw-medal" aria-hidden="true">' + p.mark + '</div>' +
          '<div class="aw-body">' +
            '<div class="aw-place">' + (names.length > 1 ? '공동 ' : '') + p.label + '</div>' +
            '<div class="aw-names">' + names.map(function (n) { return '<span class="aw-name">' + esc(n) + '</span>'; }).join('') + '</div>' +
            (nicks ? '<div class="aw-nick">' + esc(nicks) + '</div>' : '') +
            '<div class="aw-stats"><span><b>' + r0.pts + '</b>승점</span><span><b>' + signed(r0.gd) + '</b>득실</span><span><b>' + r0.w + '</b>승</span></div>' +
            '<div class="aw-motto">' + esc(p.line) + '</div>' +
          '</div>' +
        '</div>' +
        // 1위 자리는 비워 두었다가 4.0~6.2초에 두구두구로 채운다.
        (p.n === 1 ? '<div class="aw-drum" aria-hidden="true"><b>🥁</b><span>두구두구두구...!</span></div>' : '') +
        '</div>';
    }).join('');
  }

  function awTableHTML(rows) {
    var tb = gfTieInfo(rows);
    return '<div class="aw-tbl-head">최종 순위표</div><div class="aw-tbl">' + rows.map(function (r) {
      var adv = tb.byRow[r.id];
      return '<div class="aw-tr' + (r.rank === 1 ? ' top' : '') + (adv ? ' tiehi' : '') + '">' +
        '<span class="aw-rk">' + r.rank + '</span>' +
        '<span class="aw-nm">' + emblemSVG(r.name, 18) + esc(r.name) + (adv ? '<em class="aw-adv">다득점 우위</em>' : '') + '</span>' +
        '<span class="aw-pt"><b>' + r.pts + '</b>점</span>' +
        '<span class="aw-gd">' + signed(r.gd) + '</span>' +
        '<span class="aw-gfga"><b>' + r.gf + '</b>득 <b>' + r.ga + '</b>실</span>' +
        '<span class="aw-wdl">' + r.w + '승 ' + r.d + '무 ' + r.l + '패</span></div>';
    }).join('') + '</div>' +
      (tb.items.length ? '<div class="aw-tie">⚖️ 동률 시 다득점 우선 · ' + tb.items.map(function (x) {
        return esc(x.hi.name) + ' ' + x.hi.gf + '득 &gt; ' + esc(x.lo.name) + ' ' + x.lo.gf + '득';
      }).join(' · ') + '</div>' : '');
  }

  function awBurst(colors) {
    var box = $('#awConfetti');
    // v1.6.2 — 컨페티도 기기의 '애니메이션 줄이기' 설정과 무관하게 터뜨린다(시상식 연출은 어디서나 같게).
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < 46; i++) {
      var s = document.createElement('i');
      s.style.left = (Math.random() * 100).toFixed(1) + '%';
      s.style.background = colors[i % colors.length];
      s.style.animationDelay = (Math.random() * 0.6).toFixed(2) + 's';
      s.style.animationDuration = (1.9 + Math.random() * 1.7).toFixed(2) + 's';
      s.style.transform = 'rotate(' + Math.floor(Math.random() * 360) + 'deg)';
      box.appendChild(s);
    }
  }

  var AW_SHOUT = { third: '🥉 3위 누구~', second: '🥈 2위 누구~', first: '👑 1위 누구!!!' };

  function awApplyStep(veil, name) {
    if (!veil) return;
    var shout = $('#awShout');
    // 4.0~6.2초 — 1위 자리에서 두구두구(흔들림)·스포트라이트 집중. 아직 1위 카드는 감춰 둔다.
    if (name === 'drum') {
      veil.classList.add('s-drum');
      if (shout) { shout.textContent = ''; shout.classList.remove('on'); }
      return;
    }
    veil.classList.add('s-' + name);
    if (name === 'first') veil.classList.remove('s-drum');
    var card = veil.querySelector('.aw-card.p' + (name === 'third' ? 3 : name === 'second' ? 2 : 1));
    if (card) card.classList.add('on');
    if (shout && AW_SHOUT[name]) { shout.textContent = AW_SHOUT[name]; shout.classList.add('on'); }
    if (name === 'first' && !awBurstDone) { awBurstDone = true; awBurst(awParty && awParty.colors ? awParty.colors : ['#ffd23b', '#fff', '#a7f3d0', '#7dd3fc']); }
    if (name === 'table') { var tb = $('#awTable'); if (tb) { tb.hidden = false; tb.classList.add('on'); } }
  }

  // party: { id, theme, startedAt, by, leagueId, closedAt, local? }
  function showAwards(party, L, opts) {
    opts = opts || {};
    var veil = $('#awardsVeil');
    if (!veil || !L || !party) return;
    var data = awardsRows(L);
    if (!data.first.length) return;
    var th = themeAt(party.theme), t = th.t;
    veil.style.setProperty('--aw-bg', t.bg);
    veil.style.setProperty('--aw-beam', t.beam);
    veil.style.setProperty('--aw-accent', t.accent);
    veil.style.setProperty('--aw-ink', t.ink);
    veil.style.setProperty('--aw-card', t.card);
    veil.style.setProperty('--aw-line', t.line);
    veil.setAttribute('data-motif', t.motif || 'none');
    veil.setAttribute('data-reveal', t.reveal || 'flip');
    veil.classList.remove('s-intro', 's-drum', 's-third', 's-second', 's-first', 's-table');
    var kk = $('#awKicker');
    if (kk) kk.textContent = '🏆 ' + L.name + ' 시상식';
    var tm = $('#awTheme');
    if (tm) tm.textContent = t.kicker + ' · ' + t.name + ' (' + (th.idx + 1) + '/' + CEREMONY_THEMES.length + ')';
    var sb = $('#awSub');
    if (sb) sb.textContent = (L.date || '') + ' · ' + (data.rows.length) + '명 · 막을 내린 ' + L.name;
    var cards = $('#awCards');
    if (cards) cards.innerHTML = awCardsHTML(data, t);
    var shout = $('#awShout');
    if (shout) { shout.textContent = ''; shout.classList.remove('on'); }
    var tb = $('#awTable');
    if (tb) { tb.innerHTML = awTableHTML(data.rows); tb.hidden = true; tb.classList.remove('on'); }
    var cf = $('#awConfetti');
    if (cf) cf.innerHTML = '';
    awBurstDone = false;
    awParty = party;
    awShownId = party.id;
    awTimers.forEach(function (x) { clearTimeout(x); });
    awTimers = [];
    veil.classList.add('open');
    veil.setAttribute('aria-hidden', 'false');
    document.body.classList.add('aw-open');
    // 늦게 받은 기기는 이미 지난 단계를 건너뛰고 현재 장면부터 보여 준다.
    // v1.6.2 — 기기의 '애니메이션 줄이기'(prefers-reduced-motion)와 무관하게 인트로→3위→2위→두구두구→1위→순위표
    // 타임라인을 그대로 재생한다. (예전에는 elapsed = 1e9 로 보내 최종 화면만 떴다 — 갤럭시 폴드5 증상)
    var elapsed = opts.local ? 0 : Math.max(0, Date.now() - Number(party.startedAt || Date.now()));
    [['third', AW_T.third], ['second', AW_T.second], ['drum', AW_T.drum], ['first', AW_T.first], ['table', AW_T.table]].forEach(function (st) {
      var at = st[1] - elapsed;
      if (at <= 0) awApplyStep(veil, st[0]);
      else awTimers.push(setTimeout(function () { awApplyStep(veil, st[0]); }, at));
    });
  }

  function closeAwards(sync) {
    var veil = $('#awardsVeil');
    awTimers.forEach(function (x) { clearTimeout(x); });
    awTimers = [];
    if (veil) {
      veil.classList.remove('open', 's-intro', 's-drum', 's-third', 's-second', 's-first', 's-table');
      veil.setAttribute('aria-hidden', 'true');
    }
    document.body.classList.remove('aw-open');
    var p = awParty;
    awParty = null;
    // 방장이 닫으면 모든 기기에서 같이 내려간다(단독 다시보기는 각자 닫힘).
    if (sync && p && !p.local && state.party && state.party.id === p.id && !state.party.closedAt) {
      state.party.closedAt = Date.now();
      persist();
    }
  }

  // [🏆 시상식] — 내 기기에서 시작하고, 접속한 모든 기기에 동시에 뜬다.
  function startAwards(league) {
    var L = league || state.league;
    if (!L || L.placeholder || !(L.matches || []).length || !allDone(L)) {
      toast('모든 경기가 끝나면 시상식을 열 수 있어요');
      return;
    }
    var theme = pickTheme();
    state.party = { id: uid(), theme: theme, startedAt: Date.now(), by: editorName(), leagueId: L.id, closedAt: 0 };
    addLog('🏆 시상식 시작 — ' + CEREMONY_THEMES[theme].name);
    persist();
    showAwards(state.party, L, {});
  }

  // 🔁 다시보기 — 이 기기에서만, 다음 테마로 한 번 더
  function replayAwards(league) {
    var L = league || state.league;
    if (!L) return;
    var theme = pickTheme();
    closeAwards(false);
    setTimeout(function () {
      showAwards({ id: 'local-' + uid(), theme: theme, startedAt: Date.now(), by: editorName(), leagueId: L.id, closedAt: 0, local: true }, L, { local: true });
    }, 60);
  }

  // 다른 기기/첫 스냅샷에서 들어온 시상식 값을 보고 팝업을 열거나 닫는다.
  function syncPartyUI(prevParty) {
    var np = state.party;
    if (np && (!prevParty || prevParty.id !== np.id)) {
      if (!np.closedAt && partyFresh(np) && awShownId !== np.id) {
        var Lp = leagueForParty(np);
        if (Lp && allDone(Lp)) showAwards(np, Lp, {});
      }
      return;
    }
    if (np && np.closedAt && awParty && awParty.id === np.id) closeAwards(false);
    if (!np && awParty && !awParty.local) closeAwards(false);
  }

  // ─────────────────────────── 진행 중 인원 추가 → 남은 일정 자동 재편성
  //  · 이미 끝난 경기는 손대지 않는다(결과·순서 그대로).
  //  · 새로 온 사람 + 아직 안 치른 상대 조합만 다시 짜서, 남은 일정을 공정하게 이어 간다.
  //    (1라운드=상대와 1번씩, 2라운드=2번씩 · 3연전 회피 · 늦게 합류는 뒤쪽 배치)
  function pairKeyOf(a, b) { return String(a) < String(b) ? a + '|' + b : b + '|' + a; }

  // 그대로 둘 경기(완료 경기 + 지금 마저 하는 경기) — 인원 추가 창의 선택에 따른다.
  function keepIdsForAdd(L) {
    var ids = {};
    if (!addKeepNow) return ids;
    var now = nextPendingMatch(L);
    if (now) ids[now.id] = true;
    (L.matches || []).forEach(function (m) { if (m.status !== 'done' && m.live) ids[m.id] = true; });
    return ids;
  }

  // 남은 대진 계산 — 완료/유지 경기에 없는 상대 조합만 목표 횟수까지 다시 만든다.
  // opts.countOnly → 경기 수만 셀 때(인원 추가 창의 미리보기) 순서 뽑기를 건너뛴다(입력이 끊기지 않게).
  function remainingPlan(L, keepIds, opts) {
    opts = opts || {};
    var rounds = opts.rounds ? (opts.rounds === 2 ? 2 : 1) : (L.rounds === 2 ? 2 : 1);
    var kept = [], keptPair = {};
    (L.matches || []).forEach(function (m) {
      if (m.status === 'done' || (keepIds && keepIds[m.id])) {
        kept.push(m);
        var k = pairKeyOf(m.a, m.b);
        keptPair[k] = (keptPair[k] || 0) + 1;
      }
    });
    var parts = L.participants || [];
    var pairs = [];
    for (var i = 0; i < parts.length; i++) {
      for (var j = i + 1; j < parts.length; j++) {
        var key = pairKeyOf(parts[i].id, parts[j].id);
        var left = rounds - (keptPair[key] || 0);
        for (var n = 0; n < left; n++) pairs.push([parts[i].id, parts[j].id]);
      }
    }
    if (opts.countOnly) return { kept: kept, made: pairs, rounds: rounds };
    var recent = kept.slice().sort(function (a, b) { return a.no - b.no; }).slice(-2)
      .map(function (m) { return [m.a, m.b]; });
    var ordered = orderPairs(pairs, parts, L.round, recent);
    var sideOf = {};
    kept.forEach(function (m) { sideOf[pairKeyOf(m.a, m.b)] = m.a; });
    var made = ordered.map(function (pr) {
      var key = pairKeyOf(pr[0], pr[1]);
      var side;
      if (sideOf[key]) side = pr[0] === sideOf[key] ? 2 : 1; // 같은 상대와 두 번째는 좌우를 바꾼다
      else side = Math.random() < 0.5 ? 1 : 2;
      sideOf[key] = side === 1 ? pr[0] : pr[1];
      return { a: side === 1 ? pr[0] : pr[1], b: side === 1 ? pr[1] : pr[0] };
    });
    return { kept: kept, made: made, rounds: rounds };
  }

  // 남은 일정 적용 — 완료/유지 경기의 번호는 그대로 두고, 빈 번호부터 새 경기를 채운 뒤 남으면 뒤에 붙인다.
  function applyRemaining(L, plan) {
    var used = {};
    plan.kept.forEach(function (m) { used[m.no] = true; });
    var maxNo = (L.matches || []).length;
    var holes = [];
    for (var n = 1; n <= maxNo; n++) if (!used[n]) holes.push(n);
    var appendNo = maxNo + 1;
    var made = plan.made.map(function (pr) {
      return {
        id: uid(), no: holes.length ? holes.shift() : appendNo++,
        a: pr.a, b: pr.b, status: 'pending', scoreA: null, scoreB: null,
        thumb: null, updatedAt: null, updatedBy: null, history: []
      };
    });
    var keptIds = {};
    plan.kept.forEach(function (m) { keptIds[m.id] = true; });
    var dropped = (L.matches || []).filter(function (m) { return !keptIds[m.id]; }).length;
    L.matches = plan.kept.concat(made).sort(function (a, b) { return a.no - b.no; });
    return { made: made, dropped: dropped };
  }

  // 라운드를 바꿀 때 그대로 둘 경기 — 완료 경기 + (목표 라운드를 넘지 않는) 진행 중 경기
  function roundKeepIds(L, target) {
    var donePair = {};
    (L.matches || []).forEach(function (m) {
      if (m.status !== 'done') return;
      var k = pairKeyOf(m.a, m.b);
      donePair[k] = (donePair[k] || 0) + 1;
    });
    var now = nextPendingMatch(L);
    var ids = {};
    (L.matches || []).forEach(function (m) {
      if (m.status === 'done') return;
      if (m !== now && !m.live) return;
      if ((donePair[pairKeyOf(m.a, m.b)] || 0) < target) ids[m.id] = true;
    });
    return ids;
  }

  function addPlayerCandidates() {
    var L = state.league;
    var has = {};
    (L.participants || []).forEach(function (p) { has[p.name] = true; });
    var names = [];
    POOL.forEach(function (p) { if (!has[p.name]) names.push(p.name); });
    (loadRoster() || []).forEach(function (p) {
      var nm = String(p.name || '').trim();
      if (nm && !has[nm] && names.indexOf(nm) < 0) names.push(nm);
    });
    return names;
  }

  function openAddPlayer() {
    var L = state.league;
    if (!L || L.placeholder || !(L.matches || []).length) { toast('먼저 리그를 시작해 주세요'); return; }
    if (!(L.matches || []).some(function (m) { return m.status !== 'done'; })) {
      toast('이미 모든 경기가 끝났습니다 · 다음 리그에 넣어 주세요');
      return;
    }
    if ((L.participants || []).length >= 12) { toast('참가자는 12명까지입니다'); return; }
    addKeepNow = true;
    addRounds = L.rounds === 2 ? 2 : 1;
    $('#addPlayerName').value = '';
    $('#addPlayerLate').checked = true;
    setAddKeepModeUI();
    setAddRoundUI();
    renderAddPlayer();
    openModal('modalAddPlayer');
  }

  function setAddRoundUI() {
    $$('#addRoundMode [data-addrounds]').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-addrounds')) === (addRounds === 2 ? 2 : 1));
    });
  }

  function setAddKeepModeUI() {
    $$('#addKeepMode [data-keep]').forEach(function (b) {
      b.classList.toggle('on', (b.getAttribute('data-keep') === '1') === !!addKeepNow);
    });
  }

  function renderAddPlayer() {
    var L = state.league;
    var chips = $('#addPlayerChips');
    if (!chips) return;
    var cands = addPlayerCandidates();
    chips.innerHTML = cands.length
      ? cands.map(function (n) {
        return '<button class="rchip" data-addchip="' + esc(n) + '" type="button">+ ' + esc(n) + '</button>';
      }).join('')
      : '<span class="muted small">새 이름을 아래에 직접 입력하세요</span>';
    var doneN = (L.matches || []).filter(function (m) { return m.status === 'done'; }).length;
    var keepIds = keepIdsForAdd(L);
    var tmpName = ($('#addPlayerName').value || '').trim() || '새 참가자';
    var tmp = { id: '__add__', name: tmpName, aliases: [], late: $('#addPlayerLate').checked };
    var target = addRounds === 2 ? 2 : 1;
    var clone = {
      participants: (L.participants || []).concat([tmp]),
      matches: L.matches, rounds: L.rounds, round: L.round
    };
    var plan = remainingPlan(clone, keepIds, { countOnly: true, rounds: target });
    var keptPending = plan.kept.filter(function (m) { return m.status !== 'done'; });
    var keptIds = {};
    plan.kept.forEach(function (m) { keptIds[m.id] = true; });
    var dropped = (L.matches || []).filter(function (m) { return !keptIds[m.id]; }).length;
    var delta = plan.made.length - dropped;
    var sum = $('#addPlayerSummary');
    if (sum) {
      sum.className = 'roster-summary';
      sum.innerHTML = '현재 ' + (L.participants || []).length + '명 · ' + (doneN ? '완료 ' + doneN + '경기 그대로' : '완료 경기 없음') + ' · ' +
        '<b>남은 ' + plan.made.length + '경기 재편성</b> → ' + (clone.participants.length) + '명 리그 · ' + target + '라운드' +
        (delta ? ' <span class="muted small">(' + (delta > 0 ? '+' : '−') + Math.abs(delta) + '경기)</span>' : '') +
        (keptPending.length
          ? '<br><span class="muted small">지금 경기 ' + keptPending.map(function (m) { return m.no + '경기'; }).join(' · ') + '는 그대로 두고 나머지를 다시 짭니다</span>'
          : '<br><span class="muted small">진행 중 경기를 취소하고 남은 경기를 모두 다시 짭니다</span>');
    }
  }

  function commitAddPlayer() {
    var L = state.league;
    var name = ($('#addPlayerName').value || '').trim();
    if (!name) { toast('참가자 이름을 입력해 주세요'); return; }
    if ((L.participants || []).some(function (p) { return p.name === name; })) { toast('이미 리그에 있는 이름입니다'); return; }
    var late = !!($('#addPlayerLate') && $('#addPlayerLate').checked);
    var doneN = (L.matches || []).filter(function (m) { return m.status === 'done'; }).length;
    var keepIds = keepIdsForAdd(L);
    var src = null;
    POOL.forEach(function (p) { if (p.name === name) src = p; });
    if (!src) (loadRoster() || []).forEach(function (p) { if (String(p.name || '').trim() === name && !src) src = p; });
    var part = { id: uid(), name: name, aliases: src && Array.isArray(src.aliases) ? src.aliases.slice() : [], late: late };
    L.participants = (L.participants || []).concat([part]);
    var oldRounds = L.rounds === 2 ? 2 : 1;
    var target = addRounds === 2 ? 2 : 1;
    L.rounds = target;
    var plan = remainingPlan(L, keepIds);
    var res = applyRemaining(L, plan);
    addLog('➕ ' + name + (late ? ' 늦게 합류' : ' 합류') + ' → 완료 ' + doneN + '경기 그대로, 남은 ' + res.made.length + '경기 재편성' +
      (oldRounds !== target ? ' · ' + oldRounds + '라운드→' + target + '라운드' : '') +
      (res.dropped ? ' · 초과 ' + res.dropped + '경기 정리' : ''));
    // 모든 화면에 같이 뜨는 애니메이션 팝업 (v1.7.1)
    emitActionAnim({
      type: 'add',
      title: '➕ ' + name + ' 님 합류',
      sub: '남은 ' + res.made.length + '경기를 새로 짰습니다' + (oldRounds !== target ? ' · ' + oldRounds + '→' + target + '라운드' : '') + (late ? ' · 늦게 합류' : ''),
      chips: [{ name: name, k: 'in' }],
      rows: actRowsOf(res.made, 'league')
    });
    // 다음 리그 선택지에도 이 이름이 남게 한다
    try {
      var roster = loadRoster() || [];
      if (!roster.some(function (p) { return String(p.name || '').trim() === name; })) {
        roster.push({ name: name, aliases: (part.aliases || []).slice(), late: false, checked: true });
        localStorage.setItem(LS_ROSTER, JSON.stringify({ draft: roster.slice(0, 24), rounds: savedRounds(), at: Date.now() }));
      }
    } catch (e) {}
    persist(); invalidate(); renderAll();
    closeModal('modalAddPlayer');
    // v1.7.1 — 작은 검정 토스트 대신 애니메이션 팝업(모든 화면 동시)이 알린다.
  }

  // ─────────────────────────── 진행 중 라운드 조정 (2라운드 → 1라운드 등)
  function openRoundAdjust() {
    var L = state.league;
    if (!L || L.placeholder || !(L.matches || []).length) { toast('먼저 리그를 시작해 주세요'); return; }
    roundTarget = L.rounds === 2 ? 2 : 1;
    renderRoundAdjust();
    openModal('modalRound');
  }

  function roundPreviewOf(target) {
    var L = state.league;
    var keepIds = roundKeepIds(L, target);
    var plan = remainingPlan(L, keepIds, { countOnly: true, rounds: target });
    var keptIds = {};
    plan.kept.forEach(function (m) { keptIds[m.id] = true; });
    var dropped = (L.matches || []).filter(function (m) { return !keptIds[m.id]; });
    return {
      made: plan.made.length,
      dropped: dropped.length,
      droppedLive: dropped.filter(function (m) { return !!m.live; }).length,
      keptPending: plan.kept.filter(function (m) { return m.status !== 'done'; })
    };
  }

  function renderRoundAdjust() {
    var L = state.league;
    var done = (L.matches || []).filter(function (m) { return m.status === 'done'; }).length;
    var pend = (L.matches || []).filter(function (m) { return m.status !== 'done'; }).length;
    var now = $('#roundNow');
    if (now) now.innerHTML = '지금 <b>' + (L.rounds === 2 ? '2라운드' : '1라운드') + '</b> · ' + (L.participants || []).length + '명 · 완료 ' + done + '경기 · 남은 ' + pend + '경기';
    [1, 2].forEach(function (t) {
      var p = roundPreviewOf(t);
      var el = $('#round' + t + 'Prev');
      var delta = p.made - p.dropped;
      if (el) el.textContent = '남은 ' + p.made + '경기' + (delta ? ' · ' + (delta > 0 ? '+' : '−') + Math.abs(delta) + '경기' : '');
    });
    $$('#roundPick [data-pickrounds]').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-pickrounds')) === (roundTarget === 2 ? 2 : 1));
    });
    var pv = roundPreviewOf(roundTarget);
    var dlt = pv.made - pv.dropped;
    var box = $('#roundPreview');
    if (box) {
      box.innerHTML = (L.rounds === roundTarget ? '이미 ' + roundTarget + '라운드입니다 · ' : '') +
        '<b>' + roundTarget + '라운드로</b> → 완료 ' + done + '경기 그대로, 남은 <b>' + pv.made + '경기</b>로 다시 짭니다' +
        (dlt ? ' · 전체 ' + (dlt > 0 ? '+' : '−') + Math.abs(dlt) + '경기' : '') +
        (pv.droppedLive ? '<br><span class="muted small">진행 중이던 ' + pv.droppedLive + '경기의 입력한 골은 사라집니다</span>' : '') +
        (pv.keptPending.length ? '<br><span class="muted small">지금 경기 ' + pv.keptPending.map(function (m) { return m.no + '경기'; }).join(' · ') + '는 그대로 이어 갑니다</span>' : '');
    }
  }

  function commitRoundChange() {
    var L = state.league;
    var target = roundTarget === 2 ? 2 : 1;
    var pv = roundPreviewOf(target);
    var dlt = pv.made - pv.dropped;
    var msg = (L.rounds === 2 ? '2라운드' : '1라운드') + ' → ' + target + '라운드로 바꿉니다.\n' +
      '완료 ' + (L.matches || []).filter(function (m) { return m.status === 'done'; }).length + '경기는 그대로 두고, 남은 ' + pv.made + '경기로 다시 짭니다.' +
      (dlt ? '\n일정이 ' + Math.abs(dlt) + '경기 ' + (dlt > 0 ? '늘어납니다' : '줄어듭니다') + '.' : '') +
      (pv.droppedLive ? '\n진행 중이던 ' + pv.droppedLive + '경기의 입력한 골은 사라집니다.' : '') +
      '\n계속할까요?';
    confirmDialog('라운드 조정', msg, '바꾸기').then(function (ok) {
      if (!ok) return;
      var oldRounds = L.rounds === 2 ? 2 : 1;
      var keepIds = roundKeepIds(L, target);
      L.rounds = target;
      var plan = remainingPlan(L, keepIds);
      var res = applyRemaining(L, plan);
      addLog('🎚️ 라운드 ' + target + '라운드로 조정 → 완료 경기 그대로, 남은 ' + res.made.length + '경기 재편성' + (res.dropped ? ' · ' + res.dropped + '경기 정리' : ''));
      emitActionAnim({
        type: 'round',
        title: '🎚️ ' + oldRounds + '라운드 → ' + target + '라운드',
        sub: '완료 경기 그대로 · 남은 ' + res.made.length + '경기로 다시 짰습니다',
        chips: [],
        rows: actRowsOf(res.made, 'league')
      });
      persist(); invalidate(); renderAll();
      closeModal('modalRound');
      // v1.7.1 — 애니메이션 팝업이 알린다(토스트 생략)
    });
  }

  // ─────────────────────────── 진행 중 인원 제외 (남은 경기만 정리)
  function openDropPlayer() {
    var L = state.league;
    if (!L || L.placeholder || !(L.matches || []).length) { toast('먼저 리그를 시작해 주세요'); return; }
    if ((L.participants || []).length <= 2) { toast('2명 이하로는 줄일 수 없습니다'); return; }
    dropPick = '';
    renderDropPlayer();
    openModal('modalDropPlayer');
  }

  function dropStats(id) {
    var L = state.league;
    var mine = (L.matches || []).filter(function (m) { return m.a === id || m.b === id; });
    return {
      done: mine.filter(function (m) { return m.status === 'done'; }).length,
      pend: mine.filter(function (m) { return m.status !== 'done'; }).length,
      live: mine.filter(function (m) { return m.status !== 'done' && m.live; }).length
    };
  }

  function renderDropPlayer() {
    var L = state.league;
    var chips = $('#dropPlayerChips');
    if (chips) {
      chips.innerHTML = (L.participants || []).map(function (p) {
        var on = p.id === dropPick;
        return '<button class="rchip' + (on ? ' on' : '') + '" data-dropchip="' + esc(p.id) + '" type="button" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? '✕ ' : '') + esc(p.name) + '</button>';
      }).join('');
    }
    var sum = $('#dropPlayerSummary');
    if (!sum) return;
    if (!dropPick) {
      sum.innerHTML = '제외할 사람을 위에서 고르세요 · 완료된 경기 기록은 그대로 남습니다';
      return;
    }
    var p = null;
    (L.participants || []).forEach(function (x) { if (x.id === dropPick) p = x; });
    var st = dropStats(dropPick);
    sum.innerHTML = '<b>' + esc(p ? p.name : '') + '</b> 제외 → ' + (L.participants.length - 1) + '명 리그 · ' +
      '완료 ' + st.done + '경기 기록 유지 · <b>남은 ' + st.pend + '경기 일정에서 정리</b>' +
      (st.live ? '<br><span class="muted small">진행 중이던 ' + st.live + '경기의 입력한 골은 사라집니다</span>' : '');
  }

  function commitDropPlayer() {
    var L = state.league;
    if (!dropPick) { toast('제외할 사람을 골라 주세요'); return; }
    var p = null;
    (L.participants || []).forEach(function (x) { if (x.id === dropPick) p = x; });
    if (!p) { toast('참가자를 찾을 수 없습니다'); return; }
    if ((L.participants || []).length <= 2) { toast('2명 이하로는 줄일 수 없습니다'); return; }
    var st = dropStats(p.id);
    confirmDialog(p.name + ' 제외', p.name + ' 님을 리그에서 뺍니다.\n완료 ' + st.done + '경기 기록은 그대로 남고, 남은 ' + st.pend + '경기를 일정에서 정리합니다.' +
      (st.live ? '\n진행 중이던 경기의 입력한 골은 사라집니다.' : '') + '\n계속할까요?', '제외').then(function (ok) {
      if (!ok) return;
      var id = p.id, name = p.name;
      L.out = (L.out || []).concat([{ id: id, name: name, at: Date.now() }]);
      L.participants = L.participants.filter(function (x) { return x.id !== id; });
      L.matches = (L.matches || []).filter(function (m) { return m.status === 'done' || (m.a !== id && m.b !== id); });
      L.matches.sort(function (a, b) { return a.no - b.no; });
      L.matches.forEach(function (m, i) { m.no = i + 1; });
      addLog('➖ ' + name + ' 제외 → 완료 ' + st.done + '경기 기록 유지, 남은 ' + st.pend + '경기 정리');
      emitActionAnim({
        type: 'drop',
        title: '➖ ' + name + ' 님 제외',
        sub: '완료 ' + st.done + '경기 기록은 그대로 · 남은 ' + st.pend + '경기를 일정에서 정리했습니다',
        chips: [{ name: name, k: 'out' }],
        rows: actRowsOf(L.matches.filter(function (m) { return m.status !== 'done'; }), 'league')
      });
      dropPick = '';
      persist(); invalidate(); renderAll();
      closeModal('modalDropPlayer');
      // v1.7.1 — 애니메이션 팝업이 알린다(토스트 생략)
    });
  }

  // ─────────────────────────── 리그 생성
  function archiveCurrent() {
    var L = state.league;
    if (!L || !L.matches.length) return;
    if (!L.matches.some(function (m) { return m.status === 'done'; })) return; // 아직 한 경기도 없으면 보관하지 않음
    if ((state.history || []).some(function (h) { return h && h.id === L.id; })) return; // 같은 리그 중복 보관 방지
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
    var rounds = L.rounds === 2 ? 2 : 1;
    var today = kstDate();
    // 2026-12-16 — 차수는 월 단위. 같은 달이면 이어서 다음 차수, 달이 바뀌면 그달 1차부터 시작한다.
    var sameMonth = monthKeyOf(L.date) === monthKeyOf(today);
    var wantRound = sameMonth ? nextRoundFor(today) : 1;
    var nextInfo = fixRoundCollision(today, wantRound, autoName(today, wantRound), null);
    var msg = done
      ? '리그를 마감하고 ' + (champs.join(' · ') || '우승자') + '을(를) 디펜딩 챔피언으로 ' + nextInfo.round + '차 리그를 시작할까요?\n같은 멤버 · ' + (rounds === 2 ? '2라운드' : '1라운드') + '로 새 대진이 짜입니다.'
      : '아직 경기가 남아 있습니다. 지금 리그를 중단하고 ' + nextInfo.round + '차 리그를 시작할까요?\n현재 리그는 기록에 "중단"으로 보관됩니다.';
    confirmDialog('다음 리그 시작', msg, '시작').then(function (ok) {
      if (!ok) return;
      // v1.7.5 — 마감 → 다음 리그도 '➕ 새 리그 만들기'와 똑같이 🎲 추첨 연출을 모든 화면에 띄운다.
      var built = L.participants.map(function (p) {
        return { id: p.id || uid(), name: String(p.name).trim(), aliases: (p.aliases || []).slice(), late: false };
      });
      if (built.length < 2) { toast('참가자가 2명 이상이어야 다음 리그를 시작할 수 있습니다'); return; }
      var plan = {
        date: today,
        name: nextInfo.name,
        round: nextInfo.round,
        rounds: rounds,
        built: built,
        matches: buildSchedule(built, nextInfo.round, rounds),
        defendingChampion: done && champs.length ? champs.join(' · ') : L.defendingChampion
      };
      beginLeagueDraw(plan, built, {
        closeModal: 'modalCeremony',
        onDone: function () { finalizeNextLeague(L, plan); }
      });
    });
  }

  // 마감한 리그를 기록에 보관하고, 연출에서 보여 준 대진 그대로 다음 리그를 확정한다.
  function finalizeNextLeague(prev, plan) {
    var built = plan.built;
    var prevName = (prev && state.league && prev.id === state.league.id) ? (currentDisplay().name || prev.name) : (prev.name);
    archiveCurrent();
    var next = freshLeague(built, {
      round: plan.round,
      rounds: plan.rounds,
      date: plan.date,
      name: plan.name,
      matches: plan.matches,   // 추첨 연출에서 보여 준 대진 그대로(여기서 다시 뽑지 않는다)
      defendingChampion: plan.defendingChampion
    });
    state.league = next;
    // 친선경기는 리그와 따로 진행될 수 있어 새 리그를 시작해도 그대로 둔다.
    addLog(prevName + ' 마감 → ' + next.name + ' 시작 (' + built.length + '명 · ' + (plan.rounds === 2 ? '2라운드' : '1라운드') + ')');
    persist(); invalidate(); renderAll();
    closeModal('modalCeremony');
    toast(next.name + ' 시작! ' + built.length + '명 · ' + next.matches.length + '경기');
  }

  // ─────────────────────────── 지우기 되돌리기 (실수 대비)
  // v1.7.8 — '방금 지운' 되돌리기 배너는 지운 지 1시간 안에만 보여 준다.
  //  12/16 에 지운 '3차 리그'처럼 Firebase(state.trash)에 남은 오래된 기록이 첫 화면 상단에
  //  계속 뜨던 문제를 막는다. Firebase 데이터는 그대로 두고 화면에만 표시할지 정한다.
  var TRASH_TTL_MS = 60 * 60 * 1000;
  function trashAlive(t) {
    return !!(t && t.at && (Date.now() - t.at) < TRASH_TTL_MS);
  }
  function stashTrash(kind, label, data) {
    state.trash = { kind: kind, label: label, at: Date.now(), by: editorName(), data: JSON.parse(JSON.stringify(data)) };
  }
  function trashBannerHTML() {
    var t = state.trash;
    if (!trashAlive(t)) return '';
    return '<div class="trash-bar">🗑️ 방금 지운 <b>' + esc(t.label || '') + '</b>' +
      (t.by ? ' <span class="muted small">(' + esc(t.by) + ' · ' + timeLabel(t.at) + ')</span>' : '') +
      '<span class="trash-acts">' +
      '<button class="btn sm primary" data-act="trashRestore" type="button">↩️ 되돌리기</button>' +
      '<button class="btn ghost sm" data-act="trashDismiss" type="button">그대로 지우기</button>' +
      '</span></div>';
  }
  function renderTrash() {
    var t = state.trash;
    var alive = trashAlive(t);
    var elL = $('#trashLeague'), elE = $('#trashEvent');
    if (elL) elL.innerHTML = (alive && t.kind === 'league') ? trashBannerHTML() : '';
    if (elE) elE.innerHTML = (alive && t.kind !== 'league') ? trashBannerHTML() : '';
  }
  function restoreTrash() {
    var t = state.trash;
    if (!trashAlive(t)) return;
    var apply = function () {
      if (t.kind === 'league') state.league = t.data;
      else if (t.kind === 'event') state.event = migrateEvent(JSON.parse(JSON.stringify(t.data)));
      else if (t.kind === 'event22') state.event22 = sanitize22(JSON.parse(JSON.stringify(t.data)));
      state.trash = null;
      addLog('↩️ 지우기 되돌리기 — ' + (t.label || ''));
      persist(); invalidate(); renderAll();
      toast('되돌렸습니다 · ' + (t.label || ''));
    };
    var clash = (t.kind === 'league' && state.league && !state.league.placeholder && (state.league.matches || []).length) ||
      (t.kind === 'event' && !!state.event) || (t.kind === 'event22' && !!state.event22);
    if (clash) {
      confirmDialog('되돌리기', '지금 있는 것을 지운 것으로 바꿀까요?\n지금 것은 사라집니다.', '바꾸기').then(function (ok) { if (ok) apply(); });
    } else apply();
  }
  function dismissTrash() {
    if (!trashAlive(state.trash)) return;
    state.trash = null;
    persist(); renderAll();
    toast('지운 것을 그대로 둡니다');
  }

  // ─────────────────────────── 현재 리그 지우기 (실수로 만든 리그 정리)
  // 지운 뒤에는 빈 판(placeholder)으로 돌려 '아직 시작한 리그가 없습니다' + '➕ 새 리그 만들기'가 뜬다.
  // 확인 창을 거치지 않고는 절대 지우지 않는다(되돌릴 수 없음).
  function clearCurrentLeague() {
    var L = state.league;
    if (!L || L.placeholder) { toast('지울 리그가 없습니다'); return; }
    var doneN = (L.matches || []).filter(function (m) { return m.status === 'done'; }).length;
    var msg = '현재 진행 중인 리그만 지울까요?\n친선경기는 그대로 남습니다.' +
      (doneN ? '\n입력한 ' + doneN + '경기 결과도 함께 사라집니다.' : '') +
      '\n지운 뒤에는 되돌리기 버튼으로 복원할 수 있습니다.';
    confirmDialog('현재 리그 지우기', msg, '지우기').then(function (ok) {
      if (!ok) return;
      var nm = L.name;
      stashTrash('league', nm || '리그', L);
      state.league = emptyBoard();
      state.drawing = null;
      // 친선경기(state.event/event22)는 리그와 따로 진행될 수 있어 건드리지 않는다.
      addLog((nm || '리그') + ' 지우기 (친선경기는 유지)');
      persist(); invalidate(); renderAll();
      toast('현재 리그를 지웠습니다 · 되돌리기 가능');
    });
  }

  // ─────────────────────────── ✅ 리그 종료 → 기록으로 보내기 (v1.7.6)
  // 리그를 마쳤을 때 ‘지우기’ 대신 누르는 버튼. 기록(state.history)에 보관하고 리그 탭을 새 리그 대기 상태로 비운다.
  function finishLeague() {
    var L = state.league;
    if (!L || L.placeholder) { toast('종료할 리그가 없습니다'); return; }
    var matches = L.matches || [];
    var doneN = matches.filter(function (m) { return m.status === 'done'; }).length;
    if (!doneN) { toast('아직 치른 경기가 없습니다 · 빈 리그는 🗑️ 현재 리그 지우기로 정리하세요'); return; }
    var complete = allDone(L);
    var champs = rankedRows().filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }).join(' · ');
    var msg = (complete
      ? '이 리그는 ' + matches.length + '경기를 모두 마쳤습니다.\n'
      : '아직 ' + (matches.length - doneN) + '경기가 남아 있습니다. 지금 리그는 기록에 "중단"으로 보관됩니다.\n') +
      '기록 보관: ' + (champs || '우승자 없음') + ' · ' + doneN + '/' + matches.length + '경기\n' +
      '넘긴 뒤 리그 탭은 새 리그를 기다리는 빈 화면이 됩니다(기록 탭에서 언제든 다시 볼 수 있습니다).';
    confirmDialog('리그 종료 — 기록으로 보내기', msg, '종료').then(function (ok) {
      if (!ok) return;
      var nm = currentDisplay().name || L.name;
      archiveCurrent();
      state.league = emptyBoard();
      state.drawing = null;
      // 친선경기(state.event/event22)는 리그와 따로 진행될 수 있어 건드리지 않는다.
      addLog('✅ ' + nm + ' 종료 → 기록 보관 (' + (champs || '우승자 없음') + ' · ' + doneN + '/' + matches.length + '경기)');
      persist(); invalidate(); renderAll();
      toast('리그를 기록으로 보냈습니다 · 기록 탭에서 확인하세요');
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
  function savedRounds() {
    try {
      var o = JSON.parse(localStorage.getItem(LS_ROSTER) || 'null');
      return o && o.rounds === 2 ? 2 : 1;
    } catch (e) { return 1; }
  }
  function saveRoster() {
    try {
      var data = draftParticipants.slice(0, 24).map(function (p) {
        return { name: p.name, aliases: (p.aliases || []).slice(0, 6), late: !!p.late, checked: !!p.checked };
      });
      localStorage.setItem(LS_ROSTER, JSON.stringify({ draft: data, rounds: draftRounds, at: Date.now() }));
    } catch (e) {}
  }

  // 새 리그 창: 현재 멤버 유지 / 새로 고르기, 1라운드(1판씩) / 2라운드(2판씩)
  var draftRounds = 1;

  function setDraftRounds(n) {
    draftRounds = n === 2 ? 2 : 1;
    updateRoundsUI();
    var n2 = (draftParticipants || []).filter(function (p) { return p.checked; }).length;
    updateRosterSummary(n2);
  }

  function updateRoundsUI() {
    var n = (draftParticipants || []).filter(function (p) { return p.checked; }).length;
    var per = n >= 2 ? n * (n - 1) / 2 : 0;
    $$('#roundMode [data-rounds]').forEach(function (b) {
      var k = Number(b.getAttribute('data-rounds'));
      b.classList.toggle('on', k === draftRounds);
      b.disabled = n < 2;
    });
    var s1 = $('#round1Sub'), s2 = $('#round2Sub');
    if (s1) s1.textContent = per ? ('1라운드 · ' + per + '경기') : '상대와 1번씩';
    if (s2) s2.textContent = per ? ('2라운드 · ' + (per * 2) + '경기') : '상대와 2번씩';
  }

  function setMemberModeUI(mode) {
    $$('#memberMode [data-mode]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === mode);
    });
    var keepBtn = $('#memberMode [data-mode="keep"]');
    if (keepBtn) keepBtn.disabled = !!state.league.placeholder;
    var sub = $('#keepSub');
    if (sub) {
      sub.textContent = state.league.placeholder
        ? '아직 시작한 리그 없음'
        : (state.league.participants || []).map(function (p) { return p.name; }).join('·') || '멤버 없음';
    }
  }

  function selectMembers(mode) {
    var L = state.league;
    var keep = mode === 'keep' && !L.placeholder;
    (draftParticipants || []).forEach(function (d) { d.checked = false; });
    if (keep) {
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
    setMemberModeUI(keep ? 'keep' : 'reset');
    renderRoster();
  }

  // 창을 열어도 리그는 '리그 시작'을 눌러야 바뀐다.
  // opts.keep === false → 멤버를 비우고 새로 고르게. opts.nextRound → 다음 회차 이름으로.
  function openNewLeague(opts) {
    opts = opts || {};
    var L = state.league;
    var isEmptyBoard = !!L.placeholder; // 첫 접속·아직 리그를 시작하지 않은 임시 판
    var keep = opts.keep !== false && !isEmptyBoard;
    var today = kstDate();
    $('#newDate').value = today;
    $('#newName').value = autoName(today, nextRoundFor(today));

    var saved = loadRoster();
    if (saved) {
      draftParticipants = saved.map(function (p) {
        return { name: String(p.name).trim(), aliases: (p.aliases || []).slice(), late: !!p.late, checked: !!p.checked };
      });
    } else {
      draftParticipants = POOL.map(function (p) { return { name: p.name, aliases: p.aliases.slice(), late: false, checked: false }; });
    }
    draftRounds = opts.rounds || (keep ? (L.rounds || 1) : savedRounds());

    if (keep) {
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
    } else {
      draftParticipants.forEach(function (d) { d.checked = false; });
    }

    setMemberModeUI(keep ? 'keep' : 'reset');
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

  function updateRosterSummary(n) {
    var per = n >= 2 ? n * (n - 1) / 2 : 0;
    var sum = $('#rosterSummary');
    if (!sum) return;
    sum.className = 'roster-summary' + (n < 2 ? ' warn' : '');
    sum.textContent = n < 2
      ? '2명 이상 선택하면 풀리그 대진이 짜집니다'
      : n + '명 · ' + (draftRounds === 2 ? '2라운드' : '1라운드') + ' · ' + (per * draftRounds) + '경기 (상대와 ' + (draftRounds === 2 ? '2번씩' : '1번씩') + ')';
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
        '<div class="pinfo"><div class="pname">' + emblemSVG(p.name, 18) + ' ' + esc(p.name) + '</div>' +
          '<input class="pali" data-draft="aliases" data-i="' + i + '" value="' + esc((p.aliases || []).join(', ')) + '" placeholder="별칭1, 별칭2 (선택)"></div>' +
        '<label class="late"><input type="checkbox" data-draft="late" data-i="' + i + '"' + (p.late ? ' checked' : '') + '>늦게 합류</label>' +
        '<button class="btn ghost sm" data-draft="remove" data-i="' + i + '" type="button" aria-label="' + esc(p.name) + ' 빼기">✕</button>' +
        '</div>';
    });
    $('#newParticipants').innerHTML = rows || '<div class="empty" style="padding:14px">위에서 오늘 함께하는 참가자를 눌러 주세요</div>';

    $('#rosterCount').textContent = n + '명 선택';
    updateRosterSummary(n);
    updateRoundsUI();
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

  // ─────────────────────────── 리그 생성 연출(🎲 두구두구) — 접속한 모두의 화면에서 함께 본다
  // 생성 측: ① state.drawing 을 먼저 Firebase에 올려 친구들 화면에도 '리그 생성 중' 오버레이를 띄우고
  //          ② DRAW_MS(3.8초) 뒤 실제 대진(state.league)을 확정 저장하며 state.drawing = null 로 해제한다.
  // 구경하는 쪽: startedAt 기준 '남은 시간'만큼만 연출한다 — 늦게 들어와도 끝난 추첨이 길게 뜨지 않는다.
  var DRAW_MS = 3800;                      // 리그 생성 연출 길이 3.8초 (요구 3.5~4초)
  var DRAW_GUARD_MS = DRAW_MS + 4200;      // 재접속·늦은 수신 허용 창
  var DRAW_MAX_ROWS = 3;                   // 오버레이에 보여 줄 대진 줄 수
  var drawTimer = null;
  var drawShownId = null;

  function prefersReduced() {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }

  // 오버레이에 띄울 대진 줄 — 확정될 실제 대진(d.rows)을 미리 받아 두고, 마지막에 그 줄 그대로 멈춘다.
  function drawPreviewRows(d, names) {
    var rows = [];
    if (d && Array.isArray(d.rows)) {
      d.rows.slice(0, DRAW_MAX_ROWS).forEach(function (r) {
        if (Array.isArray(r) && r.length >= 2 && r[0] && r[1]) rows.push([String(r[0]), String(r[1])]);
      });
    }
    if (!rows.length) {
      var mix = names.slice();
      for (var i = mix.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var t = mix[i]; mix[i] = mix[j]; mix[j] = t;
      }
      var n = Math.min(DRAW_MAX_ROWS, Math.max(1, Math.floor(names.length / 2)));
      for (var k = 0; k < n; k++) {
        rows.push([mix[(k * 2) % mix.length] || names[0], mix[(k * 2 + 1) % mix.length] || names[1]]);
      }
    }
    return rows;
  }

  function drawOverlayShow(d) {
    var veil = $('#drawVeil'), slots = $('#drawSlots');
    if (!veil || !slots) return;
    var names = (d.names || []).slice();
    if (names.length < 2) return;

    // 끝나는 시각은 서버가 기록한 시작 시각 기준 — 늦게 받은 화면은 남은 시간만큼만 보여 준다.
    var startedAt = Number(d.startedAt) || Date.now();
    var remain = (startedAt + DRAW_MS) - Date.now();
    if (remain > DRAW_MS) remain = DRAW_MS;   // 기기 시계가 느릴 때 보정
    if (remain < 350) return;                  // 끝물이면 띄우지 않는다(깜빡임 방지)

    var rows = drawPreviewRows(d, names);
    var pool = $('#drawPool');
    if (pool) {
      pool.innerHTML = names.map(function (n) {
        return '<span class="dp-chip" data-nm="' + esc(n) + '">' + emblemSVG(n, 15) + '<b>' + esc(n) + '</b></span>';
      }).join('');
    }

    var kind = d.kind === 'event' ? 'event' : (d.kind === 'event22' ? 'event22' : 'league');
    var slotLabel = kind === 'event' ? '판' : (kind === 'event22' ? '팀전' : '경기');
    var title = $('#drawTitle');
    if (title) title.textContent = kind === 'event' ? '🎲 친선경기 추첨 중...' : (kind === 'event22' ? '⚔️ 2:2 팀 편성 중...' : '🎲 리그 생성 중...');
    var live = $('#drawLiveName');
    if (live) live.textContent = '—';
    slots.className = 'draw-slots' + (rows.length === 1 ? ' one' : '');
    slots.innerHTML = rows.map(function (_, idx) {
      var noTxt = kind === 'event22' ? '2:2 매치' : ((idx + 1) + slotLabel);
      return '<div class="draw-slot"><span class="ds-no">' + noTxt + '</span>' +
        '<span class="ds-a">—</span><i class="ds-vs">vs</i><span class="ds-b">—</span></div>';
    }).join('');
    var sub = $('#drawSub');
    if (sub) sub.textContent = names.length + '명 · ' + (kind === 'event22' ? '팀을 섞는 중…' : '대진을 섞는 중…');
    var bar = $('#drawBar');
    if (bar) bar.style.width = '2%';
    var box = $('#drawBox');
    if (box) box.classList.remove('done');

    veil.classList.add('show');
    veil.setAttribute('aria-hidden', 'false');

    var slotEls = Array.prototype.slice.call(slots.querySelectorAll('.draw-slot'));
    var A = slotEls.map(function (el) { return el.querySelector('.ds-a'); });
    var B = slotEls.map(function (el) { return el.querySelector('.ds-b'); });

    var start = Date.now();
    var endAt = start + remain;
    var locked = rows.map(function () { return false; });
    var lockStart = rows.length === 1 ? 0.72 : 0.60;   // 한 줄씩 확정되는 지점
    var lockStep = rows.length === 1 ? 0 : 0.09;
    var nextTick = 0;
    var saidDone = false;
    var reduced = prefersReduced();

    function randomName(except) {
      var others = names.filter(function (n) { return n !== except; });
      var src = others.length ? others : names;
      return src[Math.floor(Math.random() * src.length)];
    }
    function rollSlots() {
      for (var i = 0; i < rows.length; i++) {
        if (locked[i] || !A[i] || !B[i]) continue;
        var a = randomName('');
        A[i].textContent = a;
        B[i].textContent = randomName(a);
      }
    }
    function highlightChip(name) {
      if (!pool) return;
      for (var i = 0; i < pool.children.length; i++) {
        var el = pool.children[i];
        if (el.getAttribute('data-nm') === name) el.classList.add('hit');
        else el.classList.remove('hit');
      }
    }

    function frame() {
      var now = Date.now();
      if (now >= endAt + 30) { drawOverlayHide(); return; }
      var span = (endAt - start) || 1;
      var p = Math.min(1, (now - start) / span);

      // 이름이 빠르게 굴러가다가 끝으로 갈수록 느려진다 — '진짜 뽑고 있다'는 느낌.
      if (now >= nextTick) {
        rollSlots();
        nextTick = now + Math.round(50 + 120 * p * p);
        var liveName = randomName('');
        if (live) live.textContent = liveName;
        highlightChip(liveName);
      }

      // 한 줄씩 '확정' — 마지막에는 실제 대진 그대로 멈춘다.
      for (var i = 0; i < rows.length; i++) {
        if (locked[i] || p < lockStart + i * lockStep) continue;
        locked[i] = true;
        if (A[i]) A[i].textContent = rows[i][0];
        if (B[i]) B[i].textContent = rows[i][1];
        if (slotEls[i]) slotEls[i].classList.add('locked');
        if (sub) sub.textContent = (kind === 'event22' ? '팀 확정 · ' : (i + 1) + slotLabel + ' 확정 · ') + rows[i][0] + ' vs ' + rows[i][1];
        if (live) live.textContent = rows[i][0];
      }

      if (bar) bar.style.width = Math.round(2 + 98 * p) + '%';
      if (!saidDone && p >= 0.86) {
        saidDone = true;
        if (title) title.textContent = kind === 'event' ? '✅ 친선경기 대진 확정!' : (kind === 'event22' ? '✅ 2:2 팀 편성 완료!' : '✅ 대진 확정!');
        if (sub) {
          if (kind === 'event') sub.textContent = '친선경기 ' + (d.matchCount || rows.length) + '판 대진이 나왔습니다';
          else if (kind === 'event22') sub.textContent = rows[0][0] + ' vs ' + rows[0][1];
          else sub.textContent = '리그를 여는 중… ' + rows.length + '경기 대진이 나왔습니다';
        }
        if (box) box.classList.add('done');
      }
    }

    clearInterval(drawTimer);
    frame();
    drawTimer = setInterval(frame, 33);
  }

  function drawOverlayHide() {
    clearInterval(drawTimer); drawTimer = null;
    var veil = $('#drawVeil');
    if (veil) { veil.classList.remove('show'); veil.setAttribute('aria-hidden', 'true'); }
    var box = $('#drawBox');
    if (box) box.classList.remove('done');
    var btn = $('#btnCreateLeague');
    if (btn) btn.disabled = false;
  }

  // 렌더할 때마다: state.drawing 이 살아 있으면 오버레이를 띄우고, 끝났으면 내린다.
  function syncDrawOverlay() {
    var d = sanitizeDrawing(state.drawing);
    var fresh = !!d && (Date.now() - d.startedAt) <= DRAW_GUARD_MS;
    if (fresh) {
      if (drawShownId !== d.id) { drawShownId = d.id; drawOverlayShow(d); }
    } else if (drawShownId) {
      drawShownId = null;
      drawOverlayHide();
    }
  }

  // ─────────────────────── v1.7.1 — 액션 애니메이션 팝업(접속한 모든 화면에서 동시에)
  //  · 인원 추가 · 인원 제외 · 라운드 조정 · 친선경기 다시 뽑기/로테이션 · 친선 중도 인원 추가
  //  · 동작: 바꾼 기기가 state.actionAnim(고유 id·제목·바뀐 대진)을 Firebase에 같이 올린다.
  //          모든 화면은 새 id를 처음 본 순간에만 2.9초짜리 팝업을 재생한다.
  //  · 중복 재생 방지: 이 실행에서 이미 띄운 id(actShownId) + 이 기기가 마지막으로 띄운 id(localStorage).
  //  · 새로고침·늦은 접속: ACT_GUARD_MS(20초)보다 오래된 이벤트는 재생하지 않는다.
  var ACT_MS = 2900;        // 팝업이 화면에 떠 있는 시간 2.9초 (요구 2.5~3.5초)
  var ACT_GUARD_MS = 20000; // 이보다 오래된 이벤트는 재생하지 않는다
  var actTimer = null;
  var actShownId = null;
  var ACT_TYPES = { add: 1, drop: 1, round: 1, event: 1, eventadd: 1 };
  var ACT_KICKER = {
    add: 'ROSTER IN', drop: 'ROSTER OUT', round: 'ROUND CHANGE',
    event: 'EVENT DRAW', eventadd: 'EVENT ROSTER'
  };

  function actLastId() { try { return localStorage.getItem(LS_ACT) || ''; } catch (e) { return ''; } }
  function actMarkId(id) { try { localStorage.setItem(LS_ACT, id); } catch (e) {} }

  function sanitizeActionAnim(a) {
    if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
    var ts = Number(a.ts) || 0;
    if (!ts) return null;
    var type = ACT_TYPES[a.type] ? a.type : 'event';
    var chips = [];
    if (Array.isArray(a.chips)) {
      a.chips.slice(0, 4).forEach(function (c) {
        if (!c || typeof c !== 'object') return;
        var nm = String(c.name == null ? '' : c.name).trim();
        if (!nm) return;
        chips.push({ name: nm, k: c.k === 'out' ? 'out' : 'in' });
      });
    }
    var rows = [];
    if (Array.isArray(a.rows)) {
      a.rows.slice(0, 4).forEach(function (r) {
        if (!r || typeof r !== 'object') return;
        var x = String(r.a == null ? '' : r.a).trim(), y = String(r.b == null ? '' : r.b).trim();
        if (!x || !y) return;
        rows.push({ no: Number(r.no) || 0, a: x, b: y, u: r.u === '판' ? '판' : '경기' });
      });
    }
    return {
      id: String(a.id || ''),
      type: type,
      title: String(a.title || '').slice(0, 60),
      sub: String(a.sub || '').slice(0, 90),
      chips: chips,
      rows: rows,
      ts: ts,
      by: String(a.by || '')
    };
  }

  // 바꾼 기기: 상태에 담아 두기만 한다 — persist() → renderAll() 이 이 화면에서도 바로 재생한다.
  function emitActionAnim(spec) {
    state.actionAnim = {
      id: uid(),
      type: ACT_TYPES[spec.type] ? spec.type : 'event',
      title: spec.title || '',
      sub: spec.sub || '',
      chips: spec.chips || [],
      rows: spec.rows || [],
      ts: Date.now(),
      by: editorName()
    };
    return state.actionAnim;
  }

  function actRowsOf(matches, kind) {
    var u = kind === 'event' ? '판' : '경기';
    return (matches || []).slice(0, 3).map(function (m) {
      return { no: m.no || 0, a: sideName(kind, m.a), b: sideName(kind, m.b), u: u };
    });
  }

  function actionAnimHide() {
    clearTimeout(actTimer); actTimer = null;
    var veil = $('#actVeil'), box = $('#actBox');
    if (box) box.classList.add('out');
    setTimeout(function () {
      if (veil) { veil.classList.remove('show'); veil.setAttribute('aria-hidden', 'true'); }
      if (box) box.classList.remove('out');
    }, 260);
  }

  function actionAnimPlay(a) {
    var veil = $('#actVeil');
    if (!veil) return;
    var kick = $('#actKicker'), title = $('#actTitle'), sub = $('#actSub');
    var chips = $('#actChips'), rows = $('#actRows'), bar = $('#actBar');
    var icon = a.type === 'add' ? '➕' : a.type === 'drop' ? '➖' : a.type === 'round' ? '🎚️' : a.type === 'eventadd' ? '🎲' : '🎲';
    if (kick) kick.textContent = icon + ' ' + (ACT_KICKER[a.type] || 'UPDATE');
    if (title) title.textContent = a.title || '라인업이 바뀌었습니다';
    if (sub) sub.textContent = a.sub || '';
    if (sub) sub.hidden = !a.sub;
    if (chips) {
      chips.innerHTML = a.chips.map(function (c, i) {
        return '<span class="act-chip ' + c.k + '" style="animation-delay:' + (0.06 + i * 0.08).toFixed(2) + 's">' +
          (c.k === 'out' ? '✕ ' : '＋ ') + esc(c.name) + '</span>';
      }).join('');
    }
    if (rows) {
      rows.innerHTML = a.rows.map(function (r, i) {
        return '<div class="act-row" style="animation-delay:' + (0.18 + i * 0.13).toFixed(2) + 's">' +
          '<span class="ar-no">' + (r.no ? r.no + (r.u === '판' ? '판' : '경기') : '대진') + '</span>' +
          '<span class="ar-a">' + esc(r.a) + '</span>' +
          '<span class="ar-vs">vs</span>' +
          '<span class="ar-b">' + esc(r.b) + '</span></div>';
      }).join('');
    }
    if (bar) bar.style.width = '0%';
    veil.classList.add('show');
    veil.setAttribute('aria-hidden', 'false');
    // 진행 막대 — popup 이 떠 있는 시간과 같게
    setTimeout(function () {
      if (!bar) return;
      bar.style.transition = 'width ' + (ACT_MS - 260) + 'ms linear';
      bar.style.width = '100%';
    }, 30);
    clearTimeout(actTimer);
    actTimer = setTimeout(function () { actionAnimHide(); }, ACT_MS);
  }

  // 렌더할 때마다: 새 액션 이벤트가 있으면 한 번만 재생한다.
  function syncActionAnim() {
    var a = sanitizeActionAnim(state.actionAnim);
    if (!a || !a.id) return;
    if (Date.now() - a.ts > ACT_GUARD_MS) return;   // 오래된 이벤트 — 새로고침·늦은 접속에서는 조용히 넘어간다
    if (a.id === actShownId) return;                 // 이 실행에서 이미 재생
    if (a.id === actLastId()) return;                // 이 기기가 이미 본 이벤트
    actShownId = a.id;
    actMarkId(a.id);
    actionAnimPlay(a);
  }

  // 새 리그의 실제 값(이름·회차·참가자·대진)을 미리 계산한다 — 연출이 멈추는 대진과 확정 대진이 어긋나지 않게.
  function planLeague(parts) {
    var date = $('#newDate').value || kstDate();
    var name = ($('#newName').value || '').trim() || autoName(date, nextRoundFor(date));
    var round = roundOfName(name) || nextRoundFor(date);
    var fixed = fixRoundCollision(date, round, name, null);
    round = fixed.round;
    name = fixed.name;
    var built = parts.map(function (p) {
      return { id: uid(), name: String(p.name).trim(), aliases: (p.aliases || []).map(function (a) { return String(a).trim(); }).filter(Boolean), late: !!p.late };
    });
    return {
      date: date,
      name: name,
      round: round,
      rounds: draftRounds === 2 ? 2 : 1,
      built: built,
      matches: buildSchedule(built, round, draftRounds)
    };
  }

  // 새 리그 연출(🎲 두구두구) 시작 — '➕ 새 리그 만들기' 와 '🔄 현재 멤버로 다음 리그' 가 같은 연출을 쓴다.
  //  ① state.drawing 을 먼저 서버에 올려 접속한 모든 화면에 '리그 생성 중' 오버레이를 띄우고
  //  ② DRAW_MS(3.8초) 뒤 onDone() 으로 실제 대진을 확정 저장한다.
  //  · 경기 결과·시상식 팝업이 떠 있으면 먼저 닫는다 — 연출이 다른 팝업 뒤로 가려지지 않게.
  function beginLeagueDraw(plan, built, opts) {
    opts = opts || {};
    if (state.drawing && (Date.now() - state.drawing.startedAt) <= DRAW_GUARD_MS) {
      toast('추첨이 끝난 뒤에 시작해 주세요');
      return false;
    }
    var byId = {};
    built.forEach(function (p) { byId[p.id] = p.name; });
    var drawing = {
      id: uid(),
      kind: 'league',
      title: plan.name,
      names: built.map(function (p) { return p.name; }),
      rows: plan.matches.slice(0, DRAW_MAX_ROWS).map(function (m) { return [byId[m.a] || '', byId[m.b] || '']; }),
      matchCount: plan.matches.length,
      roundMode: plan.rounds,
      startedAt: Date.now(),
      by: editorName()
    };
    // ① 추첨 시작을 먼저 서버에 올린다 → 접속한 모든 화면에 '리그 생성 중' 오버레이가 동시에 뜬다.
    state.drawing = drawing;
    persist();
    // ② 창은 바로 닫고, 내 화면에서도 같은 연출을 시작한다.
    hideResultPop();
    closeModal('modalCeremony');
    if (opts.closeModal) closeModal(opts.closeModal);
    drawShownId = drawing.id;
    drawOverlayShow(drawing);
    // ③ 3.8초 뒤 확정 대진을 저장하며 state.drawing 을 해제 → 모두의 화면에서 동시에 대진표 등장
    setTimeout(function () {
      if (!state.drawing || state.drawing.id !== drawing.id) return; // 이미 정리됨
      state.drawing = null;
      opts.onDone();
    }, DRAW_MS);
    return true;
  }

  function createLeagueFromDraft() {
    var parts = (draftParticipants || []).filter(function (p) { return p.checked && String(p.name || '').trim(); });
    if (parts.length < 2) { toast('참가자를 2명 이상 선택해 주세요'); return; }
    saveRoster();
    var plan = planLeague(parts);
    beginLeagueDraw(plan, plan.built, {
      closeModal: 'modalNewLeague',
      onDone: function () { finalizeLeague(plan); }
    });
  }

  function finalizeLeague(plan) {
    var built = plan.built;
    var prevDone = allDone(state.league);
    var prevChamps = prevDone ? rankedRows().filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }) : [];
    var prevName = currentDisplay().name || state.league.name;
    archiveCurrent();
    var next = freshLeague(built, {
      round: plan.round,
      rounds: plan.rounds,
      date: plan.date,
      name: plan.name,
      // 추첨 연출에서 보여 준 대진 그대로 확정한다(여기서 다시 뽑으면 미리보기와 달라진다)
      matches: plan.matches,
      defendingChampion: prevChamps.length ? prevChamps.join(' · ') : state.league.defendingChampion
    });
    state.league = next;
    state.drawing = null; // 추첨 종료 — 같은 저장으로 모두의 화면에서 오버레이가 내려간다
    // 친선경기는 리그와 따로 진행될 수 있어 새 리그를 시작해도 그대로 둔다.
    addLog(prevName + ' 보관 → ' + next.name + ' 시작 (' + built.length + '명 · ' + (plan.rounds === 2 ? '2라운드' : '1라운드') + ')');
    saveRoster();
    persist(); invalidate(); renderAll();
    closeModal('modalNewLeague');
    toast(next.name + ' 시작! ' + built.length + '명 · ' + next.matches.length + '경기');
  }

  // ─────────────────────────── 친선경기 (랜덤 N판 + 멘트)
  var eventSel = null;   // 선택된 참가자 이름[]
  var eventSelTouched = false; // 사용자가 직접 고른 적이 있는지
  var eventSelSyncedId = null; // 어느 친선경기의 참가자로 맞춰 두었는지
  var eventCount = 3;    // 판수
  var evBuild = 'random'; // random | rotate — 고정 1인 로테이션
  var evFixed = '';       // 로테이션: 고정으로 연속 출전하는 사람
  var evOrder = [];       // 로테이션: 상대 순서
  var evAddOrder = [];    // 친선경기 중 인원 추가: 상대 순서
  var evAddName = '';     // 친선경기 중 인원 추가: 칩으로 고른 이름

  function eventPoolNames() {
    var names = [];
    var push = function (n) {
      var k = String(n == null ? '' : n).trim();
      if (k && names.indexOf(k) < 0) names.push(k);
    };
    (state.league.participants || []).forEach(function (p) { push(p.name); });
    POOL.forEach(function (p) { push(p.name); });
    (draftParticipants || []).forEach(function (p) { push(p.name); });
    return names;
  }

  function initEventSel() {
    var cur = (state.league.participants || []).map(function (p) { return p.name; }).filter(Boolean);
    eventSel = cur.length >= 2 ? cur.slice() : eventPoolNames().slice(0, 4);
    if (state.event && state.event.players && state.event.players.length >= 2) eventSel = state.event.players.slice();
    if (state.event && state.event.count) eventCount = state.event.count;
    eventSelTouched = false;
    eventSelSyncedId = state.event ? state.event.id : null;
  }

  // 리그·종료 배너의 🎲 친선 버튼 → 친선경기 탭으로
  function openEventTab() {
    if (!eventSel) initEventSel();
    switchTab('event');
    renderEventPicker();
  }

  function renderEventPicker() {
    var chips = $('#eventChips');
    if (!chips) return;
    if (!eventSel) initEventSel();
    // 친선경기가 바뀌었으면(다른 기기에서 도착 포함) 그 친선경기의 참가자로 맞춘다
    if (state.event && state.event.players && state.event.players.length >= 2 && eventSelSyncedId !== state.event.id) {
      eventSel = state.event.players.slice();
      eventSelTouched = false;
      eventSelSyncedId = state.event.id;
    }
    // 친선경기가 없고 사용자가 직접 고른 적이 없으면 현재 리그 멤버를 그대로 따라간다
    if (!state.event && !eventSelTouched) {
      var cur = (state.league.participants || []).map(function (p) { return p.name; }).filter(Boolean);
      if (cur.length >= 2) eventSel = cur.slice();
    }
    chips.innerHTML = eventPoolNames().map(function (n) {
      var on = (eventSel || []).indexOf(n) >= 0;
      return '<button class="rchip' + (on ? ' on' : '') + '" data-evchip="' + esc(n) + '" type="button" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (on ? '✓ ' : '+ ') + esc(n) + '</button>';
    }).join('');
    var cnt = $('#eventCount');
    if (cnt) cnt.textContent = (eventSel || []).length + '명';
    $$('#eventCountPicker button').forEach(function (b) {
      b.classList.toggle('on', Number(b.getAttribute('data-count')) === eventCount);
    });
    renderEvBuild();
  }

  // ── 짜는 방식: 랜덤 / 고정 1인 로테이션 ───────────────────────────
  function evSyncOrder() {
    var sel = (eventSel || []).map(function (n) { return String(n == null ? '' : n).trim(); }).filter(Boolean);
    if (!evFixed || sel.indexOf(evFixed) < 0) evFixed = sel[0] || '';
    var keep = (evOrder || []).filter(function (n) { return n !== evFixed && sel.indexOf(n) >= 0; });
    sel.forEach(function (n) { if (n !== evFixed && keep.indexOf(n) < 0) keep.push(n); });
    evOrder = keep;
  }

  function evMoveOrder(name, dir) {
    var i = evOrder.indexOf(name);
    if (i < 0) return;
    var j = i + (dir > 0 ? 1 : -1);
    if (j < 0 || j >= evOrder.length) return;
    var t = evOrder[i]; evOrder[i] = evOrder[j]; evOrder[j] = t;
    renderEvBuild();
  }

  function renderEvBuild() {
    $$('#evBuildMode [data-evbuild]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-evbuild') === evBuild);
    });
    var box = $('#evRotateBox');
    if (box) box.hidden = evBuild !== 'rotate';
    var cb = $('#evCountBox');
    if (cb) cb.hidden = evBuild === 'rotate';

    if (evBuild === 'rotate') {
      evSyncOrder();
      var sel = $('#evFixedSel');
      if (sel) {
        sel.innerHTML = (eventSel || []).map(function (n) {
          return '<option value="' + esc(n) + '"' + (n === evFixed ? ' selected' : '') + '>' + esc(n) + '</option>';
        }).join('');
      }
      var ol = $('#evOrderList');
      if (ol) {
        ol.innerHTML = evOrder.length ? evOrder.map(function (n, i) {
          return '<div class="ev-orow">' +
            '<span class="eo-no">' + (i + 1) + '</span>' +
            '<span class="eo-nm">' + esc(n) + '</span>' +
            '<button class="btn ghost sm eo-b" data-act="evord" data-dir="-1" data-name="' + esc(n) + '" type="button" aria-label="위로">▲</button>' +
            '<button class="btn ghost sm eo-b" data-act="evord" data-dir="1" data-name="' + esc(n) + '" type="button" aria-label="아래로">▼</button>' +
            '</div>';
        }).join('') : '<span class="muted small">참가자를 2명 이상 고르면 상대 순서가 나옵니다</span>';
      }
      var oc = $('#evOrderCount');
      if (oc) oc.textContent = evOrder.length ? evOrder.length + '명 · ' + evOrder.length + '판' : '';
    }

    var btn = $('#btnStartEvent');
    if (btn) {
      if (evBuild === 'rotate') {
        btn.disabled = !evFixed || evOrder.length < 1;
        btn.textContent = (state.event ? '🔁 새로 뽑기' : '🔁 뽑기') + (evFixed ? ' · 고정 ' + evFixed : '') + (evOrder.length ? ' ' + evOrder.length + '판' : '');
      } else {
        btn.disabled = (eventSel || []).length < 2;
        btn.textContent = state.event ? '🎲 새로 뽑기' : '🎲 친선경기 뽑기';
      }
    }
    var hint = $('#evStartHint');
    if (hint) {
      hint.textContent = evBuild === 'rotate'
        ? '고정 ' + (evFixed || '—') + ' 님이 위 순서대로 한 명씩 상대합니다 · 멘트는 중복 없이 배정됩니다.'
        : '같은 상대가 연달아 나오지 않게, 멘트는 중복 없이 배정됩니다.';
    }
  }

  // 고정 1인 로테이션 — 한 사람이 연속 출전하고 상대만 순서대로 바뀐다
  function buildRotateEntries(fixed, opps) {
    var remarks = shuffled(EVENT_REMARKS);
    return (opps || []).map(function (opp, i) {
      return {
        id: uid(), no: i + 1, note: remarks[i % remarks.length],
        a: fixed, b: opp, status: 'pending', scoreA: null, scoreB: null,
        thumb: null, updatedAt: null, updatedBy: null, history: []
      };
    });
  }

  // ── 친선경기 중 인원 추가 — 새 사람이 기존 참가자와 1경기씩 연속 출전
  function evAddCandidates() {
    var ev = state.event;
    var has = {};
    ((ev && ev.players) || []).forEach(function (n) { has[n] = 1; });
    return eventPoolNames().filter(function (n) { return !has[n]; });
  }
  function evAddSyncOrder() {
    var ps = (state.event && state.event.players) || [];
    var keep = (evAddOrder || []).filter(function (n) { return ps.indexOf(n) >= 0; });
    ps.forEach(function (n) { if (keep.indexOf(n) < 0) keep.push(n); });
    evAddOrder = keep;
  }
  function renderEvAdd() {
    var panel = $('#evAddPanel');
    if (!panel) return;
    var ev = state.event;
    if (!ev) { panel.hidden = true; return; }
    evAddSyncOrder();
    var chips = $('#evAddChips');
    if (chips) {
      var cands = evAddCandidates();
      chips.innerHTML = cands.length ? cands.map(function (n) {
        var on = n === evAddName;
        return '<button class="rchip' + (on ? ' on' : '') + '" data-evaddchip="' + esc(n) + '" type="button">' + (on ? '✓ ' : '+ ') + esc(n) + '</button>';
      }).join('') : '<span class="muted small">새 이름을 아래에 직접 입력하세요</span>';
    }
    var ol = $('#evAddOrder');
    if (ol) {
      ol.innerHTML = evAddOrder.length ? evAddOrder.map(function (n, i) {
        return '<div class="ev-orow">' +
          '<span class="eo-no">' + (i + 1) + '</span>' +
          '<span class="eo-nm">' + esc(n) + '</span>' +
          '<button class="btn ghost sm eo-b" data-act="evaddord" data-dir="-1" data-name="' + esc(n) + '" type="button" aria-label="위로">▲</button>' +
          '<button class="btn ghost sm eo-b" data-act="evaddord" data-dir="1" data-name="' + esc(n) + '" type="button" aria-label="아래로">▼</button>' +
          '</div>';
      }).join('') : '<span class="muted small">상대가 없습니다</span>';
    }
    var btn = $('#btnEvAddGo');
    if (btn) btn.textContent = '➕ ' + evAddOrder.length + '경기 추가';
  }
  function evAddMoveOrder(name, dir) {
    var i = evAddOrder.indexOf(name);
    if (i < 0) return;
    var j = i + (dir > 0 ? 1 : -1);
    if (j < 0 || j >= evAddOrder.length) return;
    var t = evAddOrder[i]; evAddOrder[i] = evAddOrder[j]; evAddOrder[j] = t;
    renderEvAdd();
  }
  function commitEvAddPlayer() {
    var ev = state.event;
    if (!ev) { toast('먼저 친선경기를 시작해 주세요'); return; }
    var name = ((($('#evAddName') || {}).value || '') + '').trim() || evAddName;
    if (!name) { toast('추가할 이름을 입력해 주세요'); return; }
    if ((ev.players || []).indexOf(name) >= 0) { toast('이미 친선경기에 있는 이름입니다'); return; }
    evAddSyncOrder();
    var opps = evAddOrder.filter(function (n) { return n !== name; });
    if (!opps.length) { toast('상대가 없습니다 — 참가자를 먼저 만들어 주세요'); return; }
    var entries = buildRotateEntries(name, opps);
    var base = (ev.entries || []).length;
    entries.forEach(function (e, i) { e.no = base + i + 1; });
    ev.entries = (ev.entries || []).concat(entries);
    ev.count = ev.entries.length;
    ev.players = (ev.players || []).concat([name]);
    evAddName = '';
    if ($('#evAddName')) $('#evAddName').value = '';
    addLog('👤 친선경기 인원 추가 — ' + name + ' ' + entries.length + '판 연속 (' + opps.join(' → ') + ')');
    emitActionAnim({
      type: 'eventadd',
      title: '➕ ' + name + ' 님 친선경기 합류',
      sub: entries.length + '판 추가 · ' + opps.join(' → ') + ' 순서로 연속 출전',
      chips: [{ name: name, k: 'in' }],
      rows: actRowsOf(entries, 'event')
    });
    try {
      var roster = loadRoster() || [];
      if (!roster.some(function (p) { return String(p.name || '').trim() === name; })) {
        roster.push({ name: name, aliases: [], late: false, checked: true });
        localStorage.setItem(LS_ROSTER, JSON.stringify({ draft: roster.slice(0, 24), rounds: savedRounds(), at: Date.now() }));
      }
    } catch (e) {}
    persist(); invalidate(); renderAll();
    // v1.7.1 — 애니메이션 팝업이 알린다(토스트 생략)
  }

  function toggleEventChip(name) {
    if (!eventSel) eventSel = [];
    var i = eventSel.indexOf(name);
    if (i >= 0) eventSel.splice(i, 1); else eventSel.push(name);
    eventSelTouched = true;
    renderEventPicker();
  }

  // 가벼운 벌칙·내기 한 줄 (친선경기에 저장돼 친구 화면에도 같이 보인다)
  var BET_LINES = [
    '진 사람이 다음 판 음료 쏘기 🥤',
    '패배자는 다음 모임 커피 담당 ☕',
    '이긴 사람이 다음 판 팀 먼저 고르기',
    '진 사람이 오늘 뒷정리 10분',
    '무승부면 둘 다 음료 사기',
    '이긴 사람 소원 하나 (가벼운 것만)',
    '패배자는 다음 판 응원 1회',
    '진 사람이 리그 순위표 소리 내어 읽기',
    '이긴 사람이 오늘 하이라이트 저장',
    '패배자는 다음 판 전반 세리머니 금지',
    '진 사람이 다음 주 경기 일정 정리',
    '이긴 사람이 오늘 마무리 한마디'
  ];
  function pickBet() {
    var ev = state.event;
    if (!ev) { toast('먼저 친선경기를 뽑아 주세요'); return; }
    var cur = ev.bet || '';
    var pool = BET_LINES.filter(function (x) { return x !== cur; });
    ev.bet = pool[Math.floor(Math.random() * pool.length)] || BET_LINES[0];
    addLog('친선 내기 한 줄: ' + ev.bet);
    persist(); renderEvent();
    toast('🎁 ' + ev.bet);
  }
  function renderEventBet() {
    var el = $('#eventBet');
    if (!el) return;
    var line = state.event && state.event.bet ? String(state.event.bet) : '';
    el.hidden = !line;
    el.innerHTML = line ? '<span class="ev-bet-k">🎁 오늘의 내기</span><span class="ev-bet-t">' + esc(line) + '</span>' : '';
  }

  // 같은 상대가 연달아 나오지 않게, 같은 카드가 반복되지 않게 뽑는다. 멘트는 한 번씩만.
  function buildEventEntries(names, count) {
    var remarks = EVENT_REMARKS.slice();
    for (var i = remarks.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = remarks[i]; remarks[i] = remarks[j]; remarks[j] = t; }
    var entries = [], used = {}, last = null, ri = 0;
    for (var n = 0; n < count; n++) {
      var best = null;
      for (var tryI = 0; tryI < 60; tryI++) {
        var x = Math.floor(Math.random() * names.length), y = Math.floor(Math.random() * names.length);
        if (x === y) continue;
        var a = names[x], b = names[y];
        var key = a < b ? (a + '|' + b) : (b + '|' + a);
        var score = (used[key] || 0) * 100;
        if (last && ((last[0] === a && last[1] === b) || (last[0] === b && last[1] === a))) score += 40;
        if (last && (a === last[0] || a === last[1] || b === last[0] || b === last[1])) score += 6;
        score += Math.random() * 3;
        if (!best || score < best.score) best = { a: a, b: b, key: key, score: score };
      }
      if (!best) break;
      used[best.key] = (used[best.key] || 0) + 1;
      last = [best.a, best.b];
      entries.push({
        id: uid(), no: n + 1, note: remarks[ri++ % remarks.length],
        a: best.a, b: best.b, status: 'pending', scoreA: null, scoreB: null,
        thumb: null, updatedAt: null, updatedBy: null, history: []
      });
    }
    return entries;
  }

  function runEventWithDraw(kind, names, rowsPreview, matchCount, onDone) {
    if (state.drawing && (Date.now() - state.drawing.startedAt) <= DRAW_GUARD_MS) {
      toast('추첨이 끝난 뒤에 시작해 주세요');
      return;
    }
    var drawing = {
      id: uid(),
      kind: kind,
      title: kind === 'event22' ? '2:2 팀전' : '친선경기',
      names: names.slice(),
      rows: rowsPreview.slice(0, DRAW_MAX_ROWS),
      matchCount: matchCount,
      roundMode: 1,
      startedAt: Date.now(),
      by: editorName()
    };
    state.drawing = drawing;
    persist();
    drawShownId = drawing.id;
    drawOverlayShow(drawing);
    setTimeout(function () {
      if (!state.drawing || state.drawing.id !== drawing.id) return;
      state.drawing = null;
      onDone();
    }, DRAW_MS);
  }

  function startEventMatch() {
    var rotate = evBuild === 'rotate';
    if (rotate) {
      evSyncOrder();
      if (!evFixed || !evOrder.length) { toast('고정 선수와 상대를 골라 주세요'); return; }
    } else if (!eventSel || eventSel.length < 2) { toast('참가자를 2명 이상 선택해 주세요'); return; }
    var make = function () {
      var players, entries;
      if (rotate) {
        players = [evFixed].concat(evOrder);
        entries = buildRotateEntries(evFixed, evOrder);
      } else {
        players = eventSel.slice();
        entries = buildEventEntries(players, eventCount);
      }
      var bet = state.event && state.event.bet ? state.event.bet : '';
      var preview = entries.slice(0, DRAW_MAX_ROWS).map(function (e) { return [e.a, e.b]; });
      runEventWithDraw('event', players, preview, entries.length, function () {
        state.event = {
          id: uid(), createdAt: Date.now(), by: editorName(),
          players: players, count: entries.length, entries: entries, bet: bet
        };
        eventSelSyncedId = state.event.id;
        addLog('친선경기 ' + entries.length + '판 편성 (' + players.join('·') + ')' + (evBuild === 'rotate' ? ' · 고정 ' + evFixed + ' 로테이션' : ''));
        persist(); invalidate(); renderAll();
        toast('🎲 친선경기 ' + entries.length + '판 편성!');
        var now = $('#eventNow');
        if (now) setTimeout(function () { try { now.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {} }, 200);
      });
    };
    var hasResult = !!(state.event && (state.event.entries || []).some(function (e) { return e.status === 'done'; }));
    if (hasResult) confirmDialog('새로 뽑기', '지금 친선경기의 입력한 결과가 사라집니다. 새로 뽑을까요?', '새로 뽑기').then(function (ok) { if (ok) make(); });
    else make();
  }

  function rerollEvent() {
    var ev = state.event;
    if (!ev) return;
    var go = function () {
      var players = (ev.players || []).slice();
      var entries;
      if (evBuild === 'rotate') {
        var fixed = evFixed && players.indexOf(evFixed) >= 0 ? evFixed : players[0];
        var opps = players.filter(function (n) { return n !== fixed; });
        // 다시 뽑을 때도 상대 순서는 위에서 정한 순서를 따른다(이 순서에 없는 사람은 뒤에 붙인다).
        var ord = (evOrder || []).filter(function (n) { return opps.indexOf(n) >= 0; });
        opps.forEach(function (n) { if (ord.indexOf(n) < 0) ord.push(n); });
        entries = buildRotateEntries(fixed, ord);
      } else {
        entries = buildEventEntries(players, ev.count || (ev.entries || []).length || 3);
      }
      var preview = entries.slice(0, DRAW_MAX_ROWS).map(function (e) { return [e.a, e.b]; });
      runEventWithDraw('event', players, preview, entries.length, function () {
        state.event = {
          id: uid(), createdAt: Date.now(), by: editorName(),
          players: players, count: entries.length, entries: entries
        };
        eventSel = players.slice();
        eventSelSyncedId = state.event.id;
        addLog('친선경기 다시 뽑기 (' + entries.length + '판)');
        persist(); invalidate(); renderAll();
        toast('🎲 친선경기를 다시 뽑았습니다');
      });
    };
    var hasResult = (ev.entries || []).some(function (e) { return e.status === 'done'; });
    if (hasResult) confirmDialog('다시 뽑기', '입력한 친선 결과가 사라집니다. 다시 뽑을까요?', '다시 뽑기').then(function (ok) { if (ok) go(); });
    else go();
  }

  function clearEventMatch() {
    if (!state.event) return;
    var n = (state.event.entries || []).length;
    confirmDialog('친선경기 지우기', '지금 친선경기 ' + n + '판만 지울까요?\n리그에는 영향이 없습니다. 지운 뒤 되돌릴 수 있습니다.', '지우기').then(function (ok) {
      if (!ok) return;
      stashTrash('event', '친선경기 ' + n + '판', state.event);
      state.event = null;
      addLog('친선경기 지우기 (리그는 유지)');
      persist(); invalidate(); renderAll();
      toast('친선경기를 지웠습니다 · 되돌리기 가능');
    });
  }

  // ─────────────────────────── ✅ 친선 종료 → 기록으로 보내기 (v1.7.6)
  // 친선경기도 리그처럼 ‘끝났다’를 남긴다 — 결과를 기록(state.eventHistory)에 보관하고 친선 탭을 비운다.
  function eventSnapshot1v1(ev) {
    var rows = eventTable(ev);
    var entries = (ev.entries || []).map(function (e) {
      return {
        no: Number(e.no) || 0,
        a: evName(e.a), b: evName(e.b),
        status: e.status === 'done' ? 'done' : 'pending',
        scoreA: Number(e.scoreA) || 0, scoreB: Number(e.scoreB) || 0
      };
    });
    return {
      id: uid(), at: Date.now(), date: kstDate(), mode: '1v1',
      by: editorName(), bet: String(ev.bet || ''),
      players: (ev.players || []).slice(),
      total: entries.length,
      done: entries.filter(function (e) { return e.status === 'done'; }).length,
      entries: entries,
      rank: rows.map(function (r) {
        return { rank: r.rank, name: r.name, played: r.played, pts: r.pts, w: r.w, d: r.d, l: r.l, gf: r.gf, ga: r.ga, gd: r.gd, ppg: r.ppg };
      }),
      winners: rows.filter(function (r) { return r.rank === 1 && r.played > 0; }).map(function (r) { return r.name; })
    };
  }
  function eventSnapshot22(ev) {
    return {
      id: uid(), at: Date.now(), date: kstDate(), mode: '2v2',
      by: editorName(), bet: '',
      players: (ev.pool || []).slice(),
      total: 1, done: 0, entries: [], rank: [], winners: [],
      teamA: { names: (ev.a && ev.a.names || []).slice(), team: (ev.a && ev.a.team) || '', owner: (ev.a && ev.a.owner) || '' },
      teamB: { names: (ev.b && ev.b.names || []).slice(), team: (ev.b && ev.b.team) || '', owner: (ev.b && ev.b.owner) || '' }
    };
  }
  function pushEventHistory(rec) {
    state.eventHistory = sanitizeEventHistory([rec].concat(state.eventHistory || [])).slice(0, 40);
  }
  function finishEvent() {
    var ev = state.event;
    var entries = (ev && ev.entries) || [];
    if (!entries.length) { toast('기록으로 보낼 친선경기가 없습니다'); return; }
    var doneN = entries.filter(function (e) { return e.status === 'done'; }).length;
    if (!doneN) { toast('아직 결과가 없습니다 · 결과를 입력한 뒤 종료해 주세요'); return; }
    var rows = eventTable(ev);
    var leaders = rows.filter(function (r) { return r.rank === 1 && r.played > 0; }).map(function (r) { return r.name; });
    var leaderTxt = leaders.length ? (leaders.join(' · ') + (leaders.length > 1 ? ' 공동 우승' : ' 우승')) : '우승자 없음';
    var msg = (eventAllDone(ev)
      ? '친선경기 ' + doneN + '판을 모두 마쳤습니다.\n'
      : '아직 ' + (entries.length - doneN) + '판이 남아 있습니다. 지금 친선경기는 기록에 "중단"으로 보관됩니다.\n') +
      '기록 보관: ' + leaderTxt + ' · ' + doneN + '/' + entries.length + '판\n' +
      '넘긴 뒤 친선경기 탭은 새로 뽑을 수 있는 빈 화면이 됩니다(기록 탭에서 언제든 다시 볼 수 있습니다).';
    confirmDialog('친선 종료 — 기록으로 보내기', msg, '종료').then(function (ok) {
      if (!ok) return;
      pushEventHistory(eventSnapshot1v1(ev));
      state.event = null;
      eventSelSyncedId = null;
      addLog('✅ 친선경기 종료 → 기록 보관 (' + doneN + '/' + entries.length + '판 · ' + leaderTxt + ')');
      persist(); invalidate(); renderAll();
      toast('친선경기를 기록으로 보냈습니다 · 기록 탭에서 확인하세요');
    });
  }
  function finishEvent22() {
    var ev = state.event22;
    if (!ev) { toast('기록으로 보낼 2:2 팀전이 없습니다'); return; }
    var a = (ev.a && ev.a.names || []).join('·');
    var b = (ev.b && ev.b.names || []).join('·');
    confirmDialog('2:2 팀전 종료 — 기록으로 보내기',
      a + ' vs ' + b + '\n이 팀 편성을 친선경기 기록에 보관하고 2:2 보드를 비울까요?\n기록 탭의 친선경기 기록에서 언제든 다시 볼 수 있습니다.', '종료').then(function (ok) {
      if (!ok) return;
      pushEventHistory(eventSnapshot22(ev));
      state.event22 = null;
      addLog('✅ 2:2 팀전 종료 → 기록 보관 (' + a + ' vs ' + b + ')');
      persist(); renderAll();
      toast('2:2 팀전을 기록으로 보냈습니다 · 기록 탭에서 확인하세요');
    });
  }

  // ─────────────────────────── ⚔️ 친선경기 2:2 (짝지어진 두 사람의 구단 중 하나로 출전)
  var evMode = '1v1';     // '1v1' | '2v2'
  var ev22Sel = null;     // 2:2 참가자 후보 (이름)
  var ev22Touched = false;

  function initEv22Sel() {
    var cur = (state.league.participants || []).map(function (p) { return p.name; }).filter(Boolean);
    ev22Sel = cur.length >= 4 ? cur.slice() : eventPoolNames().slice(0, 4);
    if (state.event22 && state.event22.pool && state.event22.pool.length >= 4) ev22Sel = state.event22.pool.slice();
    ev22Touched = false;
  }

  function renderEv22Picker() {
    var chips = $('#ev22Chips');
    if (!chips) return;
    if (!ev22Sel) initEv22Sel();
    if (!state.event22 && !ev22Touched) {
      var cur = (state.league.participants || []).map(function (p) { return p.name; }).filter(Boolean);
      if (cur.length >= 4) ev22Sel = cur.slice();
    }
    chips.innerHTML = eventPoolNames().map(function (n) {
      var on = (ev22Sel || []).indexOf(n) >= 0;
      return '<button class="rchip' + (on ? ' on' : '') + '" data-ev22chip="' + esc(n) + '" type="button" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (on ? '✓ ' : '+ ') + esc(n) + '</button>';
    }).join('');
    var cnt = $('#ev22Count');
    if (cnt) cnt.textContent = (ev22Sel || []).length + '명';
    var btn = $('#btnStart22');
    if (btn) {
      btn.disabled = (ev22Sel || []).length < 4;
      btn.textContent = state.event22 ? '🎲 다시 짜기' : '🎲 2:2 팀 짜기';
    }
  }

  function toggleEv22Chip(name) {
    if (!ev22Sel) ev22Sel = [];
    var i = ev22Sel.indexOf(name);
    if (i >= 0) ev22Sel.splice(i, 1); else ev22Sel.push(name);
    ev22Touched = true;
    renderEv22Picker();
  }

  // 그 사람이 실제로 쓰는 구단(설정의 선수 팀). '기본 클럽'뿐이면 빈 값.
  function playerTeamId(name) {
    var p = playerProfile(name);
    var id = p && p.team;
    return (id && TEAM_BY_ID[id] && id !== 'club') ? id : '';
  }
  // 짝지어진 두 사람 중 한 명을 랜덤으로 골라 '그 사람의 구단'으로 출전시킨다.
  //  예) A팀(길용 + 석주) → 길용 팀(나는나는룡)으로 출전! / 재혁 팀(산토리생맥주)으로 출전!
  function teamOwnerPick(names) {
    var list = (names || []).slice();
    var known = list.filter(function (n) { return playerTeamId(n); });
    var from = known.length ? known : list;
    var who = from.length ? from[Math.floor(Math.random() * from.length)] : '';
    var team = playerTeamId(who);
    if (!team) { // 구단 정보가 없는 이름만 있으면 예전처럼 프리셋에서 하나 고른다
      var any = TEAMS.filter(function (t) { return t.id !== 'club'; });
      team = any[Math.floor(Math.random() * any.length)].id;
    }
    return { owner: who, team: team };
  }

  // 4명(이상) → 그중 4명을 뽑아 2:2로 나누고, 팀마다 짝지어진 두 사람 중 한 명의 구단으로 출전
  function roll22(names) {
    var pool = [];
    (names || []).forEach(function (n) { if (n && pool.indexOf(n) < 0) pool.push(n); });
    var pick = shuffled(pool).slice(0, 4);
    var sides = shuffled(pick);
    var A = [sides[0], sides[1]], B = [sides[2], sides[3]];
    var ta = teamOwnerPick(A), tb = teamOwnerPick(B);
    // 두 팀이 같은 구단이 되면 그 팀의 다른 사람 구단으로 한 번만 돌려 본다(있을 때).
    if (ta.team === tb.team) {
      var altA = A.filter(function (n) { return playerTeamId(n) && playerTeamId(n) !== ta.team; });
      var altB = B.filter(function (n) { return playerTeamId(n) && playerTeamId(n) !== tb.team; });
      if (altA.length) ta = { owner: altA[0], team: playerTeamId(altA[0]) };
      else if (altB.length) tb = { owner: altB[0], team: playerTeamId(altB[0]) };
    }
    return {
      a: { names: A, team: ta.team, owner: ta.owner },
      b: { names: B, team: tb.team, owner: tb.owner },
      rest: pool.filter(function (n) { return pick.indexOf(n) < 0; })
    };
  }

  function startEvent22() {
    if (!ev22Sel || ev22Sel.length < 4) { toast('2:2는 4명 이상 선택해 주세요'); return; }
    var pool = ev22Sel.slice();
    var r = roll22(pool);
    var preview = [[r.a.names.join('·'), r.b.names.join('·')]];
    runEventWithDraw('event22', pool, preview, 1, function () {
      state.event22 = { id: uid(), createdAt: Date.now(), by: editorName(), pool: pool, a: r.a, b: r.b };
      addLog('⚔️ 2:2 팀전 편성 — ' + r.a.names.join('·') + ' vs ' + r.b.names.join('·'));
      persist(); renderEvent22();
      toast('🎲 2:2 팀전을 짰습니다');
    });
  }

  function reroll22() {
    var ev = state.event22;
    if (!ev) { toast('먼저 2:2 팀을 짜 주세요'); return; }
    var pool = (ev.pool && ev.pool.length >= 4) ? ev.pool.slice() : (ev22Sel || []).slice();
    var r = roll22(pool);
    var preview = [[r.a.names.join('·'), r.b.names.join('·')]];
    runEventWithDraw('event22', pool, preview, 1, function () {
      state.event22 = { id: ev.id, createdAt: Date.now(), by: editorName(), pool: pool, a: r.a, b: r.b };
      addLog('🔄 2:2 재추첨 — ' + r.a.names.join('·') + ' vs ' + r.b.names.join('·'));
      persist(); renderEvent22();
      toast('🔄 2:2 팀을 다시 짰습니다');
    });
  }

  function clearEvent22() {
    if (!state.event22) return;
    confirmDialog('2:2 팀전 지우기', '2:2 팀전만 지울까요?\n리그와 1:1 친선경기는 그대로 남습니다. 지운 뒤 되돌릴 수 있습니다.', '지우기').then(function (ok) {
      if (!ok) return;
      stashTrash('event22', '2:2 팀전', state.event22);
      state.event22 = null;
      addLog('2:2 팀전 지우기 (리그·친선경기는 유지)');
      persist(); renderAll();
      toast('2:2 팀전을 지웠습니다 · 되돌리기 가능');
    });
  }

  function ev22SideHTML(side, cls, ptsByName) {
    var t = TEAM_BY_ID[side.team] || TEAM_BY_ID.club;
    var sum = 0;
    var members = side.names.map(function (n) {
      var p = ptsByName[n];
      var pts = p == null ? null : Number(p) || 0;
      if (pts != null) sum += pts;
      return '<span class="ev22-m">' + emblemSVG(n, 18) + '<b>' + esc(n) + '</b>' +
        (pts == null ? '' : '<em>' + pts + '점</em>') + '</span>';
    }).join('');
    // 누구 팀으로 출전하는지 — 예: 길용 팀(나는나는룡)으로 출전!
    var owner = side.owner && side.names.indexOf(side.owner) >= 0 ? side.owner : '';
    var ownerNick = owner ? nickOf(owner) : '';
    var ownLine = owner
      ? esc(owner) + ' 팀' + (ownerNick ? '(' + esc(ownerNick) + ')' : '') + '으로 출전!'
      : esc(t.name) + '으로 출전';
    return '<div class="ev22-side ' + cls + '">' +
      '<div class="ev22-club">' + teamEmblemSVG(side.team, 42) + '</div>' +
      '<div class="ev22-club-nm">' + esc(t.name) + '</div>' +
      '<div class="ev22-own">' + ownLine + '</div>' +
      '<div class="ev22-mems">' + members + '</div>' +
      '<div class="ev22-sum">리그 승점 합 <b>' + sum + '</b></div>' +
    '</div>';
  }

  function renderEvent22() {
    var box = $('#ev22Now'), board = $('#ev22Board');
    if (!box || !board) return;
    var ev = state.event22;
    box.hidden = !ev;
    var p1 = $('#evPanel1v1'), p2 = $('#evPanel2v2');
    if (p1) p1.hidden = evMode !== '1v1';
    if (p2) p2.hidden = evMode !== '2v2';
    var empty = $('#eventEmpty');
    if (empty) empty.hidden = (evMode === '2v2') || !!(state.event && state.event.entries && state.event.entries.length);
    renderEv22Picker();
    if (!ev) { board.innerHTML = ''; return; }
    var by = $('#ev22By');
    if (by) by.textContent = (ev.by ? ev.by + ' · ' : '') + timeLabel(ev.createdAt);
    var ptsByName = {};
    computeTable(state.league).forEach(function (r) { ptsByName[r.name] = r.pts; });
    var pool = ev.pool || [];
    var picked = ev.a.names.concat(ev.b.names);
    var rest = pool.filter(function (n) { return picked.indexOf(n) < 0; });
    board.innerHTML = ev22SideHTML(ev.a, 'a', ptsByName) +
      '<div class="ev22-vs">VS</div>' +
      ev22SideHTML(ev.b, 'b', ptsByName) +
      (rest.length ? '<div class="ev22-rest">이번 판은 ' + rest.length + '명 쉼 · ' + rest.map(esc).join(', ') + '</div>' : '');
  }

  function setEvMode(mode) {
    evMode = mode === '2v2' ? '2v2' : '1v1';
    $$('#evMode .seg-btn').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-evmode') === evMode);
    });
    renderEvent22();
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

  // Gemini 모델: Gemini 2.5 계열은 2026-10-20 제공 종료 — `gemini-2.5-flash`는 "no longer available to new users"(404).
  // 현재 기본은 `gemini-3.5-flash-lite`(이미지 입력·generateContent 지원).
  // 저장값이 구모델(2.5·2.0·1.5)이거나 알 수 없는 값이면 키는 그대로 두고 최신 기본값으로 자동 마이그레이션한다.
  var GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
  var GEMINI_MODELS = { 'gemini-3.5-flash-lite': 1, 'gemini-3.8-flash': 1, 'gemini-2.5-flash-lite': 1 };
  // 404가 나면 이 순서로 자동 재시도(그래도 전부 404면 모델 목록에서 flash 모델을 찾아 1회 더).
  var GEMINI_MODEL_CHAIN = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
  function normalizeGeminiModel(m) {
    m = String(m || '').trim();
    if (!m) return GEMINI_DEFAULT_MODEL;
    if (GEMINI_MODELS[m]) return m;                        // 앱이 제공하는 옵션은 그대로
    if (/^gemini-(1|2)\./.test(m)) return GEMINI_DEFAULT_MODEL; // 2.5-flash·2.5-pro·2.0·1.5 등 제공 종료 모델
    if (/^gemini-/.test(m)) return m;                     // 목록에서 찾아 저장한 3 계열 등은 유지(404면 자동 폴백)
    return GEMINI_DEFAULT_MODEL;                           // 그 밖의 알 수 없는 값
  }
  function geminiConfig() {
    var key = '', model = GEMINI_DEFAULT_MODEL;
    try {
      var o = JSON.parse(localStorage.getItem(LS_GEMINI) || '{}') || {};
      key = o.key || '';
      model = normalizeGeminiModel(o.model);
      // 키는 그대로 두고 모델만 새 값으로 저장 — 사용자가 키를 다시 넣지 않아도 바로 동작한다.
      if (o.model && o.model !== model) {
        try { localStorage.setItem(LS_GEMINI, JSON.stringify({ key: key, model: model })); } catch (e2) {}
      }
    } catch (e) {}
    return { key: key, model: model };
  }

  // 성공한 모델을 저장(키는 그대로) — 다음 실행부터는 그 모델로 바로 호출한다.
  function saveGeminiModelOnly(model) {
    if (!model) return;
    try {
      var o = JSON.parse(localStorage.getItem(LS_GEMINI) || '{}') || {};
      localStorage.setItem(LS_GEMINI, JSON.stringify({ key: o.key || '', model: model }));
    } catch (e) {}
    var sel = $('#geminiModel');
    if (sel) {
      if (!sel.querySelector('option[value="' + model + '"]')) {
        var op = document.createElement('option');
        op.value = model; op.textContent = model;
        sel.appendChild(op);
      }
      sel.value = model;
    }
  }

  function geminiEndpoint(model, key) {
    return 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) +
      ':generateContent?key=' + encodeURIComponent(key);
  }

  // 한 번 호출. 결과는 {ok:true, model, json} 또는 {ok:false, model, status, text}로 돌려준다(예외 대신 값으로).
  function geminiVisionCall(model, key, body) {
    return fetch(geminiEndpoint(model, key), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      if (res.ok) {
        return res.json().then(
          function (j) { return { ok: true, model: model, json: j }; },
          function () { return { ok: false, model: model, status: res.status, text: '응답을 읽지 못했습니다' }; }
        );
      }
      return res.text().then(function (t) {
        var s = String(t || ''), msg = '';
        try { var e = JSON.parse(s); msg = (e && e.error && (e.error.message || e.error.status)) || ''; } catch (e2) {}
        return { ok: false, model: model, status: res.status, text: (msg || s).slice(0, 200) };
      }, function () { return { ok: false, model: model, status: res.status, text: '' }; });
    }, function () {
      return { ok: false, model: model, status: 0, text: '' }; // 네트워크 실패
    });
  }

  // 모델 자체가 없어졌을 때(404 · "no longer available")만 다음 후보로 넘어간다.
  // 키 오류·한도 초과·네트워크 오류는 모델을 바꿔도 같으므로 그대로 알린다.
  function geminiModelGone(r) {
    if (!r || r.ok) return false;
    if (r.status === 404 || r.status === 410) return true;
    return /no longer available|not found|not supported|does not exist|unknown model|NOT_FOUND/i.test(r.text || '');
  }

  function geminiErrorText(r) {
    if (!r) return '알 수 없는 오류';
    var t = r.text || '';
    if (!r.status) return '네트워크에 연결하지 못했습니다';
    if (/API key not valid|API_KEY_INVALID|invalid api key/i.test(t)) return 'API 키가 올바르지 않습니다(설정에서 키 확인)';
    if (r.status === 429 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(t)) return '무료 사용 한도를 넘었습니다 · ' + (t || '429');
    if (r.status === 403) return '이 키로는 호출할 수 없습니다(403' + (t ? ' · ' + t : '') + ')';
    if (r.status === 400 && /image|inline|media/i.test(t)) return '이미지를 읽지 못했습니다 · ' + t;
    return 'API ' + r.status + (t ? ' · ' + t : '');
  }

  // 키 목록에서 generateContent를 지원하는 flash 모델만 골라 쓸 만한 순서로 돌려준다(flash-lite 우선, 최신 버전 우선).
  function pickFlashModels(models) {
    var out = [];
    (models || []).forEach(function (x) {
      var n = String((x && x.name) || '').replace(/^models\//, '');
      if (!n) return;
      var methods = (x && x.supportedGenerationMethods) || [];
      if (methods.indexOf('generateContent') < 0) return;
      if (!/gemini/i.test(n) || !/flash/i.test(n)) return;
      if (/tts|image|live|transcribe|audio|embedding|native/i.test(n)) return;
      if (out.indexOf(n) < 0) out.push(n);
    });
    var score = function (n) {
      var s = /flash-lite/.test(n) ? 0 : 10;
      if (/preview|exp/i.test(n)) s += 20;
      var num = n.match(/(\d+(?:\.\d+)?)/);
      if (num) s -= Math.min(9, parseFloat(num[1]));
      return s;
    };
    return out.sort(function (a, b) { return (score(a) - score(b)) || (a < b ? -1 : 1); });
  }

  function listGeminiModels(key) {
    return fetch('https://generativelanguage.googleapis.com/v1beta/models?key=' + encodeURIComponent(key) + '&pageSize=1000')
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (j) { return pickFlashModels(j && j.models); })
      .catch(function () { return []; });
  }

  // 모델 체인으로 호출: 고른 모델 → 3.5-flash-lite → 3.8-flash → 2.5-flash-lite → (전부 404면) 목록 조회 후 1회.
  // 성공하면 {json, model}을 돌려주고, 쓸 수 있는 모델이 없으면 modelGone 표시가 붙은 오류를 던진다.
  function callGeminiVision(cfg, body, onModel) {
    var tried = [];
    var configured = normalizeGeminiModel(cfg.model);
    var chain = [configured].concat(GEMINI_MODEL_CHAIN).filter(function (m, i, arr) {
      return m && arr.indexOf(m) === i;
    });
    var gone = function () {
      var e = new Error('지금 쓸 수 있는 Gemini 모델이 없습니다 — 설정에서 모델을 골라 주세요');
      e.modelGone = true;
      return e;
    };
    var accept = function (model, r) {
      if (model !== configured) saveGeminiModelOnly(model); // 성공한 모델을 기억(키는 그대로)
      cfg.model = model;
      return { json: r.json, model: model };
    };
    var runList = function (list, i) {
      if (i >= list.length) throw gone();
      var model = list[i];
      if (tried.indexOf(model) >= 0) return runList(list, i + 1);
      tried.push(model);
      if (onModel) onModel(model);
      return geminiVisionCall(model, cfg.key, body).then(function (r) {
        if (r.ok) return accept(model, r);
        if (geminiModelGone(r)) return runList(list, i + 1);
        throw new Error(geminiErrorText(r));
      });
    };
    return Promise.resolve().then(function () { return runList(chain, 0); }).catch(function (err) {
      if (!err || !err.modelGone) throw err;
      return listGeminiModels(cfg.key).then(function (models) {
        var rest = models.filter(function (m) { return tried.indexOf(m) < 0; });
        if (!rest.length) throw gone();
        return runList(rest, 0);
      });
    });
  }

  // OCR에 보낼 이미지: ① 방금 붙여넣은·올린 캡처 → ② 화면에 떠 있는 미리보기(#capturePreview) → ③ 그 경기에 저장된 썸네일
  function ocrSource() {
    if (pendingCapture && /^data:image\//i.test(pendingCapture)) return { src: pendingCapture, from: 'paste' };
    var img = $('#capturePreview');
    var shown = (img && img.getAttribute('src')) || '';
    if (/^data:image\//i.test(shown)) return { src: shown, from: 'stored' };
    var m = resolveMatch(scoreState.matchId, scoreState.kind);
    if (m && typeof m.thumb === 'string' && /^data:image\//i.test(m.thumb)) return { src: m.thumb, from: 'stored' };
    return null;
  }

  function imageSides(src) {
    return new Promise(function (resolve) {
      var im = new Image();
      im.onload = function () { resolve({ w: im.naturalWidth || im.width || 0, h: im.naturalHeight || im.height || 0 }); };
      im.onerror = function () { resolve({ w: 0, h: 0 }); };
      im.src = src;
    });
  }

  function geminiText(j) {
    var parts = [], out = '';
    try { parts = (j.candidates[0].content.parts) || []; } catch (e) { parts = []; }
    try {
      out = parts.filter(function (p) { return p && !p.thought; }).map(function (p) { return p.text || ''; }).join('');
      if (!out) out = parts.map(function (p) { return p.text || ''; }).join('');
    } catch (e2) { out = ''; }
    return String(out || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  }

  var OCR_MIN_SIDE = 320; // 이보다 작은 이미지는 인식이 어려울 수 있어 미리 알린다(저장 썸네일은 520px)

  function runOcr() {
    var cfg = geminiConfig();
    if (!cfg.key) { closeModal('modalScore'); openSettings(); toast('Gemini API 키를 먼저 저장해 주세요'); return; }
    var pick = ocrSource();
    if (!pick) { toast('먼저 Ctrl+V로 스크린샷을 붙여넣어 주세요'); return; }
    var mime = (pick.src.match(/^data:(image\/[a-z0-9.+-]+);/i) || [])[1] || 'image/jpeg';
    var cut = pick.src.indexOf(',');
    var b64 = cut >= 0 ? pick.src.slice(cut + 1) : '';
    if (!b64) { toast('이미지를 읽지 못했습니다. 스크린샷을 다시 붙여넣어 주세요'); return; }
    var status = $('#ocrStatus');
    var btn = $('#btnOcr'); btn.disabled = true;
    var where = pick.from === 'stored' ? '저장된 스크린샷' : '붙여넣은 스크린샷';
    var tiny = ''; // 해상도 확인 결과 — 작으면 앞으로의 상태 줄에 계속 붙인다
    var busy = function (model) {
      status.textContent = '✨ ' + (model ? model + '(으)로 ' : '') + where + '을(를) 읽는 중…' + tiny;
    };
    busy('');
    var body = {
      contents: [{ parts: [{ text: OCR_PROMPT }, { inline_data: { mime_type: mime, data: b64 } }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' }
    };
    imageSides(pick.src).then(function (size) {
      if (size.w && size.w < OCR_MIN_SIDE) tiny = ' · 이미지가 작아(' + size.w + 'px) 정확도가 낮을 수 있습니다';
      return callGeminiVision(cfg, body, busy);
    }).then(function (res) {
      var j = res.json;
      var txt = geminiText(j);
      if (!txt) throw new Error('모델이 빈 응답을 보냈습니다 — 다시 한 번 눌러 주세요');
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
      status.innerHTML = '✨ AI 인식 (' + esc(res.model) + '): <b>' + l + ' : ' + r + '</b>' +
        (names.length ? ' · ' + esc(names.join(' / ')) : '') +
        (swapped ? ' · 화면 방향에 맞춰 좌우를 바꿨습니다' : '') +
        (pick.from === 'stored' ? ' · 저장된 캡처로 읽음' : '') +
        esc(tiny) +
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

  // ── 선수 · 팀 관리 (설정 창) ──
  function playerAdminNames() {
    var names = [];
    var push = function (n) { var k = String(n == null ? '' : n).trim(); if (k && names.indexOf(k) < 0) names.push(k); };
    (state.league.participants || []).forEach(function (p) { push(p.name); });
    POOL.forEach(function (p) { push(p.name); });
    Object.keys(DEFAULT_PROFILES).forEach(push);
    Object.keys(state.profiles || {}).forEach(push);
    return names;
  }

  function renderPlayerAdmin() {
    var el = $('#playerAdmin');
    if (!el) return;
    var teamOpts = function (sel) {
      return TEAMS.map(function (t) {
        return '<option value="' + t.id + '"' + (t.id === sel ? ' selected' : '') + '>' + esc(t.name) + '</option>';
      }).join('');
    };
    var teamChips = function (name, sel) {
      return TEAMS.map(function (t) {
        var on = t.id === sel;
        return '<button class="pa-team-chip' + (on ? ' on' : '') + '" data-pa-team-pick="' + esc(name) + '" data-team="' + t.id + '" type="button"' +
          ' title="' + esc(t.name) + '" aria-label="' + esc(name) + ' 팀 ' + esc(t.name) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
          teamEmblemSVG(t.id, 26) + '</button>';
      }).join('');
    };
    el.innerHTML = playerAdminNames().map(function (n) {
      var p = playerProfile(n);
      var teamNm = teamName(p.team);
      var swap = (p.altNick || p.altTeam)
        ? '<button class="pa-swap" data-pa-swap="' + esc(n) + '" type="button">⇄ 부캐</button>'
        : '';
      return '<div class="pa-row">' +
        '<span class="pa-emb" title="' + esc(teamNm) + '">' + emblemSVG(n, 40) + '</span>' +
        '<div class="pa-main">' +
          '<div class="pa-head"><b>' + esc(n) + '</b><span class="pa-team-nm">' + esc(teamNm) + '</span>' + swap + '</div>' +
          '<input class="input pa-nick" data-pa-nick="' + esc(n) + '" value="' + esc(p.nick || '') + '" placeholder="피파 아이디" maxlength="24">' +
          '<select class="input pa-team" data-pa-team="' + esc(n) + '" aria-label="' + esc(n) + ' 팀 선택">' + teamOpts(p.team) + '</select>' +
          '<details class="pa-pick"><summary>엠블럼으로 고르기</summary><div class="pa-teams" role="group" aria-label="' + esc(n) + ' 팀 엠블럼">' + teamChips(n, p.team) + '</div></details>' +
        '</div></div>';
    }).join('');
  }

  function saveProfile(name, patch) {
    if (!state.profiles) state.profiles = {};
    var cur = state.profiles[name] || {};
    Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
    state.profiles[name] = cur;
    persist(); invalidate(); renderAll();
    if (typeof patch.team === 'string') toast(name + ' 팀 → ' + teamName(patch.team));
  }

  function swapProfile(name) {
    var p = playerProfile(name);
    if (!p.altNick && !p.altTeam) { toast('부캐로 바꿀 값이 없습니다'); return; }
    var next = {
      nick: p.altNick || p.nick, team: p.altTeam || p.team,
      altNick: p.nick, altTeam: p.team
    };
    saveProfile(name, next);
    toast(name + ' ⇄ ' + (next.nick || '아이디 없음') + ' · ' + teamName(next.team));
  }

  // ─────────────────────────── 설정
  function openSettings() {
    refreshSettingsInputs();
    // 서버·API 설정은 기본 접힘 (일반 사용자가 건드릴 일 없는 영역)
    var adv = $('#advServer');
    if (adv) adv.open = false;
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
    $('#geminiModel').value = normalizeGeminiModel(g.model);
    $('#adminName').value = localCfg().adminName || '';
    $('#shareUrl').value = shareUrlBuild();
    renderPlayerAdmin();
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
    var model = normalizeGeminiModel($('#geminiModel').value);
    $('#geminiModel').value = model;
    try { localStorage.setItem(LS_GEMINI, JSON.stringify({ key: $('#geminiKey').value.trim(), model: model })); } catch (e) {}
    toast('Gemini 설정을 저장했습니다');
  }
  function saveAdminSettings() {
    var name = $('#adminName').value.trim();
    setLocalCfg({ adminName: name });
    toast('수정 이력에 남길 이름을 저장했습니다');
  }

  // ─────────────────────────── 초기화
  function boot() {
    // 구버전 캐시 HTML 방어: 1.3.7 이전 index.html이 캐시에 남아 있으면(버전 메타·추첨 UI 없음) 새 HTML/JS를 받아오게 한다.
    // 이 경우 1회만 강제 새로고침한다(무한 새로고침 방지 플래그).
    var gmSel = $('#geminiModel');
    var verMeta = document.querySelector('meta[name="fc-app-version"]');
    if (!$('#matchTimeline') || !$('#tabLiveBadge') || !$('#tabLiveBadgeEvent') || !$('#btnEventMatch') || !$('#rosterChips') || !$('#verChip') ||
        !$('#bootLoading') || !$('#tabbarInner') || !$('#evPreview') || !$('#advServer') || !$('#drawPool') || !$('#btnClearLeague') ||
        !$('#drawLiveName') || !$('#drawBar') || !$('#drawBox') || !$('#focusBar') || !$('#btnSaveStandings') ||
        !$('#btnSaveBracket') || !$('#btnUndoScore') || !$('#rpUndo') || !$('#btnAddPlayer') || !$('#modalAddPlayer') ||
        !$('#btnDropPlayer') || !$('#btnRoundAdjust') || !$('#modalRound') || !$('#modalDropPlayer') ||
        !$('#evBuildMode') || !$('#evRankBox') || !$('#evRankBody') || !$('#evAddPanel') || !$('#tab-suggest') || !$('#suggList') ||
        !$('#rpNextTeams') || !$('#rpNextNameA') || !$('#rpNextEmbA') || !$('#rpNextMsg') ||
        !$('#goalFx') || !$('#goalFxChk') || !$('#awardsVeil') || !$('#awCards') || !$('#awClose') ||
        !$('#actVeil') || !$('#actRows') || !$('#actChips') || !$('#actBar') ||
        !$('#awShout') || !$('#awIntro') ||
        !$('#evMode') || !$('#ev22Chips') || !$('#btnStart22') || !$('#ev22Board') || !$('#evFinish') ||
        !$('#btnFinishLeague') || !$('#btnFinishEvent') || !$('#histMode') || !$('#eventHistoryList') ||
        !$('#standingsTie') ||
        !verMeta || verMeta.getAttribute('content') !== APP_VERSION ||
        !gmSel || !gmSel.querySelector('option[value="gemini-3.5-flash-lite"]')) {
      var RK = 'fcleague.reload.v179';
      var done = false;
      try { done = sessionStorage.getItem(RK) === '1'; } catch (e) {}
      if (!done) {
        try { sessionStorage.setItem(RK, '1'); } catch (e) {}
        location.replace(location.pathname + '?r=' + Date.now());
        return;
      }
    }
    state = loadState();
    focusPlayer = savedFocus();
    loadUndo();
    geminiConfig(); // 저장된 Gemini 모델이 구모델(2.5·2.0·1.5)이면 새 기본값(gemini-3.5-flash-lite)으로 마이그레이션
    setDirty(readDirty());
    // 공유 링크의 Firebase 설정 (내장 기본 연결과 같은 값이면 그대로 둔다)
    var hc = hashCfg();
    if (hc && !isDefaultCfg(hc) && fbConfigKey(hc) !== fbConfigKey(storedFbCfg())) {
      try { localStorage.setItem(LS_FB, JSON.stringify(hc)); } catch (e) {}
      setFbOff(false);
    }
    // 이 브라우저에 저장된 리그가 없고 실시간 연결을 쓰면, 첫 스냅샷 전에는 로딩 카드만 보여 준다.
    awaitingSync = !!getFbCfg() && !hadLocalState;
    saveLocal();
    applyTheme(currentTheme());
    bindEvents();
    refreshGoalFxUI();
    renderAll();
    var cfg = getFbCfg();
    // 첫 화면은 언제나 리그(순위표 → 경기 타임라인)가 그대로 보인다.
    // '새 리그 만들기' 창은 사용자가 ➕ 버튼을 눌렀을 때만 연다(친구가 구경만 하다 실수로 시작하지 않게).
    if (cfg) initFirebase(cfg).then(function () { renderAll(); });
    document.body.classList.add('is-admin');
    booted = true;
    // 새 버전 첫 진입: 업데이트 안내만 보여 준다(v1.6.1부터 우승 세레머니는 자동으로 띄우지 않는다).
    showUpdateNotes(false);
  }

  // 탭 구조: 확장은 TABS + index.html 탭 버튼 + TAB_RENDER 세 곳만 손대면 된다.
  var TABS = ['live', 'event', 'hall', 'history', 'suggest'];
  var TAB_RENDER = {
    live: function () { renderTimeline(rankedRows()); },
    event: renderEvent,
    hall: renderHall,
    history: renderHistory,
    suggest: renderSuggest
  };
  var currentTab = 'live';

  function switchTab(tab) {
    if (TABS.indexOf(tab) < 0) tab = 'live';
    currentTab = tab;
    $$('.tabbar .tab').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-tab') === tab); });
    $$('.tab-panel').forEach(function (p) { p.classList.toggle('active', p.id === 'tab-' + tab); });
    if (TAB_RENDER[tab]) TAB_RENDER[tab]();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindEvents() {
    // 탭
    $$('.tabbar .tab').forEach(function (btn) {
      btn.addEventListener('click', function () { switchTab(btn.getAttribute('data-tab')); });
    });

    // 전역 클릭
    document.addEventListener('click', function (e) {
      var closer = e.target.closest('[data-close]');
      if (closer) {
        var modal = closer.closest('.modal');
        if (modal) {
          if (modal.id === 'modalCeremony') closeCeremony(false);
          else if (modal.id === 'modalNews') { newsMark(false); closeModal('modalNews'); }
          else closeModal(modal.id);
        }
        return;
      }
      if (e.target.classList && e.target.classList.contains('modal')) {
        if (e.target.id === 'modalCeremony') { closeCeremony(false); return; }
        if (e.target.id === 'modalNews') { newsMark(false); closeModal('modalNews'); return; }
        if (e.target.classList.contains('ceremony') || e.target.classList.contains('zoom')) closeModal(e.target.id);
        else if (!e.target.closest('.modal-box')) closeModal(e.target.id);
        return;
      }
      // 기록 카드 ⋯ 메뉴: 자기 자신이 아니면 바깥 클릭으로 닫는다
      var dotsBtn = e.target.closest('[data-act="hmenu"]');
      if (!dotsBtn && !e.target.closest('.hc-menu')) {
        $$('.hc-menu').forEach(function (m) { m.hidden = true; });
        $$('.hc-dots').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
      }
      var el = e.target.closest('[data-act]');
      if (!el) return;
      var act = el.getAttribute('data-act');
      var id = el.getAttribute('data-m');
      if (act === 'focus') { setFocusName(el.getAttribute('data-name')); }
      else if (act === 'focusclear') { clearFocus(); }
      else if (act === 'qtoggle') { qToggle(el.getAttribute('data-kind'), el.getAttribute('data-q')); }
      else if (act === 'qstep') { qStep(el.getAttribute('data-kind'), el.getAttribute('data-q'), el.getAttribute('data-side'), Number(el.getAttribute('data-d')) || 0); }
      else if (act === 'qsave') { qSave(el.getAttribute('data-kind'), el.getAttribute('data-q')); }
      else if (act === 'openScore') { openScore(id, 'league'); }
      else if (act === 'goal') { goalTap(el.getAttribute('data-g'), el.getAttribute('data-side'), Number(el.getAttribute('data-d')) || 1, el.getAttribute('data-kind')); }
      else if (act === 'goaltoggle') { goalToggle(el.getAttribute('data-g'), el.getAttribute('data-kind')); }
      else if (act === 'goalend') { goalEnd(el.getAttribute('data-g'), el.getAttribute('data-kind')); }
      else if (act === 'addPlayer') { openAddPlayer(); }
      else if (act === 'dropPlayer') { openDropPlayer(); }
      else if (act === 'evord') { evMoveOrder(el.getAttribute('data-name'), Number(el.getAttribute('data-dir')) || 1); }
      else if (act === 'evaddord') { evAddMoveOrder(el.getAttribute('data-name'), Number(el.getAttribute('data-dir')) || 1); }
      else if (act === 'evAddToggle') {
        var ap = $('#evAddPanel');
        if (ap) {
          ap.hidden = !ap.hidden;
          if (!ap.hidden) { renderEvAdd(); try { ap.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) {} }
        }
      }
      else if (act === 'suggdel') { deleteSuggest(el.getAttribute('data-id')); }
      else if (act === 'openEventScore') { openScore(el.getAttribute('data-e'), 'event'); }
      else if (act === 'hmenu' || act === 'evhmenu') {
        var card = el.closest('.hcard');
        var menu = card ? card.querySelector('.hc-menu') : null;
        if (menu) {
          var willOpen = menu.hidden;
          $$('.hc-menu').forEach(function (m) { m.hidden = true; });
          $$('.hc-dots').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
          menu.hidden = !willOpen;
          el.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        }
      }
      else if (act === 'hdel') { deleteHistory(el.getAttribute('data-id')); }
      else if (act === 'evhdel') { deleteEventHistory(el.getAttribute('data-id')); }
      else if (act === 'finishLeague') finishLeague();
      else if (act === 'finishEvent') finishEvent();
      else if (act === 'finish22') finishEvent22();
      else if (act === 'evup') moveEvent(el.getAttribute('data-e'), -1);
      else if (act === 'evdown') moveEvent(el.getAttribute('data-e'), 1);
      else if (act === 'trashRestore') restoreTrash();
      else if (act === 'trashDismiss') dismissTrash();
      else if (act === 'up') moveMatch(id, -1);
      else if (act === 'down') moveMatch(id, 1);
      else if (act === 'zoom') {
        var m = matchById(el.getAttribute('data-src')) || eventById(el.getAttribute('data-src'));
        if (m && m.thumb) { $('#zoomImg').src = m.thumb; openModal('modalZoom'); }
      }
      else if (act === 'copy') copyResults();
      else if (act === 'awards') { startAwards(); }
      else if (act === 'awardsLocal') {
        var aid = el.getAttribute('data-id');
        var aL = null;
        (state.history || []).forEach(function (h) { if (h && h.id === aid) aL = h; });
        if (!aL && state.league && state.league.id === aid) aL = state.league;
        if (aL) replayAwards(migrateHistory(aL));
      }
      else if (act === 'reroll22') reroll22();
      else if (act === 'clear22') clearEvent22();
      else if (act === 'ceremony') {
        var rows = rankedRows();
        var champs = rows.filter(function (r) { return r.rank === 1; });
        showCeremony(champs, rows, allDone(state.league), { key: ceremonyKey(state.league, champs, allDone(state.league)), leagueId: state.league.id });
      }
      else if (act === 'hcer') {
        var hid2 = el.getAttribute('data-id');
        var hL = null;
        (state.history || []).forEach(function (h) { if (h && h.id === hid2) hL = h; });
        if (!hL && state.league && state.league.id === hid2) hL = state.league;
        if (hL) showCeremonyForLeague(migrateHistory(hL));
      }
      else if (act === 'hdet') {
        var card2 = el.closest('.hcard');
        var det = card2 ? card2.querySelector('.hc-det') : null;
        if (det) {
          det.open = !det.open;
          el.setAttribute('aria-expanded', det.open ? 'true' : 'false');
          if (det.open) det.scrollIntoView({ block: 'nearest' });
        }
      }
      else if (act === 'openEvent') openEventTab();
      else if (act === 'newLeague') openNewLeague({});
      else if (act === 'clearLeague') clearCurrentLeague();
      else if (act === 'eventBet') pickBet();
      else if (act === 'eventReroll') rerollEvent();
      else if (act === 'eventClear') clearEventMatch();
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
    if ($('#btnSaveStandings')) $('#btnSaveStandings').addEventListener('click', saveStandingsImage);
    if ($('#btnSaveBracket')) $('#btnSaveBracket').addEventListener('click', saveBracketImage);
    if ($('#btnUndoScore')) $('#btnUndoScore').addEventListener('click', undoScore);
    if ($('#rpUndo')) $('#rpUndo').addEventListener('click', undoScore);
    $('#btnNextLeague').addEventListener('click', startNextLeague);
    $('#btnNextLeagueNew').addEventListener('click', function () { openNewLeague({ keep: false, nextRound: true }); });
    $('#btnNewLeague').addEventListener('click', function () { openNewLeague({}); });
    $('#btnEventMatch').addEventListener('click', openEventTab);
    $('#btnCreateLeague').addEventListener('click', createLeagueFromDraft);
    if ($('#btnClearLeague')) $('#btnClearLeague').addEventListener('click', clearCurrentLeague);
    if ($('#btnFinishLeague')) $('#btnFinishLeague').addEventListener('click', finishLeague);
    // 기록 탭 — 리그 기록 / 친선경기 기록 전환
    var histSegEl = $('#histMode');
    if (histSegEl) histSegEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-histmode]');
      if (!b) return;
      histMode = b.getAttribute('data-histmode') === 'event' ? 'event' : 'league';
      renderHistoryPane();
    });

    // 진행 중 인원 추가 창 — 이름·늦게 합류·지금 경기 유지 여부
    var btnAddPlayerEl = $('#btnAddPlayer');
    if (btnAddPlayerEl) btnAddPlayerEl.addEventListener('click', openAddPlayer);
    var addChipsEl = $('#addPlayerChips');
    if (addChipsEl) addChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-addchip]');
      if (!b) return;
      $('#addPlayerName').value = b.getAttribute('data-addchip');
      renderAddPlayer();
    });
    var addNameEl = $('#addPlayerName');
    if (addNameEl) addNameEl.addEventListener('input', renderAddPlayer);
    var addLateEl = $('#addPlayerLate');
    if (addLateEl) addLateEl.addEventListener('change', renderAddPlayer);
    var addKeepEl = $('#addKeepMode');
    if (addKeepEl) addKeepEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-keep]');
      if (!b || b.disabled) return;
      addKeepNow = b.getAttribute('data-keep') === '1';
      setAddKeepModeUI();
      renderAddPlayer();
    });
    var btnAddGoEl = $('#btnAddPlayerGo');
    if (btnAddGoEl) btnAddGoEl.addEventListener('click', commitAddPlayer);
    // 인원 추가 창의 라운드 선택
    var addRoundEl = $('#addRoundMode');
    if (addRoundEl) addRoundEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-addrounds]');
      if (!b || b.disabled) return;
      addRounds = Number(b.getAttribute('data-addrounds')) === 2 ? 2 : 1;
      setAddRoundUI();
      renderAddPlayer();
    });
    // 라운드 조정
    var btnRoundEl = $('#btnRoundAdjust');
    if (btnRoundEl) btnRoundEl.addEventListener('click', openRoundAdjust);
    var roundPickEl = $('#roundPick');
    if (roundPickEl) roundPickEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pickrounds]');
      if (!b) return;
      roundTarget = Number(b.getAttribute('data-pickrounds')) === 2 ? 2 : 1;
      renderRoundAdjust();
    });
    var btnRoundGoEl = $('#btnRoundGo');
    if (btnRoundGoEl) btnRoundGoEl.addEventListener('click', commitRoundChange);
    // 인원 제외
    var btnDropEl = $('#btnDropPlayer');
    if (btnDropEl) btnDropEl.addEventListener('click', openDropPlayer);
    var dropChipsEl = $('#dropPlayerChips');
    if (dropChipsEl) dropChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-dropchip]');
      if (!b) return;
      dropPick = b.getAttribute('data-dropchip');
      renderDropPlayer();
    });
    var btnDropGoEl = $('#btnDropPlayerGo');
    if (btnDropGoEl) btnDropGoEl.addEventListener('click', commitDropPlayer);
    // 골 축하 애니메이션 켜기/끄기 (이 기기만)
    var goalFxChkEl = $('#goalFxChk');
    if (goalFxChkEl) goalFxChkEl.addEventListener('change', function () { setGoalFx(!!this.checked); });

    // 새 리그 창: 현재 멤버 유지 / 새로 고르기, 1라운드 / 2라운드
    var memberModeEl = $('#memberMode');
    if (memberModeEl) memberModeEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]');
      if (!b || b.disabled) return;
      selectMembers(b.getAttribute('data-mode'));
    });
    var roundModeEl = $('#roundMode');
    if (roundModeEl) roundModeEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-rounds]');
      if (!b || b.disabled) return;
      setDraftRounds(Number(b.getAttribute('data-rounds')));
    });

    // 친선경기 창
    var eventChipsEl = $('#eventChips');
    if (eventChipsEl) eventChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-evchip]');
      if (!b) return;
      toggleEventChip(b.getAttribute('data-evchip'));
    });
    var eventPickerEl = $('#eventCountPicker');
    if (eventPickerEl) eventPickerEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-count]');
      if (!b) return;
      eventCount = Math.max(1, Math.min(6, Number(b.getAttribute('data-count')) || 3));
      renderEventPicker();
    });
    var btnStartEventEl = $('#btnStartEvent');
    if (btnStartEventEl) btnStartEventEl.addEventListener('click', startEventMatch);

    // 짜는 방식(랜덤 / 고정 1인 로테이션)
    var evBuildEl = $('#evBuildMode');
    if (evBuildEl) evBuildEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-evbuild]');
      if (!b) return;
      evBuild = b.getAttribute('data-evbuild') === 'rotate' ? 'rotate' : 'random';
      renderEvBuild();
    });
    var evFixedEl = $('#evFixedSel');
    if (evFixedEl) evFixedEl.addEventListener('change', function () { evFixed = this.value; renderEvBuild(); });

    // 친선경기 중 인원 추가
    var evAddChipsEl = $('#evAddChips');
    if (evAddChipsEl) evAddChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-evaddchip]');
      if (!b) return;
      evAddName = b.getAttribute('data-evaddchip');
      if ($('#evAddName')) $('#evAddName').value = evAddName;
      renderEvAdd();
    });
    var evAddNameEl = $('#evAddName');
    if (evAddNameEl) evAddNameEl.addEventListener('input', function () { if (evAddName) { evAddName = ''; renderEvAdd(); } });
    var btnEvAddGoEl = $('#btnEvAddGo');
    if (btnEvAddGoEl) btnEvAddGoEl.addEventListener('click', commitEvAddPlayer);

    // 건의사항 게시판
    var btnSuggAddEl = $('#btnSuggAdd');
    if (btnSuggAddEl) btnSuggAddEl.addEventListener('click', addSuggest);
    var suggTextEl = $('#suggText');
    if (suggTextEl) suggTextEl.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addSuggest(); }
    });

    // 친선 방식 1:1 / 2:2 팀전
    var evModeEl = $('#evMode');
    if (evModeEl) evModeEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-evmode]');
      if (!b) return;
      setEvMode(b.getAttribute('data-evmode'));
    });
    var ev22ChipsEl = $('#ev22Chips');
    if (ev22ChipsEl) ev22ChipsEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-ev22chip]');
      if (!b) return;
      toggleEv22Chip(b.getAttribute('data-ev22chip'));
    });
    var btnStart22El = $('#btnStart22');
    if (btnStart22El) btnStart22El.addEventListener('click', startEvent22);

    // 🏆 시상식 오버레이 — 닫기/다시보기 (배경을 눌러도 닫힙니다)
    var awCloseEl = $('#awClose');
    if (awCloseEl) awCloseEl.addEventListener('click', function () { closeAwards(true); });
    var awReplayEl = $('#awReplay');
    // v1.6.2 — 기록 탭에서 연 과거 리그 시상식을 다시보기해도 그 리그를 유지한다(현재 리그로 바뀌던 문제).
    if (awReplayEl) awReplayEl.addEventListener('click', function () { replayAwards((awParty && leagueForParty(awParty)) || state.league); });
    var awVeilEl = $('#awardsVeil');
    if (awVeilEl) awVeilEl.addEventListener('click', function (e) {
      if (e.target === awVeilEl) closeAwards(true);
    });

    // 설정 → 선수·팀 관리 (아이디·팀 즉시 저장 → Firebase 동기화)
    var paEl = $('#playerAdmin');
    if (paEl) {
      paEl.addEventListener('change', function (e) {
        var t = e.target;
        var nickFor = t.getAttribute('data-pa-nick');
        if (nickFor) { saveProfile(nickFor, { nick: t.value.trim() }); return; }
        var teamFor = t.getAttribute('data-pa-team');
        if (teamFor) saveProfile(teamFor, { team: t.value });
      });
      paEl.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pa-swap]');
        if (b) { swapProfile(b.getAttribute('data-pa-swap')); return; }
        var pick = e.target.closest('[data-pa-team-pick]');
        if (pick) { saveProfile(pick.getAttribute('data-pa-team-pick'), { team: pick.getAttribute('data-team') }); }
      });
    }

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
      $('#newName').value = autoName(d, nextRoundFor(d));
    });

    // 카드 안 빠른 입력: 숫자를 직접 키보드로 고칠 때
    document.addEventListener('input', function (e) {
      var t = e.target;
      if (t && t.classList && t.classList.contains('qs-num')) qTyped(t);
    });
    // 숫자칸을 벗어날 때 값이 0~99 밖이거나 글자가 섞였으면 정리해서 다시 보여 준다
    document.addEventListener('focusout', function (e) {
      var t = e.target;
      if (!t || !t.classList || !t.classList.contains('qs-num')) return;
      var kind = t.getAttribute('data-kind') === 'event' ? 'event' : 'league';
      var m = resolveMatch(t.getAttribute('data-q'), kind);
      if (!m) return;
      var d = qDraft(kind, m.id, m);
      t.value = d[t.getAttribute('data-side')];
    }, true);

    // 점수 모달 (리그 경기 · 친선경기 공통)
    $('#scoreMatchSelect').addEventListener('change', function () { openScore(this.value, scoreState.kind); });
    $$('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () {
        var s = b.getAttribute('data-step');
        adjustScore(s.charAt(0), s.indexOf('+') >= 0 ? 1 : -1);
      });
    });
    $('#btnSwapTeams').addEventListener('click', swapTeams);
    $('#btnConfirmScore').addEventListener('click', confirmScore);
    $('#btnClearScore').addEventListener('click', function () { clearScore(scoreState.matchId, scoreState.kind); });
    $('#btnOcr').addEventListener('click', runOcr);
    $('#btnSaveThumb').addEventListener('click', function () {
      var m = resolveMatch(scoreState.matchId, scoreState.kind);
      if (!m || !pendingCapture) { toast('저장할 스크린샷이 없습니다'); return; }
      resizeImage(pendingCapture, 520, 0.62).then(function (thumb) {
        m.thumb = thumb;
        pushMatchLog(m, '썸네일 저장');
        persist(); renderAll(); renderMatchLog(m);
        toast('썸네일을 저장했습니다');
      });
    });

    // 캡처: 클릭으로는 파일 탐색기를 열지 않는다(Ctrl+V 붙여넣기 전용, 드래그앤드로프는 유지)
    var zone = $('#captureZone');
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
    $('#btnCeremonyClose').addEventListener('click', function () { closeCeremony(false); });
    if ($('#btnCeremonyNever')) $('#btnCeremonyNever').addEventListener('click', function () { closeCeremony(true); });
    // 업데이트 안내: 닫거나 '이 버전 다시 보지 않기' → 그 버전에서는 자동으로 안 뜨고, 버전 표기·버전 안내 버튼으로는 언제든 다시 열린다.
    if ($('#btnNewsClose')) $('#btnNewsClose').addEventListener('click', function () { newsMark(false); closeModal('modalNews'); });
    if ($('#btnNewsNever')) $('#btnNewsNever').addEventListener('click', function () { newsMark(true); closeModal('modalNews'); });
    if ($('#verChip')) {
      $('#verChip').addEventListener('click', function () { showUpdateNotes(true); });
      $('#verChip').addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); showUpdateNotes(true); } });
    }
    if ($('#btnNewsOpen')) $('#btnNewsOpen').addEventListener('click', function () { showUpdateNotes(true); });
    if ($('#btnNewsOpen2')) $('#btnNewsOpen2').addEventListener('click', function () { showUpdateNotes(true); });

    // 전당 월 이동
    $('#hallPrev').addEventListener('click', function () { shiftMonth(-1); });
    $('#hallNext').addEventListener('click', function () { shiftMonth(1); });
    if ($('#h2hA')) $('#h2hA').addEventListener('change', function () { h2hA = this.value; renderH2H(); });
    if ($('#h2hB')) $('#h2hB').addEventListener('change', function () { h2hB = this.value; renderH2H(); });
    $$('[data-h2h-range]').forEach(function (btn) {
      btn.addEventListener('click', function () { h2hRange = btn.getAttribute('data-h2h-range') === 'all' ? 'all' : 'month'; renderH2H(); });
    });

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
    get loading() { return awaitingSync; },
    get initialSyncDone() { return !awaitingSync; },
    get tab() { return currentTab; },
    get event() { return state && state.event; },
    get rounds() { return state && state.league ? state.league.rounds : null; },
    get liveBadge() { var el = $('#tabLiveBadge'); return !!(el && !el.hidden); },
    buildResultText: buildResultText,
    get focus() { return focusPlayer; },
    get undo() { return undoStack.slice(); },
    get goalFxOpen() { var el = $('#goalFx'); return !!(el && el.classList.contains('show')); },
    get goalFxOn() { return goalFxOn(); },
    get live() { return (state.league.matches || []).filter(function (m) { return !!m.live; }).map(function (m) { return { id: m.id, no: m.no, a: m.live.a, b: m.live.b, goal: (m.goal && m.goal.n) || 0 }; }); },
    goalTap: goalTap,
    goalEnd: goalEnd,
    addPlayer: commitAddPlayer,
    openAddPlayer: openAddPlayer,
    openRoundAdjust: openRoundAdjust,
    roundPreviewOf: roundPreviewOf,
    commitRoundChange: commitRoundChange,
    setRoundTarget: function (n) { roundTarget = n === 2 ? 2 : 1; renderRoundAdjust(); },
    openDropPlayer: openDropPlayer,
    setDropPick: function (id) { dropPick = id; renderDropPlayer(); },
    commitDropPlayer: commitDropPlayer,
    eventTable: function () { return eventTable(state.event); },
    eventAllDone: function () { return eventAllDone(state.event); },
    evAddPlayer: commitEvAddPlayer,
    setEvBuild: function (m) { evBuild = m === 'rotate' ? 'rotate' : 'random'; renderEvBuild(); },
    suggestAdd: addSuggest,
    setGoalFx: setGoalFx,
    setFocus: setFocusName,
    undoScore: undoScore,
    commitScore: commitScore,
    qSave: qSave,
    rankedRows: rankedRows,
    switchTab: switchTab,
    deleteHistory: deleteHistory,
    theme: currentTheme,
    get fbCfg() { return getFbCfg(); },
    get usingDefaultFb() { return !storedFbCfg() && !fbOff(); },
    moveEvent: moveEvent,
    restoreTrash: restoreTrash,
    clearCurrentLeague: clearCurrentLeague,
    clearEventMatch: clearEventMatch,
    nextRoundFor: nextRoundFor,
    version: APP_VERSION
  };
})();
