#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""초견 곡 전수 오프라인 검증 (병렬).

  validate_xml · check_grouping · check_graces · check_ornaments · check_slur_dir

usage: python3 tools/verify_460_full.py [--from 1] [--to 460] [--procs 2]
"""
import json
import os
import sys
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import pieces
import check_grouping
import check_slur_dir
import check_ornaments
try:
    import check_graces as CG
except ImportError:
    import check_grace_tail as CG

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
GRACE_TAIL = not hasattr(CG, 'scan') or CG.__name__ == 'check_grace_tail'


def job(cfg):
    errs = []
    try:
        xml, _b, mxs = g.build_piece(cfg, breaks_at=g.line_breaks(cfg))
        g.validate_xml(xml, cfg)
        if '<down-bow' in xml and not cfg.get('bowing'):
            errs.append('활 기호')
        bad, _used = check_grouping.check_piece(cfg, use_timeline=True)
        if bad:
            errs.append(f"박 묶음 {len(bad)} {bad[:2]}")
        orn = check_ornaments.scan(cfg)
        if orn['bad'] or orn['both']:
            errs.append(f"모르덴트 {orn['bad']}/{orn['both']}")
        if GRACE_TAIL:
            r = CG.scan(cfg)
            if any(r[:3]):
                errs.append(f"장식음 {r[:3]}")
        else:
            last, inside, single, sizes = CG.scan(cfg)
            if last or inside or single:
                errs.append(f"장식음 {len(last)}/{len(inside)}/{len(single)}")
        slur = [r for r in check_slur_dir.analyse(cfg) if not r['ok']]
        if slur:
            errs.append(f"슬러 {len(slur)} {slur[:1]}")
    except Exception as e:
        errs.append('EXC ' + repr(e)[:200])
    return cfg['no'], errs


def main(argv):
    a = int(argv[argv.index('--from') + 1]) if '--from' in argv else 0
    b = int(argv[argv.index('--to') + 1]) if '--to' in argv else 99999
    procs = int(argv[argv.index('--procs') + 1]) if '--procs' in argv else 2
    todo = [c for c in pieces.PIECES if a <= c['no'] <= b]
    with Pool(procs) as pool:
        out = pool.map(job, todo, chunksize=2)
    bad = [(n, e) for n, e in out if e]
    for n, e in bad:
        print('ERR', n, e[:200])
    print('검증', len(out), '곡 · 오류', len(bad))
    path = os.path.join(REPO, 'work', 'verify_full_%d_%d.json' % (a, b))
    json.dump([{'no': n, 'errs': e} for n, e in out], open(path, 'w', encoding='utf-8'),
              ensure_ascii=False)
    print('저장', path)


if __name__ == '__main__':
    main(sys.argv[1:])
