# -*- coding: utf-8 -*-
"""신규 중급 초견 100곡 (2026-12-02) — 실전 10곡에서 배운 대금 어법으로 쓴다.

실전 곡 10개(sae·숨생시·풀꽃·해원·이생강류 산조 2·린포체·대금 독주 2·2019 초견)의
score.json 을 세어 보니 지금까지 교본과 다른 점이 뚜렷했다.

  - **숨**: 프레이즈 끝에 쉼이 있다. 풀꽃은 음 사이 빈틈이 203곳(평균 3.9초),
    린포체 123곳(2.7초), 새 46곳. 지금 교본은 8분·16분이 끊임없이 이어진다.
  - **긴 음**: 한 마디에 점2분·2분음표를 길게 끌며 시김새(모르덴트·꾸밈음)를 얹는다.
  - **장단**: 12/8 자진모리(3+3+3+3) · 6/8·9/8 굿거리 · 5/8·7/8 엇박 · 3/4 세마치.
  - **당김**: 8분 뒤 4분(`e q`)처럼 박 앞을 당기는 세포, 점8분+16분 부점.
  - **음역**: 저취 B♭3~D4 와 역취 C6~F6 를 프레이즈마다 지나간다(새 24.8% 5도 이상 도약).
  - **동음 반복**: 풀꽃·린포체는 16%가 같은 음 되풀이(같은 음을 다시 눌러 숨을 세운다).

그래서 이 100곡은 ① 프레이즈마다 쉼으로 숨을 고르고 ② 긴 음에 시김새를 얹고
③ 장단별 리듬 세포를 쓰고 ④ 저취·역취를 실제로 지나가게 썼다.
모든 연음은 한 음이 110ms 이상이 되도록 골랐다 (대금 단관으로 칠 수 있는 하한).

`tools/pieces.py` 가 이 목록을 받아 460곡 체제로 번호를 매긴다.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# ---------------------------------------------------------------------------
# 장단별 리듬 세포 — 박 단위로 완결되는 것만 쓴다 (staff_group_violations 규칙)
# ---------------------------------------------------------------------------
POOL_SETS = {
    # 느린 4/4 — 긴 음과 숨. 16분은 쓰지 않는다.
    'slow44': {        (4, 4): ['h h', 'dh rq', 'dh q', 'h rq q', 'h q q', 'q q h', 'e e q h',
                 'q q q q', 'q e e q q', 'q q e e q', 'q rq e e q', 'e e q q q',
                 'e e e e h', 'q e e e e q'],
        (3, 4): ['h q', 'q h', 'q q q', 'q e e q', 'q q rq', 'e e e e q', 'q e e e e'],
    },
    # 중모리 12/8 — 두 박을 끌고 한 박을 걷는다.
    'mid12': {
        (12, 8): ['dh dh', 'dh dq dq', 'dq dq dh', 'dq dq dq dq', 'dh dq dq',
                  'q e dq dq dq', 'dq q e dq dq', 'dq dq q e dq',
                  'e e e dq dq dq', 'rdq dq dq dq', 'dq dq dq rdq',
                  'dq q e dq q e', 'q e q e dq dq', 'e e e e e e dq dq'],
        (6, 8): ['dq dq', 'q e dq', 'dq q e', 're e e dq', 'dq re e e',
                 'e e e e e e', 'de s e de s e'],
    },
    # 굿거리 6/8·9/8 — 두 박·세 박의 셋잇단 결.
    'gut68': {
        (6, 8): ['dq dq', 'q e dq', 'dq q e', 'e e e dq', 'q e q e',
                 'de s e dq', 'dq de s e', 're e e dq', 'dq re e e', 'e q dq',
                 'dq e q', 'e e e e e e', 'de s e de s e', 'q e e e e'],
        (9, 8): ['dq dq dq', 'q e dq dq', 'dq q e dq', 'dq dq q e', 'e e e dq dq'],
        (12, 8): ['dq dq dq dq', 'dh dq dq', 'q e dq dq dq', 'de s e dq dq dq',
                  'dq dq dq rdq'],
    },
    # 세마치 3/4 · 덧배기 2/4.
    'sema': {
        (3, 4): ['h q', 'q h', 'q q q', 'q e e q', 'e e q q', 'e e e e q',
                 'de s q q', 'q q rq', 'rq q q', 'q e q e'],
        (2, 4): ['q q', 'e e q', 'q e e', 'de s q', 'e e e e', 'rq q', 'q rq', 'e s s e e'],
        (4, 4): ['h q q', 'q q h', 'q q q q', 'e e q q q', 'q e e q q', 'q q e e q',
                 'q e e e e q', 'e e e e h'],
    },
    # 자진모리 12/8 — 3+3+3+3, 부점·당김.
    'jazin': {
        (12, 8): ['dq dq dq dq', 'de s e dq dq dq', 'de de dq dq dq',
                  'q e q e dq dq', 'dq dq e e e dq', 'e q dq dq dq',
                  'e e e dq dq dq', 'dq q e dq dq', 'dq dq dq rdq',
                  'rdq dq dq dq', 'p5c p5c p5c p5c p5c dq dq dq', 'dq p5c p5c p5c p5c p5c dq dq'],
        (6, 8): ['dq dq', 'q e dq', 'dq q e', 'e e e dq', 'q e q e'],
    },
    # 휘모리 4/4 — 16분으로 달린다.
    'hwimori': {
        (4, 4): ['q q q q', 'e e q q q', 'q e e q q', 'q q e e q', 'e e q e e q',
                 'e e e e q q', 'q e q e q', 'de s e e q q', 'q de s q q',
                 'e s s q q q', 'q rq e e q', 'rq e q e q'],
        (3, 4): ['q q q', 'q e e q', 'e e q q', 'e e e e q', 'de s q q', 'q e q e'],
    },
    # 5/8·7/8 변박.
    'byunbak': {
        (5, 8): ['dq q', 'q e q', 'e e e q', 'de s e q', 'dq e e', 'q e e e',
                 'e e e e e', 'de s e e e'],
        (7, 8): ['dq q q', 'q e q q', 'e e e q q', 'dq e e q', 'de s e q q',
                 'e e e e e e e', 'dq e e e e'],
        (4, 4): ['q q q q', 'e e q q q', 'q e e q q', 'e e q e e q', 'de s e e q q',
                 'q rq e e q', 'h q q'],
    },
    # 옥타브·역취 — 같은 윤곽을 위아래로 옮긴다.
    'octave': {
        (4, 4): ['h h', 'h q q', 'dh q', 'q q h', 'q q q q', 'e e q q q',
                 'q e e q q', 'q q e e q', 'de s e e q q', 'h rq q'],
    },
    # 5연음 — 한 박(p5)과 두 박(q5)을 한 곡에서 번갈아.
    'five': {
        (4, 4): ['p5 p5 p5 p5 p5 e e q q', 'q p5 p5 p5 p5 p5 q q',
                 'q5 q5 q5 q5 q5 q q', 'e e q5 q5 q5 q5 q5 q',
                 'q5 q5 q5 q5 q5 e e q', 'p5 p5 p5 p5 p5 p5 p5 p5 p5 p5 q q'],
        (12, 8): ['p5c p5c p5c p5c p5c dq dq dq', 'dq p5c p5c p5c p5c p5c dq dq',
                  'dq dq p5c p5c p5c p5c p5c dq',
                  'e s s e dq dq dq', 'dq dq dq dq'],
    },
    # 혼합 변박 종합 — 위 세포를 골고루.
    'mixed': {
        (4, 4): ['q q q q', 'e e q q q', 'q e e q q', 'e e q e e q', 'de s e e q q',
                 'h q q', 'h rq q', 'q5 q5 q5 q5 q5 q q', 'q e e e e q', 'e e e e h'],
        (3, 4): ['q q q', 'q e e q', 'e e q q', 'h q', 'e e e e q'],
        (2, 4): ['q q', 'e e q', 'q e e', 'de s q', 'e e e e'],
        (12, 8): ['dq dq dq dq', 'dh dq dq', 'q e dq dq dq', 'de s e dq dq dq',
                  'q e q e dq dq', 'de de dq dq dq', 'dq dq dq rdq',
                  'e e e e e e dq dq', 'dq q e dq q e'],
        (6, 8): ['dq dq', 'q e dq', 'dq q e', 'e e e dq', 'e e e e e e'],
        (9, 8): ['dq dq dq', 'q e dq dq', 'dq q e dq', 'e e e dq dq'],
        (5, 8): ['dq q', 'q e q', 'e e e q', 'de s e q', 'e e e e e'],
        (7, 8): ['dq q q', 'q e q q', 'e e e q q', 'dq e e q', 'e e e e e e e'],
    },
}

CADENCE = {
    (4, 4): 'dh rq',
    (3, 4): 'h rq',
    (2, 4): 'q rq',
    (6, 8): 'dq rdq',
    (9, 8): 'dq dq rdq',
    (12, 8): 'dh dq dq',
    (5, 8): 'dq rq',
    (7, 8): 'dq q rq',
}

METER_LABEL = {(4, 4): '4/4', (3, 4): '3/4', (2, 4): '2/4', (12, 8): '12/8',
               (9, 8): '9/8', (6, 8): '6/8', (5, 8): '5/8', (7, 8): '7/8'}


def plan_lines(sections):
    """마디 수와 박자를 보고 7단 줄 나눔을 고른다.

    4/4 는 한 줄 6마디, 12/8 은 5마디까지만 (조판 규칙). 7줄로 나눌 수 없으면
    구간 마디 수를 잘못 잡은 것이므로 바로 알린다.
    """
    bars = []
    for count, meter in sections:
        bars.extend([meter] * count)
    n = len(bars)
    cap = [5 if m == (12, 8) else (6 if m == (4, 4) else 8) for m in bars]
    target = n / 7.0
    INF = float('inf')
    best = [[INF] * (n + 1) for _ in range(8)]
    prev = [[None] * (n + 1) for _ in range(8)]
    best[0][0] = 0.0
    for k in range(1, 8):
        for i in range(1, n + 1):
            for j in range(0, i):
                if best[k - 1][j] == INF:
                    continue
                ln = i - j
                if ln > min(cap[j:i]):
                    continue
                cost = best[k - 1][j] + (ln - target) ** 2
                if cost < best[k][i]:
                    best[k][i] = cost
                    prev[k][i] = j
    if best[7][n] == INF:
        raise RuntimeError(f'7단으로 나눌 수 없음: {sections}')
    out, i = [], n
    for k in range(7, 0, -1):
        j = prev[k][i]
        out.append(i - j)
        i = j
    return list(reversed(out))


def make(title, key, sections, tempo, rng, tags, poolset, **kw):
    """곡 하나의 설정. lines·pools·cadence 는 sections 에서 자동으로 채운다."""
    cfg = dict(tier='중급', level='중급', key=key, sections=sections,
               tempos=kw.pop('tempos', None) or {1: tempo},
               midi_range=rng, title=title, tags=list(tags), family=poolset)
    cfg['lines'] = plan_lines(sections)
    meters = []
    for _c, m in sections:
        if m not in meters:
            meters.append(m)
    cfg['pools'] = {m: list(POOL_SETS[poolset][m]) for m in meters}
    cfg['cadence'] = {m: CADENCE[m] for m in meters}
    # 구간이 바뀌면 다이내믹을 한 번씩 바꿔 준다 (지루하지 않게)
    dyn, b = {1: 'mp'}, 1
    for i, (c, _m) in enumerate(sections):
        b += c
        if i + 1 < len(sections):
            dyn[b] = 'mf' if i % 2 == 0 else 'mp'
    cfg['dynamics'] = dyn
    cfg.update(kw)
    return cfg


SPECS = []


def add(*a, **kw):
    SPECS.append(make(*a, **kw))


def tmap(sections, base, alt=None):
    """구간 첫 마디마다 템포를 적는다 (다른 값을 줄 때만)."""
    out, b = {}, 1
    for i, (c, _m) in enumerate(sections):
        out[b] = base if i == 0 else (alt[i] if alt and i in alt else base)
        b += c
    return out


# =============== 1. 느린 4/4 · 긴 호흡 (10곡) ===============
SLOW44 = [
    ('긴 숨으로 여는 마디', 'Bb', 52, (58, 76), ['4/4', '긴 음'], {}),
    ('두 마디에 한 번 숨', 'Bb', 54, (58, 77), ['4/4', '긴 음', '쉼표'], dict(sf=[21])),
    ('점2분음표의 무게', 'Eb', 56, (58, 78), ['4/4', '점2분음표'], {}),
    ('쉼표 뒤의 첫 음', 'Eb', 58, (58, 79), ['4/4', '쉼표'], {}),
    ('낮은 소리에서 올라오기', 'F', 58, (58, 80), ['4/4', '저취'], dict(low={9: 58})),
    ('한 옥타브 위로 한 번', 'Ab', 60, (58, 84), ['4/4', '역취'], dict(peak={18: 84}, octave_seq=[26])),
    ('긴 음과 8분음표의 대비', 'Ab', 62, (60, 80), ['4/4', '긴 음', '8분음표'], {}),
    ('시김새를 얹는 긴 음', 'Db', 62, (60, 82), ['4/4', '긴 음'], {}),
    ('프레이즈 끝을 흘리며', 'C', 64, (60, 84), ['4/4', '긴 음', '조바꿈'], dict(key_changes={25: 'F'})),
    ('느린 4/4 마무리', 'Bb', 66, (58, 86), ['4/4', '종합'], dict(sf=[17, 33])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(SLOW44):
    secs = [(14, (4, 4)), (14, (3, 4)), (14, (4, 4))] if i == 2 else [(42, (4, 4))]
    add(t, k, secs, tm, rg, tg, 'slow44', **kw)

# =============== 2. 중모리 12/8 (10곡) ===============
MIDMORI = [
    ('중모리 첫걸음', 'Bb', 60, (58, 77), ['12/8', '중모리'], {}),
    ('점4분음표로 걷기', 'Bb', 63, (58, 78), ['12/8', '중모리'], {}),
    ('두 박 쉬고 세 박', 'Eb', 63, (58, 79), ['12/8', '쉼표'], dict(dynamics={1: 'mp', 19: 'mf'})),
    ('중모리에서 굿거리로', 'Eb', 66, (58, 80), ['12/8·6/8', '박자 바뀜'],
     dict(sections=[(10, (12, 8)), (14, (6, 8)), (11, (12, 8))])),
    ('낮은 소리의 중모리', 'F', 66, (58, 79), ['12/8', '저취'], dict(low={13: 58})),
    ('긴 음의 중모리', 'Ab', 69, (58, 81), ['12/8', '중모리'], {}),
    ('당김음이 들어간 중모리', 'Ab', 69, (60, 82), ['12/8', '당김음'], dict(sf=[24])),
    ('중모리에서 자진모리로', 'Db', 72, (60, 84), ['12/8', '템포 바뀜'],
     dict(tempos={1: 63, 15: 84, 29: 63})),
    ('역취로 한 번 올라가는 중모리', 'C', 72, (58, 86), ['12/8', '역취'], dict(peak={17: 86})),
    ('중모리 종합', 'Bb', 72, (58, 86), ['12/8', '종합'], dict(sf=[9, 27])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(MIDMORI):
    secs = kw.pop('sections', [(35, (12, 8))])
    add(t, k, secs, tm, rg, tg, 'mid12', **kw)

# =============== 3. 굿거리 6/8·9/8 (10곡) ===============
GUT = [
    ('굿거리 두 박', 'Bb', 80, (58, 79), ['6/8', '굿거리'], {}),
    ('6/8의 세 잇단', 'Bb', 84, (58, 80), ['6/8', '셋잇단'], {}),
    ('9/8로 한 번', 'Eb', 84, (58, 82), ['6/8·9/8', '박자 바뀜'],
     dict(sections=[(14, (6, 8)), (14, (9, 8)), (14, (6, 8))])),
    ('부점이 도는 굿거리', 'Eb', 88, (60, 82), ['6/8', '부점'], {}),
    ('저취로 내려앉는 굿거리', 'F', 88, (58, 82), ['6/8', '저취'], dict(low={11: 58})),
    ('9/8 세 박의 흐름', 'Ab', 88, (60, 84), ['9/8', '굿거리'], {}),
    ('당김음과 쉼표', 'Ab', 92, (60, 84), ['6/8', '당김음', '쉼표'], dict(sf=[17])),
    ('굿거리에서 자진모리로', 'Db', 92, (60, 86), ['6/8·12/8', '박자 바뀜'],
     dict(sections=[(14, (6, 8)), (10, (12, 8)), (11, (6, 8))])),
    ('역취 굿거리', 'C', 92, (60, 87), ['6/8', '역취'], dict(peak={13: 87})),
    ('굿거리 종합', 'Bb', 92, (58, 86), ['6/8', '종합'], dict(sf=[7, 25])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(GUT):
    secs = kw.pop('sections', [(56, (6, 8))])
    add(t, k, secs, tm, rg, tg, 'gut68', **kw)

# =============== 4. 세마치·덧배기 3/4·2/4 (10곡) ===============
SEMA = [
    ('세마치 한 마디', 'Bb', 92, (58, 79), ['3/4', '세마치'], {}),
    ('3/4의 두 번째 박', 'Bb', 96, (58, 80), ['3/4', '세마치'], {}),
    ('덧배기 2/4', 'Eb', 100, (58, 80), ['2/4', '덧배기'], {}),
    ('3/4와 2/4 오가기', 'Eb', 100, (58, 82), ['3/4·2/4', '박자 바뀜'],
     dict(sections=[(14, (3, 4)), (14, (2, 4)), (14, (3, 4))])),
    ('16분으로 굴리는 세마치', 'F', 104, (60, 82), ['3/4', '16분'], {}),
    ('점8분+16분 덧배기', 'Ab', 104, (60, 84), ['2/4', '점8분+16분'], {}),
    ('저취 덧배기', 'Ab', 108, (58, 84), ['2/4', '저취'], dict(low={15: 58})),
    ('세 박에 얹는 당김', 'Db', 108, (60, 86), ['3/4', '당김음'], dict(sf=[13])),
    ('3/4에서 4/4로', 'C', 108, (60, 86), ['3/4·4/4', '박자 바뀜'],
     dict(sections=[(14, (3, 4)), (14, (4, 4)), (14, (3, 4))])),
    ('세마치 종합', 'Bb', 112, (58, 86), ['3/4', '종합'], dict(sf=[9, 29])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(SEMA):
    secs = kw.pop('sections', [(42, (3, 4))] if i % 2 == 0 else [(56, (2, 4))])
    add(t, k, secs, tm, rg, tg, 'sema', **kw)

# =============== 5. 자진모리 12/8 (10곡) ===============
JAZIN = [
    ('자진모리 세 박', 'Bb', 96, (58, 80), ['12/8', '자진모리'], {}),
    ('부점 자진모리', 'Bb', 100, (58, 82), ['12/8', '자진모리', '부점'], {}),
    ('당김음 자진모리', 'Eb', 100, (60, 82), ['12/8', '당김음'], dict(sf=[11])),
    ('자진모리 16분', 'Eb', 104, (60, 84), ['12/8', '16분'], {}),
    ('저취 자진모리', 'F', 104, (58, 84), ['12/8', '저취'], dict(low={13: 58})),
    ('한 박 5연음 자진모리', 'Ab', 104, (60, 84), ['12/8', '5연음'], dict(dynamics={1: 'mf'})),
    ('자진모리에서 중모리로', 'Ab', 108, (60, 86), ['12/8', '템포 바뀜'],
     dict(tempos={1: 100, 15: 66, 29: 100})),
    ('역취 자진모리', 'Db', 108, (60, 87), ['12/8', '역취'], dict(peak={17: 87})),
    ('자진모리·굿거리 오가기', 'C', 112, (60, 86), ['12/8·6/8', '박자 바뀜'],
     dict(sections=[(10, (12, 8)), (14, (6, 8)), (11, (12, 8))])),
    ('자진모리 종합', 'Bb', 112, (58, 87), ['12/8', '종합'], dict(sf=[7, 21, 33])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(JAZIN):
    secs = kw.pop('sections', [(35, (12, 8))])
    add(t, k, secs, tm, rg, tg, 'jazin', **kw)

# =============== 6. 휘모리 4/4 (10곡) ===============
HWIMORI = [
    ('휘모리 첫걸음', 'Bb', 112, (58, 82), ['4/4', '휘모리'], {}),
    ('16분 휘모리', 'Bb', 116, (58, 82), ['4/4', '16분'], {}),
    ('휘모리와 세마치', 'Eb', 116, (60, 84), ['4/4·3/4', '박자 바뀜'],
     dict(sections=[(14, (4, 4)), (14, (3, 4)), (14, (4, 4))])),
    ('엇박 쉼표 휘모리', 'Eb', 120, (60, 84), ['4/4', '엇박'], {}),
    ('저취로 떨어지는 휘모리', 'F', 120, (58, 84), ['4/4', '저취'], dict(low={13: 58})),
    ('부점으로 미는 휘모리', 'Ab', 120, (60, 86), ['4/4', '점8분+16분'], dict(sf=[10, 22])),
    ('휘모리에서 진양으로', 'Ab', 124, (60, 86), ['4/4', '템포 바뀜'],
     dict(tempos={1: 112, 15: 52, 29: 112})),
    ('역취 휘모리', 'Db', 124, (60, 88), ['4/4', '역취'], dict(peak={17: 88})),
    ('두 박 5연음 휘모리', 'C', 124, (60, 88), ['4/4', '5연음'], dict(sf=[13])),
    ('휘모리 종합', 'Bb', 128, (58, 88), ['4/4', '종합'], dict(sf=[7, 23, 35])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(HWIMORI):
    secs = kw.pop('sections', [(42, (4, 4))])
    add(t, k, secs, tm, rg, tg, 'hwimori', **kw)

# =============== 7. 5/8·7/8 변박 (10곡) ===============
BYUNBAK = [
    ('다섯 박의 셈', 'Bb', 88, (58, 80), ['5/8', '변박'], {}),
    ('3+2로 읽기', 'Bb', 92, (58, 80), ['5/8', '변박'], {}),
    ('일곱 박의 셈', 'Eb', 88, (58, 82), ['7/8', '변박'], {}),
    ('5/8와 7/8 오가기', 'Eb', 92, (58, 82), ['5/8·7/8', '변박'],
     dict(sections=[(14, (5, 8)), (14, (7, 8)), (14, (5, 8))])),
    ('변박에서 4/4로', 'F', 96, (60, 84), ['5/8·4/4', '변박'],
     dict(sections=[(14, (5, 8)), (14, (4, 4)), (14, (5, 8))])),
    ('저취 변박', 'Ab', 96, (58, 84), ['7/8', '저취'], dict(low={13: 58})),
    ('당김 변박', 'Ab', 100, (60, 84), ['5/8', '당김음'], dict(sf=[15])),
    ('변박에 부점 얹기', 'Db', 100, (60, 86), ['7/8', '부점'], {}),
    ('역취 변박', 'C', 104, (60, 87), ['5/8', '역취'], dict(peak={17: 87})),
    ('변박 종합', 'Bb', 104, (58, 87), ['5/8·7/8', '종합'], dict(sf=[7, 21])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(BYUNBAK):
    secs = kw.pop('sections', [(56, (5, 8))] if i % 2 == 0 else [(56, (7, 8))])
    add(t, k, secs, tm, rg, tg, 'byunbak', **kw)

# =============== 8. 옥타브·역취 시퀀스 4/4 (10곡) ===============
OCTAVE = [
    ('한 옥타브 위로', 'Bb', 72, (58, 84), ['4/4', '역취'], dict(octave_seq=[14])),
    ('같은 윤곽 두 자리', 'Bb', 76, (58, 84), ['4/4', '시퀀스'], dict(seq=0.22)),
    ('저취에서 역취까지', 'Eb', 76, (58, 86), ['4/4', '저취·역취'],
     dict(low={9: 58}, peak={21: 86})),
    ('옥타브 도약 연습', 'Eb', 80, (58, 86), ['4/4', '도약'], dict(max_interval=7)),
    ('역취 시퀀스', 'F', 80, (58, 87), ['4/4', '역취', '시퀀스'], dict(octave_seq=[18], seq=0.2)),
    ('긴 음의 옥타브', 'Ab', 84, (58, 87), ['4/4', '긴 음', '역취'], dict(octave_seq=[26])),
    ('낮은 소리 두 마디', 'Ab', 84, (58, 86), ['4/4', '저취'], dict(low={13: 58})),
    ('옥타브 시퀀스와 조바꿈', 'Db', 88, (58, 88), ['4/4', '조바꿈'],
     dict(key_changes={25: 'Ab'}, seq=0.24)),
    ('역취에서 내려오기', 'C', 88, (58, 88), ['4/4', '역취'], dict(peak={9: 88}, octave_seq=[30])),
    ('옥타브 종합', 'Bb', 92, (58, 88), ['4/4', '종합'], dict(sf=[11, 27], octave_seq=[34])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(OCTAVE):
    add(t, k, [(42, (4, 4))], tm, rg, tg, 'octave', **kw)

# =============== 9. 5연음 실전 (10곡) ===============
FIVE = [
    ('한 박 5연음', 'Bb', 88, (58, 82), ['4/4', '5연음'], {}),
    ('두 박 5연음', 'Bb', 92, (58, 82), ['4/4', '5연음'], {}),
    ('5연음과 부점', 'Eb', 92, (60, 84), ['4/4', '5연음', '부점'], {}),
    ('12/8 한 박 5연음', 'Eb', 96, (60, 84), ['12/8', '5연음'], {}),
    ('5연음 당김', 'F', 96, (60, 84), ['4/4', '5연음', '당김음'], dict(sf=[12])),
    ('5연음에서 12/8로', 'Ab', 100, (58, 86), ['4/4·12/8', '5연음'],
     dict(sections=[(12, (4, 4)), (12, (12, 8)), (12, (4, 4))])),
    ('저취 5연음', 'Ab', 100, (58, 86), ['4/4', '5연음', '저취'], dict(low={13: 58})),
    ('역취 5연음', 'Db', 104, (60, 88), ['4/4', '5연음', '역취'], dict(peak={17: 88})),
    ('두 박 5연음 심화', 'C', 104, (58, 87), ['4/4', '5연음'], dict(sf=[9, 21])),
    ('5연음 종합', 'Bb', 108, (58, 88), ['4/4', '5연음', '종합'], dict(sf=[7, 23, 33])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(FIVE):
    secs = kw.pop('sections', [(35, (12, 8))] if i == 3 else [(42, (4, 4))])
    add(t, k, secs, tm, rg, tg, 'five', **kw)

# =============== 10. 혼합 변박 종합 (10곡) ===============
MIXED = [
    ('세 박자 여행', 'Bb', 84, (58, 84), ['4/4·3/4·12/8', '변박'],
     dict(sections=[(12, (4, 4)), (12, (3, 4)), (12, (12, 8))])),
    ('굿거리와 자진모리', 'Bb', 88, (58, 84), ['6/8·12/8', '변박'],
     dict(sections=[(10, (6, 8)), (14, (12, 8)), (11, (6, 8))])),
    ('변박 세 가지', 'Eb', 92, (58, 86), ['5/8·7/8·4/4', '변박'],
     dict(sections=[(14, (5, 8)), (14, (7, 8)), (14, (4, 4))])),
    ('조바꿈 두 번', 'Eb', 92, (58, 86), ['4/4', '조바꿈'],
     dict(sections=[(42, (4, 4))], key_changes={13: 'Bb', 29: 'Eb'})),
    ('긴 음과 변박', 'F', 96, (58, 86), ['4/4·5/8', '변박'],
     dict(sections=[(14, (4, 4)), (14, (5, 8)), (14, (4, 4))])),
    ('9/8에서 12/8로', 'Ab', 96, (60, 87), ['9/8·12/8', '변박'],
     dict(sections=[(14, (9, 8)), (14, (12, 8)), (14, (9, 8))])),
    ('엇박과 변박', 'Ab', 100, (58, 88), ['7/8·4/4', '변박'],
     dict(sections=[(14, (7, 8)), (14, (4, 4)), (14, (7, 8))], sf=[11])),
    ('전 음역 변박', 'Db', 104, (58, 88), ['5/8·4/4', '저취·역취'],
     dict(sections=[(14, (5, 8)), (14, (4, 4)), (14, (5, 8))], low={9: 58}, peak={25: 88})),
    ('휘모리와 변박', 'C', 108, (58, 88), ['4/4·5/8', '변박'],
     dict(sections=[(14, (4, 4)), (14, (5, 8)), (14, (4, 4))], sf=[9, 23])),
    ('중급 종합 마무리', 'Bb', 108, (58, 88), ['4/4·12/8·5/8', '종합'],
     dict(sections=[(12, (4, 4)), (12, (12, 8)), (12, (5, 8))], sf=[7, 21])),
]
for i, (t, k, tm, rg, tg, kw) in enumerate(MIXED):
    add(t, k, kw.pop('sections'), tm, rg, tg, 'mixed', **kw)


# ---------------------------------------------------------------------------
# 난이도 — 쉬운 것부터 번호를 놓는다
# ---------------------------------------------------------------------------
def difficulty(cfg):
    import gen_scores as g
    bpm = max(cfg['tempos'].values())
    meters = {m for _c, m in cfg['sections']}
    score = bpm / 12.0
    score += 3.0 * (len(meters) - 1)
    if any(m in ((5, 8), (7, 8)) for m in meters):
        score += 4.0
    if (12, 8) in meters:
        score += 2.0
    if cfg.get('key_changes'):
        score += 3.0
    lo, hi = cfg['midi_range']
    score += (hi - lo) / 8.0
    score += 1.5 * len(cfg.get('sf') or ())
    score += 2.0 if cfg.get('octave_seq') else 0.0
    dens, n = 0, 0
    for meter, pats in cfg['pools'].items():
        for txt in pats:
            dens += len(txt.split())
            n += 1
    score += 0.35 * (dens / max(1, n))
    return score


# 장단 갈래의 차례 — 쉬운 장단에서 어려운 장단으로. 10곡씩 한 묶음이 한 장단이 된다
# (라운지 목차 121~142 · 143~164 … 의 안내 문구가 이 차례를 따른다).
FAMILY_ORDER = ['slow44', 'mid12', 'gut68', 'sema', 'jazin',
                'hwimori', 'byunbak', 'octave', 'five', 'mixed']


def build():
    """100곡을 장단 차례대로, 그 안에서 난이도 순으로 돌려준다 (쉬운 것 → 어려운 것)."""
    out = []
    for i, cfg in enumerate(SPECS):
        c = dict(cfg)
        c['seed'] = 5000 + i * 17
        c['tags'] = list(cfg['tags'])
        out.append(c)
    order = []
    for fam in FAMILY_ORDER:
        grp = [c for c in out if c.get('family') == fam]
        grp.sort(key=difficulty)
        order += grp
    if len(order) != 100:
        raise RuntimeError(f'신곡 수 {len(order)} != 100')
    for i, c in enumerate(order, 1):
        c['rank'] = i
        # 최종 번호: 중급 121~340 사이에서 기존 12곡마다 신곡 10곡이 들어간다
        b, j = (i - 1) // 10, (i - 1) % 10
        c['no'] = c['gid'] = 121 + b * 22 + 12 + j
    return order


def validate():
    """새 곡이 대금 규칙을 지키는지 (박자 합·박 묶음·줄 나눔·연음 시가)."""
    import gen_scores as g
    bad = []
    for c in build():
        probs = g.check_line_plan(c)
        if probs:
            bad.append((c['title'], probs))
            continue
        # 연음 시가
        br = g.line_breaks(c)
        xml, b, mxs = g.build_piece(c, breaks_at=br)
        tempos = c['tempos']
        keys = sorted(tempos)
        for m in mxs:
            bpm = tempos[keys[0]]
            for k in keys:
                if k <= m['number']:
                    bpm = tempos[k]
            for it in m['items']:
                if it.get('tup') and float(it['dur']) < 3.0 and \
                        g.tuplet_note_ms(it['dur'], m['meter'], bpm) < g.TUPLET_MIN_MS:
                    bad.append((c['title'], [f"{m['number']}마디 연음 {it['dur']}단위"]))
                    break
    return bad


if __name__ == '__main__':
    got = build()
    print('곡 수', len(got))
    for c in got:
        print(f"{c['rank']:3d} {c['title']:22s} {c['key']:2s} "
              f"{'/'.join(f'{n}x{METER_LABEL[m]}' for n, m in c['sections']):22s} "
              f"{max(c['tempos'].values()):3d} {str(c['midi_range']):10s} d={difficulty(c):.1f}")
    bad = validate()
    print('\n검증 실패', len(bad))
    for t, p in bad[:20]:
        print(' ', t, p)
