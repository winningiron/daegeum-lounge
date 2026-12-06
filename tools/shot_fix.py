#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""390×844 모바일에서 라운지 수정 결과를 캡처하고 오류·가로 넘침을 본다.

  python3 tools/shot_fix.py <base_url> <out_dir>
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)

SHOTS = [
    ('scores', '전체', 123, 'chogyeon-0123-F6', '초견 F6 곡 — 역취 라벨에 파6'),
    ('scores', '전체', 59, 'chogyeon-0059-D6', '초견 D6 곡 — 라벨에 미♭ 없음'),
    ('scores', '전체', 68, 'chogyeon-0068-flat', '초견 C♭4 표기 곡(이명동음)'),
    ('practice', None, 1302, 'practice-P001', '실전 카드·모달'),
]

report = {}
with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                         is_mobile=True, has_touch=True)
    page = ctx.new_page()
    errs, bad = [], []
    page.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    page.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
    page.on('response', lambda r: bad.append(f'{r.status} {r.url[-70:]}') if r.status >= 400 else None)
    page.goto(BASE, wait_until='networkidle')
    page.wait_for_timeout(800)

    # 1) 목록 화면 — 초견 전체
    page.click('.vtab[data-view="scores"]')
    page.click('.tab[data-level="전체"]')
    page.wait_for_timeout(700)
    page.screenshot(path=os.path.join(OUT, 'list-chogyeon-390.png'))
    report['list_chogyeon'] = page.evaluate(
        "()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,"
        " cards:document.querySelectorAll('#grid .card').length})")

    # 2) 곡 모달들
    for view, level, no, name, desc in SHOTS:
        page.click(f'.vtab[data-view="{view}"]')
        page.wait_for_timeout(500)
        if level:
            page.click(f'.tab[data-level="{level}"]')
            page.wait_for_timeout(600)
        grid = '#grid .card' if view == 'scores' else '#practiceGrid .card'
        sel = f'{grid}[data-no="{no}"]'
        page.wait_for_selector(sel, timeout=8000)
        page.eval_on_selector(sel + ' [data-open]', 'el => el.click()')
        page.wait_for_function(
            "() => document.getElementById('modal').getAttribute('aria-hidden') === 'false'",
            timeout=8000)
        page.wait_for_timeout(1400)
        page.screenshot(path=os.path.join(OUT, name + '.png'))
        report[name] = dict(
            desc=desc,
            title=page.inner_text('#mTitle'),
            meta=page.inner_text('#mMeta'),
            chips=page.inner_text('#mChips') if page.query_selector('#mChips') else '',
            overflow=page.evaluate("()=>({sw:document.documentElement.scrollWidth,"
                                   "cw:document.documentElement.clientWidth})"),
        )
        page.click('#mClose')
        page.wait_for_timeout(500)

    # 3) 실전·모의고사 목록 — 카드가 보이는 자리로 스크롤
    page.click('.vtab[data-view="practice"]')
    page.wait_for_timeout(900)
    page.evaluate("()=>document.getElementById('practiceGrid').scrollIntoView({block:'start'})")
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(OUT, 'list-practice-390.png'))
    report['list_practice'] = page.evaluate(
        "()=>({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,"
        " cards:document.querySelectorAll('#practiceGrid .card').length})")
    page.evaluate("()=>window.scrollBy(0,520)")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, 'list-practice-cards-390.png'))

    # 4) 모달 안내(별점 읽는 법) 펼친 화면
    page.evaluate("()=>{const d=document.querySelector('.mock-legend'); if(d){d.open=true;"
                  "d.scrollIntoView({block:'start'});}}")
    page.wait_for_timeout(600)
    page.screenshot(path=os.path.join(OUT, 'legend-practice-390.png'))
    page.evaluate("()=>window.scrollBy(0,700)")
    page.wait_for_timeout(400)
    page.screenshot(path=os.path.join(OUT, 'legend-practice-390-2.png'))

    br.close()

print(json.dumps(dict(report=report, console_errors=errs, http_errors=bad),
                 ensure_ascii=False, indent=1))
