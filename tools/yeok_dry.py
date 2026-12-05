#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""역취·저취 전수 실측을 **조판(PNG/PDF) 없이** 한다 — 생성기 확인용 빠른 판.

`data/tl` 은 조판 뒤에 나오므로, 매개변수를 바꿔 가며 비율을 볼 때는 곡을 지어
마디별 items 의 음만 세는 편이 훨씬 빠르다. 최종 수치는 반드시 `tools/yeok_audit.py`
(배포 타임라인 기준)로 다시 낸다.

usage
  python3 tools/yeok_dry.py --set chogyeon --from 1 --to 230 [--procs 2]
  python3 tools/yeok_dry.py --set practice --procs 2
  결과 json 은 work/yeok/dry_<set>.json 에 쓰고 요약을 찍는다.
"""
import collections
import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOW_LO, LOW_HI = 58, 69
YEOK_LO, YEOK_HI = 82, 89
EB6, F6 = 87, 89


def count(cfg):
    xml, b, mxs = g.build_piece(cfg, breaks_at=g.line_breaks(cfg))
    g.validate_xml(xml, cfg)
    mid = []
    for mx in mxs:
        for it in mx['items']:
            if it['rest'] or it.get('grace'):
                continue
            mid.append(g.midi_of(*it['pitch']))
    n = max(1, len(mid))
    ye = [i for i, m in enumerate(mid) if YEOK_LO <= m <= YEOK_HI]
    return dict(no=cfg['no'], notes=len(mid),
                level=cfg.get('tier', cfg['level']), stage=cfg.get('stage'),
                real=bool(cfg.get('real')), mock=bool(cfg.get('mock')),
                code=cfg.get('m') or cfg.get('p') or '',
                low=sum(1 for m in mid if LOW_LO <= m <= LOW_HI),
                yeok=len(ye),
                core=sum(1 for m in mid if YEOK_LO <= m <= 87),
                eb6=sum(1 for m in mid if m == EB6), f6=sum(1 for m in mid if m == F6),
                b5=sum(1 for m in mid if m == 83), bflat5=sum(1 for m in mid if m == 82),
                e6=sum(1 for m in mid if m == 88),
                yeok_front=sum(1 for i in ye if i < len(mid) / 2.0),
                lo=min(mid) if mid else 0, hi=max(mid) if mid else 0)


def brief(rows):
    def agg(rs):
        d = dict(pieces=len(rs), notes=sum(r['notes'] for r in rs),
                 low=sum(r['low'] for r in rs), yeok=sum(r['yeok'] for r in rs),
                 core=sum(r['core'] for r in rs), eb6=sum(r['eb6'] for r in rs),
                 f6=sum(r['f6'] for r in rs), e6=sum(r['e6'] for r in rs),
                 b5=sum(r['b5'] for r in rs), bflat5=sum(r['bflat5'] for r in rs),
                 yeok_front=sum(r['yeok_front'] for r in rs),
                 zero=sum(1 for r in rs if r['yeok'] == 0))
        d['ratio'] = round(d['yeok'] / d['low'], 3) if d['low'] else None
        d['f6_ratio'] = round(d['f6'] / d['eb6'], 3) if d['eb6'] else None
        d['front_pct'] = round(100.0 * d['yeok_front'] / d['yeok'], 1) if d['yeok'] else None
        d['yeok_pct'] = round(100.0 * d['yeok'] / max(1, d['notes']), 2)
        d['low_pct'] = round(100.0 * d['low'] / max(1, d['notes']), 2)
        return d

    def line(lab, d):
        print(f"{lab:16s} 곡 {d['pieces']:3d} 저취 {d['low']:6d}({d['low_pct']:5.2f}%) "
              f"역취 {d['yeok']:6d}({d['yeok_pct']:5.2f}%) 비 {str(d['ratio']):>6} "
              f"F6/E♭6 {str(d['f6_ratio']):>5} E6 {d['e6']:4d} B♭5 {d['bflat5']:5d} B5 {d['b5']:4d} "
              f"역취0 {d['zero']:3d} 앞 {d['front_pct']}%")
    line('전체', agg(rows))
    for key, rs in [('초견', [r for r in rows if not r['mock'] and not r['real']]),
                    ('모의고사', [r for r in rows if r['mock']]),
                    ('실전', [r for r in rows if r['real']])]:
        if rs:
            line(key, agg(rs))
    for lv in ('초급', '중급', '고급'):
        rs = [r for r in rows if r['level'] == lv]
        if rs:
            line(lv, agg(rs))
    for st in ('basic', 'gutgeori', 'jajinmori', 'byeonbak', 'five', 'sixseven',
               'nine', 'yeokchwi', 'chromatic', 'final'):
        rs = [r for r in rows if r['stage'] == st]
        if rs:
            line(st, agg(rs))
    for lab, a, b in [('1~10', 1, 10), ('11~50', 11, 50), ('51~120', 51, 120),
                      ('121~340', 121, 340), ('341~460', 341, 460)]:
        rs = [r for r in rows if not r['mock'] and not r['real'] and a <= r['no'] <= b]
        if rs:
            line('초견 ' + lab, agg(rs))
    rs = [r for r in rows if r['no'] in range(1201, 1209)]
    if rs:
        line('M201~208', agg(rs))


def run(rows_cfg, procs):
    with Pool(procs) as pool:
        rows = pool.map(count, rows_cfg, chunksize=2)
    return rows


def main():
    setname = 'chogyeon'
    if '--set' in sys.argv:
        setname = sys.argv[sys.argv.index('--set') + 1]
    procs = int(sys.argv[sys.argv.index('--procs') + 1]) if '--procs' in sys.argv else 2
    only = None
    if '--from' in sys.argv:
        only = (int(sys.argv[sys.argv.index('--from') + 1]), int(sys.argv[sys.argv.index('--to') + 1]))
    if setname == 'chogyeon':
        from pieces import PIECES
        cfgs = [c for c in PIECES if not only or only[0] <= c['no'] <= only[1]]
    else:
        import gen_mock200 as gm
        import gen_real100 as gr
        src = open(os.path.join(REPO, 'data', 'practice.js'), encoding='utf-8').read()
        keep = {it['no'] for it in json.loads(src[src.index('{'):src.rindex('}') + 1])['items']}
        cfgs = [c for c in gm.MOCK_PIECES if c['no'] in keep]
        cfgs += [c for c in gr.real_pieces() if c['no'] in keep]
        if only:
            cfgs = [c for c in cfgs if only[0] <= c['no'] <= only[1]]
    rows = run(cfgs, procs)
    os.makedirs(os.path.join(REPO, 'work', 'yeok'), exist_ok=True)
    path = os.path.join(REPO, 'work', 'yeok', 'dry_%s%s.json' % (
        setname, '' if not only else '_%d_%d' % only))
    json.dump(rows, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    brief(rows)
    print('saved', path)


if __name__ == '__main__':
    main()
