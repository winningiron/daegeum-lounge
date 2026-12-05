#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""모바일 390×844 로 라운지 곡 네 개를 열어 캡처하고 콘솔·요청 오류·가로 넘침을 본다.

  python3 tools/shot_yeok.py <base_url> <out_dir>
"""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)

TARGETS = [
    ('scores', '초급', 5, 'chogyeon-0005'),       # 초급 1~50
    ('scores', '초급', 60, 'chogyeon-0060'),      # 초급 51~120
    ('practice', None, 1301, 'real-P001'),        # 실전 basic
    ('practice', None, 1201, 'mock-M201'),        # 모의고사 M201~208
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
    page.wait_for_timeout(700)
    for view, level, no, name in TARGETS:
        page.click(f'.vtab[data-view="{view}"]')
        page.wait_for_timeout(700)
        if level:
            page.click(f'.tab[data-level="{level}"]')
            page.wait_for_timeout(500)
        grid = '#grid .card' if view == 'scores' else '#practiceGrid .card'
        page.wait_for_selector(f'{grid}[data-no="{no}"]', timeout=8000)
        page.eval_on_selector(f'{grid}[data-no="{no}"] [data-open]', 'el => el.click()')
        page.wait_for_timeout(1200)
        page.wait_for_function(
            "() => document.getElementById('modal').getAttribute('aria-hidden') === 'false'",
            timeout=8000)
        page.wait_for_timeout(1200)
        r = dict(
            title=page.inner_text('#mTitle'),
            meta=page.inner_text('#mMeta'),
            pos=page.inner_text('#mPos'),
            overflow=page.evaluate("""()=>{const de=document.documentElement;
                return {sw:de.scrollWidth, cw:de.clientWidth};}"""),
            img=page.evaluate("()=>{const i=document.getElementById('mImg');"
                              "return {src:i.getAttribute('src'), w:i.naturalWidth, h:i.naturalHeight,"
                              " shown:!!(i.offsetWidth&&i.offsetHeight)};}"),
        )
        page.screenshot(path=os.path.join(OUT, name + '.png'))
        report[name] = r
        page.evaluate("() => document.getElementById('mClose').click()")
        page.wait_for_timeout(700)
    report['console_errors'] = errs[:]
    report['bad_responses'] = bad[:]
    br.close()

print(json.dumps(report, ensure_ascii=False, indent=1))
