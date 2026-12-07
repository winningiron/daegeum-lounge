#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""대금 초견 라운지 — 모의고사 200곡(M001~M200) 생성기.

초급·중급·고급은 한 가지 기술을 익히는 곡이다(5잇단 곡은 5잇단, 변박 곡은 변박).
모의고사는 실제 시험처럼 **한 곡 안에 배운 것들이 예측 없이 섞여** 나온다.

  · 리듬   붓점(점8분+16분)·당김음·3잇단·5·6·7잇단·엇박 쉼표·붙임줄이 마디마다 섞임
  · 박자   4/4·3/4·2/4·6/8·9/8·12/8·5/8·7/8 가운데 4~7가지를 곡 중간에 바꿔 가며
  · 조성   E♭·A♭ 중심(플랫 2~5개 87%) + B♭·D♭, F·C·G·D는 소수 · 곡 중간 조바꿈(플랫 2~5개 사이)
  · 음역   저취 B♭3~D4 · 평취 · 역취 B5~E♭6(F6 꼭짓점)를 오가고, 4~8도 도약
  · 표현   장식음(2·3음)·모르덴트·트릴·스타카토·테누토·악센트·pp~ff·헤어핀·accel./rit.
  · 연음   한 음이 110ms보다 짧아지지 않게 생성 단계에서 걸러 낸다(gen_scores 와 같은 규칙).

난이도는 별 5개 만점. 곡의 실제 악보 데이터(변박 수·조바꿈·임시표 밀도·역취 비율·
잇단음표·도약·꾸밈표·템포)로 점수를 내고, 200곡이 한쪽에 쏠리지 않게 0.5별 단위로
고르게 나눈다(순서는 점수 그대로 — 점수가 높은 곡이 별이 많다).

출력
  scores/1001.png ~ 1200.png · .pdf · thumb/1001.jpg …
  data/tl/1001.json …        (tools/extract_timeline_mock.py)
  mock.json · data/mock.js   (window.MOCKS)

usage
  python3 tools/gen_mock200.py --plan      # 구성만 검사 (조판 없음)
  python3 tools/gen_mock200.py             # 200곡 전부 조판
  python3 tools/gen_mock200.py --only 1001 1002
  python3 tools/gen_mock200.py --meta      # 조판은 그대로, mock.json 만 다시 씀
"""
import os, sys, json, math, random, time, collections
from functools import lru_cache

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SCORES = os.path.join(REPO, 'scores')
THUMBS = os.path.join(SCORES, 'thumb')
MOCK_VER = 10                     # 악보를 다시 조판하면 올린다 (브라우저 캐시) · 7: 파6 90% · 8: 파6 60%+전 구간 역취
                                  # 4: 2026-12-04 16분쉼표 리듬 패턴 다양화
                                  # 5: 2026-12-04 리듬·박자·선율 다양화
BASE_NO = 1000                    # M001 = 1001 (기존 1~460 과 파일 이름이 겹치지 않게)

M = g.METER_TOTAL
KEY_ORDER = ['Bb', 'Eb', 'Ab', 'Db', 'F', 'C', 'G', 'D']

# 2026-12-02 조성 재편성 — 대금은 E♭(♭3)·A♭(♭4)가 기본 조표이고 B♭(♭2)·D♭(♭5)가 그다음이다.
#   C와 샵조(G·D)는 반음·어긋난 운지가 많아 '극상'이므로 200곡에서는 소수만, 그것도 ★4~5에만 둔다.
#   플랫 6~7개(G♭·C♭)는 쓰지 않는다.
#   목표: E♭ 58 · A♭ 56(메인 114곡 57%) · B♭ 34 · D♭ 26(♭2~♭5 합계 174곡 87%)
#         · F 10 · C 7 · G 5 · D 4 (나머지 26곡 13%)
KEY_PLAN_BY_TIER = {
    1: {'Eb': 9, 'Ab': 7, 'Bb': 4},
    2: {'Eb': 15, 'Ab': 15, 'Bb': 11, 'Db': 6, 'F': 3},
    3: {'Eb': 20, 'Ab': 20, 'Bb': 12, 'Db': 12, 'F': 6},
    4: {'Eb': 10, 'Ab': 11, 'Bb': 6, 'Db': 6, 'F': 1, 'C': 5, 'G': 4, 'D': 2},
    5: {'Eb': 4, 'Ab': 3, 'Bb': 1, 'Db': 2, 'C': 2, 'G': 1, 'D': 2},
}
KEY_FLAT_MAIN = ('Bb', 'Eb', 'Ab', 'Db')          # 조바꿈은 이 네 조 사이에서
KEY_HARD = ('C', 'G', 'D')                       # 극상 — ★4.0 이상에만
KEY_DIFF = {'Eb': 0.0, 'Ab': 0.0, 'Bb': 0.0,     # 대금 기본/친숙 조표
            'Db': 0.45, 'F': 0.55,               # 가운데 운지가 하나씩 어긋난다
            'C': 0.95, 'G': 1.0, 'D': 1.0}       # 샵조·C — 반음·어긋난 운지의 극상

# 조바꿈은 5도 관계 가운데서도 플랫 2~5개 쪽으로만 (C·샵조로의 전조는 tier 5에서만 소수)
KEY_REL = {'Bb': ['Eb', 'Ab'], 'Eb': ['Ab', 'Bb', 'Db'], 'Ab': ['Db', 'Eb', 'Bb'],
           'Db': ['Ab', 'Eb'], 'F': ['Bb', 'Eb'],
           'C': ['Bb', 'Ab'], 'G': ['C', 'Bb'], 'D': ['G', 'C']}


def build_key_seq():
    """tier별 조성 배분을 고정 시드로 섞어 곡 번호 순서에 붙인다(재현 가능)."""
    seq = []
    for tier in range(1, 6):
        plan = KEY_PLAN_BY_TIER[tier]
        keys = [k for k, n in plan.items() for _ in range(n)]
        rng = random.Random(50500 + tier * 79)
        rng.shuffle(keys)
        assert len(keys) == TIER_PLAN.count(tier), (tier, len(keys))
        seq += keys
    return seq


# ---------------------------------------------------------------------------
# 1. 곡 설계 — 난이도 tier(1~5)마다 다른 재료를 쓰되, 한 곡 안에서는 모두 섞는다
# ---------------------------------------------------------------------------
TARGET_STARS = ([1.0] * 16 + [1.5] * 20 + [2.0] * 24 + [2.5] * 26 + [3.0] * 28
                + [3.5] * 26 + [4.0] * 24 + [4.5] * 20 + [5.0] * 16)
TIER_PLAN = ([1] * 20 + [2] * 50 + [3] * 70 + [4] * 45 + [5] * 15)
KEY_SEQ = build_key_seq()          # 200곡 조성 — build_configs 가 곡 번호 순서로 쓴다

METER_POOL = {
    0: [(4, 4)] * 8 + [(3, 4)] * 2,
    1: [(4, 4)] * 4 + [(3, 4)] * 3 + [(2, 4)] * 1 + [(6, 8)] * 2,
    2: [(4, 4)] * 3 + [(3, 4)] * 2 + [(2, 4)] * 1 + [(6, 8)] * 2 + [(9, 8)] * 1 + [(12, 8)] * 1,
    3: [(4, 4)] * 3 + [(3, 4)] * 2 + [(2, 4)] * 1 + [(6, 8)] * 2 + [(9, 8)] * 1
       + [(12, 8)] * 1 + [(5, 8)] * 1 + [(7, 8)] * 1,
    4: [(4, 4)] * 2 + [(3, 4)] * 2 + [(2, 4)] * 1 + [(6, 8)] * 2 + [(9, 8)] * 1
       + [(12, 8)] * 1 + [(5, 8)] * 2 + [(7, 8)] * 2,
    5: [(4, 4)] * 2 + [(3, 4)] * 1 + [(2, 4)] * 1 + [(6, 8)] * 1 + [(9, 8)] * 1
       + [(12, 8)] * 1 + [(5, 8)] * 2 + [(7, 8)] * 3,
}
BASE_BPM = {0: (58, 68), 1: (60, 78), 2: (68, 88), 3: (76, 96), 4: (84, 104), 5: (92, 116)}


def pick_mod_key(key, tier, rng):
    """곡 중간 조바꿈의 목적조. 기본은 플랫 2~5개 사이, C·샵조는 tier 5에서만 드물게."""
    cands = [k for k in KEY_REL.get(key, []) if k in KEY_FLAT_MAIN]
    if tier >= 5 and rng.random() < 0.15:
        cands = [k for k in KEY_REL.get(key, []) if k in KEY_HARD] or cands
    if not cands:
        cands = [k for k in KEY_FLAT_MAIN if k != key]
    return rng.choice(cands)


def sample_sections(tier, rng):
    """4~9개의 구간, 구간마다 박자 하나. 곡 전체 44~56마디."""
    pool = METER_POOL[tier]
    if tier == 0:
        # 입문 모의고사 — 박자 하나(변박 0) 아니면 둘(변박 1)
        n = rng.randint(1, 2)
    else:
        n = rng.randint(4, 6) if tier == 1 else rng.randint(5, 8 if tier >= 3 else 7)
    max_kinds = {0: 2, 1: 3, 2: 4, 3: 5, 4: 7, 5: 8}[tier]
    meters = []
    while len(meters) < n:
        m = rng.choice(pool)
        # 같은 박자가 연달아 오면 '변박'이 사라진다 — 앞 구간과 다르게
        if meters and meters[-1] == m and rng.random() < 0.85:
            continue
        # 쉬운 모의고사는 박자 가짓수를 좁힌다 (변박 2~3회)
        if m not in meters and len(set(meters)) >= max_kinds:
            continue
        meters.append(m)
    counts = []
    for m in meters:
        if m == (12, 8):
            counts.append(rng.choice([5, 5, 6, 6, 10]))
        elif m in ((5, 8), (7, 8)):
            counts.append(rng.choice([5, 6, 7, 7]))
        elif m == (2, 4):
            counts.append(rng.choice([6, 7, 8]))
        else:
            counts.append(rng.choice([5, 6, 6, 7, 8]))
    # 목표 마디 수에 맞춰 조금 자른다/늘린다
    if tier == 0:
        target = 42 if meters[0] == (4, 4) else 56
    else:
        target = rng.choice([44, 48, 48, 52] if tier == 1 else ([48, 48, 52, 52] if tier == 2 else [48, 52, 52, 56]))
    secs = list(zip(counts, meters))
    total = sum(c for c, _ in secs)
    while total > target and len(secs) > 4:
        k = max(range(len(secs)), key=lambda i: secs[i][0])
        c, m = secs[k]
        if c <= 4:
            k = rng.randrange(len(secs))
            c, m = secs[k]
            if c <= 4:
                break
        secs[k] = (c - 1, m)
        total -= 1
    while total < target:
        k = rng.randrange(len(secs))
        c, m = secs[k]
        if m == (12, 8) and c >= 10:
            k = rng.randrange(len(secs))
            c, m = secs[k]
        if m == (12, 8) and c >= 10:
            break
        secs[k] = (c + 1, m)
        total += 1
    # 마지막 구간은 3/4·4/4 로 끝내 마침꼴이 자연스럽게
    if secs[-1][1] not in ((4, 4), (3, 4)):
        secs.append((rng.choice([4, 5, 6]), (4, 4) if rng.random() < 0.6 else (3, 4)))
    return secs


def plan_lines(sections, total):
    """7단으로 나누는 줄 나눔. 12/8 이 든 줄은 5마디, 4/4 는 6마디를 넘지 않는다."""
    meter_at = [None]
    for c, m in sections:
        meter_at += [m] * c
    meter_at += [None] * 8

    def valid(i, j):
        n = j - i + 1
        if n < 1 or n > g.MEASURES_PER_SYSTEM:
            return False
        span = meter_at[i:j + 1]
        if (12, 8) in span and n > g.MAX_TWELVE_EIGHT_PER_SYSTEM:
            return False
        if span.count((4, 4)) > g.MAX_FOUR_FOUR_PER_SYSTEM:
            return False
        return True

    @lru_cache(maxsize=None)
    def best(i, lines):
        if lines == 0:
            return (0, ()) if i == total + 1 else None
        out = None
        for j in range(i, min(total, i + 7) + 1):
            if not valid(i, j):
                continue
            rest = best(j + 1, lines - 1)
            if rest is None:
                continue
            seg = (j - i + 1,) + rest[1]
            cost = rest[0] + (seg[0] - 7.5) ** 2
            if out is None or cost < out[0]:
                out = (cost, seg)
        return out

    res = best(1, g.SYSTEMS_PER_PAGE)
    return list(res[1]) if res else None


def pick_measure(rng, total, meters_ok, used, count):
    """meters_ok(마디) 가 참인, 아직 쓰지 않은 마디를 count 개 고른다."""
    cands = [m for m in range(2, total) if m not in used and meters_ok(m)]
    rng.shuffle(cands)
    out = []
    for m in cands:
        if all(abs(m - u) > 1 for u in out + list(used)):
            out.append(m)
        if len(out) >= count:
            break
    return out


def make_recipe(rng, sections, tier):
    """마디마다 어떤 리듬 성격을 쓸지 — 한 곡 안에 여러 기술이 섞이게 강제한다."""
    meter_of = {}
    ms = {}
    for si, (c, m) in enumerate(sections):
        start = sum(x for x, _ in sections[:si]) + 1
        for k in range(c):
            meter_of[start + k] = m
    total = max(meter_of)
    recipe = {}
    used = set()
    tuplet_meters = {(4, 4), (3, 4), (2, 4), (6, 8), (12, 8)}
    sixteenth_meters = {(4, 4), (3, 4), (2, 4)}

    def supports(m, tag):
        if tag.startswith('tup5'):
            return m in tuplet_meters
        if tag in ('tup6', 'tup7', 'run32'):
            return m in sixteenth_meters
        return True

    # 쉬운 모의고사(0~2)는 잇단음표를 아예 넣지 않거나 한 마디만 넣는다.
    # 어려운 모의고사는 5·6·7잇단과 32분을 섞어 '무엇이 나올지 모르는' 시험으로 만든다.
    plan = [('trip', {0: 1, 1: rng.randint(1, 2), 2: rng.randint(1, 3)}.get(tier, rng.randint(2, 4))),
            ('dot16', {0: 1, 1: rng.randint(1, 2), 2: rng.randint(2, 3)}.get(tier, rng.randint(2, 4))),
            ('rest_mid', rng.randint(1, 2)),
            ('rest_start', rng.randint(1, 2)),
            ('run', {0: 0, 1: rng.randint(0, 1), 2: rng.randint(1, 2)}.get(tier, rng.randint(1, 3))),
            ('long', rng.randint(1, 2)),
            ('tup5', {0: 0, 1: 0, 2: 1, 3: rng.randint(1, 2), 4: rng.randint(1, 3), 5: rng.randint(1, 3)}[tier]),
            ('tup5b', 1 if (tier >= 3 and rng.random() < 0.5) else 0),
            ('tup6', 1 if (tier >= 4 and rng.random() < 0.6) else 0),
            ('tup7', 1 if (tier >= 5 and rng.random() < 0.5) else 0),
            ('run32', 1 if (tier >= 4 and rng.random() < 0.5) else 0)]
    for tag, n in plan:
        for _ in range(n):
            cands = [m for m in range(2, total)
                     if m not in used and supports(meter_of[m], tag)]
            rng.shuffle(cands)
            got = None
            for m in cands:
                if all(abs(m - u) > 1 for u in used):
                    got = m
                    break
            if got is not None:
                recipe[got] = tag
                used.add(got)
    # 나머지 마디: 빈 마디도 있어야 숨이 쉰다
    for m in range(2, total):
        if m in recipe:
            continue
        x = rng.random()
        if tier == 0:
            # 입문 곡: 빈 마디와 긴 음이 많고 16분 달리기는 없다
            recipe[m] = ('' if x < 0.5 else 'long' if x < 0.7 else 'dot16' if x < 0.88 else 'rest_mid')
            continue
        if tier == 1:
            # 쉬운 곡: 빈 마디와 긴 음이 많고, 16분 달리기는 드물게
            recipe[m] = ('' if x < 0.42 else 'dot16' if x < 0.62 else 'trip' if x < 0.76
                         else 'rest_mid' if x < 0.88 else 'long')
            continue
        if x < 0.30:
            recipe[m] = ''
        elif x < 0.50:
            recipe[m] = 'dot16'
        elif x < 0.64:
            recipe[m] = 'trip'
        elif x < 0.76:
            recipe[m] = rng.choice(['rest_mid', 'rest_start'])
        elif x < 0.86:
            recipe[m] = 'run'
        elif x < 0.93:
            recipe[m] = 'long'
        else:
            recipe[m] = 'tup5' if supports(meter_of[m], 'tup5') else ''
    return recipe, meter_of


TITLE_A = ['변박', '조바꿈', '엇박', '붓점', '3잇단', '5잇단', '역취', '저취', '도약', '쉼표',
           '변박과 5잇단', '엇박과 붓점', '조바꿈과 역취', '저취와 역취', '9/8와 7/8']
TITLE_B = ['의 흐름', '의 결', '의 시험', '모의고사', '']


def build_configs():
    out = []
    for i in range(200):
        n = i + 1
        tier = TIER_PLAN[i]
        for attempt in range(400):
            rng = random.Random(90000 + n * 131 + attempt)
            secs = sample_sections(tier, rng)
            total = sum(c for c, _ in secs)
            if not (40 <= total <= 58):
                continue
            lines = plan_lines(secs, total)
            if not lines:
                continue
            key = KEY_SEQ[i]
            key_changes = {}
            if tier >= 2 and rng.random() < (0.25, 0.55, 0.8, 0.9)[tier - 2]:
                starts = [sum(c for c, _ in secs[:k]) + 1 for k in range(1, len(secs))]
                starts = [s for s in starts if 1 < s < total - 2]
                if starts:
                    k1 = rng.choice(starts)
                    key_changes[k1] = pick_mod_key(key, tier, rng)
                    if tier >= 4 and rng.random() < 0.45:
                        k2 = rng.choice([s for s in starts if s > k1 + 3] or [0])
                        if k2:
                            key_changes[k2] = key
            base_lo, base_hi = BASE_BPM[tier]
            bpm0 = rng.choice([b for b in range(base_lo, base_hi + 1, 2)])
            tempos = {1: bpm0}
            starts_all = [sum(c for c, _ in secs[:k]) + 1 for k in range(1, len(secs))]
            for k, st in enumerate(starts_all):
                if rng.random() < (0.25 if tier <= 2 else 0.5):
                    bpm = max(52, min(120, bpm0 + rng.choice([-12, -8, -4, 4, 8, 12])))
                    tempos[st] = bpm
            recipe, meter_of = make_recipe(rng, secs, tier)
            # 꼭짓점(역취)·저취를 실제로 지나가게
            peak, low = {}, {}
            peaks = pick_measure(rng, total, lambda m: True, set(), 2 if tier >= 4 else 1)
            for m in peaks:
                if tier >= 2:
                    peak[m] = 89 if tier >= 3 else 87
            if tier >= 2:
                lows = pick_measure(rng, total, lambda m: True, set(peaks), 2 if tier >= 3 else 1)
                for m in lows:
                    low[m] = 58 if tier >= 3 else 60
            octave_seq = []
            if tier >= 3 and len(secs) >= 4:
                octave_seq = [starts_all[len(starts_all) // 2]] if rng.random() < 0.6 else []
            midi_range = (58, 89) if tier >= 3 else ((58, 87) if tier >= 2 else (60, 84))
            words = {}
            for k, st in enumerate(starts_all):
                if st in tempos and st > 1:
                    words[st - 1] = ['rit.' if tempos[st] < bpm0 else 'accel.']
            cfg = dict(
                no=BASE_NO + n, m=f'M{n:03d}', tier=tier, mock=True,
                level='고급' if tier >= 4 else '중급',
                key=key, seed=70000 + n * 977, sections=secs, lines=lines,
                tempos=tempos, dynamics={1: ['pp', 'p', 'mp', 'mf'][tier % 4]},
                key_changes=key_changes,
                seq=0.26 if tier >= 4 else (0.2 if tier == 3 else 0.12),
                midi_range=midi_range,
                max_interval={1: 4, 2: 5, 3: 6, 4: 7, 5: 8}[tier],
                peak=peak, low=low, octave_seq=octave_seq,
                subito=([] if tier < 3 else [m for m in peaks[:1]]),
                sf=([] if tier < 3 else pick_measure(rng, total, lambda m: True, set(peaks), 2)),
                words=words, mix=recipe, gid=101 + (i % 200),
                yeok_top=(84 if tier == 1 else 89), no_yeok=(tier == 1),
                title='', tags=[])
            problems = g.check_line_plan(cfg)
            if problems:
                continue
            cfg['title'] = make_title(rng, cfg, tier)
            cfg['tags'] = make_tags(cfg)
            break
        else:
            raise RuntimeError(f'M{n:03d}: 구성 실패')
        out.append(cfg)
    return out


METER_TAG = {(4, 4): '4/4', (3, 4): '3/4', (2, 4): '2/4', (6, 8): '6/8', (9, 8): '9/8',
             (12, 8): '12/8', (5, 8): '5/8', (7, 8): '7/8'}


def make_title(rng, cfg, tier):
    a = rng.choice(TITLE_A)
    b = rng.choice(TITLE_B) if rng.random() < 0.5 else ''
    if tier == 5 and rng.random() < 0.3:
        a = '실전 모의고사'
    return a + b


def make_tags(cfg):
    ms = []
    for c, m in cfg['sections']:
        lab = METER_TAG[m]
        if not ms or ms[-1] != lab:
            ms.append(lab)
    tags = ['/'.join(ms), '복합 출제']
    if cfg['key_changes']:
        tags.append('조바꿈')
    if any(m in ((5, 8), (7, 8), (9, 8)) for _, m in cfg['sections']):
        tags.append('변박')
    if any(t.startswith('tup') for t in cfg['mix'].values()):
        tags.append('잇단음표')
    return tags


MOCK_PIECES = build_configs()


# ---------------------------------------------------------------------------
# 2026-12-03 추가 — 플랫 3개조(E♭, 3f) 집중 모의고사 M201~M300 (파일 1201~1300)
#   대금에서 가장 기본이 되는 조표 하나만으로 시험을 치르고 싶을 때 쓰는 100곡.
#   조표는 곡 전체 3f 로 고정하고(조바꿈 없음), 대신 리듬·변박·역취·임시표·다이나믹·
#   꾸밈표를 tier 안에서 최대한 섞어 '무엇이 나올지 모르는' 시험으로 만든다.
# ---------------------------------------------------------------------------
# 2026-12-03 — M201~M208 은 tier 0(진짜 입문: 박자 하나·변박 0~1·장식음 절제)으로 바꿨다.
#   부이 검수 지적: M201(★1.0)이 변박 3회·장식음 24음으로 '가장 낮음' 입문에 비해 과했다.
EB_TIER_PLAN = ([0] * 8 + [2] * 18 + [3] * 34 + [4] * 30 + [5] * 10)

# 새 100곡의 별점 — 1.0~5.0 을 0.5 단위로 고르게 (합 100)
TARGET_STARS_EB = ([1.0] * 8 + [1.5] * 9 + [2.0] * 11 + [2.5] * 12 + [3.0] * 14
                   + [3.5] * 14 + [4.0] * 13 + [4.5] * 11 + [5.0] * 8)

EB_TITLE = ['E♭의 흐름', '플랫 셋 변박', '3f 잇단음표', 'E♭ 역취의 결', '플랫 셋 붓점',
            'E♭ 엇박', '3f 도약', 'E♭의 결', '플랫 셋 모의고사', 'E♭ 셈의 시험',
            '3f 엇박과 붓점', 'E♭ 실전 모의고사']


def build_eb_configs():
    """M201~M300 — 모두 E♭(3f), 조바꿈 없이 리듬·표현만으로 난이도를 만든다."""
    out = []
    for i, tier in enumerate(EB_TIER_PLAN):
        n = 201 + i
        for attempt in range(600):
            rng = random.Random(95000 + n * 139 + attempt)
            secs = sample_sections(tier, rng)
            total = sum(c for c, _ in secs)
            if not (40 <= total <= 58):
                continue
            lines = plan_lines(secs, total)
            if not lines:
                continue
            key = 'Eb'
            starts_all = [sum(c for c, _ in secs[:k]) + 1 for k in range(1, len(secs))]
            base_lo, base_hi = BASE_BPM[tier]
            bpm0 = rng.choice([b for b in range(base_lo, base_hi + 1, 2)])
            tempos = {1: bpm0}
            for st in starts_all:
                if rng.random() < (0.3 if tier <= 2 else 0.55):
                    bpm = max(52, min(122, bpm0 + rng.choice([-12, -8, -4, 4, 8, 12])))
                    tempos[st] = bpm
            recipe, meter_of = make_recipe(rng, secs, tier)
            # tier 3 이상은 5·6·7연음과 32분을 한 곡에 더 밀어 넣는다
            if tier >= 4:
                for tag in ('tup6', 'run32', 'tup5b', 'tup7'):
                    ok_m = ((4, 4), (3, 4), (2, 4))
                    cands = [m for m in range(2, total) if m not in recipe
                             and meter_of[m] in ok_m
                             and all(abs(m - u) > 1 for u in recipe)]
                    if cands and rng.random() < (0.9 if tag != 'tup7' else 0.6):
                        m = rng.choice(cands)
                        recipe[m] = tag
            peak, low = {}, {}
            peaks = pick_measure(rng, total, lambda m: True, set(), 2 if tier >= 4 else 1)
            for m in peaks:
                if tier >= 2:
                    peak[m] = 89 if tier >= 3 else 87
            if tier >= 2:
                lows = pick_measure(rng, total, lambda m: True, set(peaks), 2 if tier >= 3 else 1)
                for m in lows:
                    low[m] = 58 if tier >= 3 else 60
            octave_seq = []
            if tier >= 3 and len(secs) >= 4 and rng.random() < 0.55:
                octave_seq = [starts_all[len(starts_all) // 2]]
            # 다이나믹 — 곡 안에서 두세 번 바뀌게 (p → mf → f → p)
            dyn_marks = ['p', 'mp', 'mf', 'f']
            dyn = {1: dyn_marks[min(3, tier - 1)] if tier >= 1 else 'mp'}
            pool_starts = [s for s in starts_all if s > 1]
            for st in rng.sample(pool_starts, min(len(pool_starts), rng.randint(2, 3))) if pool_starts else []:
                dyn[st] = rng.choice(dyn_marks)
            words = {}
            for st in starts_all:
                if st in tempos and st > 1:
                    words[st - 1] = ['rit.' if tempos[st] < bpm0 else 'accel.']
            cfg = dict(
                no=BASE_NO + n, m=f'M{201 + i:03d}', tier=tier, mock=True, eb=True,
                level='고급' if tier >= 4 else ('기초' if tier == 0 else '중급'),
                key=key, seed=81000 + n * 983, sections=secs, lines=lines,
                tempos=tempos, dynamics=dyn,
                key_changes={},
                seq=0.28 if tier >= 4 else (0.2 if tier == 3 else (0.06 if tier == 0 else 0.1)),
                midi_range=(58, 88) if tier >= 3 else ((59, 87) if tier == 2 else
                                                       ((60, 80) if tier == 0 else (60, 85))),
                max_interval={0: 3, 1: 4, 2: 5, 3: 6, 4: 7, 5: 8}[tier],
                **({'grace_p': 0.10} if tier == 0 else {}),
                peak=peak, low=low, octave_seq=octave_seq,
                subito=([] if tier < 4 else peaks[:1]),
                sf=([] if tier < 3 else pick_measure(rng, total, lambda m: True, set(peaks), 2)),
                words=words, mix=recipe, gid=301 + i,
                # 2026-12-05 — M201~208(tier 0 입문)도 역취를 소량 허용(B♭5~C6 한 구간).
                # 입문 곡의 기본 음역(60~80)은 그대로 두고 역취 프레이즈에서만 올라간다.
                yeok_top=(84 if tier == 0 else 89), no_yeok=False, yeok_natural=True,
                yeok_phrases=((1, 2) if tier >= 3 else (1, 1)),
                stem_fix=True, title='', tags=[])
            problems = g.check_line_plan(cfg)
            if problems:
                continue
            cfg['title'] = make_eb_title(rng, tier)
            cfg['tags'] = make_tags(cfg) + ['♭×3']
            break
        else:
            raise RuntimeError(f'M{n:03d}: 구성 실패')
        out.append(cfg)
    return out


EB_TITLE_0 = ['E♭ 첫걸음', '플랫 셋 기초', 'E♭ 기초의 흐름', '3f 입문 모의고사']


def make_eb_title(rng, tier):
    if tier == 0:
        return rng.choice(EB_TITLE_0)
    if tier == 5 and rng.random() < 0.4:
        return 'E♭ 실전 모의고사'
    return rng.choice(EB_TITLE)


MOCK_PIECES += build_eb_configs()


# ---------------------------------------------------------------------------
# 2. 생성기 확장 — 마디마다 다른 리듬 성격(recipe)을 골라 섞는다
# ---------------------------------------------------------------------------
class MockBuilder(g.PieceBuilder):
    """gen_scores.PieceBuilder + 곡별 리듬 배합표(cfg['mix']).

    8마디 주기로 같은 성격만 되풀이하던 tags_for 대신, 마디마다 배합표의 성격을 쓴다.
    배합표가 없는 곡(cfg['mix'] 없음)은 기존 생성기와 완전히 같게 동작한다.
    """

    def pick_pattern(self, meter, pref_tags, cadence=False, groups=None):
        if cadence or 'mix' not in self.cfg:
            return super().pick_pattern(meter, pref_tags, cadence=cadence, groups=groups)
        self._pi = getattr(self, '_pi', 0) + 1
        mnum = self._pi
        tag = self.cfg['mix'].get(mnum, '')
        r = self.rng
        if groups:
            pool = [p for p in g.group_pool(meter, tuple(groups))]
            cands = [p for p in pool if p[1] in ('rest_mid', 'rest_start')] if tag in (
                'rest_mid', 'rest_start') else pool
            if not cands:
                cands = pool
            cands2 = [p for p in cands if p[0] != self.prev_pattern] or cands
            txt = r.choice(cands2)[0]
            self.prev_pattern = txt
            return txt
        pool = None
        if tag.startswith('tup') and meter in g.TUPLET_POOLS:
            cands = [p for p in g.TUPLET_POOLS[meter] if p[1] == tag]
            if not cands:
                cands = [p for p in g.TUPLET_POOLS[meter] if p[1].startswith('tup5')]
            if cands:
                pool = cands
        if pool is None:
            base = g.POOLS[meter]
            cands = [p for p in base if p[1] == tag]
            # 2026-12-04 — 붓점 마디에 두 박 당김·붓점(e q e · dq e)도 섞는다
            # (입문 단계 tier1 은 제외 — 한 박 결만 익히는 구간이다)
            if tag == 'dot16' and self.cfg.get('tier', 0) >= 2:
                cands = cands + [p for p in base if p[1] == 'sync']
            if not cands:
                cands = base
            pool = cands
        cands2 = [p for p in pool if p[0] != self.prev_pattern] or pool
        txt = r.choice(cands2)[0]
        self.prev_pattern = txt
        return txt


g.PieceBuilder = MockBuilder


# ---------------------------------------------------------------------------
# 3. 난이도 — 실제 악보 데이터에서 잰다
# ---------------------------------------------------------------------------
def clamp01(x):
    return max(0.0, min(1.0, x))


def key_difficulty(cfg):
    """대금 조표 난이도 — 곡의 조와 중간에 지나가는 조 가운데 가장 어려운 것을 쓴다."""
    keys = [cfg['key']] + list(cfg['key_changes'].values())
    d = max(KEY_DIFF[k] for k in keys)
    if any(KEY_DIFF[k] >= 0.9 for k in cfg['key_changes'].values()):
        d = min(1.0, d + 0.05)          # 곡 중간에 C·샵조로 넘어가는 것 자체가 극상
    return d


def measure_metrics(cfg, mxs):
    notes = []
    tuples = 0
    tuples5 = 0
    tup_bars = 0
    tup5_bars = 0
    accs = 0
    ties = 0
    leaps = 0
    graces = 0
    mords = 0
    trills = 0
    prev_midi = None
    rest_on_beat = 0
    for mx in mxs:
        items = mx['items']
        bar_tup = bar_tup5 = False
        beat_bounds = g.beat_bounds(mx['meter'], mx.get('groups'))
        t = 0
        for it in items:
            if it.get('grace'):
                graces += 1
                continue
            if it['rest']:
                if t not in (0,) and t in beat_bounds[:-1]:
                    rest_on_beat += 1
                t += it['dur']
                continue
            midi = g.midi_of(*it['pitch'])
            notes.append(midi)
            if it.get('tup'):
                tuples += 1
                bar_tup = True
                if (it['tup'] or (3, 2))[0] >= 5:
                    tuples5 += 1
                    bar_tup5 = True
            if it.get('acc'):
                accs += 1
            if it.get('tie'):
                ties += 1
            if it.get('trill'):
                trills += 1
            if it.get('mordent') or it.get('mordent_low'):
                mords += 1
            if prev_midi is not None and abs(midi - prev_midi) >= 7:
                leaps += 1
            prev_midi = midi
            t += it['dur']
        tup_bars += bar_tup
        tup5_bars += bar_tup5
    n = max(1, len(notes))
    meters = [m for _, m in cfg['sections']]
    meter_changes = sum(1 for a, b in zip(meters, meters[1:]) if a != b)
    meter_of = [m for c, m in cfg['sections'] for _ in range(c)]
    odd = sum(1 for m in meter_of if m in ((5, 8), (7, 8), (9, 8)))
    yeok = sum(1 for x in notes if g.YEOK_LO <= x <= g.YEOK_HI)
    low = sum(1 for x in notes if x <= g.LOW_REG_MAX)
    tempos = [cfg['tempos'][k] for k in sorted(cfg['tempos'])]
    return dict(
        notes=n, bpm=max(tempos), tempo_changes=len(tempos) - 1,
        key=cfg['key'], key_diff=key_difficulty(cfg),
        meter_changes=meter_changes, odd_bars=odd, odd_share=odd / max(1, len(meter_of)),
        key_changes=len(cfg['key_changes']),
        acc_pct=100.0 * accs / n, yeok_pct=100.0 * yeok / n, low_pct=100.0 * low / n,
        tup_pct=100.0 * tuples / n, tup_bars=tup_bars,
        tup5_pct=100.0 * tuples5 / n, tup5_bars=tup5_bars,
        sync_pct=100.0 * (ties + rest_on_beat) / n,
        leap_pct=100.0 * leaps / n, orn_pct=100.0 * (graces + mords + trills) / n,
        graces=graces, mords=mords, trills=trills,
        bars=sum(c for c, _ in cfg['sections']),
        lo=min(notes) if notes else 58, hi=max(notes) if notes else 58,
    )


def raw_score(mt):
    z = clamp01
    # 2026-12-02 대금 조성 난이도(♭3·♭4 기본 → ♭5·♭1 → C·샵조 극상)를 0.09 로 반영하고
    # 나머지 항목을 고루 줄여 합이 1 에 가깝게 유지한다.
    parts = [
        (0.07, z((mt['bpm'] - 60) / 56.0)),
        (0.09, z(mt['meter_changes'] / 6.0)),
        (0.09, z(mt['odd_share'] / 0.5)),
        (0.06, z(mt['key_changes'] / 2.0)),
        (0.09, z(mt['acc_pct'] / 12.0)),
        (0.08, z(mt['yeok_pct'] / 30.0)),
        (0.04, z(mt['low_pct'] / 12.0)),
        (0.04, z(mt['tup_pct'] / 14.0)),
        (0.07, z(mt['tup5_pct'] / 8.0)),
        (0.09, z(mt['sync_pct'] / 16.0)),
        (0.08, z(mt['leap_pct'] / 16.0)),
        (0.06, z(mt['orn_pct'] / 14.0)),
        (0.05, z(mt['tempo_changes'] / 4.0)),
        (0.04, z((mt['bars'] - 40) / 16.0)),
        (0.09, mt['key_diff']),
    ]
    return 1.0 + 4.0 * sum(w * v for w, v in parts)


STAR_LABEL = {1.0: '아주 쉬움', 1.5: '쉬움', 2.0: '기초', 2.5: '기초 이상', 3.0: '중간',
              3.5: '중간 이상', 4.0: '어려움', 4.5: '매우 어려움', 5.0: '최상급'}
STAR_TXT = {s: '★' * int(s) + '☆' * (5 - int(s)) for s in STAR_LABEL}


def evaluation(mt):
    bits = []
    if mt['meter_changes']:
        bits.append(f'변박 {mt["meter_changes"]}회')
    if mt['key_changes']:
        bits.append(f'조바꿈 {mt["key_changes"]}회')
    if mt['tup5_bars']:
        bits.append(f'5·6·7잇단 {mt["tup5_bars"]}마디')
    elif mt['tup_bars'] >= 4:
        bits.append(f'3연음 {mt["tup_bars"]}마디')
    if mt['yeok_pct'] >= 4:
        bits.append(f'역취 {mt["yeok_pct"]:.0f}%')
    if mt['sync_pct'] >= 6:
        bits.append(f'당김·붙임 {mt["sync_pct"]:.0f}%')
    if mt['mords'] + mt['trills'] >= 5:
        bits.append(f'모르덴트·트릴 {mt["mords"] + mt["trills"]}곳')
    elif mt['graces'] >= 10:
        bits.append(f'장식음 {mt["graces"]}음')
    if mt['leap_pct'] >= 8:
        bits.append(f'5도↑ 도약 {mt["leap_pct"]:.0f}%')
    if not bits:
        bits.append('순차 위주의 기본 리듬')
    return ' · '.join(bits[:4])


def focus_text(cfg, mt):
    bits = [f'{note_name(mt["lo"])}~{note_name(mt["hi"])}']
    if mt['meter_changes']:
        bits.append(f'변박 {mt["meter_changes"]}회')
    if mt['key_changes']:
        bits.append(f'조바꿈 {mt["key_changes"]}회')
    if mt['yeok_pct'] >= 3:
        bits.append(f'역취 {mt["yeok_pct"]:.0f}%')
    return ' · '.join(bits)


PC = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']


def note_name(midi):
    return f'{PC[midi % 12]}{midi // 12 - 1}'


# ---------------------------------------------------------------------------
# 4. 조판 + mock.json / data/mock.js
# ---------------------------------------------------------------------------
def meters_label(sections):
    labels = []
    for c, m in sections:
        l = g.METER_LABEL[m]
        if not labels or labels[-1] != l:
            labels.append(l)
    return labels


def build_one(cfg):
    br = g.line_breaks(cfg)
    total = g.piece_total(cfg)
    xml, b, mxs = g.build_piece(cfg, breaks_at=br)
    g.validate_xml(xml, cfg)
    assert '<down-bow' not in xml and '<up-bow' not in xml
    counts = g.system_measure_counts(xml, g.LAYOUT)
    if counts != g.line_counts(br, total):
        raise RuntimeError(f'{cfg["m"]}: 줄 마디 수 {counts} != 계획 {g.line_counts(br, total)}')
    return xml, mxs


def render_one(cfg, xml):
    png, pdf, size = g.render(xml, cfg['no'], SCORES, layout=dict(breaks='encoded'),
                              total=g.piece_total(cfg), label=cfg['m'])
    im = Image.open(png)
    th = im.convert('RGB')
    th.thumbnail((560, 800), Image.LANCZOS)
    th.save(os.path.join(THUMBS, f"{cfg['no']:03d}.jpg"), quality=82, optimize=True)
    return png, pdf


def load_rows():
    path = os.path.join(REPO, 'tools', 'source', 'mock.json')
    if os.path.exists(path):
        return {r['no']: r for r in json.load(open(path, encoding='utf-8'))}
    return {}


def save_rows(rows):
    rows = sorted(rows, key=lambda r: r['no'])
    with open(os.path.join(REPO, 'tools', 'source', 'mock.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    with open(os.path.join(REPO, 'data', 'mock.js'), 'w', encoding='utf-8') as f:
        f.write('/* 자동 생성: tools/gen_mock200.py */\nwindow.MOCKS = ')
        json.dump(rows, f, ensure_ascii=False, indent=1)
        f.write(';\n')


def finalize():
    """저장된 raw 점수(1~5)로 별 0.5 단위를 각 묶음 안에서 고르게 나눈다.

    M001~M200 은 처음 붙인 별(2026-12-02)을 그대로 두고, 새로 더한 M201~M300 만
    TARGET_STARS_EB 로 나눈다 — 이미 검수된 200곡의 별이 흔들리지 않게 한다.
    """
    rows = load_rows()
    if len(rows) != len(MOCK_PIECES):
        raise RuntimeError(f'mock.json 에 {len(rows)}곡 — {len(MOCK_PIECES)}곡이 아니다')
    tier_of = {c['no']: c['tier'] for c in MOCK_PIECES}
    eb_from = BASE_NO + 201
    old = [r for r in rows.values() if r['no'] < eb_from]
    new = [r for r in rows.values() if r['no'] >= eb_from]
    if old and any(not r.get('stars') for r in old):
        order = sorted(old, key=lambda r: (tier_of.get(r['no'], 3), r.get('raw', 3.0), r['no']))
        for row, star in zip(order, sorted(TARGET_STARS)):
            row['stars'] = star
            row['starText'] = STAR_TXT[star]
            row['diff'] = STAR_LABEL[star]
    if new:
        order = sorted(new, key=lambda r: (tier_of.get(r['no'], 3), r.get('raw', 3.0), r['no']))
        for row, star in zip(order, sorted(TARGET_STARS_EB)):
            row['stars'] = star
            row['starText'] = STAR_TXT[star]
            row['diff'] = STAR_LABEL[star]
    save_rows(rows.values())
    dist = collections.Counter(r['stars'] for r in rows.values())
    print('별 분포', dict(sorted(dist.items())))
    by_tier = collections.defaultdict(collections.Counter)
    for cfg in MOCK_PIECES:
        row = rows.get(cfg['no'])
        if row:
            by_tier[cfg['tier']][row['stars']] += 1
    for t in sorted(by_tier):
        print(f'  설계 tier {t}:', dict(sorted(by_tier[t].items())))


def refresh_meta():
    """조판은 그대로 두고 악보 데이터에서 다시 잰 값(평가·별점·줄)만 갱신한다."""
    rows = load_rows()
    for cfg in MOCK_PIECES:
        if cfg['no'] not in rows:
            continue
        xml, mxs = build_one(cfg)
        mt = measure_metrics(cfg, mxs)
        row = rows[cfg['no']]
        row.update(dict(
            bars=mt['bars'], lines=g.line_counts(g.line_breaks(cfg), mt['bars']),
            focus=focus_text(cfg, mt), evaluation=evaluation(mt),
            tags=make_tags(cfg), mod=bool(cfg['key_changes']),
            rng=[mt['lo'], mt['hi']], raw=round(raw_score(mt), 3)))
    save_rows(rows.values())
    finalize()


def main(only=None):
    os.makedirs(SCORES, exist_ok=True)
    os.makedirs(THUMBS, exist_ok=True)
    rows = load_rows()
    t0 = time.time()
    for cfg in MOCK_PIECES:
        if only and cfg['no'] not in only:
            continue
        xml, mxs = build_one(cfg)
        mt = measure_metrics(cfg, mxs)
        row = dict(
            no=cfg['no'], m=cfg['m'], mock=True, stars=rows.get(cfg['no'], {}).get('stars', 0.0),
            title=cfg['title'], level='모의고사',
            key=g.KEY_LABEL[cfg['key']], fifths=g.KEY_FIFTHS[cfg['key']],
            meters=meters_label(cfg['sections']),
            tempos=[cfg['tempos'][k] for k in sorted(cfg['tempos'])],
            bars=mt['bars'], lines=g.line_counts(g.line_breaks(cfg), mt['bars']),
            focus=focus_text(cfg, mt), evaluation=evaluation(mt),
            tags=make_tags(cfg), mod=bool(cfg['key_changes']),
            rng=[mt['lo'], mt['hi']], raw=round(raw_score(mt), 3),
            image=f"scores/{cfg['no']:03d}.png?v={MOCK_VER}",
            pdf=f"scores/{cfg['no']:03d}.pdf?v={MOCK_VER}",
            thumb=f"scores/thumb/{cfg['no']:03d}.jpg?v={MOCK_VER}")
        render_one(cfg, xml)
        rows[cfg['no']] = row
        save_rows(rows.values())
        print(f"{cfg['m']} {cfg['tier']} {row['key']:2s} {'/'.join(row['meters'])[:26]:26s} "
              f"{row['bars']}마디 {mt['notes']}음 raw {row['raw']}", flush=True)
    if len(rows) == len(MOCK_PIECES) and not only:
        finalize()          # 일부만 다시 조판했을 때는 별점을 건드리지 않는다
    print('elapsed', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--plan' in args:
        for cfg in MOCK_PIECES:
            problems = g.check_line_plan(cfg)
            if problems:
                print(cfg['m'], problems)
                break
            xml, mxs = build_one(cfg)
        print('구성 검사 통과', len(MOCK_PIECES), '곡')
        sys.exit(0)
    if '--meta' in args:
        refresh_meta()
        sys.exit(0)
    if '--stars' in args:
        finalize()
        sys.exit(0)
    only = [int(x) for x in args if x.isdigit()] or None
    main(only)
