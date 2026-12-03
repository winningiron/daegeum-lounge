/* 대금이 오피스 — 현황판 스크립트 */
(function () {
  'use strict';

  var STORE_KEY = 'daegeum-office.agents.v1';
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];

  var state = {
    data: null,
    tab: 'home',
    day: null,
    agents: []
  };

  var el = {};

  /* ---------- 유틸 ---------- */
  function $(id) { return document.getElementById(id); }

  function pad(n) { return String(n).padStart(2, '0'); }

  function ymd(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function parseYmd(s) {
    var p = String(s).split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function mdLabel(s) {
    var p = String(s).split('-');
    return Number(p[1]) + '.' + pad(Number(p[2]));
  }

  function stampLabel(iso) {
    if (!iso) return '–';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '–';
    return pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var PILL = {
    '진행': 'run', '대기': 'wait', '예정': 'wait', '완료': 'done', '오류': 'err',
    '운영': 'done', '기한': 'due', '반복': 'rep', '안내': 'rep'
  };

  var CHIP = { '완료': 'done', '예정': 'soon', '기한': 'due', '대기': 'wait', '진행': 'soon' };

  function pillClass(status) { return 'pill ' + (PILL[status] || 'wait'); }
  function stateClass(status) { return 'state s-' + (PILL[status] || 'wait'); }
  function chipClass(status) { return 'chip ' + (CHIP[status] || 'wait'); }

  function toast(msg) {
    var t = el.toast;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(t._timer);
    t._timer = setTimeout(function () { t.hidden = true; }, 2000);
  }

  /* ---------- 계산 ---------- */
  function todayISO() { return ymd(new Date()); }

  function isToday(item) {
    if (item.date === todayISO()) return true;
    if (!item.date && item.repeat === '매일') return true;
    return false;
  }

  function stats() {
    var d = state.data;
    var channels = d.channels || [];
    var schedules = d.schedules || [];
    var active = 0;
    channels.forEach(function (c) {
      ((c.detail && c.detail.rows) || []).forEach(function (r) {
        if (['진행', '대기', '예정', '기한'].indexOf(r.state) !== -1) active++;
      });
    });
    var today = schedules.filter(isToday).length;
    return {
      channels: channels.length,
      schedules: schedules.length,
      active: active,
      today: today,
      agents: state.agents.length
    };
  }

  function fillHeadline(tpl, s) {
    return String(tpl || '')
      .replace(/\{today\}/g, s.today)
      .replace(/\{schedules\}/g, s.schedules)
      .replace(/\{active\}/g, s.active)
      .replace(/\{channels\}/g, s.channels)
      .replace(/\{agents\}/g, s.agents);
  }

  function headlineHTML(text) {
    return esc(text).replace(/(\d+\s*(?:건|곳|개))/g, '<b>$1</b>');
  }

  /* ---------- 홈 ---------- */
  function renderHome() {
    var d = state.data;
    var s = stats();

    el.headline.innerHTML = headlineHTML(fillHeadline(d.headline, s));
    $('m-channels').textContent = s.channels;
    $('m-schedules').textContent = s.schedules;
    $('m-active').textContent = s.active;
    $('m-agents').textContent = s.agents;
    $('channels-sub').textContent = s.channels + '개 영역 운영 중';
    $('stamp').textContent = stampLabel(d.updated_at);

    /* 영역 카드 */
    el.channels.innerHTML = (d.channels || []).map(function (c) {
      var items = (c.items || []).map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
      return '' +
        '<article class="ch tone-' + esc(c.tone) + '">' +
          '<div class="ch-head">' +
            '<div class="ch-name"><span class="em">' + esc(c.emoji) + '</span><span>' + esc(c.name) + '</span></div>' +
            '<span class="ch-badge">' + esc(c.badge) + '</span>' +
          '</div>' +
          '<ul>' + items + '</ul>' +
          '<button class="ch-btn" type="button" data-channel="' + esc(c.id) + '">' +
            '<span>상세 보기</span><span class="arrow">→</span>' +
          '</button>' +
        '</article>';
    }).join('');

    /* 다른 AI 작업 */
    renderAgentRows(el.homeAgents, true);
  }

  function renderAgentRows(container, compact) {
    var agents = state.agents || [];
    if (!agents.length) {
      container.innerHTML = '<p class="empty-note">연동된 AI가 아직 없어요.</p>';
      return;
    }
    var rows = agents.map(function (a) {
      return '' +
        '<div class="agent-row">' +
          '<div class="agent-avatar">' + esc(a.emoji || '🤖') + '</div>' +
          '<div class="agent-main">' +
            '<div class="agent-name">' + esc(a.name) +
              '<span class="agent-role">' + esc(a.role || '') + '</span>' +
            '</div>' +
            '<div class="agent-task">' + esc(a.task || '상태 없음') + '</div>' +
          '</div>' +
          '<span class="' + pillClass(a.status) + '">' + esc(a.status || '대기') + '</span>' +
        '</div>';
    }).join('');

    var standby = agents.every(function (a) { return !a.updated_at; });
    var note = standby
      ? '<p class="empty-note">아직 올린 작업이 없어요. AI 연동 탭에서 규격을 복사해 전달하면 여기에 함께 표시됩니다.</p>'
      : '';
    container.innerHTML = rows + (compact ? note : '');
  }

  /* ---------- 일정 ---------- */
  function renderWeek() {
    var today = new Date();
    var base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var dates = [];
    for (var i = 0; i < 7; i++) {
      dates.push(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i));
    }
    var dated = {};
    (state.data.schedules || []).forEach(function (s) { if (s.date) dated[s.date] = true; });

    el.week.innerHTML = dates.map(function (d) {
      var iso = ymd(d);
      var cls = ['day'];
      if (iso === todayISO()) cls.push('today');
      if (d.getDay() === 0) cls.push('sun');
      if (d.getDay() === 6) cls.push('sat');
      if (dated[iso]) cls.push('has');
      if (state.day === iso) cls.push('sel');
      return '<button type="button" class="' + cls.join(' ') + '" data-day="' + iso + '" aria-label="' +
        (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()] + '요일">' +
        '<span class="dw">' + DAYS[d.getDay()] + '</span>' +
        '<span class="dn">' + d.getDate() + '</span>' +
        '<span class="dd"></span>' +
      '</button>';
    }).join('');
  }

  function schedRow(s, isTodayRow) {
    var chips = '';
    if (s.date && s.date !== todayISO()) {
      var dd = parseYmd(s.date);
      chips += '<span class="chip">' + (dd.getMonth() + 1) + '.' + pad(dd.getDate()) +
        ' (' + DAYS[dd.getDay()] + ')</span>';
    }
    if (s.repeat) chips += '<span class="chip">' + esc(s.repeat) + '</span>';
    chips += '<span class="' + chipClass(s.state) + '">' + esc(s.state) + '</span>';

    var timeLabel = (s.time && s.time !== '—') ? s.time : (s.state === '기한' ? '기한' : '미정');
    return '' +
      '<article class="sched' + (isTodayRow ? ' today' : '') + '">' +
        '<div class="t">' + esc(timeLabel) + '</div>' +
        '<div class="body">' +
          '<div class="title">' + esc(s.title) + '</div>' +
          (s.note ? '<div class="note">' + esc(s.note) + '</div>' : '') +
          '<div class="meta">' + chips + '</div>' +
        '</div>' +
      '</article>';
  }

  function group(title, items, isTodayGroup) {
    if (!items.length) return '';
    return '<section class="sched-group"><h3>' + esc(title) + '</h3>' +
      items.map(function (s) { return schedRow(s, isTodayGroup); }).join('') + '</section>';
  }

  function byTime(a, b) { return String(a.time || '99').localeCompare(String(b.time || '99')); }

  function renderSchedule() {
    var all = (state.data.schedules || []).slice();
    var tISO = todayISO();
    var todayDate = new Date();
    var html = '';

    var filter = $('day-filter');
    if (state.day) {
      var d = parseYmd(state.day);
      var label = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + DAYS[d.getDay()] + ')';
      $('day-filter-label').textContent = label + ' 일정';
      filter.hidden = false;
      var dayItems = all.filter(function (s) {
        if (s.date === state.day) return true;
        if (state.day === tISO && !s.date && s.repeat === '매일') return true;
        return false;
      }).sort(byTime);
      html = dayItems.length
        ? group(label, dayItems, state.day === tISO)
        : '<p class="empty-note" style="padding:18px 4px">이날은 등록된 일정이 없어요.</p>';
    } else {
      filter.hidden = true;
      var todayItems = all.filter(isToday).sort(byTime);
      var upcoming = all.filter(function (s) { return s.date && s.date > tISO; })
        .sort(function (a, b) {
          if (a.date !== b.date) return a.date < b.date ? -1 : 1;
          return byTime(a, b);
        });
      var waiting = all.filter(function (s) { return !s.date && s.repeat !== '매일'; });

      var todayTitle = (todayDate.getMonth() + 1) + '월 ' + todayDate.getDate() + '일 (' + DAYS[todayDate.getDay()] + ') · 오늘';
      html += group(todayTitle, todayItems, true);
      html += group('이번 주 예정', upcoming, false);
      html += group('대기 중', waiting, false);
      if (!html) html = '<p class="empty-note" style="padding:18px 4px">등록된 일정이 없어요.</p>';
    }

    el.scheduleList.innerHTML = html;
  }

  /* ---------- AI 연동 ---------- */
  function agentSummary() {
    var agents = state.agents || [];
    var running = agents.filter(function (a) { return a.status === '진행'; }).length;
    var done = agents.filter(function (a) { return a.status === '완료'; }).length;
    var waiting = agents.length - running - done;
    $('agent-summary').innerHTML = '' +
      '<div class="agent-row" style="padding-top:2px">' +
        '<div class="agent-avatar" style="background:#FFF4D9;font-size:16px">🤝</div>' +
        '<div class="agent-main">' +
          '<div class="agent-name">연동 AI ' + agents.length + '곳' +
            '<span class="agent-role">status.json</span></div>' +
          '<div class="agent-task">진행 ' + running + ' · 완료 ' + done + ' · 대기 ' + waiting + '</div>' +
        '</div>' +
      '</div>' +
      '<p class="empty-note">다른 AI가 올린 작업 상태는 홈 화면에도 함께 표시됩니다.</p>';
  }

  function renderAgentCards() {
    el.agentCards.innerHTML = (state.agents || []).map(function (a) {
      return '' +
        '<article class="agent-card">' +
          '<div class="head">' +
            '<div class="agent-avatar">' + esc(a.emoji || '🤖') + '</div>' +
            '<div style="flex:1;min-width:0">' +
              '<div class="full-name">' + esc(a.name) + '</div>' +
              '<div class="full-role">' + esc(a.role || '작업 파트너') + '</div>' +
            '</div>' +
            '<span class="' + pillClass(a.status) + '">' + esc(a.status || '대기') + '</span>' +
          '</div>' +
          '<p class="task">' + esc(a.task || '아직 상태를 올리지 않았어요.') + '</p>' +
          '<p class="stamp">' + (a.updated_at ? '업데이트 ' + stampLabel(a.updated_at) : '업데이트 기록 없음') + '</p>' +
        '</article>';
    }).join('');
  }

  var SPEC_OBJ = {
    agents: [
      {
        id: 'muse',
        name: '뮤즈',
        emoji: '🎨',
        role: '악보 사보·수정',
        status: '진행',
        task: '검수 중인 작업 이름 (40자 이내)',
        updated_at: '2026-12-01T10:30:00+09:00'
      }
    ]
  };

  function specText() { return JSON.stringify(SPEC_OBJ, null, 2); }

  function highlightJSON(text) {
    return text.split('\n').map(function (line) {
      var m = line.match(/^(\s*)"([A-Za-z0-9_]+)"\s*:\s*(.*)$/);
      if (m) {
        var val = m[3];
        if (/^".*"/.test(val)) {
          return esc(m[1]) + '<span class="k">"' + esc(m[2]) + '"</span>: <span class="s">' + esc(val) + '</span>';
        }
        return esc(m[1]) + '<span class="k">"' + esc(m[2]) + '"</span>: ' + esc(val);
      }
      return esc(line);
    }).join('\n');
  }

  var GUIDE = [
    '[대금이 오피스 연동 규칙]',
    '지금 맡고 있는 작업 상태를 아래 JSON 형식으로 정리해 전달해 주세요.',
    '',
    '- status 는 진행 / 대기 / 완료 / 오류 중 하나만 씁니다.',
    '- task 는 지금 하는 일을 40자 이내 한 줄로 적습니다.',
    '- 이름·연락처·주소·금액 같은 개인정보는 넣지 않습니다. 작업 이름과 상태만 적습니다.',
    '- 한 번에 최대 3건까지만 올립니다.',
    '- updated_at 은 한국 시간 ISO 형식(예: 2026-12-01T10:30:00+09:00)으로 적습니다.',
    '',
    '형식:',
    '{ "agents": [ { "id": "muse", "name": "뮤즈", "emoji": "🎨",',
    '  "role": "악보 사보·수정", "status": "진행",',
    '  "task": "작업 이름", "updated_at": "2026-12-01T10:30:00+09:00" } ] }'
  ].join('\n');

  function renderAgentsTab() {
    agentSummary();
    renderAgentCards();
    $('spec-code').innerHTML = highlightJSON(specText());
    $('guide-text').textContent = GUIDE;
  }

  /* ---------- 모달 ---------- */
  function openChannel(id) {
    var c = (state.data.channels || []).filter(function (x) { return x.id === id; })[0];
    if (!c) return;
    $('modal-em').textContent = c.emoji || '📌';
    $('modal-title').textContent = c.name;
    $('modal-badge').textContent = c.badge || '';
    $('modal-badge').className = 'chip';
    $('modal-intro').textContent = (c.detail && c.detail.intro) || '';
    $('modal-rows').innerHTML = ((c.detail && c.detail.rows) || []).map(function (r) {
      return '' +
        '<div class="row">' +
          '<div class="rl"><span>' + esc(r.label) + '</span>' +
            '<span class="' + stateClass(r.state) + '">' + esc(r.state) + '</span></div>' +
          '<div class="rv">' + esc(r.value) + '</div>' +
        '</div>';
    }).join('');
    el.modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('modal-close').focus();
  }

  function closeModal() {
    el.modal.hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------- 탭 ---------- */
  function setTab(name) {
    state.tab = name;
    ['home', 'schedule', 'agents'].forEach(function (t) {
      $('view-' + t).hidden = t !== name;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.setAttribute('aria-selected', b.dataset.tab === name ? 'true' : 'false');
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    if (name === 'schedule') renderSchedule();
    if (name === 'agents') renderAgentsTab();
  }

  /* ---------- 저장된 AI 상태 ---------- */
  function loadLocalAgents() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.length) return null;
      return parsed;
    } catch (e) {
      return null;
    }
  }

  function saveLocalAgents(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { /* 무시 */ }
  }

  function clearLocalAgents() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* 무시 */ }
  }

  function applyAgentsPayload(text) {
    var data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      toast('JSON 형식이 아니에요. 다시 확인해 주세요.');
      return false;
    }
    var list = Array.isArray(data) ? data : (data && data.agents);
    if (!Array.isArray(list) || !list.length) {
      toast('agents 목록을 찾지 못했어요.');
      return false;
    }
    var clean = list.slice(0, 3).map(function (a, i) {
      return {
        id: String(a.id || 'agent-' + (i + 1)),
        name: String(a.name || '이름 없음').slice(0, 20),
        emoji: String(a.emoji || '🤖').slice(0, 4),
        role: String(a.role || '').slice(0, 24),
        status: ['진행', '대기', '완료', '오류'].indexOf(a.status) !== -1 ? a.status : '대기',
        task: String(a.task || '상태 없음').slice(0, 60),
        updated_at: a.updated_at || null
      };
    });
    state.agents = clean;
    saveLocalAgents(clean);
    renderHome();
    renderAgentsTab();
    toast(clean.length + '곳 상태를 반영했어요.');
    return true;
  }

  /* ---------- 복사 ---------- */
  function copy(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast(okMsg); }
      catch (e) { toast('복사가 안 됐어요. 길게 눌러 복사해 주세요.'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }).catch(fallback);
    } else {
      fallback();
    }
  }

  /* ---------- 이벤트 ---------- */
  function bind() {
    el.channels.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-channel]');
      if (btn) openChannel(btn.dataset.channel);
    });

    document.querySelectorAll('.tab').forEach(function (b) {
      b.addEventListener('click', function () { setTab(b.dataset.tab); });
    });

    el.week.addEventListener('click', function (e) {
      var b = e.target.closest('[data-day]');
      if (!b) return;
      state.day = state.day === b.dataset.day ? null : b.dataset.day;
      renderWeek();
      renderSchedule();
    });

    $('day-filter-clear').addEventListener('click', function () {
      state.day = null;
      renderWeek();
      renderSchedule();
    });

    $('modal-close').addEventListener('click', closeModal);
    el.modal.addEventListener('click', function (e) {
      if (e.target === el.modal) closeModal();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !el.modal.hidden) closeModal();
    });

    $('copy-spec').addEventListener('click', function () { copy(specText(), '연동 규격을 복사했어요.'); });
    $('copy-guide').addEventListener('click', function () { copy(GUIDE, 'AI에게 줄 지시문을 복사했어요.'); });

    $('apply-paste').addEventListener('click', function () {
      var v = $('paste-box').value.trim();
      if (!v) { toast('붙여넣은 내용이 없어요.'); return; }
      if (applyAgentsPayload(v)) $('paste-box').value = '';
    });

    $('reset-paste').addEventListener('click', function () {
      clearLocalAgents();
      state.agents = (state.data.external_agents || []).slice();
      renderHome();
      renderAgentsTab();
      toast('처음 상태로 돌렸어요.');
    });
  }

  /* ---------- 시작 ---------- */
  function boot() {
    el.headline = $('headline');
    el.channels = $('channels');
    el.week = $('week');
    el.scheduleList = $('schedule-list');
    el.homeAgents = $('home-agents');
    el.agentCards = $('agent-cards');
    el.modal = $('modal');
    el.toast = $('toast');

    fetch('status.json', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('status.json ' + r.status);
        return r.json();
      })
      .then(function (data) {
        state.data = data;
        state.agents = loadLocalAgents() || (data.external_agents || []).slice();

        var live = $('live-label');
        if (data.updated_at) {
          var d = new Date(data.updated_at);
          if (!isNaN(d.getTime())) {
            live.textContent = 'LIVE · ' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
          }
        }

        renderHome();
        renderWeek();
        renderSchedule();
        bind();
      })
      .catch(function (err) {
        document.querySelector('#view-home').innerHTML =
          '<div class="app-skeleton">현황판 데이터(status.json)를 불러오지 못했어요.<br>' +
          '잠시 뒤 새로고침해 주세요.<br><span style="font-size:10px;opacity:.6">' + esc(err.message) + '</span></div>';
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
