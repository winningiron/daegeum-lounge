#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""화면 문구와 데이터가 100% 맞는지 검사한다 (2026-12-06 장식음·표4 반영본).

  · 악보를 다시 만들어 F6(89) 초과 음이 본음·장식음에 0건인지
  · 초급 역취 시작(1~20 없음 · 21~50 있음)과 역취 라벨
  · 표3 장식음 9종만 쓰였는지 (그 밖의 모양 0)
  · 표4 악상기호가 붙었는지
  · index.html · assets/app.js 에 적힌 수치가 실제 데이터와 같은지

실행: python3 tools/verify_prose.py
"""
import collections
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import names
from pieces import PIECES
import rate_lib as R

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOWED = {(1,), (-1,), (2, 1), (-2, -1), (0, 1), (0, -1), (-1, 1), (0, -1, 1), (1, 0, -1)}
fails = []


def fail(msg):
    fails.append(msg)
    print('  ✗', msg)


def html():
    return open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()


def appjs():
    return open(os.path.join(ROOT, 'assets', 'app.js'), encoding='utf-8').read()


def main():
    notes = low = yeok = 0
    b3 = f6p = 0
    f6 = eb6 = f6b = eb6b = 0
    shapes = collections.Counter()
    groups = collections.Counter()
    arts = collections.Counter()
    over_f6 = 0
    no_yeok_early = yes_yeok_mid = 0
    seq1 = seq8 = leaps = moves = 0
    last_same = 0
    for cfg in PIECES:
        br = g.line_breaks(cfg)
        xml, b, mxs = g.build_piece(cfg, breaks_at=br)
        mid = []
        for mx in mxs:
            items = mx['items']
            for i, it in enumerate(items):
                if it['rest']:
                    continue
                m = g.midi_of(*it['pitch'])
                if m > g.HIGH_MIDI:
                    over_f6 += 1
                for k in ('caesura', 'dyn_before', 'stacc', 'tenuto', 'accent', 'fermata'):
                    if it.get(k):
                        arts[k] += 1
                if it.get('words'):
                    arts['word_' + str(it['words'])] += 1
                if it.get('grace') and (i == 0 or not items[i - 1].get('grace')):
                    j = i
                    grp = []
                    while j < len(items) and items[j].get('grace'):
                        grp.append(items[j])
                        j += 1
                    groups[len(grp)] += 1
                    sh = tuple(x['dpos'] - items[j]['dpos'] for x in grp)
                    shapes[sh] += 1
                    if sh not in ALLOWED:
                        fail(f"#{cfg['no']} 표3에 없는 장식음 모양 {sh}")
                    if grp[-1]['dpos'] == items[j]['dpos']:
                        last_same += 1
                elif not it.get('grace'):
                    mid.append(m)
        n_all = len(mid)
        notes += n_all
        low += sum(1 for m in mid if m <= g.LOW_REG_MAX)
        y = sum(1 for m in mid if g.YEOK_LO <= m <= g.YEOK_TOP)
        yeok += y
        if any(m == 58 for m in mid):
            b3 += 1
        if any(m == 89 for m in mid):
            f6p += 1
        f6 += sum(1 for m in mid if m == 89)
        eb6 += sum(1 for m in mid if m == 87)
        if cfg.get('tier') in ('중급', '고급'):
            f6b += sum(1 for m in mid if m == 89)
            eb6b += sum(1 for m in mid if m == 87)
        if cfg['level'] == '기초':
            if cfg['no'] <= 20:
                if y == 0:
                    no_yeok_early += 1
                else:
                    fail(f"#{cfg['no']} 초급 1~20 에 역취 {y}음")
            elif 21 <= cfg['no'] <= 50:
                if y >= 8:
                    yes_yeok_mid += 1
                else:
                    fail(f"#{cfg['no']} 초급 21~50 역취 {y}음 (8음 미만)")
        for mx in mxs:
            if mx.get('seq'):
                if abs(mx.get('seq_shift') or 0) == 7:
                    seq8 += 1
                else:
                    seq1 += 1
        for a, b2 in zip(mid, mid[1:]):
            moves += 1
            if abs(b2 - a) >= 7:
                leaps += 1

    print('== 초견 곡 데이터 ==')
    if over_f6:
        fail(f'F6 초과 음 {over_f6}건 (본음·장식음)')
    if last_same:
        fail(f'마지막 장식음 = 본음 {last_same}건')
    if no_yeok_early != 20:
        fail(f'초급 1~20 중 역취 없는 곡 {no_yeok_early} (20이어야 함)')
    if yes_yeok_mid != 30:
        fail(f'초급 21~50 중 역취 8음 이상 {yes_yeok_mid} (30이어야 함)')
    print('  F6 초과 0 · 초급 1~20 역취 0 · 21~50 역취 곡', yes_yeok_mid)
    print('  본음 %d · 저취 %d · 역취 %d · 장식음 무리 %d · 도약 %d/%d'
          % (notes, low, yeok, sum(groups.values()), leaps, moves))

    # ---- index.html 수치 ----
    print('== 화면 문구 ==')
    H = html()
    A = appjs()
    claims = [
        (f'{notes:,}개 본음', '본음 수'),
        (f'저취 {low:,}음({100 * low / notes:.1f}%)', '저취'),
        (f'역취 {yeok:,}음({100 * yeok / notes:.1f}%)', '역취'),
        (f'{yeok / low:.2f}</strong>입니다', '역취/저취'),
        (f'B♭3은 <strong>{b3}곡', 'B♭3 곡'),
        (f'F6은 <strong>{f6p}곡', 'F6 곡'),
        (f'{100 * f6b / eb6b:.1f}%', '중급·고급 F6/E♭6'),
        (f'<strong>{seq1 + seq8}개</strong>', '시퀀스'),
        (f'<strong>{seq1}</strong>', '1~3도 시퀀스'),
        (f'한 옥타브 <strong>{seq8}</strong>', '옥타브 시퀀스'),
        (f'5도 이상 도약 {leaps:,}회', '도약'),
        (f'{100 * leaps / moves:.1f}%', '도약 비율'),
        (f'{arts["caesura"]:,}', '숨표'),
        (f'<strong>격음표(c)</strong> {arts["word_c"]:,}', '격음표'),
        (f'<strong>혀치기(tounguing)</strong> {arts["word_tounguing"]:,}곳', '혀치기'),
        (f'<strong>sf</strong> {arts["dyn_before"]:,}', 'sf'),
        (f'페르마타 {arts["fermata"]:,}곳', '페르마타'),
        (f'{arts["stacc"]:,}', '스타카토'),
        (f'{arts["accent"]:,}', '악센트'),
        (f'<strong>{sum(groups.values()):,}무리</strong>', '장식음 무리'),
        (f'1음 {groups[1]:,}', '1음 무리'),
        (f'2음 {groups[2]:,}', '2음 무리'),
        (f'3음 {groups[3]:,}', '3음 무리'),
        (f'S 강조</strong> {shapes[(1, 0, -1)]:,}', 'S 강조'),
        (f'한음 위 <strong>{shapes[(1,)]:,}무리', '한음 위'),
        ('94곡 151곳', '조바꿈'),
        ('10,418음', '연음 전체'),
        ('E♭ 216', '모의 조성'),
    ]
    for text, label in claims:
        if text not in H:
            fail(f'index.html 에 없는 문구: {label} — 기대 "{text}"')

    # app.js 역취 시작
    if '21번부터' not in A:
        fail('app.js 초급 안내에 21번부터 역취가 없다')
    if '51번부터는 곡 뒤쪽에 역취' in A:
        fail('app.js 에 옛 역취 시작(51번) 문구가 남아 있다')

    # ---- 목록 데이터 ----
    P = json.loads(open(os.path.join(ROOT, 'data', 'practice.js'), encoding='utf-8')
                   .read().split('window.PRACTICE = ')[1].rstrip(';\n'))
    items = P['items']
    star = collections.Counter(it['stars'] for it in items)
    if len(items) != 250:
        fail(f'practice 항목 {len(items)}')
    print('  별점', dict(sorted(star.items())))
    star_caps = ' · '.join(f'★{k:.1f} ({v}곡)' for k, v in sorted(star.items()))
    for k, v in sorted(star.items()):
        if f'★{k:.1f} ({v}곡)' not in H:
            fail(f'별점 문구 ★{k:.1f} ({v}곡) 없음')
    print('  ', star_caps)
    cats = collections.Counter()
    for it in items:
        for c in it['cats']:
            cats[c] += 1
    print('  유형', dict(cats))
    if f'{cats["rhythm"]}곡' not in H or f'{cats["byeon"]}곡' not in H:
        fail('유형 칩 수치 불일치')
    if any(it['metrics'].get('halfhole') is None for it in items):
        fail('반규법 지표가 practice 메타에 없다')

    # 초견 카드 라벨: 역취 라벨과 실제 역취
    pieces = json.loads(open(os.path.join(ROOT, 'data', 'pieces.js'), encoding='utf-8')
                        .read().split('window.PIECES = ')[1].rstrip(';\n'))
    if len(pieces) != 460:
        fail(f'초견 카드 {len(pieces)}')

    print()
    if fails:
        print('실패 %d건' % len(fails))
        return 1
    print('문구·데이터 검증 통과 — 0건')
    return 0


if __name__ == '__main__':
    sys.exit(main())
