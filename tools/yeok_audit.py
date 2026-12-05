#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라운지 710곡(초견 460 + 실전·모의고사 250)의 저취·역취 사용을 전수 실측한다.

2026-12-05 정의 (승철 님 기준)
  저취 B♭3~A4  = MIDI 58~69
  평취 B♭4~A5  = MIDI 70~81
  역취 B♭5~F6  = MIDI 82~89

`data/tl/NNN.json` 의 타임라인(본음만, 장식음 v=1 제외)에서 센다.
탭/난이도/단계별로 묶어 저취·역취 음수와 비율, 역취/저취 비율, F6/E♭6 비율,
역취 0음 곡 수, 곡 앞·뒤 절반의 역취 배치를 낸다.

usage
  python3 tools/yeok_audit.py [--json out.json] [--rows rows.json] [--brief]
"""
import collections
import glob
import json
import os
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

LOW_LO, LOW_HI = 58, 69          # 저취 B♭3~A4
PYEONG_LO, PYEONG_HI = 70, 81    # 평취 B♭4~A5
YEOK_LO, YEOK_HI = 82, 89        # 역취 B♭5~F6
YEOK_CORE_HI = 87                # 시·도·레·미♭ (B♭5~E♭6) 핵심
EB6, E6, F6 = 87, 88, 89
BB5 = 82


def load_meta():
    """{no: dict(tab, group, level)} — 라운지에 실제로 실린 710곡."""
    meta = {}
    s = open(os.path.join(REPO, 'data', 'pieces.js'), encoding='utf-8').read()
    for p in json.loads(s[s.index('['):s.rindex(']') + 1]):
        meta[p['no']] = dict(tab='초견', group=p.get('level'), level=p.get('level'),
                             title=p.get('title'))
    s = open(os.path.join(REPO, 'data', 'practice.js'), encoding='utf-8').read()
    for p in json.loads(s[s.index('{'):s.rindex('}') + 1])['items']:
        meta[p['no']] = dict(tab=('실전' if p.get('kind') == 'real' else '모의고사'),
                             group=('%s %s' % (p.get('code', '')[:1], p.get('stage') or p.get('band'))),
                             level=p.get('level'), title=p.get('title'),
                             code=p.get('code'), stage=p.get('stage'), stars=p.get('stars'))
    return meta


def load_rows():
    meta = load_meta()
    rows = []
    for f in sorted(glob.glob(os.path.join(REPO, 'data', 'tl', '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        no = d['no']
        if no not in meta:
            continue
        notes = [n for n in (d.get('notes') or []) if n[4] != 1]
        mid = [n[2] for n in notes]
        n = max(1, len(mid))
        lo = sum(1 for m in mid if LOW_LO <= m <= LOW_HI)
        ye = sum(1 for m in mid if YEOK_LO <= m <= YEOK_HI)
        core = sum(1 for m in mid if YEOK_LO <= m <= YEOK_CORE_HI)
        eb6 = sum(1 for m in mid if m == EB6)
        f6 = sum(1 for m in mid if m == F6)
        # 역취가 곡의 어느 자리에 몰리는가 — 앞 절반 / 뒤 절반
        half = len(mid) / 2.0
        ye_front = sum(1 for i, m in enumerate(mid) if YEOK_LO <= m <= YEOK_HI and i < half)
        # 역취 프레이즈 덩어리 수 (연속 2음 이상 묶음)
        runs = 0
        prev = False
        for m in mid:
            cur = YEOK_LO <= m <= YEOK_HI
            if cur and not prev:
                runs += 1
            prev = cur
        r = dict(no=no, notes=len(mid), low=lo, yeok=ye, core=core,
                 eb6=eb6, f6=f6, bb5=sum(1 for m in mid if m == BB5),
                 b5=sum(1 for m in mid if m == 83),
                 e6=sum(1 for m in mid if m == E6),
                 yeok_front=ye_front, runs=runs,
                 lo_min=min(mid) if mid else 0, hi_max=max(mid) if mid else 0,
                 ratio=(ye / lo) if lo else None,
                 f6_ratio=(f6 / eb6) if eb6 else None)
        r.update(meta[no])
        rows.append(r)
    return rows


def agg(rows, key=None):
    out = dict(pieces=len(rows), notes=sum(r['notes'] for r in rows),
               low=sum(r['low'] for r in rows), yeok=sum(r['yeok'] for r in rows),
               core=sum(r['core'] for r in rows), eb6=sum(r['eb6'] for r in rows),
               f6=sum(r['f6'] for r in rows), e6=sum(r['e6'] for r in rows),
               bb5=sum(r['bb5'] for r in rows), b5=sum(r['b5'] for r in rows),
               yeok_front=sum(r['yeok_front'] for r in rows),
               low_pieces=sum(1 for r in rows if r['low']),
               yeok_pieces=sum(1 for r in rows if r['yeok']),
               core_pieces=sum(1 for r in rows if r['core']),
               f6_pieces=sum(1 for r in rows if r['f6']),
               eb6_pieces=sum(1 for r in rows if r['eb6']))
    n = max(1, out['notes'])
    out['low_pct'] = round(100.0 * out['low'] / n, 2)
    out['yeok_pct'] = round(100.0 * out['yeok'] / n, 2)
    out['yeok_core_pct'] = round(100.0 * out['core'] / n, 2)
    out['yeok_per_low'] = round(out['yeok'] / out['low'], 3) if out['low'] else None
    out['f6_ratio'] = round(out['f6'] / out['eb6'], 3) if out['eb6'] else None
    out['yeok_front_pct'] = round(100.0 * out['yeok_front'] / out['yeok'], 1) if out['yeok'] else None
    out['yeok_zero_pieces'] = sum(1 for r in rows if r['yeok'] == 0)
    out['core_zero_pieces'] = sum(1 for r in rows if r['core'] == 0)
    # 곡 뒤 절반에 80% 넘게 몰린 곡 수
    out['back_heavy_pieces'] = sum(
        1 for r in rows if r['yeok'] >= 5 and
        (r['yeok'] - r['yeok_front']) / r['yeok'] > 0.80)
    out['runs_avg'] = round(sum(r['runs'] for r in rows) / max(1, len(rows)), 2)
    return out


def report(rows):
    out = dict(total=agg(rows))
    tabs = collections.OrderedDict()
    for r in rows:
        tabs.setdefault(r['tab'], []).append(r)
    out['tabs'] = collections.OrderedDict((k, agg(v)) for k, v in tabs.items())
    levels = collections.OrderedDict()
    for lv in ('초급', '중급', '고급'):
        out['levels'] = out.get('levels') or {}
        ps = [r for r in rows if r.get('level') == lv]
        if ps:
            out['levels'][lv] = agg(ps)
    groups = collections.OrderedDict()
    for key in ('초급', '중급', '고급'):
        groups['초견 %s' % key] = [r for r in rows if r['tab'] == '초견' and r['level'] == key]
    for key in ('basic', 'gutgeori', 'jajinmori', 'byeonbak', 'five', 'sixseven',
                'nine', 'yeokchwi', 'chromatic', 'final'):
        ps = [r for r in rows if r.get('stage') == key]
        if ps:
            groups['실전 ' + key] = ps
    out['groups'] = collections.OrderedDict((k, agg(v)) for k, v in groups.items() if v)
    # 초견 번호대 (1~10, 11~50, 51~120, 121~340, 341~460)
    bands = [('초견 1~10', 1, 10), ('초견 11~50', 11, 50), ('초견 51~120', 51, 120),
             ('초견 121~340', 121, 340), ('초견 341~460', 341, 460)]
    out['bands'] = collections.OrderedDict(
        (lab, agg([r for r in rows if r['tab'] == '초견' and a <= r['no'] <= b]))
        for lab, a, b in bands)
    # 모의고사 등급대 (M201~208 입문, 나머지)
    mock = [r for r in rows if r['tab'] == '모의고사']
    out['mock_bands'] = collections.OrderedDict(
        [('M201~208', agg([r for r in mock if r['no'] in range(1201, 1209)])),
         ('M209~250', agg([r for r in mock if r['no'] in range(1209, 1251)])),
         ('M251~300', agg([r for r in mock if r['no'] in range(1251, 1301)]))])
    # 역취 음이 가장 적은 곡
    out['thinnest'] = [[r['no'], r.get('code') or r['title'], r['yeok'], r['core']]
                       for r in sorted(rows, key=lambda r: (r['yeok'], r['core']))[:12]]
    return out


def main():
    rows = load_rows()
    out = report(rows)
    if '--brief' in sys.argv:
        # 사람이 읽는 요약만
        def line(lab, a):
            print(f"{lab:16s} 곡 {a['pieces']:3d}  저취 {a['low']:6d} ({a['low_pct']:5.2f}%)  "
                  f"역취 {a['yeok']:6d} ({a['yeok_pct']:5.2f}%)  역취/저취 "
                  f"{a['yeok_per_low'] if a['yeok_per_low'] is not None else '-':>6}  "
                  f"F6/E♭6 {a['f6_ratio'] if a['f6_ratio'] is not None else '-':>5}  "
                  f"역취0곡 {a['yeok_zero_pieces']:3d}  앞절반 {a['yeok_front_pct']}%")
        line('전체', out['total'])
        for k, v in out['tabs'].items():
            line(k, v)
        for k, v in out['groups'].items():
            line(k, v)
        for k, v in out['bands'].items():
            line(k, v)
        for k, v in out['mock_bands'].items():
            line(k, v)
        print('역취 적은 곡', out['thinnest'])
        if '--json' in sys.argv:
            pass
    print(json.dumps(out, ensure_ascii=False, indent=1) if '--brief' not in sys.argv else '')
    if '--json' in sys.argv:
        path = sys.argv[sys.argv.index('--json') + 1]
        json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('saved', path, file=sys.stderr)
    if '--rows' in sys.argv:
        path = sys.argv[sys.argv.index('--rows') + 1]
        json.dump(rows, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('saved', path, file=sys.stderr)


if __name__ == '__main__':
    main()
