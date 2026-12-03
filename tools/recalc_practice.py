#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전·모의고사 250곡의 별점·유형 칩·메타를 타임라인 실측값으로 다시 계산해
data/practice.js 를 고친다. (곡 PNG/PDF 는 건드리지 않는다)

실행: python3 tools/recalc_practice.py [--check]
"""
import json
import os
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rate_lib as R

ROOT = R.ROOT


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
    if (irregular and f['yo'] >= 18) or f['yo'] >= 22:
        cats.append('byeon')
    if it['key'] != 'E♭':
        cats.append('comp')
    return cats


def fmt_pct(v):
    return str(int(round(v)))


def build_texts(it, f):
    byeon = max(0, len(it['meters']) - 1)
    lo, hi = R.note_name(f['lo']), R.note_name(f['hi'])
    yo = fmt_pct(f['yo'])
    focus = '%s~%s · 변박 %d회 · 역취 %s%%' % (lo, hi, byeon, yo)
    bits = ['변박 %d회' % byeon]
    if f['tup']:
        bits.append('5·6·7·9잇단 %d마디' % f['tup'])
    bits.append('역취 %s%%' % yo)
    bits.append('당김·붙임 %s%%' % fmt_pct(f['sync']))
    if f['grace']:
        bits.append('장식음 %d음' % f['grace'])
    ev = ' · '.join(bits)
    return focus, ev, ' · '.join(bits[:3])


def main():
    check = '--check' in sys.argv
    P = load_practice()
    items = P['items']
    feats = {}
    for it in items:
        feats[it['code']] = R.features(R.load_tl(it['no']), it['meters'])
    index = R.difficulty_index(items, feats)
    stars = R.stars_from_index(index)
    R.apply_floors(stars, items, feats)

    old = {it['code']: it['stars'] for it in items}
    for it in items:
        f = feats[it['code']]
        st = stars[it['code']]
        focus, ev, point = build_texts(it, f)
        it['stars'] = st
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
        it['metrics'] = {
            'yo': round(f['yo'], 1), 'tup': f['tup'], 'leap': round(f['leap'], 1),
            'sync': round(f['sync'], 1), 'grace': f['grace'], 'minMs': f['minMs'],
            'tempoMax': f['tempoMax'], 'tempoMin': f['tempoMin'],
        }
        it['idx'] = index[it['code']]

    cnt = collections.Counter(it['stars'] for it in items)
    ty = {c: sum(1 for it in items if c in it['cats']) for c in ('eb', 'rhythm', 'byeon', 'comp')}
    eb = sum(1 for it in items if it['key'] == 'E♭')
    P['meta'] = dict(P.get('meta') or {})
    P['meta'].update({
        'total': len(items), 'eb': eb, 'version': 'v2',
        'stars': {('%.1f' % k): v for k, v in sorted(cnt.items())},
        'cats': ty,
        'rating': 'index+rank v2',
    })
    print('별점', dict(sorted(cnt.items())))
    print('유형', ty)
    if check:
        moved = [(c, old[c], stars[c]) for c in old if old[c] != stars[c]]
        print('바뀐 곡', len(moved), '/', len(old))
        print('  예:', moved[:10])
        print('역취 0으로 남은 곡', sum(1 for it in items if it['yoechwi'] is False))
        return
    out = ('/* 자동 생성: tools/recalc_practice.py — 실전 연습 100 + 모의고사 150 (정예 250곡).\n'
           '   별점 = 타임라인 실측 지표(역취·잇단·도약·당김·장식음·불균등 박자·템포·조표·최단음)의\n'
           '   가중 지수 순위를 9단계로 나눈 값 + 불균등 박자 최소 2.5 · 역취 25% 이상 최소 4.0. */\n'
           'window.PRACTICE = ' + json.dumps(P, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(os.path.join(ROOT, 'data', 'practice.js'), 'w', encoding='utf-8') as fh:
        fh.write(out)
    print('data/practice.js 씀 · %.1fKB' % (len(out.encode()) / 1024))


if __name__ == '__main__':
    main()
