# -*- coding: utf-8 -*-
"""음이름 표기 도우미 — 악보에 실제로 찍힌 표기(이명동음)를 그대로 이름으로 만든다.

2026-12-06 교차 검수 반영
  - 화면의 음역 표기(최저음~최고음)와 역취 라벨의 계명은 **악보에 찍힌 철자**를 따른다.
    같은 소리(midi)를 어떤 곡에서는 C♭4, 어떤 곡에서는 B3 으로 적기 때문에, midi 번호를
    고정 표(플랫)로 이름 짓던 예전 방식은 7곡에서 악보와 다른 이름을 보여 주었다.
  - 역취 라벨은 곡에 실제로 등장하는 음만, 낮은 음부터 차례로 적는다.
"""
from collections import Counter

KOR = {'C': '도', 'D': '레', 'E': '미', 'F': '파', 'G': '솔', 'A': '라', 'B': '시'}
LETTER_SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(pitch):
    letter, octv, alter = pitch
    return 12 * (octv + 1) + LETTER_SEMI[letter] + alter


def spell(pitch):
    """('D', 6, 1) -> 'D♯6' · ('C', 4, -1) -> 'C♭4' (악보 표기 그대로)"""
    letter, octv, alter = pitch
    acc = '♯' * alter if alter > 0 else '♭' * (-alter)
    return f"{letter}{acc}{octv}"


def ko_degree(pitch):
    """('B', 5, -1) -> '시♭' · ('C', 6, 1) -> '도♯' (계명)"""
    letter, octv, alter = pitch
    acc = '♯' * alter if alter > 0 else '♭' * (-alter)
    return f"{KOR[letter]}{acc}"


def parse_name(name):
    """'D♯6' -> ('D', 6, 1) · 'B♭3' -> ('B', 3, -1)"""
    letter = name[0]
    k = 1
    alter = 0
    while k < len(name) and name[k] in '♭♯':
        alter += 1 if name[k] == '♯' else -1
        k += 1
    return letter, int(name[k:]), alter


def pick(pitches):
    """같은 midi 에 여러 철자가 섞였을 때 대표 철자 하나를 고른다.

    가장 많이 찍힌 철자를 쓰고, 같으면 먼저 나온 철자를 쓴다(그 곡 악보의 결).
    """
    c = Counter(pitches)
    return c.most_common(1)[0][0]


def range_names(pitches):
    """(최저음, 최고음) 피치 튜플 — 같은 midi 여럿이면 대표 철자."""
    lo_m = min(midi(p) for p in pitches)
    hi_m = max(midi(p) for p in pitches)
    lo = pick([p for p in pitches if midi(p) == lo_m])
    hi = pick([p for p in pitches if midi(p) == hi_m])
    return lo, hi


def yeok_degrees(pitches, lo_midi=82, hi_midi=89):
    """역취 구간에 실제로 나온 계명 목록 — 낮은 음부터, 같은 소리는 한 번만."""
    by_midi = {}
    for m in sorted({midi(p) for p in pitches if lo_midi <= midi(p) <= hi_midi}):
        by_midi[m] = pick([p for p in pitches if midi(p) == m])
    return [ko_degree(by_midi[m]) for m in sorted(by_midi)]
