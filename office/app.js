/* 대금이 오피스 · app.js (v2, 2026-12-04 전면 개편) */
(function () {
  'use strict';

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const S = {
    status: null,
    feed: null,
    agents: [],
    tab: 'home',
    day: null,
    agenda: 'all',
    person: 'all'
  };

  const MEMBER_COLOR = {
    '승철 님': '#FBD9CF',
    '피클': '#F7E3B8',
    '뮤즈': '#E4DBF8',
    '부이': '#CFEDE6',
    '제미나이': '#D8E4FA',
    '키링': '#F8DFC4',
    '큐': '#DBEECB',
    '셋톡 알림': '#EFE7DD'
  };

  const STORE_KEY = 'daegeumi-office-agents-v2';
  const LINK_STORE = 'office_private_links';

  /* ---------- 바로가기 목록 ---------- */
  const PUBLIC_LINKS = [
    {
      id: 'daegeum', emoji: '🎼', short: '대금 명인', name: '대금 명인 라운지', tone: 'rose',
      sub: '초견연습 460 · 실전·모의고사 250 · 창작·정악·산조', tiny: '460+250곡',
      desc: '대금 연주를 위한 모든 악보를 한곳에. 초견연습 460곡·실전·모의고사 250곡에 창작 28·정악 24·산조 4종·악보함 7종을 더했습니다.',
      url: 'https://winningiron.github.io/daegeum-lounge/'
    },
    {
      id: 'haegeum', emoji: '🎻', short: '해금 초견', name: '해금 초견 라운지', tone: 'teal',
      sub: '초견연습 360 · 실전·모의고사 250', tiny: '360+250곡',
      desc: '해금 초견 360곡에 실전·모의고사 250곡을 더한 라운지. 대금 라운지를 기준으로 다시 만들었습니다.',
      url: 'https://winningiron.github.io/haegeum-lounge/'
    },
    {
      id: 'sae', emoji: '📄', short: '대금 연습실', name: '승철 님 대금 연습실', tone: 'amber',
      sub: '《대금독주곡 새》 악보 PDF', tiny: '《새》 연습',
      desc: '악보 원본을 그대로 띄우고 플레이백·메트로놈·속도 조절로 따라가는 개인 연습 페이지입니다.',
      url: 'https://winningiron.github.io/daegeum-lounge/sae/'
    },
    {
      id: 'muse', emoji: '🎨', short: '해금 프로', name: '해금 초견 프로 (Muse)', tone: 'violet',
      sub: '뮤즈 작업본', tiny: '뮤즈 작업본',
      desc: '뮤즈가 만들고 검수하는 해금 초견 사보 프로젝트입니다.',
      url: 'https://winningiron.github.io/haegeum-sightreading-pro/'
    }
  ];

  const PRIVATE_LINKS = [
    {
      key: 'lounge', emoji: '🏛️', short: '경기시나위', name: '경기시나위 단원 라운지', tone: 'blue',
      sub: '전용 키 링크 필요', tiny: '전용 링크',
      desc: '연습일정·진행공연·식단·악단공지·연락처·아트센터 조직도를 한 화면에 모은 단원 업무용 라운지입니다.',
      intro: '악단 라운지는 열쇠가 붙은 전용 주소로 열립니다. 대금이가 보내 준 전용 링크를 그대로 붙여넣어 주세요. 이 기기 저장소에만 남고 공개 페이지에는 올라가지 않습니다.',
      hint: '열쇠(#k=…)까지 포함한 주소 전체를 붙여넣으면 됩니다.'
    },
    {
      key: 'settok', emoji: '💬', short: '셋톡 회의', name: '셋톡 AI 회의 라운지', tone: 'green',
      sub: '비공개 방 주소 필요', tiny: '전용 링크',
      desc: '승철 님과 AI 6명이 10분 간격으로 회의하는 셋톡 방입니다. 작업 지시와 검수를 같은 방에서 주고받습니다.',
      intro: '셋톡 방은 주소를 아는 사람만 들어가는 비공개 방입니다. 대금이가 보내 준 방 링크를 붙여넣어 주세요. 이 기기 저장소에만 남습니다.',
      hint: '방 주소(https://…) 전체를 붙여넣으면 됩니다.'
    }
  ];

  const ALL_LINKS = PUBLIC_LINKS.concat(PRIVATE_LINKS);

  function isHttpUrl(u) { return /^https?:\/\/\S+$/i.test(String(u || '').trim()); }
  function readPrivateLinks() {
    try {
      const raw = localStorage.getItem(LINK_STORE);
      const o = raw ? JSON.parse(raw) : null;
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }
  function writePrivateLink(key, url) {
    const o = readPrivateLinks();
    if (url) o[key] = url; else delete o[key];
    try { localStorage.setItem(LINK_STORE, JSON.stringify(o)); } catch (e) {}
    return o;
  }
  function linkUrl(key) {
    const v = readPrivateLinks()[key];
    return isHttpUrl(v) ? String(v).trim() : '';
  }

  /* ---------- 유틸 ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function md(s) {
    return esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(str) {
    if (!str) return null;
    const [y, m, d] = str.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }
  function fmtStamp(iso) {
    if (!iso) return '–';
    const d = new Date(iso);
    if (isNaN(d)) return iso;
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }
  function firstLine(text) {
    return String(text || '').replace(/\*\*/g, '').replace(/`/g, '')
      .split('\n').filter(Boolean)[0] || '';
  }
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2000);
  }
  function copy(text, msg) {
    const done = () => toast(msg || '복사했어요');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallback());
    } else { fallback(); }
    function fallback() {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('복사하지 못했어요'); }
      document.body.removeChild(ta);
    }
  }

  /* ---------- 탭 ---------- */
  const TABS = ['home', 'links', 'meeting', 'schedule', 'agents'];
  function setTab(tab, push) {
    if (!TABS.includes(tab)) tab = 'home';
    S.tab = tab;
    $$('.tab').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $$('.view').forEach(v => { v.hidden = v.id !== 'view-' + tab; });
    if (push !== false) {
      try { history.replaceState(null, '', '#' + tab); } catch (e) {}
    }
    window.scrollTo(0, 0);
  }

  /* ---------- 불러오기 ---------- */
  async function boot() {
    let status = null;
    let feed = null;
    try {
      status = await fetch('status.json', { cache: 'no-store' }).then(r => r.json());
    } catch (e) {
      status = null;
    }
    try {
      feed = await fetch('settok-feed.json', { cache: 'no-store' }).then(r => r.json());
    } catch (e) {
      feed = null;
    }
    S.status = status;
    S.feed = feed;
    S.agents = mergeAgents((status && status.external_agents) || [], loadLocalAgents());
    const fromHash = captureSavedLinks();
    renderAll();
    const h = location.hash.replace('#', '');
    setTab(TABS.includes(h) ? h : 'home', false);
    if (fromHash) toast('전용 링크를 이 기기에 저장했어요');
  }

  /* ---------- 전용 링크 저장·해시 처리 ---------- */
  function captureSavedLinks() {
    const raw = location.hash.replace(/^#/, '');
    let hashParams = null;
    if (raw.indexOf('=') !== -1) {
      try { hashParams = new URLSearchParams(raw); } catch (e) { hashParams = null; }
    }
    let searchParams = null;
    try { searchParams = new URLSearchParams(location.search); } catch (e) { searchParams = null; }

    let saved = 0;
    PRIVATE_LINKS.forEach(l => {
      let v = hashParams ? (hashParams.get(l.key) || '').trim() : '';
      if (!isHttpUrl(v) && searchParams) v = (searchParams.get(l.key) || '').trim();
      if (isHttpUrl(v)) { writePrivateLink(l.key, v); saved++; }
    });
    if (!saved) return false;

    try {
      const u = new URL(location.href);
      PRIVATE_LINKS.forEach(l => u.searchParams.delete(l.key));
      u.hash = '';
      history.replaceState(null, '', u.pathname + (u.search || ''));
    } catch (e) {
      try { history.replaceState(null, '', location.pathname); } catch (e2) {}
    }
    return true;
  }

  function loadLocalAgents() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      const data = JSON.parse(raw);
      return Array.isArray(data) ? data : (data.agents || []);
    } catch (e) { return []; }
  }
  function saveLocalAgents(list) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function mergeAgents(base, extra) {
    const map = new Map();
    (base || []).forEach(a => map.set(a.id || a.name, Object.assign({}, a)));
    (extra || []).forEach(a => {
      const key = a.id || a.name;
      map.set(key, Object.assign({}, map.get(key) || {}, a));
    });
    return Array.from(map.values());
  }

  /* ---------- 전체 렌더 ---------- */
  function renderAll() {
    const st = S.status || {};
    const feed = S.feed;

    const upd = st.updated_at ? new Date(st.updated_at) : null;
    const liveLabel = upd && !isNaN(upd) ? `LIVE · ${pad(upd.getMonth() + 1)}.${pad(upd.getDate())}` : 'LIVE';
    $('#live-label').textContent = liveLabel;
    $('#stamp').textContent = fmtStamp(st.updated_at);
    const s2 = $('#stamp-2');
    if (s2) s2.textContent = fmtStamp(st.updated_at);

    const schedules = st.schedules || [];
    const channels = st.channels || [];
    const aiCount = feed && feed.members ? feed.members.filter(m => m.kind !== 'human').length : S.agents.length;

    const todayKey = dayKey(new Date());
    const todayCount = schedules.filter(x => x.date === todayKey).length;
    const activeCount = schedules.filter(x => ['진행', '대기', '예정', '기한'].includes(x.state)).length;
    const headlineTpl = st.headline || '오늘 챙길 일 {active}건, 회의 안건 {agendas}건을 보고 있어요!';
    const headline = headlineTpl
      .replace(/\{today\}/g, todayCount)
      .replace(/\{active\}/g, activeCount)
      .replace(/\{schedules\}/g, schedules.length)
      .replace(/\{channels\}/g, channels.length)
      .replace(/\{agents\}/g, aiCount)
      .replace(/\{agendas\}/g, feed && feed.agendas ? feed.agendas.filter(a => a.no > 0).length : 0);
    $('#headline').textContent = headline;

    $('#m-channels').textContent = channels.length || '–';
    $('#m-schedules').textContent = schedules.length || '–';
    $('#m-active').textContent = activeCount || '–';
    $('#m-agents').textContent = aiCount || '–';
    $('#channels-sub').textContent = channels.length ? `4개 영역 · 카드를 누르면 상세` : '';

    renderMeetingPreview();
    renderDock();
    renderLinks();
    renderChannels(channels);
    renderHomeAgents();
    renderMeeting();
    renderSchedule();
    renderAgentTab();
  }

  /* ---------- 바로가기 ---------- */
  function renderDock() {
    const el = $('#dock-grid');
    if (!el) return;
    el.innerHTML = ALL_LINKS.map(l => {
      const tone = 'tone-' + (l.tone || 'rose');
      if (l.key) {
        const url = linkUrl(l.key);
        if (url) {
          return `<a class="dock-tile ${tone}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">
            <span class="dock-em" aria-hidden="true">${esc(l.emoji)}</span>
            <span class="dock-label">${esc(l.short)}</span>
            <span class="dock-sub">전용 · 연결됨</span>
          </a>`;
        }
        return `<button class="dock-tile ${tone} locked" type="button" data-link-edit="${esc(l.key)}">
          <span class="dock-lock" aria-hidden="true">🔒</span>
          <span class="dock-em" aria-hidden="true">${esc(l.emoji)}</span>
          <span class="dock-label">${esc(l.short)}</span>
          <span class="dock-sub">링크 연결</span>
        </button>`;
      }
      return `<a class="dock-tile ${tone}" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">
        <span class="dock-em" aria-hidden="true">${esc(l.emoji)}</span>
        <span class="dock-label">${esc(l.short)}</span>
        <span class="dock-sub">${esc(l.tiny || l.sub)}</span>
      </a>`;
    }).join('');
  }

  function renderLinks() {
    const links = readPrivateLinks();
    const pub = $('#links-public');
    const pri = $('#links-private');
    if (!pub || !pri) return;
    pub.innerHTML = PUBLIC_LINKS.map(publicCardHtml).join('');
    pri.innerHTML = PRIVATE_LINKS.map(l => {
      const url = isHttpUrl(links[l.key]) ? String(links[l.key]).trim() : '';
      const connected = !!url;
      return `<article class="link-card tone-${esc(l.tone)}">
        <div class="lc-top">
          <span class="lc-em" aria-hidden="true">${esc(l.emoji)}</span>
          <div>
            <h3 class="lc-name">${esc(l.name)}</h3>
            <p class="lc-sub">${esc(l.sub)}</p>
          </div>
        </div>
        <p class="lc-desc">${esc(l.desc)}</p>
        <div class="lc-foot">
          <span class="lc-meta ${connected ? 'ok' : ''}">${connected ? '● 이 기기에 연결됨' : '○ 연결 안 됨'}</span>
          ${connected
            ? `<a class="lc-go" href="${esc(url)}" target="_blank" rel="noopener noreferrer">열기 →</a>
               <button class="lc-edit" type="button" data-link-edit="${esc(l.key)}">수정</button>`
            : `<button class="lc-go ghost" type="button" data-link-edit="${esc(l.key)}">링크 연결</button>`}
        </div>
      </article>`;
    }).join('');

    const connectedCount = PRIVATE_LINKS.filter(l => isHttpUrl(links[l.key])).length;
    const stat = $('#links-stat');
    if (stat) {
      stat.innerHTML = `<span>공개 <b>${PUBLIC_LINKS.length}</b>곳</span>`
        + `<span>전용 <b>${PRIVATE_LINKS.length}</b>곳</span>`
        + `<span>연결됨 <b>${connectedCount}</b>/${PRIVATE_LINKS.length}</span>`;
    }
  }

  function publicCardHtml(l) {
    return `<article class="link-card tone-${esc(l.tone)}">
      <div class="lc-top">
        <span class="lc-em" aria-hidden="true">${esc(l.emoji)}</span>
        <div>
          <h3 class="lc-name">${esc(l.name)}</h3>
          <p class="lc-sub">${esc(l.sub)}</p>
        </div>
      </div>
      <p class="lc-desc">${esc(l.desc)}</p>
      <div class="lc-foot">
        <span class="lc-meta">새 탭에서 열림</span>
        <a class="lc-go" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">열기 →</a>
      </div>
    </article>`;
  }

  /* ---------- 홈: 회의 미리보기 ---------- */
  function renderMeetingPreview() {
    const wrap = $('#agenda-mini');
    const latest = $('#meet-latest');
    const feed = S.feed;
    if (!feed) {
      wrap.innerHTML = '<div class="empty">회의 기록을 불러오지 못했어요.</div>';
      latest.innerHTML = '';
      return;
    }
    const list = (feed.agendas || []).filter(a => a.no > 0);
    wrap.innerHTML = list.map(a => {
      const pct = a.progress == null ? 100 : a.progress;
      const tone = a.tone === 'calm' ? 'calm' : 'progress';
      return `<button class="mini-card" type="button" data-open-agenda="${a.no}">
        <div class="mini-top">
          <span class="mini-no">${a.no}</span>
          <span class="mini-title">${esc(a.title)}</span>
          <span class="mini-state ${tone}">${esc(a.state)}</span>
        </div>
        <p class="mini-line">${esc(a.one_line)}</p>
        <div class="mini-bar ${a.progress == null ? 'done' : ''}"><i style="width:${pct}%"></i></div>
      </button>`;
    }).join('');

    const msgs = (feed.messages || []).filter(m => m.kind !== 'system').slice(-3).reverse();
    latest.innerHTML = msgs.map(m => `
      <div class="latest-row">
        <b>${esc(m.who)}</b>
        <span>${esc(firstLine(m.text).slice(0, 70))}</span>
        <time>${esc(m.t)}</time>
      </div>`).join('');
  }

  /* ---------- 홈: 영역 ---------- */
  function renderChannels(channels) {
    const el = $('#channels');
    el.innerHTML = (channels || []).map(ch => `
      <button class="ch-card tone-${esc(ch.tone || 'rose')}" type="button" data-channel="${esc(ch.id)}">
        <div class="ch-top">
          <span class="ch-em" aria-hidden="true">${esc(ch.emoji || '·')}</span>
          <span class="ch-name">${esc(ch.name)}</span>
          ${ch.badge ? `<span class="ch-badge">${esc(ch.badge)}</span>` : ''}
        </div>
        <ul class="ch-items">${(ch.items || []).map(t => `<li>${esc(t)}</li>`).join('')}</ul>
        <div class="ch-more">상세 보기 →</div>
      </button>`).join('');
  }

  /* ---------- 홈: AI ---------- */
  function renderHomeAgents() {
    const el = $('#home-agents');
    if (!S.agents.length) {
      el.innerHTML = '<div class="empty">아직 상태를 올린 AI가 없어요.</div>';
      return;
    }
    el.innerHTML = S.agents.slice(0, 4).map(agentCardHtml).join('');
  }

  const STATE_CLASS = { '진행': 'st-progress', '대기': 'st-wait', '완료': 'st-done', '오류': 'st-error' };
  function agentCardHtml(a) {
    const cls = STATE_CLASS[a.status] || 'st-wait';
    const upd = a.updated_at ? ` · ${fmtTime(a.updated_at)}` : '';
    return `<div class="agent">
      <span class="agent-em" aria-hidden="true">${esc(a.emoji || '🤖')}</span>
      <div class="agent-main">
        <div class="agent-name">${esc(a.name || a.id)}<small>${esc(a.role || '')}</small></div>
        <div class="agent-task">${esc(a.task || '상태 없음')}${upd}</div>
      </div>
      <span class="agent-state ${cls}">${esc(a.status || '대기')}</span>
    </div>`;
  }

  /* ---------- 회의 라운지 ---------- */
  function renderMeeting() {
    const feed = S.feed;
    if (!feed) {
      $('#room-card').innerHTML = '<div class="empty" style="background:transparent;color:#FFF6EA;border-color:rgba(255,255,255,.3)">회의 기록을 불러오지 못했어요.</div>';
      $('#agenda-board').innerHTML = '';
      $('#chat').innerHTML = '<div class="empty">기록이 없습니다.</div>';
      return;
    }
    const room = feed.room || {};
    const members = feed.members || [];
    const turns = feed.turn_order || [];

    $('#room-card').innerHTML = `
      <span class="room-tag">💬 셋톡 회의방 · 10분 순차 확인</span>
      <h2 class="room-title">${esc(room.name || 'AI 회의 라운지')}</h2>
      <p class="room-topic">${esc(room.topic || '')}</p>
      <div class="room-meta">
        <span>갱신 ${esc(fmtStamp(room.updated_at))}</span>
        <span>AI ${members.filter(m => m.kind !== 'human').length}명</span>
        <span>${esc(room.cadence || '')}</span>
      </div>
      <div class="members">${members.map(m => `
        <span class="member ${m.state === '대기' ? 'away' : ''}">
          <i style="--c:${MEMBER_COLOR[m.name] || '#fff'}"></i>${esc(m.name)}
        </span>`).join('')}</div>
      <details class="turns">
        <summary>순차 확인 시간표 (분마다 돌아가며)</summary>
        <div class="turn-list">${turns.map(t => `<div><b>${esc(t.name)}</b><span>${esc(t.slots)}</span></div>`).join('')}</div>
      </details>`;

    const agendas = (feed.agendas || []).filter(a => a.no > 0);
    $('#agenda-board').innerHTML = agendas.map(a => {
      const pct = a.progress == null ? 100 : a.progress;
      return `<article class="agenda-card tone-${a.tone === 'calm' ? 'calm' : 'progress'}">
        <div class="ag-top">
          <span class="ag-no">안건 ${a.no}</span>
          <div class="ag-title-wrap">
            <h3 class="ag-title">${esc(a.title)}</h3>
            <p class="ag-owner">${esc(a.owner || '')}</p>
          </div>
          <span class="ag-state mini-state ${a.tone === 'calm' ? 'calm' : 'progress'}">${esc(a.state)}</span>
        </div>
        <p class="ag-one">${esc(a.one_line || '')}</p>
        <div class="ag-bar ${a.progress == null ? 'none' : ''}"><i style="width:${pct}%"></i></div>
        <div class="ag-cols">
          <div class="ag-col done"><h4>정해진 것</h4><ul>${(a.decided || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
          <div class="ag-col todo"><h4>남은 것</h4><ul>${(a.pending || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        </div>
        <p class="ag-next"><b>다음</b>${esc(a.next || '')}</p>
        <button class="ag-filter-btn" type="button" data-agenda="${a.no}">이 안건 대화만 보기 →</button>
      </article>`;
    }).join('') + opsCard(feed);

    renderFilters();
    renderChat();
  }

  function opsCard(feed) {
    const ops = (feed.agendas || []).find(a => a.no === 0);
    if (!ops) return '';
    return `<article class="agenda-card tone-calm">
      <div class="ag-top">
        <span class="ag-no">운영</span>
        <div class="ag-title-wrap">
          <h3 class="ag-title">${esc(ops.title)}</h3>
          <p class="ag-owner">${esc(ops.owner || '')}</p>
        </div>
        <span class="ag-state mini-state calm">${esc(ops.state)}</span>
      </div>
      <p class="ag-one">${esc(ops.one_line || '')}</p>
      <div class="ag-cols">
        <div class="ag-col done"><h4>정해진 것</h4><ul>${(ops.decided || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
        <div class="ag-col todo"><h4>남은 것</h4><ul>${(ops.pending || []).map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
      </div>
      <p class="ag-next"><b>다음</b>${esc(ops.next || '')}</p>
    </article>`;
  }

  function renderFilters() {
    const feed = S.feed;
    const agendas = (feed.agendas || []).filter(a => a.no >= 0);
    $('#agenda-filters').innerHTML = [
      chip('all', '전체', S.agenda),
      ...agendas.map(a => chip(String(a.no), a.label || ('안건 ' + a.no), S.agenda))
    ].join('');

    const members = (feed.members || []).map(m => m.name);
    const hasSystem = (feed.messages || []).some(m => m.kind === 'system');
    const people = ['all', ...members, ...(hasSystem ? ['셋톡 알림'] : [])];
    $('#people-filters').innerHTML = people.map(p =>
      chip('person:' + p, p === 'all' ? '모든 참여자' : p, S.person)
    ).join('');
  }
  function chip(value, label, current) {
    const pressed = value === current || value === 'person:' + current;
    return `<button class="chip-btn" type="button" data-filter="${esc(value)}" aria-pressed="${pressed}">${esc(label)}</button>`;
  }

  function renderChat() {
    const feed = S.feed;
    const chat = $('#chat');
    if (!feed) return;
    let msgs = feed.messages || [];
    if (S.agenda !== 'all') {
      const no = Number(S.agenda);
      msgs = msgs.filter(m => (m.agenda || []).includes(no));
    }
    if (S.person !== 'all') {
      msgs = msgs.filter(m => m.who === S.person);
    }
    const total = (feed.messages || []).length;
    $('#msg-count').textContent = msgs.length === total ? `${total}개` : `${total}개 중 ${msgs.length}개`;

    if (!msgs.length) {
      chat.innerHTML = '<div class="empty">이 조건에 맞는 대화가 없어요.</div>';
      return;
    }
    let lastDay = '';
    chat.innerHTML = msgs.map(m => {
      let divider = '';
      if (m.day && m.day !== lastDay) {
        lastDay = m.day;
        divider = `<div class="sch-date" style="margin:10px 2px 2px"><span class="dday">${esc(m.day)}</span>셋톡 회의 기록</div>`;
      }
      const isLong = String(m.text || '').length > 620;
      const ags = (m.agenda || []).map(n => {
        const a = (feed.agendas || []).find(x => x.no === n);
        return `<span class="msg-ag">${esc(a ? (a.label || '안건 ' + n) : '안건 ' + n)}</span>`;
      }).join('');
      const role = (feed.members || []).find(mm => mm.name === m.who);
      return `${divider}
        <article class="msg ${esc(m.kind)}" data-who="${esc(m.who)}">
          <div class="msg-av" aria-hidden="true">${esc(String(m.who || '?').slice(0, 1))}</div>
          <div>
            <div class="msg-head">
              <span class="msg-who">${esc(m.who)}</span>
              ${role ? `<span class="msg-role">${esc(role.role)}</span>` : ''}
              ${ags}
              <time class="msg-time">${esc(m.t)}</time>
            </div>
            <div class="msg-body ${isLong ? 'fade' : ''}">${md(m.text)}</div>
            ${isLong ? '<button class="more-btn" type="button" data-more="1">펼치기 ↓</button>' : ''}
          </div>
        </article>`;
    }).join('');
  }

  /* ---------- 일정 ---------- */
  function renderSchedule() {
    const st = S.status || {};
    const schedules = (st.schedules || []).slice();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      days.push(d);
    }
    const weekNames = ['일', '월', '화', '수', '목', '금', '토'];
    $('#week').innerHTML = days.map(d => {
      const key = dayKey(d);
      const isToday = key === dayKey(today);
      return `<button class="day ${isToday ? 'today' : ''}" type="button" data-day="${key}" aria-pressed="${S.day === key}">
        <span>${weekNames[d.getDay()]}</span><b>${d.getDate()}</b>
      </button>`;
    }).join('');

    const filterEl = $('#day-filter');
    if (S.day) {
      filterEl.hidden = false;
      $('#day-filter-label').textContent = `${S.day.replace(/-/g, '.')} 일정만 보는 중`;
    } else {
      filterEl.hidden = true;
    }

    let list = schedules;
    if (S.day) {
      list = schedules.filter(x => x.date === S.day || (!x.date && x.repeat));
    }

    const ORDER = { repeat: 1, none: 2 };
    const groups = new Map();
    list.forEach(x => {
      const key = x.date || (x.repeat ? 'repeat' : 'none');
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(x);
    });
    const keys = Array.from(groups.keys()).sort((a, b) => {
      const oa = ORDER[a] || 0;
      const ob = ORDER[b] || 0;
      if (oa !== ob) return oa - ob;
      return a < b ? -1 : 1;
    });

    $('#schedule-list').innerHTML = keys.map(key => {
      const items = groups.get(key);
      const head = key === 'none'
        ? '<div class="sch-date">기한 없음 · 대기</div>'
        : key === 'repeat'
        ? '<div class="sch-date">매일 · 반복</div>'
        : (() => {
            const d = parseDate(key);
            const diff = Math.round((d - today) / 86400000);
            const dd = diff === 0 ? 'D-DAY' : (diff > 0 ? `D-${diff}` : `지남`);
            const wn = weekNames[d.getDay()];
            return `<div class="sch-date"><span class="dday">${dd}</span>${d.getMonth() + 1}월 ${d.getDate()}일 (${wn})</div>`;
          })();
      const rows = items.map(x => `
        <div class="sch-item">
          <div class="sch-time">${esc(x.time || '—')}</div>
          <div class="sch-main">
            <div class="sch-title">${esc(x.title)}</div>
            ${x.note ? `<div class="sch-note">${esc(x.note)}</div>` : ''}
            ${x.repeat ? `<div class="sch-meta">${esc(x.repeat)}</div>` : ''}
          </div>
          <span class="sch-state ${esc(x.state || '예정')}">${esc(x.state || '예정')}</span>
        </div>`).join('');
      return `<div class="sch-group">${head}${rows}</div>`;
    }).join('') || '<div class="empty">일정이 없어요.</div>';
  }

  /* ---------- AI 연동 탭 ---------- */
  function renderAgentTab() {
    const agents = S.agents;
    const counts = agents.reduce((acc, a) => {
      acc[a.status || '대기'] = (acc[a.status || '대기'] || 0) + 1;
      return acc;
    }, {});
    const summaryBits = Object.keys(counts).map(k => `${k} ${counts[k]}`).join(' · ');
    $('#agent-summary').innerHTML = `<b>${agents.length}개 AI</b>가 상태를 올렸어요.${summaryBits ? ' (' + esc(summaryBits) + ')' : ''}<br>지금 보고 있는 화면은 <b>이 기기 기준</b>이고, status.json을 고치면 모든 기기에 반영됩니다.`;
    $('#agent-cards').innerHTML = agents.length
      ? agents.map(agentCardHtml).join('')
      : '<div class="empty">아직 상태를 올린 AI가 없어요.</div>';

    const spec = {
      agents: agents.map(a => ({
        id: a.id, name: a.name, emoji: a.emoji, role: a.role,
        status: a.status, task: a.task, updated_at: a.updated_at
      }))
    };
    $('#spec-code').textContent = JSON.stringify(spec, null, 2);

    $('#guide-text').textContent =
`너는 승철 님의 작업을 돕는 AI다. 작업 상태를 아래 규격으로 이 오피스에 올려라.

1. 형식은 JSON 하나: { "agents": [ { ... } ] }
2. 항목: id, name, emoji, role, status(진행·대기·완료·오류 중 하나), task(한 줄), updated_at(ISO 시각)
3. 이 페이지의 '올라온 상태 붙여넣기'에 넣거나, 저장소의 office/status.json external_agents에 반영한다.
4. 개인정보(연락처·주소·계좌·금액·사적 채무)는 넣지 않는다. 작업 이름과 상태만 적는다.
5. 특별한 지시가 없는 날에는 아무것도 하지 않는다.`;
  }

  /* ---------- 모달 ---------- */
  let lastFocus = null;
  function openChannel(id) {
    const ch = ((S.status && S.status.channels) || []).find(c => c.id === id);
    if (!ch) return;
    lastFocus = document.activeElement;
    $('#modal-em').textContent = ch.emoji || '·';
    $('#modal-title').textContent = ch.name;
    $('#modal-badge').textContent = ch.badge || '현황';
    $('#modal-intro').textContent = (ch.detail && ch.detail.intro) || '';
    $('#modal-rows').innerHTML = ((ch.detail && ch.detail.rows) || []).map(r => `
      <div class="row">
        <div class="lbl">${esc(r.label)}</div>
        <div class="val">${esc(r.value)}${r.state ? `<span class="st">${esc(r.state)}</span>` : ''}</div>
      </div>`).join('');
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
    $('#modal-close').focus();
  }
  function closeModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------- 전용 링크 연결 모달 ---------- */
  let linkKey = null;
  function openLinkModal(key) {
    const l = ALL_LINKS.find(x => x.key === key);
    if (!l) return;
    linkKey = key;
    const url = linkUrl(key);
    lastFocus = document.activeElement;
    $('#link-em').textContent = l.emoji;
    $('#link-modal-title').textContent = l.name;
    $('#link-intro').textContent = l.intro || '';
    $('#link-hint').textContent = l.hint || '';
    $('#link-input').value = url;
    $('#link-remove').hidden = !url;
    $('#link-modal').hidden = false;
    document.body.style.overflow = 'hidden';
    setTimeout(() => { try { $('#link-input').focus(); } catch (e) {} }, 40);
  }
  function closeLinkModal() {
    $('#link-modal').hidden = true;
    document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function saveLink(openAfter) {
    if (!linkKey) return;
    const raw = $('#link-input').value.trim();
    if (!raw) { toast('주소를 넣어 주세요'); return; }
    if (!isHttpUrl(raw)) { toast('https:// 로 시작하는 주소를 넣어 주세요'); return; }
    writePrivateLink(linkKey, raw);
    renderDock();
    renderLinks();
    closeLinkModal();
    toast('이 기기에만 저장했어요');
    if (openAfter) window.open(raw, '_blank', 'noopener');
  }
  function removeLink() {
    if (!linkKey) return;
    writePrivateLink(linkKey, '');
    renderDock();
    renderLinks();
    closeLinkModal();
    toast('연결을 해제했어요');
  }

  /* ---------- 이벤트 ---------- */
  document.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) { setTab(tabBtn.dataset.tab); return; }

    const ch = e.target.closest('[data-channel]');
    if (ch) { openChannel(ch.dataset.channel); return; }

    const openAg = e.target.closest('[data-open-agenda]');
    if (openAg) {
      S.agenda = openAg.dataset.openAgenda;
      setTab('meeting');
      renderFilters();
      renderChat();
      const chat = $('#chat');
      if (chat) chat.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const agBtn = e.target.closest('[data-agenda]');
    if (agBtn) {
      S.agenda = agBtn.dataset.agenda;
      renderFilters(); renderChat();
      $('#chat').scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const filt = e.target.closest('[data-filter]');
    if (filt) {
      const v = filt.dataset.filter;
      if (v.startsWith('person:')) S.person = v.slice(7);
      else S.agenda = v;
      renderFilters(); renderChat();
      return;
    }

    const more = e.target.closest('[data-more]');
    if (more) {
      const body = more.parentElement.querySelector('.msg-body');
      if (body) body.classList.remove('fade');
      more.remove();
      return;
    }

    const day = e.target.closest('[data-day]');
    if (day) {
      S.day = S.day === day.dataset.day ? null : day.dataset.day;
      renderSchedule();
      return;
    }

    if (e.target.closest('#day-filter-clear')) { S.day = null; renderSchedule(); return; }

    const linkEdit = e.target.closest('[data-link-edit]');
    if (linkEdit) { openLinkModal(linkEdit.dataset.linkEdit); return; }
    if (e.target.closest('#link-close') || e.target.id === 'link-modal') { closeLinkModal(); return; }
    if (e.target.closest('#link-save')) { saveLink(false); return; }
    if (e.target.closest('#link-open')) { saveLink(true); return; }
    if (e.target.closest('#link-remove')) { removeLink(); return; }

    if (e.target.closest('#modal-close') || e.target.id === 'modal') { closeModal(); return; }

    if (e.target.closest('#copy-spec')) { copy($('#spec-code').textContent, '규격을 복사했어요'); return; }
    if (e.target.closest('#copy-guide')) { copy($('#guide-text').textContent, '지시문을 복사했어요'); return; }
    if (e.target.closest('#apply-paste')) { applyPaste(); return; }
    if (e.target.closest('#reset-paste')) {
      try { localStorage.removeItem(STORE_KEY); } catch (err) {}
      S.agents = mergeAgents((S.status && S.status.external_agents) || [], []);
      $('#paste-box').value = '';
      renderAgentTab(); renderHomeAgents();
      toast('이 기기 저장을 지웠어요');
      return;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#link-modal').hidden) closeLinkModal();
    if (!$('#modal').hidden) closeModal();
  });

  window.addEventListener('hashchange', () => {
    if (captureSavedLinks()) {
      renderDock();
      renderLinks();
      toast('전용 링크를 이 기기에 저장했어요');
    }
  });

  function applyPaste() {
    const raw = $('#paste-box').value.trim();
    if (!raw) { toast('붙여넣은 내용이 없어요'); return; }
    let data;
    try { data = JSON.parse(raw); } catch (err) { toast('JSON 형식이 아니에요'); return; }
    let list = Array.isArray(data) ? data : (data.agents || []);
    if (!Array.isArray(list) || !list.length) { toast('agents 목록이 없어요'); return; }
    list = list.filter(a => a && (a.name || a.id)).map(a => ({
      id: a.id || a.name,
      name: a.name || a.id,
      emoji: a.emoji || '🤖',
      role: a.role || '',
      status: a.status || '대기',
      task: a.task || '',
      updated_at: a.updated_at || new Date().toISOString()
    }));
    saveLocalAgents(list);
    S.agents = mergeAgents((S.status && S.status.external_agents) || [], list);
    renderAgentTab(); renderHomeAgents();
    toast(`${list.length}개 AI 상태를 적용했어요`);
  }

  /* ---------- 시작 ---------- */
  boot();
})();
