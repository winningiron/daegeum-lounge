# -*- coding: utf-8 -*-
"""곡 난이도 지표·별점 산식 (실전·모의고사 250곡 공용).

타임라인(data/tl/NNN.json)과 곡 메타(조표·박자)만 보고 다음을 센다.
  - 역취 비중(%)            : B5 이상 음 / 본음
  - 5도 이상 도약(%)        : 이웃 본음 사이 7반음 이상
  - 잇단음표 마디 수        : 한 박을 5·6·7·9로 나눈 음이 있는 마디
  - 당김·붙임 비중(%)       : 점8분(0.75박)·16분(0.25박) 음 / 본음
  - 장식음 수               : 앞꾸밈음·모르덴트·트릴로 찍힌 짧은 음(v=1)
  - 불균등 박자             : 5/8·7/8 포함, 9/8, 박자 종류 수
  - 템포                    : 최고 템포와 최고-최저 폭
  - 조표 난이도             : 대금에서 E♭(0) ~ D(1.7)
  - 최단음(ms)              : 가장 짧은 본음 길이

난이도 지수(0~100) = 위 지표를 250곡 안에서 0~1로 정규화해 가중 합.
별점 = 지수 순위를 9단계(1.0~5.0, 0.5 간격)로 고르게 나눈 값에
       불균등 박자 곡 최소 2.5, 역취 25% 이상 곡 최소 4.0 바닥을 적용.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

KEY_DIFF = {'E♭': 0.0, 'B♭': 0.2, 'A♭': 0.4, 'D♭': 0.7, 'F': 0.9, 'C': 1.3, 'G': 1.5, 'D': 1.7}
KEY_DIFF_MAX = 1.7
WEIGHTS = {'yo': 0.15, 'leap': 0.09, 'tup': 0.16, 'sync': 0.05, 'meter': 0.22,
           'tempo': 0.12, 'grace': 0.08, 'key': 0.08, 'short': 0.05}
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


def features(tl, meters):
    bars, notes = tl['bars'], tl['notes']
    main = [n for n in notes if n[4] != 1]
    mids = [n[2] for n in main]
    n_main = max(1, len(main))
    yo = sum(1 for m in mids if m >= 83) / n_main * 100
    leaps = sum(1 for a, b in zip(mids, mids[1:]) if abs(b - a) >= 7) / max(1, len(mids) - 1) * 100
    tup_bars = set()
    sixteenth = dotted = 0
    multi = any(m in ('6/8', '9/8', '12/8') for m in meters) and not any(m in ('4/4', '3/4', '2/4') for m in meters)
    for n in main:
        bi = min(max(n[3] - 1, 0), len(bars) - 1)
        b = bars[bi]
        q = b['q']
        d = n[1] * q / 60000.0
        ql = b['d'] * q / 60.0
        name, beat = beat_unit(ql)
        if name is None:
            beat = 1.5 if multi else 1.0
        if name == '3/4' and multi:
            beat = 1.5                      # 6/8 을 3/4 로 잘못 읽지 않게
        if is_tuplet(d / beat):
            tup_bars.add(n[3])
        if abs(d - 0.25) < 0.012:
            sixteenth += 1
        if abs(d - 0.75) < 0.012:
            dotted += 1
    tempos = sorted(set(int(round(b['q'])) for b in bars))
    return {
        'yo': yo,
        'leap': leaps,
        'tup': len(tup_bars),
        'sync': (sixteenth + dotted) / n_main * 100,
        'grace': sum(1 for n in notes if n[4] == 1),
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
        if any(m in ('5/8', '7/8') for m in it['meters']):
            stars[code] = max(stars[code], 2.5)     # 불균등 박자
        if f['yo'] >= 25:
            stars[code] = max(stars[code], 4.0)     # 역취 25% 이상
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
