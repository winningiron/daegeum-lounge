#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""리듬·박자·선율 패턴 분포를 전곡에서 센다 (2026-12-04 리듬·선율 다양화 1차 확인용).

세는 것
  A) 3/8 박(6/8·9/8·12/8 의 한 박, 5/8·7/8 의 3/8 칸)의 리듬 세포
        ex) de s e · e de s · s de e · e q · s s e e …
  B) 4분의 n박자 한 박(4분음표)의 리듬 세포
        ex) de s · s de · s e s · e s s · s s e · s s s s …
     두 박을 걸친 당김·붓점 세포(e q e · dq e · e dq)도 따로 센다.
  C) 선율 진행 — 이웃 본음의 계이름 자리(dpos) 차이
        같은 음 · 2도 · 3도 · 4도 · 5도 이상, 도약 뒤 반대 순차 해결 비율,
        프레이즈 첫 음의 자리 분포

usage
  python3 tools/pattern_stats.py --json work/pattern_before.json
  python3 tools/pattern_stats.py --json work/pattern_after.json --tag after
"""
import collections
import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
TOK = {}


def _init_tok():
    """시가·점·쉼표로 토큰 이름을 되돌린다 (BASIS 의 역방향)."""
    if TOK:
        return TOK
    for name, b in g.BASIS.items():
        TOK[(name, b['dur'], bool(b.get('dot')), bool(b.get('rest')),
             b.get('tup'))] = name
    return TOK


def tok_of(it):
    t = _init_tok()
    key = (None, it['dur'], bool(it.get('dot')), bool(it.get('rest')), it.get('tup'))
    # 이름은 dur·점·쉼표·연음이 같은 첫 토큰 (p5 와 p6 등은 dur 로 갈린다)
    for name, b in g.BASIS.items():
        if (b['dur'] == it['dur'] and bool(b.get('dot')) == bool(it.get('dot'))
                and bool(b.get('rest')) == bool(it.get('rest'))
                and b.get('tup') == it.get('tup')
                and it['ntype'] == b['ntype']):
            return name
    return '?' + it['ntype']


def pieces():
    """검수 대상 — 라운지에 실제로 남아 있는 곡만."""
    from pieces import PIECES
    yield '초견', PIECES
    try:
        import gen_mock200 as gm
        import gen_real100 as gr
        allp = {c['no']: c for c in gm.MOCK_PIECES + gr.real_pieces()}
    except Exception:
        import gen_practice250 as gp                 # 해금 라운지
        allp = {c['no']: c for c in gp.practice_pieces()}
    try:
        src = open(os.path.join(REPO, 'data', 'practice.js'), encoding='utf-8').read()
        js = json.loads(src[src.index('{'):src.rindex('}') + 1])
        keep = [it['no'] for it in js['items'] if it['no'] in allp]
        yield '실전·모의고사', [allp[n] for n in keep]
    except Exception as e:                       # 생성기·목록이 없는 저장소
        print('(실전·모의고사 건너뜀:', e, ')')


def beat_slices(mx):
    """(박 길이, 토큰 목록) 마디의 박 슬라이스 — 박 경계에서 끊는다."""
    bounds = g.beat_bounds(mx['meter'], mx.get('groups'))
    items = [it for it in mx['items'] if not it.get('grace')]
    starts, t = [], 0
    for it in items:
        starts.append(t)
        t += it['dur']
    out = []
    for b in range(len(bounds) - 1):
        lo, hi = bounds[b], bounds[b + 1]
        seq = [(st, it) for st, it in zip(starts, items)
               if lo <= st and st + it['dur'] <= hi]
        out.append((hi - lo, seq))
    return out, bounds, list(zip(starts, items))


def two_beat_windows(mx, bounds, pairs):
    """두 박을 걸친 세포 — 박 경계에서 시작해 두 박을 다 채우는 토큰 열."""
    out = []
    for b in range(len(bounds) - 2):
        lo, hi = bounds[b], bounds[b + 2]
        seq = [(st, it) for st, it in pairs if lo <= st and st + it['dur'] <= hi]
        txt = ' '.join(tok_of(it) for _st, it in seq)
        out.append(txt)
    return out


def melody_profile(mxs):
    """선율 진행 — 계이름 자리(dpos) 차이로 잰다."""
    notes = []          # (dpos, mnum)
    for mx in mxs:
        for it in mx['items']:
            if it['rest'] or it.get('grace'):
                continue
            if 'stop' in (it.get('tie') or []):
                continue                     # 붙임줄로 이어진 음은 한 음
            if 'dpos' in it:
                notes.append((it['dpos'], mx['number']))
    c = collections.Counter()
    for (a, _ma), (b, _mb) in zip(notes, notes[1:]):
        ad = abs(b - a)
        key = 0 if ad == 0 else (1 if ad == 1 else (2 if ad == 2 else (3 if ad == 3 else 4)))
        c[str(key)] += 1
    # 도약 → 다음 음정 (반대 순차 / 같은 방향 / 그 밖)
    res = collections.Counter()
    for i in range(1, len(notes) - 1):
        a, b, c2 = notes[i - 1][0], notes[i][0], notes[i + 1][0]
        d1, d2 = b - a, c2 - b
        if abs(d1) < 2:
            continue
        if d2 and (1 if d2 > 0 else -1) == -(1 if d1 > 0 else -1) and abs(d2) == 1:
            res['반대 순차'] += 1
        elif d2 and (1 if d2 > 0 else -1) == (1 if d1 > 0 else -1):
            res['같은 방향'] += 1
        elif abs(d2) == 0:
            res['같은 음'] += 1
        else:
            res['그 밖'] += 1
    # 프레이즈(4마디) 첫 음이 곡 음역 어디에 있는가
    by_bar = collections.OrderedDict()
    for dpos, m in notes:
        by_bar.setdefault(m, []).append(dpos)
    starts = [v[0] for m, v in by_bar.items() if (m - 1) % 4 == 0]
    lo = min((d[0] for d in notes), default=0)
    hi = max((d[0] for d in notes), default=0)
    zones = collections.Counter()
    span = max(1, hi - lo)
    for s in starts:
        z = int((s - lo) / span * 3)
        zones[str(min(2, z))] += 1
    return dict(intervals=dict(c), leap_resolution=dict(res),
                phrase_start=dict(zones), notes=len(notes),
                distinct=len({d for d, _ in notes}),
                lo=lo, hi=hi)


def one(cfg):
    _xml, _b, mxs = g._build_piece(cfg, 8, None, None)
    out = dict(no=cfg['no'], level=cfg.get('tier', cfg['level']),
               comp18=collections.Counter(), comp12=collections.Counter(),
               q12=collections.Counter(), cross24=collections.Counter(),
               mel=melody_profile(mxs))
    for mx in mxs:
        meter = mx['meter']
        slices, bounds, pairs = beat_slices(mx)
        for ln, seq in slices:
            txt = ' '.join(tok_of(it) for _st, it in seq)
            if not txt:
                continue
            if meter in g.DEFAULT_GROUPS:
                out['comp18' if ln == 18 else 'comp12'][txt] += 1
            elif ln == 12:
                out['q12'][txt] += 1
        if meter in ((4, 4), (3, 4), (2, 4)):
            for txt in two_beat_windows(mx, bounds, pairs):
                out['cross24'][txt] += 1
    return out


def merge(rows):
    agg = dict(comp18=collections.Counter(), comp12=collections.Counter(),
               q12=collections.Counter(), cross24=collections.Counter(),
               intervals=collections.Counter(), leap_resolution=collections.Counter(),
               phrase_start=collections.Counter(), notes=0, distinct=0)
    per_level = collections.Counter()
    for r in rows:
        for k in ('comp18', 'comp12', 'q12', 'cross24'):
            agg[k].update(r[k])
        agg['intervals'].update(r['mel']['intervals'])
        agg['leap_resolution'].update(r['mel']['leap_resolution'])
        agg['phrase_start'].update(r['mel']['phrase_start'])
        agg['notes'] += r['mel']['notes']
        per_level[r['level']] += 1
    return agg, dict(per_level)


def main(argv):
    tag = argv[argv.index('--tag') + 1] if '--tag' in argv else ''
    allrows = {}
    levels = {}
    for kind, cfgs in pieces():
        with Pool(2) as pool:
            rows = pool.map(one, cfgs, chunksize=4)
        agg, lv = merge(rows)
        allrows[kind] = agg
        levels[kind] = lv
        print(f"--- {kind} {len(cfgs)}곡 {lv}")
        for k in ('comp18', 'comp12', 'q12', 'cross24'):
            print(f"  [{k}] {len(agg[k])}가지")
            for txt, n in agg[k].most_common(14):
                print(f"     {n:6d}  {txt}")
        print('  [선율] 간격', dict(agg['intervals']))
        print('  [선율] 도약 뒤', dict(agg['leap_resolution']))
        print('  [선율] 프레이즈 시작대', dict(agg['phrase_start']),
              '본음', agg['notes'])
    if '--json' in argv:
        path = argv[argv.index('--json') + 1]
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        out = {}
        for kind, agg in allrows.items():
            out[kind] = {k: dict(agg[k]) for k in ('comp18', 'comp12', 'q12',
                                                   'cross24', 'intervals',
                                                   'leap_resolution', 'phrase_start')}
            out[kind]['notes'] = agg['notes']
            out[kind]['levels'] = levels[kind]
            out[kind]['tag'] = tag
        json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('저장', path)


if __name__ == '__main__':
    main(sys.argv[1:])
