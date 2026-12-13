/* 시범 XML 사보 — Verovio SVG + 전자음 재생(공통 Player 엔진) */
(function () {
  const $ = (s) => document.querySelector(s);
  const NS = 'http://www.w3.org/2000/svg';

  const X = {
    loaded: false, data: null, svg: null, measures: [], hl: [], cur: 1, rate: 1, shown: false
  };

  function setButton(playing) {
    $('#xPlay').disabled = playing;
    $('#xPause').disabled = !playing;
    $('#xPlay').textContent = playing ? '재생 중' : '재생';
  }

  function paint(bar) {
    if (bar === X.cur && X.hl[bar]) return;
    X.cur = bar;
    $('#xBar').textContent = bar;
    X.hl.forEach((r, i) => {
      if (!r) return;
      r.setAttribute('opacity', (i + 1 === bar) ? '1' : '0');
    });
    const m = X.hl[bar - 1];
    if (m && Player.state.playing) {
      const rect = m.getBoundingClientRect();
      const vh = window.innerHeight;
      const dockHidden = true;
      if (rect.top < 120 || rect.bottom > vh - 20) {
        const y = rect.top + window.scrollY - vh * 0.42;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    }
  }

  function tempoText(rate) {
    return rate.toFixed(2) + '× · ♩.=' + Math.round(40 * rate);
  }

  async function load() {
    if (X.loaded) return;
    const [json, svgText] = await Promise.all([
      fetch('data/demo.json').then((r) => r.json()),
      fetch('data/demo_p1.svg').then((r) => r.text())
    ]);
    X.data = json;

    const host = $('#xmlSheet');
    host.innerHTML = svgText;
    const svg = host.querySelector('svg');
    X.svg = svg;
    // 반응형: 보이는 크기는 CSS 로, 좌표계는 원래 크기로
    const w = svg.getAttribute('width');
    const h = svg.getAttribute('height');
    if (w && h) svg.setAttribute('viewBox', '0 0 ' + parseFloat(w) + ' ' + parseFloat(h));
    svg.removeAttribute('height');
    svg.setAttribute('width', '100%');
    svg.setAttribute('height', 'auto');

    const ms = Array.from(svg.querySelectorAll('g.measure'));
    X.measures = ms;
    X.hl = ms.map((g, i) => {
      let box;
      try { box = g.getBBox(); } catch (e) { return null; }
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', box.x - 2);
      r.setAttribute('y', box.y + box.height * 0.10);
      r.setAttribute('width', box.width + 4);
      r.setAttribute('height', box.height * 0.80);
      r.setAttribute('rx', '4');
      r.setAttribute('fill', 'rgba(168,122,58,0.13)');
      r.setAttribute('opacity', i === 0 ? '1' : '0');
      r.setAttribute('pointer-events', 'none');
      g.parentNode.insertBefore(r, g);
      return r;
    });

    // 마디 누르면 그 마디부터
    ms.forEach((g, i) => {
      g.style.cursor = 'pointer';
      g.addEventListener('click', async () => {
        const t = (X.data.measures[i] || {}).start || 0;
        const wasPlaying = Player.state.playing;
        Player.seek(t);
        paint(i + 1);
        if (!wasPlaying) { await Player.start(t); setButton(true); }
      });
    });

    Player.setScore(X.data);
    Player.onBar((bar) => paint(bar));
    Player.setMetro(true);
    Player.setMetroVol(0.5);
    X.loaded = true;
    paint(1);
  }

  function bind() {
    $('#xPlay').addEventListener('click', async () => {
      await load();
      if (Player.state.playing) { Player.pause(); setButton(false); return; }
      const from = Player.state.pos > 0 ? Player.state.pos : 0;
      await Player.start(from);
      setButton(true);
    });
    $('#xPause').addEventListener('click', () => { Player.pause(); setButton(false); });
    $('#xStop').addEventListener('click', () => {
      Player.pause(); Player.seek(0); paint(1); setButton(false);
    });
    $('#xTempo').addEventListener('input', (e) => {
      X.rate = Number(e.target.value) / 100;
      $('#xTempoOut').textContent = tempoText(X.rate);
      Player.setRate(X.rate);
    });
    $('#xPitch').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#xPitchOut').textContent = (v > 0 ? '+' : '') + v + ' 반음';
      Player.setPitchCents(v * 100);
    });
    $('#xMetro').addEventListener('click', (e) => {
      const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
      e.currentTarget.setAttribute('aria-pressed', on ? 'true' : 'false');
      e.currentTarget.classList.toggle('on', on);
      Player.setMetro(on);
    });
    $('#xReset').addEventListener('click', () => {
      $('#xTempo').value = 100; X.rate = 1; $('#xTempoOut').textContent = tempoText(1); Player.setRate(1);
      $('#xPitch').value = 0; $('#xPitchOut').textContent = '0 반음'; Player.setPitchCents(0);
    });
  }

  window.XmlView = {
    async show(on) {
      X.shown = on;
      if (!on) return;
      try { await load(); } catch (e) {
        $('#xmlSheet').innerHTML = '<p class="note">시범 악보를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>';
      }
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
