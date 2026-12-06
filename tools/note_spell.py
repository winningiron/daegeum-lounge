#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""곡의 최저음·최고음을 **악보에 찍힌 철자**로 적어 tools/source/spellings.json 에 남긴다.

왜 필요한가
  - 같은 소리(midi)를 조표에 따라 C♭4 로도 B3 으로도 적는다. 화면의 음역 표기를
    미디 번호에서 플랫 표로 이름 짓던 예전 방식은 악보와 다른 이름을 보여 주었다
    (교차 검수 이명동음 지적 · 2026-12-06).
  - 악보를 다시 조판했을 때만 이 파일을 다시 만든다.

출력: tools/source/spellings.json
      { "68": {"lo": "C♭4", "hi": "E♭6", "loM": 59, "hiM": 87}, ... }   (초견 460 + 실전 250)

실행: python3 tools/note_spell.py
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import names
from pieces import PIECES


def piece_spelling(cfg):
    br = g.line_breaks(cfg)
    xml, b, mxs = g.build_piece(cfg, breaks_at=br)
    pitches = [it['pitch'] for mx in mxs for it in mx['items']
               if not it['rest'] and not it.get('grace')]
    lo, hi = names.range_names(pitches)
    return dict(lo=names.spell(lo), hi=names.spell(hi),
                loM=names.midi(lo), hiM=names.midi(hi))


def main():
    out = {}
    for cfg in PIECES:
        out[str(cfg['no'])] = piece_spelling(cfg)
    import gen_mock200 as gm
    import gen_real100 as gr
    for cfg in list(gm.MOCK_PIECES) + list(gr.real_pieces()):
        out[str(cfg['no'])] = piece_spelling(cfg)
    path = os.path.join(g.REPO if hasattr(g, 'REPO') else
                        os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        'tools', 'source', 'spellings.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(dict(sorted(out.items(), key=lambda kv: int(kv[0]))), f, ensure_ascii=False)
    print('spellings.json', len(out), '곡')
    sharp = [k for k, v in out.items() if '♯' in v['lo'] + v['hi']]
    print('  ♯ 표기 곡', len(sharp), sharp[:10])


if __name__ == '__main__':
    main()
