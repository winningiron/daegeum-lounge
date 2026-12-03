#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""data/pieces.js 의 'mod'(곡 중 조바꿈) 플래그를 실제 조표 변화로 바로잡고,
곡별 조바꿈 횟수(modN)를 넣는다. 조판·악보 파일은 건드리지 않는다.

조바꿈은 tools/pieces.py 의 key_changes(마디번호→새 조표)에서 센다.
  - 새 조표가 직전 조표와 같으면(예: {26:'Db'} while 조표 Db) 조표 변화가 아니므로 세지 않는다.
  - 곡 시작 조표와 다른 조표로 바뀌는 횟수만 modN 으로 센다.

실행: python3 tools/fix_pieces_mod.py
"""
import json
import os
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pieces as GEN

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def count_changes(cfg):
    seq = [cfg['key']]
    for bar in sorted((cfg.get('key_changes') or {}).keys(), key=lambda x: int(x)):
        seq.append(cfg['key_changes'][bar])
    n = 0
    cur = seq[0]
    for k in seq[1:]:
        if k != cur:
            n += 1
            cur = k
    return n


def main():
    src = open(os.path.join(ROOT, 'data', 'pieces.js'), encoding='utf-8').read()
    rows = json.loads(src[src.index('['):src.rindex(']') + 1])
    gen = {c['no']: c for c in GEN.PIECES}
    fixed = []
    for p in rows:
        cfg = gen.get(p['no'])
        if not cfg:
            continue
        n = count_changes(cfg)
        if bool(p.get('mod')) != bool(n):
            fixed.append((p['no'], p.get('mod'), n))
        p['mod'] = n > 0
        p['modN'] = n
    out = '/* 자동 생성: tools/make_all.py */\nwindow.PIECES = ' + json.dumps(rows, ensure_ascii=False, indent=1) + ';\n'
    with open(os.path.join(ROOT, 'data', 'pieces.js'), 'w', encoding='utf-8') as f:
        f.write(out)
    os.makedirs(os.path.join(ROOT, 'tools', 'source'), exist_ok=True)
    with open(os.path.join(ROOT, 'tools', 'source', 'pieces.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    mods = [p for p in rows if p['mod']]
    print('mod 곡 %d · 조바꿈 %d곳' % (len(mods), sum(p['modN'] for p in rows)))
    print('플래그 수정', len(fixed), fixed[:12])
    print('분포', dict(collections.Counter(p['modN'] for p in rows)))


if __name__ == '__main__':
    main()
