#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""대금 라운지 전수 검증 (2026-12-06 교차 검수 반영분).

검사 항목
  1. 음역 B♭3~F6(58~89) 이탈 0 · 마디수(lines 합 == bars) 불일치 0 · 7단
  2. 음역 표기(rng ↔ 화면 이름 ↔ 악보 철자) 불일치 0 — 이명동음
  3. 역취 라벨의 계명 == 곡에 실제로 나온 역취 음(B♭5~F6) 100%
  4. 중복 제목 0 (초견 460 · 실전·모의고사 250)
  5. 변박·불균등 박자·역취 25% 바닥 규칙 위반 0 · ★3.5 쏠림(분포) 확인
  6. 역취/저취 비율 · F6/E♭6 비율 유지

실행: python3 tools/verify_lounge_fix.py
"""
import json
import os
import re
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import names
from pieces import PIECES

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YEOK_LO, YEOK_HI = 82, 89
STAGE_FLOOR = {'basic': 1.0, 'gutgeori': 1.5, 'jajinmori': 2.0, 'byeonbak': 2.5,
               'five': 2.5, 'sixseven': 3.0, 'nine': 3.0, 'yeokchwi': 3.5,
               'chromatic': 3.5, 'final': 4.0}
fails = []


def fail(msg):
    fails.append(msg)
    print('  ✗', msg)


def load_js(path, varname):
    src = open(path, encoding='utf-8').read()
    a = src.index('[') if varname == 'PIECES' else src.index('{')
    b = src.rindex(']') if varname == 'PIECES' else src.rindex('}')
    return json.loads(src[a:b + 1])


def deg_midi(deg):
    m = re.match(r'^([도레미파솔라시])([♭♯]*)$', deg)
    if not m:
        return None
    ko = {'도': 'C', '레': 'D', '미': 'E', '파': 'F', '솔': 'G', '라': 'A', '시': 'B'}[m.group(1)]
    alter = m.group(2).count('♯') - m.group(2).count('♭')
    return (ko, alter)


def spell_to_midi(name):
    return names.midi(names.parse_name(name))


def main():
    print('== 초견 460 ==')
    pieces = load_js(os.path.join(ROOT, 'data', 'pieces.js'), 'PIECES')
    assert len(pieces) == 460, len(pieces)
    hi_count = collections.Counter()
    f6 = eb6 = 0
    for cfg in PIECES:
        br = g.line_breaks(cfg)
        total = g.piece_total(cfg)
        xml, b, mxs = g.build_piece(cfg, breaks_at=br)
        pitches = [it['pitch'] for mx in mxs for it in mx['items']
                   if not it['rest'] and not it.get('grace')]
        mids = [names.midi(p) for p in pitches]
        meta = next(p for p in pieces if p['no'] == cfg['no'])
        # 1. 음역·마디
        if min(mids) < g.LOW_MIDI or max(mids) > g.HIGH_MIDI:
            fail(f"#{cfg['no']} 음역 이탈 {min(mids)}~{max(mids)}")
        if sum(meta['lines']) != meta['bars'] or len(meta['lines']) != 7:
            fail(f"#{cfg['no']} 마디수 {sum(meta['lines'])} != {meta['bars']} (단 {len(meta['lines'])})")
        # 2. 이명동음 — rng(미디) ↔ 화면 이름 ↔ 악보 철자
        loP, hiP = names.range_names(pitches)
        if [meta['rng'][0], meta['rng'][1]] != [min(mids), max(mids)]:
            fail(f"#{cfg['no']} rng {meta['rng']} != 실제 {min(mids)}~{max(mids)}")
        if meta.get('loName') != names.spell(loP) or meta.get('hiName') != names.spell(hiP):
            fail(f"#{cfg['no']} 음역 이름 {meta.get('loName')}~{meta.get('hiName')} != 악보 "
                 f"{names.spell(loP)}~{names.spell(hiP)}")
        if spell_to_midi(meta['loName']) != meta['rng'][0] or \
                spell_to_midi(meta['hiName']) != meta['rng'][1]:
            fail(f"#{cfg['no']} 이름↔rng 미디 불일치")
        m = re.match(r'^([A-G][♭♯]?\d)~([A-G][♭♯]?\d)', meta['focus'])
        if not m or m.group(1) != meta['loName'] or m.group(2) != meta['hiName']:
            fail(f"#{cfg['no']} focus 음역 표기 '{meta['focus'][:20]}' != {meta['loName']}~{meta['hiName']}")
        # 3. 역취 라벨 == 실제 역취 음
        yeok = [p for p in pitches if YEOK_LO <= names.midi(p) <= YEOK_HI]
        ymidi = {names.midi(p) for p in yeok}
        lab = re.search(r'역취 ([^0-9]+?) (\d+)음/(\d+)마디', meta['focus'])
        if ymidi:
            if len(yeok) >= 8:
                if not lab:
                    fail(f"#{cfg['no']} 역취 라벨 없음 (역취 {len(yeok)}음)")
                else:
                    degs = [d for d in lab.group(1).split('·') if d]
                    degs_of = collections.defaultdict(set)
                    for p in yeok:
                        degs_of[names.midi(p)].add(names.ko_degree(p))
                    got = set()
                    for d in degs:
                        if deg_midi(d) is None:
                            fail(f"#{cfg['no']} 계명 '{d}' 해석 불가")
                            continue
                        cand = {m2 for m2, ds in degs_of.items() if d in ds}
                        if not cand:
                            fail(f"#{cfg['no']} 라벨 계명 '{d}' 가 곡에 없음")
                        got |= cand
                    if got != ymidi:
                        fail(f"#{cfg['no']} 라벨 역취 음 {sorted(got)} != 실제 {sorted(ymidi)}")
                    if len(degs) != len(set(degs)):
                        fail(f"#{cfg['no']} 라벨 계명 중복")
                    if len(got) != len(ymidi):
                        fail(f"#{cfg['no']} 라벨이 한 소리를 두 이름으로 적음")
                    if int(lab.group(2)) != len(yeok):
                        fail(f"#{cfg['no']} 라벨 역취 음수 {lab.group(2)} != {len(yeok)}")
        hi_count[names.spell(hiP)] += 1
        f6 += sum(1 for m2 in mids if m2 == 89)
        eb6 += sum(1 for m2 in mids if m2 == 87)
    titles = collections.Counter(p['title'] for p in pieces)
    dup = [t for t, c in titles.items() if c > 1]
    if dup:
        fail(f'중복 제목 {dup}')
    print('  최고음 분포', hi_count.most_common(6))
    print('  F6/E♭6 = %d/%d = %.1f%%' % (f6, eb6, 100 * f6 / max(1, eb6)))
    print('  역취 라벨 곡', sum(1 for p in pieces if '역취 ' in p['focus'] and '음/' in p['focus']))

    print('== 실전·모의고사 250 ==')
    P = load_js(os.path.join(ROOT, 'data', 'practice.js'), 'PRACTICE')
    items = P['items']
    assert len(items) == 250, len(items)
    star_cnt = collections.Counter(it['stars'] for it in items)
    print('  별점', dict(sorted(star_cnt.items())))
    titles = collections.Counter(it['title'] for it in items)
    dup = [t for t, c in titles.items() if c > 1]
    if dup:
        fail(f'실전·모의고사 중복 제목 {dup}')
    yeok_pct = []
    for it in items:
        tl = json.load(open(os.path.join(ROOT, 'data', 'tl', '%03d.json' % it['no'])
                            if it['no'] < 1000 else
                            os.path.join(ROOT, 'data', 'tl', '%d.json' % it['no']), encoding='utf-8'))
        main_notes = [n for n in tl['notes'] if n[4] != 1]
        mids = [n[2] for n in main_notes]
        lo, hi = min(mids), max(mids)
        if lo < g.LOW_MIDI or hi > g.HIGH_MIDI:
            fail(f"{it['code']} 음역 이탈")
        if spell_to_midi(it['lo']) != lo or spell_to_midi(it['hi']) != hi:
            fail(f"{it['code']} 음역 이름 {it['lo']}~{it['hi']} != 실제 미디 {lo}~{hi}")
        m = re.match(r'^([A-G][♭♯]?\d)~([A-G][♭♯]?\d)', it['focus'])
        if not m or m.group(1) != it['lo'] or m.group(2) != it['hi']:
            fail(f"{it['code']} focus 음역 불일치")
        yo = sum(1 for x in mids if x >= 82) / max(1, len(mids)) * 100
        yeok_pct.append(yo)
        floor = 3.0 if it['byeon'] >= 7 else 2.5 if it['byeon'] >= 5 else 2.0 if it['byeon'] >= 3 else 1.0
        if any(mm in ('5/8', '7/8') for mm in it['meters']):
            floor = max(floor, 2.5)
        if yo >= 25:
            floor = max(floor, 3.5)
        if it['kind'] == 'real':
            floor = max(floor, STAGE_FLOOR.get(it['stage'], 1.0))
        if it['stars'] < floor:
            fail(f"{it['code']} 바닥 위반 ★{it['stars']} < {floor} (역취 {yo:.1f}% · 변박 {it['byeon']})")
        if sum(1 for _ in it['meters']) == 0:
            fail(f"{it['code']} 박자 없음")
    print('  역취 평균 %.1f%%' % (sum(yeok_pct) / len(yeok_pct)))
    top = max(star_cnt.values())
    if top > 40:
        fail(f'별점 쏠림 — 한 칸 {top}곡')
    print('  한 칸 최대 %d곡 (250/9=%.1f)' % (top, 250 / 9))

    print()
    if fails:
        print('실패 %d건' % len(fails))
        return 1
    print('전수 검증 통과 — 0건')
    return 0


if __name__ == '__main__':
    sys.exit(main())
