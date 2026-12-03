#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""460곡 라운지 로컬 검수 (모바일 390x844) — 탭·실전 곡·목록·필터·악보 모달·콘솔 오류.

usage: python3 verify_460.py [base_url]
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8123/'
OUT = '/workspace/downloads/lounge-460'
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
    report = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844},
                            device_scale_factor=2, is_mobile=True, has_touch=True)
        p = ctx.new_page()
        p.add_init_script(HOOK)
        p.on('requestfailed', lambda r: p.evaluate(
            "u => window.__diag.failures.push(u)", r.url) if False else None)
        resp = p.goto(BASE, wait_until='networkidle')
        report['status'] = resp.status if resp else None

        # 1) 홈: 상단 탭 3개 폭이 390px 안에 들어오는지
        report['viewtabs'] = p.evaluate("""() => {
          const el = document.querySelector('#viewTabs');
          const r = el.getBoundingClientRect();
          const btns = [...el.querySelectorAll('.vtab')].map(b => {
            const x = b.getBoundingClientRect();
            return {t: b.textContent.trim(), left: Math.round(x.left), right: Math.round(x.right),
                    w: Math.round(x.width)};
          });
          return {scrollW: el.scrollWidth, clientW: el.clientWidth, height: Math.round(r.height), btns};
        }""")
        p.screenshot(path=f'{OUT}/01-home.png', full_page=False)

        # 2) 난이도 탭 라벨과 곡 수
        report['tabs'] = p.evaluate("""() => [...document.querySelectorAll('.tab')].map(t => t.textContent.replace(/\\s+/g,' ').trim())""")
        report['cards_beginner'] = p.evaluate("document.querySelectorAll('#grid .card').length")
        p.click('.tab[data-level="중급"]')
        p.wait_for_timeout(400)
        report['cards_mid'] = p.evaluate("document.querySelectorAll('#grid .card').length")
        report['mid_title'] = p.inner_text('#levelTitle')
        report['mid_count'] = p.inner_text('#levelCount')
        p.screenshot(path=f'{OUT}/02-mid.png')
        p.click('.tab[data-level="전체"]')
        p.wait_for_timeout(400)
        report['cards_all'] = p.evaluate("document.querySelectorAll('#grid .card').length")
        report['filter_count'] = p.inner_text('#filterCount')

        # 3) 조표·박자 필터 (12/8)
        p.click('.chip[data-group="meter"][data-value="12/8"]')
        p.wait_for_timeout(300)
        report['cards_12_8'] = p.evaluate("document.querySelectorAll('#grid .card').length")
        p.click('#filterReset')
        p.wait_for_timeout(300)

        # 4) 실전 곡 탭
        p.click('.vtab[data-view="pieces"]')
        p.wait_for_timeout(500)
        report['pieces'] = p.evaluate("""() => ({
            cards: document.querySelectorAll('#viewPieces .pcard').length,
            titles: [...document.querySelectorAll('#viewPieces .pcard h3')].map(e => e.textContent),
            hrefs: [...document.querySelectorAll('#viewPieces .pcard')].map(a => a.getAttribute('href')),
            tabsHidden: document.querySelector('#tabs').classList.contains('is-hidden'),
            scrollW: document.querySelector('#viewPieces').scrollWidth
        })""")
        p.screenshot(path=f'{OUT}/03-pieces.png', full_page=True)

        # 실전 곡 페이지 10개 HTTP 상태
        hrefs = report['pieces']['hrefs']
        codes = {}
        for h in hrefs:
            r = p.request.get(BASE + h)
            codes[h] = r.status
        report['piece_pages'] = codes

        # 5) 악보 모달 (중급 12/8 곡 하나) — 타임라인 fetch까지
        p.click('.vtab[data-view="scores"]')
        p.wait_for_timeout(400)
        p.click('.tab[data-level="중급"]')
        p.wait_for_timeout(400)
        p.click('#grid .card .thumb')
        p.wait_for_timeout(1200)
        report['modal'] = p.evaluate("""() => {
            const img = document.querySelector('#mImg');
            const m = document.querySelector('#modal');
            return {open: m.classList.contains('is-open'), no: document.querySelector('#mNo').textContent,
                    title: document.querySelector('#mTitle').textContent,
                    meta: document.querySelector('#mMeta').textContent,
                    imgOk: img.complete && img.naturalWidth > 0, w: img.naturalWidth,
                    player: !!window.LoungePlayer, tlNotes: (window.__tlProbe || null)};
        }""")
        p.wait_for_timeout(600)
        p.screenshot(path=f'{OUT}/04-modal.png')

        # 재생 시작 → 1초 뒤 타임라인 상태
        p.click('#pPlay')
        p.wait_for_timeout(1200)
        report['play'] = p.evaluate("""() => ({time: document.querySelector('#pTime').textContent,
                                              total: document.querySelector('#pTotal').textContent})""")
        p.click('#pPlay')
        p.wait_for_timeout(300)
        p.click('#mClose')
        p.wait_for_timeout(300)

        # 6) 전체 곡 이미지·타임라인·PDF 존재(전수 fetch는 무거워 표본+목록 검사)
        report['assets'] = p.evaluate("""async () => {
            const ps = window.PIECES || [];
            const bad = [];
            const sample = ps.filter(p => p.no % 37 === 1).concat([ps[0], ps[ps.length-1]]);
            for (const p of sample) {
              for (const key of ['image','thumb','pdf']) {
                const r = await fetch(p[key].split('?')[0], {method:'HEAD'});
                if (r.status !== 200) bad.push([p.no, key, r.status]);
              }
            }
            const tlBad = [];
            for (const p of sample) {
              const r = await fetch('data/tl/' + String(p.no).padStart(3,'0') + '.json', {method:'HEAD'});
              if (r.status !== 200) tlBad.push(p.no);
            }
            return {count: ps.length, levels: ps.reduce((a,p)=>(a[p.level]=(a[p.level]||0)+1,a),{}),
                    first: ps[0].no, last: ps[ps.length-1].no, bad, tlBad};
        }""")

        report['diag'] = p.evaluate("window.__diag")
        b.close()

    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
