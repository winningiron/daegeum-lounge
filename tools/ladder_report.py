#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전·모의고사 250곡의 난이도 사다리 상태를 잰다 (검수 보고용).

  python3 tools/ladder_report.py [--json 파일]

재는 것
  - 별점(★) 구간별 곡 수·평균 변박(박자 바뀜) 횟수·최소 변박·평균 장식음·평균 잇단 마디
  - ★1.0~1.5(입문) 평균 변박 수
  - 단계(stage) 안에서 곡 순서대로 별점이 오름차순인지 (역행 건수·일치율)
  - 단계 마지막 곡이 그 단계 최고 난이도인지 (마지막 곡의 순위)
  - M201 지표
"""
import json
import os
import sys
import collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load():
    src = open(os.path.join(ROOT, 'data', 'practice.js'), encoding='utf-8').read()
    return json.loads(src[src.index('{'):src.rindex('}') + 1])


def byeon(it):
    return max(0, len(it['meters']) - 1)


def report(P):
    items = P['items']
    out = {}
    bands = collections.defaultdict(list)
    for it in items:
        bands[it['stars']].append(it)
    out['stars'] = {}
    for st in sorted(bands):
        rows = bands[st]
        out['stars'][('%.1f' % st)] = {
            'n': len(rows),
            'byeon_avg': round(sum(byeon(r) for r in rows) / len(rows), 2),
            'byeon_min': min(byeon(r) for r in rows),
            'byeon_max': max(byeon(r) for r in rows),
            'grace_avg': round(sum(r['metrics']['grace'] for r in rows) / len(rows), 1),
            'tup_avg': round(sum(r['metrics']['tup'] for r in rows) / len(rows), 1),
        }
    intro = [r for r in items if r['stars'] <= 1.5]
    out['intro'] = {
        'n': len(intro),
        'byeon_avg': round(sum(byeon(r) for r in intro) / max(1, len(intro)), 2),
        'byeon_min': min((byeon(r) for r in intro), default=None),
        'byeon_max': max((byeon(r) for r in intro), default=None),
        'grace_max': max((r['metrics']['grace'] for r in intro), default=None),
        'tup_max': max((r['metrics']['tup'] for r in intro), default=None),
        'codes': [r['code'] for r in intro],
    }
    # 단계 안 오름차순
    stages = collections.OrderedDict()
    for it in items:
        if it['kind'] != 'real':
            continue
        stages.setdefault(it['stage'], []).append(it)
    out['stages'] = {}
    inv_total = pair_total = 0
    for key, rows in stages.items():
        seq = [r['stars'] for r in rows]
        inv = sum(1 for a, b in zip(seq, seq[1:]) if b < a)
        pairs = len(seq) - 1
        inv_total += inv
        pair_total += pairs
        last = rows[-1]
        rank = sum(1 for r in rows[:-1] if r['stars'] <= last['stars'] and r['idx'] <= last['idx'])
        out['stages'][key] = {
            'codes': [r['code'] for r in rows],
            'stars': seq,
            'inversions': inv,
            'ascending': inv == 0,
            'last_code': last['code'],
            'last_star': last['stars'],
            'last_is_max': last['stars'] == max(seq)
            and last['idx'] == max(r['idx'] for r in rows),
            'last_rank_by_idx': 1 + sum(1 for r in rows if r['idx'] > last['idx']),
        }
    out['stage_inversions'] = inv_total
    out['stage_pairs'] = pair_total
    out['stage_ascending_rate'] = round(100 * (pair_total - inv_total) / max(1, pair_total), 1)
    out['last_is_max_rate'] = round(
        100 * sum(1 for s in out['stages'].values() if s['last_is_max']) / max(1, len(out['stages'])), 1)
    m201 = next((r for r in items if r['code'] == 'M201'), None)
    if m201:
        out['M201'] = {
            'stars': m201['stars'], 'byeon': byeon(m201), 'meters': m201['meters'],
            'grace': m201['metrics']['grace'], 'tup': m201['metrics']['tup'],
            'range': [m201['lo'], m201['hi']], 'tempoMax': m201['metrics']['tempoMax'],
        }
    return out


def main():
    r = report(load())
    txt = json.dumps(r, ensure_ascii=False, indent=1)
    print(txt)
    if '--json' in sys.argv:
        path = sys.argv[sys.argv.index('--json') + 1]
        with open(path, 'w', encoding='utf-8') as f:
            f.write(txt)


if __name__ == '__main__':
    main()
