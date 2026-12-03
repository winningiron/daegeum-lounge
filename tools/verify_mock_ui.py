#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""모의고사 300곡·실전 연습 100곡 탭 UI 검수 (모바일 390×844).

  · 상단 탭 4개가 390px 안에 들어오는지
  · 모의고사 목록 300장 · ♭×3 집중 100곡 필터 · 별점 필터 · 가로 넘침
  · 실전 연습 100곡 탭 (단계 필터 · 악보 열기 · 전체 화면 · 재생)
  · 랜덤 출제 → 준비 카운트다운 → 실전(무음) 진행 · 모의고사 악보 모달
  · 전체 화면 · 다음 모의고사 · 콘솔 오류 0 · 자산 HTTP 200

usage: python3 tools/verify_mock_ui.py [base_url]
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8124/'
OUT = os.environ.get('MOCK_OUT', '/workspace/downloads/lounge-mock')
os.makedirs(OUT, exist_ok=True)

HOOK = """
window.__diag = {errors: [], rejects: [], console: [], failures: []};
addEventListener('error', e => window.__diag.errors.push(String(e.message)));
addEventListener('unhandledrejection', e => window.__diag.rejects.push(String(e.reason)));
const ce = console.error, cw = console.warn;
console.error = (...a) => { window.__diag.console.push('error: ' + a.join(' ')); ce(...a); };
console.warn = (...a) => { window.__diag.console.push('warn: ' + a.join(' ')); cw(...a); };
"""


def main():
    rep = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844},
                            device_scale_factor=2, is_mobile=True, has_touch=True)
        p = ctx.new_page()
        p.set_default_timeout(20000)
        p.add_init_script(HOOK)
        p.on('requestfailed', lambda r: p.evaluate(
            "u => window.__diag.failures.push(u)", r.url).catch(lambda e: None) if False else None)
        resp = p.goto(BASE, wait_until='networkidle')
        rep['status'] = resp.status if resp else None

        rep['tabs'] = p.evaluate("""() => {
          const el = document.querySelector('#viewTabs');
          return {scrollW: el.scrollWidth, clientW: el.clientWidth,
                  btns: [...el.querySelectorAll('.vtab')].map(b => {
                    const r = b.getBoundingClientRect();
                    return {t: b.textContent.replace(/\\s+/g,' ').trim(),
                            left: Math.round(r.left), right: Math.round(r.right)};
                  })};
        }""")
        p.screenshot(path=f'{OUT}/01-home.png')

        # 모의고사 탭
        p.click('.vtab[data-view="mock"]')
        p.wait_for_timeout(700)
        rep['mock'] = p.evaluate("""() => ({
          cards: document.querySelectorAll('#mockGrid .mcard').length,
          chips: [...document.querySelectorAll('#mockStars .mp-chip')].map(c => c.textContent.trim()),
          facts: document.querySelector('#mockFacts').textContent.replace(/\\s+/g,' ').trim(),
          poolNote: document.querySelector('#mockPoolNote').textContent,
          bodyOverflow: document.documentElement.scrollWidth - window.innerWidth,
          firstCard: document.querySelector('#mockGrid .mcard').textContent.replace(/\\s+/g,' ').trim().slice(0,120),
          stars: (window.MOCKS||[]).length,
          tabsHidden: document.querySelector('#tabs').classList.contains('is-hidden')
        })""")
        p.screenshot(path=f'{OUT}/02-mock-tab.png', full_page=False)
        p.evaluate("document.querySelector('.mock-legend').scrollIntoView({block:'start'})")
        p.wait_for_timeout(400)
        p.screenshot(path=f'{OUT}/02b-legend.png')
        p.evaluate("document.querySelector('#mockGrid').scrollIntoView({block:'start'})")
        p.wait_for_timeout(500)
        p.screenshot(path=f'{OUT}/03-mock-list.png')
        p.evaluate("window.scrollTo(0,0)")
        p.screenshot(path=f'{OUT}/03b-mock-head.png')

        # 별점 필터 ★5
        p.click('#mockStars .mp-chip[data-band="5"]')
        p.wait_for_timeout(300)
        rep['band5'] = p.evaluate("""() => ({
          cards: document.querySelectorAll('#mockGrid .mcard').length,
          note: document.querySelector('#mockPoolNote').textContent })""")
        p.click('#mockStars .mp-chip[data-band="all"]')
        p.wait_for_timeout(200)

        # 랜덤 출제 (10초 → 건너뛰고 시작)
        p.select_option('#mockPrep', '10')
        p.select_option('#mockMode', 'silent')
        p.click('#mockStart')
        p.wait_for_timeout(1200)
        rep['draw'] = p.evaluate("""() => ({
          open: document.querySelector('#modal').classList.contains('is-open'),
          no: document.querySelector('#mNo').textContent,
          stars: document.querySelector('#mEval').textContent.replace(/\\s+/g,' ').trim(),
          phase: document.querySelector('#examPanel').dataset.phase,
          left: document.querySelector('#exMain').textContent,
          imgOk: (() => { const i = document.querySelector('#mImg'); return i.complete && i.naturalWidth > 0; })(),
          tl: document.querySelector('#pTotal').textContent,
          nextShown: !document.querySelector('#pMockNext').hidden
        })""")
        p.screenshot(path=f'{OUT}/04-countdown.png')
        p.click('#exSkip')
        p.wait_for_timeout(2400)
        rep['playing'] = p.evaluate("""() => ({
          phase: document.querySelector('#examPanel').dataset.phase,
          main: document.querySelector('#exMain').textContent,
          sub: document.querySelector('#exSub').textContent })""")
        p.screenshot(path=f'{OUT}/05-exam-play.png')
        first_no = rep['draw']['no']
        p.click('#exStop')
        p.wait_for_timeout(400)
        p.click('#exClose')
        p.wait_for_timeout(400)

        # 전체 화면
        p.click('#fsBtn')
        p.wait_for_timeout(700)
        rep['fs'] = p.evaluate("""() => ({
          isFs: document.querySelector('#modal').classList.contains('is-fs'),
          fsTools: getComputedStyle(document.querySelector('#fsTools')).display,
          label: document.querySelector('#fsLabel').textContent })""")
        p.screenshot(path=f'{OUT}/06-fullscreen.png')
        p.click('#fsExit')
        p.wait_for_timeout(500)

        # 다음 모의고사 (모달 안)
        p.click('#pMockNext')
        p.wait_for_timeout(1500)
        rep['next'] = p.evaluate("""() => ({
          no: document.querySelector('#mNo').textContent,
          phase: document.querySelector('#examPanel').dataset.phase })""")
        rep['next']['changed'] = rep['next']['no'] != first_no
        p.screenshot(path=f'{OUT}/07-next-mock.png')
        p.click('#exStop')
        p.wait_for_timeout(200)
        p.click('#exClose')
        p.wait_for_timeout(200)
        p.click('#mClose')
        p.wait_for_timeout(400)

        # 바로 시작(0초) + 예비박/메트로놈
        p.select_option('#mockPrep', '0')
        p.select_option('#mockMode', 'metro')
        p.click('#mockStart')
        p.wait_for_timeout(2500)
        rep['metro'] = p.evaluate("""() => ({
          phase: document.querySelector('#examPanel').dataset.phase,
          playing: document.querySelector('#pPlay').classList.contains('is-playing'),
          modeActive: document.querySelector('#pMode .is-active').dataset.mode,
          panelHidden: document.querySelector('#examPanel').hidden })""")
        p.screenshot(path=f'{OUT}/08-metro-start.png')
        p.click('#pPlay')
        p.wait_for_timeout(300)
        p.click('#mClose')
        p.wait_for_timeout(300)

        # 조성 범위 — ♭×3 집중 100곡
        rep['scopeEb'] = p.evaluate("""() => {
          const chips = [...document.querySelectorAll('#mockScope .mp-chip')].map(c => c.textContent.replace(/\\s+/g,' ').trim());
          document.querySelector('#mockScope .mp-chip[data-scope="eb"]').click();
          return {chips};
        }""")
        p.wait_for_timeout(500)
        rep['scopeEb'].update(p.evaluate("""() => {
          const cards = [...document.querySelectorAll('#mockGrid .mcard')];
          const nos = cards.map(c => c.querySelector('.mock-no').textContent.trim());
          const keys = cards.map(c => c.querySelector('.badge.key').textContent.trim());
          return {cards: cards.length, first: nos[0], last: nos[nos.length-1],
                  allEb: keys.every(k => k === 'E♭'), note: document.querySelector('#mockPoolNote').textContent};
        }"""))
        p.screenshot(path=f'{OUT}/09-scope-eb.png')
        p.click('#mockScope .mp-chip[data-scope="all"]')
        p.wait_for_timeout(300)

        # 실전 연습 100 탭
        p.evaluate("window.scrollTo(0,0)")
        p.click('.vtab[data-view="real"]')
        p.wait_for_timeout(900)
        rep['real'] = p.evaluate("""() => ({
          cards: document.querySelectorAll('#realGrid .mcard').length,
          stages: [...document.querySelectorAll('#realStages .mp-chip')].map(c => c.textContent.replace(/\\s+/g,' ').trim()),
          facts: document.querySelector('#realFacts').textContent.replace(/\\s+/g,' ').trim(),
          note: document.querySelector('#realPoolNote').textContent,
          firstCard: document.querySelector('#realGrid .mcard').textContent.replace(/\\s+/g,' ').trim().slice(0,130),
          stars: (window.REALS||[]).length,
          bodyOverflow: document.documentElement.scrollWidth - window.innerWidth
        })""")
        p.screenshot(path=f'{OUT}/10-real-tab.png')
        # 9연음 단계로 거르기
        p.evaluate("document.querySelector('#realGrid').scrollIntoView({block:'start'})")
        p.wait_for_timeout(300)
        p.screenshot(path=f'{OUT}/11-real-list.png')
        # 첫 곡 열기
        p.evaluate("window.scrollTo(0,0)")
        p.click('#realGrid .mcard .thumb')
        p.wait_for_timeout(1600)
        rep['realOpen'] = p.evaluate("""() => ({
          open: document.querySelector('#modal').classList.contains('is-open'),
          no: document.querySelector('#mNo').textContent,
          title: document.querySelector('#mTitle').textContent,
          meta: document.querySelector('#mMeta').textContent,
          eval: document.querySelector('#mEval').textContent.replace(/\\s+/g,' ').trim(),
          imgOk: (() => { const i = document.querySelector('#mImg'); return i.complete && i.naturalWidth > 0; })(),
          tl: document.querySelector('#pTotal').textContent,
          pdf: document.querySelector('#mPdf').getAttribute('href')
        })""")
        p.screenshot(path=f'{OUT}/12-real-open.png')
        # 전체 화면 + 재생
        p.click('#fsBtn')
        p.wait_for_timeout(800)
        rep['realFs'] = p.evaluate("""() => ({
          isFs: document.querySelector('#modal').classList.contains('is-fs'),
          label: document.querySelector('#fsLabel').textContent })""")
        p.screenshot(path=f'{OUT}/13-real-fullscreen.png')
        p.click('#fsPlay')
        p.wait_for_timeout(3200)
        rep['realPlay'] = p.evaluate("""() => ({
          playing: document.querySelector('#pPlay').classList.contains('is-playing'),
          t: document.querySelector('#pTime').textContent,
          total: document.querySelector('#pTotal').textContent,
          bar: document.querySelector('#pCursor').style.opacity,
          seek: document.querySelector('#pSeekFill').style.width,
          pos: (window.LoungePlayer && window.LoungePlayer._S) ? window.LoungePlayer._S.pos : null,
          audio: (window.LoungePlayer && window.LoungePlayer._Sound && window.LoungePlayer._Sound.ctx) ? window.LoungePlayer._Sound.ctx.state : null })""")
        p.screenshot(path=f'{OUT}/14-real-playing.png')
        p.click('#fsPlay')
        p.wait_for_timeout(300)
        p.click('#fsExit')
        p.wait_for_timeout(500)
        p.click('#mClose')
        p.wait_for_timeout(400)

        # 자산 표본 HTTP
        rep['assets'] = p.evaluate("""async () => {
          const ms = (window.MOCKS||[]), rs = (window.REALS||[]);
          const bad = [];
          const sample = [ms[0], ms[150], ms[199], ms[200], ms[ms.length-1], rs[0], rs[50], rs[rs.length-1]];
          for (const m of sample) {
            const tag = m.m || m.p;
            for (const k of ['image','thumb','pdf']) {
              const r = await fetch(m[k].split('?')[0], {method:'HEAD'});
              if (r.status !== 200) bad.push([tag, k, r.status]);
            }
            const r = await fetch('data/tl/' + m.no + '.json' + '?v=21', {method:'HEAD'});
            if (r.status !== 200) bad.push([tag, 'tl', r.status]);
          }
          return {count: ms.length, reals: rs.length, bad};
        }""")
        rep['diag'] = p.evaluate("window.__diag")
        b.close()
    print(json.dumps(rep, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
