# -*- coding: utf-8 -*-
"""역취(시·도·레·미♭ = B5·C6·D6·E♭6, MIDI 83~87) 사용 빈도를 실측한다.

`data/tl/NNN.json` 의 실제 음표(장식음 포함)에서 센다. `data/pieces.js` 의
제목·태그·설명(focus)에 '역취'가 적힌 곡이 실제로 역취 음을 갖는지도 함께 본다.

usage: python3 tools/yeok_stats.py [--json out.json]
"""
import glob
import json
import os
import sys
import collections

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
YEOK_LO, YEOK_HI = 83, 87          # 시5 B5 ~ 미♭6 E♭6


def load_pieces():
    s = open(os.path.join(REPO, 'data', 'pieces.js'), encoding='utf-8').read()
    i = s.find('[')
    return json.loads(s[i:s.rfind(']') + 1])


def main():
    meta = {p['no']: p for p in load_pieces()}
    rows = []
    for f in sorted(glob.glob(os.path.join(REPO, 'data', 'tl', '*.json'))):
        d = json.load(open(f, encoding='utf-8'))
        notes = d.get('notes') or []
        # v==1 은 장식음(꾸밈음)이다. 통계는 본음만 센다 (README·화면 수치와 같은 기준).
        main_notes = [n for n in notes if n[4] != 1]
        pitches = [n[2] for n in main_notes]
        p = meta.get(d['no'], {})
        text = (p.get('title', '') + ' ' + p.get('focus', '') + ' '
                + ' '.join(p.get('tags', [])))
        rows.append(dict(
            no=d['no'], level=meta.get(d['no'], {}).get('level', d.get('level')),
            title=d['title'], notes=len(pitches),
            yeok=sum(1 for m in pitches if YEOK_LO <= m <= YEOK_HI),
            hi=sum(1 for m in pitches if m >= YEOK_LO),
            low=sum(1 for m in pitches if m <= 62),
            c84=sum(1 for m in pitches if m >= 84),
            measures_yeok=sum(1 for b in d.get('bars', [])
                              if any(YEOK_LO <= n[2] <= YEOK_HI for n in main_notes
                                     if b['t'] * 12 <= n[0] / 70.0 < (b['t'] + b['d']) * 12)),
            claimed='역취' in text,
            pitches=dict(collections.Counter(m for m in pitches if YEOK_LO <= m <= YEOK_HI))))

    out = dict(pieces=len(rows),
               notes=sum(r['notes'] for r in rows),
               yeok=sum(r['yeok'] for r in rows),
               hi=sum(r['hi'] for r in rows),
               low=sum(r['low'] for r in rows),
               c84=sum(r['c84'] for r in rows),
               low_pieces=sum(1 for r in rows if r['low']),
               c84_pieces=sum(1 for r in rows if r['c84']))
    out['levels'] = {}
    for lv in ('초급', '중급', '고급'):
        ps = [r for r in rows if r['level'] == lv]
        out['levels'][lv] = dict(
            pieces=len(ps), notes=sum(r['notes'] for r in ps),
            yeok=sum(r['yeok'] for r in ps), hi=sum(r['hi'] for r in ps),
            zero=sum(1 for r in ps if r['hi'] == 0),
            under8=sum(1 for r in ps if r['hi'] < 8),
            claimed=sum(1 for r in ps if r['claimed']),
            claimed_zero=sum(1 for r in ps if r['claimed'] and r['hi'] == 0),
            claimed_under8=sum(1 for r in ps if r['claimed'] and r['hi'] < 8))
    dist = collections.Counter()
    for r in rows:
        for k, v in r['pitches'].items():
            dist[int(k)] += v
    out['pitch_dist'] = dict(sorted(dist.items()))
    out['claimed_total'] = sum(1 for r in rows if r['claimed'])
    out['claimed_zero_total'] = sum(1 for r in rows if r['claimed'] and r['hi'] == 0)
    out['claimed_under8_total'] = sum(1 for r in rows if r['claimed'] and r['hi'] < 8)
    out['worst'] = [[r['no'], r['title'], r['hi']] for r in
                    sorted(rows, key=lambda r: r['hi'])[:15] if r['hi'] < 8]

    print(json.dumps(out, ensure_ascii=False, indent=1))
    if '--json' in sys.argv:
        path = sys.argv[sys.argv.index('--json') + 1]
        json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('saved', path)
    if '--rows' in sys.argv:
        path = sys.argv[sys.argv.index('--rows') + 1]
        json.dump(rows, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        print('saved', path)


if __name__ == '__main__':
    main()
