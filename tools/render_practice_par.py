#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전·모의고사 250곡을 병렬로 다시 조판하고 mock.json·real.json 행을 갱신한다.

라운지(data/practice.js)에 남아 있는 250곡만 조판한다 — 목록·곡 번호·별점은
그대로 두고 악보만 새 생성기로 바꾼다(별점은 recalc_practice.py 가 다시 계산).

usage
  python3 tools/render_practice_par.py            # 250곡 전부
  python3 tools/render_practice_par.py --procs 2
"""
import json
import os
import sys
import time
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import gen_mock200 as gm
import gen_real100 as gr

REPO = gm.REPO


def keep_numbers():
    src = open(os.path.join(REPO, 'data', 'practice.js'), encoding='utf-8').read()
    js = json.loads(src[src.index('{'):src.rindex('}') + 1])
    return [it['no'] for it in js['items']]


def job(cfg):
    xml, mxs = gm.build_one(cfg)
    mt = gm.measure_metrics(cfg, mxs)
    old_stars = 0.0
    if cfg.get('real'):
        row = gr.make_row(cfg, mt, stars=cfg.get('_stars', 0.0))
        row['byeon'] = mt['meter_changes']
        row['idx'] = cfg.get('_idx', 0.0)
    else:
        row = dict(
            no=cfg['no'], m=cfg['m'], mock=True, stars=old_stars,
            title=cfg['title'], level='모의고사',
            key=g.KEY_LABEL[cfg['key']], fifths=g.KEY_FIFTHS[cfg['key']],
            meters=gm.meters_label(cfg['sections']),
            tempos=[cfg['tempos'][k] for k in sorted(cfg['tempos'])],
            bars=mt['bars'], lines=g.line_counts(g.line_breaks(cfg), mt['bars']),
            focus=gm.focus_text(cfg, mt), evaluation=gm.evaluation(mt),
            tags=gm.make_tags(cfg), mod=bool(cfg['key_changes']),
            rng=[mt['lo'], mt['hi']], raw=round(gm.raw_score(mt), 3),
            image=f"scores/{cfg['no']:03d}.png?v={gm.MOCK_VER}",
            pdf=f"scores/{cfg['no']:03d}.pdf?v={gm.MOCK_VER}",
            thumb=f"scores/thumb/{cfg['no']:03d}.jpg?v={gm.MOCK_VER}")
    gm.render_one(cfg, xml)
    return row, f"{row.get('m') or row.get('p')} {row['bars']}마디 {mt['notes']}음 raw {row['raw']}"


def main(procs=2, rng=None):
    t0 = time.time()
    keep = set(keep_numbers())
    mock_rows = {r['no']: r for r in json.load(open(os.path.join(REPO, 'tools', 'source', 'mock.json'),
                                                   encoding='utf-8'))}
    real_rows = {r['no']: r for r in json.load(open(os.path.join(REPO, 'tools', 'source', 'real.json'),
                                                   encoding='utf-8'))}
    todo = []
    for cfg in gm.MOCK_PIECES:
        if cfg['no'] in keep and (not rng or rng[0] <= cfg['no'] <= rng[1]):
            cfg['_stars'] = mock_rows.get(cfg['no'], {}).get('stars', 0.0)
            todo.append(cfg)
    for cfg in gr.real_pieces():
        if cfg['no'] in keep and (not rng or rng[0] <= cfg['no'] <= rng[1]):
            cfg['_stars'] = real_rows.get(cfg['no'], {}).get('stars', 0.0)
            todo.append(cfg)
    with Pool(procs) as pool:
        out = pool.map(job, todo, chunksize=2)
    for row, line in out:
        print(line, flush=True)
    for row, _l in out:
        if row.get('real'):
            real_rows[row['no']] = row
        else:
            mock_rows[row['no']] = row
    gm.save_rows(mock_rows.values())
    gr.save_rows(sorted(real_rows.values(), key=lambda r: r['no']))
    print('elapsed', round(time.time() - t0, 1), 's', len(todo), '곡')


if __name__ == '__main__':
    args = sys.argv[1:]
    procs = 2
    if '--procs' in args:
        procs = int(args[args.index('--procs') + 1])
    rng = None
    if '--range' in args:                    # 300초 제한에 맞춰 나눠 돌릴 때
        i = args.index('--range')
        rng = (int(args[i + 1]), int(args[i + 2]))
    main(procs, rng)
