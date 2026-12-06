#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전·모의고사 250곡의 별점·유형 칩·메타를 타임라인 실측값으로 다시 계산해
data/practice.js 를 고친다. (곡 PNG/PDF 는 건드리지 않는다)

2026-12-06 v4 — 교차 검수 반영 (부이 #281 · 뮤즈 #359 · 키링 #362 · 제미나이 #366)
  - 별점은 **250곡 전체를 난이도 지수 순으로 1.0~5.0 에 고르게** 나눈 뒤 바닥을 덮는다.
    예전에는 실전 100곡을 단계 사다리, 모의고사 150곡을 따로 순위로 나눠 ★3.5 에만
    63곡(25%)이 몰렸다. 이제 250곡을 한 줄로 세워 한 칸 14~32곡으로 나눈다(1.0~5.0 고른 분포).
  - 바닥: 변박 3회↑ 2.0 · 5회↑ 2.5 · 7회↑ 3.0 · 5/8·7/8 2.5 · **역취 25%↑ 3.5**.
    실전 100곡에는 **단계 바닥**도 덮는다(기본 1.0 · 굿거리 1.5 · 자진모리 2.0 · 변박·5연음 2.5 ·
    6·7연음·9연음 3.0 · 역취·임시표 3.5 · 종합 4.0) — 단계 이름과 별점이 어긋나지 않게.
    실전 100곡에도 같은 역취 바닥을 적용한다(예전에는 모의고사에만 적용해
    P027 27.8%·P048 32.6% 같은 곡이 ★2.5~3.0 에 남아 있었다).
  - 음역 표기는 악보에 찍힌 철자를 쓴다(tools/source/spellings.json). 미디 번호를 플랫 표로
    이름 짓던 예전 방식은 M081 처럼 악보(C♭4)와 다른 이름(B3)을 보여 주었다.

실행: python3 tools/note_spell.py   (음이름 표기 갱신 — 악보를 다시 조판했을 때만)
      python3 tools/recalc_practice.py [--check]
"""
import json
import os
import sys
import collections

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rate_lib as R
from gen_mock200 import MOCK_VER
from gen_real100 import REAL_VER

ROOT = R.ROOT
STAGE_ORDER = ['basic', 'gutgeori', 'jajinmori', 'byeonbak', 'five',
               'sixseven', 'nine', 'yeokchwi', 'chromatic', 'final']
LEVELS = [1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0]
YEOK_FLOOR_PCT = 25          # 역취 25% 이상 → ★3.5 바닥 (화면 안내 문구·rate_lib 와 같은 값)
# 실전 연습 10단계는 배우는 순서다 — 그 단계보다 낮은 별점은 주지 않는다.
# (2026-12-06: 이 바닥이 없으면 "실전 종합" 곡이 ★2.0, "5연음" 곡이 ★1.5 로 떨어져
#  단계 이름과 별점이 어긋났다. 단계 위로는 지수가 올려 준다.)
STAGE_FLOOR = {'basic': 1.0, 'gutgeori': 1.5, 'jajinmori': 2.0, 'byeonbak': 2.5,
               'five': 2.5, 'sixseven': 3.0, 'nine': 3.0, 'yeokchwi': 3.5,
               'chromatic': 3.5, 'final': 4.0}


def load_practice():
    src = open(os.path.join(ROOT, 'data', 'practice.js'), encoding='utf-8').read()
    body = src[src.index('{'):src.rindex('}') + 1]
    return json.loads(body)


def load_spellings():
    path = os.path.join(ROOT, 'tools', 'source', 'spellings.json')
    if not os.path.exists(path):
        return {}
    return json.load(open(path, encoding='utf-8'))


def band_of(stars):
    if stars <= 2.5:
        return '1-2'
    if stars <= 3.5:
        return '3'
    if stars <= 4.5:
        return '4'
    return '5'


def cats_of(it, f):
    cats = []
    if it['key'] == 'E♭':
        cats.append('eb')
    irregular = any(m in ('5/8', '7/8') for m in it['meters'])
    if f['tup'] >= 12 or f['sync'] >= 18:
        cats.append('rhythm')
    if (irregular and f['yo'] >= 18) or f['yo'] >= 22 or f['byeon'] >= 5:
        cats.append('byeon')
    if it['key'] != 'E♭':
        cats.append('comp')
    return cats


def fmt_pct(v):
    return str(int(round(v)))


def floor_of(it, f):
    """곡이 받을 수 있는 최저 별점 — 단계·박자·역취 바닥."""
    st = R.byeon_floor(f['byeon'])
    if any(m in ('5/8', '7/8') for m in it['meters']):
        st = max(st, 2.5)                      # 불균등 박자
    if f['yo'] >= YEOK_FLOOR_PCT:
        st = max(st, 3.5)                      # 역취 25% 이상
    if it['kind'] == 'real':
        st = max(st, STAGE_FLOOR.get(it['stage'], 1.0))   # 단계 바닥
    return st


def even_quotas(n, floors):
    """1.0~5.0 에 곡을 고르게 나눈 칸 수.

    바닥 때문에 아래 칸에 들어갈 수 없는 곡이 있으므로, 누적 상한(그 칸 이하에
    들어갈 수 있는 곡 수)을 지키면서 가장 고른 배분을 찾는다. 예) 250곡·상한
    [28,28,60,118,130,…] → [14,14,32,32,32,32,32,31,31].
    """
    avail = [sum(1 for x in floors if x <= lv) for lv in LEVELS]
    share = [0.0] * len(LEVELS)
    left = n
    k = 0
    while k < len(LEVELS):
        per = left / (len(LEVELS) - k)
        # 이 칸부터 균등하게 나눌 때 처음으로 상한을 넘는 칸 j 를 찾는다
        j = None
        acc = 0.0
        for idx in range(k, len(LEVELS)):
            acc += per
            if sum(share[:k]) + acc > avail[idx] + 1e-9:
                j = idx
                break
        if j is None:
            for idx in range(k, len(LEVELS)):
                share[idx] = per
            break
        # k~j 는 상한까지만 균등하게 채우고, 남은 곡은 j+1 부터 다시 나눈다
        block = avail[j] - sum(share[:k])
        if block < 0:
            block = 0
        for idx in range(k, j + 1):
            share[idx] = block / (j - k + 1)
        left = n - sum(share[:j + 1])
        k = j + 1
    # 정수로 (최대 나머지 방법)
    base = [int(x) for x in share]
    rest = n - sum(base)
    frac = sorted(range(len(LEVELS)), key=lambda i: share[i] - base[i], reverse=True)
    for i in frac[:rest]:
        base[i] += 1
    return base


def assign_stars(items, feats):
    """지수 낮은 곡부터 칸을 채운다 — 바닥이 있는 칸만 건너뛴다."""
    floors = {it['code']: floor_of(it, feats[it['code']]) for it in items}
    caps = even_quotas(len(items), list(floors.values()))
    order = sorted(items, key=lambda it: (it['idx'], it['code']))
    stars = {}
    pending = order
    for lv, cap in zip(LEVELS, caps):
        got = 0
        rest = []
        for it in pending:
            if got < cap and floors[it['code']] <= lv:
                stars[it['code']] = lv
                got += 1
            else:
                rest.append(it)
        pending = rest
    for it in pending:                       # 남은 곡은 가장 높은 칸으로
        stars[it['code']] = 5.0
    return stars, floors


def unique_titles(items):
    """250곡 안에서 제목이 겹치면 번호를 붙여 구분한다 (2026-12-06 중복 제목 정리).

    M201~M300 은 생성기가 12가지 제목 틀을 돌려 쓰기 때문에 같은 제목이 2~10곡씩 나온다.
    낮은 번호가 원래 제목을 가지고, 뒤 곡은 'E♭ 엇박 2' 처럼 번호를 붙인다.
    """
    seen = collections.Counter()
    for it in sorted(items, key=lambda x: x['no']):
        t = it['title']
        seen[t] += 1
        if seen[t] == 1:
            continue
        k = seen[t]
        while True:
            cand = '%s %d' % (t, k)
            if not seen[cand]:
                break
            k += 1
        it['title'] = cand
        seen[cand] += 1
    return items


def build_texts(it, f, sp):
    byeon = f['byeon']
    lo = (sp or {}).get('lo') or R.note_name(f['lo'])
    hi = (sp or {}).get('hi') or R.note_name(f['hi'])
    yo = fmt_pct(f['yo'])
    first = '박자 고정' if not byeon else '변박 %d회' % byeon
    focus = '%s~%s · %s' % (lo, hi, first)
    bits = [first]
    if f['tup']:
        bits.append('잇단·3연음 %d마디' % f['tup'])
    if f['yo'] >= 5:
        bits.append('역취 %s%%' % yo)
    bits.append('당김·붙임 %s%%' % fmt_pct(f['sync']))
    if f['grace']:
        bits.append('장식음 %d음' % f['grace'])
    if f.get('halfhole'):
        bits.append('조표 밖 음 %d곳' % f['halfhole'])
    ev = ' · '.join(bits)
    return focus, ev, ' · '.join(bits[:3])


def main():
    check = '--check' in sys.argv
    P = load_practice()
    items = P['items']
    SP = load_spellings()
    feats = {}
    for it in items:
        feats[it['code']] = R.features(R.load_tl(it['no']), it['meters'], it['key'])
    index = {it['code']: R.abs_index(feats[it['code']], it['meters'], it['key'])
             for it in items}
    for it in items:
        it['idx'] = index[it['code']]

    old = {it['code']: it['stars'] for it in items}
    stars, floors = assign_stars(items, feats)
    for it in items:
        sp = SP.get(str(it['no'])) or {}
        if sp:
            assert sp['loM'] == feats[it['code']]['lo'], (it['code'], sp, feats[it['code']]['lo'])
            assert sp['hiM'] == feats[it['code']]['hi'], (it['code'], sp, feats[it['code']]['hi'])
        f = feats[it['code']]
        st = stars[it['code']]
        focus, ev, point = build_texts(it, f, sp)
        it['stars'] = st
        it['starText'] = R.star_text(st)
        it['diff'] = R.diff_of(st)
        it['band'] = band_of(st)
        it['lo'] = sp.get('lo') or R.note_name(f['lo'])
        it['hi'] = sp.get('hi') or R.note_name(f['hi'])
        it['yoechwi'] = f['hi'] >= 82        # 역취 프레이즈 — B♭5 이상
        it['focus'] = focus
        it['evaluation'] = ev
        it['point'] = point
        it['cats'] = cats_of(it, f)
        it['byeon'] = f['byeon']
        # 악보를 다시 조판했으니 카드 이미지·PDF·썸네일의 캐시 버전을 맞춘다
        _v = REAL_VER if it.get('kind') == 'real' else MOCK_VER
        for _k in ('image', 'pdf', 'thumb'):
            _u = it.get(_k)
            if _u and '?v=' in _u:
                it[_k] = _u.split('?v=')[0] + f'?v={_v}'
        it['metrics'] = {
            'yo': round(f['yo'], 1), 'tup': f['tup'], 'leap': round(f['leap'], 1),
            'sync': round(f['sync'], 1), 'grace': f['grace'], 'minMs': f['minMs'],
            'tempoMax': f['tempoMax'], 'tempoMin': f['tempoMin'],
            'halfhole': f.get('halfhole', 0),
        }

    # 목록 순서 — 실전은 단계 순·P 번호 순, 모의고사는 별점이 낮은 곡부터
    # (M 번호는 곡 이름표로만 남기고, 목록은 난이도 순으로 읽히게 한다)
    unique_titles(items)
    items.sort(key=lambda it: (0, STAGE_ORDER.index(it['stage'])
                               if it['stage'] in STAGE_ORDER else 9,
                               int(it['code'][1:]))
               if it['kind'] == 'real' else (1, it['stars'], int(it['code'][1:])))
    P['items'] = items

    cnt = collections.Counter(it['stars'] for it in items)
    ty = {c: sum(1 for it in items if c in it['cats']) for c in ('eb', 'rhythm', 'byeon', 'comp')}
    eb = sum(1 for it in items if it['key'] == 'E♭')
    P['meta'] = dict(P.get('meta') or {})
    P['meta'].update({
        'total': len(items), 'eb': eb, 'version': 'v4',
        'stars': {('%.1f' % k): v for k, v in sorted(cnt.items())},
        'cats': ty,
        'floor': {'byeon3': 2.0, 'byeon5': 2.5, 'byeon7': 3.0, 'odd': 2.5, 'yeok25': 3.5},
        'rating': 'index quantile v4',
    })
    print('별점', {('%.1f' % k): v for k, v in sorted(cnt.items())})
    print('유형', ty)
    if check:
        moved = [(c, old[c], it['stars']) for it in items
                 for c in [it['code']] if old[c] != it['stars']]
        print('바뀐 곡', len(moved), '/', len(old))
        print('  예:', moved[:10])
        bad = [(it['code'], feats[it['code']]['yo'], it['stars'])
               for it in items if it['stars'] < floors[it['code']]]
        print('바닥 위반', len(bad), bad[:5])
        return
    out = ('/* 자동 생성: tools/recalc_practice.py — 실전 연습 100 + 모의고사 150 (정예 250곡).\n'
           '   별점 = 250곡 전체를 난이도 지수 순으로 1.0~5.0 에 고르게 나눈 칸(한 칸 14~32곡).\n'
           '   지수는 변박·불균등 박자·잇단·역취·도약·당김·장식음·템포·조표·최단음의 고정 눈금\n'
           '   가중합(rate_lib.abs_index). 바닥: 변박 3회↑ 2.0 · 5회↑ 2.5 · 7회↑ 3.0 ·\n'
           '   불균등 박자 2.5 · 역취 25%↑ 3.5. */\n'
           'window.PRACTICE = ' + json.dumps(P, ensure_ascii=False, separators=(',', ':')) + ';\n')
    with open(os.path.join(ROOT, 'data', 'practice.js'), 'w', encoding='utf-8') as fh:
        fh.write(out)
    print('data/practice.js 씀 · %.1fKB' % (len(out.encode()) / 1024))


if __name__ == '__main__':
    main()
