#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""대금 실전 연습 100곡 — P001~P100 (파일 1301~1400).

실전 악보(창작악단·국립국악관현악단 초견, 독주곡 《숨·생·시》·《풀꽃》·《새》,
이생강류 대금산조)에서 실제로 나오는 리듬을 **플랫 3개조(E♭, 3f) 하나 안에서**
단계별로 연습하는 100곡. 조표는 곡 전체 3f 로 고정하고, 단계마다 다른 실전 리듬을
10곡씩 몰아 둔다.

  P001~010  실전 기본 — 붓점(점8분+16분)·당김음·엇박 쉼표·3연음
  P011~020  굿거리·세마치 — 6/8·9/8·12/8·3/4 의 두 박·세 박 결, 부점
  P021~030  자진모리 12/8 — 점4분 걷기, 당김, 한 박 5연음
  P031~040  5/8·7/8 변박 — 3+2 · 2+3 · 3+2+2 · 2+3+2 · 2+2+3
  P041~050  5연음 — 한 박(16분 5:4)·두 박(8분 5:4)·6/8 5:6
  P051~060  6·7연음과 32분 패시지
  P061~070  9연음 — 느린 6/8·9/8·12/8·4/4 에서 한 박 아홉
  P071~080  역취 프레이즈 — B5~E♭6 를 프레이즈째 지나기, 저취 도약
  P081~090  임시표·반음 진행 — 어긋난 운지, 모르덴트·트릴 많은 결
  P091~100  실전 종합 — 네~여섯 박자, 연음·변박·역취를 한 곡에

2026-12-03 난이도 사다리 개편
  단계 안 10곡을 k=1~10 으로 두고, k 가 커질수록
    - 박자 구간 수(변박 횟수)   segs  : 1 → 4~8
    - 장식음 밀도(grace_p)      grace : 0.05 → 0.28~
    - 최고 템포                 bpm   : 단계 구간 안에서 k 에 비례
    - 음역 상한                 hi    : 입문은 F5~G5, 올라가며 E♭6
    - 잇단 마디 수              sig_scale
  를 함께 올린다. 만든 뒤 **실측 난이도 지수(rate_lib.abs_index) 순으로 다시 줄을
  세우고 P 번호를 새로 매긴다** — 단계 안에서 번호가 올라가면 난이도도 오르고,
  단계 마지막 곡이 그 단계의 상한이 된다.

생성기는 모의고사(gen_mock200)와 같다 — 곡마다 마디별 리듬 배합표(cfg['mix'])를
정해 MockBuilder 로 조판하고, 계량·평가·조판 함수를 그대로 쓴다.

출력
  scores/1301.png ~ 1400.png · .pdf · thumb/1301.jpg …
  data/tl/1301.json …     (tools/extract_timeline_mock.py 가 같이 뽑는다)
  real.json · data/real.js (window.REALS)

usage
  python3 tools/gen_real100.py --plan          # 구성만 검사 (난이도 사다리 표)
  python3 tools/gen_real100.py                # 100곡 전부 조판
  python3 tools/gen_real100.py 1301 1302      # 곡 지정
  python3 tools/gen_real100.py --stars        # 별점만 다시 매기기
"""
import os, sys, json, re, random, time, collections

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import gen_mock200 as gm          # MockBuilder · 계량 · 평가 · 조판 도우미
import rate_lib as R
import extract_timeline as et

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SCORES = os.path.join(REPO, 'scores')
THUMBS = os.path.join(SCORES, 'thumb')
REAL_VER = 7      # 3: 16분쉼표 다변화 · 5: 역취 꼭짓점 파6 · 6: 파6을 E♭6의 90% ·
                  # 7: 파6 60% + 전 구간 역취(B♭5~)·역취 프레이즈 두세 구간·앞뒤 분산
YEOK_MIN_TOP = 82  # 역취 상한이 B♭5 아래면 역취 프레이즈를 넣지 않는다
BASE_NO = 1300


def pool(*items):
    out = []
    for m, n in items:
        out += [m] * n
    return out


# 단계 정의
#   segs      : k(0~9) 별 박자 구간 수 → 변박 횟수 = segs - 1
#   grace     : k 별 장식음 붙는 마디 비율(grace_p)
#   hi        : k 별 음역 상한(midi)
#   sig_scale : k 별 대표 리듬(잇단 포함) 마디 수 배율
#   star      : 그 단계가 차지하는 별점 구간 (시작, 끝)
STAGES = [
    dict(key='basic', name='실전 기본 붓점·당김', tier=2, level='기초', dyn='mp',
         bpm=(60, 80), star=(1.0, 1.5),
         segs=[1, 1, 1, 1, 2, 2, 2, 3, 3, 3],
         grace=[0.05, 0.06, 0.08, 0.10, 0.12, 0.14, 0.16, 0.20, 0.24, 0.28],
         hi=[79, 79, 79, 79, 80, 80, 80, 81, 81, 82], yeok=84,
         sig_scale=[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
         meters=pool(((4, 4), 5), ((3, 4), 2), ((6, 8), 2), ((2, 4), 1)),
         sig=[('dot16', 3), ('rest_mid', 3), ('rest_start', 2), ('trip', 2)],
         fill=[('', 4), ('dot16', 3), ('rest_mid', 2), ('rest_start', 1), ('long', 2)]),
    dict(key='gutgeori', name='굿거리·세마치', tier=2, level='중급', dyn='mp',
         bpm=(66, 88), star=(1.5, 2.0),
         segs=[2, 2, 2, 3, 3, 3, 4, 4, 5, 5],
         grace=[0.08, 0.10, 0.12, 0.14, 0.16, 0.18, 0.20, 0.24, 0.30, 0.36],
         hi=[80, 80, 81, 81, 82, 82, 83, 83, 84, 84], yeok=84,
         sig_scale=[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
         meters=pool(((6, 8), 3), ((9, 8), 2), ((12, 8), 2), ((3, 4), 2)),
         sig=[('dot16', 4), ('trip', 3), ('rest_mid', 2)],
         fill=[('', 3), ('long', 2), ('dot16', 2), ('rest_mid', 2), ('run', 1)]),
    dict(key='jajinmori', name='자진모리 12/8', tier=3, level='중급', dyn='mf',
         bpm=(96, 118), star=(2.0, 2.5),
         segs=[2, 3, 3, 3, 4, 4, 4, 5, 5, 6],
         grace=[0.16, 0.18, 0.20, 0.22, 0.24, 0.26, 0.30, 0.32, 0.36, 0.40],
         hi=[81, 82, 82, 83, 83, 84, 84, 85, 85, 86], yeok=86,
         sig_scale=[0.8, 0.9, 0.9, 1.0, 1.0, 1.1, 1.1, 1.2, 1.3, 1.4],
         meters=pool(((12, 8), 4), ((6, 8), 2), ((9, 8), 1), ((4, 4), 1)),
         sig=[('tup5', 3), ('dot16', 3), ('rest_mid', 2)],
         fill=[('', 3), ('dot16', 2), ('run', 2), ('rest_mid', 1), ('long', 1)]),
    dict(key='byeonbak', name='5/8·7/8 변박', tier=3, level='중급', dyn='mf',
         bpm=(68, 90), star=(2.5, 3.0),
         segs=[3, 3, 4, 4, 4, 5, 5, 6, 6, 7],
         grace=[0.14, 0.16, 0.18, 0.20, 0.22, 0.24, 0.28, 0.30, 0.34, 0.38],
         hi=[81, 82, 82, 83, 83, 84, 85, 85, 86, 86], yeok=86,
         sig_scale=[0.8, 0.9, 0.9, 1.0, 1.0, 1.0, 1.1, 1.1, 1.2, 1.2],
         meters=pool(((5, 8), 3), ((7, 8), 3), ((4, 4), 2), ((3, 4), 1)),
         sig=[('dot16', 3), ('rest_mid', 3), ('', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 1), ('run', 2), ('long', 1)]),
    dict(key='five', name='5연음 실전', tier=3, level='고급', dyn='mf',
         bpm=(66, 84), star=(2.5, 3.0),
         segs=[2, 3, 3, 4, 4, 4, 5, 5, 6, 6],
         grace=[0.18, 0.20, 0.22, 0.24, 0.26, 0.28, 0.32, 0.34, 0.38, 0.42],
         hi=[82, 82, 83, 84, 84, 85, 85, 86, 86, 87], yeok=89,
         sig_scale=[0.7, 0.7, 0.8, 0.9, 1.0, 1.0, 1.1, 1.2, 1.3, 1.4],
         meters=pool(((4, 4), 3), ((3, 4), 2), ((6, 8), 2), ((12, 8), 1)),
         sig=[('tup5', 3), ('tup5b', 2), ('dot16', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 2), ('run', 1), ('tup5', 1)]),
    dict(key='sixseven', name='6·7연음과 32분', tier=4, level='고급', dyn='mf',
         bpm=(76, 96), star=(3.0, 3.5),
         segs=[3, 4, 4, 4, 5, 5, 6, 6, 7, 7],
         grace=[0.20, 0.22, 0.24, 0.26, 0.28, 0.30, 0.34, 0.36, 0.40, 0.44],
         hi=[83, 84, 84, 85, 85, 86, 86, 87, 87, 88], yeok=89,
         sig_scale=[0.6, 0.7, 0.8, 0.9, 1.0, 1.0, 1.1, 1.2, 1.3, 1.4],
         meters=pool(((4, 4), 3), ((3, 4), 2), ((2, 4), 1), ((6, 8), 2)),
         sig=[('tup6', 2), ('tup7', 2), ('run32', 2), ('dot16', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 1), ('run', 1), ('tup6', 1)]),
    dict(key='nine', name='9연음 실전', tier=4, level='고급', dyn='mp',
         bpm=(52, 60), star=(3.0, 3.5),
         segs=[3, 3, 4, 4, 5, 5, 6, 6, 7, 7],
         grace=[0.20, 0.22, 0.24, 0.26, 0.28, 0.30, 0.34, 0.36, 0.40, 0.44],
         hi=[83, 84, 84, 85, 85, 86, 86, 87, 87, 88], yeok=89,
         sig_scale=[0.6, 0.7, 0.8, 0.9, 1.0, 1.0, 1.1, 1.2, 1.3, 1.4],
         meters=pool(((12, 8), 2), ((9, 8), 2), ((6, 8), 2), ((4, 4), 2)),
         sig=[('tup9', 3), ('dot16', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 1), ('rest_mid', 1), ('long', 1), ('tup5', 1)]),
    dict(key='yeokchwi', name='역취 프레이즈', tier=4, level='고급', dyn='mf',
         bpm=(76, 100), star=(3.5, 4.0),
         segs=[3, 4, 4, 5, 5, 6, 6, 7, 8, 8],
         grace=[0.20, 0.22, 0.24, 0.26, 0.28, 0.30, 0.34, 0.36, 0.42, 0.48],
         hi=[84, 85, 86, 86, 87, 87, 88, 88, 88, 88], yeok=89,
         sig_scale=[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
         meters=pool(((4, 4), 3), ((6, 8), 2), ((5, 8), 1), ((7, 8), 1), ((3, 4), 1)),
         sig=[('dot16', 3), ('run', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('long', 1), ('rest_mid', 1)]),
    dict(key='chromatic', name='임시표·반음 진행', tier=5, level='고급', dyn='mf',
         bpm=(84, 104), star=(3.5, 4.0),
         segs=[3, 4, 4, 5, 5, 6, 7, 7, 8, 8],
         grace=[0.22, 0.24, 0.26, 0.28, 0.30, 0.32, 0.36, 0.38, 0.44, 0.50],
         hi=[85, 85, 86, 86, 87, 87, 88, 88, 88, 88], yeok=89,
         sig_scale=[1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
         meters=pool(((4, 4), 3), ((3, 4), 2), ((6, 8), 2), ((12, 8), 1)),
         sig=[('dot16', 3), ('run', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('rest_mid', 1), ('tup5', 1)]),
    dict(key='final', name='실전 종합', tier=5, level='고급', dyn='f',
         bpm=(88, 118), star=(4.0, 4.5),
         segs=[4, 5, 5, 6, 6, 7, 7, 8, 8, 9],
         grace=[0.24, 0.26, 0.28, 0.30, 0.32, 0.34, 0.38, 0.40, 0.46, 0.52],
         hi=[85, 86, 86, 87, 87, 88, 88, 88, 88, 88], yeok=89,
         sig_scale=[0.7, 0.8, 0.9, 1.0, 1.0, 1.1, 1.1, 1.2, 1.3, 1.4],
         meters=pool(((4, 4), 3), ((3, 4), 2), ((2, 4), 1), ((6, 8), 2),
                     ((9, 8), 1), ((12, 8), 2), ((5, 8), 1), ((7, 8), 1)),
         sig=[('tup5', 2), ('tup6', 1), ('dot16', 3), ('rest_mid', 2), ('run', 1)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('rest_mid', 1),
               ('tup5', 1), ('tup5b', 1)]),
]

# 단계별 보장 조건 — 그 단계의 얼굴인 리듬이 실제 악보에 몇 마디 이상 나와야 한다.
# (배합표에 적어도 조판에서 변형 묶음·마디 사정으로 빠질 수 있어, 만든 XML 로 확인한다)
# 빠른 템포에서는 6·7연음이 연주 불가로 걸러지므로(tools/gen_scores.py sanitize_fast_tuplets)
# 단계 뒤쪽(k가 큰 곡)에서는 그 요구를 낮춘다.
STAGE_NEED = {
    'jajinmori': {5: 2},
    'five': {5: 3},
    'sixseven': {6: 2},
    'nine': {9: 2},
    'final': {5: 2},
}


def need_for(key, k):
    need = dict(STAGE_NEED.get(key, {}))
    if key == 'sixseven' and k <= 3:
        need[7] = 1
    return need


def tuplet_measures(xml, n):
    """그 연음(actual-notes N)이 들어간 마디 수."""
    return sum(1 for m in re.split(r'<measure ', xml)[1:]
               if f'<actual-notes>{n}<' in m)


def sample_sections(spec, rng, k):
    """단계의 박자 풀에서 segs[k] 개 구간을 골라 42~56마디로 맞춘다."""
    pm = spec['meters']
    n = spec['segs'][k]
    if n == 1:
        pm = [(4, 4), (4, 4), (4, 4), (3, 4)]       # 한 박자 곡은 4/4·3/4 만
    meters = []
    while len(meters) < n:
        m = rng.choice(pm)
        if meters and m == meters[-1] and rng.random() < 0.92:
            continue
        meters.append(m)
    counts = []
    for m in meters:
        if m == (12, 8):
            counts.append(rng.choice([5, 5, 6, 6, 8]))
        elif m in ((5, 8), (7, 8)):
            counts.append(rng.choice([5, 6, 7]))
        elif m == (2, 4):
            counts.append(rng.choice([6, 7, 8]))
        else:
            counts.append(rng.choice([5, 6, 6, 7, 8]))
    if n == 1:
        target = 42 if meters[0] == (4, 4) else 56
    else:
        target = rng.choice([44, 48, 48, 52, 52, 56])
    secs = list(zip(counts, meters))
    total = sum(c for c, _ in secs)
    guard = 0
    while total > target and len(secs) > 4 and guard < 60:
        guard += 1
        kk = max(range(len(secs)), key=lambda i: secs[i][0])
        c, m = secs[kk]
        if c <= 4:
            break
        secs[kk] = (c - 1, m)
        total -= 1
    while total < target and guard < 160:
        guard += 1
        kk = rng.randrange(len(secs))
        c, m = secs[kk]
        if m == (12, 8) and c >= 10:
            continue
        secs[kk] = (c + 1, m)
        total += 1
    if secs[-1][1] not in ((4, 4), (3, 4)):
        secs.append((rng.choice([4, 5, 6]), (4, 4) if rng.random() < 0.6 else (3, 4)))
    return secs


def tag_ok(meter, tag):
    if tag.startswith('tup'):
        return meter in g.TUPLET_POOLS
    if tag in ('tup6', 'tup7', 'run32'):
        return meter in ((4, 4), (3, 4), (2, 4))
    return True


def build_recipe(rng, secs, spec, k):
    """단계의 대표 리듬(sig)을 앞쪽에 배치하고, 나머지 마디는 fill 분포로 채운다."""
    meter_of, total = {}, 0
    for c, m in secs:
        for _ in range(c):
            total += 1
            meter_of[total] = m
    recipe, used = {}, set()

    def place(tag):
        cands = [m for m in range(2, total) if m not in used and tag_ok(meter_of[m], tag)]
        rng.shuffle(cands)
        for m in cands:
            if all(abs(m - u) > 1 for u in used):
                recipe[m] = tag
                used.add(m)
                return True
        return False

    sc = spec['sig_scale'][k]
    for tag, n0 in spec['sig']:
        n = max(1, int(round(n0 * sc))) if sc >= 1 else max(1, int(n0 * sc))
        for _ in range(n):
            place(tag)
    bag = [t for t, n in spec['fill'] for _ in range(n)]
    for m in range(2, total):
        if m in recipe:
            continue
        tag = rng.choice(bag)
        if not tag_ok(meter_of[m], tag):
            opts = [t for t in bag if tag_ok(meter_of[m], t)]
            tag = rng.choice(opts) if opts else ''
        recipe[m] = tag
    return recipe, meter_of


def pick_marks(rng, secs, total):
    return [sum(c for c, _ in secs[:kk]) + 1 for kk in range(1, len(secs))]


def build_one_config(stage_i, k, attempt):
    """stage_i(0~9) · k(0~9) · attempt → cfg (한 곡)."""
    spec = STAGES[stage_i]
    n = stage_i * 10 + k + 1
    rng = random.Random(130000 + n * 617 + attempt)
    secs = sample_sections(spec, rng, k)
    total = sum(c for c, _ in secs)
    if not (42 <= total <= 58):
        return None
    lines = gm.plan_lines(secs, total)
    if not lines:
        return None
    starts = pick_marks(rng, secs, total)
    lo, hi = spec['bpm']
    bpm0 = lo + int(round((hi - lo) * k / 9.0))
    bpm0 = max(lo, min(hi, bpm0))
    tempos = {1: bpm0}
    for st in starts:
        if rng.random() < 0.45:
            tempos[st] = max(48, min(124, bpm0 + rng.choice([-10, -6, -4, 4, 6, 10])))
    recipe, meter_of = build_recipe(rng, secs, spec, k)
    # 다이나믹 — 2~4번 바뀐다
    marks = ['p', 'mp', 'mf', 'f']
    dyn = {1: spec['dyn']}
    picks = [s for s in starts if s > 1]
    rng.shuffle(picks)
    for st in picks[:rng.randint(2, 3)]:
        dyn[st] = rng.choice(marks)
    # 꼭짓점·저취
    basic = spec['key'] == 'basic'
    peaks = [] if (basic and k < 5) else gm.pick_measure(
        rng, total, lambda m: True, set(), 1 if spec['tier'] < 4 else 2)
    peak = {m: (min(spec['hi'][k], 89) if spec['tier'] >= 4 else
                min(spec['hi'][k], 87)) for m in peaks}
    lows = [] if (basic and k < 6) else gm.pick_measure(
        rng, total, lambda m: True, set(peaks), 2 if spec['tier'] >= 4 else 1)
    low = {m: 58 for m in lows}
    words = {}
    for st in starts:
        if st in tempos and st > 1:
            words[st - 1] = ['rit.' if tempos[st] < bpm0 else 'accel.']
    octave_seq = []
    if spec['key'] == 'chromatic' and len(starts) >= 3 and rng.random() < 0.7:
        octave_seq = [starts[len(starts) // 2]]
    cfg = dict(
        no=BASE_NO + n, m=f'P{n:03d}', real=True, tier=spec['tier'],
        level=spec['level'], stage=spec['key'], stage_name=spec['name'],
        key='Eb', seed=77000 + n * 971, sections=secs, lines=lines,
        tempos=tempos, dynamics=dyn, key_changes={},
        seq=0.3 if spec['tier'] >= 4 else 0.18,
        midi_range=(58 if not basic or k >= 6 else 60, spec['hi'][k]),
        max_interval={2: 5, 3: 6, 4: 7, 5: 8}[spec['tier']],
        peak=peak, low=low, octave_seq=octave_seq,
        subito=(peaks[:1] if spec['tier'] >= 4 else []),
        sf=(gm.pick_measure(rng, total, lambda m: True, set(peaks), 2)
            if spec['tier'] >= 4 else []),
        words=words, mix=recipe, gid=501 + n,
        grace_p=spec['grace'][k],
        yeok_top=spec.get('yeok', 88), no_yeok=spec.get('yeok', 88) < YEOK_MIN_TOP,
        yeok_natural=True,
        # 실전 입문(basic·gutgeori)은 한두 구간만 — 역취를 처음 만나는 단계라 소량.
        # 나머지 단계는 두세 구간(2026-12-05 승철 님 "전 구간 역취 연습").
        yeok_phrases=((1, 2) if spec['key'] in ('basic', 'gutgeori') else (2, 3)),
        stem_fix=True, p_chrom=(0.22 if spec['key'] == 'chromatic' else None),
        title=f"{spec['name']} {k + 1:02d}", tags=[])
    problems = g.check_line_plan(cfg)
    if problems:
        return None
    tags = ['실전 연습', spec['name']]
    ms = []
    for c, m in secs:
        lab = gm.METER_TAG[m]
        if not ms or ms[-1] != lab:
            ms.append(lab)
    tags.insert(0, '/'.join(ms))
    if any(m in ((5, 8), (7, 8), (9, 8)) for _, m in secs):
        tags.append('변박')
    if any(t.startswith('tup') for t in recipe.values()):
        tags.append('잇단음표')
    cfg['tags'] = tags
    return cfg


def dry_timeline(cfg, mxs):
    """PNG 좌표 없이 타임라인을 만든다 (rate_lib.features 용 — 좌표는 안 쓴다)."""
    total = g.piece_total(cfg)
    fake = [dict(s=1, x=0.5, y=0.5, w=0.1, h=0.1)] * total
    return et.build_timeline(cfg, total, mxs, fake, [], 1.0)


def slot_index(cfg, mxs):
    f = R.features(dry_timeline(cfg, mxs), gm.meters_label(cfg['sections']))
    return R.abs_index(f, gm.meters_label(cfg['sections']), 'E♭'), f


def build_configs():
    """단계별 10곡을 만든 뒤 실측 지수 순으로 줄을 세워 P 번호를 다시 매긴다."""
    out = []
    for si, spec in enumerate(STAGES):
        got = []
        for k in range(10):
            need = need_for(spec['key'], k)
            cfg = None
            for attempt in range(800):
                c = build_one_config(si, k, attempt)
                if not c:
                    continue
                if need:
                    xml, mxs = gm.build_one(c)
                    if not all(tuplet_measures(xml, n) >= m for n, m in need.items()):
                        continue
                    c['_xml'], c['_mxs'] = xml, mxs
                cfg = c
                break
            if not cfg:
                raise RuntimeError(f"P{si * 10 + k + 1:03d}: 구성 실패")
            got.append(cfg)
        scored = []
        for c in got:
            if '_mxs' not in c:
                c['_xml'], c['_mxs'] = gm.build_one(c)
            idx, f = slot_index(c, c['_mxs'])
            scored.append((idx, c['no'], c, f))
        scored.sort(key=lambda t: (t[0], t[1]))
        for i, (idx, _no, c, f) in enumerate(scored):
            c['m'] = f"P{si * 10 + i + 1:03d}"
            c['title'] = f"{spec['name']} {i + 1:02d}"
            c['_idx'] = idx
            c['_feat'] = f
        out.extend([t[2] for t in scored])
    return out


REAL_PIECES = None


def real_pieces():
    """100곡 구성을 처음 쓸 때 한 번만 만든다."""
    global REAL_PIECES
    if REAL_PIECES is None:
        REAL_PIECES = build_configs()
    return REAL_PIECES


# ---------------------------------------------------------------------------
# 조판 · real.json
# ---------------------------------------------------------------------------
def load_rows():
    path = os.path.join(REPO, 'tools', 'source', 'real.json')
    if os.path.exists(path):
        return {r['no']: r for r in json.load(open(path, encoding='utf-8'))}
    return {}


def save_rows(rows):
    rows = sorted(rows, key=lambda r: r['no'])
    with open(os.path.join(REPO, 'tools', 'source', 'real.json'), 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    with open(os.path.join(REPO, 'data', 'real.js'), 'w', encoding='utf-8') as f:
        f.write('/* 자동 생성: tools/gen_real100.py */\nwindow.REALS = ')
        json.dump(rows, f, ensure_ascii=False, indent=1)
        f.write(';\n')


def make_row(cfg, mt, stars=0.0):
    return dict(
        no=cfg['no'], p=cfg['m'], real=True, stars=stars,
        title=cfg['title'], stage=cfg['stage'], stageName=cfg['stage_name'],
        level='실전 연습',
        key=g.KEY_LABEL[cfg['key']], fifths=g.KEY_FIFTHS[cfg['key']],
        meters=gm.meters_label(cfg['sections']),
        tempos=[cfg['tempos'][k] for k in sorted(cfg['tempos'])],
        bars=mt['bars'], lines=g.line_counts(g.line_breaks(cfg), mt['bars']),
        focus=gm.focus_text(cfg, mt), evaluation=gm.evaluation(mt),
        tags=cfg['tags'], mod=bool(cfg['key_changes']),
        rng=[mt['lo'], mt['hi']], raw=round(gm.raw_score(mt), 3),
        image=f"scores/{cfg['no']}.png?v={REAL_VER}",
        pdf=f"scores/{cfg['no']}.pdf?v={REAL_VER}",
        thumb=f"scores/thumb/{cfg['no']}.jpg?v={REAL_VER}")


def render_one(cfg, xml):
    return gm.render_one(cfg, xml)


def finalize(rows):
    """단계 안에서 P 번호 순으로 별점을 사다리처럼 올린다.

    P 번호는 이미 실측 지수 순서이므로, 그 단계가 차지하는 별점 구간
    (spec['star']) 안에서 10곡을 고르게 나눠 붙인다. 변박 바닥은 그 위에 덮는다.
    """
    by = collections.defaultdict(list)
    for r in rows.values():
        by[r['stage']].append(r)
    for spec in STAGES:
        items = sorted(by[spec['key']], key=lambda r: int(r['p'][1:]))
        lo, hi = spec['star']
        n = len(items)
        prev = 0.0
        for i, row in enumerate(items):
            byeon = max(0, len(row['meters']) - 1)
            star = round((lo + (hi - lo) * (i / max(1, n - 1))) * 2) / 2
            star = max(star, R.byeon_floor(byeon))
            if any(m in ('5/8', '7/8') for m in row['meters']):
                star = max(star, 2.5)
            star = max(1.0, min(5.0, star))
            star = max(star, prev)          # 단계 안 비내림 (바닥에 걸린 곡이 뒤를 끌어올린다)
            prev = star
            row['stars'] = star
            row['starText'] = gm.STAR_TXT[star]
            row['diff'] = gm.STAR_LABEL[star]
            row['byeon'] = byeon
    return rows


def main(only=None):
    os.makedirs(SCORES, exist_ok=True)
    os.makedirs(THUMBS, exist_ok=True)
    rows = load_rows()
    t0 = time.time()
    for cfg in real_pieces():
        if only and cfg['no'] not in only:
            continue
        xml, mxs = cfg.get('_xml'), cfg.get('_mxs')
        if xml is None:
            xml, mxs = gm.build_one(cfg)
        mt = gm.measure_metrics(cfg, mxs)
        row = make_row(cfg, mt, rows.get(cfg['no'], {}).get('stars', 0.0))
        row['byeon'] = mt['meter_changes']
        row['idx'] = cfg.get('_idx', 0.0)
        gm.render_one(cfg, xml)
        rows[cfg['no']] = row
        save_rows(rows.values())
        print(f"{cfg['m']} {cfg['stage'][:10]:10s} {row['key']:2s} "
              f"{'/'.join(row['meters'])[:24]:24s} {row['bars']}마디 {mt['notes']}음 "
              f"변박 {row['byeon']} 지수 {row['idx']} raw {row['raw']}", flush=True)
    if len(rows) == len(real_pieces()):
        rows = finalize(rows)
        save_rows(rows.values())
        dist = collections.Counter(r['stars'] for r in rows.values())
        print('별 분포', dict({k: dist[k] for k in sorted(dist)}))
        by_stage = collections.defaultdict(collections.Counter)
        for r in rows.values():
            by_stage[r['stage']][r['stars']] += 1
        for s in STAGES:
            print(f"  {s['name']}:", dict(sorted(by_stage[s['key']].items())))
    print('elapsed', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    args = sys.argv[1:]
    if '--plan' in args:
        for si, spec in enumerate(STAGES):
            rows = sorted([c for c in real_pieces() if c['stage'] == spec['key']],
                          key=lambda c: c['m'])
            print(f"\n{spec['key']} ({spec['name']}) 별 {spec['star']}")
            for c in rows:
                f = c['_feat']
                print(f"  {c['m']} {len(c['sections']):2d}구간 변박{max(0, len(gm.meters_label(c['sections'])) - 1):2d} "
                      f"장식 {f['grace']:3d} 잇단 {f['tup']:2d} 템포 {f['tempoMax']:3d} "
                      f"음역 {R.note_name(f['lo'])}~{R.note_name(f['hi'])} 지수 {c['_idx']:5.1f}")
        print('\n구성 검사 통과', len(real_pieces()), '곡')
        sys.exit(0)
    if '--stars' in args:
        rows = load_rows()
        if len(rows) != len(real_pieces()):
            raise SystemExit(f'real.json 에 {len(rows)}곡')
        save_rows(finalize(rows).values())
        print('별점 갱신')
        sys.exit(0)
    only = [int(x) for x in args if x.isdigit()] or None
    main(only)
