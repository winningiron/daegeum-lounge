#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""초견 곡을 번호 범위로 나누어 병렬 조판한다 (make_all.py 와 같은 결과).

한 번에 300초까지만 돌 수 있는 환경에서 460곡을 나눠 돌리기 위한 도구다.
조판·검증·썸네일·메타 계산은 make_all.py 의 함수를 그대로 쓴다.

usage
  python3 tools/render_par.py 1 230          # 1~230번
  python3 tools/render_par.py 231 460
  python3 tools/render_par.py 1 460 --procs 2
"""
import json
import os
import sys
import time
from multiprocessing import Pool

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import make_all as M
from pieces import PIECES
from PIL import Image

REPO = M.REPO
SCORES = M.SCORES
THUMBS = M.THUMBS


def job(cfg):
    problems = g.check_line_plan(cfg)
    if problems:
        raise RuntimeError(f"#{cfg['no']}: " + '; '.join(problems))
    br = g.line_breaks(cfg)
    total = g.piece_total(cfg)
    xml, b, mxs = g.build_piece(cfg, breaks_at=br)
    g.validate_xml(xml, cfg)
    assert '<down-bow' not in xml and '<up-bow' not in xml
    expect = g.line_counts(br, total)
    counts = g.system_measure_counts(xml, g.LAYOUT)
    if counts != expect:
        raise RuntimeError(f"#{cfg['no']}: 줄 마디 수 {counts} != 계획 {expect}")
    if len(counts) != g.SYSTEMS_PER_PAGE:
        raise RuntimeError(f"#{cfg['no']}: 줄이 {len(counts)}개")
    png, pdf, size = g.render(xml, cfg['no'], SCORES,
                              layout=dict(breaks='encoded'), total=total)
    im = Image.open(png)
    th = im.convert('RGB')
    th.thumbnail((560, 800), Image.LANCZOS)
    th.save(os.path.join(THUMBS, f"{cfg['no']:03d}.jpg"), quality=82, optimize=True)
    st = M.register_stats(mxs)
    meta = dict(no=cfg['no'], level=cfg.get('tier', cfg['level']), key=g.KEY_LABEL[cfg['key']],
                fifths=g.KEY_FIFTHS[cfg['key']], title=cfg['title'],
                meters=M.meters_label(cfg['sections']),
                tempos=[cfg['tempos'][k] for k in sorted(cfg['tempos'])],
                bars=total, lines=counts,
                midline=bool(cfg.get('midline')),
                focus=M.focus_text(cfg, st),
                tags=cfg.get('tags', []),
                mod=bool(cfg.get('key_changes')),
                rng=[st['lo'], st['hi']],
                image=f"scores/{cfg['no']:03d}.png?v={M.ASSET_VER}",
                pdf=f"scores/{cfg['no']:03d}.pdf?v={M.ASSET_VER}",
                thumb=f"scores/thumb/{cfg['no']:03d}.jpg?v={M.ASSET_VER}")
    return meta, fmt_line(meta, st, png, pdf)


def fmt_line(meta, st, png, pdf):
    return (f"#{meta['no']:3d} {meta['level']} {meta['key']:2s} {'/'.join(meta['meters']):18s} "
            f"{'x'.join(map(str, meta['lines']))} {M.note_name(st['lo'])}~{M.note_name(st['hi'])} "
            f"png {os.path.getsize(png)//1024}KB pdf {os.path.getsize(pdf)//1024}KB")


def main(a, b, procs=2):
    t0 = time.time()
    todo = [c for c in PIECES if a <= c['no'] <= b]
    with Pool(procs) as pool:
        out = pool.map(job, todo, chunksize=2)
    rows_new = [m for m, _line in out]
    for _m, line in out:
        print(line, flush=True)
    json_path = os.path.join(REPO, 'tools', 'source', 'pieces.json')
    old = []
    if os.path.exists(json_path):
        old = json.load(open(json_path, encoding='utf-8'))
    merged = {p['no']: p for p in old}
    for p in rows_new:
        merged[p['no']] = p
    rows = [merged[k] for k in sorted(merged)]
    json.dump(rows, open(json_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    with open(os.path.join(REPO, 'data', 'pieces.js'), 'w', encoding='utf-8') as f:
        f.write('/* 자동 생성: tools/make_all.py */\nwindow.PIECES = ')
        json.dump(rows, f, ensure_ascii=False, indent=1)
        f.write(';\n')
    print('elapsed', round(time.time() - t0, 1), 's', len(rows_new), '곡')


if __name__ == '__main__':
    args = sys.argv[1:]
    procs = 2
    if '--procs' in args:
        i = args.index('--procs')
        procs = int(args[i + 1])
        args = args[:i] + args[i + 2:]
    main(int(args[0]), int(args[1]), procs)
