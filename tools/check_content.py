#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""화면 문구·데이터 정합성 검사 (2026-12-03 v2).
별점 범례 숫자, 유형 칩 수, 460곡 통계 문구, 조바꿈 수가 실제 데이터와 맞는지 확인한다.
"""
import json
import os
import re
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rate_lib as R

ROOT = R.ROOT


def load_js(name):
    src = open(os.path.join(ROOT, 'data', name), encoding='utf-8').read()
    if name == 'pieces.js':
        return json.loads(src[src.index('['):src.rindex(']') + 1])
    return json.loads(src[src.index('{'):src.rindex('}') + 1])


def main():
    ok = True
    def want(cond, msg):
        nonlocal ok
        print(('  OK  ' if cond else '  FAIL ') + msg)
        if not cond:
            ok = False

    P = load_js('practice.js')
    items = P['items']
    Q = load_js('pieces.js')
    html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
    app = open(os.path.join(ROOT, 'assets', 'app.js'), encoding='utf-8').read()

    print('== 실전·모의고사 250곡')
    want(len(items) == 250, '곡 수 250')
    want(sum(1 for p in items if p['key'] == 'E♭') == 216, 'E♭ 216')
    for c in ('eb', 'rhythm', 'byeon', 'comp'):
        want(sum(1 for p in items if c in p['cats']) == P['meta']['cats'][c],
             '유형 %s = %d' % (c, P['meta']['cats'][c]))
    cnt = collections.Counter(p['stars'] for p in items)
    want(dict(cnt) == {float(k): v for k, v in P['meta']['stars'].items()}, '별점 분포가 meta와 같음')
    want(all(p.get('metrics') and p.get('idx') is not None for p in items), '전곡 metrics·idx 있음')
    want(all('역취' in p['focus'] and '%' in p['focus'] for p in items), '전곡 focus에 역취% 있음')
    bad_lo = []
    for p in items:
        tl = R.load_tl(p['no'])
        f = R.features(tl, p['meters'], p.get('key', 'E♭'))
        if p['lo'] != R.note_name(f['lo']) or p['hi'] != R.note_name(f['hi']):
            bad_lo.append(p['code'])
    want(not bad_lo, 'lo/hi가 타임라인과 같음 (%s)' % (bad_lo[:5] or '0건'))
    want('NaN' not in open(os.path.join(ROOT, 'data', 'practice.js'), encoding='utf-8').read(), 'practice.js에 NaN 없음')
    # 범례 숫자
    for n, label in ((15, '★1.0'), (49, '★1.5~2.0'), (45, '★2.5'), (63, '★3.0~3.5'), (62, '★4.0~4.5'), (16, '★5.0')):
        want(('%s (%d곡)' % (label, n)) in html, '범례 %s %d곡' % (label, n))
    want('리듬·연음 집중 <b>123곡</b>' in html, '범례 리듬 123')
    want('변박·역취 집중 <b>59곡</b>' in html, '범례 변박 59')
    want('종합 모의고사 <b>34곡</b>' in html, '범례 종합 34')

    print('== 460곡')
    mods = [p for p in Q if p['mod']]
    want(len(mods) == 94, 'mod 94곡')
    want(sum(p['modN'] for p in Q) == 151, '조바꿈 151곳')
    want(all(p['mod'] == (p['modN'] > 0) for p in Q), 'mod == (modN>0)')
    main = low = high = leaps = 0
    minms = 10 ** 9
    for p in Q:
        tl = R.load_tl(p['no'])
        mids = [n[2] for n in tl['notes'] if n[4] != 1]
        main += len(mids)
        low += sum(1 for m in mids if m <= 62)
        high += sum(1 for m in mids if 82 <= m <= 89)
        leaps += sum(1 for a, b in zip(mids, mids[1:]) if abs(b - a) >= 7)
        minms = min(minms, min(n[1] for n in tl['notes'] if n[4] != 1))
    want(main == 97462, '본음 97,462 (실제 %d)' % main)
    want(low == 3419, '저취 3,419 (실제 %d)' % low)
    want(high == 14229, '역취 14,229 (실제 %d)' % high)
    want(leaps == 19565, '도약 19,565 (실제 %d)' % leaps)
    want(minms == 67, '최단음 67ms (실제 %d)' % minms)
    for s in ('97,462', '3,419', '14,229', '19,565', '94곡 151곳', '67ms', '86ms', '47곡 543음'):
        want(s in html, '안내문에 %s' % s)

    print('== 정리')
    want('mock.json' not in html and 'real.json' not in html, 'index.html이 옛 JSON을 읽지 않음')
    want(os.path.exists(os.path.join(ROOT, 'tools', 'source', 'mock.json')), 'tools/source/mock.json 있음')
    want(not os.path.exists(os.path.join(ROOT, 'mock.json')), '루트 mock.json 없음')
    print('\n결과:', '통과' if ok else '실패')
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
