/* 대금 명인 라운지 */
(function () {
  const LEVELS = {
    '전체': {
      desc: '460곡 전체에서 조표와 박자를 골라 봅니다. 초급 120 · 중급 220 · 고급 120. 조표와 박자를 함께 걸러도 되고, 하나만 골라도 됩니다.',
      hint: '찾고 싶은 조표·박자부터 고르기'
    },
    '초급': {
      desc: '120곡. 온음표·2분음표(1번)에서 시작해 8분음표·8분쉼표, 엇박, 모르덴트와 앞꾸밈음, 점8분+16분, 박자 전환, 저취·역취 도약, 5/8·7/8 변박과 조바꿈까지. 1~50은 음표 하나에서 시작하는 기초, 51~120은 박자 전환과 복합박·조바꿈. 조표는 B♭ 42 · E♭ 27 · A♭ 20 · D♭ 12 · F 10 · C 7 · G 2. 음역은 E♭4~G5 둘레에서 시작해 21번부터 역취 입구(C6), 41번부터 E♭6까지 넓어집니다. 역취(시♭·도·레·미♭) 프레이즈는 1~20번에는 없고, 21번부터 한 구간(3마디), 41번부터 두 구간으로 나옵니다. 초급 역취 구간은 순차 진행만 씁니다.',
      hint: '느리게, 소리보다 눈이 먼저'
    },
    '중급': {
      desc: '220곡. 5/8·7/8 변박과 조바꿈·16분 위에, 2026-12-02에 새로 쓴 100곡(느린 4/4·중모리·굿거리·세마치·자진모리·휘모리·변박·옥타브·5연음·혼합)이 난이도 자리에 12곡마다 10곡씩 들어갑니다. 새 곡은 프레이즈 끝에 쉼으로 숨을 고르고, 긴 음에 시김새를 얹고, 저취·역취를 실제로 지나갑니다. 모든 중급 곡은 역취(시·도·레·미♭) 프레이즈를 한두 구간 지나며, 곡마다 역취 음이 8개 이상입니다. 장식음은 표3의 9종 가운데 1~7종, 악상기호는 숨표·격음표(c)·sf·스타카토·페르마타가 붙습니다. 조표는 B♭ 63 · E♭ 44 · A♭ 34 · F 26 · D♭ 23 · C 22 · G 6 · D 2.',
      hint: '박이 바뀌는 지점과 5연음의 자리를 미리 표시하며'
    },
    '고급': {
      desc: '120곡. 341~350은 세 박자를 오가며 조바꿈·전 음역을 지나는 5연음 실전 10곡, 351~460은 5/8·7/8·12/8 변박, 한 옥타브 위 역취 시퀀스, 조바꿈, 5·6·7연음과 32분, 트릴·subito p·sf, 전 음역 B♭3~F6. 역취(시·도·레·미♭) 프레이즈를 둘~세 구간 두어 곡마다 역취가 20% 안팎입니다. 장식음은 표3의 9종을 모두 쓰고(S 강조 포함), 숨표·격음표(c)·혀치기(tounguing)까지 붙습니다. 연음은 한 음이 110ms보다 짧지 않게 다듬었습니다.',
      hint: '덩어리로 보고, 자리 이동을 예상하며'
    }
  };

  const ROADMAP = [
    {
      part: '1부', title: '초급', sub: '1~120 · 한 마디씩 눈으로 읽는 힘 · 120곡',
      blocks: [
        { range: '1~10', head: '음표 하나에서 시작', text: '온음표·2분음표 → 점2분음표·4분음표 → 4분쉼표 → 8분음표와 슬러. 4/4·3/4·6/8·12/8. 조표는 모두 B♭(♭2). 음역 E♭4~G5 둘레 — 아직 역취 없음.', done: true },
        { range: '11~20', head: '8분음표의 확장', text: '8분음표 두 개·네 개 잇기, 8분쉼표, 3/4·6/8·2/4·12/8의 8분음표 흐름, 마디를 넘는 붙임줄. 음역 E♭4~A♭5. 14번에서 E♭(♭3).', done: true },
        { range: '21~30', head: '엇박과 꾸밈표', text: '4분쉼표로 만드는 엇박, 8분음표 연속, 긴 음의 모르덴트와 한 음 앞꾸밈음. 21번에서 첫 역취 프레이즈(B♭5~C6, 3마디, 순차 진행). 조표 E♭·B♭.', done: true },
        { range: '31~40', head: '점8분+16분', text: '긴 음과 짧은 음의 대비, 점8분음표+16분음표 짝. 35번에서 A♭(♭4) 첫 만남, 역취는 D6까지 4마디, 음역이 C4~D6까지 넓어진다.', done: true },
        { range: '41~50', head: '기초 종합', text: '한 곡에 한 번 박자 바뀜(3/4→6/8·4/4→3/4·2/4→4/4), 43번 D♭(♭5), 49번 F(♭1), 역취 E♭6까지 두 구간, 엇박과 점8분을 모은 마무리.', done: true },
        { range: '51~70', head: '박자 전환과 저취·역취', text: '4/4·3/4·2/4·6/8·9/8·12/8을 곡당 3~4구간으로 넓게 오가며 박자 전환을 처음 만난다. 저취 B♭3·D4와 역취 E♭6를 도약으로 오가고 시퀀스를 넣는다. 조표는 B♭·E♭·F·A♭·C·D♭.', done: true },
        { range: '71~90', head: '점8분과 복합박', text: '점8분+16분, 12/8와 6/8 오가기, 16분 연속, 한 곡 두 번의 조바꿈, 3/4와 2/4의 대비. 89번에서 G(♯1) 첫 등장.', done: true },
        { range: '91~110', head: '넓은 도약과 변박 첫 등장', text: '빠른 템포(♩=100~104), 5/8·7/8 첫 등장, 5/8의 3+2·2+3 묶음 변화, 복합박 세 가지 엮기. 곡당 3.0~3.2구간.', done: true },
        { range: '111~120', head: '조바꿈·셋잇단·변박의 결', text: '조바꿈 두 번, 4/4의 셋잇단, 5/8와 7/8의 교차, 3/4·2/4 오가기, 12/8의 조바꿈. 117번에서 D(♯2) 첫 등장. 여기까지가 초급 120곡.', done: true }
      ]
    },
    {
      part: '2부', title: '중급', sub: '121~340 · 실전 대금 어법으로 쓴 신곡 100곡 + 기존 중급 120곡 · 220곡',
      blocks: [
        { range: '121~142', head: '변박의 결 + 느린 4/4의 숨', text: '5/8의 흐름·7/8의 셈이 이어지는 사이에 신곡 10곡(133~142)이 들어간다. 긴 숨·점2분음표·쉼표 뒤의 첫 음, 저취 B♭3에서 올라오기.', done: true },
        { range: '143~164', head: '5연음 자리 + 중모리 12/8', text: '기존 중급의 4/4 두 박·6/8·12/8 5연음과, 신곡 중모리 10곡(155~164). ♩.=60~72, 점4분으로 걷고 프레이즈 끝에 쉰다.', done: true },
        { range: '165~186', head: '6/8 5연음 + 굿거리', text: '6/8·12/8 5연음과 부점이 이어지고, 신곡 굿거리·9/8 10곡(177~186). 두 박·세 박의 셋잇단 결, 당김음과 쉼표.', done: true },
        { range: '187~208', head: '자진모리 5연음 + 세마치·덧배기', text: '12/8 자진모리 5연음 뒤에 신곡 세마치 3/4·덧배기 2/4 10곡(199~208). 점8분+16분, 박자 바뀜, 당김.', done: true },
        { range: '209~230', head: '빠른 자진모리 + 부점 자진모리', text: '♩.=104~112 자진모리와 신곡 자진모리 10곡(221~230). 3+3+3+3, 부점·당김·한 박 5연음, 저취와 역취를 지난다.', done: true },
        { range: '231~252', head: '중급 종합 + 휘모리', text: '기존 중급 종합 열 곡에 이어 신곡 휘모리 4/4 10곡(243~252). ♩=112~128의 16분, 엇박 쉼표, 진양으로 템포가 바뀌는 곡도 있다.', done: true },
        { range: '253~274', head: '5/8·7/8 변박 + 변박 신곡', text: '변박과 조바꿈이 잦은 구간에 신곡 5/8·7/8 10곡(265~274). 3+2·3+2+2의 셈을 귀로 잡고 손으로 옮긴다.', done: true },
        { range: '275~296', head: '32분 패시지 + 옥타브·역취', text: '32분 패시지가 끝나고 신곡 옥타브 10곡(287~296). 같은 윤곽을 한 옥타브 위로, 저취에서 역취까지.', done: true },
        { range: '297~318', head: '역취 시퀀스 + 5연음 실전', text: '한 옥타브 위 역취 시퀀스 뒤에 신곡 5연음 10곡(309~318). 한 박과 두 박 5연음, 4/4와 12/8을 한 곡에서.', done: true },
        { range: '319~340', head: '중급 종합 + 혼합 변박 마무리', text: '중급을 마무리하는 신곡 혼합 변박 10곡(331~340). 4/4·3/4·12/8·6/8·5/8·7/8·9/8을 한 곡에 모으고 전 음역을 지난다. 340번에서 중급이 끝난다.', done: true }
      ]
    },
    {
      part: '3부', title: '고급', sub: '341~460 · 처음 보는 악보를 즉시 통과하는 힘 · 120곡',
      blocks: [
        { range: '341~350', head: '5연음 실전', text: '세 박자를 오가며 조바꿈과 전 음역(B♭3~F6)을 지나는 5연음 실전 10곡. sf와 빠른 템포. 350번에서 5연음이 끝난다.', done: true },
        { range: '351~370', head: '변박과 옥타브 시퀀스', text: '5/8·7/8 변박, 박자 전환이 가장 잦은 구간(곡당 4.8구간), 트릴·subito p·sf, 한 옥타브 위 역취 시퀀스.', done: true },
        { range: '371~390', head: '조표 확장과 변박 위 연음', text: 'D♭·G·D의 겹변박, 5/8 변박 위의 연음과 32분, 한 곡 두 번 조바꿈, 역취 F6까지 오르는 곡.', done: true },
        { range: '391~410', head: '실전 초견', text: '네 가지 박자를 한 곡에, G(♯1)·D(♯2) 조표, 저취 B♭3에서 역취 F6까지 전 음역.', done: true },
        { range: '411~430', head: '역취 시퀀스와 조바꿈', text: '한 옥타브 위 역취 시퀀스, 곡 중 조바꿈, 5·6연음, 32분 패시지가 겹친다. 420번 실전의 문턱, 430번 옥타브의 끝.', done: true },
        { range: '431~460', head: '최상급 초견', text: '창작악단 초견 수준. 네~여섯 가지 박자, 5·6·7연음과 32분, 잦은 subito p·sf, 전 음역. 460번으로 끝난다.', done: true }
      ]
    }
  ];

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  /* 조표·박자 필터: 실제 460곡에 있는 값만 순서대로 늘어놓는다 */
  const KEY_ORDER = ['B♭', 'E♭', 'F', 'A♭', 'C', 'D♭', 'G', 'D'];
  const METER_ORDER = ['4/4', '3/4', '2/4', '6/8', '9/8', '12/8', '5/8', '7/8'];
  const METER_FEATURES = [['변박', '변박'], ['조바꿈', '조바꿈']];

  const state = {
    level: '초급',
    filters: { key: '전체', meter: '전체' },
    reviewOnly: false,            // 초견연습 탭 ★ 다시 보기만 보기
    src: 'main',                 // 지금 악보 모달이 보여 주는 목록 (main | practice)
    pKind: 'all',                // all · real · mock
    pType: 'all',                // all · eb · rhythm · byeon · comp
    pStars: 'all',               // all · 1-2 · 3 · 4 · 5
    pReview: false,              // ★ 다시 보기 곡만 보기
    practice: [],
    list: [],
    index: 0,
    zoom: 1,
    fitW: 0,
    fs: false,
    fsNative: false,
    fsExitAt: 0,
    dragging: false
  };

  const pieces = (window.PIECES || []).slice().sort((a, b) => a.no - b.no);
  const PRACTICE = (window.PRACTICE && window.PRACTICE.items) || [];
  const PR_META = (window.PRACTICE && window.PRACTICE.meta) || { total: PRACTICE.length, eb: 0, stages: [] };

  /* ---------------- 연습 진도 (localStorage) ----------------
     done · star · assess — 곡 번호를 열쇠로 오늘 날짜(YYYY-MM-DD)를 적어 둔다.
     assessHistory — 자가진단을 누를 때마다 {no, date, result, tag, key} 를 쌓는다.
     서버가 없으므로 이 브라우저(기기)에만 남고, JSON 으로 내보내고 가져올 수 있다. */
  const PROG_KEY = 'dg_prog_v2';
  const PROG = (function () {
    const empty = () => ({ done: {}, star: {}, assess: {}, starAuto: {}, assessHistory: [] });
    try {
      const v = JSON.parse(localStorage.getItem(PROG_KEY));
      if (!v || typeof v !== 'object' || Array.isArray(v)) return empty();
      const out = empty();
      ['done', 'star', 'assess', 'starAuto'].forEach((k) => {
        if (v[k] && typeof v[k] === 'object' && !Array.isArray(v[k])) out[k] = v[k];
      });
      if (Array.isArray(v.assessHistory)) {
        out.assessHistory = v.assessHistory
          .filter((x) => x && typeof x === 'object' && x.no && x.date && x.result)
          .slice(-800);
      }
      return out;
    } catch (e) { /* 처음이거나 저장이 막힌 브라우저 */ }
    return empty();
  })();

  function saveProg() {
    try { localStorage.setItem(PROG_KEY, JSON.stringify(PROG)); } catch (e) { /* 사생활 보호 모드 등 */ }
  }

  function todayStr(d) {
    const t = d || new Date();
    return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
  }

  function isDone(no) { return !!PROG.done[no]; }
  function isStar(no) { return !!PROG.star[no]; }

  function progStats(list) {
    const today = todayStr();
    let done = 0, star = 0, todayDone = 0;
    list.forEach((p) => {
      const d = PROG.done[p.no];
      if (d) { done++; if (d === today) todayDone++; }
      if (PROG.star[p.no]) star++;
    });
    return { done, star, today: todayDone, total: list.length };
  }

  function progHTML(list) {
    const s = progStats(list);
    const pct = s.total ? (s.done / s.total) * 100 : 0;
    return '<div class="prog-head">'
      + '<span class="pg-title">연습 진도</span>'
      + `<span class="pg-nums">오늘 <b>${s.today}</b>곡 · 완료 <b>${s.done}</b>/${s.total} · 복습 <b>${s.star}</b></span>`
      + '</div>'
      + `<div class="pg-track"><i style="width:${pct.toFixed(1)}%"></i></div>`
      + `<div class="pg-sub">${s.done
        ? `${s.done}곡 완료 (${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%) · ${s.star ? '★ 다시 볼 곡 ' + s.star + '곡' : '복습 표시 없음'} · 아직 ${s.total - s.done}곡`
        : '✓ 완료를 누르면 이 기기에 진도가 쌓입니다'}</div>`;
  }

  function renderProg(id, list) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = progHTML(list);
  }

  function setMark(kind, no, on) {
    if (on) PROG[kind][no] = todayStr();
    else delete PROG[kind][no];
    saveProg();
    refreshMarks(no);
  }

  function toggleMark(kind, no) {
    const key = kind === 'star' ? 'star' : 'done';
    setMark(key, no, !PROG[key][no]);
    return !!PROG[key][no];
  }

  // 카드·모달 두 곳의 같은 곡 버튼과 진행 바를 한 번에 맞춘다.
  function refreshMarks(no) {
    const d = isDone(no), s = isStar(no);
    $$(`[data-mark="done"][data-no="${no}"]`).forEach((b) => {
      b.classList.toggle('on', d); b.setAttribute('aria-pressed', d ? 'true' : 'false');
    });
    $$(`[data-mark="star"][data-no="${no}"]`).forEach((b) => {
      b.classList.toggle('on', s); b.setAttribute('aria-pressed', s ? 'true' : 'false');
    });
    $$(`.card[data-no="${no}"]`).forEach((c) => c.classList.toggle('is-done', d));
    renderProg('progScores', pieces);
    renderProg('progPractice', PRACTICE);
    if (document.body.dataset.view === 'scores') renderChips();
    updatePracticeChipCounts();
    if (state.marksPiece === no) syncModalMarks(no);
  }

  // ★ 다시 보기 토글 때 실전·모의고사 탭의 복습 필터 숫자도 바로 맞춘다
  function updatePracticeChipCounts() {
    const box = $('#pReviewChips .mp-chip i');
    if (!box) return;
    const base = PRACTICE.filter((p) =>
      (state.pKind === 'all' || p.kind === state.pKind)
      && (state.pType === 'all' || p.cats.indexOf(state.pType) >= 0)
      && (state.pStars === 'all' || p.band === state.pStars));
    box.textContent = String(base.filter((p) => isStar(p.no)).length);
  }

  function syncModalMarks(no) {
    const d = isDone(no), s = isStar(no);
    $$('#mMarks [data-mark]').forEach((b) => {
      const on = b.dataset.mark === 'done' ? d : s;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  // '전체'는 난이도 순서(초급 → 중급 → 고급)로 보여 준다. 2026-12-02 460곡
  // 재편성으로 번호 자체가 난이도 순서가 되어 번호 정렬만으로도 같아지지만,
  // 난이도 이름을 먼저 보는 편이 뜻이 분명해 그대로 둔다.
  const LEVEL_RANK = { '초급': 0, '중급': 1, '고급': 2 };

  function levelPieces(level) {
    if (level === '전체') {
      return pieces.slice().sort((a, b) =>
        (LEVEL_RANK[a.level] - LEVEL_RANK[b.level]) || (a.no - b.no));
    }
    return pieces.filter(p => p.level === level);
  }

  /* ---- 필터 ---- */
  function matchFilter(p, group, value) {
    if (!value || value === '전체') return true;
    if (group === 'key') return p.key === value;
    if (value === '변박') return new Set(p.meters).size > 1;
    if (value === '조바꿈') return !!p.mod;
    return p.meters.indexOf(value) >= 0;
  }

  // ignore: 그 그룹의 선택은 빼고 세기 (칩마다 '고르면 몇 곡인지' 보여 주려고)
  function passes(p, ignore) {
    if (state.level !== '전체' && p.level !== state.level) return false;
    if (state.reviewOnly && !isStar(p.no)) return false;
    if (ignore !== 'key' && !matchFilter(p, 'key', state.filters.key)) return false;
    if (ignore !== 'meter' && !matchFilter(p, 'meter', state.filters.meter)) return false;
    return true;
  }

  function filteredPieces() {
    return pieces.filter(p => passes(p, null));
  }

  function chipHTML(group, value, label, count) {
    const on = state.filters[group] === value;
    return `<button type="button" class="chip${on ? ' is-active' : ''}${count ? '' : ' is-empty'}"`
      + ` data-group="${group}" data-value="${value}" aria-pressed="${on}">${label}<i>${count}</i></button>`;
  }

  function renderChips() {
    const keyBase = pieces.filter(p => passes(p, 'key'));
    const meterBase = pieces.filter(p => passes(p, 'meter'));
    const keyChips = [chipHTML('key', '전체', '전체', keyBase.length)]
      .concat(KEY_ORDER.map(k => chipHTML('key', k, k, keyBase.filter(p => p.key === k).length)));
    const meterChips = [chipHTML('meter', '전체', '전체', meterBase.length)]
      .concat(METER_ORDER.map(m => chipHTML('meter', m, m, meterBase.filter(p => matchFilter(p, 'meter', m)).length)))
      .concat(METER_FEATURES.map(([v, label]) => chipHTML('meter', v, label, meterBase.filter(p => matchFilter(p, 'meter', v)).length)));
    $('#keyChips').innerHTML = keyChips.join('');
    $('#meterChips').innerHTML = meterChips.join('');

    const labels = [state.level];
    if (state.filters.key !== '전체') labels.push(state.filters.key);
    if (state.filters.meter !== '전체') labels.push(state.filters.meter);
    if (state.reviewOnly) labels.push('★ 다시 볼 곡');
    $('#filterCount').innerHTML =
      `${labels.join(' · ')} · <b>${state.list.length}</b>곡`
      + `<span class="f-of"> / 전체 ${pieces.length}곡</span>`;
    const total = levelPieces(state.level).length;
    $('#levelCount').textContent = state.list.length === total
      ? `${total}곡` : `${state.list.length} / ${total}곡`;
    const rev = $('#fReview');
    if (rev) {
      const n = pieces.filter(p => (state.level === '전체' || p.level === state.level)
        && matchFilter(p, 'key', state.filters.key)
        && matchFilter(p, 'meter', state.filters.meter) && isStar(p.no)).length;
      rev.classList.toggle('is-active', state.reviewOnly);
      rev.setAttribute('aria-pressed', state.reviewOnly ? 'true' : 'false');
      const num = rev.querySelector('i');
      if (num) num.textContent = String(n);
    }
  }

  function resetFilters() {
    state.filters.key = '전체';
    state.filters.meter = '전체';
    state.reviewOnly = false;
    render();
  }

  function meterText(p) {
    return p.meters.join(' → ');
  }

  function starGlyph(stars) {
    const full = Math.floor(stars);
    const half = stars - full >= 0.5;
    return '★'.repeat(full) + (half ? '☆' : '') + '☆'.repeat(Math.max(0, 5 - full - (half ? 1 : 0)));
  }

  function tempoText(p) {
    const t = p.tempos || [];
    if (!t.length) return '';
    // 8분의 8 박자(6/8·9/8·12/8·5/8·7/8)는 점4분음표가 한 박 — ♩. 로 적는다
    const beat = p.meters.every(m => /\/8$/.test(m)) ? '♩.' : '♩';
    // 곡 중 템포가 바뀌면 첫 템포만 보여 주지 말고 전부 적는다 (예: ♩ = 80 → 63 → 84 → 72)
    return beat + ' = ' + t.join(' → ');
  }

  /* ---------------- render ---------------- */
  function render() {
    const lv = LEVELS[state.level] || LEVELS['전체'];
    $('#levelTitle').textContent = state.level;
    $('#levelDesc').textContent = lv.desc;
    state.list = filteredPieces();

    const grid = $('#grid');
    if (!state.list.length) {
      grid.innerHTML = `<div class="empty">
        <b>${state.reviewOnly ? '★ 다시 보기로 표시한 곡이 없습니다' : '조건에 맞는 곡이 없습니다'}</b>
        <p>${state.reviewOnly
          ? '곡 카드나 악보 화면 위의 ★ 다시 보기를 누르면 여기에 모입니다.'
          : `${state.level}에는 지금 고른 ${[state.filters.key, state.filters.meter].filter(v => v !== '전체').join(' · ') || '조건'} 곡이 없습니다. 다른 조표·박자를 고르거나 난이도를 ‘전체’로 바꿔 보세요.`}</p>
        <div class="empty-acts">
          ${state.reviewOnly ? '<button class="btn" type="button" id="emptyReview">전체 곡 보기</button>' : ''}
          <button class="btn${state.reviewOnly ? ' ghost' : ''}" type="button" id="emptyAll">전체에서 찾기</button>
          <button class="btn ghost" type="button" id="emptyReset">필터 초기화</button>
        </div>
      </div>`;
      const all = $('#emptyAll'); if (all) all.addEventListener('click', () => {
        state.level = '전체';
        $$('.tab').forEach(t => t.classList.toggle('is-active', t.dataset.level === '전체'));
        render(); syncExamNote();
      });
      const rs = $('#emptyReset'); if (rs) rs.addEventListener('click', resetFilters);
      const rv = $('#emptyReview'); if (rv) rv.addEventListener('click', () => { state.reviewOnly = false; render(); });
      renderChips();
      return;
    }
    grid.innerHTML = state.list.map((p, i) => `
      <article class="card${isDone(p.no) ? ' is-done' : ''}" data-i="${i}" data-no="${p.no}">
        <div class="card-body top">
          <div class="card-head">
            <div class="no">${p.no}</div>
            <div class="card-title">${p.title}</div>
          </div>
        </div>
        <button class="thumb" data-open="${i}" aria-label="${p.no}번 ${p.title} 악보 보기">
          <img src="${p.thumb}" alt="" loading="lazy" decoding="async">
          <span class="zoomhint">눌러서 크게 보기</span>
        </button>
        <div class="card-body">
          <div class="badges">
            <span class="badge key">${p.key}</span>
            <span class="badge meter">${meterText(p)}</span>
            <span class="badge">${tempoText(p)}</span>
          </div>
          ${marksHTML(p.no)}
          <div class="card-actions">
            <button class="btn" data-open="${i}">악보 보기</button>
            <a class="btn ghost" href="${p.pdf}" target="_blank" rel="noopener">PDF</a>
          </div>
        </div>
      </article>`).join('');

    $$('[data-open]', grid).forEach(btn => {
      btn.addEventListener('click', () => openModal(Number(btn.dataset.open), 'main'));
    });
    renderChips();
    renderProg('progScores', pieces);
  }

  /* 카드마다 붙는 ✓ 완료 / ★ 다시 보기 */
  function marksHTML(no) {
    const d = isDone(no), s = isStar(no);
    return '<div class="marks">'
      + `<button type="button" class="mark done${d ? ' on' : ''}" data-mark="done" data-no="${no}" aria-pressed="${d}">✓ 완료</button>`
      + `<button type="button" class="mark star${s ? ' on' : ''}" data-mark="star" data-no="${no}" aria-pressed="${s}">★ 다시 보기</button>`
      + '</div>';
  }

  function renderRoadmap() {
    $('#roadmap').innerHTML = ROADMAP.map(part => `
      <div class="part">
        <h3>${part.part} · ${part.title}</h3>
        <p class="part-sub">${part.sub}</p>
        ${part.blocks.map(b => `
          <div class="block ${b.done ? 'done' : ''}">
            <div class="blk-head">
              <b>${b.head}</b>
              <span class="range">${b.range}</span>
            </div>
            <p>${b.text} ${b.done
              ? '<span class="status done">공개</span>'
              : '<span class="status soon">준비 중</span>'}</p>
          </div>`).join('')}
      </div>`).join('');
  }

  /* ---------------- modal ---------------- */
  const modal = $('#modal');
  const stage = $('#stage');
  const img = $('#mImg');

  function currentList() {
    if (state.src === 'practice') return state.practice;
    return state.list;
  }

  function codeOf(p) { return p.code || String(p.no); }

  function keyLabel(p) {
    if (p.fifths == null) return p.key || '';
    const n = p.fifths < 0 ? '♭' + (-p.fifths) : p.fifths > 0 ? '♯' + p.fifths : '0';
    return (p.key || '') + ' (' + n + ')';
  }

  const PITCH_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function noteMidi(name) {
    const m = /^([A-G])([♭♯]?)(-?\d)$/.exec(name || '');
    if (!m) return null;
    return 12 * (parseInt(m[3], 10) + 1) + PITCH_PC[m[1]] + (m[2] === '♯' ? 1 : m[2] === '♭' ? -1 : 0);
  }

  /* 악보를 열면 맨 위에 붙는 한 줄 예습 칩 — 조표 · 박자 · 최고음 · 핵심 포인트 */
  function chipsFor(p) {
    const out = [['조표', keyLabel(p)]];
    let mt = p.meterTxt;
    if (!mt && p.meters && p.meters.length) {
      const c = {};
      p.meters.forEach((m) => { c[m] = (c[m] || 0) + 1; });
      const ks = Object.keys(c).sort((a, b) => c[b] - c[a]);
      mt = ks.slice(0, 3).join('·') + (ks.length > 3 ? ` +${ks.length - 3}` : '');
    }
    if (mt) out.push(['박자', mt]);
    let hi = p.hi, yc = p.yoechwi;
    if (!hi) {
      const m = /([A-G][♭♯]?\d)\s*~\s*([A-G][♭♯]?\d)/.exec(p.focus || '');
      if (m) { hi = m[2]; yc = (noteMidi(m[2]) || 0) >= 83; }
    }
    if (hi) out.push(['최고음', hi + (yc ? ' · 역취' : '')]);
    const point = p.point || p.focus || '';
    if (point) out.push(['포인트', point]);
    return out.map(([k, v]) => `<span class="m-chip"><b>${k}</b><span>${v}</span></span>`).join('');
  }

  function openModal(i, src) {
    if (src) state.src = src;
    const list = currentList();
    if (!list.length) return;
    state.index = (i + list.length) % list.length;
    const p = list[state.index];
    const isPractice = !!p.kind;            // kind: real | mock (통합 목록), 초견연습 곡에는 없다
    state.marksPiece = p.no;
    $('#mNo').textContent = codeOf(p);
    $('#mTitle').textContent = p.title;
    $('#mMeta').textContent = (isPractice
      ? [keyLabel(p), p.meterTxt || meterText(p), tempoText(p), p.bars + '마디', p.stageName || '모의고사']
      : [p.level, p.key, meterText(p), tempoText(p),
         (p.bars ? p.bars + '마디' : ''),
         (p.lines ? p.lines.length + '단' + (new Set(p.lines).size > 1
           ? ' (' + p.lines.join('·') + '마디)' : '') : ''),
         p.focus || ''])
      .filter(Boolean).join(' · ');
    const ev = $('#mEval');
    if (ev) {
      ev.hidden = !isPractice;
      ev.innerHTML = isPractice
        ? `<b class="stars">${p.starText || starGlyph(p.stars)}</b> <b>${p.stars.toFixed(1)}</b><span>/5 · ${p.diff || ''}</span> · ${p.evaluation || ''}`
        : '';
    }
    const chips = $('#mChips');
    if (chips) chips.innerHTML = chipsFor(p);
    syncModalMarks(p.no);
    const isMock = isPractice && p.kind === 'mock';
    const nextBtn = $('#pMockNext');
    if (nextBtn) nextBtn.hidden = !isMock;
    const exNext = $('#exNext');
    if (exNext) exNext.hidden = !isMock;
    $('#mPdf').href = p.pdf;
    $('#mPrint').href = p.pdf;
    const posText = `${state.index + 1} / ${list.length}`;
    const posA = $('#mPos'); if (posA) posA.textContent = posText;
    const posB = $('#mPosF'); if (posB) posB.textContent = posText;
    const posFs = $('#fsLabel'); if (posFs) posFs.textContent = `${isPractice ? codeOf(p) : p.no + '번'} · ${posText}`;
    $('#mLoading').classList.remove('is-hidden');
    img.style.width = '';
    img.removeAttribute('src');
    img.alt = `${isPractice ? codeOf(p) : p.no + '번'} ${p.title} 악보`;
    const onLoaded = () => {
      $('#mLoading').classList.add('is-hidden');
      setZoom(1, true);
      stage.scrollTop = 0;
      stage.scrollLeft = 0;
    };
    img.onload = onLoaded;
    img.onerror = () => {
      const ld = $('#mLoading');
      if (ld) {
        ld.textContent = '악보를 불러오지 못했습니다 · PDF 열기를 써 주세요';
        ld.classList.remove('is-hidden');
      }
    };
    img.src = p.image;
    if (img.complete && img.naturalWidth) onLoaded();
    const wasOpen = modal.classList.contains('is-open');
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    // S1 딥링크 — 지금 연 곡을 주소에 남긴다 (#piece-132 · #piece-P001). 뒤로가기 한 번이면 모달이 닫힌다.
    const linkHash = pieceLinkHash(p);
    if (!wasOpen && history.pushState) {
      history.pushState({ view: currentViewName(), modal: true, piece: codeOf(p) }, '', linkHash);
    } else if (wasOpen && history.replaceState && history.state && history.state.modal) {
      history.replaceState({ view: currentViewName(), modal: true, piece: codeOf(p) }, '', linkHash);
    }
    if (window.LoungePlayer) window.LoungePlayer.open(p);
  }

  function closeModal(fromHistory) {
    const wasOpen = modal.classList.contains('is-open');
    if (window.LoungePlayer) window.LoungePlayer.close();
    if (state.fs) exitFs(false);
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    img.removeAttribute('src');
    const ld = $('#mLoading');
    if (ld) ld.textContent = '악보를 불러오는 중…';
    if (wasOpen && !fromHistory && history.state && history.state.modal && history.back) {
      suppressPop = true;            // 아래 back()이 부르는 popstate에서 화면을 다시 그리지 않는다
      history.back();
    }
  }

  function stageWidth() {
    return Math.max(240, stage.clientWidth - 36);
  }

  function applyZoom() {
    if (!img.naturalWidth) return;
    const availW = Math.max(240, stage.clientWidth - (state.fs ? 6 : 36));
    let w;
    if (state.fs) {
      const availH = Math.max(160, stage.clientHeight - 12);
      const ratio = img.naturalWidth / img.naturalHeight;
      w = Math.min(availW, availH * ratio) * state.zoom;
      // 한 장이 화면 안에 다 들어오는 크기면 가운데에 두고, 확대해 넘칠 때는 위에서부터 스크롤
      modal.classList.toggle('is-zfit', state.zoom <= 1.01);
    } else {
      w = availW * state.zoom;
      modal.classList.remove('is-zfit');
    }
    img.style.width = Math.round(w) + 'px';
    $('#zLevel').textContent = Math.round(state.zoom * 100) + '%';
    if (window.LoungePlayer) window.LoungePlayer.syncGeometry();
  }

  function setZoom(z, reset) {
    state.zoom = Math.min(6, Math.max(0.4, z));
    if (reset) state.zoom = 1;
    applyZoom();
  }

  $('#zIn').addEventListener('click', () => setZoom(state.zoom * 1.25));
  $('#zOut').addEventListener('click', () => setZoom(state.zoom / 1.25));
  $('#zFit').addEventListener('click', () => setZoom(1, true));
  $('#mClose').addEventListener('click', closeModal);

  /* ---------------- 전체 화면 (악보 전용) ---------------- */
  const fsBtn = $('#fsBtn');
  const fsExitBtn = $('#fsExit');

  function fsActive() {
    return !!(document.fullscreenElement === modal ||
              document.webkitFullscreenElement === modal ||
              modal.classList.contains('is-fs'));
  }

  function setFsUI(on) {
    fsBtn.textContent = on ? '전체 화면 종료' : '전체 화면';
    fsBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (fsExitBtn) fsExitBtn.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  // 전체 화면에서 위아래 도구를 감춘 만큼 악보 칸이 커지므로
  // 한 장이 화면에 맞게 다시 잡히도록 크기를 다시 계산한다.
  function relayoutFs() {
    requestAnimationFrame(() => {
      applyZoom();
      if (window.LoungePlayer) window.LoungePlayer.syncGeometry();
      requestAnimationFrame(() => {
        applyZoom();
        if (window.LoungePlayer) window.LoungePlayer.syncGeometry();
      });
    });
  }

  function enterFs() {
    state.fs = true;
    modal.classList.add('is-fs');
    setFsUI(true);
    // 전체 화면으로 악보를 읽는 동안에는 화면이 꺼지지 않게
    if (window.ScreenWake) window.ScreenWake.hold('fs', true);
    const req = modal.requestFullscreen || modal.webkitRequestFullscreen;
    if (req) {
      state.fsNative = true;
      try {
        const p = req.call(modal, { navigationUI: 'hide' });
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* iPadOS Safari 등: CSS 전체 화면으로 대신 */ }
    }
    setZoom(1, true);
    relayoutFs();
  }

  function exitFs(restoreZoom) {
    state.fs = false;
    modal.classList.remove('is-fs');
    setFsUI(false);
    if (window.ScreenWake) window.ScreenWake.hold('fs', false);
    state.fsExitAt = Date.now();
    if (document.fullscreenElement && document.exitFullscreen) {
      try { const p = document.exitFullscreen(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    } else if (document.webkitFullscreenElement && document.webkitExitFullscreen) {
      try { document.webkitExitFullscreen(); } catch (e) {}
    }
    state.fsNative = false;
    if (restoreZoom !== false) setZoom(1, true);
    relayoutFs();
  }

  fsBtn.addEventListener('click', () => {
    if (fsActive()) exitFs(); else enterFs();
  });
  if (fsExitBtn) fsExitBtn.addEventListener('click', () => exitFs());

  // 시험 중에 이전/다음·화살표로 시험이 조용히 취소되지 않도록 막는다.
  function examBusy() {
    return !!(window.LoungePlayer && window.LoungePlayer.examActive && window.LoungePlayer.examActive());
  }
  function confirmLeaveExam() {
    if (!examBusy()) return true;
    if (!window.confirm('실전 테스트 중입니다. 중단하고 곡을 옮길까요?')) return false;
    try { window.LoungePlayer.endExam(); } catch (e) { /* 이미 끝난 시험 */ }
    return true;
  }
  function navBy(d) {
    if (!confirmLeaveExam()) return;
    openModal(state.index + d);
  }

  const fsPrev = $('#fsPrev'); if (fsPrev) fsPrev.addEventListener('click', () => navBy(-1));
  const fsNext = $('#fsNext'); if (fsNext) fsNext.addEventListener('click', () => navBy(1));

  // 전체 화면에서는 아래 도구 줄이 숨어 재생 버튼이 없으므로,
  // 떠 있는 재생 버튼이 아래 '연주' 버튼을 대신 누르고 모양도 따라간다.
  const pPlayBtn = $('#pPlay');
  const fsPlayBtn = $('#fsPlay');
  function syncFsPlay() {
    if (!pPlayBtn || !fsPlayBtn) return;
    const playing = pPlayBtn.classList.contains('is-playing');
    fsPlayBtn.classList.toggle('is-playing', playing);
    const ic = $('#fsPlayIcon'); if (ic) ic.textContent = playing ? '■' : '▶';
    const tx = $('#fsPlayText'); if (tx) tx.textContent = playing ? '정지' : '연주';
    fsPlayBtn.setAttribute('aria-label', playing ? '연주 정지' : '연주 시작');
  }
  if (pPlayBtn && fsPlayBtn) {
    fsPlayBtn.addEventListener('click', () => pPlayBtn.click());
    syncFsPlay();
    new MutationObserver(syncFsPlay).observe(pPlayBtn, {
      attributes: true, attributeFilter: ['class'], childList: true, subtree: true, characterData: true
    });
  }

  function onFsChange() {
    const native = document.fullscreenElement === modal ||
                   document.webkitFullscreenElement === modal;
    if (!native && state.fs && state.fsNative) {
      // 사용자가 Esc/브라우저 버튼으로 나간 경우
      exitFs();
    } else if (native) {
      applyZoom();   // 전체화면 크기가 잡힌 뒤 한 장이 화면에 맞게
    }
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  $('#prevBtn').addEventListener('click', () => navBy(-1));
  $('#nextBtn').addEventListener('click', () => navBy(1));
  $('#prevBtnF').addEventListener('click', () => navBy(-1));
  $('#nextBtnF').addEventListener('click', () => navBy(1));

  stage.addEventListener('wheel', (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setZoom(state.zoom * (e.deltaY < 0 ? 1.12 : 0.89));
  }, { passive: false });

  img.addEventListener('dblclick', () => setZoom(state.zoom > 1.05 ? 1 : 2, state.zoom > 1.05));

  // drag to pan
  let drag = null;
  stage.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (stage.scrollWidth <= stage.clientWidth + 4) return;
    drag = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop };
    img.classList.add('dragging');
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    stage.scrollLeft = drag.sl - (e.clientX - drag.x);
    stage.scrollTop = drag.st - (e.clientY - drag.y);
  });
  window.addEventListener('pointerup', () => {
    drag = null; img.classList.remove('dragging');
  });

  // pinch zoom
  let pinch = null;
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      pinch = { d: dist(e.touches), z: state.zoom };
    }
  }, { passive: true });  stage.addEventListener('touchmove', (e) => {
    if (pinch && e.touches.length === 2) {
      e.preventDefault();
      setZoom(pinch.z * (dist(e.touches) / pinch.d));
    }
  }, { passive: false });
  stage.addEventListener('touchend', () => { pinch = null; }, { passive: true });

  /* ---------------- 좌우 스와이프로 이전/다음 곡 ---------------- */
  // 사진을 넘기듯 악보를 넘긴다. 한 손가락이고, 악보가 가로로 넘치지 않고(확대 전),
  // 가로 이동이 세로 이동보다 뚜렷할 때만 넘긴다 (핀치·패닝·세로 스크롤과 엮이지 않게).
  let swipe = null;
  const SWIPE_MIN = 65;              // 최소 가로 이동(px)
  const SWIPE_RATIO = 1.8;           // 세로 이동 대비 가로 이동 배율

  function swipeBlocked() {
    if (window.LoungePlayer && window.LoungePlayer.examActive && window.LoungePlayer.examActive()) return true;
    return stage.scrollWidth > stage.clientWidth + 4;   // 확대돼 가로 스크롤이 되면 패닝이 우선
  }

  stage.addEventListener('touchstart', (e) => {
    swipe = null;
    if (e.touches.length !== 1) return;
    if (swipeBlocked()) return;
    const t = e.touches[0];
    swipe = { x: t.clientX, y: t.clientY, done: false };
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    if (!swipe || swipe.done || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - swipe.x;
    const dy = t.clientY - swipe.y;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * SWIPE_RATIO) {
      swipe.done = true;
      navBy(dx < 0 ? 1 : -1);   // 왼쪽으로 → 다음 곡, 오른쪽으로 → 이전 곡
    }
  }, { passive: true });

  stage.addEventListener('touchend', () => { swipe = null; }, { passive: true });
  stage.addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
  function dist(t) {
    const dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
    return Math.hypot(dx, dy) || 1;
  }

  window.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('is-open')) return;
    if (examBusy()) {
      // 시험 중에는 곡 이동·전체 화면 단축키를 받지 않는다. 중단은 확인을 거친다.
      if (e.key === 'Escape') {
        if (window.confirm('실전 테스트 중입니다. 중단할까요?')) {
          try { window.LoungePlayer.endExam(); } catch (err) {}
          closeModal();
        }
      }
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'f', 'F', '+', '=', '-'].includes(e.key)) {
        e.preventDefault();
      }
      return;
    }
    if (e.key === 'Escape') {
      if (state.fs) {
        if (Date.now() - state.fsExitAt < 350) return;   // 네이티브 전체화면 종료와 겹침
        exitFs();
      } else if (Date.now() - state.fsExitAt >= 350) {
        closeModal();
      }
      return;
    }
    if (e.key === 'ArrowLeft') openModal(state.index - 1);
    if (e.key === 'ArrowRight') openModal(state.index + 1);
    if (e.key === '+' || e.key === '=') setZoom(state.zoom * 1.25);
    if (e.key === '-') setZoom(state.zoom / 1.25);
    if (e.key === 'f' || e.key === 'F') {
      if (fsActive()) exitFs(); else enterFs();
    }
  });

  window.addEventListener('resize', () => {
    if (modal.classList.contains('is-open')) applyZoom();
  });

  /* ---------------- 보기 전환 (악보 / 창작음악 / 산조 / 자료) ---------------- */
  const views = { scores: $('#viewScores'), practice: $('#viewPractice'),
                  pieces: $('#viewPieces'), jeongak: $('#viewJeongak'),
                  sanjo: $('#viewSanjo'), sheet: $('#viewSheet'), docs: $('#viewDocs'),
                  study: $('#viewStudy') };
  const levelTabs = $('#tabs');

  function showView(name, opts) {
    opts = opts || {};
    if (!views[name]) name = 'scores';
    const prevView = currentViewName();
    Object.entries(views).forEach(([k, el]) => {
      if (!el) return;
      el.classList.toggle('is-hidden', k !== name);
    });
    if (levelTabs) levelTabs.classList.toggle('is-hidden', name !== 'scores');
    const filtersEl = document.querySelector('#filters');
    if (filtersEl) filtersEl.classList.toggle('is-hidden', name !== 'scores');
    const examRow = document.querySelector('#examRow');
    if (examRow) examRow.classList.toggle('is-hidden', name !== 'scores');
    $$('.vtab').forEach(t => t.classList.toggle('is-active', t.dataset.view === name));
    document.body.dataset.view = name;
    const progTop = $('#progScores');
    if (progTop) progTop.classList.toggle('is-hidden', name === 'study');
    if (name === 'scores') render();
    if (name === 'practice') renderPractice();
    if (name === 'study') renderStudy();
    if (typeof closeSearch === 'function') closeSearch();
    window.scrollTo({ top: 0, behavior: opts.fromHistory ? 'auto' : 'smooth' });
    const hash = name === 'scores' ? '#scores' : '#' + name;
    if (history.pushState) {
      // 탭을 옮길 때마다 기록을 남겨 폰 뒤로가기로 이전 탭에 돌아오게 한다
      if (opts.fromHistory) history.replaceState({ view: name }, '', hash);
      else if (prevView !== name) history.pushState({ view: name }, '', hash);
    }
  }

  function currentViewName() {
    return document.body.dataset.view || 'scores';
  }

  // 옛 링크 #mock·#real 은 실전·모의고사 탭을 열고 그 구분만 걸어 준다
  function applyLegacyKind(h) {
    if (h == null) h = location.hash.replace('#', '');
    if (h === 'mock' || h === 'real') {
      const kind = h === 'mock' ? 'mock' : 'real';
      if (state.pKind !== kind) {
        state.pKind = kind;
        renderPractice();
      }
      // 새로고침해도 그 구분으로 열리게 주소의 #mock·#real 을 남겨 둔다
      if (history.replaceState) history.replaceState({ view: 'practice', legacy: kind }, '', '#' + h);
    }
  }

  $$('.vtab[data-view]').forEach(t => t.addEventListener('click', () => showView(t.dataset.view)));

  /* ---------------- 산조 탭: PDF 저장 옆의 '링크 복사'와 안내 토스트 ---------------- */
  let toastTimer = 0;
  function showToast(msg) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2200);
  }
  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopy(text));
    }
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.sc-btn[data-share]');
    if (!btn) return;
    const url = new URL(btn.dataset.share, location.href).href;
    copyText(url).then((ok) => {
      showToast(ok ? '링크를 복사했습니다 · ' + url : '링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
    });
  });
  // 예전에 나눈 링크(#mock·#real)는 통합한 실전·모의고사 화면으로 보낸다
  const LEGACY_HASH = { mock: 'practice', real: 'practice' };
  const VIEWS = ['scores', 'practice', 'pieces', 'jeongak', 'sanjo', 'sheet', 'docs', 'study'];
  function viewFromHash() {
    const h = location.hash.replace('#', '');
    return LEGACY_HASH[h] || (VIEWS.indexOf(h) >= 0 ? h : 'scores');
  }
  window.addEventListener('hashchange', () => {
    const raw = location.hash.replace('#', '');
    const pk = parsePieceHash(location.hash);
    if (pk) { openPieceLink(pk); return; }
    const v = viewFromHash();
    if (v !== currentViewName()) showView(v, { fromHistory: true });
    if (v === 'practice') applyLegacyKind(raw);
  });
  let suppressPop = false;
  window.addEventListener('popstate', () => {
    if (suppressPop) { suppressPop = false; return; }
    if (modal.classList.contains('is-open')) { closeModal(true); return; }
    const pk = parsePieceHash(location.hash);
    if (pk) { openPieceLink(pk); return; }
    const raw = location.hash.replace('#', '');
    const v = viewFromHash();
    showView(v, { fromHistory: true });
    if (v === 'practice') applyLegacyKind(raw);
  });

  /* ---------------- 조표·박자 필터 ---------------- */
  const filtersEl = document.querySelector('#filters');
  if (filtersEl) {
    filtersEl.addEventListener('click', (e) => {
      const chip = e.target.closest('.chip');
      if (!chip) return;
      const group = chip.dataset.group;
      if (!group) return;
      state.filters[group] = chip.dataset.value;
      render();
      syncExamNote();
    });
  }
  const filterResetBtn = document.querySelector('#filterReset');
  if (filterResetBtn) filterResetBtn.addEventListener('click', () => { resetFilters(); syncExamNote(); });

  /* ---------------- tabs ---------------- */
  $$('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      $$('.tab').forEach(t => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      state.level = tab.dataset.level;
      render();
      syncExamNote();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  /* ---------------- 실전 테스트 (랜덤 출제) ---------------- */
  const examRow = document.querySelector('#examRow');
  const examScope = document.querySelector('#examScope');
  const examNote = document.querySelector('#examNote');

  function examPool() {
    const base = (examScope && examScope.value === 'all') ? pieces.slice() : levelPieces(state.level);
    return base.filter((p) => matchFilter(p, 'key', state.filters.key)
      && matchFilter(p, 'meter', state.filters.meter));
  }

  function syncExamNote() {
    if (!examNote) return;
    const n = examPool().length;
    const where = examScope && examScope.value === 'all' ? '전체' : state.level;
    const extra = [state.filters.key, state.filters.meter].filter((v) => v !== '전체').join(' · ');
    examNote.textContent = `30초 읽고, 소리·마디 표시 없이 제한 시간 안에 연주 · ${where}${extra ? ' ' + extra : ''} ${n}곡 중 뽑기`;
  }

  function openPieceByNo(no) {
    const p = pieces.find((x) => x.no === no);
    if (!p) return false;
    if (state.level !== '전체' && p.level !== state.level) {
      state.level = p.level;
      $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.level === p.level));
      render();
      syncExamNote();
    }
    const i = state.list.findIndex((x) => x.no === no);
    if (i < 0) return false;
    openModal(i, 'main');
    return true;
  }

  function startExamRandom(excludeNo) {
    let pool = examPool();
    if (excludeNo != null && pool.length > 1) pool = pool.filter((p) => p.no !== excludeNo);
    if (!pool.length) return;
    const p = pool[Math.floor(Math.random() * pool.length)];
    if (!openPieceByNo(p.no)) return;
    resetAssess();
    if (window.LoungePlayer && window.LoungePlayer.startExam) window.LoungePlayer.startExam();
  }

  const examStartBtn = document.querySelector('#examStart');
  if (examStartBtn) examStartBtn.addEventListener('click', () => startExamRandom());
  if (examScope) examScope.addEventListener('change', syncExamNote);
  syncExamNote();

  /* ---------------- 실전·모의고사 250곡 (실전 연습 100 + 모의고사 150) ---------------- */
  const P_KINDS = [
    { v: 'all', label: '전체' },
    { v: 'real', label: '실전 연습 P001~P100' },
    { v: 'mock', label: '모의고사 150곡' }
  ];
  const P_TYPES = [
    { v: 'all', label: '전체' },
    { v: 'eb', label: '♭×3(E♭) 집중' },
    { v: 'rhythm', label: '리듬·연음 집중' },
    { v: 'byeon', label: '변박·역취 집중' },
    { v: 'comp', label: '종합 모의고사' }
  ];
  const P_BANDS = [
    { v: 'all', label: '전체' },
    { v: '1-2', label: '★1~2' },
    { v: '3', label: '★3' },
    { v: '4', label: '★4' },
    { v: '5', label: '★5' }
  ];

  function pFiltered() {
    return PRACTICE.filter((p) =>
      (state.pKind === 'all' || p.kind === state.pKind)
      && (state.pType === 'all' || p.cats.indexOf(state.pType) >= 0)
      && (state.pStars === 'all' || p.band === state.pStars)
      && (!state.pReview || isStar(p.no)));
  }

  function pPrep() {
    const el = $('#pPrep');
    return el ? Number(el.value) || 0 : 10;
  }

  function pMode() {
    const el = $('#pMode');
    return el ? el.value : 'silent';
  }

  function typeName(p) {
    return p.stageName || (p.cats.indexOf('comp') >= 0 ? '종합 모의고사' : 'E♭ 모의고사');
  }

  function updatePracticeNote() {
    const note = $('#pPoolNote');
    if (!note) return;
    const n = state.practice.length;
    const prep = pPrep();
    const where = prep === 0 ? '바로 시작' : `${prep}초 미리보기`;
    const modeV = pMode();
    const how = modeV === 'metro' ? '예비박 + 메트로놈' : modeV === 'pitch' ? '시작음만 듣기' : '실전 테스트(무음)';
    const k = P_KINDS.find((x) => x.v === state.pKind) || P_KINDS[0];
    const t = P_TYPES.find((x) => x.v === state.pType) || P_TYPES[0];
    const b = P_BANDS.find((x) => x.v === state.pStars) || P_BANDS[0];
    const cond = [k.v === 'all' ? '' : k.label, t.label, b.v === 'all' ? '' : b.label, state.pReview ? '★ 다시 볼 곡' : '']
      .filter(Boolean).join(' · ');
    note.textContent = `${cond} · ${n}곡 중 랜덤 · ${where} 뒤 ${how} · 같은 곡이 연달아 나오지 않습니다`;
  }

  function renderPractice() {
    if (!PRACTICE.length) return;

    // 구분 칩 — 실전 연습 100 / 모의고사 150
    const kindBox = $('#pKindChips');
    if (kindBox) {
      kindBox.innerHTML = P_KINDS.map((k) => {
        const base = PRACTICE.filter((p) =>
          (state.pType === 'all' || p.cats.indexOf(state.pType) >= 0)
          && (state.pStars === 'all' || p.band === state.pStars)
          && (!state.pReview || isStar(p.no)));
        const c = k.v === 'all' ? base.length : base.filter((p) => p.kind === k.v).length;
        const on = state.pKind === k.v;
        return `<button type="button" class="mp-chip${on ? ' is-active' : ''}${c ? '' : ' is-empty'}" data-kind="${k.v}" aria-pressed="${on}">${k.label} <i>${c}</i></button>`;
      }).join('');
    }

    // 유형 칩 — 별점·복습·구분 조건 안에서 몇 곡인지
    const typeBase = PRACTICE.filter((p) =>
      (state.pKind === 'all' || p.kind === state.pKind)
      && (state.pStars === 'all' || p.band === state.pStars) && (!state.pReview || isStar(p.no)));
    const typeBox = $('#pTypeChips');
    if (typeBox) {
      typeBox.innerHTML = P_TYPES.map((t) => {
        const c = t.v === 'all' ? typeBase.length : typeBase.filter((p) => p.cats.indexOf(t.v) >= 0).length;
        const on = state.pType === t.v;
        return `<button type="button" class="mp-chip${on ? ' is-active' : ''}" data-type="${t.v}" aria-pressed="${on}">${t.label}<i>${c}</i></button>`;
      }).join('');
    }

    // 별점 칩 — 유형·복습·구분 조건 안에서
    const starBase = PRACTICE.filter((p) =>
      (state.pKind === 'all' || p.kind === state.pKind)
      && (state.pType === 'all' || p.cats.indexOf(state.pType) >= 0) && (!state.pReview || isStar(p.no)));
    const starBox = $('#pStarChips');
    if (starBox) {
      starBox.innerHTML = P_BANDS.map((b) => {
        const c = b.v === 'all' ? starBase.length : starBase.filter((p) => p.band === b.v).length;
        const on = state.pStars === b.v;
        return `<button type="button" class="mp-chip${on ? ' is-active' : ''}${c ? '' : ' is-empty'}" data-band="${b.v}" aria-pressed="${on}">${b.label}<i>${c}</i></button>`;
      }).join('');
    }

    // 복습 필터
    const reviewBox = $('#pReviewChips');
    if (reviewBox) {
      const c = starBase.filter((p) => isStar(p.no)).length;
      reviewBox.innerHTML = `<button type="button" class="mp-chip star-chip${state.pReview ? ' is-active' : ''}" data-review="1" aria-pressed="${state.pReview}">★ 다시 볼 곡 <i>${c}</i></button>`;
    }

    state.practice = pFiltered();
    const grid = $('#practiceGrid');
    if (!grid) return;
    renderWeakPanel();
    if (!state.practice.length) {
      grid.innerHTML = `<div class="empty"><b>${state.pReview ? '★ 다시 보기로 표시한 곡이 없습니다' : '이 조건에 맞는 곡이 없습니다'}</b>`
        + `<p>${state.pReview
          ? '곡 카드나 악보 화면 위의 ★ 다시 보기를 누르면 여기에 모입니다.'
          : '다른 유형·별점을 골라 보세요.'}</p>`
        + (state.pReview ? '<div class="empty-acts"><button class="btn" type="button" id="pEmptyAll">전체 곡 보기</button></div>' : '')
        + '</div>';
      const eb = $('#pEmptyAll');
      if (eb) eb.addEventListener('click', () => { state.pReview = false; renderPractice(); });
      updatePracticeNote();
      renderProg('progPractice', PRACTICE);
      return;
    }
    grid.innerHTML = state.practice.map((p, i) => `
      <article class="card mcard${isDone(p.no) ? ' is-done' : ''}" data-i="${i}" data-no="${p.no}">
        <div class="card-body top">
          <div class="card-head">
            <div class="no mock-no">${p.code}</div>
            <div class="card-title">${p.title}</div>
          </div>
          <div class="mstars" aria-label="난이도 별 ${p.stars.toFixed(1)} / 5">
            <b>${p.starText || starGlyph(p.stars)}</b>
            <em>${p.stars.toFixed(1)}</em><span>/5 · ${p.diff || ''}</span>
          </div>
        </div>
        <button class="thumb" data-open="${i}" aria-label="${p.code} ${p.title} 악보 보기">
          <img src="${p.thumb}" alt="" loading="lazy" decoding="async">
          <span class="zoomhint">눌러서 크게 보기</span>
        </button>
        <div class="card-body">
          <p class="meval">${p.point || p.evaluation || ''}</p>
          <div class="badges">
            <span class="badge key">${keyLabel(p)}</span>
            <span class="badge meter">${p.meterTxt || meterText(p)}</span>
            <span class="badge">${tempoText(p)}</span>
            <span class="badge type">${typeName(p)}</span>
          </div>
          ${marksHTML(p.no)}
          <div class="card-actions">
            <button class="btn" data-open="${i}">악보 보고 연주</button>
            <a class="btn ghost" href="${p.pdf}" target="_blank" rel="noopener">PDF</a>
          </div>
        </div>
      </article>`).join('');
    $$('[data-open]', grid).forEach((btn) => {
      btn.addEventListener('click', () => openModal(Number(btn.dataset.open), 'practice'));
    });
    updatePracticeNote();
    renderProg('progPractice', PRACTICE);
  }

  function startPracticeRandom(excludeNo) {
    const pool = pFiltered();
    let pick = pool;
    if (excludeNo != null && pool.length > 1) pick = pool.filter((p) => p.no !== excludeNo);
    if (!pick.length) { updatePracticeNote(); return; }
    const p = pick[Math.floor(Math.random() * pick.length)];
    state.practice = pool;
    const i = pool.findIndex((x) => x.no === p.no);
    if (i < 0) return;
    openModal(i, 'practice');
    resetAssess();
    if (window.LoungePlayer && window.LoungePlayer.startExam) {
      window.LoungePlayer.startExam(pPrep(), pMode());
    }
    updatePracticeNote();
  }

  const pTypeBox = $('#pTypeChips');
  if (pTypeBox) pTypeBox.addEventListener('click', (e) => {
    const chip = e.target.closest('.mp-chip');
    if (!chip) return;
    state.pType = chip.dataset.type;
    renderPractice();
  });
  const pKindBox = $('#pKindChips');
  if (pKindBox) pKindBox.addEventListener('click', (e) => {
    const chip = e.target.closest('.mp-chip');
    if (!chip) return;
    state.pKind = chip.dataset.kind;
    renderPractice();
  });
  const pStarBox = $('#pStarChips');
  if (pStarBox) pStarBox.addEventListener('click', (e) => {
    const chip = e.target.closest('.mp-chip');
    if (!chip) return;
    state.pStars = chip.dataset.band;
    renderPractice();
  });
  const pReviewBox = $('#pReviewChips');
  if (pReviewBox) pReviewBox.addEventListener('click', (e) => {
    const chip = e.target.closest('.mp-chip');
    if (!chip) return;
    state.pReview = !state.pReview;
    renderPractice();
  });
  const pStartBtn = $('#pStart');
  if (pStartBtn) pStartBtn.addEventListener('click', () => startPracticeRandom());
  const pPrepEl = $('#pPrep');
  if (pPrepEl) pPrepEl.addEventListener('change', updatePracticeNote);
  const pModeEl = $('#pMode');
  if (pModeEl) pModeEl.addEventListener('change', updatePracticeNote);
  const pNextBtn = $('#pMockNext');
  if (pNextBtn) pNextBtn.addEventListener('click', () => {
    startPracticeRandom(state.src === 'practice' && currentList()[state.index]
      ? currentList()[state.index].no : null);
  });

  /* ---------------- 실전 테스트 뒤 자가진단 ---------------- */
  // 다 쳤어요(또는 제한 시간 종료) 뒤 완벽해요 / 리듬 흔들림 / 음정·역취 아쉬움 가운데
  // 하나를 눌러 기록한다. 아쉬운 곡은 체크가 켜져 있으면 ★ 다시 보기에 담는다.
  function resetAssess() {
    const box = $('#exAssess');
    if (!box) return;
    $$('.exa-btn', box).forEach((b) => {
      b.classList.remove('on');
      b.setAttribute('aria-pressed', 'false');
    });
    const q = $('.exa-q', box);
    if (q) q.textContent = '이번 연주는?';
  }

  const ASSESS_LABEL = { perfect: '완벽해요', rhythm: '리듬 흔들림', pitch: '음정·역취 아쉬움' };
  const CAT_LABEL = { rhythm: '리듬·연음', byeon: '변박·역취', comp: '종합' };

  function materialTags(p) {
    const tags = [];
    if (p.stageName) tags.push(p.stageName);
    else if (p.kind) tags.push(p.kind === 'real' ? '실전 연습' : '모의고사');
    (p.cats || []).forEach((c) => { if (CAT_LABEL[c]) tags.push(CAT_LABEL[c]); });
    return Array.from(new Set(tags));
  }

  // 자가진단 이력에서 약점을 요약한다 (실전·모의고사 탭 위)
  function renderWeakPanel() {
    const el = $('#weakPanel');
    if (!el) return;
    const H = PROG.assessHistory || [];
    if (!H.length) {
      el.innerHTML = '<span class="wk-title">약점 요약</span>'
        + '<span class="wk-empty">시험이 끝난 뒤 자가진단을 고르면 이력이 쌓이고, 유형·조성별 약점이 여기에 나옵니다.</span>';
      return;
    }
    const cnt = { perfect: 0, rhythm: 0, pitch: 0 };
    const tag = {};
    const key = {};
    H.forEach((x) => {
      if (cnt[x.result] != null) cnt[x.result]++;
      if (x.result === 'perfect') return;
      (x.tags || []).forEach((t) => { tag[t] = (tag[t] || 0) + 1; });
      if (x.key) key[x.key] = (key[x.key] || 0) + 1;
    });
    const top = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([k, v]) => `${k} ${v}`).join(' · ');
    const weak = top(tag) || '—';
    const weakKey = top(key) || '—';
    el.innerHTML = '<span class="wk-title">약점 요약</span>'
      + `<span class="wk-nums">자가진단 <b>${H.length}</b>회 · 리듬 흔들림 <b>${cnt.rhythm}</b> · 음정·역취 <b>${cnt.pitch}</b> · 완벽 <b>${cnt.perfect}</b></span>`
      + `<span class="wk-detail">자주 흔들린 유형 — <b>${weak}</b> · 조성 — <b>${weakKey}</b></span>`;  
  }

  function assess(v) {
    const list = currentList();
    const p = list[state.index];
    if (!p || !ASSESS_LABEL[v]) return;
    const date = todayStr();
    PROG.assess[p.no] = { v: v, date: date };
    let starred = false;
    let unstarred = false;
    const autoEl = $('#exAutoStar');
    if (v !== 'perfect' && (!autoEl || autoEl.checked)) {
      PROG.star[p.no] = date;
      PROG.starAuto[p.no] = date;
      starred = true;
    } else if (v === 'perfect' && PROG.starAuto[p.no]) {
      // 바로 앞 시험에서 자동으로 담았던 ★는 완벽해요로 풀어 준다 (직접 켠 ★는 그대로)
      delete PROG.star[p.no];
      delete PROG.starAuto[p.no];
      unstarred = true;
    }
    PROG.assessHistory.push({
      no: p.no, code: p.code || String(p.no), date: date, result: v,
      key: p.key || '', tags: materialTags(p)
    });
    if (PROG.assessHistory.length > 800) PROG.assessHistory = PROG.assessHistory.slice(-800);
    saveProg();
    refreshMarks(p.no);
    $$('#exAssess .exa-btn').forEach((b) => {
      const on = b.dataset.assess === v;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const q = $('#exAssess .exa-q');
    const msg = v === 'perfect'
      ? (unstarred ? ' · ★ 다시 보기에서 뺐습니다' : '')
      : (starred ? ' · ★ 다시 보기에 담음' : '');
    const particle = v === 'perfect' ? '로' : '으로';
    if (q) q.textContent = `${ASSESS_LABEL[v]}${particle} 기록했습니다${msg}`;
    const xr = $('#xrAssess');
    if (xr) xr.textContent = `${ASSESS_LABEL[v]} · ${date}`;
    if (state.src === 'practice') renderWeakPanel();
    if (state.pReview) renderPractice();
  }

  $$('#exAssess .exa-btn').forEach((b) => b.addEventListener('click', () => assess(b.dataset.assess)));
  ['#pExam', '#exRetry'].forEach((sel) => {
    const el = $(sel);
    if (el) el.addEventListener('click', resetAssess);
  });

  // 연주가 끝나면(다 쳤어요) 그 곡을 ✓ 완료로 적어 둔다.
  // 제한 시간 종료는 끝까지 연주하지 못한 것이므로 완료로 세지 않는다.
  window.LoungePlayerHooks = {
    examEnd: function (reason, piece) {
      if (!piece) return;
      if (reason === 'finish') setMark('done', piece.no, true);
      if (reason === 'abort') return;
      if (state.src === 'practice') renderWeakPanel();
      if (state.pReview) renderPractice();
    }
  };

  /* 카드·모달의 ✓ 완료 · ★ 다시 보기 (한 곳에서 위임) */
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mark]');
    if (!btn) return;
    e.preventDefault();
    const kind = btn.dataset.mark === 'star' ? 'star' : 'done';
    const no = btn.dataset.no ? Number(btn.dataset.no) : state.marksPiece;
    if (!no) return;
    const on = toggleMark(kind, no);
    if (kind === 'star') {
      // 직접 켜고 끈 ★는 자가진단 자동 담기와 구분한다
      delete PROG.starAuto[no];
      saveProg();
      if (state.pReview) renderPractice();
      if (state.reviewOnly && !on) render();
      if (on) {
        const q = $('#exAssess .exa-q');
        if (q) q.textContent = '★ 다시 보기에 담았습니다';
      }
    }
  });

  /* ---------------- 학습 기록 백업 (JSON) ---------------- */
  function laterDate(a, b) {
    if (!a) return b; if (!b) return a;
    return a > b ? a : b;
  }

  function mergeProg(src) {
    ['done', 'star', 'starAuto'].forEach((k) => {
      const o = src[k];
      if (!o || typeof o !== 'object') return;
      Object.keys(o).forEach((no) => { PROG[k][no] = laterDate(PROG[k][no], o[no]); });
    });
    if (src.assess && typeof src.assess === 'object') {
      Object.keys(src.assess).forEach((no) => {
        const a = PROG.assess[no], b = src.assess[no];
        if (!a || (b && b.date > a.date)) PROG.assess[no] = b;
      });
    }
    if (Array.isArray(src.assessHistory)) {
      const seen = new Set(PROG.assessHistory.map((x) => `${x.no}|${x.date}|${x.result}`));
      src.assessHistory.forEach((x) => {
        if (!x || !x.no || !x.date || !x.result) return;
        const k = `${x.no}|${x.date}|${x.result}`;
        if (!seen.has(k)) { seen.add(k); PROG.assessHistory.push(x); }
      });
      PROG.assessHistory.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      if (PROG.assessHistory.length > 800) PROG.assessHistory = PROG.assessHistory.slice(-800);
    }
  }

  function flashBtn(btn, text) {
    if (!btn) return;
    const old = btn.dataset.old || btn.textContent;
    btn.dataset.old = old;
    btn.textContent = text;
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = old; }, 2600);
  }

  /* ---------------- 학습 기록 통합 백업 (JSON v3) ----------------
     v2(prog만)와 호환: 내보내기에는 prog + prefs(연주 설정) + sanjo(이용구 산조 싱크·설정)가 함께 담긴다.
     개인 음원 암호 키(sanjo.yonggu.audioKey)는 절대 담지 않는다 — 허용한 키만 옮긴다. */
  const PREF_KEYS = ['dg_cursor', 'dg_breath', 'dg_a4'];
  const SANJO_KEYS = ['sanjo.yonggu.sync', 'sanjo.yonggu.beta.sync', 'sanjo.autoRate', 'sanjo.yonggu.pitch',
    'sanjo.yonggu.smooth', 'sanjo.yonggu.linked', 'sanjo.yonggu.dockFold'];
  const BACKUP_KEYS = PREF_KEYS.concat(SANJO_KEYS);

  function collectBackup() {
    const read = (keys) => {
      const out = {};
      keys.forEach((k) => { try { const v = localStorage.getItem(k); if (v != null) out[k] = v; } catch (e) { /* 무시 */ } });
      return out;
    };
    return { app: 'daegeum-lounge', version: 3, exported: new Date().toISOString(), prog: PROG, prefs: read(PREF_KEYS), sanjo: read(SANJO_KEYS) };
  }

  function exportBackup(btn) {
    const payload = collectBackup();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '대금라운지-학습기록-' + todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    flashBtn(btn, '내보냈습니다');
    const msg = $('#stBackupMsg');
    if (msg) msg.textContent = '학습 기록과 설정을 내려받았습니다 · ' + todayStr();
  }

  function importBackupText(text, btn) {
    try {
      const data = JSON.parse(String(text));
      const src = data && data.prog && typeof data.prog === 'object' ? data.prog : data;
      if (!src || typeof src !== 'object' || (!src.done && !src.star && !src.assess && !src.assessHistory)) throw new Error('shape');
      mergeProg(src);
      saveProg();
      let prefN = 0;
      const applyMap = (obj) => {
        if (!obj || typeof obj !== 'object') return;
        Object.keys(obj).forEach((k) => {
          if (BACKUP_KEYS.indexOf(k) < 0) return;          // 허용한 키만 — 암호 키 등은 절대 옮기지 않는다
          const v = obj[k];
          if (typeof v !== 'string' && typeof v !== 'number') return;
          try { localStorage.setItem(k, String(v)); prefN++; } catch (e) { /* 무시 */ }
        });
      };
      applyMap(data && data.prefs);
      applyMap(data && data.sanjo);
      render();
      renderPractice();
      renderStudy();
      flashBtn(btn, '가져왔습니다 · 완료 ' + Object.keys(PROG.done).length + '곡');
      const msg = $('#stBackupMsg');
      if (msg) msg.textContent = '가져왔습니다 · 완료 ' + Object.keys(PROG.done).length + '곡' + (prefN ? ' · 설정 ' + prefN + '개' : '');
      return true;
    } catch (err) {
      flashBtn(btn, '형식이 맞지 않습니다');
      const msg = $('#stBackupMsg');
      if (msg) msg.textContent = '형식이 맞지 않습니다 · 이 라운지에서 내보낸 JSON을 골라 주세요';
      return false;
    }
  }

  function wireBackup(exportSel, importBtnSel, importFileSel) {
    const eb = $(exportSel);
    if (eb) eb.addEventListener('click', () => exportBackup(eb));
    const ib = $(importBtnSel), inf = $(importFileSel);
    if (ib && inf) {
      ib.addEventListener('click', () => inf.click());
      inf.addEventListener('change', () => {
        const f = inf.files && inf.files[0];
        if (!f) return;
        const rd = new FileReader();
        rd.onload = () => { importBackupText(rd.result, ib); inf.value = ''; };
        rd.readAsText(f);
      });
    }
  }
  wireBackup('#progExport', '#progImportBtn', '#progImport');
  wireBackup('#stExport', '#stImportBtn', '#stImport');

  /* 초견연습 탭 ★ 다시 보기 필터 */
  const fReview = $('#fReview');
  if (fReview) fReview.addEventListener('click', () => {
    state.reviewOnly = !state.reviewOnly;
    render();
  });

  /* ---------------- S1 통합 검색 + 딥링크 (#piece-132 · #piece-P001) ---------------- */
  function pieceLinkHash(p) { return '#piece-' + (p && p.code ? p.code : p.no); }
  function parsePieceHash(h) {
    const m = /^#?(?:piece|practice)-(.+)$/i.exec(String(h || ''));
    if (!m) return null;
    try { return decodeURIComponent(m[1]).trim(); } catch (e) { return m[1].trim(); }
  }
  function hq(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function normQ(s) {
    return String(s || '').toLowerCase().replace(/♭/g, 'b').replace(/♯/g, '#').replace(/\s+/g, ' ').trim();
  }
  let pageIndex = null;
  function buildPageIndex() {
    if (pageIndex) return pageIndex;
    pageIndex = [];
    const maps = [
      ['viewPieces', '창작음악'], ['viewJeongak', '정악'], ['viewSanjo', '산조'], ['viewSheet', '악보함']
    ];
    maps.forEach(([vid, cat]) => {
      const root = document.getElementById(vid);
      if (!root) return;
      $$('.pcard', root).forEach((card) => {
        const a = card.querySelector('h3 a') || card.querySelector('a.sc-btn.main') || card.querySelector('a[href]');
        if (!a) return;
        const h3 = card.querySelector('h3, h2');
        const title = h3 ? h3.textContent.replace(/\s+/g, ' ').trim() : '';
        if (!title) return;
        const meta = [
          card.querySelector('.pcard-meta') ? card.querySelector('.pcard-meta').textContent : '',
          card.querySelector('.pcard-nums') ? card.querySelector('.pcard-nums').textContent : '',
          card.querySelector('.pcard-play') ? card.querySelector('.pcard-play').textContent : '',
          cat
        ].join(' ').replace(/\s+/g, ' ').trim();
        pageIndex.push({ type: 'page', view: vid, href: a.getAttribute('href') || '', title, meta, cat });
      });
    });
    return pageIndex;
  }

  function searchEntries(q) {
    const raw = String(q || '').trim();
    if (!raw) return [];
    const toks = normQ(raw).split(' ').filter(Boolean);   // ♭→b 로 맞춘다 (E♭·Eb → eb)
    if (!toks.length) return [];
    const first = toks[0];
    const hits = [];
    pieces.forEach((p) => {
      const hay = normQ([p.no, p.title, p.key, (p.meters || []).join(' '), p.level, p.focus, (p.tags || []).join(' ')].join(' '));
      if (!toks.every((t) => hay.indexOf(t) >= 0)) return;
      let pri = 5;
      if (String(p.no) === first) pri = 0;
      else if (normQ(p.title).indexOf(first) >= 0) pri = 1;
      else if (/^\d+$/.test(first) && String(p.no).indexOf(first) === 0) pri = 2;
      else if (normQ(p.key) === first) pri = 3;
      else if ((p.meters || []).some((m) => normQ(m) === first)) pri = 3;
      hits.push({ type: 'piece', item: p, pri });
    });
    PRACTICE.forEach((p) => {
      const hay = normQ([p.code, p.no, p.title, p.key, p.meterTxt || (p.meters || []).join(' '), p.stageName,
        p.kind === 'real' ? '실전 연습' : '모의고사', p.evaluation, p.point].join(' '));
      if (!toks.every((t) => hay.indexOf(t) >= 0)) return;
      let pri = 5;
      if (normQ(p.code) === first) pri = 0;
      else if (normQ(p.title).indexOf(first) >= 0) pri = 1;
      else if (normQ(p.key) === first) pri = 3;
      else if (p.meterTxt && normQ(p.meterTxt).indexOf(first) >= 0) pri = 4;
      hits.push({ type: 'practice', item: p, pri });
    });
    buildPageIndex().forEach((pg) => {
      const hay = normQ([pg.title, pg.meta, pg.cat].join(' '));
      if (!toks.every((t) => hay.indexOf(t) >= 0)) return;
      hits.push({ type: 'page', item: pg, pri: normQ(pg.title).indexOf(first) >= 0 ? 2 : 4 });
    });
    hits.sort((a, b) => a.pri - b.pri);      // 같은 pri 면 넣은 순서(안정 정렬)
    return hits;
  }

  function qItemHTML(r, i) {
    if (r.type === 'piece') {
      const p = r.item;
      const sub = [p.level, p.key, meterText(p), tempoText(p)].filter(Boolean).join(' · ');
      return `<button type="button" class="q-item" role="option" data-qi="${i}" aria-selected="false">`
        + `<span class="q-no">${p.no}</span><span class="q-txt"><b>${hq(p.title)}</b><i>${hq(sub)}</i></span><span class="q-tag">초견</span></button>`;
    }
    if (r.type === 'practice') {
      const p = r.item;
      const sub = [p.kind === 'real' ? '실전 연습' : '모의고사', p.stageName, p.key, p.meterTxt || meterText(p), '★' + p.stars.toFixed(1)].filter(Boolean).join(' · ');
      return `<button type="button" class="q-item" role="option" data-qi="${i}" aria-selected="false">`
        + `<span class="q-no code">${hq(p.code)}</span><span class="q-txt"><b>${hq(p.title)}</b><i>${hq(sub)}</i></span><span class="q-tag prac">실전·모의</span></button>`;
    }
    const pg = r.item;
    return `<button type="button" class="q-item" role="option" data-qi="${i}" aria-selected="false">`
      + `<span class="q-txt"><b>${hq(pg.title)}</b><i>${hq(pg.meta)}</i></span><span class="q-tag page">${hq(pg.cat)}</span></button>`;
  }

  const qInput = $('#qInput'), qPanel = $('#qPanel'), qClear = $('#qClear');
  let qHits = [], qActive = -1;
  function closeSearch() {
    if (!qPanel) return;
    qPanel.hidden = true; qPanel.innerHTML = ''; qHits = []; qActive = -1;
  }
  function paintSearch(q) {
    if (!qPanel) return;
    const raw = String(q || '').trim();
    if (qClear) qClear.hidden = !raw;
    if (!raw) { closeSearch(); return; }
    const all = searchEntries(raw);
    qHits = all.slice(0, 40);
    qActive = -1;
    qPanel.hidden = false;
    if (!qHits.length) {
      qPanel.innerHTML = '<div class="q-empty">맞는 곡이 없습니다 — 번호(132 · P001) · 곡명 · 조표(E♭) · 박자(5/8)로 찾아보세요</div>';
      return;
    }
    const more = all.length > qHits.length ? `<div class="q-more">… ${all.length - qHits.length}곡 더 있습니다 — 검색어를 좁혀 보세요</div>` : '';
    qPanel.innerHTML = `<div class="q-count">${all.length}개 결과 · 누르면 바로 엽니다</div>` + qHits.map(qItemHTML).join('') + more;
  }
  function paintQActive() {
    if (!qPanel) return;
    $$('.q-item', qPanel).forEach((b, i) => {
      const on = i === qActive;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' });
    });
  }
  function openNoDeep(no) {
    if (pieces.some((p) => p.no === no)) return openPieceDeep(no);
    const pp = PRACTICE.find((x) => x.no === no);
    return pp ? openPracticeDeep(pp.code) : false;
  }
  function openPieceDeep(no) {
    const p = pieces.find((x) => x.no === no);
    if (!p) return false;
    if (currentViewName() !== 'scores') showView('scores');
    if (state.filters.key !== '전체' && !matchFilter(p, 'key', state.filters.key)) state.filters.key = '전체';
    if (state.filters.meter !== '전체' && !matchFilter(p, 'meter', state.filters.meter)) state.filters.meter = '전체';
    state.reviewOnly = false;
    if (state.level !== '전체' && p.level !== state.level) {
      state.level = p.level;
      $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.level === p.level));
    }
    render(); syncExamNote();
    const i = state.list.findIndex((x) => x.no === no);
    if (i < 0) return false;
    openModal(i, 'main');
    return true;
  }
  function openPracticeDeep(codeOrNo) {
    const p = typeof codeOrNo === 'number'
      ? PRACTICE.find((x) => x.no === codeOrNo)
      : PRACTICE.find((x) => String(x.code).toLowerCase() === String(codeOrNo).toLowerCase());
    if (!p) return false;
    if (currentViewName() !== 'practice') showView('practice');
    if (state.pKind !== 'all' && p.kind !== state.pKind) state.pKind = 'all';
    if (state.pType !== 'all' && p.cats.indexOf(state.pType) < 0) state.pType = 'all';
    if (state.pStars !== 'all' && p.band !== state.pStars) state.pStars = 'all';
    state.pReview = false;
    renderPractice();
    state.practice = pFiltered();
    const i = state.practice.findIndex((x) => x.no === p.no);
    if (i < 0) return false;
    openModal(i, 'practice');
    return true;
  }
  function openPieceLink(key) {
    if (!key) return false;
    const k = String(key).trim();
    if (/^\d+$/.test(k)) {
      const n = Number(k);
      if (pieces.some((p) => p.no === n)) return openPieceDeep(n);
      const pp = PRACTICE.find((x) => x.no === n);
      return pp ? openPracticeDeep(pp.code) : false;
    }
    const code = k.toUpperCase();
    if (PRACTICE.some((x) => String(x.code).toUpperCase() === code)) return openPracticeDeep(code);
    return false;
  }
  function openHit(i) {
    const r = qHits[i];
    if (!r) return;
    closeSearch();
    if (qInput && qInput.blur) qInput.blur();
    if (r.type === 'piece') openPieceDeep(r.item.no);
    else if (r.type === 'practice') openPracticeDeep(r.item.code);
    else if (r.href) location.href = r.href;
  }
  if (qInput) {
    qInput.addEventListener('input', () => paintSearch(qInput.value));
    qInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' && qHits.length) { qActive = (qActive + 1) % qHits.length; paintQActive(); e.preventDefault(); }
      else if (e.key === 'ArrowUp' && qHits.length) { qActive = (qActive - 1 + qHits.length) % qHits.length; paintQActive(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); openHit(qActive >= 0 ? qActive : 0); }
      else if (e.key === 'Escape') { qInput.value = ''; paintSearch(''); }
    });
  }
  if (qClear) qClear.addEventListener('click', () => { if (qInput) { qInput.value = ''; qInput.focus(); } paintSearch(''); });
  const qGo = $('#qGo');
  if (qGo) qGo.addEventListener('click', () => { if (qHits.length) openHit(qActive >= 0 ? qActive : 0); else if (qInput) qInput.focus(); });
  if (qPanel) qPanel.addEventListener('click', (e) => {
    const b = e.target.closest('.q-item');
    if (b) openHit(Number(b.dataset.qi));
  });
  document.addEventListener('click', (e) => {
    if (qPanel && !qPanel.hidden && !e.target.closest('#qbar')) closeSearch();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (modal.classList.contains('is-open')) return;
    if (qInput) { e.preventDefault(); qInput.focus(); if (qInput.select) qInput.select(); }
  });

  /* ---------------- S2 학습 노트 대시보드 ---------------- */
  function dateShift(d, n) {
    const t = new Date(d + 'T12:00:00');
    t.setDate(t.getDate() + n);
    return todayStr(t);
  }
  function pct1(a, b) { return b ? Math.round((a / b) * 1000) / 10 : 0; }
  function studyStreak(dates) {
    const set = new Set((dates || []).filter(Boolean));
    let cur = 0, d = todayStr();
    if (!set.has(d)) d = dateShift(d, -1);
    while (set.has(d)) { cur++; d = dateShift(d, -1); }
    const all = Array.from(set).sort();
    return { cur, total: all.length, last: all.length ? all[all.length - 1] : '' };
  }
  function renderStudy() {
    const boxK = $('#stKpis');
    if (!boxK) return;
    const pDone = pieces.filter((p) => isDone(p.no)).length;
    const pStar = pieces.filter((p) => isStar(p.no)).length;
    const prDone = PRACTICE.filter((p) => isDone(p.no)).length;
    const prStar = PRACTICE.filter((p) => isStar(p.no)).length;
    const H = PROG.assessHistory || [];
    const hf = H.filter((x) => x.result === 'perfect').length;
    const hr = H.filter((x) => x.result === 'rhythm').length;
    const hp = H.filter((x) => x.result === 'pitch').length;
    const dates = [];
    Object.keys(PROG.done).forEach((no) => { if (PROG.done[no]) dates.push(PROG.done[no]); });
    H.forEach((x) => { if (x && x.date) dates.push(x.date); });
    const st = studyStreak(dates);

    boxK.innerHTML = [
      [pct1(pDone, pieces.length) + '%', '초견연습 완료', pDone + ' / ' + pieces.length + '곡'],
      [pct1(prDone, PRACTICE.length) + '%', '실전·모의고사 완료', prDone + ' / ' + PRACTICE.length + '곡'],
      [String(pStar + prStar), '★ 다시 볼 곡', '초견 ' + pStar + ' · 실전 ' + prStar],
      [st.cur + '일', '연속 학습', st.total ? ('기록 ' + st.total + '일 · 마지막 ' + st.last) : '아직 기록이 없습니다']
    ].map(([v, k, s]) => `<div class="st-kpi"><b>${v}</b><span>${k}</span><i>${s}</i></div>`).join('');

    const elP = $('#stPieces');
    if (elP) {
      elP.innerHTML = ['초급', '중급', '고급'].map((name) => {
        const list = pieces.filter((p) => p.level === name);
        const done = list.filter((p) => isDone(p.no)).length;
        return `<div class="st-row"><span class="st-lb">${name}</span><span class="st-bar"><i style="width:${pct1(done, list.length)}%"></i></span><span class="st-num">${done} / ${list.length}</span></div>`;
      }).join('') + `<p class="st-sub">완료 ${pDone}곡 · ★ 다시 보기 ${pStar}곡 · 남은 곡 ${pieces.length - pDone}곡</p>`;
    }

    const elPr = $('#stPractice');
    if (elPr) {
      elPr.innerHTML = [['real', '실전 연습 100곡'], ['mock', '모의고사 150곡']].map(([k, label]) => {
        const list = PRACTICE.filter((p) => p.kind === k);
        const done = list.filter((p) => isDone(p.no)).length;
        return `<div class="st-row"><span class="st-lb">${label}</span><span class="st-bar"><i style="width:${pct1(done, list.length)}%"></i></span><span class="st-num">${done} / ${list.length}</span></div>`;
      }).join('') + `<p class="st-sub">완료 ${prDone}곡 · ★ 다시 보기 ${prStar}곡 · 자가진단 ${H.length}회 (완벽 ${hf} · 리듬 ${hr} · 음정 ${hp})</p>`;
    }

    const elW = $('#stWeak');
    if (elW) {
      const tally = (arr) => {
        const m = {};
        arr.forEach((k) => { if (k) m[k] = (m[k] || 0) + 1; });
        return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 4);
      };
      const bad = H.filter((x) => x.result && x.result !== 'perfect');
      const byKey = tally(bad.map((x) => x.key));
      const meterOf = (no) => {
        const q = pieces.find((p) => p.no === no) || PRACTICE.find((p) => p.no === no);
        if (!q) return '';
        return (q.meters && q.meters.length ? q.meters[0] : '') || String(q.meterTxt || '').split('·')[0].split(' ')[0];
      };
      const byMeter = tally(bad.map((x) => meterOf(x.no)));
      const pills = (pairs, cls) => pairs.length
        ? pairs.map(([k, v]) => `<span class="st-pill ${cls}">${hq(k)} <i>${v}회</i></span>`).join('')
        : '<span class="st-none">아직 없습니다</span>';
      elW.innerHTML = `<div class="st-wrow"><span class="st-wlb">조표</span><div class="st-pills">${pills(byKey, 'key')}</div></div>`
        + `<div class="st-wrow"><span class="st-wlb">박자</span><div class="st-pills">${pills(byMeter, 'meter')}</div></div>`
        + `<p class="st-sub">자가진단에서 ‘리듬 흔들림’·‘음정·역취 아쉬움’으로 남긴 곡 기준입니다.</p>`;
    }

    const elR = $('#stRecent');
    if (elR) {
      const rows = H.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 8);
      if (!rows.length) {
        elR.innerHTML = '<p class="st-none">아직 자가진단 기록이 없습니다. 곡을 열어 실전 테스트를 마치면 여기에 쌓입니다.</p>';
      } else {
        elR.innerHTML = '<ul class="st-list">' + rows.map((x) => {
          const nm = x.code && /^[PM]/.test(x.code) ? x.code : (x.no + '번');
          const label = ASSESS_LABEL[x.result] || x.result;
          return `<li><span class="st-date">${hq(x.date)}</span><button type="button" class="st-link" data-open-no="${x.no}">${hq(nm)}</button><span class="st-res ${hq(x.result)}">${hq(label)}</span>${x.key ? `<span class="st-key">${hq(x.key)}</span>` : ''}</li>`;
        }).join('') + '</ul>';
        $$('.st-link', elR).forEach((b) => b.addEventListener('click', () => openNoDeep(Number(b.dataset.openNo))));
      }
    }
  }

  /* 다른 화면·도구에서 쓰는 최소 인터페이스 */
  window.LoungeApp = {
    openPieceByNo,
    startExamRandom,
    startMockRandom: startPracticeRandom,
    nextRandom: (excludeNo) => (state.src === 'practice'
      ? startPracticeRandom(excludeNo) : startExamRandom(excludeNo)),
    examPool: () => examPool().map((p) => p.no),
    mockPool: () => pFiltered().map((p) => p.no),
    // 악보 모달에서 '실전 테스트'를 누를 때 실전·모의고사 탭의 준비 시간·시작 방식을 따른다
    examPrefs: () => (state.src === 'practice' ? { prep: pPrep(), mode: pMode() } : null),
    setPracticeKind: (kind) => { state.pKind = kind; renderPractice(); },
    // S1·S2 (2026-12-23)
    searchEntries, openPieceLink, openPieceDeep, openPracticeDeep, openNoDeep,
    renderStudy, collectBackup, importBackupText
  };

  render();
  renderRoadmap();
  if (PRACTICE.length) {
    const facts = $('#practiceFacts');
    if (facts) {
      const bars = PRACTICE.map((p) => p.bars);
      const n = (c) => PRACTICE.filter((p) => p.cats.indexOf(c) >= 0).length;
      facts.innerHTML = [
        `<span class="stat"><b>${PRACTICE.length}</b>곡 (실전 100 + 모의 150)</span>`,
        `<span class="stat">♭×3(E♭) <b>${PR_META.eb}</b>곡 · <b>${Math.round(PR_META.eb / PRACTICE.length * 100)}%</b></span>`,
        `<span class="stat">리듬·연음 <b>${n('rhythm')}</b> · 변박·역취 <b>${n('byeon')}</b> · 종합 <b>${n('comp')}</b></span>`,
        `<span class="stat">별 <b>1.0 ~ 5.0</b></span>`,
        `<span class="stat"><b>${Math.min(...bars)}~${Math.max(...bars)}</b>마디</span>`
      ].join('');
    }
    renderPractice();
  }
  renderStudy();
  // 첫 화면 해시 — 딥링크(#piece-132 · #piece-P001)가 먼저, 그 밖에는 보기(#study·#sanjo…)를 연다
  const pk0 = parsePieceHash(location.hash);
  if (pk0) {
    if (history.replaceState) history.replaceState({ view: currentViewName() }, '', '#' + currentViewName());
    openPieceLink(pk0);
  } else {
    const h0 = viewFromHash();
    const rawHash = location.hash.replace('#', '');
    if (h0 !== 'scores') showView(h0, { fromHistory: true });
    if (h0 === 'practice') applyLegacyKind(rawHash);
  }
})();
