#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""라운지에 남은 실전·모의고사 250곡만 골라 verify_mock200.verify 로 전수 검증한다.

usage: python3 tools/verify_practice_all.py [--from 1001] [--to 1650]
       결과는 work/mock_verify/all.json 에 남는다.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import verify_mock200 as V
import gen_mock200 as gm
import gen_real100 as gr

REPO = V.REPO


def keep_numbers():
    src = open(os.path.join(REPO, 'data', 'practice.js'), encoding='utf-8').read()
    js = json.loads(src[src.index('{'):src.rindex('}') + 1])
    return [it['no'] for it in js['items']]


def main(argv):
    a = int(argv[argv.index('--from') + 1]) if '--from' in argv else 0
    b = int(argv[argv.index('--to') + 1]) if '--to' in argv else 99999
    keep = [n for n in keep_numbers() if a <= n <= b]
    allp = {c['no']: c for c in gm.MOCK_PIECES + gr.real_pieces()}
    out = []
    for n in keep:
        r = V.verify(allp[n])
        out.append(r)
        print(('OK ' if not r['errs'] else 'ERR') + f" {allp[n].get('m') or allp[n].get('p')} "
              + '; '.join(r['errs'])[:150], flush=True)
    path = os.path.join(REPO, 'work', 'mock_verify', 'all.json')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('검증', len(out), '곡 · 오류', sum(1 for r in out if r['errs']), '→', path)


if __name__ == '__main__':
    main(sys.argv[1:])
