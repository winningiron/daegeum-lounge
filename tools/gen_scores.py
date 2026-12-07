#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
대금 초견 웹 라운지 - 200곡 악보 생성기
Verovio(Leland) + resvg_py + PyMuPDF. 해금 라운지의 200곡 조판 파이프라인을 대금에 맞게 고쳤다.

대금 차이 (해금과 다른 점)
  - 음역 B♭3(MIDI 58) ~ F6(MIDI 89). 저취(B♭3~A4)·평취(B♭4~A5)·역취(B♭5~F6)를 한 악보 안에서 오간다.
  - 관악기이므로 활 기호(내림활/올림활)를 쓰지 않는다. 대신 호흡 쉼표·테누토·스타카토·
    악센트·슬러·모르덴트·트릴·다이내믹(p~f, subito p, sf, 헤어핀)으로 표현한다.
  - 조표는 대금에 자연스러운 B♭·E♭·A♭·D♭·F·C·G·D.
  - 중급·고급에는 앞 마디 동형을 음정만 옮겨 잇는 시퀀스(모방) 마디와 한 옥타브 위
    역취 시퀀스 마디를 넣어 저취-평취-역취를 넘나드는 연습을 만든다.
"""
import os, io, re, json, math, random, sys
from fractions import Fraction
import xml.etree.ElementTree as ET

import verovio, resvg_py, fitz
from PIL import Image, ImageDraw, ImageFont

# 안쪽 시가 단위는 1/12 쿼터(=16분음표 3)다. 5·7연음과 32분음표는 이 단위에서
# 정수가 아니므로 Fraction 으로 정확히 들고 다니고, MusicXML 로 내보낼 때만
# divisions=840(=12*70) 으로 곱해 정수로 만든다 (840 = 12·5·7·8 의 최소공배수).
DIV = 12
DIV_XML = 840
XT = DIV_XML // DIV          # 안쪽 시가 -> MusicXML duration 배율 (70)
FONT_KR = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf"

# ----------------------------------------------------------------------------
# 기본 자료
# ----------------------------------------------------------------------------
LETTER_SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
IDX_LETTER = 'CDEFGAB'
FLAT_ORDER = 'BEADGCF'
SHARP_ORDER = 'FCGDAEB'

KEY_FIFTHS = {'C': 0, 'F': -1, 'Bb': -2, 'Eb': -3, 'Ab': -4, 'Db': -5, 'Gb': -6,
              'G': 1, 'D': 2}
KEY_LABEL = {'C': 'C', 'F': 'F', 'Bb': 'B♭', 'Eb': 'E♭', 'Ab': 'A♭', 'Db': 'D♭',
             'Gb': 'G♭', 'G': 'G', 'D': 'D'}


def key_alters(fifths):
    d = {c: 0 for c in 'CDEFGAB'}
    if fifths < 0:
        for c in FLAT_ORDER[:-fifths]:
            d[c] = -1
    elif fifths > 0:
        for c in SHARP_ORDER[:fifths]:
            d[c] = 1
    return d


def midi_of(letter, octv, alter):
    return 12 * (octv + 1) + LETTER_SEMI[letter] + alter


LOW_MIDI, HIGH_MIDI = 58, 89          # 대금 B♭3 ~ F6
# 대금 세 자리(register) — 2026-12-05 승철 님 확정 기준
#   저취 B♭3~A4 (58~69) · 평취 B♭4~A5 (70~81) · 역취 B♭5~F6 (82~89)
# 역취의 첫 음은 지공을 모두 막은 자리의 한 옥타브 위 B♭5(82)다. 이 아래 A5(81)까지가 평취.
LOW_REG_MAX = 69                       # A4 — 저취의 마지막 음
HIGH_REG_MIN = 82                      # B♭5 — 역취의 첫 음
YEOK_LO, YEOK_HI = 82, 87              # 역취 B♭5·B5·C6·D6·E♭6 (E♭6=YEOK_HI 는 promote_f6 의 기준음)
YEOK_TOP = 89                          # 역취 상한 = 파6 F6 (MIDI 89, 대금 최고음). 2026-12-05 승철 님 지시:
                                       # "역취 F까지 있는데 악보에는 F가 장식음에만 쓰이고 메인음에 잘 안 나온다."
F6_RATIO = 0.60                        # 역취 파6 메인음 목표량 — 같은 곡 E♭6 메인음의 60%
                                       # (2026-12-05 승철 님 확정: "E♭6의 약 60% 수준, 55~65%")
YEOK_WALK = 88                         # 역취 프레이즈 선율이 오르내리는 상한 (미6 E6).
                                       # 상한을 통째로 파6까지 열면 선율이 반사벽에 붙어 파6만 남발하므로,
                                       # 파6은 아래 promote_f6 이 E♭6의 60% 만큼 메인음으로 올려 만든다.

# 한 곡 = 7단, A4 세로 한 페이지.
# 12/8 마디가 들어간 줄은 한 줄 5마디까지만 (음표가 빽빽해지지 않게),
# 나머지 줄은 한 줄 8마디. 그래서 곡마다 마디 수와 줄 나눔이 달라진다.
TOTAL_MEASURES = 56                        # 12/8 이 없는 곡의 기본값
MEASURES_PER_SYSTEM = 8
SYSTEMS_PER_PAGE = 7
MAX_TWELVE_EIGHT_PER_SYSTEM = 5            # 12/8 마디가 있는 줄의 최대 마디 수
MAX_FOUR_FOUR_PER_SYSTEM = 6               # 4/4 마디가 들어간 줄의 4/4 마디 수
SYSTEM_BREAKS = tuple(1 + i * MEASURES_PER_SYSTEM for i in range(1, SYSTEMS_PER_PAGE))


def tonic_pc(fifths):
    return (7 * fifths) % 12


# ----------------------------------------------------------------------------
# 리듬 어휘
# ----------------------------------------------------------------------------
BASIS = {
    'w':  dict(dur=48, ntype='whole'),
    'dh': dict(dur=36, ntype='half', dot=True),
    'h':  dict(dur=24, ntype='half'),
    'dq': dict(dur=18, ntype='quarter', dot=True),
    'q':  dict(dur=12, ntype='quarter'),
    'de': dict(dur=9, ntype='eighth', dot=True),
    'e':  dict(dur=6, ntype='eighth'),
    's':  dict(dur=3, ntype='16th'),
    'ts': dict(dur=Fraction(3, 2), ntype='32nd'),
    'te': dict(dur=4, ntype='eighth', tup=(3, 2)),
    'tq': dict(dur=8, ntype='quarter', tup=(3, 2)),
    # 5·6·7연음: 한 박(4분음표=12)을 5·6·7로 나눈 16분음표 무리
    'p5': dict(dur=Fraction(12, 5), ntype='16th', tup=(5, 4)),
    'p6': dict(dur=2, ntype='16th', tup=(6, 4)),
    'p7': dict(dur=Fraction(12, 7), ntype='16th', tup=(7, 4)),
    # 9연음 — 실전 악보(창작악단·국립국악관현악단·대금산조)에서 한 박을 아홉으로 굴리는 자리.
    #   p9c: 점4분음표 한 박(6/8·9/8·12/8)을 9로 — 9:6 (셋잇단 셋을 한 괄호로)
    #   p9q: 4분음표 한 박(4/4·3/4·2/4)을 9로 — 9:4
    'p9c': dict(dur=2, ntype='16th', tup=(9, 6)),
    'p9q': dict(dur=Fraction(12, 9), ntype='16th', tup=(9, 4)),
    # 6/8·9/8·12/8 의 한 박(점4분음표=18)을 5로 나눈 16분 5연음 — 5:6
    # (자진모리·굿거리 한 박을 다섯으로 굴리는 결)
    'p5c': dict(dur=Fraction(18, 5), ntype='16th', tup=(5, 6)),
    # 4/4·3/4 의 두 박(4분음표 둘=24)을 5로 나눈 8분 5연음 — 5:4
    # 두 박에 걸친 5연음은 한 빔으로 이어야 괄호와 빔이 맞는다 (grp)
    'q5': dict(dur=Fraction(24, 5), ntype='eighth', tup=(5, 4), grp=True),
    # 32분음표 5·6연음: 8분음표 한 칸(6)을 5·6으로 나눈 무리
    'x5': dict(dur=Fraction(6, 5), ntype='32nd', tup=(5, 4)),
    'x6': dict(dur=1, ntype='32nd', tup=(6, 4)),
    'rq': dict(dur=12, ntype='quarter', rest=True),
    'rh': dict(dur=24, ntype='half', rest=True),
    'rdq': dict(dur=18, ntype='quarter', rest=True, dot=True),
    're': dict(dur=6, ntype='eighth', rest=True),
    'rs': dict(dur=3, ntype='16th', rest=True),
}

METER_TOTAL = {(4, 4): 48, (3, 4): 36, (2, 4): 24,
               (12, 8): 72, (9, 8): 54, (6, 8): 36,
               (5, 8): 30, (7, 8): 42}
METER_LABEL = {(4, 4): '4/4', (3, 4): '3/4', (2, 4): '2/4',
               (12, 8): '12/8', (9, 8): '9/8', (6, 8): '6/8',
               (5, 8): '5/8', (7, 8): '7/8'}


def tokens(txt):
    return txt.split()


def expand(txt):
    """패턴 문자열 -> 리듬 아이템 목록 (피치 없음)."""
    items = []
    for tk in tokens(txt):
        b = dict(BASIS[tk])
        it = dict(dur=b['dur'], ntype=b['ntype'], dot=b.get('dot', False),
                  rest=b.get('rest', False), tup=b.get('tup'), grp=b.get('grp', False))
        items.append(it)
    # tuplet 표시 부여 (같은 비율이 이어지는 무리마다 start/mid/stop)
    i = 0
    while i < len(items):
        if items[i]['tup']:
            # 같은 연음 비율(3:2, 5:4, 6:4, 7:4)이 이어지는 동안을 한 무리로 묶는다
            ratio = items[i]['tup']
            j = i
            while j + 1 < len(items) and items[j + 1]['tup'] == ratio:
                j += 1
            for k in range(i, j + 1):
                items[k]['tuplet'] = 'start' if k == i else ('stop' if k == j else 'mid')
            i = j + 1
        else:
            i += 1
    total = sum(it['dur'] for it in items)
    return items, total


# 패턴 풀: (패턴, 태그)
POOLS = {
    (4, 4): [
        ("q q q q", ""),
        ("e e q q q", ""),
        ("e e q e e q", ""),
        ("q de s q q", "dot16"),
        ("de s e e q q", "dot16"),
        ("q rq q q", "rest_mid"),
        ("q rs s e q q", "rest_mid"),
        ("s s s s e e q q", "run"),
        ("e e e e e e e e", "run"),
        ("q e e e e q", ""),
        ("h q q", "long"),
        ("e e q h", "long"),
        ("q q e e q", ""),
        ("e re q q q", "rest_mid"),
        ("e s s q e e q", ""),
        ("tq tq tq q q", "trip"),
        ("q te te te q q", "trip"),
        ("q q te te te q", "trip"),
        ("rq q e e q", "rest_start"),
        # 2026-12-04 리듬 패턴 다양화 — 1박 붓점 자리를 뒤집은 꼴(s de),
        # 두 박을 걸친 당김·붓점(e q e · dq e · e dq), 16분 세 음 꼴
        ("s de q q q", "dot16"),
        ("q s de q q", "dot16"),
        ("de s s de q q", "dot16"),
        ("s de de s q q", "dot16"),
        ("e s s q e s s q", "run"),
        ("s s s s q q q", "run"),
        ("e q e q q", "sync"),
        ("q q e q e", "sync"),
        ("e q e e q e", "sync"),
        ("dq e dq e", "sync"),
        ("s e s q q q", "sync"),
        ("q s e s q q", "sync"),
    ],
    (3, 4): [
        ("q q q", ""),
        ("e e q q", ""),
        ("q e e q", ""),
        ("de s q q", "dot16"),
        ("q rq q", "rest_mid"),
        ("e re q q", "rest_mid"),
        ("h q", "long"),
        ("q h", "long"),
        ("s s s s e e q", "run"),
        ("e e e e q", "run"),
        ("te te te q q", "trip"),
        ("q te te te q", "trip"),
        ("q de s q", "dot16"),
        ("e e e e e e", "run"),
        ("rq q q", "rest_start"),
        ("e e q rq", "rest_mid"),
        # 2026-12-04 — 역붓점 · 두 박 당김 · 16분 세 음
        ("s de q q", "dot16"),
        ("q s de q", "dot16"),
        ("de s s de q", "dot16"),
        ("e q e q", "sync"),
        ("q e q e", "sync"),
        ("dq e q", "sync"),
        ("q dq e", "sync"),
        ("s e s q q", "sync"),
        ("e s s e e q", "run"),
        ("e s s q q", "run"),
    ],
    (2, 4): [
        ("q q", ""),
        ("e e q", ""),
        ("q e e", ""),
        ("de s q", "dot16"),
        ("s s s s q", "run"),
        ("e e e e", "run"),
        ("rq q", "rest_start"),
        ("e re q", "rest_mid"),
        ("te te te q", "trip"),
        ("rs s e q", "rest_mid"),
        ("q rq", "rest_mid"),
        # 2026-12-04 — 역붓점 · 한 박 당김 · 두 박 당김
        ("s de q", "dot16"),
        ("s e s q", "sync"),
        ("e q e", "sync"),
        ("dq e", "sync"),
        ("e dq", "sync"),
        ("e s s q", "run"),
        ("s s e q", "run"),
    ],
    # 복합 박자(6/8·9/8·12/8): 한 박(3/8 = 점4분음표)마다 리듬 덩어리가
    # 스스로 완결되도록 짠다. [8분+8분쉼표+8분] 처럼 깃발이 따로 떨어진
    # 모양은 쓰지 않는다 (staff_group_ok 가 검사한다).
    (12, 8): [
        ("dq dq dq dq", ""),
        ("q e q e q e q e", ""),
        ("e e e e e e e e e e e e", "run"),
        ("dq e e e dq dq", ""),
        ("q e e e e dq dq", ""),
        ("dq re e e dq dq", "rest_mid"),
        ("de s e dq dq dq", "dot16"),
        ("de s e de s e dq dq", "dot16"),
        ("q e de s e dq dq", "dot16"),
        ("e e e q e dq dq", "run"),
        ("q e q e dq dq", ""),
        ("dq dq q e q e", "long"),
        ("re e e dq dq dq", "rest_start"),
        ("dq q e q e dq", "long"),
        ("dq rdq dq dq", "rest_mid"),
        # 2026-12-04 — 붓점 자리 바꿈(e de s · s de e), 8분-16분 꼴, 한 박 당김
        ("e de s dq dq dq", "dot16"),
        ("de s e e de s dq dq", "dot16"),
        ("s de e dq dq dq", "dot16"),
        ("e s s e dq dq dq", "run"),
        ("s s e e dq dq dq", "run"),
        ("e q e q dq dq", "sync"),
        ("q e s de e dq dq", "sync"),
    ],
    (6, 8): [
        ("dq dq", ""),
        ("q e q e", ""),
        ("e e e e e e", "run"),
        ("q e e e e", ""),
        ("e e e q e", "run"),
        ("q e dq", ""),
        ("dq q e", ""),
        ("de s e dq", "dot16"),
        ("de s e q e", "dot16"),
        ("q e de s e", "dot16"),
        ("e e e de s e", "dot16"),
        ("de s e re e e", "dot16"),
        ("dq re e e", "rest_mid"),
        ("re e e dq", "rest_start"),
        ("q e re e e", "rest_mid"),
        ("dq e e e", "long"),
        ("e e e dq", "long"),
        ("rdq e e e", "rest_start"),
        # 2026-12-04 — 붓점 자리 바꿈 · 8분-16분 꼴 · 한 박 당김
        ("e de s dq", "dot16"),
        ("s de e dq", "dot16"),
        ("de s e e de s", "dot16"),
        ("e s s e dq", "run"),
        ("s s e e dq", "run"),
        ("e e s s dq", "run"),
        ("e q e q", "sync"),
        ("q e s de e", "sync"),
        ("de s rs s dq", "rest_mid"),
    ],
    (9, 8): [
        ("dq dq dq", ""),
        ("q e q e q e", ""),
        ("e e e e e e e e e", "run"),
        ("de s e dq dq", "dot16"),
        ("de s e de s e dq", "dot16"),
        ("q e de s e dq", "dot16"),
        ("dq re e e dq", "rest_mid"),
        ("re e e dq dq", "rest_start"),
        ("e e e q e dq", "run"),
        ("dq dq q e", "long"),
        ("q e dq dq", ""),
        ("q e q e dq", ""),
        ("dq rdq dq", "rest_mid"),
        # 2026-12-04 — 붓점 자리 바꿈 · 8분-16분 꼴 · 한 박 당김
        ("e de s dq dq", "dot16"),
        ("s de e dq dq", "dot16"),
        ("de s e e de s dq", "dot16"),
        ("e s s e dq dq", "run"),
        ("s s e e dq dq", "run"),
        ("e q e q e q", "sync"),
        ("q e s de e dq", "sync"),
    ],
    # 5/8 = 3+2, 7/8 = 3+2+2 로 묶는다.
    (5, 8): [
        ("dq q", ""),
        ("dq e e", ""),
        ("q e q", ""),
        ("q e e e", ""),
        ("e e e q", "run"),
        ("e e e e e", "run"),
        ("re e e q", "rest_start"),
        ("re e e e e", "rest_start"),
        ("de s e q", "dot16"),
        ("de s e e e", "dot16"),
        ("rdq q", "rest_start"),
        # 2026-12-04 — 붓점 자리 바꿈 · 8분-16분 꼴 · 16분쉼표 낀 붓점
        ("e de s q", "dot16"),
        ("s de e q", "dot16"),
        ("e s s e q", "run"),
        ("s s e e q", "run"),
        ("e e s s q", "run"),
        ("de s rs s q", "rest_mid"),
    ],
    (7, 8): [
        ("dq q q", ""),
        ("dq q e e", ""),
        ("q e q q", ""),
        ("q e q e e", ""),
        ("q e e e q", ""),
        ("e e e q q", "run"),
        ("e e e q e e", "run"),
        ("e e e e e e e", "run"),
        ("de s e q q", "dot16"),
        ("de s e q e e", "dot16"),
        ("e e e rq q", "rest_mid"),
        ("dq rq q", "rest_mid"),
        ("rdq q q", "rest_start"),
        # 2026-12-04 — 붓점 자리 바꿈 · 8분-16분 꼴
        ("e de s q q", "dot16"),
        ("s de e q q", "dot16"),
        ("e s s e q q", "run"),
        ("s s e e q q", "run"),
        ("q e s s e q", "run"),
    ],
}

for _meter, _pool in POOLS.items():
    for _txt, _tag in _pool:
        _items, _tot = expand(_txt)
        assert _tot == METER_TOTAL[_meter], (_meter, _txt, _tot)


# 5·6·7연음과 32분음표 패시지 전용 풀.
# 2026-11-29: 첨부한 대금 초견·오디션·지정곡 17종에서 실제로 쓰인 리듬을 보고 만들었다
# (창작악단 2차시험 m4·m13·m51 "5"·"6", 2022 창작악단 m14, 지정곡 m6·m8,
#  오디션 m3~8의 "6", 대금초견 m5의 "9"·"6", Turkish Arirang m11, 평택 m3~4 32분 등).
# 이 풀은 곡별 cfg['tuplet_at'] / ['run32_at'] 로 지정한 마디에서만 쓴다.
# 기존 곡의 리듬이 바뀌지 않도록 일반 POOLS 와 분리해 둔다.
_TUP_RUN = {'p5': 5, 'p6': 6, 'p7': 7, 'ts': 8, 'x5': 5, 'x6': 6,
            'p5c': 5, 'q5': 5, 'p9c': 9, 'p9q': 9}


def _tpat(*blocks):
    """연음 블록 이름(p5 등)은 그 음수만큼 늘어놓고, 나머지는 그대로 잇는다."""
    out = []
    for b in blocks:
        out.extend([b] * _TUP_RUN[b] if b in _TUP_RUN else b.split())
    return " ".join(out)


TUPLET_POOLS = {
    (4, 4): [
        (_tpat('p5', 'e e', 'q q'), "tup5"),
        (_tpat('q', 'p5', 'e e', 'q'), "tup5"),
        (_tpat('e e', 'p5', 'q q'), "tup5"),
        (_tpat('q q', 'p5', 'e e'), "tup5"),
        (_tpat('h', 'p5', 'q'), "tup5"),
        # 두 박 5연음(8분 5:4) — 4/4 한 마디 안에서 두 박을 다섯으로 나눈다
        (_tpat('q5', 'q q'), "tup5b"),
        (_tpat('h', 'q5'), "tup5b"),
        (_tpat('q5', 'h'), "tup5b"),
        (_tpat('q', 'q5', 'q'), "tup5b"),
        (_tpat('e e', 'q5', 'e e'), "tup5b"),
        (_tpat('p6', 'e e', 'q q'), "tup6"),
        (_tpat('q', 'p6', 'e e', 'q'), "tup6"),
        (_tpat('q q', 'p6', 'q'), "tup6"),
        (_tpat('p7', 'p5', 'q q'), "tup7"),
        (_tpat('p7', 'p7', 'q q'), "tup7"),
        (_tpat('q', 'p7', 'p5', 'q'), "tup7"),
        ("p9q p9q p9q p9q p9q p9q p9q p9q p9q e e q q", "tup9"),
        ("q q " + "p9q " * 9 + "e e", "tup9"),
        ("h " + "p9q " * 9 + "q", "tup9"),
        (_tpat('ts', 'q q q'), "run32"),
        (_tpat('q', 'ts', 'q q'), "run32"),
        (_tpat('e e', 'ts', 'q q'), "run32"),
        (_tpat('q q', 'ts', 'q'), "run32"),
        (_tpat('x6', 'x6', 'e e', 'q q'), "run32"),
        (_tpat('x5', 'x5', 'e e', 'q q'), "run32"),
        (_tpat('e e', 'x6', 'x6', 'q q'), "run32"),
    ],
    (3, 4): [
        (_tpat('p5', 'e e', 'q'), "tup5"),
        (_tpat('q', 'p5', 'q'), "tup5"),
        (_tpat('p5', 'p5', 'q'), "tup5"),
        (_tpat('e e', 'p5', 'q'), "tup5"),
        (_tpat('p6', 'p6', 'q'), "tup6"),
        (_tpat('q', 'p6', 'q'), "tup6"),
        (_tpat('p6', 'e e', 'q'), "tup6"),
        (_tpat('p7', 'p5', 'q'), "tup7"),
        (_tpat('q', 'p7', 'e e'), "tup7"),
        ("p9q p9q p9q p9q p9q p9q p9q p9q p9q e e q", "tup9"),
        ("q " + "p9q " * 9 + "q", "tup9"),
        (_tpat('ts', 'e e', 'q'), "run32"),
        (_tpat('e e', 'ts', 'q'), "run32"),
        (_tpat('x6', 'x6', 'q q'), "run32"),
        (_tpat('q', 'x5', 'dq'), "run32"),
    ],
    (2, 4): [
        (_tpat('p5', 'q'), "tup5"),
        (_tpat('q', 'p5'), "tup5"),
        (_tpat('p5', 'e e'), "tup5"),
        (_tpat('p6', 'q'), "tup6"),
        (_tpat('q', 'p6'), "tup6"),
        (_tpat('p7', 'q'), "tup7"),
        (_tpat('q', 'p7'), "tup7"),
        (_tpat('ts', 'q'), "run32"),
        (_tpat('x6', 'dq'), "run32"),
        ("p9q p9q p9q p9q p9q p9q p9q p9q p9q q", "tup9"),
        ("q " + "p9q " * 9, "tup9"),
    ],
    # 6/8·12/8 — 점4분음표 한 박을 다섯으로 나누는 5연음(5:6).
    # 연음 뒤에는 반드시 연음이 아닌 박을 두어 두 박에 걸친 괄호가 생기지 않게 한다.
    (6, 8): [
        (_tpat('p5c', 'dq'), "tup5"),
        (_tpat('dq', 'p5c'), "tup5"),
        (_tpat('re e e', 'p5c'), "tup5"),
        (_tpat('p5c', 're e e'), "tup5"),
        (_tpat('de s e', 'p5c'), "tup5"),
        (_tpat('q e', 'p5c'), "tup5"),
        (_tpat('p9c', 'dq'), "tup9"),
        (_tpat('dq', 'p9c'), "tup9"),
        (_tpat('re e e', 'p9c'), "tup9"),
    ],
    (9, 8): [
        (_tpat('p5c', 'dq dq'), "tup5"),
        (_tpat('dq', 'p5c', 'dq'), "tup5"),
        (_tpat('dq dq', 'p5c'), "tup5"),
        (_tpat('p9c', 'dq dq'), "tup9"),
        (_tpat('dq', 'p9c', 'dq'), "tup9"),
        (_tpat('dq dq', 'p9c'), "tup9"),
    ],
    (12, 8): [
        (_tpat('p5c', 'dq dq dq'), "tup5"),
        (_tpat('dq', 'p5c', 'dq dq'), "tup5"),
        (_tpat('dq dq', 'p5c', 'dq'), "tup5"),
        (_tpat('dq dq dq', 'p5c'), "tup5"),
        (_tpat('re e e', 'p5c', 'dq dq'), "tup5"),
        (_tpat('de s e', 'p5c', 'dq dq'), "tup5"),
        (_tpat('q e', 'p5c', 'dq dq'), "tup5"),
        (_tpat('dq dq', 'p5c', 're e e'), "tup5"),
        (_tpat('p9c', 'dq dq dq'), "tup9"),
        (_tpat('dq', 'p9c', 'dq dq'), "tup9"),
        (_tpat('dq dq', 'p9c', 'dq'), "tup9"),
        (_tpat('dq dq dq', 'p9c'), "tup9"),
    ],
}

for _meter, _pool in TUPLET_POOLS.items():
    for _txt, _tag in _pool:
        _items, _tot = expand(_txt)
        assert _tot == METER_TOTAL[_meter], (_meter, _txt, _tot)

TUPLET_TAGS = {'tup5', 'tup6', 'tup7', 'run32', 'tup5b', 'tup9'}


# 복합·비대칭 박자에서 한 박 안에 들어와야 하는 리듬 덩어리.
# 한 음이 박 경계를 넘거나, 쉼표에 끼어 깃발만 남은 8분음표가 생기면
# 초견이 어려워지므로 아예 규칙으로 막는다.
BEAT_GROUP_OK = {
    18: {('dq',), ('q', 'e'), ('e', 'e', 'e'), ('re', 'e', 'e'),
         ('de', 's', 'e'), ('rdq',),
         # 2026-12-02 신곡용 — 당김(8분→4분), 16분 꾸밈, 점8분 짝, 한 박 5연음
         ('e', 'q'), ('e', 's', 's', 'e'), ('de', 'de'), ('p5c',), ('p9c',),
         # 2026-12-04 리듬 다양화 — 붓점 자리 바꿈(e de s · s de e),
         # 8분-16분 꼴 바꿈(e e s s · s s e e), 16분쉼표 낀 붓점(de s rs s)
         ('e', 'de', 's'), ('s', 'de', 'e'), ('e', 'e', 's', 's'),
         ('s', 's', 'e', 'e'), ('de', 's', 'rs', 's'), ('s', 's', 'e', 's', 's')},
    12: {('q',), ('dq',), ('e', 'e'), ('re', 'e'), ('rq',), ('de', 's'),
         ('e', 's', 's'), ('s', 's', 's', 's'), ('e', 're'), ('p9q',),
         # 2026-12-04 리듬 다양화 — 역붓점(s de), 한 박 당김(s e s), 16분 세 음 꼴
         ('s', 'de'), ('s', 'e', 's'), ('s', 's', 'e'),
         ('rs', 's', 'e'), ('s', 'rs', 'e'), ('e', 'rs', 's'), ('e', 's', 'rs')},
}

# 2026-12-04 — 두 박을 걸치는 당김·붓점 세포 (4분의 n박자).
# e q e(8분+4분+8분) · dq e(점4분+8분) · e dq(8분+점4분) 는 박 하나로는
# 나눌 수 없지만 악보에서 흔히 쓰는 꼴이라, 두 박(24단위)을 다 채울 때만 허용한다.
CROSS_CELLS = {24: (('e', 'q', 'e'), ('dq', 'e'), ('e', 'dq'))}


def staff_group_violations(txt, meter, groups=None):
    """패턴이 박마다 완결된 덩어리로 나뉘는지 검사한다 (위반 목록 반환).

    groups 를 주면 그 묶음 경계를 기준으로 본다 (5/8 2+3, 12/8 2+2+2+3+3 등).
    """
    items, _ = expand(txt)
    bounds = beat_bounds(meter, groups)
    toks = tokens(txt)
    starts = []
    t = 0
    for it in items:
        starts.append(t)
        t += it['dur']
    per_beat = {}
    long_beats = set()
    # 두 박을 걸치는 당김·붓점 세포는 그 두 박을 한 덩어리로 인정한다
    # (4분의 n박자만 — 6/8·12/8 의 12단위 묶음에는 이런 세포를 쓰지 않는다)
    cross_skip, cross_beats = set(), set()
    _k = 0
    while meter in ((4, 4), (3, 4), (2, 4)) and _k < len(toks):
        _st = starts[_k]
        if _st in bounds:
            _b = bounds.index(_st)
            if _b + 2 < len(bounds):
                _acc, _j, _seq = 0, _k, []
                while _j < len(toks) and _acc < 24:
                    _acc += items[_j]['dur']
                    _seq.append(toks[_j])
                    _j += 1
                if _acc == 24 and tuple(_seq) in CROSS_CELLS.get(24, ()):
                    cross_skip.update(range(_k, _j))
                    cross_beats.update({_b, _b + 1})
                    _k = _j
                    continue
        _k += 1
    for _ti, (tok, st, it) in enumerate(zip(toks, starts, items)):
        if _ti in cross_skip:
            continue
        bi = None
        for i in range(len(bounds) - 1):
            if bounds[i] <= st < bounds[i + 1]:
                bi = i
                break
        if bi is None:
            return [f"{tok}@{st} 박 없음"]
        end = st + it['dur']
        if end > bounds[bi + 1]:
            # 박을 꿉 채우는 긴 음(12/8의 점2분음표 = 두 박)은 그 자체로 한 덩어리다.
            # 박 경계에서 시작해 박 경계에서 끝나야 한다 (18단위 음이 12단위 묶음
            # 경계를 비켜 지나가는 것은 허용하지 않는다).
            if end in bounds and st in bounds:
                for b in range(bounds.index(st), bounds.index(end)):
                    long_beats.add(b)
                continue
            return [f"{tok}@{st} 박 경계를 넘음"]
        per_beat.setdefault(bi, []).append(tok)
        # 같은 연음 음이 한 박 안에 이어지면 한 무리로 본다 (p5c 5개 = 한 박)
        if it['tup'] and len(per_beat[bi]) > 1 and per_beat[bi][-2] == tok:
            per_beat[bi].pop()
    bad = []
    for bi, seq in per_beat.items():
        if bi in long_beats or bi in cross_beats:
            continue
        ln = bounds[bi + 1] - bounds[bi]
        if tuple(seq) not in BEAT_GROUP_OK[ln]:
            bad.append(f"{bi + 1}번째 박 {' '.join(seq)}")
    return bad


CADENCE = {(4, 4): "q q h", (3, 4): "q h", (2, 4): "q q",
           (12, 8): "dq dq dq dq", (9, 8): "dq dq dq",
           (6, 8): "dq dq", (5, 8): "dq q", (7, 8): "dq q q"}


# ----------------------------------------------------------------------------
# 박 묶음(beat grouping) — 5/8·7/8·12/8 한 마디를 8분음표 몇 개씩 묶는가
# ----------------------------------------------------------------------------
# 악보의 빔 묶음 · 리듬 분할 · 슬러 시작 자리 · 메트로놈 중강이 모두 이 묶음을 따른다.
# 001~100 은 기본 묶음만 쓰고, 101~200 은 cfg 에 따라 변형 묶음을 섞는다
# (grouping_plan() 참고). 곡마다 마디별 묶음은 build_piece() 가 마디 정보에 실어
# extract_timeline.py 가 타임라인 `g` 필드로 옮긴다.
DEFAULT_GROUPS = {
    (6, 8): (3, 3),
    (9, 8): (3, 3, 3),
    (5, 8): (3, 2),
    (7, 8): (3, 2, 2),
    (12, 8): (3, 3, 3, 3),
}

VARIANT_GROUPS = {
    (5, 8): [(2, 3)],
    (7, 8): [(2, 3, 2), (2, 2, 3)],
    (12, 8): [(2, 2, 2, 3, 3), (3, 2, 2, 2, 3), (3, 3, 2, 2, 2), (2, 2, 2, 2, 2, 2)],
}

# 그룹 하나(8분음표 2개 = 12 · 3개 = 18) 안에서 스스로 완결되는 리듬 세포.
# BEAT_GROUP_OK 와 같은 덩어리이며, 변형 묶음 마디의 리듬은 이 세포를 이어 붙여 만든다.
GROUP_CELLS = {
    12: ['q', 'e e', 'de s', 're e', 'rq', 's de', 's e s', 's s e', 'e s s'],
    18: ['dq', 'q e', 'e e e', 're e e', 'de s e', 'rdq',
         'e de s', 's de e', 'e e s s', 's s e e'],
}


def beat_bounds(meter, groups=None):
    """한 마디의 박 경계(1/12 쿼터 단위). groups 를 주면 그 묶음을 따른다."""
    gs = tuple(groups) if groups else DEFAULT_GROUPS.get(meter)
    if gs:
        assert sum(gs) * 6 == METER_TOTAL[meter], (meter, gs)
        out = [0]
        for k in gs:
            out.append(out[-1] + k * 6)
        return out
    b, bt = meter
    if bt == 4:
        return [i * 12 for i in range(b + 1)]
    raise ValueError(meter)


def cadence_for(meter, groups=None):
    """마침꼴 패턴. 변형 묶음이면 그 묶음 경계에 맞는 마침꼴을 쓴다."""
    if groups:
        return CADENCE_BY_GROUP.get((meter, tuple(groups))) or group_pool(meter, groups)[0][0]
    return CADENCE[meter]


CADENCE_BY_GROUP = {
    ((5, 8), (2, 3)): 'q dq',
    ((7, 8), (2, 3, 2)): 'q dq q',
    ((7, 8), (2, 2, 3)): 'q q dq',
    ((12, 8), (2, 2, 2, 3, 3)): 'q q q dq dq',
    ((12, 8), (3, 2, 2, 2, 3)): 'dq q q q dq',
    ((12, 8), (3, 3, 2, 2, 2)): 'dq dq q q q',
    ((12, 8), (2, 2, 2, 2, 2, 2)): 'q q q q q q',
}


def _pool_tag(items):
    """리듬 세포 조합의 성격 — pick_pattern 의 태그 선호에 쓴다."""
    if any(it['rest'] for it in items):
        return 'rest_mid'
    if any(it.get('dot') for it in items):
        return 'dot16'
    if all(it['dur'] <= 6 for it in items):
        return 'run'
    if all(it['dur'] >= 12 for it in items):
        return 'long'
    return ''


_POOL_CACHE = {}


def group_pool(meter, groups, n=14):
    """그룹 배열에 맞춘 리듬 패턴 목록 [(패턴, 태그)].

    그룹마다 GROUP_CELLS 에서 세포를 하나씩 골라 이어 붙이므로, 모든 패턴이
    그룹 경계에서 끊긴다 (staff_group_violations 로 다시 확인한다).
    같은 박자·묶음이면 언제나 같은 목록이 나오도록 시드를 고정한다.
    """
    key = (meter, tuple(groups))
    if key in _POOL_CACHE:
        return _POOL_CACHE[key]
    lists = [GROUP_CELLS[k * 6] for k in groups]
    rng = random.Random(meter[0] * 100 + meter[1] * 7 + sum(groups) * 13 + len(groups))
    pats, seen = [], set()

    def add(seq):
        txt = ' '.join(seq)
        if txt in seen:
            return
        items, tot = expand(txt)
        if tot != METER_TOTAL[meter]:
            return
        if staff_group_violations(txt, meter, groups):
            return
        seen.add(txt)
        pats.append((txt, _pool_tag(items)))

    # 같은 세포를 끝까지 쓰는 기본형(가장 읽기 쉬운 모양)
    for cell in GROUP_CELLS[groups[0] * 6]:
        if all(cell in c for c in lists):
            add([cell] * len(lists))
    # 그룹마다 세포를 섞은 변형 (앞 그룹의 세포가 그대로 반복되지 않게)
    tries = 0
    while len(pats) < n and tries < n * 40:
        tries += 1
        seq = [rng.choice(c) for c in lists]
        if len(seq) > 1 and seq[0] == seq[1] and seq[0] not in ('q', 'dq'):
            continue
        add(seq)
    if not pats:                       # 이론상 나올 수 없지만 안전하게
        add([c[0] for c in lists])
    _POOL_CACHE[key] = pats
    return pats


for _meter in ((6, 8), (9, 8), (12, 8), (5, 8), (7, 8)):
    for _txt, _tag in POOLS[_meter]:
        _bad = staff_group_violations(_txt, _meter)
        assert not _bad, (METER_LABEL[_meter], _txt, _bad)

# 변형 묶음 리듬 풀·마침꼴이 모두 그룹 경계를 지키는지 시작할 때 확인한다
for _meter, _vars in VARIANT_GROUPS.items():
    assert DEFAULT_GROUPS[_meter]
    for _gs in _vars:
        for _txt, _tag in group_pool(_meter, _gs):
            _bad = staff_group_violations(_txt, _meter, _gs)
            assert not _bad, (METER_LABEL[_meter], _gs, _txt, _bad)
        _cad = cadence_for(_meter, _gs)
        _items, _tot = expand(_cad)
        assert _tot == METER_TOTAL[_meter], (_meter, _gs, _cad)
        assert not staff_group_violations(_cad, _meter, _gs), (_meter, _gs, _cad)


# ----------------------------------------------------------------------------
# MusicXML 직렬화
# ----------------------------------------------------------------------------
def note_xml(p, dur, ntype, dot=False, rest=False, beams=None, slurs=None, ties=None,
             acc=None, mordent=False, trill=False, stacc=False, accent=False,
             tenuto=False, grace=False, grace_slash=True, tuplet=None, fermata=False,
             bow=None, tie_place=None, place=None, mordent_low=False, tup_ratio=None,
             stem=None, dur_add=0, caesura=False):
    out = ["      <note>"]
    if grace:
        out.append('        <grace slash="yes"/>' if grace_slash else '        <grace/>')
    if rest:
        out.append("        <rest/>")
    else:
        letter, octv, alter = p
        out.append("        <pitch>")
        out.append(f"          <step>{letter}</step>")
        if alter != 0:
            out.append(f"          <alter>{alter}</alter>")
        out.append(f"          <octave>{octv}</octave>")
        out.append("        </pitch>")
    if not grace:
        out.append(f"        <duration>{int(round(dur * XT)) + dur_add}</duration>")
    if ties:
        for t in ties:
            out.append(f'        <tie type="{t}"/>')
    out.append(f"        <type>{ntype}</type>")
    if dot:
        out.append("        <dot/>")
    if acc:
        out.append(f"        <accidental>{acc}</accidental>")
    if tuplet:
        actual, normal = tup_ratio or (3, 2)
        out.append(f"        <time-modification><actual-notes>{actual}</actual-notes>"
                   f"<normal-notes>{normal}</normal-notes></time-modification>")
    if stem and not grace and not rest:
        # 빔 묶음의 기둥 방향을 명시한다 — 같은 빔 안에서 기둥이 갈리면
        # Verovio 가 한쪽 음표만 따로 빔을 그려 아래에 떨어진 획이 생긴다.
        out.append(f"        <stem>{stem}</stem>")
    if beams:
        for num, val in beams:
            out.append(f'        <beam number="{num}">{val}</beam>')
    nots = []
    if ties:
        # 이음줄은 기둥 반대쪽에 그린다 (stem up 이면 아래, stem down 이면 위)
        tp = tie_place or 'above'
        for t in ties:
            nots.append(f'          <tied type="{t}" placement="{tp}"/>')
    if slurs:
        for entry in slurs:
            typ, num = entry[0], entry[1]
            place = entry[2] if len(entry) > 2 and entry[2] else 'above'
            nots.append(f'          <slur type="{typ}" placement="{place}" number="{num}"/>')
    if tuplet in ('start', 'stop'):
        nots.append(f'          <tuplet type="{tuplet}"/>')
    arts = []
    ap = place or 'above'
    if stacc:
        arts.append(f'            <staccato placement="{ap}"/>')
    if accent:
        arts.append(f'            <accent placement="{ap}"/>')
    if tenuto:
        arts.append(f'            <tenuto placement="{ap}"/>')
    if arts:
        nots.append("          <articulations>\n" + "\n".join(arts) + "\n          </articulations>")
    if fermata:
        nots.append("          <fermata/>")
    if caesura:
        nots.append("          <caesura/>")
    if bow:
        nots.append(f"          <technical><{bow}-bow/></technical>")
    orns = []
    if mordent:
        orns.append(f'<inverted-mordent placement="{ap}"/>')     # 윗모르덴트 (자기음-위음-자기음)
    if mordent_low:
        orns.append(f'<mordent placement="{ap}"/>')              # 아랫모르덴트 (자기음-아래음-자기음)
    if trill:
        orns.append(f'<trill-mark placement="{ap}"/>')
    if orns:
        nots.append("          <ornaments>" + "".join(orns) + "</ornaments>")
    if nots:
        out.append("        <notations>\n" + "\n".join(nots) + "\n        </notations>")
    out.append("      </note>")
    return "\n".join(out)


def dyn(d):
    return (f'      <direction placement="below"><direction-type><dynamics><{d}/>'
            f'</dynamics></direction-type></direction>')


def words_below(w, italic=True):
    st = ' font-style="italic"' if italic else ''
    return (f'      <direction placement="below"><direction-type>'
            f'<words{st} font-size="9">{w}</words></direction-type></direction>')


def words_above(w, size=8):
    """음표 위에 붙는 글자 — 표4 격음표 `c`, 혀치기 `tounguing`."""
    return (f'      <direction placement="above"><direction-type>'
            f'<words font-style="italic" font-size="{size}" '
            f'font-family="Noto Sans CJK KR, DejaVu Sans, sans-serif">{w}</words>'
            f'</direction-type></direction>')


def dyn_before(d):
    """그 음 자리에서 바로 나오는 셈표 — 표4 `sf`."""
    return (f'      <direction placement="below"><direction-type><dynamics><{d}/>'
            f'</dynamics></direction-type></direction>')


def tempo_xml(unit, bpm):
    sym = "♩." if unit == "dotted-quarter" else "♩"
    return (f'      <direction placement="above"><direction-type>'
            f'<words font-family="Noto Sans CJK KR, DejaVu Sans, sans-serif" '
            f'font-size="11" font-weight="bold">{sym} = {bpm}</words>'
            f'</direction-type></direction>')


def wedge(w):
    return (f'      <direction placement="below"><direction-type>'
            f'<wedge type="{w}"/></direction-type></direction>')


# ----------------------------------------------------------------------------
# 선율 엔진
# ----------------------------------------------------------------------------
class Melody:
    def __init__(self, fifths, level, rng, lo=LOW_MIDI, hi=HIGH_MIDI, max_interval=None,
                 center=None, center_midi=None):
        self.fifths = fifths
        self.alters = key_alters(fifths)
        self.level = level
        self.rng = rng
        self.lo, self.hi = lo, hi          # 연습 음역 (기초는 좁게)
        self.base_lo, self.base_hi = lo, hi
        self.max_interval = max_interval   # 기초: 1~2도, 1~3도처럼 제한
        # 선율이 머무는 자리. 지정이 없으면 연습 음역의 한가운데.
        # 역취를 위해 음역 위를 열어도(center_midi) 머무는 자리는 원래 곡의 가운데로 둔다
        # — 위를 열었다고 선율 전체가 올라가면 저취가 사라진다.
        if center is not None:
            c = center
        elif center_midi is not None:
            c = self.dpos_near(center_midi)
        else:
            c = self.dpos_near((lo + hi) / 2.0)
        self.center = c
        self.base_center = self.center
        self.dpos = self.center
        self.last_dir = 0
        self.same_dir = 0
        self.last_interval = 0
        self.phrase_no = 0          # 프레이즈 시작 자리를 돌려 쓰는 차례
        self.phrase_off = 0         # 프레이즈마다 머무는 자리를 옮기는 폭 (계이름 자리)
        self.set_key(fifths)

    def set_window(self, lo, hi, midi_center, cap=None):
        """한 구간(역취 프레이즈)만 쓰는 음역 창. 그 구간의 선율이 창 안에서 머문다.

        역취를 '꼭짓점 한 음'이 아니라 프레이즈 전체로 지나가게 하려고 둔다.
        곡의 기본 음역(base_lo~base_hi)은 그대로 두고, 창은 역취 구간에서만 그 위로
        올라간다(cap = yeok_top). 그래서 '낮은 소리' 곡도 역취 프레이즈에서만 올라간다.
        """
        top = self.base_hi if cap is None else max(self.base_hi, cap)
        self.lo, self.hi = max(lo, self.base_lo), min(hi, top)
        c = self.dpos_near(midi_center)
        if not self.in_range(c):
            # 창의 가운데가 창 밖(예: 역취 상한을 C6로 낮춘 곡)이면 안쪽 가까운 자리로 당긴다
            for d in (0, -1, 1, -2, 2, -3, 3):
                if self.in_range(c + d):
                    c += d
                    break
        self.center = c

    def reset_window(self):
        self.lo, self.hi = self.base_lo, self.base_hi
        self.center = self.base_center

    def set_key(self, fifths):
        """곡 중간 조바꿈: 그 마디부터 새 조의 임시표·으뜸음으로 표기한다."""
        self.fifths = fifths
        self.alters = key_alters(fifths)
        self.tpc = tonic_pc(fifths)
        self.chord_pcs = [(self.tpc + x) % 12 for x in (0, 4, 7)]
        self.dom_pcs = [(self.tpc + 7 + x) % 12 for x in (0, 4, 7)]

    def pitch_of(self, dpos):
        letter = IDX_LETTER[dpos % 7]
        octv = dpos // 7
        return (letter, octv, self.alters[letter])

    def midi(self, dpos):
        p = self.pitch_of(dpos)
        return midi_of(*p)

    def in_range(self, dpos):
        return self.lo <= self.midi(dpos) <= self.hi

    def dpos_near(self, midi_target):
        """그 음높이에 가장 가까운 계이름 자리(dpos)."""
        best, gap = 33, 999
        for dpos in range(20, 60):
            dd = abs(self.midi(dpos) - midi_target)
            if dd < gap:
                best, gap = dpos, dd
        return best

    def dpos_of(self, pitch):
        """음이름(step, octave, alter) -> dpos. 앞 마디에서 붙임줄로 이어진 음처럼
        dpos 가 따로 적혀 있지 않은 음을 시퀀스 원본으로 쓸 때 찾는다."""
        for dpos in range(20, 60):
            if self.pitch_of(dpos) == tuple(pitch):
                return dpos
        return self.dpos_near(midi_of(*pitch))

    def choose_interval(self):
        r = self.rng
        lv = self.level
        if lv == '기초':
            table = [(1, 0.42), (2, 0.30), (3, 0.18), (4, 0.10)]
        elif lv == '중급':
            table = [(1, 0.32), (2, 0.25), (3, 0.19), (4, 0.12), (5, 0.08), (6, 0.04)]
        else:
            # 고급: 5~7도 도약에 한 옥타브(8도) 도약까지 섞는다
            table = [(1, 0.21), (2, 0.18), (3, 0.19), (4, 0.16), (5, 0.11), (6, 0.07),
                     (7, 0.05), (8, 0.03)]
        if self.max_interval:
            table = [(sp, w) for sp, w in table if sp <= self.max_interval] or [(1, 1.0)]
        x = r.random()
        acc = 0
        for span, w in table:
            acc += w
            if x <= acc:
                return span
        return table[-1][0]

    def next_pitch(self, force_dir=None, chord_end=False, fast=False):
        r = self.rng
        span = self.choose_interval()
        # 방향
        if force_dir is not None:
            d = force_dir
        else:
            if self.level == '고급':
                p_rev = 0.46
                if self.same_dir >= 2:
                    p_rev = 0.8
                d = -self.last_dir if (self.last_dir and r.random() < p_rev) else (self.last_dir or r.choice([-1, 1]))
                if not self.last_dir:
                    d = r.choice([-1, 1])
            elif self.level == '중급':
                p_rev = 0.38
                if self.same_dir >= 3:
                    p_rev = 0.85
                d = -self.last_dir if (self.last_dir and r.random() < p_rev) else (self.last_dir or r.choice([-1, 1]))
                if not self.last_dir:
                    d = r.choice([-1, 1])
            else:
                p_rev = 0.34
                if self.same_dir >= 3:
                    p_rev = 0.9
                d = -self.last_dir if (self.last_dir and r.random() < p_rev) else (self.last_dir or 1)
                if not self.last_dir:
                    d = 1
        # 큰 도약 뒤 반대방향 순차 (기초/중급)
        if self.level != '고급' and abs(self.last_interval) >= 4 and self.last_dir:
            if r.random() < 0.75:
                d, span = -self.last_dir, r.choice([1, 2])
        elif self.level == '고급' and self.last_interval >= 4 and self.last_dir:
            # 2026-12-04 고급도 5도 이상 도약은 반대방향 2도로 풀어 준다 (skip-step).
            # 도약이 도약으로 이어져 음정이 흩어지는 것을 막고 프레이즈 윤곽을 만든다.
            if r.random() < 0.62:
                d, span = -self.last_dir, 1
        else:
            # 2026-12-04 중급·고급 — 같은 방향 2도가 잇따르면 한 번은 3~4도로 꺾어
            # 단순 순차 상·하행만 이어지는 단조로움을 없앤다.
            if self.level != '기초' and self.same_dir >= 2 and self.last_interval <= 2 \
                    and self.last_dir and r.random() < 0.34:
                span = r.choice([2, 3, 4])
        # 음역 중앙으로 회귀 (프레이즈마다 조금 다른 자리로 머문다)
        _c = self.center + self.phrase_off
        if self.dpos >= _c + 4:
            d = -1 if r.random() < 0.55 else d
        elif self.dpos <= _c - 3:
            d = 1 if r.random() < 0.55 else d
        elif r.random() < 0.15:
            d = 1 if self.dpos < _c else -1
        cand = self.dpos + d * span
        # 음역 밖이면 반사
        tries = 0
        while not self.in_range(cand) and tries < 6:
            d = -d
            cand = self.dpos + d * span
            tries += 1
        if not self.in_range(cand):
            # 2026-12-04 — 지정한 저취·꼭짓점(cfg['low']·['peak'])에서 시작해
            # 음역 밖으로 밀린 경우, 가운데 쪽으로 한 걸음씩 당겨 반드시 안으로 넣는다.
            cand = self.dpos
            _step = 1 if self.dpos < self.center else -1
            for _ in range(14):
                cand += _step
                if self.in_range(cand):
                    break
        if chord_end:
            cand = self.snap_chord(cand)
        # 같은 음 반복 최소화
        if cand == self.dpos and r.random() < 0.9:
            cand = cand + (1 if d > 0 else -1)
            if not self.in_range(cand):
                cand = self.dpos - (1 if d > 0 else -1)
        if cand != self.dpos:
            nd = 1 if cand > self.dpos else -1
            if nd == self.last_dir:
                self.same_dir += 1
            else:
                self.same_dir = 1
            self.last_dir = nd
            self.last_interval = abs(cand - self.dpos)
        self.dpos = cand
        return cand

    def snap_chord(self, dpos):
        pcs = self.chord_pcs if self.rng.random() < 0.7 else self.dom_pcs
        for delta in (0, 1, -1, 2, -2):
            c = dpos + delta
            if self.in_range(c):
                p = self.pitch_of(c)
                if midi_of(*p) % 12 in pcs:
                    return c
        return dpos

    def phrase_start(self, near=False):
        r = self.rng
        if near:
            # 기초: 프레이즈를 시작할 때도 지금 자리에서 몇 음 안쪽으로만 움직인다
            # (한 옥타브가 넘는 도약이 프레이즈 경계에 생기지 않게)
            span = r.choice([-3, -2, -1, 1, 2, 3])
            cand = self.dpos + span
            step = -1 if span > 0 else 1
            while not self.in_range(cand) and cand != self.dpos:
                cand += step
            if self.in_range(cand):
                self.dpos = cand
            self.last_dir = 0
            self.same_dir = 0
            self.last_interval = 0
            self.phrase_off = 0
            return
        # 2026-12-04 프레이즈 대비 — 프레이즈마다 머무는 자리를 달리한다.
        # (예전에는 모든 프레이즈가 가운데 ±2 에서 시작해 곡이 한 자리에서 맴돌았다)
        if self.level == '기초':
            target = self.center + r.choice([-2, -1, 0, 0, 1, 2])
        else:
            off = (0, 2, -2, 1, 3, -1, 0, -3)[self.phrase_no % 8]
            self.phrase_no += 1
            # 옮긴 자리가 연습 음역 밖이면 한 걸음씩 당긴다
            while off and not self.in_range(self.center + off):
                off += -1 if off > 0 else 1
            self.phrase_off = off
            target = self.center + off + r.choice([-1, 0, 0, 1])
        if not self.in_range(target):
            # 역취 창은 위가 좁다(E6~F6). 창 밖으로 뽑히면 창 안의 가까운 자리로 당긴다.
            # (당기지 않으면 프레이즈가 낮은 자리에서 시작해 창 안으로 기어올라간다)
            for d in (0, -1, 1, -2, 2):
                if self.in_range(self.center + d):
                    target = self.center + d
                    break
        if self.in_range(target):
            self.dpos = target
        self.last_dir = 0
        self.same_dir = 0
        self.last_interval = 0

    def tonic_near(self):
        # 토닉 음 중 현재 위치에서 가장 가까운 것
        best = None
        for dpos in range(20, 60):
            if not self.in_range(dpos):
                continue
            p = self.pitch_of(dpos)
            if midi_of(*p) % 12 == self.tpc:
                if best is None or abs(dpos - self.dpos) < abs(best - self.dpos):
                    best = dpos
        return best if best is not None else self.dpos


# ----------------------------------------------------------------------------
# 슬러 시작 자리 (빔·박 중간 시작 금지)
# ----------------------------------------------------------------------------
def beam_attaches_back(items, i):
    """i번 음이 앞 박의 점8분+16분 짝에 붙어 빔의 끝이 되는지.

    apply_beams 는 점8분+16분 짝을 박 경계를 넘어도 한 빔으로 묶으므로,
    박 첫 음이라도 이 경우에는 빔의 두 번째 음이 된다.
    """
    it = items[i]
    if it.get('grace') or it['rest'] or it['ntype'] != '16th':
        return False
    j = i - 1
    while j >= 0 and items[j].get('grace'):
        j -= 1
    if j < 0:
        return False
    p = items[j]
    return (not p['rest']) and p['ntype'] == 'eighth' and bool(p.get('dot'))


def enforce_slur_starts(items, meter, groups=None):
    """빔·박 중간에서 시작하는 슬러를 지운다 (apply_beams 뒤에 호출).

    add_slurs 가 이미 박 첫 음에서만 시작하게 만들지만, 빔 모양은 apply_beams 가
    정하므로 결과를 다시 확인해 위반 0건을 보장한다.
    """
    starts, t = [], 0
    for it in items:
        if it.get('grace'):
            starts.append(None)
            continue
        starts.append(t)
        t += it['dur']
    beats = set(beat_bounds(meter, groups)[:-1])
    for i, it in enumerate(items):
        if it.get('grace') or it['rest']:
            continue
        if 'start' not in (it.get('slur') or []):
            continue
        b1 = None
        for num, val in (it.get('beams') or []):
            if num == 1:
                b1 = val
        if starts[i] in beats and b1 not in ('continue', 'end', 'forward hook', 'backward hook'):
            continue
        # 슬러 시작/끝 짝을 함께 지운다
        it['slur'] = [x for x in it['slur'] if x != 'start'] or None
        for j in range(i + 1, len(items)):
            sj = items[j].get('slur')
            if sj and 'stop' in sj:
                items[j]['slur'] = [x for x in sj if x != 'stop'] or None
                break


# ----------------------------------------------------------------------------
# 장식음 9종 — 국립국악원 『창작을 위한 국악기 이해와 활용 1』 4장 23쪽 [표3]
# ----------------------------------------------------------------------------
# 2026-12-06 승철 님 지시(셋톡 #482·#484·#488·#491): 표3의 장식음 9종을 그대로 쓰고,
# 초급은 한음 앞꾸밈음 위주로 시작해 중급·고급·실전·모의고사로 갈수록 9종을 전면 적용한다.
#   종류                    계이름 자리 오프셋(본음=0)   표3 기호
#   1 한음 위음, 본음              (1)                     ∧
#   2 두음 위음, 본음              (2, 1)                  ㅅ
#   3 한음 아래음, 본음            (-1)                    7
#   4 두음 아래음, 본음            (-2, -1)                ㄱ
#   5 본음, 한음 위음, 본음        (0, 1)                  ∧(겹)
#   6 본음, 한음 아래음, 본음      (0, -1)                 ㅂ
#   7 아래음, 위음, 본음           (-1, 1)                 ㄷ
#   8 본음, 아래음, 위음, 본음     (0, -1, 1)              ㄴ
#   9 S 강조(턴)                   (1, 0, -1)              S — 본음에 악센트
# 모든 종류의 마지막 장식음은 본음과 다른 음이다(2026-11-29 규칙 유지).
GRACE_KINDS = {
    1: dict(offs=(1,), accented=False),
    2: dict(offs=(2, 1), accented=False),
    3: dict(offs=(-1,), accented=False),
    4: dict(offs=(-2, -1), accented=False),
    5: dict(offs=(0, 1), accented=False),
    6: dict(offs=(0, -1), accented=False),
    7: dict(offs=(-1, 1), accented=False),
    8: dict(offs=(0, -1, 1), accented=False),
    9: dict(offs=(1, 0, -1), accented=True),
}

# 단계별로 쓰는 종류와 무게 — 초급은 한음 앞꾸밈음만, 위로 갈수록 9종이 모두 들어온다.
GRACE_KIND_WEIGHTS = {
    '초급': {1: 50, 3: 50},
    '중급': {1: 16, 3: 16, 2: 12, 4: 12, 5: 20, 6: 20, 7: 4},
    '고급': {1: 8, 3: 8, 2: 10, 4: 10, 5: 21, 6: 21, 7: 13, 8: 6, 9: 3},
    '실전': {1: 6, 3: 6, 2: 9, 4: 9, 5: 22, 6: 22, 7: 14, 8: 8, 9: 4},
}


def stage_of(cfg):
    """곡의 단계 이름 — 초견은 tier(초급·중급·고급), 실전·모의고사는 '실전'."""
    if cfg.get('no', 0) >= 1000 or cfg.get('mock') or cfg.get('stage'):
        return '실전'
    t = cfg.get('tier')
    if isinstance(t, str) and t in ('초급', '중급', '고급'):
        return t
    return {'기초': '초급', '중급': '중급', '고급': '고급'}.get(cfg.get('level'), '중급')


def pick_grace_kind(rr, stage, direction):
    """그 단계에서 쓰는 장식음 종류 하나를 뽑는다."""
    w = GRACE_KIND_WEIGHTS.get(stage) or GRACE_KIND_WEIGHTS['중급']
    total = sum(w.values())
    x = rr.random() * total
    acc = 0
    kind = sorted(w)[-1]
    for k in sorted(w):
        acc += w[k]
        if x <= acc:
            kind = k
            break
    # 기초(초급 1~50)는 앞 음에서 올라온 자리(direction=1)라 한음 위음만 쓴다.
    # 중급 위로는 위·아래를 가리지 않고 뽑은 종류를 그대로 쓴다.
    if stage == '초급':
        if kind == 1 and direction < 0:
            kind = 3
        elif kind == 3 and direction > 0:
            kind = 1
    return kind


def grace_offsets(kind, base, fits, flip_first=False):
    """종류의 계이름 자리 오프셋. 음역을 벗어나면 쓸 수 있는 다른 종류로 내려간다.

    · 1~4(한음·두음 위/아래)는 위아래를 뒤집어도 표3의 다른 종류(3·4·1·2)가 되므로
      뒤집어 쓰고, 쓴 종류를 그대로 돌려준다.
    · 5~9(본음이 섞이는 겹꾸밈음·S)는 뒤집으면 표3에 없는 모양이 된다 — 뒤집지 않는다.
    · 어떤 모양도 음역에 안 들어가면 None — 장식음을 붙이지 않는다.
      (파6 위로 올라가는 위음 장식음은 만들지 않는다 — 2026-12-06 부이 #488.)
    """
    MIRROR = {1: 3, 3: 1, 2: 4, 4: 2}
    offs = GRACE_KINDS[kind]['offs']
    acc = GRACE_KINDS[kind]['accented']
    if kind in MIRROR:
        mk = MIRROR[kind]
        moffs = GRACE_KINDS[mk]['offs']
        order = [(moffs, mk), (offs, kind)] if flip_first else [(offs, kind), (moffs, mk)]
        for o, k in order:
            if fits(o):
                return o, False, k
    elif fits(offs):
        return offs, acc, kind
    for k2 in (1, 3, 2, 4):
        o2 = GRACE_KINDS[k2]['offs']
        if fits(o2):
            return o2, False, k2
    return None, False, None


# ----------------------------------------------------------------------------
# 한 곡 조성
# ----------------------------------------------------------------------------
class PieceBuilder:
    def __init__(self, cfg):
        self.cfg = cfg
        self.rng = random.Random(cfg['seed'])
        self.base_fifths = KEY_FIFTHS[cfg['key']]
        self.fifths = self.base_fifths      # 마디마다 조바꿈에 따라 바뀐다
        lo, hi = cfg.get('midi_range', (LOW_MIDI, HIGH_MIDI))
        # 역취 상한이 파6까지 열린 곡은 곡의 최고음도 파6으로 둔다 (2026-12-05 승철 님:
        # "F6는 많이 쓰는 음이고 어려운 음도 아니다"). 최고음이 E♭6·E6(87·88)에서 막혀 있으면
        # 그 한 음 아래(E♭6)가 반사벽처럼 자주 나오고 파6은 거의 안 나와, 같은 곡에서 파6이
        # E♭6의 60%만큼 나오게 만들 수 없다. 악보에 적히는 음역(B♭3~F6)은 실제 찍힌 음으로
        # 세므로 화면 문구는 그대로다.
        if (cfg.get('yeok_top') or 0) >= HIGH_MIDI and hi >= YEOK_HI:
            hi = HIGH_MIDI
        self.mel = Melody(self.fifths, cfg['level'], self.rng, lo=lo, hi=hi,
                          max_interval=cfg.get('max_interval'),
                          center=cfg.get('center'),
                          center_midi=cfg.get('center_midi'))
        self.measures = []
        self.features = set()
        self.prev_pattern = None
        self.pending_tie = None
        self.tie_src = None
        self.last_dyn = None
        self.wedge_open = False
        self.wedge_end = 0
        self.wedge_at = 0
        self._mtargets = list(cfg.get('mordent_measures') or ()) if cfg['level'] == '기초' else []
        self._mi = 0
        self.in_yeok = False        # 이 마디가 역취 프레이즈인가 (악보에 시 B♮5 가 나오게)
        self.zone = None            # 이 마디의 역취 구간 ('high'|'approach'|None)
        self.f6_eb6 = 0             # 이 곡에서 지금까지 나온 E♭6 메인음 수 (파6 빈도의 기준)
        self.f6_cnt = 0             # 이 곡에서 지금까지 나온 파6 메인음 수
        # 16분쉼표 리듬 다양화 — 곡마다 다른 자리에서 시작하도록 seed 로 어긋낸다
        self._restvar = {'A': cfg['seed'] % 4, 'B': (cfg['seed'] // 4) % 4,
                         'Bt': cfg['seed'] % 2}

    def set_key(self, key):
        self.fifths = KEY_FIFTHS[key]
        self.mel.set_key(self.fifths)

    # --- 리듬 선택 -------------------------------------------------------
    def pick_pattern(self, meter, pref_tags, cadence=False, groups=None):
        if cadence:
            cad = self.cfg.get('cadence') or {}
            mine = cad.get(meter)
            # 변형 박 묶음 마디에서는 그 묶음에 맞는 마침꼴만 쓴다
            if mine and (not groups or not staff_group_violations(mine, meter, groups)):
                return mine
            return cadence_for(meter, groups)
        # 기초 곡은 그 곡에서 배운 리듬만 쓴다 (cfg['pools']).
        own = (self.cfg.get('pools') or {}).get(meter)
        if own:
            use = own
            if groups:
                # 변형 박 묶음 마디는 그 묶음 안에서 완결되는 패턴만 쓴다
                fits = [p for p in own
                        if not staff_group_violations(p, meter, groups)]
                use = fits or [p[0] for p in group_pool(meter, tuple(groups))]
            cands = [p[0] != self.prev_pattern for p in use]
            pick = [p for p, ok in zip(use, cands) if ok] or use
            txt = self.rng.choice(pick)
            self.prev_pattern = txt
            return txt
        # 변형 박 묶음 마디는 그 묶음(그룹)마다 리듬 덩어리가 끊기는 패턴만 쓴다.
        if groups:
            pool = group_pool(meter, tuple(groups))
            cands = [p for p in pool if p[1] in pref_tags]
            if not cands:
                cands = pool
            cands2 = [p for p in cands if p[0] != self.prev_pattern] or cands
            txt = self.rng.choice(cands2)[0]
            self.prev_pattern = txt
            return txt
        # 5·6·7연음·32분 패시지: 지정한 마디에서만 전용 풀을 쓴다.
        # (일반 POOLS 를 건드리지 않아 기존 곡의 리듬이 그대로 남는다.)
        # 6/8·12/8 의 전용 풀(TUPLET_POOLS)은 2026-11-30 에 새로 넣었으므로,
        # 그 키(tup5_at·tup5b_at)를 가진 새 곡에서만 쓴다 (기존 곡의 6연음·32분이 바뀌지 않게).
        compound_ok = meter in ((4, 4), (3, 4), (2, 4)) or self.cfg.get('tup5_at') \
            or self.cfg.get('tup5b_at')
        if TUPLET_TAGS & set(pref_tags) and meter in TUPLET_POOLS and compound_ok:
            pool = TUPLET_POOLS[meter]
            cands = [p for p in pool if p[1] in pref_tags]
            if not cands:
                cands = pool
            cands2 = [p for p in cands if p[0] != self.prev_pattern] or cands
            txt = self.rng.choice(cands2)[0]
            self.prev_pattern = txt
            return txt
        pool = POOLS[meter]
        cands = [p for p in pool if p[1] in pref_tags]
        if not cands:
            cands = pool
        # 직전 패턴 반복 회피
        cands2 = [p for p in cands if p[0] != self.prev_pattern] or cands
        txt = self.rng.choice(cands2)[0]
        self.prev_pattern = txt
        return txt

    def tags_for(self, level, idx_in_section):
        i = idx_in_section
        if level == '기초':
            if i in (2, 6):
                return ["rest_mid"]
            if i in (1, 3, 5):
                return ["", "dot16"]
            return ["", "long"]
        if level == '중급':
            # 2026-11-30: 5연음만 지정하는 자리 (새 곡 전용 키 — 기존 곡에는 없다)
            if i in (self.cfg.get('tup5_at') or ()):
                return ["tup5"]
            if i in (self.cfg.get('tup5b_at') or ()):
                return ["tup5b"]
            if i in (self.cfg.get('tuplet_at') or ()):
                return ["tup5", "tup6"]
            if i in (1, 5):
                return ["rest_mid"]
            if i in (2, 6):
                # 2026-12-04 — 한 자리는 두 박 당김·붓점(e q e · dq e)도 섞는다
                # (초급 단계는 한 박 결만 — 두 박 당김은 중급·고급부터)
                if i == 6 and (self.cfg.get('tier') or self.cfg['level']) in ('중급', '고급'):
                    return ["dot16", "sync"]
                return ["dot16"]
            if i == 3:
                return ["trip", "run"]
            return ["", "run"]
        # 고급
        # 곡별로 지정한 자리(cfg['trip_at'], 8마디 주기 안의 위치)에는 3연음을 넣는다.
        # 지정이 없는 곡은 예전과 똑같이 움직인다 (기존 곡의 선율을 바꾸지 않는다).
        if i in (self.cfg.get('tuplet_at') or ()):
            return ["tup5", "tup6", "tup7"]
        if i in (self.cfg.get('run32_at') or ()):
            return ["run32"]
        if i in (self.cfg.get('trip_at') or ()):
            return ["trip", "run"]
        if i in (0, 2, 4, 6):
            return ["rest_mid", "rest_mid", "rest_start"]
        if i in (1, 5):
            # 2026-12-04 — 고급도 한 자리는 두 박 당김(e q e · dq e)을 섞는다
            return ["dot16", "sync"] if i == 5 else ["dot16"]
        if i == 3:
            return ["run", "rest_mid"]
        return ["", "dot16"]

    # --- 한 마디 ---------------------------------------------------------
    def _fit_register(self, dpos):
        """시퀀스 음이 연습 음역을 벗어나면 옥타브 단위로만 안쪽에 맞춘다.

        한 음씩 반음/한 걸음씩 옮기면 앞 마디와의 윤곽(시퀀스)이 부서진다.
        """
        m = self.mel
        if m.in_range(dpos):
            return dpos
        for cand in (dpos - 7, dpos + 7):
            if m.in_range(cand):
                return cand
        step = -1 if dpos > m.center else 1
        cand = dpos
        for _ in range(14):
            cand += step
            if m.in_range(cand):
                return cand
        return m.center

    def make_measure(self, meter, pattern_txt, mnum, is_phrase_end, is_final,
                     tie_ok_next=True, groups=None, seq=None):
        items, total = expand(pattern_txt)
        assert total == METER_TOTAL[meter], (meter, pattern_txt, total)
        lv = self.cfg['level']
        r = self.rng

        # --- 피치 배정 ---
        note_items = [it for it in items if not it['rest']]
        # 마디 첫 음이 이전 마디에서 타이로 이어지면 처리
        if self.pending_tie:
            first = items[0] if items else None
            if first is not None and not first['rest'] and not first.get('grace'):
                first['tie'] = ['stop']
                first['pitch'] = self.pending_tie
            elif self.tie_src is not None:
                # 쉼표로 시작하면 타이를 취소
                self.tie_src.pop('tie', None)
            self.pending_tie = None
            self.tie_src = None
        # --- 시퀀스(모방) 마디: 앞 마디의 음정 윤곽을 그대로 옮긴다 ---
        seq_targets = None
        if seq and len(seq.get('src') or ()) >= len(note_items) and note_items:
            seq_targets = [d + seq['shift'] for d in seq['src'][:len(note_items)]]
        for idx_it, it in enumerate(items):
            if it['rest']:
                it['pitch'] = None
                continue
            if 'pitch' in it:
                # 앞 마디에서 붙임줄로 이어진 음: 음높이는 정해져 있지만
                # 시퀀스 원본의 자리 하나는 소비해 뒤 음들과 어긋나지 않게 한다.
                if seq_targets:
                    seq_targets.pop(0)
                continue
            chord_end = (is_final and it is note_items[-1]) or \
                        (is_phrase_end and it is note_items[-1])
            if seq_targets is not None:
                dpos = self._fit_register(seq_targets.pop(0))
            else:
                dpos = self.mel.next_pitch(chord_end=chord_end)
            it['dpos'] = dpos
            it['pitch'] = self.mel.pitch_of(dpos)
            it['alter'] = it['pitch'][2]
        if seq_targets is not None and note_items:
            # 다음 마디가 이어서 자연스럽게 흐르도록 선율 엔진의 자리를 옮겨 둔다
            last = note_items[-1]
            self.mel.dpos = last['dpos']
            prev = [n for n in note_items[:-1] if 'dpos' in n]
            if prev and last['dpos'] != prev[-1]['dpos']:
                self.mel.last_dir = 1 if last['dpos'] > prev[-1]['dpos'] else -1
                self.mel.last_interval = abs(last['dpos'] - prev[-1]['dpos'])

        # 마지막 음은 토닉으로 (최종 마디)
        # 앞 마디에서 붙임줄로 넘어온 음이 그 마디의 유일한 음이면(마침꼴 뒤가 쉼표)
        # 으뜸음으로 옮기지 않는다 — 붙임줄의 두 음이 다른 음이 되어 재생이 어긋난다.
        if is_final and note_items:
            last = note_items[-1]
            if 'stop' not in (last.get('tie') or []):
                self.mel.dpos = self.mel.tonic_near()
                last['dpos'] = self.mel.dpos
                last['pitch'] = self.mel.pitch_of(self.mel.dpos)

        # --- 장식음 ---
        # 임시표 계산보다 먼저 넣어, 같은 마디 앞 음의 임시표 영향을 장식음에도 반영한다.
        self.add_graces(items, lv, meter, groups, mnum=mnum)

        # --- 임시표 ---
        p_chrom = 0.0 if self.cfg.get('no_acc') else (
            self.cfg.get('p_chrom') or {'기초': 0.03, '중급': 0.09, '고급': 0.14}[lv])
        # 2026-12-06 키링 #499 — 초급의 역취 구간에는 반규법(조표 밖 임시표) 음을 넣지 않는다.
        # 역취를 앞당겨도 초급에서는 순차 진행만 지나가게 해, 반규법 음이 연속으로 놓이지 않게 한다.
        if self.in_yeok and self.cfg['level'] == '기초':
            p_chrom = 0.0
        # 조성의 으뜸음 letter
        t_pc = tonic_pc(self.fifths)
        _ka = key_alters(self.fifths)
        tonic_letter = [L for L in 'CDEFGAB' if (LETTER_SEMI[L] + _ka[L]) % 12 == t_pc][0]
        ti = IDX_LETTER.index(tonic_letter)
        deg_letters = {3: IDX_LETTER[(ti + 2) % 7], 4: IDX_LETTER[(ti + 3) % 7],
                       7: IDX_LETTER[(ti + 6) % 7], 5: IDX_LETTER[(ti + 4) % 7]}
        chrom_choices = {deg_letters[3]: -1, deg_letters[4]: +1,
                         deg_letters[7]: -1, deg_letters[5]: +1}
        accidentals = {}
        keyacc = key_alters(self.fifths)
        for it in items:
            if it['rest']:
                continue
            if it.get('crest'):
                continue                 # 꼭짓점 파6은 조표 그대로 — 반음 변화를 덧씌우지 않는다
            letter, octv, base_alter = it['pitch']
            alt = base_alter
            # 역취 프레이즈에서는 시(B♮5)를 실제로 지나가게 한다. 플랫 조표에서는
            # B 가 B♭(조표)으로 잡혀 시가 악보에 거의 안 나오므로, 역취 구간에만
            # 반음 올린 시를 한두 번 둔다 (승철 님: "시·도·레·미♭까지가 역취").
            if (not it.get('grace')) and self.in_yeok and letter == 'B' and base_alter == -1 \
                    and 'stop' not in (it.get('tie') or []) \
                    and midi_of(letter, octv, 0) <= self.mel.hi and r.random() < 0.45:
                alt = 0
                self.features.add('임시표')
            # 장식음은 조표 그대로의 음을 쓰고, 앞 음의 임시표만 이어받는다
            if (not it.get('grace')) and letter in chrom_choices and r.random() < p_chrom \
                    and 'stop' not in (it.get('tie') or []):
                cand_alt = base_alter + chrom_choices[letter]
                # 겹내림표·겹올림표는 쓰지 않는다 (조표에 이미 내림표가 있는 음은 그대로 둔다)
                if cand_alt in (-1, 0, 1) and self.mel.lo <= midi_of(letter, octv, cand_alt) <= self.mel.hi:
                    alt = cand_alt
                    self.features.add('임시표')
            it['pitch'] = (letter, octv, alt)
            cur = accidentals.get((letter, octv), keyacc[letter])
            if alt != cur:
                it['acc'] = {-2: 'flat', -1: 'flat', 0: 'natural', 1: 'sharp'}[alt]
                accidentals[(letter, octv)] = alt

        # --- 아티큘레이션 / 꾸밈음 ---
        # 장식음이 앞에 붙은 음에는 모르덴트·트릴을 겹치지 않는다 (무늬가 엉킨다)
        grace_targets = set()
        for i, it in enumerate(items):
            if i > 0 and items[i - 1].get('grace') and not it.get('grace'):
                grace_targets.add(id(it))
        for it in note_items:
            if it.get('grace'):
                continue
            if id(it) in grace_targets:
                continue
            if self.cfg.get('plain'):        # 기초: 꾸밈표 없이 소리만
                continue
            if lv == '기초':
                if it['ntype'] == 'eighth' and r.random() < 0.12:
                    it['stacc'] = True
            else:
                if it['ntype'] == 'eighth' and r.random() < 0.16:
                    it['stacc'] = True
                elif it['dur'] >= 12 and r.random() < 0.07:
                    it['accent'] = True
                elif it['dur'] >= 12 and r.random() < 0.06:
                    it['tenuto'] = True
            # 트릴 → 모르덴트 순서로 정한다. 한 음에 트릴과 모르덴트를 겹쳐 붙이지 않는다
            # (두 꾸밈표가 같은 자리에 포개져 읽을 수 없게 된다).
            # 파6(F6)은 대금 최고음이라 위음(G6)이 음역 밖이다 — 윗모르덴트·트릴을 얹지 않는다.
            at_top = midi_of(*it['pitch']) >= HIGH_MIDI
            if lv == '고급' and it['dur'] >= 18 and r.random() < 0.30:
                if not at_top:
                    it['trill'] = True
                    self.features.add('트릴')
            if it['dur'] >= 12 and not it.get('acc_note') and not it.get('trill'):
                if at_top:
                    pass                 # 파6은 위음이 음역 밖 — 모르덴트를 얹지 않는다
                elif lv in ('중급',) and r.random() < 0.16:
                    self.set_mordent(items, it)
                elif lv == '고급' and r.random() < 0.16:
                    self.set_mordent(items, it)

        # 기초 후반의 모르덴트: 곡마다 정한 마디(cfg['mordent_measures']) 근처에서 그 마디의
        # 가장 긴 음에 붙인다 (plain=True 인 곡에서도 모르덴트만은 붙일 수 있게 따로 둔다).
        # 정한 마디에 긴 음이 없으면 3마디 안에서 찾고, 그래도 없으면 쉬어 간다.
        while self._mi < len(self._mtargets):
            t = self._mtargets[self._mi]
            if mnum < t:
                break
            picks = [n for n in note_items
                     if n['dur'] >= 18 and not (n.get('mordent') or n.get('mordent_low'))
                     and id(n) not in grace_targets]
            if not picks:
                picks = [n for n in note_items
                         if n['dur'] >= 12 and not (n.get('mordent') or n.get('mordent_low'))
                         and id(n) not in grace_targets]
            if picks and mnum <= t + 3:
                target = max(picks, key=lambda n: n['dur'])
                # 기초 후반은 윗·아랫모르덴트를 번갈아 넣는다 (모양을 함께 익히도록)
                if self._mi % 2 == 1:
                    target['mordent_low'] = True
                else:
                    target['mordent'] = True
                self.features.add('모르덴트')
                self._mi += 1
                break
            if mnum > t + 3:
                self._mi += 1
                continue
            break

        # --- 슬러 ---
        self.add_slurs(items, lv, meter, groups)
        # --- 악상기호·표현 (표4) — 슬러를 피해 놓는다 ---
        self.add_phrasing(items, meter, mnum, is_phrase_end, is_final, groups)

        # --- 마디 사이 타이 ---
        if not self.cfg.get('no_tie') and note_items and not is_final and tie_ok_next:
            last = items[-1]
            if (not last['rest']) and (not last.get('grace')) and last['dur'] >= 6 and r.random() < 0.13:
                # 다음 마디 첫 음에 이어 붙임
                last['tie'] = ['start']
                self.pending_tie = last['pitch']
                self.tie_src = last

        # --- 활 방향: 대금은 관악기이므로 쓰지 않는다 ---

        # --- 빔 ---
        apply_beams(items, meter, groups)
        enforce_slur_starts(items, meter, groups)
        # --- 16분쉼표 리듬 다양화 (2026-12-04 승철 님 지시) ---
        diversify_rest16(items, meter, groups, self._restvar)
        # --- 역취 파6 메인음: 같은 곡 E♭6의 60%만큼 파6이 나오게 (2026-12-05) ---
        self.promote_f6(items)
        return items

    def promote_f6(self, items):
        """역취 파6(F6, MIDI 89)을 메인음으로 — 같은 곡 E♭6 메인음의 F6_RATIO 만큼 나오게 한다.

        2026-12-05 승철 님: "F6 음이 중급에 1번 고급에 2번 이 정도만 나오면 어떡해? 기존의
        E♭6 나오던 것의 90% 정도는 나와야 돼. F6 많이 쓰는 음이야. 어려운 음도 아니고."
        프레이즈마다 한 번만 찍던 꼭짓점(place_crest)을 없애고, 곡마다 E♭6 메인음 수를
        세어 그 60%만큼 파6이 나오도록 선율 중간의 E♭6을 파6으로 올린다. 파6은 E♭6의
        바로 위 계이름이라(미♭→파) 올려도 오르내림이 2도 안쪽으로 자연스럽다.
        파6이 선율 창 밖인 마디(역취 상한이 E6까지인 곡·실전 기본 단계)·샵 조에서는 건너뛴다.
        """
        cfg = self.cfg

        def midi_of_item(it):
            return midi_of(*it['pitch']) if it.get('pitch') else None

        # E♭6·파6은 이 마디가 파6을 쓸 수 있든 없든 곡 전체 집계에 넣는다.
        # (역취 밖에서 나온 E♭6도 기준량에 들어가야 곡 전체 비율이 60%로 맞는다.)
        main = [it for it in items if not it['rest'] and not it.get('grace')]
        eb_here = sum(1 for it in main if midi_of_item(it) == YEOK_HI)
        f6_here = sum(1 for it in main if midi_of_item(it) == HIGH_MIDI)
        self.f6_eb6 += eb_here
        self.f6_cnt += f6_here
        if (cfg.get('yeok_top') or 0) < HIGH_MIDI:
            return                       # 이 곡은 역취 상한이 파6까지 열려 있지 않다
        if self.mel.alters.get('F', 0) != 0:
            return                       # 샵 조에서는 '파'가 F♯6(90)이라 대금 음역 밖이다
        if not (self.zone in ('high', 'approach') or self.mel.hi >= HIGH_MIDI):
            return                       # 역취 프레이즈도 아니고 곡 최고음도 파6이 아니다
        dpos_f6 = None
        for dp in range(40, 60):
            if self.mel.midi(dp) == HIGH_MIDI:
                dpos_f6 = dp
                break
        if dpos_f6 is None:
            return                       # 이 조에 파6 자리가 없다 (F♭ 조 등)

        # 승격 하나로 파6 +1 · E♭6 -1 이므로, 목표 파6 = ratio × E♭6 을 k 에 대해 풀면
        #   k = (ratio·E♭6 − 파6) / (1 + ratio)
        want = int(round((F6_RATIO * self.f6_eb6 - self.f6_cnt) / (1.0 + F6_RATIO)))
        if want <= 0 or eb_here <= 0:
            return
        # 올릴 자리: 8분음표 이상, 붙임줄·꾸밈표 없음, 앞이 장식음 무리가 아님,
        # 앞뒤 음이 파6이 아님(같은 음 연속 방지). 앞뒤가 파6에 가까운 자리를 먼저 고른다.
        cands = []
        n = len(items)
        for i, it in enumerate(items):
            if it['rest'] or it.get('grace') or 'pitch' not in it:
                continue
            if it['dur'] < 3 or it.get('tie'):
                continue                 # 16분음표 이상 (32분은 너무 빨라 파6을 놓지 않는다)
            if midi_of_item(it) != YEOK_HI:
                continue
            if i > 0 and items[i - 1].get('grace'):
                # 앞에 장식음 무리가 붙은 음: 무리가 모두 본음 아래에 있으면 무리째 한 계이름
                # 올려도 표3의 모양이 그대로다. 위음(0 이상)이 섞인 무리는 올리지 않는다
                # (올리면 위음이 파6 위로 나가거나 본음과 같은 음이 된다).
                jj = i - 1
                goffs = []
                while jj >= 0 and items[jj].get('grace'):
                    goffs.append(items[jj]['dpos'] - it['dpos'])
                    jj -= 1
                if not goffs or any(o > 0 for o in goffs) or not any(o < 0 for o in goffs):
                    continue
            pv = nxt = None
            for j in range(i - 1, -1, -1):
                if not items[j]['rest'] and not items[j].get('grace'):
                    pv = midi_of_item(items[j])
                    break
            for j in range(i + 1, n):
                if not items[j]['rest'] and not items[j].get('grace'):
                    nxt = midi_of_item(items[j])
                    break
            if pv == HIGH_MIDI or nxt == HIGH_MIDI:
                continue                 # 파6-파6 같은 음 연속을 만들지 않는다
            edges = [m for m in (pv, nxt) if m is not None]
            far = max((HIGH_MIDI - m for m in edges), default=2)
            cands.append((-far, min(it['dur'], 18), -abs(i - 2), i))
        if not cands:
            return
        cands.sort(reverse=True)
        k = 0
        for _s, _d, _p, i in cands[:want]:
            it = items[i]
            # 앞 장식음 무리가 본음 아래에 있으면 무리째 한 계이름 올려 모양을 지킨다.
            jj = i - 1
            while jj >= 0 and items[jj].get('grace'):
                items[jj]['dpos'] = items[jj]['dpos'] + 1
                items[jj]['pitch'] = self.mel.pitch_of(items[jj]['dpos'])
                items[jj].pop('acc', None)
                jj -= 1
            it['dpos'] = dpos_f6
            it['pitch'] = self.mel.pitch_of(dpos_f6)
            it['alter'] = it['pitch'][2]
            it.pop('acc', None)          # 파는 조표 그대로의 음 — 임시표를 달지 않는다
            it.pop('mordent', None)      # 위음(G6)이 음역 밖 — 꾸밈표를 걷어낸다
            it.pop('mordent_low', None)
            it.pop('trill', None)
            it['f6'] = True
            k += 1
        self.f6_eb6 -= k
        self.f6_cnt += k

    def add_graces(self, items, lv, meter, groups=None, mnum=0):
        if self.cfg.get('no_grace'):
            return
        r = self.rng
        # sizes 목록 길이는 예전 그대로 둔다 — random.choice 가 목록 길이에 따라 소비하는
        # 난수 개수가 달라져, 길이를 바꾸면 뒤따르는 선율까지 통째로 바뀐다.
        if lv == '기초':
            p_slot, sizes = self.cfg.get('grace_p', 0.28), [1]
        elif lv == '중급':
            # 2026-12-03 — 곡마다 정한 장식음 밀도(cfg['grace_p'])를 중급·고급에서도 쓴다.
            # (그전에는 중급 0.40·고급 0.55 로 고정이라 단계가 올라가도 장식음 수가 그대로였다)
            p_slot, sizes = self.cfg.get('grace_p', 0.40), [1, 2]
        else:
            p_slot, sizes = self.cfg.get('grace_p', 0.55), [2, 3]
        # 박 경계는 박자표에서 직접 구한다 (6/8 은 점4분음표 = 18 단위).
        # 변형 묶음 마디는 그 묶음 경계를 쓴다.
        beats = set(beat_bounds(meter, groups)[:-1])
        # 각 음의 시작 시간, 바로 앞의 (장식음이 아닌) 음이 쉼표인지
        starts = []
        prev_rest = []
        t = 0
        prev_is_rest = False
        for it in items:
            starts.append(t)
            prev_rest.append(prev_is_rest)
            if not it.get('grace'):
                t += it['dur']
                prev_is_rest = it['rest']
        cands = []
        first_note_idx = None
        for i, it in enumerate(items):
            if it['rest'] or it.get('grace'):
                continue
            if first_note_idx is None:
                first_note_idx = i
                continue
            if i == first_note_idx:
                continue
            # 장식음은 4분음표 이상 긴 음에만 붙인다. 8분음표에 붙이면
            # 장식음 무리와 뒤따르는 빔이 서로 붙어 보인다.
            if it['dur'] >= 12 and starts[i] in beats:
                # 쉼표 바로 뒤 음에 붙이면 장식음이 쉼표와 겹쳐 보인다 → 건너뛴다
                if prev_rest[i]:
                    continue
                cands.append(i)
        if not cands:
            return
        if r.random() > p_slot:
            return
        pos = r.choice(cands)
        target = items[pos]
        r.choice(sizes)          # 난수 소비만 예전과 같게 맞춘다 (값은 아래 rr 로 정한다)
        direction = 1 if lv == '기초' else r.choice([1, -1])
        base = target['dpos']
        # 모양·음수 뽑기는 곡·마디·자리로 고정한 별도 난수를 써, 다시 조판해도 같은 자리에
        # 같은 모양이 나오게 한다. direction 은 '앞 음에서 내려온 자리'일 때
        # 뒤집힌 모양을 먼저 볼지 정하는 데만 쓴다.
        rr = random.Random((self.cfg.get('seed', 0) * 100003 + mnum * 997
                            + pos * 31 + len(items)) & 0xFFFFFFFF)
        stage = stage_of(self.cfg)
        # 2026-12-06 — 종류(표3 9종)는 단계별 가중치로 따로 뽑는다. 예전처럼 2음·3음
        # 크기를 먼저 고르지 않고, 종류가 음수(1~3음)를 정한다.
        rk = random.Random((self.cfg.get('seed', 0) * 2654435761 + mnum * 7919
                            + pos * 131 + 17) & 0xFFFFFFFF)
        kind = pick_grace_kind(rk, stage, direction)
        offs, accented, kind = grace_offsets(
            kind, base, lambda o: all(self.mel.in_range(base + x) for x in o),
            flip_first=(direction < 0))
        if not offs:
            return
        gs = [base + o for o in offs]
        # 본음과 같은 음이 마지막에 오는 모양은 쓰지 않는다 (2026-11-29 규칙)
        if gs and gs[-1] == base:
            return
        size = len(gs)
        for j, gd in enumerate(gs):
            gi = dict(dur=0, ntype=('eighth' if size == 1 else '16th'),
                      rest=False, grace=True, dpos=gd,
                      pitch=self.mel.pitch_of(gd),
                      grace_slash=(size == 1), grace_kind=kind)
            items.insert(pos + j, gi)
        target['grace_kind'] = kind
        if accented:                                  # 9번 S — 본음을 강조한다
            target['accent'] = True
            self.features.add('S 강조')
        # 2~3음 무리는 16분음표로 잇는다 (1음은 사선 깃발 그대로).
        # 장식음은 graceFactor(0.56) 만큼 작게 그려지므로 빔으로 묶어도
        # 음두끼리 닿지 않는다. GRACE_BEAM=False 로 두면 빔 없이 비교할 수 있다.
        if GRACE_BEAM and size >= 2:
            for j in range(size):
                val = 'begin' if j == 0 else ('end' if j == size - 1 else 'continue')
                items[pos + j]['beams'] = [(1, val), (2, val)]
        self.features.add('장식음')

    # --- 악상기호·표현 (표4) ------------------------------------------------
    def add_phrasing(self, items, meter, mnum, is_phrase_end, is_final, groups=None):
        """표4 악상기호를 악보에 놓는다 (2026-12-06 승철 님 지시·셋톡 #483·#484).

        · 숨표 — 악구 끝(줄 끝 마디)의 긴 음 위에 쉼표(,)를 둔다. Verovio 는 이를
          `caesura` 로 그리며 오선 위에 반점 모양이 찍힌다.
        · 격음표 c — 악구를 여는 긴 첫 음 위에 작은 `c` (지공을 순간 열어 경쾌하게).
        · sf — 그 마디 가장 높은 긴 음 아래에 `sf`.
        · 혀치기 tounguing — 같은 음이 붙임줄 없이 연속할 때 둘째 음 위에.
        · 페르마타 — 느린 곡(♩≤72) 악구 끝 긴 음에 하나 (마지막 음은 항상).
        난수는 마디별로 따로 고정해, 선율·리듬을 만드는 난수 흐름을 건드리지 않는다.
        """
        cfg = self.cfg
        stage = stage_of(cfg)
        if cfg.get('plain') and stage == '초급' and not cfg.get('mordent_measures'):
            return                       # 기초 1~20: 꾸밈표 없이 소리만
        ra = random.Random((cfg.get('seed', 0) * 104729 + mnum * 8191 + 991) & 0xFFFFFFFF)
        notes = [i for i, it in enumerate(items) if not it['rest'] and not it.get('grace')]
        if not notes:
            return
        tempos = [bpm for m, bpm in sorted((cfg.get('tempos') or {}).items()) if m <= mnum]
        bpm = tempos[-1] if tempos else 80
        # 1) 숨표 — 악구 끝 마디의 마지막 긴 음
        last = items[notes[-1]]
        if stage in ('중급', '고급', '실전') and last['dur'] >= 12 \
                and not last.get('tie') and ra.random() < (0.55 if is_phrase_end else 0.18):
            last['caesura'] = True
            self.features.add('숨표')
        # 2) 격음표 c — 마디 첫 긴 음 (꾸밈표·장식음이 붙은 음은 피한다 — 기호가 겹친다)
        first = items[notes[0]]
        first_has_grace = notes[0] > 0 and items[notes[0] - 1].get('grace')
        if stage in ('중급', '고급', '실전') and first['dur'] >= 12 \
                and not first.get('caesura') and not first.get('words') \
                and not first.get('mordent') and not first.get('mordent_low') \
                and not first.get('trill') and not first_has_grace \
                and not first.get('slur') and ra.random() < 0.14:
            first['words'] = 'c'
            self.features.add('격음표')
        # 3) sf — 그 마디에서 가장 높은 긴 음
        if stage in ('중급', '고급', '실전') and len(notes) >= 3:
            top = max(notes, key=lambda i: midi_of(*items[i]['pitch']))
            it = items[top]
            if it['dur'] >= 12 and not it.get('dyn_before') and ra.random() < 0.12:
                it['dyn_before'] = 'sf'
                self.features.add('sf')
        # 4) 혀치기 — 같은 음이 붙임줄 없이 연속할 때 (표4: 동일음 연속에만)
        if stage in ('고급', '실전'):
            for a, b in zip(notes, notes[1:]):
                ia, ib = items[a], items[b]
                if ia['pitch'] != ib['pitch'] or ia.get('tie'):
                    continue
                # 둘째 음 위에 붙이는 것이 원칙이고, 둘째 음이 슬러·붙임에 걸렸으면 첫 음 위에 둔다
                for tgt in (ib, ia):
                    if tgt.get('words') or tgt.get('slur') or tgt.get('gslur') \
                            or tgt.get('caesura') or tgt['dur'] > 12:
                        continue
                    if ra.random() < 0.5:
                        tgt['words'] = 'tounguing'
                        self.features.add('혀치기')
                    break
        # 5) 페르마타 — 느린 곡의 악구 끝 (곡 마지막 음은 조판에서 항상 붙는다)
        if not is_final and is_phrase_end and bpm <= 72 and last['dur'] >= 12 \
                and not last.get('fermata') and not last.get('caesura') and ra.random() < 0.30:
            last['fermata'] = True
            self.features.add('페르마타')

    # --- 모르덴트 ---------------------------------------------------------
    def set_mordent(self, items, it):
        """앞 음에서 내려온 자리는 아랫모르덴트, 올라온 자리는 윗모르덴트.
        앞 음이 없으면 윗모르덴트"""
        # 자기 위치는 값이 아니라 객체 정체성으로 찾는다. list.index() 는 값(==) 비교라
        # 마디 앞쪽에 같은 값의 음이 있으면 그 음을 자기 자리로 잡아 엉뚱한 앞음을 본다.
        pos = next((i for i, v in enumerate(items) if v is it), None)
        if pos is None:
            pos = len(items)
        prev = None
        for j in range(pos - 1, -1, -1):
            if items[j]['rest'] or items[j].get('grace'):
                continue
            prev = items[j]
            break
        if prev is not None and pitch_step(prev['pitch']) > pitch_step(it['pitch']):
            it['mordent_low'] = True
        else:
            it['mordent'] = True
        self.features.add('모르덴트')

    def add_slurs(self, items, lv, meter, groups=None):
        if self.cfg.get('no_slur'):
            return
        r = self.rng
        # 장식음이 앞에 붙은 음은 슬러 구간에서 뺀다 (장식음 슬러와 겹쳐 엉킨다)
        plain = [i for i, it in enumerate(items)
                 if not it['rest'] and not it.get('grace')
                 and not (i > 0 and items[i - 1].get('grace'))]
        if len(plain) < 3:
            return
        p = {'기초': 0.55, '중급': 0.65, '고급': 0.5}[lv]
        if r.random() > p:
            return
        # 슬러는 박의 첫 음에서만 시작한다.
        # 8분음표 빔(묶음)의 두 번째 음이나 약박 중간에서 시작하는 슬러는
        # 프레이즈의 시작을 잘못 읽게 만든다 (2026-11-27 지시).
        # 난수 소비는 예전과 똑같이 유지하고(같은 곡의 선율이 바뀌지 않도록),
        # 뽑힌 위치 이하에서 가장 가까운 박 첫 음으로 시작점을 옮긴다.
        starts, t = [], 0
        for it in items:
            if it.get('grace'):
                starts.append(None)
                continue
            starts.append(t)
            t += it['dur']
        beats = set(beat_bounds(meter, groups)[:-1])
        cands = [i for i in plain if starts[i] in beats and not beam_attaches_back(items, i)]
        pick = plain[r.randrange(1, len(plain) - 1)]
        choices = self.cfg.get('slur_len') or ([2, 2, 3, 3, 4] if lv != '기초' else [2, 2, 3])
        length = r.choice(choices)
        if not cands:
            return
        before = [i for i in cands if i <= pick]
        start_idx = before[-1] if before else cands[0]
        # 장식음 무리를 가로지르는 슬러는 만들지 않고, 쉼표를 가로지르는 슬러도 만들지 않는다.
        # (쉼표를 건너뛰고 앞뒤 음을 이으면 쉼표 위를 이음줄이 지나가 초견에 잘못 읽힌다.
        #  쉼표를 만나면 거기서 끊고, 그 앞의 인접한 음들끼리만 잇는다.)
        group = []
        for i in range(start_idx, len(items)):
            if items[i].get('grace'):
                break
            if items[i]['rest']:
                break
            group.append(i)
            if len(group) >= length:
                break
        if len(group) < 2:
            return
        items[group[0]]['slur'] = ['start']
        items[group[-1]]['slur'] = ['stop']
        # 장식음이 붙은 음이면 장식음에도 슬러 (number 2 는 쓰지 않고 생략)
        for i in group:
            if items[i].get('grace'):
                items[i]['slur'] = None


def apply_beams(items, meter, beat_groups=None):
    # 시간 계산 (장식음 제외)
    # (아래에서 빔 묶음 목록을 groups 라는 이름으로 모으므로, 박 묶음은 beat_groups 로 받는다)
    t = 0
    starts = []
    for it in items:
        if it.get('grace'):
            starts.append(None)
            continue
        starts.append(t)
        t += it['dur']
    bounds = beat_bounds(meter, beat_groups)
    total = t

    def bindex(t0):
        for i in range(len(bounds) - 1):
            if bounds[i] <= t0 < bounds[i + 1]:
                return i
        return len(bounds) - 2

    beamable = []
    for i, it in enumerate(items):
        if it.get('grace') or it['rest']:
            continue
        if it['ntype'] in ('eighth', '16th', '32nd'):
            beamable.append(i)

    def rest_between(a, b):
        for k in range(a + 1, b):
            it = items[k]
            if it['rest']:
                return True
        return False

    def dot_pair(a, b):
        """점8분음표 + 16분음표(또는 그 반대) 짝인가."""
        x, y = items[a], items[b]
        if x['ntype'] == 'eighth' and x.get('dot') and y['ntype'] == '16th':
            return True
        if x['ntype'] == '16th' and y['ntype'] == 'eighth' and y.get('dot'):
            return True
        return False

    groups = []
    cur = []
    for i in beamable:
        if not cur:
            cur = [i]
            continue
        prev = cur[-1]
        boundary = (bindex(starts[i]) != bindex(starts[prev])) or rest_between(prev, i)
        # 두 박에 걸친 5연음(q5)은 괄호와 빔이 같은 범위를 덮어야 한다 (grp)
        if items[i].get('tup') and items[i].get('tup') == items[prev].get('tup') \
                and items[i].get('grp') and items[i].get('tuplet') != 'start':
            boundary = False
        # 연음 무리가 새로 시작되면 빔도 새로 묶는다 (두 개의 5·6연음이 한 빔에 붙지 않게)
        if items[i].get('tuplet') == 'start':
            boundary = True
        if not boundary:
            cur.append(i)
            continue
        # 점8분 + 16분 짝은 박 경계를 넘어도 반드시 한 빔으로 묶는다.
        # (변형 묶음 마디는 그룹마다 완결된 세포만 쓰므로 그룹 경계를 넘기지 않는다.)
        if dot_pair(prev, i) and not beat_groups:
            cur.append(i)
            groups.append(cur)
            cur = []
            continue
        groups.append(cur)
        cur = [i]
    if cur:
        groups.append(cur)

    for g in groups:
        if len(g) < 2:
            continue
        for pos, i in enumerate(g):
            val = 'begin' if pos == 0 else ('end' if pos == len(g) - 1 else 'continue')
            items[i].setdefault('beams', []).append((1, val))
        # 2겹(16분)·3겹(32분) 빔은 그 깊이 이상의 음만 이어 묶는다
        for level, kinds in ((2, ('16th', '32nd')), (3, ('32nd',))):
            sub = [i for i in g if items[i]['ntype'] in kinds]
            runs = []
            cur = []
            for i in sub:
                if cur and i != cur[-1] + 1:
                    runs.append(cur)
                    cur = []
                cur.append(i)
            if cur:
                runs.append(cur)
            for run in runs:
                if len(run) == 1:
                    # 묶음의 첫 음이면 앞으로, 아니면 뒤로 향한 훅
                    hook = 'forward hook' if run[0] == g[0] else 'backward hook'
                    items[run[0]]['beams'].append((level, hook))
                else:
                    for pos, i in enumerate(run):
                        val = 'begin' if pos == 0 else ('end' if pos == len(run) - 1 else 'continue')
                        items[i]['beams'].append((level, val))


# ----------------------------------------------------------------------------
# 16분쉼표 리듬 다양화 (2026-12-04 승철 님 지시)
# ----------------------------------------------------------------------------
# "16분쉼표+16분음표+8분음표 패턴이 다 이렇게 똑같다. 여러 가지로 엮어야 된다."
#   (A) 16분쉼표 1 + 16분음표 1 + 8분음표 1 (한 박)
#         R s e · s R e · e R s · e s R   — 네 가지를 곡마다 돌려 쓴다
#   (B) 16분음표 네 개 (한 박)
#         두 번에 한 번, 한 자리를 16분쉼표로 바꾼다
#         R s s s · s R s s · s s R s · s s s R
# 마디를 다 만든 뒤(빔·슬러까지 끝난 뒤) 기보만 손보므로 선율과 난수 소비는
# 그대로다 — 같은 곡의 다른 마디는 예전과 한 음도 다르지 않다.
RESTVAR_ON = True
REST16_ORDERS = ('Rse', 'sRe', 'eRs', 'esR')   # 쉼표 자리 × 음표 차례
REST16_RUN_EVERY = 2                            # 16분 네 개 중 몇 번마다 쉼표를 넣나
REST16_GUARD = True                             # 뒤 음의 꾸밈표 '앞 음'은 건드리지 않는다


def _fix_slur_pairs(items):
    """리듬을 옮긴 뒤 슬러 짝을 바로잡는다.

    쉼표를 가로지르게 된 슬러, 짝이 없어진 start/stop 을 지운다.
    """
    open_i = None
    for i, it in enumerate(items):
        if it.get('grace'):
            continue
        sl = it.get('slur') or []
        if 'stop' in sl:
            if open_i is None:
                it['slur'] = [x for x in sl if x != 'stop'] or None
            else:
                if any(items[k]['rest'] for k in range(open_i + 1, i)):
                    items[open_i]['slur'] = [x for x in (items[open_i].get('slur') or [])
                                             if x != 'start'] or None
                    it['slur'] = [x for x in sl if x != 'stop'] or None
                open_i = None
        if 'start' in (it.get('slur') or []):
            if open_i is not None:            # 앞 start 에 stop 이 없었다
                items[open_i]['slur'] = [x for x in (items[open_i].get('slur') or [])
                                         if x != 'start'] or None
            open_i = i
    if open_i is not None:
        items[open_i]['slur'] = [x for x in (items[open_i].get('slur') or [])
                                 if x != 'start'] or None


def diversify_rest16(items, meter, groups, state):
    """한 박 안의 16분쉼표 리듬을 네 가지 꼴로 돌려 쓴다. 반환: 바꾼 박 수.

    state 는 곡 하나가 쓰는 이어지는 자리표 {'A': (A) 차례, 'B': (B) 쉼표 자리,
    'Bt': (B) 후보 수}. 곡마다 다른 자리에서 시작하도록 seed 로 어긋나게 둔다.
    """
    if not RESTVAR_ON:
        return 0
    bounds = beat_bounds(meter, groups)
    starts, t = [], 0
    for it in items:
        if it.get('grace'):
            starts.append(None)
            continue
        starts.append(t)
        t += it['dur']

    def beat_of(st):
        for b in range(len(bounds) - 1):
            if bounds[b] <= st < bounds[b + 1]:
                return b
        return len(bounds) - 2

    beats = {}
    for i, it in enumerate(items):
        if it.get('grace'):
            continue
        beats.setdefault(beat_of(starts[i]), []).append(i)
    plain = [i for i, it in enumerate(items) if not it.get('grace')]
    last_note = plain[-1]

    def moveable(i):
        """그 자리를 옮기거나 쉼표로 바꿔도 되는 음인가."""
        it = items[i]
        if it['rest'] or it.get('tup'):
            return False
        if i > 0 and items[i - 1].get('grace'):
            return False                     # 장식음이 붙은 음은 그대로 둔다
        if i == last_note:
            return False                     # 마디 끝 음(다음 마디 타이)은 그대로
        # 슬러는 옮겨도 된다 — 쉼표를 가로지르게 되면 아래에서 그 슬러만 지운다.
        if any(it.get(k) for k in ('tie', 'mordent', 'mordent_low', 'trill',
                                   'stacc', 'accent', 'tenuto', 'bow')):
            return False
        if REST16_GUARD:
            # 바로 뒤(쉼표는 건너뛰고) 음에 꾸밈표가 붙어 있으면, 이 음이 그 꾸밈표의
            # '앞 음'이라 지우면 모르덴트 방향이 어긋난다 → 건드리지 않는다.
            for j in range(i + 1, len(items)):
                nxt = items[j]
                if nxt.get('grace') or nxt['rest']:
                    continue
                if any(nxt.get(k) for k in ('mordent', 'mordent_low', 'trill')):
                    return False
                break
        return True

    def as_rest(it):
        out = dict(it)
        out.update(dur=3, ntype='16th', dot=False, rest=True, pitch=None)
        for k in ('beams', 'slur', 'gslur', 'tie', 'acc', 'stacc', 'accent',
                  'tenuto', 'mordent', 'mordent_low', 'trill', 'bow'):
            out.pop(k, None)
        return out

    changed = 0
    for b in sorted(beats):
        idxs = beats[b]
        # (A) 16분쉼표 + 16분음표 + 8분음표 — 쉼표 자리와 음표 차례를 돌린다
        if len(idxs) == 3:
            r16 = [i for i in idxs if items[i]['rest']
                   and items[i]['ntype'] == '16th' and not items[i]['dot']]
            s16 = [i for i in idxs if not items[i]['rest']
                   and items[i]['ntype'] == '16th' and not items[i]['dot']]
            e8 = [i for i in idxs if not items[i]['rest']
                  and items[i]['ntype'] == 'eighth' and not items[i]['dot']]
            if len(r16) == 1 and len(s16) == 1 and len(e8) == 1 \
                    and moveable(s16[0]) and moveable(e8[0]):
                want = REST16_ORDERS[state['A'] % 4]
                state['A'] = state['A'] + 1
                notes = [items[s16[0]], items[e8[0]]]      # 음높이 차례는 그대로
                seq = []
                for ch in want:
                    if ch == 'R':
                        seq.append(as_rest(items[r16[0]]))
                    else:
                        src = notes.pop(0)
                        out = dict(src)
                        out.update(dur=(6 if ch == 'e' else 3),
                                   ntype=('eighth' if ch == 'e' else '16th'))
                        out.pop('beams', None)
                        seq.append(out)
                for k, i in enumerate(idxs):
                    items[i] = seq[k]
                changed += 1
        # (B) 16분음표 네 개 — 두 번에 한 번, 한 자리를 16분쉼표로
        elif len(idxs) == 4 \
                and all(not items[i]['rest'] and items[i]['ntype'] == '16th'
                        and not items[i]['dot'] for i in idxs):
            state['Bt'] = state['Bt'] + 1
            if state['Bt'] % REST16_RUN_EVERY == 0:
                pos = state['B'] % 4
                target = None
                for off in range(4):
                    i = idxs[(pos + off) % 4]
                    if moveable(i):
                        target = i
                        break
                if target is not None:
                    state['B'] = state['B'] + 1
                    items[target] = as_rest(items[target])
                    changed += 1

    if changed:
        _fix_slur_pairs(items)
        for it in items:
            if not it.get('grace'):
                it.pop('beams', None)
        apply_beams(items, meter, groups)
        enforce_slur_starts(items, meter, groups)
    return changed


# ----------------------------------------------------------------------------
# 곡 구성
# ----------------------------------------------------------------------------
def cap_measure(items, cfg, mnum=0):
    """한 마디의 모든 음(장식음 포함)이 B♭3~F6 안에 있게 마지막으로 조인다.

    2026-12-06 승철 님 #492 "위에 F음까지야!" — 시퀀스 이동·옥타브 시퀀스가 음역을
    넘겨도 파6 위로 올라가지 않게 한다. 보통은 여기에 걸리지 않고, 걸리면 한 옥타브
    내려 악보를 깨지 않게 한다(걸린 횟수는 F6_CLAMPS 에 기록한다).
    """
    for it in items:
        if it['rest'] or 'pitch' not in it:
            continue
        step, octv, alter = it['pitch']
        m = midi_of(step, octv, alter)
        if LOW_MIDI <= m <= HIGH_MIDI:
            continue
        while m > HIGH_MIDI:
            octv -= 1
            m -= 12
        while m < LOW_MIDI:
            octv += 1
            m += 12
        it['pitch'] = (step, octv, alter)
        F6_CLAMPS.append((cfg.get('no'), mnum, step, octv, alter))


F6_CLAMPS = []


def line_spans(total, breaks_at):
    """줄 나눔 지점 -> [(첫 마디, 끝 마디), ...]"""
    starts = [1] + sorted(breaks_at)
    ends = sorted(breaks_at) + [total + 1]
    return [(s, e - 1) for s, e in zip(starts, ends)]


# ----------------------------------------------------------------------------
# 기둥 방향 · 슬러/이음줄 위치
# ----------------------------------------------------------------------------
# 기보법: 슬러와 이음줄은 기둥(꼬리)의 반대쪽, 즉 음표 머리 쪽에 그린다.
#   기둥이 위(stem up)  -> 슬러는 음표 머리 아래 (placement="below")
#   기둥이 아래(stem down) -> 슬러는 음표 머리 위  (placement="above")
MIDDLE_MIDI = midi_of('B', 4, 0)          # 오선 가운데 줄 B4
DIA = {'C': 0, 'D': 1, 'E': 2, 'F': 3, 'G': 4, 'A': 5, 'B': 6}
MIDDLE_STEP = 4 * 7 + DIA['B']            # 가운데 줄(B4)의 계이름 자리


def pitch_step(p):
    """오선 위 자리(계이름+옥타브). 임시표는 기둥 방향에 영향을 주지 않는다."""
    return p[1] * 7 + DIA[p[0]]


def pitch_midi(p):
    return midi_of(p[0], p[1], p[2])


def measure_stem_dirs(items):
    """마디 안 음표마다 기둥 방향 'up'/'down'.

    Verovio 는 한 음표는 가운데 줄(B4)보다 높으면 기둥을 아래로, 낮으면 위로 세우고,
    빔으로 묶인 무리는 가운데 줄에서 가장 먼 음표의 방향을 따른다.
    """
    dirs = {}
    group = []

    def close():
        if not group:
            return
        far = max(group, key=lambda i: (abs(pitch_step(items[i]['pitch']) - MIDDLE_STEP),
                                        pitch_step(items[i]['pitch'])))
        d = 'up' if pitch_step(items[far]['pitch']) < MIDDLE_STEP else 'down'
        for i in group:
            dirs[i] = d
        group.clear()

    for i, it in enumerate(items):
        if it.get('grace') or it['rest']:
            close()
            continue
        tags = [v for n, v in (it.get('beams') or []) if n == 1]
        if 'begin' in tags:
            close()                      # 앞 묶음을 닫고 새 빔 묶음 시작
            group.append(i)
        elif 'end' in tags:
            group.append(i)
            close()
        elif 'continue' in tags:
            group.append(i)
        else:
            close()
            dirs[i] = 'up' if pitch_step(it['pitch']) < MIDDLE_STEP else 'down'
    close()
    return dirs


def slur_placement(stem_dirs):
    """슬러 구간 기둥의 다수 방향 반대쪽. 같으면 첫 음 방향을 따른다."""
    ups = sum(1 for d in stem_dirs if d == 'up')
    downs = sum(1 for d in stem_dirs if d == 'down')
    return 'below' if ups >= downs else 'above'


def compute_slur_placements(measures, dirs):
    """마디별 items 에서 슬러(number 1: 곡 슬러, 2: 장식음 슬러)의
    시작·끝 음 위치(placement)를 정한다."""
    place = {}
    for mx in measures:
        mnum, items = mx['number'], mx['items']
        # 1) 곡 슬러 — 한 마디 안에서 시작해 끝난다
        i = 0
        while i < len(items):
            sl = items[i].get('slur') or []
            if 'start' in sl:
                j = i + 1
                notes = [i]
                while j < len(items):
                    notes.append(j)
                    if 'stop' in (items[j].get('slur') or []):
                        break
                    j += 1
                ds = [dirs[(mnum, k)] for k in notes if (mnum, k) in dirs]
                if ds:
                    p = slur_placement(ds)
                    place[(mnum, notes[0])] = p
                    place[(mnum, notes[-1])] = p
                i = j
            i += 1
        # 2) 장식음 슬러 — 장식음 무리 + 뒤따르는 기준음
        prev_grace = False
        for i, it in enumerate(items):
            if it.get('grace'):
                if not prev_grace:
                    j = i
                    while j < len(items) and items[j].get('grace'):
                        j += 1
                    d = dirs.get((mnum, j))
                    if d:
                        p = 'below' if d == 'up' else 'above'
                        place[(mnum, i)] = p          # 슬러 시작 (첫 장식음)
                        place.setdefault((mnum, j), p)  # 슬러 끝 (기준음)
                prev_grace = True
                continue
            prev_grace = False
    return place


def grouping_plan(cfg):
    """곡마다 마디별 박 묶음 {마디번호: (8분음표 개수, ...)}.

    001~100 은 아무것도 돌려주지 않아 기본 묶음(5/8=3+2 · 7/8=3+2+2 ·
    12/8=3+3+3+3)만 쓴다. 101~200 은 구간을 4마디 프레이즈로 나누어 프레이즈
    첫머리에서 묶음이 바뀌게 한다(박 묶음이 마디 중간에서 바뀌면 엇갈려 읽힌다).

      - 중급 후반(101~150): 사이클의 마지막 프레이즈만 변형
      - 고급(151~200): 첫 프레이즈 다음부터 사이클마다 한 번씩 변형
      - 변형은 곡·구간마다 차례를 돌려 쓰므로 책 전체에 모든 묶음이 고루 나온다
    """
    plan = {}
    pid = cfg.get('gid') or cfg['no']      # 번호를 옮겨도 원래 곡의 묶음이 유지된다
    if pid < 101:
        return plan
    lv = cfg['level']
    seen = {}                    # 박자별 변형 프레이즈 수 (곡 전체에서 차례로 돌린다)
    for si, (count, meter) in enumerate(cfg['sections']):
        variants = VARIANT_GROUPS.get(meter) or []
        if not variants:
            continue
        step = VAR_PHRASE_STEP.get((lv, meter), 2)
        start = mnum_of_section(cfg, si)
        for ph in range((count + 3) // 4):
            if lv == '중급':
                use_var = (ph % step == step - 1)
            else:
                use_var = (ph % step == 1)
            if not use_var:
                continue
            # 곡 번호와 그 박자의 변형 순번으로 묶음을 고른다 → 책 전체에 고루 퍼진다
            k = seen.get(meter, 0)
            seen[meter] = k + 1
            g = variants[(pid + k) % len(variants)]
            for m in range(ph * 4, min(count, ph * 4 + 4)):
                plan[start + m] = g
    return plan


# 변형 박 묶음을 넣는 프레이즈 간격 (레벨, 박자) → 4마디 프레이즈 몇 개마다 한 번
VAR_PHRASE_STEP = {
    ('중급', (5, 8)): 3, ('중급', (7, 8)): 3, ('중급', (12, 8)): 3,
    ('고급', (5, 8)): 2, ('고급', (7, 8)): 2, ('고급', (12, 8)): 3,
}


def mnum_of_section(cfg, si):
    """구간 번호 -> 그 구간 첫 마디 번호."""
    return sum(c for c, _m in cfg['sections'][:si]) + 1


# ----------------------------------------------------------------------------
# 역취 구간 계획 (2026-12-02 승철 님 지시)
# ----------------------------------------------------------------------------
# "시·도·레·미(E♭)까지가 역취인데 자주 등장하지도 않고, 역취 없는데 역취라는
#  이야기가 많네. 사용빈도 늘려서 전면수정해줘."
#
# 역취를 꼭짓점 한 음(peak)으로만 지나가면 악보에 '역취'라고 적혀 있어도 연주자는
# 역취를 익히지 못한다. 그래서 4마디 프레이즈 하나를 통째로 역취 음역
# (YEOK_LO~YEOK_WALK = B♭5~E6)에 올려, 그 안에서 선율이 시·도·레·미♭을 실제로
# 오가게 한다. 프레이즈 앞 마디는 한 단계 올라가는 다리(approach)로 둔다.
#
#   초급 1~50 (기초)  : 역취 입구(B♭5~C6)로 부드럽게 오르는 한 구간, 3마디만
#                        — 2026-12-05 승철 님: "전 구간 역취 연습"(계단식 난이도는 그대로)
#   초급 51~120       : 프레이즈 2개 (앞·뒤)
#   중급 121~340      : 프레이즈 2개 (앞·뒤)
#   고급 341~460      : 프레이즈 2~3개 (앞·가운데·뒤)
YEOK_PHRASES = {'초급': (2, 2), '중급': (2, 2), '고급': (2, 3)}
YEOK_APPROACH_LO = 76          # 다리 마디의 아래쪽 (E5)


def tier_high_ok(cfg):
    """역취 구간에서 시(B♮5)를 반음 올려 찍어도 되는 난이도인가.

    초급(기초·초급 후반)은 조표 그대로의 음만 쓰고, 중급·고급에서만 임시표로
    시를 지나간다. 초급은 그래서 시를 B♭5(그 조의 시)로 만난다.
    """
    if cfg.get('yeok_natural'):
        return True
    return cfg.get('tier', cfg['level']) in ('중급', '고급')


def _yeok_plan(cfg, total):
    """(계획, 고른 프레이즈 목록, 프레이즈 길이) — 역취 프레이즈 계획의 본체.

    피하는 자리: 곡의 마지막 마디, 조가 바뀌는 마디, peak/low 로 저취·꼭짓점을
    찍는 마디(그 마디는 지정한 음높이를 실제로 지나야 한다), 한 옥타브 위
    시퀀스를 이미 쓰는 마디(그 자체가 역취 시퀀스다).
    """
    if cfg.get('no_yeok'):
        return {}, [], 0
    tier = cfg.get('tier', cfg['level'])
    basic = cfg['level'] == '기초'
    lo, hi = cfg.get('midi_range', (LOW_MIDI, HIGH_MIDI))
    top = cfg.get('yeok_top') or hi
    if top < YEOK_LO:                  # 역취에 닿지 않는 곡
        return {}, [], 0
    nphrases = total // 4
    if nphrases < 4:
        return {}, [], 0
    if basic:
        # 2026-12-06 승철 님 #495 — 역취를 초급 앞 단계(21번~)로 앞당긴다.
        # 곡별 cfg(yeok_phrases)가 있으면 그 값을 쓴다.
        rmin, rmax = cfg.get('yeok_phrases') or (1, 1)
    else:
        rmin, rmax = cfg.get('yeok_phrases') or YEOK_PHRASES.get(tier, (2, 2))
    rng = random.Random(cfg.get('seed', 1) * 97 + 31)
    want = rng.randint(rmin, rmax)
    # 들어갈 수 없는 프레이즈
    banned = {0, nphrases - 1}
    for m in list(cfg.get('peak') or ()) + list(cfg.get('low') or ()):
        banned.add((m - 1) // 4)
    for start in (cfg.get('octave_seq') or ()):
        p = (start - 1) // 4
        banned.update({p, p + 1})
    key_changes = cfg.get('key_changes') or {}
    for m in key_changes:
        banned.add((m - 1) // 4)
    cands = [p for p in range(1, nphrases - 1) if p not in banned]
    if len(cands) < want:
        want = len(cands)
    if not cands:
        return {}, [], 0
    # 프레이즈 배치 — 역취가 곡 뒤쪽에만 몰리지 않게 앞 절반에도 한 구간을 둔다.
    # (2026-12-05 — 예전에는 뒤쪽 45% 안에서만 골라 역취 음의 73%가 뒤 절반에 쌓였다.)
    # 한 구간뿐인 곡(초급 1~50·모의고사 입문)은 곡 가운데에서 뒤쪽 사이에 둔다.
    mid = max(1, int(round(nphrases * 0.5)))
    late = [p for p in cands if p >= mid]
    floor_p = max(1, int(round(nphrases * (cfg.get('yeok_floor') or (0.3 if basic else 0.25)))))
    early = [p for p in cands if p < mid and p >= floor_p]
    picks = []

    def take(pool):
        pool = [q for q in pool if all(abs(q - p) >= 2 for p in picks)]
        if not pool:
            return False
        picks.append(rng.choice(pool))
        return True

    if want == 1:
        take([p for p in cands if p >= floor_p] or cands)
    else:
        take(early)                    # 앞 절반에서 하나
        while len(picks) < want:
            if not take(late) and not take(cands):
                break
    if not picks:
        return {}, [], 0
    plan = {}
    # 한 구간만 올리는 곡은 5마디로 두어, 음이 성긴 3/4·2/4 곡에서도
    # 역취 음이 8개 아래로 떨어지지 않게 한다. (초급 1~50은 3마디만 — 소량)
    if basic:
        run = cfg.get('yeok_run') or 3
    else:
        run = 5 if len(picks) == 1 else 4
    for p in picks:
        for m in range(p * 4 + 1, min(total - 1, p * 4 + run) + 1):
            plan[m] = 'high'
        if p * 4 >= 1 and (p * 4) not in plan:     # 올라가는 다리 한 마디
            plan[p * 4] = 'approach'
    return plan, picks, run


def yeokchwi_plan(cfg, total):
    """{마디번호: 'high'|'approach'} — 역취 프레이즈 계획."""
    return _yeok_plan(cfg, total)[0]


def yeok_plan(cfg, total):
    """({마디번호: 'high'|'approach'}, {꼭짓점 마디}) — 역취 프레이즈 계획과 파6 꼭짓점 자리.

    2026-12-05 — 역취 상한을 파6(F6)까지 열면서, 파6이 장식음이 아니라 메인음으로
    한 번은 또렷이 나오게 한다. 프레이즈마다 한 마디를 꼭짓점으로 정하고, 그 마디에서
    선율이 이미 파6 근처(도6~미6)를 지나가는 자리를 골라 파6으로 올린다(place_crest).
    꼭짓점은 곡의 뒤쪽 프레이즈에 둔다 — 중급은 마지막 한 프레이즈, 고급은 마지막 두 프레이즈.
    """
    plan, picks, run = _yeok_plan(cfg, total)
    # 2026-12-05 승철 님 지시로 꼭짓점 횟수 제한을 풀었다 — 이제 역취 프레이즈의 선율이
    # 파6까지 자연스럽게 오르내리므로(YEOK_WALK=88), 프레이즈마다 한 번 찍던 꼭짓점은 두지 않는다.
    return plan, set()


# ----------------------------------------------------------------------------
# 연음(tuplet) 시가 감사 — 대금으로 칠 수 없는 빠른 잇단음표를 걷어낸다
# ----------------------------------------------------------------------------
# 2026-12-02: 5·6·7연음·32분 5·6연음이 한 박에 몰리고 템포까지 빠르면 음 하나가
# 46~100ms가 되어 대금 단관으로는 소리를 나눌 수 없다(승철 님 지적).
# 기준: 연음 안의 음 하나가 110ms보다 짧으면서, 그 마디 16분음표(3단위)보다도
# 짧은 음일 때만 고친다. 110ms = 16분음표를 ♩=136 으로 치는 속도로, 이보다 짧으면
# 초견 교본에 둘 수 없는 기교가 된다. 6/8·12/8 한 박을 5로 나는 `p5c`(3.6단위)는
# 같은 마디 16분음표보다 느리므로 그대로 둔다 (자진모리 5연음).
TUPLET_MIN_MS = 110.0
TUPLET_MIN_UNITS = 3.0
COMPOUND_METERS = ((6, 8), (9, 8), (12, 8))

# 고친 마디 기록 {(곡번호, 마디): dict(old=, new=)} — 보고·검사용
TUPLET_REPAIRS = {}


def qpm_of(level_meter, bpm):
    """그 마디의 4분음표 분당 속도 (6/8·9/8·12/8 은 템포가 점4분 기준)."""
    return bpm * (1.5 if level_meter in COMPOUND_METERS else 1.0)


def tuplet_note_ms(dur, meter, bpm):
    """연음 안의 음 하나가 실제로 차지하는 시간(ms). 1/12쿼터 = 5/qpm 초."""
    return float(dur) * 5.0 / qpm_of(meter, bpm) * 1000.0


def fast_tuplet_tokens(txt, meter, bpm, min_ms=TUPLET_MIN_MS):
    """이 리듬 패턴에서 너무 빨라 칠 수 없는 연음 음 [(토큰, ms)] 을 돌려준다."""
    out = []
    items, _ = expand(txt)
    for tok, it in zip(tokens(txt), items):
        if not it['tup']:
            continue
        if float(it['dur']) >= TUPLET_MIN_UNITS:
            continue                     # 16분음표보다 긴 값이면 그 마디에서 무리없다
        ms = tuplet_note_ms(it['dur'], meter, bpm)
        if ms < min_ms:
            out.append((tok, round(ms)))
    return out


def pattern_candidates(meter, groups=None):
    """그 마디에 쓸 수 있는 리듬 패턴 후보 (박 묶음·변형 묶음 포함)."""
    if groups:
        pool = [p[0] for p in group_pool(meter, tuple(groups))]
        pool.append(cadence_for(meter, groups))
    else:
        pool = [p[0] for p in POOLS[meter]]
        if meter in TUPLET_POOLS:
            pool += [p[0] for p in TUPLET_POOLS[meter]]
    seen, out = set(), []
    for p in pool:
        if p in seen:
            continue
        seen.add(p)
        out.append(p)
    return out


def sanitize_fast_tuplets(plans, cfg, gplan):
    """마디별 리듬 계획에서 칠 수 없게 빠른 연음이 있는 마디만 연주 가능한 패턴으로 바꾼다.

    다른 마디의 리듬은 그대로 둔다(시퀀스로 복사한 마디는 원래 마디를 따라간다).
    같은 곡을 두 번 지어도 같은 결과가 나오도록 마디마다 고정 시드로만 고른다.
    """
    tempos = cfg.get('tempos') or {1: 80}
    keys = sorted(tempos)

    def bpm_at(mnum):
        cur = tempos[keys[0]]
        for k in keys:
            if k <= mnum:
                cur = tempos[k]
        return cur

    for i, pl in enumerate(plans):
        src = pl.get('seq_of')
        if src is not None and 0 <= src < i:
            pl['pat'] = plans[src]['pat']       # 시퀀스 마디는 원래 마디의 리듬을 그대로
        mnum, meter = pl['mnum'], pl['meter']
        bpm = bpm_at(mnum)
        if not fast_tuplet_tokens(pl['pat'], meter, bpm):
            continue
        groups = gplan.get(mnum)
        cands = [p for p in pattern_candidates(meter, groups)
                 if not fast_tuplet_tokens(p, meter, bpm)]
        if not cands:
            continue
        had_tuplet = any(it['tup'] for it in expand(pl['pat'])[0])
        keep_tuplet = [p for p in cands if any(it['tup'] for it in expand(p)[0])]
        pool = (keep_tuplet or cands) if had_tuplet else cands
        rr = random.Random(cfg['seed'] * 131 + mnum * 17 + 7)
        pick = rr.choice(pool)
        TUPLET_REPAIRS[(cfg['no'], mnum)] = dict(old=pl['pat'], new=pick,
                                                 meter=METER_LABEL[meter], bpm=bpm)
        pl['pat'] = pick
    return plans


def build_piece(cfg, per_system=MEASURES_PER_SYSTEM, breaks_at=None):
    """곡 하나의 MusicXML. 슬러·이음줄 위치를 정하려고 같은 곡을 두 번 만든다
    (난수 시드가 같아 두 번의 음표가 완전히 같다)."""
    _xml, _b, mxs = _build_piece(cfg, per_system, breaks_at, None)
    dirs = {}
    for mx in mxs:
        for i, d in measure_stem_dirs(mx['items']).items():
            dirs[(mx['number'], i)] = d
    places = compute_slur_placements(mxs, dirs)
    return _build_piece(cfg, per_system, breaks_at, places)


def _build_piece(cfg, per_system, breaks_at, slur_place):
    b = PieceBuilder(cfg)
    sections = cfg['sections']            # [(마디수, meter), ...]
    total = sum(s[0] for s in sections)
    if breaks_at is None:
        breaks_at = tuple(range(1 + per_system, total, per_system)) if per_system else ()
    spans = line_spans(total, breaks_at)
    line_of = {}
    for li, (s, e) in enumerate(spans):
        for m in range(s, e + 1):
            line_of[m] = (li, m - s, e)

    key_changes = cfg.get('key_changes', {})   # {마디번호: key}
    tempos = cfg.get('tempos', {1: 80})
    dyn_plan = cfg.get('dynamics', {})
    measure_xmls = []
    meta_meters = []

    # 1) 마디별 리듬 패턴을 먼저 정한다 (타이 여부를 다음 마디로 판단하기 위해)
    gplan = grouping_plan(cfg)             # 변형 박 묶음을 쓰는 마디 {마디번호: 묶음}
    yplan = yeokchwi_plan(cfg, total)      # 역취 프레이즈 {마디: 'high'|'approach'}
    plans = []
    _n = 0
    for _si, (_count, _meter) in enumerate(sections):
        for _k in range(_count):
            _n += 1
            _prefs = b.tags_for(cfg['level'], _k % 8)
            _pat = b.pick_pattern(_meter, _prefs, cadence=(_n == total),
                                  groups=gplan.get(_n))
            plans.append(dict(mnum=_n, meter=_meter, pat=_pat, k=_k, si=_si))

    # --- 시퀀스(모방) 계획 -------------------------------------------------
    # 같은 4마디 프레이즈 안에서 둘째 마디가 첫 마디의 윤곽을 1~3도 옮겨 잇는다.
    # (리듬도 같게 복사해서 음 수가 맞아야 한다.) 조표·박자가 바뀌는 마디,
    # 곡의 마지막 마디, 프레이즈 끝 마디는 피한다.
    def _can_copy(a, c):
        if plans[a]['meter'] != plans[c]['meter']:
            return False
        # 박 묶음(5/8 2+3 · 7/8 2+3+2 …)이 다르면 리듬을 그대로 쓸 수 없다
        if gplan.get(plans[a]['mnum']) != gplan.get(plans[c]['mnum']):
            return False
        if plans[c]['mnum'] in key_changes or plans[c]['mnum'] == total:
            return False
        if plans[a]['mnum'] == total:
            return False
        return True

    seq_prob = cfg.get('seq')
    if seq_prob:
        rr = random.Random(cfg['seed'] * 7919 + 13)
        for ph_start in range(0, total - 3, 4):
            i0, i1 = ph_start, ph_start + 1
            if _can_copy(i0, i1) and rr.random() < seq_prob:
                shift = rr.choice([1, 1, 2, -1, -1, -2, 3, -3])
                plans[i1]['pat'] = plans[i0]['pat']
                plans[i1]['seq_of'] = i0
                plans[i1]['seq_shift'] = shift
            if _can_copy(ph_start + 2, ph_start + 3) and rr.random() < seq_prob * 0.6:
                shift = rr.choice([1, 1, 2, -1, -1, -2])
                plans[ph_start + 3]['pat'] = plans[ph_start + 2]['pat']
                plans[ph_start + 3]['seq_of'] = ph_start + 2
                plans[ph_start + 3]['seq_shift'] = shift

    # 한 옥타브 위 역취 시퀀스: 지정한 마디부터 앞 두 마디를 그대로 한 옥타브 위로
    for start in (cfg.get('octave_seq') or ()):
        for k in range(2):
            a, c = start - 1 + k, start + 1 + k      # a: 원래 마디 index, c: 옮겨 놓을 마디
            if not (0 <= a < len(plans) and 0 <= c < len(plans)):
                continue
            if not _can_copy(a, c):
                continue
            plans[c]['pat'] = plans[a]['pat']
            plans[c]['seq_of'] = a
            plans[c]['seq_shift'] = 7 if cfg.get('octave_dir', 1) > 0 else -7

    # 대금으로 칠 수 없게 빠른 연음만 걷어낸다 (그 마디의 리듬만 바뀌다)
    sanitize_fast_tuplets(plans, cfg, gplan)

    for _idx, _pl in enumerate(plans):
            mnum = _pl['mnum']; meter = _pl['meter']; pat = _pl['pat']
            k = _pl['k']; si = _pl['si']
            groups = gplan.get(mnum)          # 변형 박 묶음 마디만 값이 있다
            is_phrase_end = (line_of[mnum][2] == mnum)
            is_final = (mnum == total)
            if mnum in key_changes:
                # 이 마디부터 새 조표로 표기하고, 선율도 새 조의 임시표로 적는다
                b.set_key(key_changes[mnum])
            # --- 역취 구간: 이 마디를 역취 음역 창에 올린다 ---
            zone = yplan.get(mnum)
            if _pl.get('seq_shift') in (7, -7):
                zone = None                # 한 옥타브 시퀀스 자체가 역취다
            if mnum in (cfg.get('peak') or {}) or mnum in (cfg.get('low') or {}):
                zone = None                # 지정한 꼭짓점·저취를 그대로 지나가게 둔다
            _ycap = cfg.get('yeok_top') or cfg['midi_range'][1]
            if zone == 'high':
                b.mel.set_window(YEOK_LO - 2, YEOK_WALK,
                                 (YEOK_LO + YEOK_HI) / 2.0 + 0.5, cap=_ycap)
                if cfg['level'] == '기초':
                    # 초급 1~50 — 역취 입구(B♭5~)에서 몇 계이름 위까지 순차로만 머물게 한다.
                    # 2026-12-06: 21번부터 역취를 앞당기며 곡별로 창을 넓힌다(cfg['yeok_span']).
                    _span = cfg.get('yeok_span', 2)
                    b.mel.hi = min(b.mel.hi, YEOK_LO + _span)
                    b.mel.lo = max(b.mel.lo, YEOK_LO - 2)
                    b.mel.center = b.mel.dpos_near(float(min(b.mel.hi, YEOK_LO + 1)))
            elif zone == 'approach':
                b.mel.set_window(YEOK_APPROACH_LO, max(YEOK_HI, min(_ycap, YEOK_WALK) - 1),
                                 (YEOK_APPROACH_LO + YEOK_HI) / 2.0, cap=_ycap)
            else:
                b.mel.reset_window()
            b.zone = zone              # 이 마디의 역취 구간 (파6 승격 허용 판단에 쓴다)
            b.in_yeok = (zone == 'high' and tier_high_ok(cfg))
            if mnum % 4 == 1 and mnum > 1:
                b.mel.phrase_start(near=bool(cfg.get('phrase_near')))
            if mnum in (cfg.get('peak') or {}):
                b.mel.dpos = b.mel.dpos_near(cfg['peak'][mnum])
                b.mel.last_dir = -1
            if mnum in (cfg.get('low') or {}):
                b.mel.dpos = b.mel.dpos_near(cfg['low'][mnum])
                b.mel.last_dir = 1
            seq = None
            if _pl.get('seq_of') is not None:
                src_items = measure_xmls[_pl['seq_of']]['items']
                src = []
                for it in src_items:
                    if it['rest'] or it.get('grace'):
                        continue
                    if 'dpos' in it:
                        src.append(it['dpos'])
                    elif 'pitch' in it:
                        src.append(b.mel.dpos_of(it['pitch']))
                shift = _pl['seq_shift']
                chosen = None
                if src:
                    # 시퀀스는 윤곽을 그대로 두는 것이 생명이다. 음 하나라도 연습 음역을
                    # 벗어나면 그 음만 옥타브를 바꾸지 말고, 무리 전체를 같은 폭으로
                    # 옮겨 음역 안에 넣는다. 어떤 폭으로도 안 들어가면 시퀀스를 포기한다.
                    lo, hi = b.mel.lo, b.mel.hi

                    def fits(sh):
                        return all(lo <= b.mel.midi(d + sh) <= hi for d in src)

                    if abs(shift) == 7:
                        cands = [shift, -shift]          # 한 옥타브 위 → 안 되면 아래
                    else:
                        cands = [shift, shift + 7, shift - 7, shift + 14, shift - 14]
                    chosen = next((c for c in cands if fits(c)), None)
                if chosen is not None:
                    seq = dict(src=src, shift=chosen)
            tie_ok_next = False
            if _idx + 1 < len(plans):
                _nxt, _ = expand(plans[_idx + 1]['pat'])
                tie_ok_next = len(_nxt) > 0 and not _nxt[0]['rest']
                if plans[_idx + 1]['mnum'] in key_changes:
                    tie_ok_next = False      # 조표가 바뀌는 마디로는 타이를 넘기지 않는다
            # 초급 1~50 의 역취 구간은 순차 진행(1~2도)만 — 소량·부드럽게
            _mi_save = b.mel.max_interval
            if zone == 'high' and cfg['level'] == '기초':
                b.mel.max_interval = cfg.get('yeok_max_interval', 2)
            items = b.make_measure(meter, pat, mnum, is_phrase_end, is_final,
                                   tie_ok_next=tie_ok_next, groups=groups, seq=seq)
            b.mel.max_interval = _mi_save
            cap_measure(items, cfg, mnum)

            # --- 방향 요소 ---
            dirs = []
            if mnum in tempos:
                unit = 'dotted-quarter' if meter in ((6, 8), (9, 8), (12, 8)) else 'quarter'
                dirs.append(tempo_xml(unit, tempos[mnum]))
                b.last_dyn = None
            # 곡별 표기 말(accel. · rit. 등) — cfg['words'] 가 있는 곡만 (기존 곡은 그대로)
            for _w in (cfg.get('words') or {}).get(mnum, []):
                dirs.append(words_below(_w))
            if mnum in dyn_plan:
                dirs.append(dyn(dyn_plan[mnum]))
                b.last_dyn = dyn_plan[mnum]
            elif si > 0 and k == 0:
                d = {'기초': 'mf', '중급': 'mp', '고급': 'p'}[cfg['level']]
                dirs.append(dyn(d))
                b.last_dyn = d
            # 고급: subito p (프레이즈 안에서 짧게)
            pos = line_of[mnum][1]                        # 줄 안에서의 위치
            phrase = line_of[mnum][0]
            line_end = line_of[mnum][2]
            if cfg['level'] == '고급' and mnum in cfg.get('subito', []):
                dirs.append(words_below('subito p'))
                if not b.wedge_open and line_end > mnum:
                    dirs.append(wedge('crescendo'))
                    b.wedge_open = True
                    b.wedge_at = mnum
                    # 줄을 넘지 않게: 세 마디 뒤 또는 이 줄 끝에서 닫는다
                    b.wedge_end = min(mnum + 2, line_end)
                b.features.add('subito p')
            if mnum in (cfg.get('sf') or ()):
                dirs.append(dyn('sf'))
                b.last_dyn = 'sf'
                b.features.add('sf')
            # 크레셴도: 홀수 번째 프레이즈 둘째 마디에서 시작해 세 마디 뒤에 닫는다
            # (줄을 넘지 않게 해서 긴 직선 모양의 헤어핀이 생기지 않도록)
            elif (cfg['level'] != '기초' and phrase % 2 == 1 and pos == 1
                  and not b.wedge_open and not is_final):
                dirs.append(wedge('crescendo'))
                b.wedge_open = True
                b.wedge_at = mnum
                b.wedge_end = min(mnum + 2, line_end)
            if b.wedge_open and mnum >= b.wedge_end and mnum > b.wedge_at:
                dirs.append(wedge('stop'))
                b.wedge_open = False
            # 곡 마지막
            if is_final:
                dirs.append(dyn('p'))
                if b.wedge_open:
                    dirs.append(wedge('stop'))
                    b.wedge_open = False

            # --- 장식음 슬러 정리: 각 grace 무리 뒤 첫 음에 stop 부여 ---
            for i, it in enumerate(items):
                if it.get('grace') and i > 0 and not items[i - 1].get('grace'):
                    for j in range(i + 1, len(items)):
                        if items[j].get('grace'):
                            continue
                        if not items[j]['rest']:
                            cur = list(items[j].get('gslur') or [])
                            if 'stop' not in cur:
                                cur.append('stop')
                            items[j]['gslur'] = cur
                        break
            # --- 노트 XML ---
            body = []
            prev_grace = False
            sdirs = measure_stem_dirs(items)
            sp = slur_place or {}
            # 9연음처럼 한 음의 시가가 XML divisions(840)로 나누어떨어지지 않을 때
            # (4/3단위 × 70 = 93.33) 마디 합이 몇 단위 모자라는 것을 마지막 음에 채운다.
            # 악보 표기·재생(타임라인)은 원래 시가를 그대로 쓰고, XML duration 합만 맞춘다.
            _non = [i for i, it in enumerate(items) if not it.get('grace')]
            _exact = sum(items[i]['dur'] for i in _non)
            _round = sum(int(round(items[i]['dur'] * XT)) for i in _non)
            _fix = int(round(_exact * XT)) - _round
            _last = _non[-1] if _non else None
            for _i, it in enumerate(items):
                if it.get('grace'):
                    gsl = None if prev_grace else [('start', 2, sp.get((mnum, _i)))]
                    body.append(note_xml(it['pitch'], 0, it['ntype'], beams=it.get('beams'),
                                         grace=True, grace_slash=it.get('grace_slash', True),
                                         slurs=gsl, acc=it.get('acc')))
                    prev_grace = True
                elif it['rest']:
                    prev_grace = False
                    body.append(note_xml(None, it['dur'], it['ntype'], dot=it['dot'],
                                         rest=True, beams=it.get('beams'),
                                         dur_add=(_fix if _i == _last else 0)))
                else:
                    prev_grace = False
                    sl = [(t, 1, sp.get((mnum, _i))) for t in (it.get('slur') or [])] + \
                         [(t, 2, sp.get((mnum, _i))) for t in (it.get('gslur') or [])]
                    tp = 'below' if sdirs.get(_i) == 'up' else 'above'
                    if it.get('words'):
                        body.append(words_above(it['words']))
                    if it.get('dyn_before'):
                        body.append(dyn_before(it['dyn_before']))
                    body.append(note_xml(it['pitch'], it['dur'], it['ntype'], dot=it['dot'],
                                         beams=it.get('beams'),
                                         slurs=sl or None, ties=it.get('tie'), tie_place=tp, place=tp,
                                         acc=it.get('acc'), mordent=it.get('mordent', False),
                                         mordent_low=it.get('mordent_low', False),
                                         trill=it.get('trill', False), stacc=it.get('stacc', False),
                                         accent=it.get('accent', False), tenuto=it.get('tenuto', False),
                                         tuplet=it.get('tuplet'),
                                         fermata=(is_final and it is items[-1]) or it.get('fermata', False),
                                         caesura=it.get('caesura', False),
                                         bow=it.get('bow'), tup_ratio=it.get('tup'),
                                         dur_add=(_fix if _i == _last else 0),
                                         stem=(sdirs.get(_i) if cfg.get('stem_fix') else None)))

            # --- attributes / barline ---
            attrs = ''
            if mnum == 1:
                attrs = (f"      <attributes>\n        <divisions>{DIV_XML}</divisions>\n"
                         f"        <key><fifths>{b.base_fifths}</fifths></key>\n"
                         f"        <time><beats>{meter[0]}</beats><beat-type>{meter[1]}</beat-type></time>\n"
                         f"        <clef><sign>G</sign><line>2</line></clef>\n      </attributes>")
            else:
                parts = []
                if mnum in key_changes:
                    parts.append(f"        <key><fifths>{KEY_FIFTHS[key_changes[mnum]]}</fifths></key>")
                if meter != measure_xmls[-1]['meter']:
                    parts.append(f"        <time><beats>{meter[0]}</beats><beat-type>{meter[1]}</beat-type></time>")
                if parts:
                    attrs = "      <attributes>\n" + "\n".join(parts) + "\n      </attributes>"

            if breaks_at is None:
                sys_break = ('      <print new-system="yes"/>'
                             if (per_system and mnum % per_system == 1 and mnum > 1) else "")
            else:
                sys_break = '      <print new-system="yes"/>' if mnum in breaks_at else ""
            barline = ''
            if mnum == total:
                barline = '      <barline location="right"><bar-style>light-heavy</bar-style></barline>'
            elif (mnum + 1) in key_changes or (mnum < total and meter != sections_meter(sections, mnum + 1)):
                barline = '      <barline location="right"><bar-style>light-light</bar-style></barline>'

            measure_xmls.append(dict(number=mnum, body=body, attrs=attrs, sys=sys_break,
                                     barline=barline, meter=meter, dirs=dirs, items=items,
                                     groups=groups, seq=bool(seq),
                                     seq_shift=(seq['shift'] if seq else 0),
                                     seq_of=(int(_pl.get('seq_of')) + 1 if _pl.get('seq_of') is not None else 0)))

    # --- 최종 XML ---
    blocks = []
    for mx in measure_xmls:
        blocks.append(f'    <measure number="{mx["number"]}">\n{mx["sys"]}\n{mx["attrs"]}\n'
                      + "\n".join(mx['dirs']) + "\n" + "\n".join(mx['body']) + "\n" + mx['barline'] + "\n    </measure>")
    xml = ('<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n'
           '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" '
           '"http://www.musicxml.org/dtds/partwise.dtd">\n'
           '<score-partwise version="3.1">\n'
           '  <part-list><score-part id="P1"><part-name></part-name></score-part></part-list>\n'
           '  <part id="P1">\n' + "\n".join(blocks) + '\n  </part>\n</score-partwise>')
    return xml, b, measure_xmls


def sections_meter(sections, mnum):
    acc = 0
    for count, meter in sections:
        acc += count
        if mnum <= acc:
            return meter
    return sections[-1][1]


def check_pools(cfg):
    """곡별 리듬 묶음(cfg['pools'])이 박자 합과 박 묶음 규칙을 지키는지 검사한다."""
    problems = []
    for meter, pats in (cfg.get('pools') or {}).items():
        for txt in pats:
            items, tot = expand(txt)
            if tot != METER_TOTAL[meter]:
                problems.append(f"{METER_LABEL[meter]} '{txt}' 합 {tot} != {METER_TOTAL[meter]}")
                continue
            if meter in ((6, 8), (9, 8), (12, 8), (5, 8), (7, 8)):
                bad = staff_group_violations(txt, meter)
                if bad:
                    problems.append(f"{METER_LABEL[meter]} '{txt}' 박 묶음 {bad}")
    for meter, txt in (cfg.get('cadence') or {}).items():
        _items, tot = expand(txt)
        if tot != METER_TOTAL[meter]:
            problems.append(f"마침꼴 {METER_LABEL[meter]} '{txt}' 합 {tot}")
    return problems


def check_line_plan(cfg):
    """줄마다 마디 수·박자가 조판 규칙을 지키는지 검사한다."""
    total = piece_total(cfg)
    br = line_breaks(cfg)
    spans = line_spans(total, br)
    problems = []
    if sum(c for c, _ in cfg['sections']) != total:
        problems.append('sections 합계 오류')
    problems += check_pools(cfg)
    if len(spans) != SYSTEMS_PER_PAGE:
        problems.append(f"줄이 {len(spans)}개 ( {SYSTEMS_PER_PAGE}개여야 함)")
    for i, (s, e) in enumerate(spans, 1):
        n = e - s + 1
        meters = [sections_meter(cfg['sections'], m) for m in range(s, e + 1)]
        if (12, 8) in meters and n > MAX_TWELVE_EIGHT_PER_SYSTEM:
            problems.append(f"{i}번째 줄 {n}마디에 12/8 이 들어감")
        if (4, 4) in meters and meters.count((4, 4)) > MAX_FOUR_FOUR_PER_SYSTEM:
            problems.append(f"{i}번째 줄 4/4 {meters.count((4, 4))}마디")
        if n > MEASURES_PER_SYSTEM:
            problems.append(f"{i}번째 줄 {n}마디 (한 줄 최대 {MEASURES_PER_SYSTEM})")
    lines = cfg.get('lines')
    if lines and sum(lines) != total:
        problems.append(f"lines 합계 {sum(lines)} != 마디 수 {total}")
    return problems


# ----------------------------------------------------------------------------
# 렌더링
# ----------------------------------------------------------------------------
# 조판 옵션 ------------------------------------------------------------------
# Verovio 의 가로 간격 모형: 음 하나가 차지하는 폭 = spacingLinear x (시가에 따른 값).
# 시가에 따른 비율 자체는 spacingNonLinear 가 정한다 (0.5 아래면 거의 최소 폭으로 붙고,
# 1.0 이면 시가에 정확히 비례, 0.6 근처면 한 단(2배)마다 약 1.5배).
# 2026-11-25: 0.35 는 16분·8분·4분이 거의 같은 폭이 되어 버려(4분:8분 = 1.18,
#   8분:16분 = 1.00, 점8분:16분 = 1.08) 0.58 로 올렸다.
#   -> 4분:8분 = 1.48, 8분:16분 = 1.41, 점8분:16분 = 1.79 (work/spacing_check.py 감사)
# spacingLinear 는 전체 폭의 배율이다. 너무 크면 줄이 페이지에 눌려(정당화 압축)
# 짧은 음이 다시 긴 음과 같아지고, 너무 작으면 모든 음이 최소 폭에 붙어 같아진다.
# 0.24 는 줄이 10% 안팎 늘어나며 들어가 압축이 거의 없다 (0.18 에서는 8분:16분 = 1.07 로 붕괴).
GRACE_BEAM = True          # 2~3음 장식음 무리를 16분 겹빔으로 잇는다

LAYOUT = {
    "pageWidth": 2250,        # A4 세로형 폭 (2250x3182 = 1:1.414, Verovio 기본 2100x2970 의 1.07배)
    "pageHeight": 3182,
    "scale": 29.63,            # 출력 해상도 (PNG 가로 약 2000px 유지)
    "unit": 7.0,               # 오선 한 칸 크기. 키우면 음표가 커지고 한 줄 마디 수가 줄어든다
    "font": "Leland",          # SIL OFL 오픈소스 악보 활자
    "graceFactor": 0.56,       # 장식음 크기 비율 (1.0 = 기본음과 같은 크기, 여기서는 작게)
    "beamMaxSlope": 20,        # 기본 10°로는 계단처럼 끊기던 장식음 겹빔을 곧게 잇는다
    "breaks": "encoded",       # 줄 나눔은 악보별 breaks_at 으로 고정
    "minLastJustification": 0.0,   # 마지막 줄도 오른쪽 여백까지 꽉 채운다
    "breaksNoWidow": True,   # 마지막 줄에 마디 하나만 남지 않게
    "spacingLinear": 0.24,     # 간격 전체 배율 (줄이 눌리지 않고 살짝 늘어나도록)
    "spacingNonLinear": 0.58,  # 시가 비례 정도. 0.5 아래면 짧은 음이 긴 음과 같은 폭이 된다
    "hairpinSize": 4.5,         # 긴 줄에서도 크레셴도 헤어핀이 실선처럼 보이지 않게
    "spacingSystem": 14,
    "justifyVertically": False,   # 세로 배치는 spread_systems() 가 직접 고르게 편다
    "mnumInterval": 0,
    "adjustPageHeight": False,
    "pageMarginTop": 50,
    "pageMarginBottom": 50,
    "leftMarginNote": 1.4,     # 음 앞 여백. 장식음 무리가 앞 음에 붙지 않을 만큼만 (시가 비례를 흐리지 않게)
    "pageMarginLeft": 50,
    "pageMarginRight": 50,
    "svgViewBox": True,
    "svgRemoveXlink": True,
    "footer": "none",
    "header": "none",
}


# 줄 나눔 ---------------------------------------------------------------------
# 한 줄에 6~8마디. 박자·조 변화를 줄 첫머리에 두면 학생이 변화 지점을 놓치지 않는다.
ALIGNED_BREAKS = SYSTEM_BREAKS      # 9·17·25·33·41·49 — 모든 곡 7단 × 8마디
MID_LINE_BREAKS = SYSTEM_BREAKS     # 줄 나눔은 같고, 박자·조 변화만 줄 중간에 둔다
PAGE_MARGIN = 1000                  # 오선 양옆 여백(베로비오 내부 단위)
TARGET_SVG_PX = 2000                # 곡마다 출력 PNG 가로 폭을 같게 맞춘다


def line_breaks(cfg):
    """곡별 줄 나눔 지점(줄이 시작하는 마디 번호).

    cfg['lines'] 에 줄별 마디 수를 적으면 그것을 그대로 쓰고(12/8 곡처럼 마디 수가
    다른 곡), 없으면 9·17·25·33·41·49 에서 줄을 바꾼다(56마디 = 7단 × 8마디).
    """
    if cfg.get('breaks'):
        return tuple(cfg['breaks'])
    lines = cfg.get('lines')
    if lines:
        out, acc = [], 0
        for n in lines[:-1]:
            acc += n
            out.append(acc + 1)
        return tuple(out)
    return SYSTEM_BREAKS


def piece_total(cfg):
    return sum(c for c, _m in cfg['sections'])


def line_counts(breaks_at, total=None):
    """줄 나눔 지점 -> 줄별 마디 수."""
    if total is None:
        total = TOTAL_MEASURES
    return [e - s + 1 for s, e in line_spans(total, breaks_at)]


def system_ink_widths(svg):
    """줄마다 실제로 그려진 가로 폭(음표·쉼표·조표·마디선 기준)."""
    ns = '{http://www.w3.org/2000/svg}'
    root = ET.fromstring(svg)
    widths = []
    for g_el in root.iter(f'{ns}g'):
        if g_el.attrib.get('class') != 'system':
            continue
        xs = []
        for el in g_el.iter():
            if el.attrib.get('class') not in ('notehead', 'rest', 'meterSig', 'clef',
                                              'barLine', 'barline'):
                continue
            for u in el.iter(f'{ns}use'):
                m = re.match(r'translate\(([-0-9.]+)[, ]+([-0-9.]+)\)',
                             u.attrib.get('transform', ''))
                if m:
                    xs.append(float(m.group(1)))
        if xs:
            widths.append(max(xs) - min(xs))
    return widths


def fit_layout(xml, base=None):
    """정당화 없이 조판해 가장 넓은 줄이 눌리지 않을 pageWidth 를 구한다.
    좁은 줄은 자연스럽게 늘어나 여백이 생기고, 넓은 줄은 간격이 그대로 유지된다."""
    opts = dict(LAYOUT)
    if base:
        opts.update(base)
    tk = verovio.toolkit()
    probe = dict(opts)
    probe.update(dict(breaks='encoded', noJustification=True,
                      pageWidth=9000, pageHeight=9000, adjustPageHeight=False))
    tk.setOptions(probe)
    tk.loadData(xml)
    widths = system_ink_widths(tk.renderToSVG(1))
    page_w = int(math.ceil((max(widths) + PAGE_MARGIN) / 10.0 * 1.01))
    scale = round(100.0 * TARGET_SVG_PX / (3 * page_w), 2)
    return dict(pageWidth=page_w, scale=scale), widths


def notehead_points(svg):
    """SVG 에서 음표 머리 좌표와 크기 배율을 문서 순서대로 뽑는다 (쉼표 제외).

    장식음은 graceFactor(0.56) 만큼 작게 그려지므로 scale 로 구분한다.
    """
    ns = '{http://www.w3.org/2000/svg}'
    root = ET.fromstring(svg)
    pts = []
    for g_el in root.iter(f'{ns}g'):
        c = g_el.attrib.get('class')
        if c not in ('note', 'rest'):
            continue
        x = y = sc = None
        for el in g_el.iter(f'{ns}use'):
            m = re.match(r'translate\(([-0-9.]+)[, ]+([-0-9.]+)\)\s*scale\(([-0-9.]+)',
                         el.attrib.get('transform', ''))
            if m:
                x, y, sc = float(m.group(1)), float(m.group(2)), float(m.group(3))
                break
        if x is not None:
            pts.append((x, y, c == 'rest', sc or 0.56))
    return pts


# 음두 글리프(Leland)의 가로 폭 — SVG 단위의 1em 기준값
NOTEHEAD_W = 325.0


def tightest_note_gap(svg, unit=None):
    """같은 줄에서 이웃한 두 음두가 가장 많이 겹치는 정도 (음두 폭 - 중심 거리).

    두 음두의 반지름(= 폭/2)을 더한 값보다 중심 거리가 가까우면 두 음두는
    실제로 겹친다. 값이 클수록 심하게 겹치며, 0 이하면 떨어져 있다.
    장식음은 작게 그려지므로 scale 로 폭을 따로 잡는다.
    """
    u = (unit or LAYOUT['unit']) * 10.0          # definition-scale 좌표 (한 칸의 1/2)
    pts = notehead_points(svg)
    worst = None
    prev = None
    for x, y, rest, sc in pts:
        if prev is not None:
            px, py, prest, psc = prev
            if (not rest) and (not prest) and abs(y - py) < u * 6:
                dx = x - px
                if dx > 0:
                    overlap = (NOTEHEAD_W * (sc + psc)) / 2.0 - dx
                    if worst is None or overlap > worst:
                        worst = overlap
        prev = (x, y, rest, sc)
    return worst


def spacing_fit(xml, base=None, limit=6.0, tries=4):
    """장식음이 앞 음과 겹치지 않을 만큼만 spacingLinear 를 낮춘다.

    Verovio 는 한 줄이 페이지 폭보다 넓으면 정당화로 음 사이 간격을 눌러
    맞춘다. 그 압축이 심한 줄에서는 음두끼리 겹쳐 보인다(2026-12-07 승철 님
    제보: 장식음이 앞 음과 겹침). 그런 곡만 spacingLinear 를 낮춰 정당화
    압축이 걸리지 않게 한다 — 음표 크기·음역·줄 나눔은 그대로다.
    겹침이 없으면 None 을 돌려주어 조판이 예전과 한 픽셀도 달라지지 않는다.
    limit 은 허용하는 겹침(음두 단위). 0 이면 닿지도 않게 맞춘다.
    """
    opts = dict(LAYOUT)
    if base:
        opts.update(base)
    opts.update(dict(breaks='encoded'))
    sl = opts.get('spacingLinear', 0.24)
    inner = (opts['pageWidth'] - opts.get('pageMarginLeft', 0)
             - opts.get('pageMarginRight', 0)) * 10.0
    for _ in range(tries):
        tk = verovio.toolkit()
        tk.setOptions(dict(opts, spacingLinear=sl))
        tk.loadData(xml)
        svg = tk.renderToSVG(1)
        overlap = tightest_note_gap(svg, opts['unit'])
        if overlap is None or overlap <= limit:
            return None if sl == opts.get('spacingLinear', 0.24) else round(sl, 4)
        # 압축이 걸린 줄이 있으면 정당화 없이 조판해 가장 넓은 줄을 재고,
        # 그 줄이 페이지 안쪽 폭에 들어오도록 spacingLinear 를 줄인다.
        probe = dict(opts, spacingLinear=sl, noJustification=True,
                     pageWidth=9000, pageHeight=9000, adjustPageHeight=False)
        tk2 = verovio.toolkit()
        tk2.setOptions(probe)
        tk2.loadData(xml)
        widest = max(system_ink_widths(tk2.renderToSVG(1)) or [inner])
        sl = max(0.12, sl * inner / widest * 0.985)
    return round(sl, 4)


def layout_for(xml, base=None):
    """한 곡의 최종 조판 옵션 — 장식음이 겹치는 곡만 spacingLinear 를 낮춘다.

    render() 와 extract_timeline.py(svg_systems) 가 같은 옵션을 쓰도록 한 곳에 둔다.
    겹침이 없는 곡은 LAYOUT 그대로라 조판·타임라인이 예전과 똑같다.
    """
    opts = dict(LAYOUT)
    if base:
        opts.update(base)
    if 'spacingLinear' not in (base or {}):
        fit = spacing_fit(xml, {k: v for k, v in opts.items() if k != 'spacingLinear'})
        if fit:
            opts['spacingLinear'] = fit
    return opts


def system_measure_counts(xml, layout=None):
    """한 페이지에서 줄(system)별 마디 수를 센다."""
    tk = verovio.toolkit()
    opts = dict(LAYOUT)
    if layout:
        opts.update(layout)
    tk.setOptions(opts)
    tk.loadData(xml)
    svg = tk.renderToSVG(1)
    root = ET.fromstring(svg)
    ns = '{http://www.w3.org/2000/svg}'
    tops = []
    for g_el in root.iter(f'{ns}g'):
        if g_el.attrib.get('class') != 'measure':
            continue
        y = None
        for p in g_el.iter(f'{ns}path'):
            d = p.attrib.get('d', '')
            if d.startswith('M'):
                try:
                    y = float(d.split()[1])
                except (IndexError, ValueError):
                    y = None
                break
        if y is not None:
            tops.append(y)
    counts = []
    for y in tops:
        if counts and abs(y - counts[-1][0]) < 50:
            counts[-1][1] += 1
        else:
            counts.append([y, 1])
    return [c[1] for c in counts]


def spread_systems(svg, page_h, top=200, bottom=160):
    """줄(시스템)을 페이지 높이에 걸쳐 위아래 여백을 같게 두고 고르게 편다.

    베로비오의 세로 정당화는 페이지 아래쪽을 다 쓰지 않아 빈 공간이 남으므로,
    시스템 그룹을 세로로만 옮겨(translate) 첫 줄부터 마지막 줄까지 같은 간격으로 놓는다.
    """
    ns = "{http://www.w3.org/2000/svg}"
    ET.register_namespace("", "http://www.w3.org/2000/svg")
    root = ET.fromstring(svg)
    inner = None
    for el in root.iter(f"{ns}svg"):
        if 'definition-scale' in (el.attrib.get('class') or ''):
            inner = el
            break
    if inner is None:
        return svg
    groups = [g for g in inner.iter(f"{ns}g") if g.attrib.get('class') == 'system']
    if len(groups) < 2:
        return svg
    k = 10.0                      # definition-scale 안쪽 좌표는 레이아웃 단위의 10배

    def staff_top(g):
        for st in g.iter(f"{ns}g"):
            if st.attrib.get('class') == 'staff':
                for p in st.iter(f"{ns}path"):
                    m = re.match(r'M\s*([-0-9.]+)[, ]+([-0-9.]+)', p.attrib.get('d', ''))
                    if m:
                        return float(m.group(2))
        return None

    tops = [staff_top(g) for g in groups]
    if any(t is None for t in tops):
        return svg
    # 페이지 여백 그룹의 translate 만큼 이미 내려가 있으므로 함께 고려한다
    off = 0.0
    for g in inner.iter(f"{ns}g"):
        if 'page-margin' in (g.attrib.get('class') or ''):
            m = re.match(r'translate\(([-0-9.]+)[, ]+([-0-9.]+)\)',
                         g.attrib.get('transform', ''))
            if m:
                off = float(m.group(2))
            break
    first = top * k - off
    step = ((page_h - bottom) * k - off - first) / (len(groups) - 1)
    for i, g in enumerate(groups):
        dy = round(first + i * step - tops[i], 1)
        t = g.attrib.get('transform') or ''
        g.set('transform', (t + ' ' if t else '') + f'translate(0,{dy})')
    body = ET.tostring(root, encoding='unicode')
    return body.replace('class="mNum"', 'class="mNum" fill="#888888" opacity="0.75"')


def render(xml, number, outdir, credit='LEE SEUNG CHUL (with AI)',
           footer='무단 복제 및 배포를 절대 금합니다.', font=None,
           filename=None, layout=None, total=TOTAL_MEASURES, want_svg=False,
           label=None):
    opts = layout_for(xml, layout)
    if font:
        opts["font"] = font
    tk = verovio.toolkit()
    tk.setOptions(opts)
    tk.loadData(xml)
    svg = tk.renderToSVG(1)
    n_meas = svg.count('class="measure"')
    if n_meas != total:
        raise RuntimeError(f'#{number}: 1페이지에 마디 {n_meas}개만 들어갔다 ({total}개여야 함)')
    svg = spread_systems(svg, opts['pageHeight'])
    svg = svg.replace('class="mNum"', 'class="mNum" fill="#888888" opacity="0.75"')
    svg = re.sub(r'<rect class="page-margin"[^>]*/>', '', svg)

    ET.register_namespace("", "http://www.w3.org/2000/svg")
    root = ET.fromstring(svg)
    ns = "{http://www.w3.org/2000/svg}"
    for parent in root.iter():
        for idx_c, child in enumerate(list(parent)):
            if child.tag == f"{ns}text":
                txt = "".join(child.itertext()).strip()
                m_t = re.match(r'^♩(\.?)\s*=\s*([0-9]+)$', txt)
                if m_t:
                    has_dot = (m_t.group(1) == ".")
                    bpm = m_t.group(2)
                    x_s = child.attrib.get("x")
                    y_s = child.attrib.get("y")
                    if not x_s or not y_s:
                        for ts in child.iter(f"{ns}tspan"):
                            if "x" in ts.attrib and "y" in ts.attrib:
                                x_s, y_s = ts.attrib["x"], ts.attrib["y"]
                                break
                    if x_s and y_s:
                        x, y = float(x_s), float(y_s) - 320
                        g = ET.Element(f"{ns}g", {"class": "tempo-vector"})
                        head = ET.Element(f"{ns}ellipse", {
                            "cx": f"{x+85:.1f}", "cy": f"{y-55:.1f}",
                            "rx": "108", "ry": "70",
                            "transform": f"rotate(-22 {x+85:.1f} {y-55:.1f})",
                            "fill": "#111111"})
                        stem = ET.Element(f"{ns}rect", {
                            "x": f"{x+164:.1f}", "y": f"{y-460:.1f}",
                            "width": "32", "height": "405", "fill": "#111111"})
                        g.append(head)
                        g.append(stem)
                        if has_dot:
                            dot = ET.Element(f"{ns}circle", {
                                "cx": f"{x+260:.1f}", "cy": f"{y-45:.1f}",
                                "r": "38", "fill": "#111111"})
                            g.append(dot)
                        eq_x = x + (345 if has_dot else 255)
                        t_el = ET.Element(f"{ns}text", {
                            "x": f"{eq_x:.1f}", "y": f"{y-10:.1f}",
                            "font-size": "350",
                            "font-family": "Noto Sans CJK KR, DejaVu Sans, sans-serif",
                            "font-weight": "bold", "fill": "#111111"})
                        t_el.text = f"= {bpm}"
                        g.append(t_el)
                        parent.remove(child)
                        parent.insert(idx_c, g)

    svg = ET.tostring(root, encoding="unicode")
    svg = re.sub(r'(<svg\b[^>]*>)', r'\1<rect width="100%" height="100%" fill="#ffffff"/>', svg, count=1)

    png_bytes = resvg_py.svg_to_bytes(svg_string=svg, zoom=3)
    score_rgba = Image.open(io.BytesIO(png_bytes)).convert("RGBA")
    white_bg = Image.new("RGBA", score_rgba.size, (255, 255, 255, 255))
    score_img = Image.alpha_composite(white_bg, score_rgba).convert("RGB")
    score_img = score_img.crop((18, 18, score_img.width - 18, score_img.height - 18))

    font_box = ImageFont.truetype(FONT_KR, 36)
    font_credit = ImageFont.truetype(FONT_KR, 30)
    font_footer = ImageFont.truetype(FONT_KR, 26)
    pad_top, pad_side, pad_bot = 135, 85, 118
    canvas = Image.new("RGB", (score_img.width + pad_side * 2,
                               score_img.height + pad_top + pad_bot), "white")
    draw = ImageDraw.Draw(canvas)

    # 좌상단 번호 박스
    # 숫자는 상자 테두리 안의 정중앙에 둔다. textbbox 는 (0,0) 기준으로 그린 글자의
    # 잉크 사각형을 돌려주므로, 그 원점 오프셋(nb[0], nb[1])을 빼야 잉크 자체가
    # 상자 가운데에 온다 (오프셋을 빼지 않으면 폰트의 윗 여백만큼 아래로 처진다).
    label = str(number if label is None else label)
    nb = draw.textbbox((0, 0), label, font=font_box)
    tw = nb[2] - nb[0]
    th = nb[3] - nb[1]
    box_w = max(72, tw + 34)
    box_h = 52
    box_x, box_y = pad_side + 20, 55
    draw.rectangle([box_x, box_y, box_x + box_w, box_y + box_h], outline="#111111", width=3)
    draw.text((box_x + (box_w - tw) / 2 - nb[0], box_y + (box_h - th) / 2 - nb[1]),
              label, fill="#111111", font=font_box)

    # 우상단 크레딧
    cb = draw.textbbox((0, 0), credit, font=font_credit)
    draw.text((canvas.width - pad_side - 15 - (cb[2] - cb[0]), 62), credit,
              fill="#333333", font=font_credit)

    # 하단 문구
    fb = draw.textbbox((0, 0), footer, font=font_footer)
    draw.text(((canvas.width - (fb[2] - fb[0])) // 2, canvas.height - 58), footer,
              fill="#555555", font=font_footer)

    canvas.paste(score_img, (pad_side, pad_top))

    png_out = os.path.join(outdir, f"{filename or f'{number:03d}'}.png")
    pdf_out = os.path.join(outdir, f"{filename or f'{number:03d}'}.pdf")
    # 악보는 흑백에 가까워 16색 팔레트로 줄여도 화면·인쇄에서 같아 보인다.
    # (2026-12-03 — RGB 로 저장하던 때보다 파일이 1/3 로 줄어 저장소 용량을 지킨다)
    pal = canvas.convert('P', palette=Image.ADAPTIVE, colors=16)
    pal.save(png_out, optimize=True)

    doc = fitz.open()
    # 기본은 A4 세로. 내용이 가로로 넓은 경우에만 A4 가로로 담는다
    if canvas.width >= canvas.height:
        page_w, page_h = 842, 595
    else:
        page_w, page_h = 595, 842
    page = doc.new_page(width=page_w, height=page_h)
    buf = io.BytesIO()
    pal.save(buf, format="PNG", optimize=True)      # PDF 에도 같은 그림을 그대로 넣는다
    scale = min((page_w - 24) / canvas.width, (page_h - 24) / canvas.height)
    w, h = canvas.width * scale, canvas.height * scale
    page.insert_image(fitz.Rect((page_w - w) / 2, (page_h - h) / 2,
                                (page_w + w) / 2, (page_h + h) / 2),
                      stream=buf.getvalue())
    doc.save(pdf_out, deflate=True, garbage=4, clean=True)
    doc.close()
    if want_svg:
        return png_out, pdf_out, canvas.size, svg
    return png_out, pdf_out, canvas.size


# ----------------------------------------------------------------------------
# 검증
# ----------------------------------------------------------------------------
def validate_xml(xml, cfg):
    assert '<down-bow' not in xml and '<up-bow' not in xml, \
        f"#{cfg['no']}: 관악기 기보에 활 기호가 들어갔습니다"
    root = ET.fromstring(xml.split('?>', 1)[1].replace('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">', ''))
    part = root.find('part')
    measures = part.findall('measure')
    total = sum(s[0] for s in cfg['sections'])
    assert len(measures) == total, f"measure count {len(measures)} != {total}"
    lo_cfg, hi_cfg = cfg.get('midi_range', (LOW_MIDI, HIGH_MIDI))
    # 역취 프레이즈는 곡의 기본 연습 음역 위로 올라간다 (yeok_top 까지).
    hi_cfg = max(hi_cfg, cfg.get('yeok_top') or hi_cfg)
    problems = []
    meter = None
    for idx, m in enumerate(measures, 1):
        attrs = m.find('attributes')
        if attrs is not None and attrs.find('time') is not None:
            t = attrs.find('time')
            meter = (int(t.find('beats').text), int(t.find('beat-type').text))
        total = 0
        for note in m.findall('note'):
            if note.find('grace') is not None:
                # 장식음도 음역 안이어야 한다 — 특히 파6(F6, 89)을 넘지 않게 (2026-12-06 승철 님).
                p = note.find('pitch')
                if p is not None:
                    step = p.find('step').text
                    octv = int(p.find('octave').text)
                    alter = int(p.find('alter').text) if p.find('alter') is not None else 0
                    midi = midi_of(step, octv, alter)
                    if midi > HIGH_MIDI:
                        problems.append(f"m{idx} grace over F6 {step}{octv}x{alter} midi{midi}")
                    elif midi < LOW_MIDI:
                        problems.append(f"m{idx} grace under B♭3 {step}{octv}x{alter} midi{midi}")
                continue
            d = int(note.find('duration').text)
            total += d
            if note.find('rest') is None:
                p = note.find('pitch')
                step = p.find('step').text
                octv = int(p.find('octave').text)
                alter = int(p.find('alter').text) if p.find('alter') is not None else 0
                midi = midi_of(step, octv, alter)
                if not (LOW_MIDI <= midi <= HIGH_MIDI):
                    problems.append(f"m{idx} out of range {step}{octv}x{alter} midi{midi}")
                elif midi > HIGH_MIDI:
                    problems.append(f"m{idx} over F6 {step}{octv}x{alter} midi{midi}")
                elif not (lo_cfg <= midi <= hi_cfg):
                    problems.append(f"m{idx} outside practice range {step}{octv}x{alter} midi{midi}"
                                    f" ({lo_cfg}~{hi_cfg})")
        expect = METER_TOTAL[meter] * XT
        if total != expect:
            problems.append(f"m{idx} duration {total} != {expect} ({METER_LABEL[meter]})")
    if problems:
        raise AssertionError(f"#{cfg['no']}: " + "; ".join(problems[:8]))
    return True


# ----------------------------------------------------------------------------
# 테스트 실행
# ----------------------------------------------------------------------------
if __name__ == '__main__':
    cfg = dict(no=1, level='기초', key='Eb', seed=1, sections=[(TOTAL_MEASURES, (4, 4))],
               tempos={1: 72}, dynamics={1: 'mp'}, title='순차 진행과 기본 슬러')
    xml, b, mxs = build_piece(cfg)
    validate_xml(xml, cfg)
    os.makedirs('out', exist_ok=True)
    print(render(xml, 1, 'out'))
    print('features', sorted(b.features))
