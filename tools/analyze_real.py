#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실전 곡 10개의 리듬·음역 어법을 세어 본다 (읽기 전용).

data/score.json 의 notes[t_ms, dur_ms, midi, measure, graces] 와
measures[ts, dur, beats] 로 박자를 계산한다. 새 곡을 쓸 때 참고하려는 분석.
"""
import json, os, sys, collections

D = ['sae', 'sumsaengsi', 'pulkkot', 'haewon', 'isaenggang-chukhyang',
     'isaenggang-sanjang', 'rinpoche', 'daegeum-solo', 'daegeum-2022', 'chogyeon-2019']
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PC = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']


def name(m):
    return f"{PC[m % 12]}{m // 12 - 1}"


def main():
    for d in D:
        p = os.path.join(ROOT, d, 'data', 'score.json')
        if not os.path.exists(p):
            continue
        s = json.load(open(p, encoding='utf-8'))
        notes = s.get('notes') or []
        ms = s['measures']
        print(f"\n===== {d}  bpm {s.get('bpm')}  마디 {len(ms)}  음 {len(notes)}")
        if not notes:
            print('  (음표 타임라인 없음 — 스캔 악보)')
            print('  박자표:', collections.Counter(tuple(m['ts']) for m in ms).most_common())
            continue
        ts = collections.Counter(tuple(m['ts']) for m in ms)
        print('  박자표:', ts.most_common())
        # 박 길이(ms)와 마디 시작
        barlen = {}
        for m in ms:
            barlen[m['n']] = m['dur'] / max(1, m['beats'])     # 한 박(마디 박자표의 1박)
        # 음가를 '16분음표 개수'로 환산
        vals = collections.Counter()
        reg = collections.Counter()
        total = 0
        for n in notes:
            t, du, mid, bar, gr = n[0], n[1], n[2], n[3], n[4]
            b = barlen.get(bar)
            if not b:
                continue
            beat = du / b                     # 박 단위(4/4면 4분, 6/8이면 점4분)
            vals[round(beat, 2)] += 1
            total += 1
            if mid <= 62:
                reg['저취'] += 1
            elif mid >= 84:
                reg['역취'] += 1
            else:
                reg['평취'] += 1
        print('  음가(박 단위) 상위:', vals.most_common(10))
        print('  음역:', dict(reg), ' 최저', name(min(n[2] for n in notes)),
              ' 최고', name(max(n[2] for n in notes)))
        # 음 이동
        seq = [n[2] for n in notes]
        steps = [b - a for a, b in zip(seq, seq[1:])]
        leaps = sum(1 for x in steps if abs(x) >= 7)
        same = sum(1 for x in steps if x == 0)
        up = sum(1 for x in steps if x > 0)
        print(f'  이동: 5도이상 {leaps} ({leaps/max(1,len(steps)):.1%}) 동음 {same} 상행 {up/max(1,len(steps)):.0%}')
        # 쉼(음 사이 빈틈)
        gaps = []
        for a, b in zip(notes, notes[1:]):
            g = b[0] - (a[0] + a[1])
            if g >= 250:
                gaps.append(g)
        if gaps:
            print(f'  쉼: {len(gaps)}곳 평균 {sum(gaps)/len(gaps):.0f}ms 최대 {max(gaps)}ms')
        # 마디당 음 수
        per = collections.Counter(n[3] for n in notes)
        print('  마디당 음 수 평균 %.1f' % (sum(per.values()) / max(1, len(per))))
        # 꾸밈음
        gr = sum(len(n[4]) for n in notes if len(n) > 4 and n[4])
        print('  꾸밈음(장식음) 수:', gr)


if __name__ == '__main__':
    main()
