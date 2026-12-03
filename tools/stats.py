# -*- coding: utf-8 -*-
"""200곡 조판 통계를 실측한다 (README·화면 안내 문구의 수치 근거).

build_piece() 가 만든 MusicXML 을 그대로 세므로 악보에 실제로 찍히는 값이다.
  - 박자 포함 곡 수(중복 포함): 곡의 sections 에 나온 박자를 하나씩 모두 센다
  - 조표별 곡 수(첫 조표) · 곡 중 조바꿈 횟수
  - 윗모르덴트(inverted-mordent) · 아랫모르덴트(mordent) · 트릴(trill-mark)
  - 트릴과 모르덴트가 같은 음에 겹친 건수
  - 슬러 개수(곡 슬러 number=1 시작점)
  - 박 묶음(5/8·7/8·12/8) 마디 수: 기본 묶음과 변형 묶음(grouping_plan)
usage: python3 tools/stats.py [곡번호 ...]
"""
import sys, os, re, collections
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
from pieces import PIECES

TAGS = {
    'upper': 'inverted-mordent',
    'lower': 'mordent',
    'trill': 'trill-mark',
}

# 장식음 모양 이름 (gen_scores.GRACE_PATTERNS 의 오프셋 → 이름).
# 모양을 위아래로 뒤집어 쓸 수 있으므로 짝이 되는 이름도 함께 둔다.
GRACE_SHAPE = [
    ((-2, -1), '순차상행'), ((2, 1), '순차하행'),
    ((-4, -1), '도약상행'), ((4, 1), '도약하행'),
    ((0, -1), '꺾임'), ((0, 1), '꺾임'),
    ((-3, -2, -1), '순차상행'), ((3, 2, 1), '순차하행'),
    ((-2, 1, -1), '산·골짜기'), ((2, -1, 1), '산·골짜기'),
    ((-4, -2, -1), '도약'), ((4, 2, 1), '도약'),
    ((0, 1, -1), '꺾임'), ((0, -1, 1), '꺾임'),
]
DIA = {'C': 0, 'D': 1, 'E': 2, 'F': 3, 'G': 4, 'A': 5, 'B': 6}


def _step(p):
    return p[1] * 7 + DIA[p[0]]


def grace_stats(cfg, by_size=None, by_shape=None, by_level=None):
    """장식음 무리(1·2·3음) 수와 모양(disticint)을 build_piece 결과에서 센다."""
    _xml, _b, mxs = g.build_piece(cfg, breaks_at=g.line_breaks(cfg))
    for mx in mxs:
        items = mx['items']
        i = 0
        while i < len(items):
            if not items[i].get('grace'):
                i += 1
                continue
            j = i
            grp = []
            while j < len(items) and items[j].get('grace'):
                grp.append(items[j])
                j += 1
            main = items[j] if j < len(items) else grp[-1]
            offs = tuple(_step(x['pitch']) - _step(main['pitch']) for x in grp)
            name = dict(GRACE_SHAPE).get(offs, '기타')
            by_size[len(grp)] = by_size.get(len(grp), 0) + 1
            by_shape[name] = by_shape.get(name, 0) + 1
            by_level[(cfg['level'], len(grp))] = by_level.get((cfg['level'], len(grp)), 0) + 1
            i = j


def count(cfg):
    br = g.line_breaks(cfg)
    xml, b, mxs = g.build_piece(cfg, breaks_at=br)
    res = dict(inverted_mordent=xml.count('<inverted-mordent'),
               mordent=xml.count('<mordent '),
               trill=xml.count('<trill-mark'),
               slur=xml.count('<slur type="start"'))
    # 같은 음에 트릴과 모르덴트가 겹친 수
    both = 0
    for m in re.finditer(r'<ornaments>(.*?)</ornaments>', xml, re.S):
        body = m.group(1)
        if 'trill-mark' in body and ('inverted-mordent' in body or '<mordent ' in body):
            both += 1
    res['both'] = both
    return res


def main(only=None):
    tot = collections.Counter()
    meters = collections.Counter()
    keys = collections.Counter()
    groups = collections.Counter()      # (박자, 묶음) -> 마디 수
    group_pieces = collections.defaultdict(set)
    g_size = collections.Counter()      # 장식음 무리 크기 -> 무리 수
    g_shape = collections.Counter()     # 장식음 모양 -> 무리 수
    g_level = collections.Counter()     # (레벨, 크기) -> 무리 수
    keych = 0
    per = []
    for cfg in PIECES:
        if only and cfg['no'] not in only:
            continue
        r = count(cfg)
        r['no'] = cfg['no']
        per.append(r)
        tot.update({k: v for k, v in r.items() if k != 'no'})
        grace_stats(cfg, g_size, g_shape, g_level)
        # 박자 포함 곡 수(중복 포함) — 구간마다 한 번씩
        for _n, meter in cfg['sections']:
            meters[g.METER_LABEL[meter]] += 1
        keys[g.KEY_LABEL[cfg['key']]] += 1
        keych += len(cfg.get('key_changes') or {})
        # 박 묶음: 마디마다 실제로 쓰인 묶음
        for _m, gs in g.grouping_plan(cfg).items():
            meter = g.sections_meter(cfg['sections'], _m)
            groups[(g.METER_LABEL[meter], tuple(gs))] += 1
            group_pieces[(g.METER_LABEL[meter], tuple(gs))].add(cfg['no'])
    print('meter pieces(dup):', ' · '.join(f'{k} {meters[k]}' for k in
          ['4/4', '6/8', '5/8', '3/4', '7/8', '12/8', '9/8', '2/4']),
          '| sum', sum(meters.values()))
    print('keys:', ' · '.join(f'{k} {keys[k]}' for k in
          ['B♭', 'E♭', 'F', 'A♭', 'C', 'D♭', 'G', 'D']), '| key changes', keych)
    print('inverted-mordent', tot['inverted_mordent'], '· mordent', tot['mordent'],
          '· trill', tot['trill'], '· both', tot['both'], '· slur', tot['slur'])
    bad = [p for p in per if p['both']]
    if bad:
        print('same-note trill+mordent:', len(bad), 'pieces', [p['no'] for p in bad][:40])
    if groups:
        print('mixed groupings (변형 박 묶음):',
              ' · '.join(f"{m} {'+'.join(map(str, gs))} {groups[(m, gs)]}마디/{len(group_pieces[(m, gs)])}곡"
                        for (m, gs) in sorted(groups, key=lambda k: (k[0], k[1]))))
    # 장식음: 2음:3음 비율(1음 제외)과 모양 분포
    if g_size:
        n1, n2, n3 = g_size[1], g_size[2], g_size[3]
        print('장식음 무리', sum(g_size.values()),
              f'· 1음 {n1} · 2음 {n2} · 3음 {n3}',
              f'· 2음:3음 {n2/(n2+n3)*100:.1f}:{n3/(n2+n3)*100:.1f}' if n2 + n3 else '')
        print('장식음 모양:', ' · '.join(f'{k} {v}' for k, v in g_shape.most_common()))
        for lv in ('기초', '중급', '고급'):
            row = {s: g_level[(lv, s)] for s in (1, 2, 3) if g_level[(lv, s)]}
            print(f'  {lv}:', ' · '.join(f'{s}음 {v}' for s, v in sorted(row.items())))


if __name__ == '__main__':
    main([int(x) for x in sys.argv[1:]] or None)
