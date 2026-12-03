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

생성기는 모의고사(gen_mock200)와 같다 — 곡마다 마디별 리듬 배합표(cfg['mix'])를
정해 MockBuilder 로 조판하고, 계량·평가·조판 함수를 그대로 쓴다.

출력
  scores/1301.png ~ 1400.png · .pdf · thumb/1301.jpg …
  data/tl/1301.json …     (tools/extract_timeline_mock.py 가 같이 뽑는다)
  real.json · data/real.js (window.REALS)

usage
  python3 tools/gen_real100.py --plan          # 구성만 검사
  python3 tools/gen_real100.py                # 100곡 전부 조판
  python3 tools/gen_real100.py 1301 1302      # 곡 지정
  python3 tools/gen_real100.py --stars        # 별점만 다시 매기기
"""
import os, sys, json, re, random, time, collections

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import gen_mock200 as gm          # MockBuilder · 계량 · 평가 · 조판 도우미

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SCORES = os.path.join(REPO, 'scores')
THUMBS = os.path.join(SCORES, 'thumb')
REAL_VER = 1
BASE_NO = 1300


def pool(*items):
    out = []
    for m, n in items:
        out += [m] * n
    return out


STAGES = [
    dict(key='basic', name='실전 기본 붓점·당김', tier=2, level='중급', dyn='mp',
         bpm=(60, 80),
         meters=pool(((4, 4), 4), ((3, 4), 2), ((6, 8), 2), ((2, 4), 1)),
         sig=[('dot16', 4), ('rest_mid', 3), ('rest_start', 2), ('trip', 2)],
         fill=[('', 3), ('dot16', 3), ('rest_mid', 2), ('rest_start', 1),
               ('long', 1), ('run', 1)]),
    dict(key='gutgeori', name='굿거리·세마치', tier=2, level='중급', dyn='mp',
         bpm=(66, 88),
         meters=pool(((6, 8), 3), ((9, 8), 2), ((12, 8), 2), ((3, 4), 2)),
         sig=[('dot16', 4), ('trip', 3), ('rest_mid', 2)],
         fill=[('', 3), ('long', 2), ('dot16', 2), ('rest_mid', 2), ('run', 1)]),
    dict(key='jajinmori', name='자진모리 12/8', tier=3, level='중급', dyn='mf',
         bpm=(96, 118),
         meters=pool(((12, 8), 4), ((6, 8), 2), ((9, 8), 1), ((4, 4), 1)),
         sig=[('tup5', 3), ('dot16', 3), ('rest_mid', 2)],
         fill=[('', 3), ('dot16', 2), ('run', 2), ('rest_mid', 1), ('long', 1)]),
    dict(key='byeonbak', name='5/8·7/8 변박', tier=3, level='중급', dyn='mf',
         bpm=(68, 90),
         meters=pool(((5, 8), 3), ((7, 8), 3), ((4, 4), 2), ((3, 4), 1)),
         sig=[('dot16', 3), ('rest_mid', 3), ('', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 1), ('run', 2), ('long', 1)]),
    dict(key='five', name='5연음 실전', tier=3, level='고급', dyn='mf',
         bpm=(66, 84),
         meters=pool(((4, 4), 3), ((3, 4), 2), ((6, 8), 2), ((12, 8), 1)),
         sig=[('tup5', 3), ('tup5b', 2), ('dot16', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 2), ('run', 1), ('tup5', 1)]),
    dict(key='sixseven', name='6·7연음과 32분', tier=4, level='고급', dyn='mf',
         bpm=(76, 96),
         meters=pool(((4, 4), 3), ((3, 4), 2), ((2, 4), 1), ((6, 8), 2)),
         sig=[('tup6', 2), ('tup7', 2), ('run32', 2), ('dot16', 2)],
         fill=[('', 2), ('dot16', 2), ('rest_mid', 1), ('run', 1), ('tup6', 1)]),
    dict(key='nine', name='9연음 실전', tier=4, level='고급', dyn='mp',
         bpm=(52, 60),
         meters=pool(((12, 8), 2), ((9, 8), 2), ((6, 8), 2), ((4, 4), 2)),
         sig=[('tup9', 3), ('dot16', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 1), ('rest_mid', 1), ('long', 1), ('tup5', 1)]),
    dict(key='yeokchwi', name='역취 프레이즈', tier=4, level='고급', dyn='mf',
         bpm=(76, 100),
         meters=pool(((4, 4), 3), ((6, 8), 2), ((5, 8), 1), ((7, 8), 1), ((3, 4), 1)),
         sig=[('dot16', 3), ('run', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('long', 1), ('rest_mid', 1)]),
    dict(key='chromatic', name='임시표·반음 진행', tier=5, level='고급', dyn='mf',
         bpm=(84, 104),
         meters=pool(((4, 4), 3), ((3, 4), 2), ((6, 8), 2), ((12, 8), 1)),
         sig=[('dot16', 3), ('run', 2), ('rest_mid', 2)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('rest_mid', 1), ('tup5', 1)]),
    dict(key='final', name='실전 종합', tier=5, level='고급', dyn='f',
         bpm=(88, 118),
         meters=pool(((4, 4), 3), ((3, 4), 2), ((2, 4), 1), ((6, 8), 2),
                     ((9, 8), 1), ((12, 8), 2), ((5, 8), 1), ((7, 8), 1)),
         sig=[('tup5', 2), ('tup6', 1), ('dot16', 3), ('rest_mid', 2), ('run', 1)],
         fill=[('', 2), ('dot16', 2), ('run', 2), ('rest_mid', 1),
               ('tup5', 1), ('tup5b', 1)]),
]

TARGET_STARS_REAL = ([1.0] * 2 + [1.5] * 6 + [2.0] * 8 + [2.5] * 10 + [3.0] * 16
                     + [3.5] * 18 + [4.0] * 18 + [4.5] * 14 + [5.0] * 8)

# 단계별 별점 중심 — 단계가 올라갈수록 별이 오르고, 같은 단계 안에서도
# 실제 악보 점수(raw) 순으로 앞 2곡은 -0.5, 뒤 2곡은 +0.5 로 조금 벌린다.
STAGE_STAR = [1.5, 2.0, 2.5, 3.0, 3.5, 3.5, 4.0, 4.5, 4.5, 5.0]

# 단계별 보장 조건 — 그 단계의 얼굴인 리듬이 실제 악보에 몇 마디 이상 나와야 한다.
# (배합표에 적어도 조판에서 변형 묶음·마디 사정으로 빠질 수 있어, 만든 XML 로 확인한다)
STAGE_NEED = {
    'jajinmori': {5: 2},
    'five': {5: 3},
    'sixseven': {6: 2, 7: 1},
    'nine': {9: 2},
    'final': {5: 2, 6: 1},
}


def tuplet_measures(xml, n):
    """그 연음(actual-notes N)이 들어간 마디 수."""
    return sum(1 for m in re.split(r'<measure ', xml)[1:]
               if f'<actual-notes>{n}<' in m)


def sample_sections(spec, rng):
    """단계의 박자 풀에서 5~7구간을 골라 44~56마디로 맞춘다(모의고사와 같은 규칙)."""
    meters = []
    n = rng.randint(5, 7)
    while len(meters) < n:
        m = rng.choice(spec['meters'])
        if meters and m == meters[-1] and rng.random() < 0.9:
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
    target = rng.choice([44, 48, 48, 52, 52, 56])
    secs = list(zip(counts, meters))
    total = sum(c for c, _ in secs)
    guard = 0
    while total > target and len(secs) > 4 and guard < 60:
        guard += 1
        k = max(range(len(secs)), key=lambda i: secs[i][0])
        c, m = secs[k]
        if c <= 4:
            break
        secs[k] = (c - 1, m)
        total -= 1
    while total < target and guard < 120:
        guard += 1
        k = rng.randrange(len(secs))
        c, m = secs[k]
        if m == (12, 8) and c >= 10:
            continue
        secs[k] = (c + 1, m)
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


def build_recipe(rng, secs, spec):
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

    for tag, n in spec['sig']:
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
    starts = [sum(c for c, _ in secs[:k]) + 1 for k in range(1, len(secs))]
    return starts


def build_one_config(stage_i, k, attempt):
    """stage_i(0~9) · k(0~9) · attempt → cfg (한 곡)."""
    spec = STAGES[stage_i]
    n = stage_i * 10 + k + 1
    rng = random.Random(130000 + n * 617 + attempt)
    secs = sample_sections(spec, rng)
    total = sum(c for c, _ in secs)
    if not (42 <= total <= 58):
        return None
    lines = gm.plan_lines(secs, total)
    if not lines:
        return None
    starts = pick_marks(rng, secs, total)
    lo, hi = spec['bpm']
    bpm0 = rng.choice([b for b in range(lo, hi + 1, 2)])
    tempos = {1: bpm0}
    for st in starts:
        if rng.random() < 0.45:
            tempos[st] = max(48, min(124, bpm0 + rng.choice([-10, -6, -4, 4, 6, 10])))
    recipe, meter_of = build_recipe(rng, secs, spec)
    # 다이나믹 — 2~4번 바뀐다
    marks = ['p', 'mp', 'mf', 'f']
    dyn = {1: spec['dyn']}
    picks = [s for s in starts if s > 1]
    rng.shuffle(picks)
    for st in picks[:rng.randint(2, 3)]:
        dyn[st] = rng.choice(marks)
    # 꼭짓점·저취
    peaks = gm.pick_measure(rng, total, lambda m: True, set(), 1 if spec['tier'] < 4 else 2)
    peak = {m: (89 if spec['tier'] >= 4 else 87) for m in peaks}
    lows = gm.pick_measure(rng, total, lambda m: True, set(peaks), 2 if spec['tier'] >= 4 else 1)
    low = {m: 58 for m in lows}
    words = {}
    for st in starts:
        if st in tempos and st > 1:
            words[st - 1] = ['rit.' if tempos[st] < bpm0 else 'accel.']
    octave_seq = []
    if stage_i + 1 in (8,) and len(starts) >= 3 and rng.random() < 0.7:
        octave_seq = [starts[len(starts) // 2]]
    cfg = dict(
        no=BASE_NO + n, m=f'P{n:03d}', real=True, tier=spec['tier'],
        level=spec['level'], stage=spec['key'], stage_name=spec['name'],
        key='Eb', seed=77000 + n * 971, sections=secs, lines=lines,
        tempos=tempos, dynamics=dyn, key_changes={},
        seq=0.3 if spec['tier'] >= 4 else 0.18,
        midi_range=(58, 88), max_interval={2: 5, 3: 6, 4: 7, 5: 8}[spec['tier']],
        peak=peak, low=low, octave_seq=octave_seq,
        subito=(peaks[:1] if spec['tier'] >= 4 else []),
        sf=(gm.pick_measure(rng, total, lambda m: True, set(peaks), 2)
            if spec['tier'] >= 4 else []),
        words=words, mix=recipe, gid=501 + n,
        yeok_top=88, no_yeok=(spec['key'] == 'basic' and rng.random() < 0.3),
        yeok_natural=True,
        yeok_phrases=((2, 3) if spec['key'] == 'yeokchwi' else (1, 2)),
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


def build_configs():
    out = []
    for si in range(len(STAGES)):
        for k in range(10):
            need = STAGE_NEED.get(STAGES[si]['key'], {})
            got = None
            for attempt in range(600):
                cfg = build_one_config(si, k, attempt)
                if not cfg:
                    continue
                xml, mxs = gm.build_one(cfg)
                if all(tuplet_measures(xml, n) >= c for n, c in need.items()):
                    cfg['_xml'], cfg['_mxs'] = xml, mxs
                    got = cfg
                    break
            if not got:
                raise RuntimeError(f"P{si * 10 + k + 1:03d}: 구성 실패")
            out.append(got)
    return out


REAL_PIECES = build_configs()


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
    """단계별 중심 별점 ±0.5 안에서, 그 단계의 실제 악보 점수 순서로 별을 나눈다."""
    by = collections.defaultdict(list)
    for r in rows.values():
        by[r['stage']].append(r)
    for si, spec in enumerate(STAGES):
        items = sorted(by[spec['key']], key=lambda r: (r.get('raw', 3.0), r['no']))
        base = STAGE_STAR[si]
        n = len(items)
        for i, row in enumerate(items):
            off = -0.5 if i < 2 else (0.5 if i >= n - 2 else 0.0)
            star = max(1.0, min(5.0, round((base + off) * 2) / 2))
            row['stars'] = star
            row['starText'] = gm.STAR_TXT[star]
            row['diff'] = gm.STAR_LABEL[star]
    return rows


def main(only=None):
    os.makedirs(SCORES, exist_ok=True)
    os.makedirs(THUMBS, exist_ok=True)
    rows = load_rows()
    t0 = time.time()
    for cfg in REAL_PIECES:
        if only and cfg['no'] not in only:
            continue
        xml, mxs = cfg.get('_xml'), cfg.get('_mxs')
        if xml is None:
            xml, mxs = gm.build_one(cfg)
        mt = gm.measure_metrics(cfg, mxs)
        row = make_row(cfg, mt, rows.get(cfg['no'], {}).get('stars', 0.0))
        gm.render_one(cfg, xml)
        rows[cfg['no']] = row
        save_rows(rows.values())
        print(f"{cfg['m']} {cfg['stage'][:10]:10s} {row['key']:2s} "
              f"{'/'.join(row['meters'])[:24]:24s} {row['bars']}마디 {mt['notes']}음 "
              f"raw {row['raw']}", flush=True)
    if len(rows) == len(REAL_PIECES):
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
        for cfg in REAL_PIECES:
            xml, mxs = gm.build_one(cfg)
        print('구성 검사 통과', len(REAL_PIECES), '곡')
        sys.exit(0)
    if '--stars' in args:
        rows = load_rows()
        if len(rows) != len(REAL_PIECES):
            raise SystemExit(f'real.json 에 {len(rows)}곡')
        save_rows(finalize(rows).values())
        print('별점 갱신')
        sys.exit(0)
    only = [int(x) for x in args if x.isdigit()] or None
    main(only)
