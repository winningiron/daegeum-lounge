#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""모의고사 300곡과 실전 연습 100곡의 연주 타임라인(data/tl/*.json)을 뽑는다.

tools/extract_timeline.py 의 함수를 그대로 쓰되 대상만 MOCK_PIECES + REAL_PIECES 로 바꾼다.
악보 PNG(1001~1300.png, 1301~1400.png)를 먼저 조판해 두어야 한다.

usage: python3 tools/extract_timeline_mock.py [곡번호 ...]
"""
import os, sys, json, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import extract_timeline as et
import gen_mock200 as gm
import gen_real100 as gr

ALL = gm.MOCK_PIECES + gr.real_pieces()


def main(only=None):
    os.makedirs(et.OUT, exist_ok=True)
    t0 = time.time()
    fails = []
    for cfg in ALL:
        if only and cfg['no'] not in only:
            continue
        br = g.line_breaks(cfg)
        total = g.piece_total(cfg)
        expect = g.line_counts(br, total)
        svg_sys, mxs, total = et.svg_systems(cfg)
        try:
            png_sys, W, H = et.png_systems(cfg['no'])
            boxes, systems = et.measure_boxes(cfg, svg_sys, png_sys, W, H, expect)
        except RuntimeError as e:
            fails.append(str(e))
            print('FAIL', e, flush=True)
            continue
        tl = et.build_timeline(cfg, total, mxs, boxes, systems, H)
        path = os.path.join(et.OUT, f"{cfg['no']:03d}.json")
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(tl, f, ensure_ascii=False, separators=(',', ':'))
        assert len(tl['bars']) == total
        assert all(0 <= b['x'] <= 1 and 0 <= b['y'] <= 1 for b in tl['bars'])
        assert all(b['w'] > 0 and b['h'] > 0 for b in tl['bars'])
        print(f"{cfg['m']} {total:2d}마디 {len(tl['notes']):3d}음 {tl['dur']:6.1f}s "
              f"{os.path.getsize(path)//1024}KB", flush=True)
    for w in et.WARNINGS:
        print('WARN', w)
    print('elapsed', round(time.time() - t0, 1), 's', 'fails', len(fails),
          'warnings', len(et.WARNINGS))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main([int(x) for x in sys.argv[1:]] or None))
