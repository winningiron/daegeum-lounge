#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""16분쉼표 리듬 패턴 분포를 전곡에서 센다 (2026-12-04 다양화 작업 확인용).

한 박 안의 두 가지 꼴을 센다.
  (A) 16분쉼표 1 + 16분음표 1 + 8분음표 1
        R s e / s R e / e R s / e s R
  (B) 16분음표 네 개 (한 박)
        s s s s / R s s s / s R s s / s s R s / s s s R

usage
  python3 tools/rhythm_stats.py            # 지금 상태
  python3 tools/rhythm_stats.py --before   # 다양화 전(생성기가 예전 그대로일 때)
  python3 tools/rhythm_stats.py --json f   # 결과를 JSON 으로 저장
"""
import collections
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g


def _pieces():
    """(구분, 설정 목록) — 라운지마다 있는 생성기만 쓴다."""
    from pieces import PIECES
    yield '초견', PIECES
    try:
        import gen_mock200 as gm
        yield '모의고사', gm.MOCK_PIECES
    except Exception:
        pass
    try:
        import gen_real100 as gr
        yield '실전', gr.real_pieces()
    except Exception:
        pass
    try:
        import gen_practice250 as gp
        yield '실전·모의고사', gp.practice_pieces()
    except Exception:
        pass


def beat_items(mx):
    """마디를 박 단위로 나눈다 — [(박 번호, [아이템…])]."""
    bounds = g.beat_bounds(mx['meter'], mx.get('groups'))
    starts, t = [], 0
    for it in mx['items']:
        if it.get('grace'):
            starts.append(None)
            continue
        starts.append(t)
        t += it['dur']
    per = collections.OrderedDict()
    for k, it in enumerate(mx['items']):
        if it.get('grace'):
            continue
        st = starts[k]
        bi = len(bounds) - 2
        for i in range(len(bounds) - 1):
            if bounds[i] <= st < bounds[i + 1]:
                bi = i
                break
        per.setdefault(bi, []).append(it)
    return per


def figures(mx):
    out = collections.Counter()
    for _bi, seq in beat_items(mx).items():
        sig = [(it['rest'], it['ntype'], bool(it['dot'])) for it in seq]
        if len(sig) == 3 and sig.count((True, '16th', False)) == 1:
            kinds = sorted((x[1], x[2]) for x in sig if not x[0])
            if kinds == [('16th', False), ('eighth', False)]:
                out[('A', ''.join('R' if x[0] else ('s' if x[1] == '16th' else 'e')
                                  for x in sig))] += 1
        if len(sig) == 4 and all(x[1] == '16th' and not x[2] for x in sig):
            out[('B', ''.join('R' if x[0] else 's' for x in sig))] += 1
    return out


def main(argv):
    if '--before' in argv:
        g.RESTVAR_ON = False
    tot = collections.Counter()
    per_kind = collections.defaultdict(collections.Counter)
    pieces = collections.Counter()
    hit = collections.Counter()
    slur_over_rest = 0
    for kind, cfgs in _pieces():
        for cfg in cfgs:
            pieces[kind] += 1
            _xml, _b, mxs = g._build_piece(cfg, 8, None, None)
            c = collections.Counter()
            for mx in mxs:
                c += figures(mx)
                its = mx['items']
                open_i = None
                for i, it in enumerate(its):
                    if it.get('grace'):
                        continue
                    sl = it.get('slur') or []
                    if 'stop' in sl and open_i is not None:
                        if any(its[k]['rest'] for k in range(open_i + 1, i)):
                            slur_over_rest += 1
                        open_i = None
                    if 'start' in sl:
                        open_i = i
            tot += c
            per_kind[kind] += c
            if c:
                hit[kind] += 1

    rows = []
    print(f"{'꼴':6s} {'패턴':6s} {'개수':>6s}")
    for key in sorted(tot):
        print(f"{key[0]:6s} {key[1]:6s} {tot[key]:6d}")
        rows.append(dict(kind=key[0], pattern=key[1], count=tot[key]))
    print('곡 수', dict(pieces), '패턴이 있는 곡', dict(hit),
          '쉼표를 가로지르는 슬러', slur_over_rest)
    if '--json' in argv:
        path = argv[argv.index('--json') + 1]
        json.dump(dict(rows=rows, pieces=dict(pieces), hit=dict(hit),
                       slur_over_rest=slur_over_rest), open(path, 'w', encoding='utf-8'),
                  ensure_ascii=False, indent=1)
        print('저장', path)


if __name__ == '__main__':
    main(sys.argv[1:])
