# -*- coding: utf-8 -*-
"""장식음 검증 — 장식음 무리의 **마지막 음이 본음(주음)과 같은 음**이면 안 된다.

2026-11-29 승철 님 지시: "장식음의 마지막 음과 본음이 같은 음으로 되는 것은 비추니
싹 수정해 달라." 그래서 모든 곡(300곡)을 build_piece() 로 다시 만들어

  1) 장식음 무리마다 마지막 장식음의 MIDI == 본음 MIDI 인 건수 (0 이어야 함)
  2) 무리 안에서 같은 음이 연달아 나오는 건수 (0 이어야 함)
  3) 1음 장식음이 본음과 같은 음인 건수 (0 이어야 함)
  4) 장식음 무리 크기 분포와 2음:3음 비율

을 센다. 하나라도 있으면 종료 코드 1.

usage: python3 tools/check_graces.py [곡번호 ...]
"""
import sys, os, collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
from pieces import PIECES


def midi(it):
    return g.midi_of(*it['pitch'])


def scan(cfg):
    _xml, _b, mxs = g.build_piece(cfg, breaks_at=g.line_breaks(cfg))
    same_last, same_inside, same_single = [], [], []
    sizes = collections.Counter()
    for mx in mxs:
        items = mx['items']
        i = 0
        while i < len(items):
            if not items[i].get('grace'):
                i += 1
                continue
            j = i
            grp = []
            while j < len(items) and items[j].get('grace'):
                grp.append(items[j])
                j += 1
            main = items[j] if j < len(items) else None
            sizes[len(grp)] += 1
            if main is not None and not main['rest']:
                if midi(grp[-1]) == midi(main):
                    same_last.append((mx['number'], len(grp), midi(main)))
                if len(grp) == 1 and midi(grp[0]) == midi(main):
                    same_single.append((mx['number'], midi(main)))
            for a, b in zip(grp, grp[1:]):
                if midi(a) == midi(b):
                    same_inside.append((mx['number'], midi(a)))
            i = j
    return same_last, same_inside, same_single, sizes


def main(only=None):
    bad_last = bad_inside = bad_single = 0
    sizes = collections.Counter()
    pieces_bad = []
    for cfg in PIECES:
        if only and cfg['no'] not in only:
            continue
        a, b, c, s = scan(cfg)
        sizes.update(s)
        if a or b or c:
            pieces_bad.append((cfg['no'], len(a), len(b), len(c), (a or b or c)[:3]))
        bad_last += len(a)
        bad_inside += len(b)
        bad_single += len(c)
    n1, n2, n3 = sizes[1], sizes[2], sizes[3]
    print(f"장식음 무리 {sum(sizes.values())} · 1음 {n1} · 2음 {n2} · 3음 {n3}"
          + (f" · 2음:3음 {n2/(n2+n3)*100:.1f}:{n3/(n2+n3)*100:.1f}" if n2 + n3 else ''))
    print(f"마지막 음 == 본음 {bad_last}건 · 무리 안 같은 음 연속 {bad_inside}건 · "
          f"1음 장식음 == 본음 {bad_single}건")
    for row in pieces_bad[:20]:
        print(' ', row)
    return 1 if (bad_last or bad_inside or bad_single) else 0


if __name__ == '__main__':
    sys.exit(main([int(x) for x in sys.argv[1:]] or None))
