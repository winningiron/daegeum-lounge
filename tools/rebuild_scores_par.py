#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""모의고사·실전 연습 악보(1001~1400)를 번호 범위로 나누어 다시 조판한다.

make_all.py(초견 460)와 같은 방식으로, gen_mock200/gen_real100 의 build_one·render_one 을
그대로 쓰되 조판만 한다(별점·P 번호는 건드리지 않는다 — data/practice.js 의 P 코드를
바꾸지 않기 위해서다). 실행이 300초로 잘리는 환경에서 나눠 돌리기 위한 도구다.

usage
  python3 tools/rebuild_scores_par.py 1001 1150
  python3 tools/rebuild_scores_par.py 1151 1300
  python3 tools/rebuild_scores_par.py 1301 1400
"""
import os
import sys
import time
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import gen_mock200 as gm
import gen_real100 as gr

ALL = gm.MOCK_PIECES + gr.real_pieces()


def job(cfg):
    xml, mxs = gm.build_one(cfg)
    gm.render_one(cfg, xml)
    mt = gm.measure_metrics(cfg, mxs)
    return (f"{cfg.get('m', cfg['no'])} {cfg['no']} {cfg.get('key')} "
            f"{mt['bars']}마디 {mt['notes']}음 {mt['lo']}~{mt['hi']}")


def main(a, b, procs=2):
    t0 = time.time()
    todo = [c for c in ALL if a <= c['no'] <= b]
    with Pool(procs) as pool:
        out = pool.map(job, todo, chunksize=2)
    for line in out:
        print(line, flush=True)
    print('elapsed', round(time.time() - t0, 1), 's', len(out), '곡')


if __name__ == '__main__':
    procs = 2
    args = sys.argv[1:]
    if '--procs' in args:
        i = args.index('--procs')
        procs = int(args[i + 1])
        args = args[:i] + args[i + 2:]
    main(int(args[0]), int(args[1]), procs)
