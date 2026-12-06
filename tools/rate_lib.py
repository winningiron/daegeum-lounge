# -*- coding: utf-8 -*-
"""곡 난이도 지표·별점 산식 (실전·모의고사 250곡 공용).

타임라인(data/tl/NNN.json)과 곡 메타(조표·박자)만 보고 다음을 센다.
  - 역취 비중(%)            : B♭5(역취의 첫 음) 이상 음 / 본음
  - 5도 이상 도약(%)        : 이웃 본음 사이 7반음 이상
  - 잇단음표 마디 수        : 한 박을 5·6·7·9로 나눈 음이 있는 마디
  - 당김·붙임 비중(%)       : 점8분(0.75박)·16분(0.25박) 음 / 본음
  - 장식음 수               : 앞꾸밈음·모르덴트·트릴로 찍힌 짧은 음(v=1)
  - 불균등 박자             : 5/8·7/8 포함, 9/8, 박자 종류 수
  - 템포                    : 최고 템포와 최고-최저 폭
  - 조표 난이도             : 대금에서 E♭(0) ~ D(1.7)
  - 최단음(ms)              : 가장 짧은 본음 길이

난이도 지수(0~100) = 위 지표를 고정 눈금으로 0~1 로 나눠 가중 합한다
(2026-12-03 v3 — 곡 집합에 따라 눈금이 흔들리던 순위 정규화를 없애고,
 변박(박자가 바뀌는 횟수)을 정식 지표로 넣었다).
별점 = 250곡 전체를 지수 순으로 1.0~5.0 에 고르게 나눈 칸(한 칸 14~32곡, recalc_practice).
       바닥: 변박 3회 이상 최소 2.0 · 5회 이상 2.5 · 7회 이상 3.0,
       불균등 박자 곡 최소 2.5, 역취 25% 이상 곡 최소 3.5.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

KEY_DIFF = {'E♭': 0.0, 'B♭': 0.2, 'A♭': 0.4, 'D♭': 0.7, 'F': 0.9, 'C': 1.3, 'G': 1.5, 'D': 1.7}
KEY_DIFF_MAX = 1.7
# 2026-12-03 v3 — 변박(byeon)을 0.20 으로 크게 넣고, 5/8·7/8·9/8 불균등 박자 몫(odd)을
# 따로 두었다. 잇단(tup)은 길이만 보고 세는 값이라 3연음이 섞여 0.10 으로 낮춘다.
# 2026-12-06 v5 — 반규법(조표 밖 음)이 빠른 리듬·꾸밈음에 겹칠 때의 몫(halfhole)을 더했다
# (셋톡 #481 부이 · #487 뮤즈 · #491 제미나이). 느린 곳의 단발은 감점하지 않는다.
WEIGHTS = {'byeon': 0.19, 'odd': 0.10, 'meter': 0.06, 'tup': 0.09, 'yo': 0.15,
           'leap': 0.06, 'sync': 0.05, 'tempo': 0.09, 'grace': 0.06, 'key': 0.07,
           'short': 0.06, 'halfhole': 0.05}
STAR_DIFF = [(1.0, '가장 낮음'), (1.5, '낮은 편'), (2.5, '기초'), (3.5, '중간'),
             (4.5, '높은 편'), (5.0, '가장 높음')]


def near(a, b, tol=0.015):
    return abs(a - b) <= tol


def beat_unit(ql):
    """한 마디의 쿼터 길이로 박자와 한 박의 쿼터 길이를 추정한다."""
    for q, name, beat in [(4.0, '4/4', 1.0), (3.0, '3/4', 1.0), (2.0, '2/4', 1.0),
                          (6.0, '12/8', 1.5), (4.5, '9/8', 1.5), (3.0, '6/8', 1.5),
                          (2.5, '5/8', 0.5), (3.5, '7/8', 0.5), (1.0, '1/4', 1.0),
                          (5.0, '5/4', 1.0), (8.0, '8/4', 1.0)]:
        if near(ql, q, 0.02):
            return name, beat
    return None, 1.0


def is_tuplet(r):
    """한 박에 대한 음 길이 비 r 이 5·6·7·9연음인지."""
    for n in (5, 6, 7, 9):
        k = r * n
        if abs(k - round(k)) < 0.045 and 1 <= round(k) <= n - 1 and r < 0.97:
            if abs(r * 8 - round(r * 8)) < 0.03:      # 이분음(1/2·1/4)은 제외
                continue
            return True
    return False


def load_tl(no):
    with open(os.path.join(ROOT, 'data', 'tl', '%03d.json' % no), encoding='utf-8') as f:
        return json.load(f)


# 반규법(조표 밖 음) 판별 — B♭관 대금은 조표의 7음이 기본 운지이고, 그 밖의 반음은
# 지공을 반만 막는(반규법) 음이거나 교차운지다. 둘 다 대금에서는 어긋난 운지다.
KEY_FIFTHS = {'C': 0, 'F': -1, 'B♭': -2, 'E♭': -3, 'A♭': -4, 'D♭': -5, 'G♭': -6,
              'G': 1, 'D': 2}
LETTER_SEMI = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
FLAT_ORDER = 'BEADGCF'
SHARP_ORDER = 'FCGDAEB'


def scale_pcs(key):
    """그 조표의 7음(피치클래스) 집합."""
    f = KEY_FIFTHS.get(key, 0)
    alters = {c: 0 for c in 'CDEFGAB'}
    if f < 0:
        for c in FLAT_ORDER[:-f]:
            alters[c] = -1
    elif f > 0:
        for c in SHARP_ORDER[:f]:
            alters[c] = 1
    return {(LETTER_SEMI[c] + alters[c]) % 12 for c in 'CDEFGAB'}


def features(tl, meters, key='E♭'):
    bars, notes = tl['bars'], tl['notes']
    main = [n for n in notes if n[4] != 1]
    mids = [n[2] for n in main]
    n_main = max(1, len(main))
    pcs = scale_pcs(key)
    # 반규법·어긋난 운지 — 조표 밖 음. 빠른 음(8분음표 이하)에 오거나 장식음이 붙은
    # 자리에 오면 손이 더 걸린다. 느린 곳의 한두 번은 감점하지 않는다(부이 #481).
    halfhole_fast = 0
    chrom_notes = 0
    grace_bars = {n[3] for n in notes if n[4] == 1}
    for n in main:
        if n[2] % 12 in pcs:
            continue
        chrom_notes += 1
        bi = min(max(n[3] - 1, 0), len(bars) - 1)
        q = bars[bi]['q']
        dq = n[1] * q / 60000.0                     # 그 음의 길이(4분음표 단위)
        if dq <= 0.5 or n[3] in grace_bars:
            halfhole_fast += 1
    yo = sum(1 for m in mids if m >= 82) / n_main * 100      # 역취 B♭5(82)부터
    leaps = sum(1 for a, b in zip(mids, mids[1:]) if abs(b - a) >= 7) / max(1, len(mids) - 1) * 100
    tup_bars = set()
    odd_bars = 0
    sixteenth = dotted = 0
    multi = any(m in ('6/8', '9/8', '12/8') for m in meters) and not any(m in ('4/4', '3/4', '2/4') for m in meters)
    compound = any(m in ('6/8', '9/8', '12/8') for m in meters)
    for n in main:
        bi = min(max(n[3] - 1, 0), len(bars) - 1)
        b = bars[bi]
        q = b['q']
        d = n[1] * q / 60000.0
        ql = b['d'] * q / 60.0
        name, beat = beat_unit(ql)
        if compound and (near(ql, 3.0) or near(ql, 4.5) or near(ql, 6.0)):
            # 6/8·9/8·12/8 의 자연 세분은 8분음표(0.5쿼터)다. 점4분을 한 박으로 보고
            # 나누면 보통 8분음표가 6연음으로 잘못 세어진다.
            beat = 0.5
        if name is None:
            beat = 1.5 if multi else 1.0
        if is_tuplet(d / beat):
            tup_bars.add(n[3])
        if abs(d - 0.25) < 0.012:
            sixteenth += 1
        if abs(d - 0.75) < 0.012:
            dotted += 1
    tempos = sorted(set(int(round(b['q'])) for b in bars))
    for b in bars:
        nm, _ = beat_unit(b['d'] * b['q'] / 60.0)
        if nm in ('5/8', '7/8', '9/8'):
            odd_bars += 1
    return {
        'byeon': max(0, len(meters) - 1),      # 박자가 바뀌는 횟수
        'odd': odd_bars / max(1, len(bars)),   # 5/8·7/8·9/8 마디 몫
        'yo': yo,
        'leap': leaps,
        'tup': len(tup_bars),
        'sync': (sixteenth + dotted) / n_main * 100,
        'grace': sum(1 for n in notes if n[4] == 1),
        'halfhole': halfhole_fast,
        'chrom': chrom_notes,
        'minMs': min(n[1] for n in main) if main else 0,
        'tempoMax': max(tempos),
        'tempoMin': min(tempos),
        'tempoCount': len(tempos),
        'lo': min(mids) if mids else 0,
        'hi': max(mids) if mids else 0,
        'notes': len(notes),
        'mainNotes': len(main),
    }


NOTE_PC = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']


def note_name(midi):
    return NOTE_PC[midi % 12] + str(midi // 12 - 1)


def meter_score(meters):
    return (0.60 * (1 if any(m in ('5/8', '7/8') for m in meters) else 0)
            + 0.25 * max(0, len(set(meters)) - 1)
            + 0.15 * (1 if '9/8' in meters else 0)) / 2.35


def normalizer(values, invert=False):
    lo, hi = min(values), max(values)

    def fn(v):
        if hi <= lo:
            return 0.5
        x = (v - lo) / (hi - lo)
        return 1 - x if invert else x
    return fn


def c01(x):
    return 0.0 if x < 0 else (1.0 if x > 1 else x)


def abs_index(f, meters, key):
    """고정 눈금 난이도 지수 0~100 — 곡 집합과 무관하게 같은 값이 나온다.

    변박 횟수(0~8), 불균등 박자, 잇단 마디(0~24), 역취·도약·당김 비중,
    템포, 장식음, 조표, 최단음을 WEIGHTS 비율로 더한다.
    """
    span = f['tempoMax'] - f['tempoMin']
    parts = {
        'byeon': c01(f['byeon'] / 8.0),
        'odd': c01(f['odd'] / 0.8),
        'meter': meter_score(meters),
        'tup': c01(f['tup'] / 24.0),
        'yo': c01(f['yo'] / 35.0),
        'leap': c01(f['leap'] / 25.0),
        'sync': c01(f['sync'] / 25.0),
        'tempo': c01((f['tempoMax'] + 0.5 * span - 60) / 56.0),
        'grace': c01(f['grace'] / 60.0),
        'key': KEY_DIFF.get(key, 0.5) / KEY_DIFF_MAX,
        'short': c01(1.0 - f['minMs'] / 400.0),
        'halfhole': c01(f.get('halfhole', 0) / 12.0),
    }
    return round(100 * sum(WEIGHTS[k] * parts[k] for k in WEIGHTS), 1)


def byeon_floor(b):
    """변박이 많으면 낮은 별점을 줄 수 없다 (입문 = 변박 1~2회)."""
    if b >= 7:
        return 3.0
    if b >= 5:
        return 2.5
    if b >= 3:
        return 2.0
    return 1.0


def difficulty_index(items, feats):
    """items: practice 목록, feats: {code: features}. 지수 0~100."""
    vals = list(feats.values())
    f_yo = normalizer([f['yo'] for f in vals])
    f_leap = normalizer([f['leap'] for f in vals])
    f_tup = normalizer([f['tup'] for f in vals])
    f_sync = normalizer([f['sync'] for f in vals])
    f_grace = normalizer([f['grace'] for f in vals])
    f_short = normalizer([f['minMs'] for f in vals], invert=True)
    f_tempo = normalizer([f['tempoMax'] + 0.5 * (f['tempoMax'] - f['tempoMin']) for f in vals])
    out = {}
    for it in items:
        f = feats[it['code']]
        idx = (WEIGHTS['yo'] * f_yo(f['yo'])
               + WEIGHTS['leap'] * f_leap(f['leap'])
               + WEIGHTS['tup'] * f_tup(f['tup'])
               + WEIGHTS['sync'] * f_sync(f['sync'])
               + WEIGHTS['meter'] * meter_score(it['meters'])
               + WEIGHTS['tempo'] * f_tempo(f['tempoMax'] + 0.5 * (f['tempoMax'] - f['tempoMin']))
               + WEIGHTS['grace'] * f_grace(f['grace'])
               + WEIGHTS['key'] * KEY_DIFF.get(it['key'], 0.5) / KEY_DIFF_MAX
               + WEIGHTS['short'] * f_short(f['minMs']))
        out[it['code']] = round(idx * 100, 1)
    return out


def stars_from_index(index):
    order = sorted(index, key=lambda c: index[c])
    n = len(order)
    stars = {}
    for rank, code in enumerate(order):
        stars[code] = round((1 + 4 * rank / (n - 1)) * 2) / 2
    return stars


def apply_floors(stars, items, feats):
    for it in items:
        code = it['code']
        f = feats[code]
        stars[code] = max(stars[code], byeon_floor(f['byeon']))
        if any(m in ('5/8', '7/8') for m in it['meters']):
            stars[code] = max(stars[code], 2.5)     # 불균등 박자
        if f['yo'] >= 25:
            stars[code] = max(stars[code], 3.5)     # 역취 25% 이상 (2026-12-06 4.0 → 3.5 로 통일)
    return stars


def star_text(st):
    full = int(st)
    half = st - full >= 0.5
    return '★' * full + ('☆' if half else '') + '☆' * max(0, 5 - full - (1 if half else 0))


def diff_of(st):
    for limit, name in STAR_DIFF:
        if st <= limit:
            return name
    return '최상급'
