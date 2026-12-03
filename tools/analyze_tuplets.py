#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""연음(tuplet) 음 하나가 실제로 얼마나 짧은지(ms) 재서, 대금으로 칠 수 없는 곳을 찾는다.

시가 = 그 마디 박자·템포에서의 실제 초. 6/8·9/8·12/8 은 템포가 점4분 기준이라
4분 = 템포×1.5 (extract_timeline.py 와 같은 규칙).

usage: python3 tools/analyze_tuplets.py [--all]
"""
import os, sys, collections
from fractions import Fraction

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
from pieces import PIECES

COMPOUND = ((6, 8), (9, 8), (12, 8))


def tempo_at(cfg, bar):
    t = None
    for k in sorted(cfg['tempos']):
        if k <= bar:
            t = cfg['tempos'][k]
    return t


def qpm_of(cfg, bar, meter):
    bpm = tempo_at(cfg, bar)
    return bpm * (1.5 if meter in COMPOUND else 1.0)


def analyze(cfg):
    br = g.line_breaks(cfg)
    xml, b, mxs = g.build_piece(cfg, breaks_at=br)
    out = []
    for m in mxs:
        meter = m['meter']
        qpm = qpm_of(cfg, m['number'], meter)
        for it in m['items']:
            if it.get('grace'):
                continue
            if not it.get('tup'):
                continue
            ms = float(it['dur']) * 5.0 / qpm * 1000.0
            out.append(dict(no=cfg['no'], bar=m['number'], ntype=it['ntype'],
                            dur=float(it['dur']), tup=it['tup'], ms=ms,
                            rest=bool(it['rest']), tempo=tempo_at(cfg, m['number']),
                            meter=g.METER_LABEL[meter]))
    return out


def main():
    rows = []
    for cfg in PIECES:
        rows.extend(analyze(cfg))
    print('연음 음 전체', len(rows))
    for tup in sorted(set(r['tup'] for r in rows)):
        sub = [r for r in rows if r['tup'] == tup]
        mss = sorted(r['ms'] for r in sub)
        n = len(mss)
        print(f'  tup {tup}: {n}음  ms min {mss[0]:.0f} / p10 {mss[n//10]:.0f} / median {mss[n//2]:.0f}')
    bins = [(0, 60), (60, 75), (75, 90), (90, 105), (105, 120), (120, 140), (140, 1000)]
    print('ms 분포:')
    for lo, hi in bins:
        sub = [r for r in rows if lo <= r['ms'] < hi]
        print(f'  {lo:4d}~{hi:4d}ms : {len(sub):5d}음  ({len(set(r["no"] for r in sub))}곡)')

    # 임계값별 곡 목록
    for th in (90, 105, 120, 140):
        bad = [r for r in rows if r['ms'] < th]
        nos = sorted(set(r['no'] for r in bad))
        print(f'\n< {th}ms : {len(bad)}음 / {len(nos)}곡')
        print('   ', ' '.join(map(str, nos)))

    # 특정 곡 상세
    if '--all' in sys.argv:
        by = collections.defaultdict(list)
        for r in rows:
            by[r['no']].append(r)
        for no in sorted(by):
            sub = by[no]
            worst = min(r['ms'] for r in sub)
            print(f'#{no:3d} {len(sub):4d}음  min {worst:6.1f}ms  '
                  f'{sub[0]["meter"]:5s} ♩={sub[0]["tempo"]}')


if __name__ == '__main__':
    main()
