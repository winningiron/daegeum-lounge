#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전·모의고사 250곡의 별점·유형 칩·메타를 타임라인 실측값으로 다시 계산해
data/practice.js 를 고친다. (곡 PNG/PDF 는 건드리지 않는다)

2026-12-03 v3
  - 실전 100곡(P001~P100)의 별점은 **단계 사다리**를 그대로 쓴다. 10곡씩 단계 안에서
    P 번호가 올라가면 별점도 오르고, 단계 마지막 곡이 그 단계의 상한이다.
    (tools/gen_real100.py 가 지수 순으로 줄을 세우고 real.json 에 별점을 써 둔다)
  - 모의고사 150곡의 별점은 실전 곡의 (지수 → 별점) 계단을 보간해 붙인다.
    그래서 같은 지수면 같은 별점이 나오고, 모의고사만 따로 놀지 않는다.
  - 바닥: 변박 3회 이상 2.0 · 5회 이상 2.5 · 7회 이상 3.0, 불균등 박자 2.5,
    역취 25% 이상 4.0. ★1.0~1.5(입문)는 변박 1~2회 이하 곡만 남는다.
  - 실전 곡은 stage 순서 → P 번호 순, 모의고사는 번호 순으로 목록을 다시 세운다.

실행: python3 tools/recalc_practice.py [--check]
"""
import bisect
import json
import os
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rate_lib as R

ROOT = R.ROOT
STAGE_ORDER = ['basic', 'gutgeori', 'jajinmori', 'byeonbak', 'five',
               'sixseven', 'nine', 'yeokchwi', 'chromatic', 'final']


def load_practice():
    src = open(os.path.join(ROOT, 'data', 'practice.js'), encoding='utf-8').read()
    body = src[src.index('{'):src.rindex('}') + 1]
    return json.loads(body)


def band_of(stars):
    if stars <= 2.5:
        return '1-2'
    if stars <= 3.5:
        return '3'
    if stars <= 4.5:
        return '4'
    return '5'


def cats_of(it, f):
    cats = []
    if it['key'] == 'E♭':
        cats.append('eb')
    irregular = any(m in ('5/8', '7/8') for m in it['meters'])
    if f['tup'] >= 12 or f['sync'] >= 18:
        cats.append('rhythm')
    if (irregular and f['yo'] >= 18) or f['yo'] >= 22 or f['byeon'] >= 5:
        cats.append('byeon')
    if it['key'] != 'E♭':
        cats.append('comp')
    return cats


def fmt_pct(v):
    return str(int(round(v)))


def build_texts(it, f):
    byeon = f['byeon']
    lo, hi = R.note_name(f['lo']), R.note_name(f['hi'])
    yo = fmt_pct(f['yo'])
    first = '박자 고정' if not byeon else '변박 %d회' % byeon
    focus = '%s~%s · %s' % (lo, hi, first)
    bits = [first]
    if f['tup']:
        bits.append('잇단·3연음 %d마디' % f['tup'])
    if f['yo'] >= 5:
        bits.append('역취 %s%%' % yo)
    bits.append('당김·붙임 %s%%' % fmt_pct(f['sync']))
    if f['grace']:
        bits.append('장식음 %d음' % f['grace'])
    ev = ' · '.join(bits)
    return focus, ev, ' · '.join(bits[:3])


def curve(xs, ys):
    """(지수, 별점) 계단 → 보간 함수. 양 끝은 끝 구간 기울기로 살짝 늘린다."""
    def slope(i, j):
        if xs[j] == xs[i]:
            return 0.0
        return (ys[j] - ys[i]) / (xs[j] - xs[i])

    first = next((slope(i, i + 1) for i in range(len(xs) - 1) if xs[i + 1] > xs[i]), 0.0)
    last = next((slope(i, i + 1) for i in reversed(range(len(xs) - 1)) if xs[i + 1] > xs[i]), 0.0)

    def fn(x):
        if x <= xs[0]:
            return ys[0] + (x - xs[0]) * first
        if x >= xs[-1]:
            return ys[-1] + (x - xs[-1]) * last
        i = bisect.bisect_right(xs, x) - 1
        i = max(0, min(i, len(xs) - 2))
        if xs[i + 1] == xs[i]:
            return max(ys[i], ys[i + 1])
        t = (x - xs[i]) / (xs[i + 1] - xs[i])
        return ys[i] + t * (ys[i + 1] - ys[i])
    return fn


def main():
    check = '--check' in sys.argv
    P = load_practice()
    items = P['items']
    feats = {}
    for it in items:
        feats[it['code']] = R.features(R.load_tl(it['no']), it['meters'])
    index = {it['code']: R.abs_index(feats[it['code']], it['meters'], it['key'])
             for it in items}

    old = {it['code']: it['stars'] for it in items}
    reals = [it for it in items if it['kind'] == 'real']
    mocks = [it for it in items if it['kind'] != 'real']

    # 실전 — 단계 안 P 번호 순 별점이 비내림이 되게 (생성기가 쓴 사다리를 그대로 쓴다)
    for it in reals:
        it['stars'] = max(it['stars'], R.byeon_floor(feats[it['code']]['byeon']))
        if any(m in ('5/8', '7/8') for m in it['meters']):
            it['stars'] = max(it['stars'], 2.5)
        it['stars'] = max(1.0, min(5.0, it['stars']))
    by_stage = collections.defaultdict(list)
    for it in reals:
        by_stage[it['stage']].append(it)
    for rows in by_stage.values():
        rows.sort(key=lambda r: int(r['code'][1:]))
        prev = 0.0
        for it in rows:
            it['stars'] = max(prev, it['stars'])
            prev = it['stars']

    # 모의고사 — 150곡 안에서 지수 순위로 1.0~5.0 을 고르게 나눈 뒤 바닥을 덮는다
    order = sorted(mocks, key=lambda it: (index[it['code']], it['code']))
    n = len(order)
    for rank, it in enumerate(order):
        f = feats[it['code']]
        st = round((1 + 4 * rank / max(1, n - 1)) * 2) / 2
        st = max(st, R.byeon_floor(f['byeon']))
        if any(m in ('5/8', '7/8') for m in it['meters']):
            st = max(st, 2.5)
        if f['yo'] >= 32:
            st = max(st, 4.0)
        elif f['yo'] >= 25:
            st = max(st, 3.5)
        it['stars'] = max(1.0, min(5.0, st))

    for it in items:
        f = feats[it['code']]
        st = it['stars']
        focus, ev, point = build_texts(it, f)
        it['starText'] = R.star_text(st)
        it['diff'] = R.diff_of(st)
        it['band'] = band_of(st)
        it['lo'] = R.note_name(f['lo'])
        it['hi'] = R.note_name(f['hi'])
        it['yoechwi'] = f['hi'] >= 83
        it['focus'] = focus
        it['evaluation'] = ev
        it['point'] = point
        it['cats'] = cats_of(it, f)
        it['byeon'] = f['byeon']
        it['metrics'] = {
            'yo': round(f['yo'], 1), 'tup': f['tup'], 'leap': round(f['leap'], 1),
            'sync': round(f['sync'], 1), 'grace': f['grace'], 'minMs': f['minMs'],
            'tempoMax': f['tempoMax'], 'tempoMin': f['tempoMin'],
        }
        it['idx'] = index[it['code']]

    # 목록 순서 — 실전은 단계 순·P 번호 순, 모의고사는 번호 순
    items.sort(key=lambda it: (0, STAGE_ORDER.index(it['stage'])
                               if it['stage'] in STAGE_ORDER else 9,
                               int(it['code'][1:]))
               if it['kind'] == 'real' else (1, int(it['code'][1:])))
    P['items'] = items

    cnt = collections.Counter(it['stars'] for it in items)
    ty = {c: sum(1 for it in items if c in it['cats']) for c in ('eb', 'rhythm', 'byeon', 'comp')}
    eb = sum(1 for it in items if it['key'] == 'E♭')
    P['meta'] = dict(P.get('meta') or {})
    P['meta'].update({
        'total': len(items), 'eb': eb, 'version': 'v3',
        'stars': {('%.1f' % k): v for k, v in sorted(cnt.items())},
        'cats': ty,
        'rating': 'index ladder v3',
    })
    print('별점', {('%.1f' % k): v for k, v in sorted(cnt.items())})
    print('유형', ty)
    if check:
        moved = [(c, old[c], it['stars']) for it in items
                 for c in [it['code']] if old[c] != it['stars']]
        print('바뀐 곡', len(moved), '/', len(old))
        print('  예:', moved[:10])
        intro = [it for it in items if it['stars'] <= 1.5]
        print('★1.0~1.5', len(intro), '곡 · 변박 평균',
              round(sum(it['byeon'] for it in intro) / max(1, len(intro)), 2),
              '· 최소', min((it['byeon'] for it in intro), default=None))
        return
    out = ('/* 자동 생성: tools/recalc_practice.py — 실전 연습 100 + 모의고사 150 (정예 250곡).\n'
           '   별점 = 단계 사다리(실전) + 실측 지수 보간(모의고사). 지수는 변박·불균등 박자·잇단·\n'
           '   역취·도약·당김·장식음·템포·조표·최단음의 고정 눈금 가중합(rate_lib.abs_index).\n'
           '   바닥: 변박 3회↑ 2.0 · 5회↑ 2.5 · 7회↑ 3.0 · 불균등 박자 2.5 · 역취 25%↑ 4.0. */\n'
           'window.PRACTICE = ' + json.dumps(P, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(os.path.join(ROOT, 'data', 'practice.js'), 'w', encoding='utf-8') as fh:
        fh.write(out)
    print('data/practice.js 씀 · %.1fKB' % (len(out.encode()) / 1024))


if __name__ == '__main__':
    main()
