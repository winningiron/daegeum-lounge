#!/usr/bin/env python3
"""실전·모의고사 통합 목록(data/practice.js)을 만든다.

기존 모의고사 300곡(tools/source/mock.json) + 실전 연습 100곡(tools/source/real.json)을
정예 250곡으로 솎아내고, 필터·예습 칩에 필요한 값을 미리 계산해 둔다.

  - 실전 연습 P001~P100 : 모두 E♭, 단계별 10곡 체제 그대로 유지 (100곡)
  - 플랫 셋 모의고사 M201~M300 : 모두 E♭ (100곡)
  - 기존 모의고사 M001~M200 : 조성·별점이 겹치는 곡을 덜어내고 50곡만 남긴다
        E♭ 16 · A♭ 13 · B♭ 8 · D♭ 6 · F 3 · C 2 · G 1 · D 1
        (조성마다 별점 1~5 구간을 고루 덮도록 고른다)

실행: python3 tools/build_practice.py
그 뒤 python3 tools/recalc_practice.py 로 별점·메타를 타임라인 실측값으로 다시 계산한다.
(이 스크립트는 곡 고르기·기본 메타만 만들고, 별점은 recalc_practice.py 가 최종값을 쓴다.)
"""
import json
import os
import re
import sys
import collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 기존 모의고사에서 남길 조성별 곡 수
OLD_QUOTA = [('E♭', 16), ('A♭', 13), ('B♭', 8), ('D♭', 6),
             ('F', 3), ('C', 2), ('G', 1), ('D', 1)]

BANDS = [('1-2', lambda s: s <= 2.5),
         ('3', lambda s: 3.0 <= s <= 3.5),
         ('4', lambda s: 4.0 <= s <= 4.5),
         ('5', lambda s: s >= 5.0)]

PITCH = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def band_of(stars):
    for name, fn in BANDS:
        if fn(stars):
            return name
    return '1-2'


def note_midi(name):
    """'E♭6' → midi 87"""
    m = re.match(r'^([A-G])([♭♯]?)(-?\d)$', name or '')
    if not m:
        return None
    step, acc, octv = m.group(1), m.group(2), int(m.group(3))
    return 12 * (octv + 1) + PITCH[step] + (1 if acc == '♯' else -1 if acc == '♭' else 0)


def range_of(p):
    m = re.search(r'([A-G][♭♯]?\d)\s*~\s*([A-G][♭♯]?\d)', p.get('focus') or '')
    if not m:
        return None, None
    lo, hi = m.group(1), m.group(2)
    return lo, hi


def pick_old_mocks(old):
    """조성마다 별점 구간을 고루 덮고, 같은 제목이 겹치지 않게 고른다."""
    used_titles = collections.Counter()
    picked = []
    for key, quota in OLD_QUOTA:
        pool = [p for p in old if p['key'] == key]
        got = 0
        # 1~5 별점 구간을 번갈아 가며 한 곡씩 (구간이 비면 다음 구간)
        rounds = 0
        while got < quota and rounds < 12:
            for name, fn in BANDS:
                if got >= quota:
                    break
                cand = [p for p in pool if fn(p['stars'])
                        and not any(p['no'] == q['no'] for q in picked)]
                if not cand:
                    continue
                cand.sort(key=lambda p: (used_titles[p['title']], p['no']))
                pick = cand[0]
                picked.append(pick)
                used_titles[pick['title']] += 1
                got += 1
            rounds += 1
    return picked


def enrich(p, kind):
    lo, hi = range_of(p)
    hi_midi = note_midi(hi) if hi else None
    meters = p.get('meters') or []
    cnt = collections.Counter(meters)
    top = [m for m, _ in cnt.most_common(3)]
    meter_txt = '·'.join(top) + (' +%d' % (len(cnt) - 3) if len(cnt) > 3 else '')
    ev = p.get('evaluation') or ''
    point = ' · '.join([x for x in ev.split(' · ') if x][:3])
    cats = []
    if p['key'] == 'E♭':
        cats.append('eb')
    stage = p.get('stage') or ''
    tuplet_bars = 0
    mm = re.search(r'(\d+)·(\d+)·(\d+)잇단 (\d+)마디', ev)
    if mm:
        tuplet_bars = int(mm.group(4))
    byeon = 0
    mb = re.search(r'변박 (\d+)회', ev)
    if mb:
        byeon = int(mb.group(1))
    yeok = 0
    my = re.search(r'역취 (\d+)%', ev)
    if my:
        yeok = int(my.group(1))
    if stage in ('basic', 'gutgeori', 'jajinmori', 'five', 'sixseven', 'nine') or \
            (kind == 'mock' and tuplet_bars >= 3 and byeon <= 5):
        cats.append('rhythm')
    # 변박·역취 집중: 5/8·7/8 변박 단계·역취 단계이거나 역취 비율 20% 이상
    if stage in ('byeonbak', 'yeokchwi') or yeok >= 20:
        cats.append('byeon')
    if kind == 'mock' and p['code'].startswith('M') and int(p['code'][1:]) <= 200:
        cats.append('comp')
    if stage == 'final':
        cats.append('comp')
    assert cats, p
    return {
        'no': p['no'],
        'code': p['code'],
        'kind': kind,
        'real': kind == 'real',
        'mock': kind == 'mock',
        'title': p['title'],
        'stage': stage,
        'stageName': p.get('stageName') or '',
        'key': p['key'],
        'fifths': p['fifths'],
        'meters': meters,
        'meterTxt': meter_txt,
        'tempos': p.get('tempos') or [],
        'bars': p['bars'],
        'stars': p['stars'],
        'starText': p.get('starText') or '',
        'diff': p.get('diff') or '',
        'focus': p.get('focus') or '',
        'evaluation': ev,
        'point': point,
        'lo': lo,
        'hi': hi,
        'yoechwi': bool(hi_midi and hi_midi >= 82),     # 역취 프레이즈 B♭5 이상
        'cats': cats,
        'band': band_of(p['stars']),
        # 파일 내용이 바뀌면 캐시를 새로 받게 버전을 올린다 — 조판기가 쓴 버전(mock.json 의 ?v=)을
        # 그대로 넘긴다 (2026-12-05: 여기서 ?v=5 로 고정해 두어 새 조판이 캐시에 가려졌다).
        'image': p['image'],
        'pdf': p['pdf'],
        'thumb': p['thumb'],
    }


def main():
    mocks = json.load(open(os.path.join(ROOT, 'tools', 'source', 'mock.json'), encoding='utf-8'))
    reals = json.load(open(os.path.join(ROOT, 'tools', 'source', 'real.json'), encoding='utf-8'))
    mocks = [{**p, 'code': p['m']} for p in mocks]
    reals = [{**p, 'code': p['p']} for p in reals]

    old = [p for p in mocks if int(p['code'][1:]) <= 200]
    new = [p for p in mocks if int(p['code'][1:]) > 200]
    if '--keep' in sys.argv:
        # 이미 정해 둔 250곡(tools/practice_keep.json)을 그대로 다시 쓴다 — 악보만 새로 조판했을 때
        keep_path = os.path.join(ROOT, 'tools', 'practice_keep.json')
        keep_no = set(json.load(open(keep_path, encoding='utf-8'))['keep'])
        keep_mock = sorted([p for p in mocks if p['no'] in keep_no], key=lambda p: int(p['code'][1:]))
        reals = [p for p in reals if p['no'] in keep_no]
    else:
        keep_old = pick_old_mocks(old)
        keep_mock = sorted(new + keep_old, key=lambda p: int(p['code'][1:]))

    items = [enrich(p, 'real') for p in reals] + [enrich(p, 'mock') for p in keep_mock]

    stage_order = ['basic', 'gutgeori', 'jajinmori', 'byeonbak', 'five',
                   'sixseven', 'nine', 'yeokchwi', 'chromatic', 'final']
    items.sort(key=lambda p: (0, stage_order.index(p['stage']) if p['stage'] in stage_order else 9,
                              p['code']) if p['kind'] == 'real'
               else (1, int(p['code'][1:])))

    assert len(items) == len({p['no'] for p in items})
    eb = sum(1 for p in items if p['key'] == 'E♭')
    print('총 %d곡 · E♭ %d곡 (%.1f%%)' % (len(items), eb, 100 * eb / len(items)))
    for c in ('eb', 'rhythm', 'byeon', 'comp'):
        print('  %-7s %d' % (c, sum(1 for p in items if c in p['cats'])))
    print('  조성', dict(collections.Counter(p['key'] for p in items)))
    print('  별점', dict(sorted(collections.Counter(p['stars'] for p in items).items())))

    meta = {
        'total': len(items),
        'eb': eb,
        'version': 'v1',
        'stages': [{'key': s, 'name': next((p['stageName'] for p in items
                                            if p['stage'] == s), '')} for s in stage_order],
    }
    out = '/* 자동 생성: tools/build_practice.py — 실전 연습 100 + 모의고사 150 (정예 250곡) */\n'
    out += 'window.PRACTICE = ' + json.dumps({'meta': meta, 'items': items},
                                             ensure_ascii=False,
                                             separators=(',', ':')) + ';\n'
    with open(os.path.join(ROOT, 'data', 'practice.js'), 'w', encoding='utf-8') as f:
        f.write(out)

    with open(os.path.join(ROOT, 'tools', 'practice_keep.json'), 'w', encoding='utf-8') as f:
        json.dump({'keep': [p['no'] for p in items],
                   'drop': sorted(set(p['no'] for p in mocks) - {p['no'] for p in items})},
                  f, ensure_ascii=False)
    print('data/practice.js · tools/practice_keep.json 씀')
    for p in items:
        if 'comp' in p['cats'] and p['kind'] == 'mock':
            print('   ', p['code'], p['key'], p['stars'], p['title'], p['cats'])


if __name__ == '__main__':
    main()
