#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""화면 문구에 적는 수치를 악보 데이터에서 다시 센다 (2026-12-06 장식음·표4 반영본).

index.html · assets/app.js 의 안내 문구에 적힌 숫자가 실제 데이터와 100% 맞는지
확인하고, 문구를 고칠 때 쓸 값을 한 번에 뽑는다.

usage: python3 tools/prose_stats.py [--json out.json]
"""
import collections
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import names
from pieces import PIECES
import rate_lib as R

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_js(path, ch):
    s = open(path, encoding='utf-8').read()
    return json.loads(s[s.index(ch):s.rindex(']' if ch == '[' else '}') + 1])


def main():
    out = {}
    print('== 초견 460 ==')
    groups = collections.Counter()
    kinds = collections.Counter()
    last_same = 0
    arts = collections.Counter()
    seq1 = seq8 = 0
    leaps = moves = 0
    notes = low = yeok = 0
    b3 = f6p = leaves = 0
    f6 = eb6 = 0
    f6b = eb6b = 0
    mord_up = mord_low = trill = both = 0
    keydiff = collections.defaultdict(collections.Counter)
    mods = 0
    mod_places = 0
    minms = 9999
    short_tup_ms = 9999
    slow_curves = []
    grace_label_small = 0
    meter_var = collections.Counter()
    var_songs = collections.Counter()
    tup_notes = collections.Counter()
    ylist = []
    for cfg in PIECES:
        br = g.line_breaks(cfg)
        total = g.piece_total(cfg)
        xml, b, mxs = g.build_piece(cfg, breaks_at=br)
        tier = cfg.get('tier', cfg['level'])
        keydiff[tier][g.KEY_LABEL[cfg['key']]] += 1
        if cfg.get('key_changes'):
            mods += 1
            mod_places += len(cfg['key_changes'])
        mid = []
        for mx in mxs:
            items = mx['items']
            main = [it for it in items if not it['rest'] and not it.get('grace')]
            for it in items:
                if it.get('grace'):
                    kinds[it.get('grace_kind')] += 1
                for k in ('caesura', 'words', 'dyn_before', 'fermata', 'stacc', 'accent', 'tenuto'):
                    if it.get(k):
                        arts[k] += 1
                if it.get('mordent') and it.get('mordent_low'):
                    both += 1
                if it.get('mordent'):
                    mord_up += 1
                if it.get('mordent_low'):
                    mord_low += 1
                if it.get('trill'):
                    trill += 1
            # 장식음 무리: 첫 장식음부터 본음까지 (무리 하나 = 한 번)
            for i, it in enumerate(items):
                if it.get('grace') and (i == 0 or not items[i - 1].get('grace')):
                    j = i
                    grp = []
                    while j < len(items) and items[j].get('grace'):
                        grp.append(items[j])
                        j += 1
                    groups[len(grp)] += 1
                    if grp and j < len(items) and grp[-1]['dpos'] == items[j].get('dpos'):
                        last_same += 1
            for it in main:
                mid.append(g.midi_of(*it['pitch']))
                if it.get('tup'):
                    tup_notes[it['ntype']] += 1
                if it.get('seq'):
                    pass
        notes += len(mid)
        low += sum(1 for m in mid if m <= g.LOW_REG_MAX)
        yeok += sum(1 for m in mid if g.YEOK_LO <= m <= g.YEOK_TOP)
        ylist.append(100.0 * sum(1 for m in mid if m >= 82) / max(1, len(mid)))
        if any(m == 58 for m in mid):
            b3 += 1
        if any(m == 89 for m in mid):
            f6p += 1
        f6 += sum(1 for m in mid if m == 89)
        eb6 += sum(1 for m in mid if m == 87)
        if tier in ('중급', '고급') and cfg['level'] != '기초':
            f6b += sum(1 for m in mid if m == 89)
            eb6b += sum(1 for m in mid if m == 87)
        if not any(82 <= m <= 89 for m in mid):
            leaves += 1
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
        # 변형 박 묶음
        for mx in mxs:
            gr = mx.get('groups')
            if gr and mx['meter'] in ((5, 8), (7, 8), (12, 8)):
                meter_var[(g.METER_LABEL[mx['meter']], '+'.join(map(str, gr)))] += 1
    print('본음 %d · 저취 %d(%.1f%%) · 역취 %d(%.1f%%) · 역취/저취 %.2f'
          % (notes, low, 100 * low / notes, yeok, 100 * yeok / notes, yeok / low))
    print('B♭3 곡 %d · F6 곡 %d · 역취 0음 곡 %d' % (b3, f6p, leaves))
    print('F6 %d / E♭6 %d = %.1f%% (중급·고급만 %.1f%%)' % (f6, eb6, 100 * f6 / eb6, 100 * f6b / eb6b))
    print('장식음 무리 %d — 1음 %d · 2음 %d · 3음 %d'
          % (sum(groups.values()), groups[1], groups[2], groups[3]))
    print('장식음 9종', dict(sorted(kinds.items(), key=lambda kv: (kv[0] is None, kv[0]))))
    print('마지막 장식음=본음', last_same)
    print('악상기호', dict(arts))
    print('모르덴트 %d(윗 %d·아래 %d) · 트릴 %d · 겹침 %d' % (mord_up + mord_low, mord_up, mord_low, trill, both))
    print('시퀀스 1~3도 %d · 옥타브 %d · 도약 %d/%d (%.1f%%)'
          % (seq1, seq8, leaps, moves, 100 * leaps / moves))
    print('조표', {k: dict(v) for k, v in keydiff.items()})
    print('조바꿈 %d곡 %d곳' % (mods, mod_places))
    print('연음 음', dict(tup_notes))
    print('변형 박', dict(meter_var))
    print('역취 평균 %.1f%% — 최소 %.1f 최대 %.1f' % (sum(ylist) / len(ylist), min(ylist), max(ylist)))

    # 타임라인에서 재는 값 — 최단음·빠른 연음·변형 박 곡 수
    mn = (9999, None)
    mn_tup = (9999, None)
    short_songs = 0
    short_notes = 0
    var_bars = collections.Counter()
    var_songc = collections.defaultdict(set)
    for cfg in PIECES:
        tl = json.load(open(os.path.join(ROOT, 'data', 'tl', '%03d.json' % cfg['no']),
                            encoding='utf-8'))
        for n in tl['notes']:
            if n[4] == 1:
                continue
            if n[1] < mn[0]:
                mn = (n[1], (cfg['no'], n[3]))
        # 연음 음 — 악보를 조판할 때 만든 item 의 tup 표시로 정확히 센다
        br = g.line_breaks(cfg)
        xml, b, mxs = g.build_piece(cfg, breaks_at=br)
        tempos = cfg['tempos']
        bpm = tempos[1]
        cnt = 0
        for mx in mxs:
            if mx['number'] in tempos:
                bpm = tempos[mx['number']]
            qpm = bpm * (1.5 if mx['meter'] in ((6, 8), (9, 8), (12, 8)) else 1.0)
            for it in mx['items']:
                if it['rest'] or not it.get('tup'):
                    continue
                ms = it['dur'] * 60.0 / (qpm * 12) * 1000.0
                if ms < mn_tup[0]:
                    mn_tup = (round(ms), (cfg['no'], mx['number']))
                if ms < 111:
                    cnt += 1
            gr = mx.get('groups')
            if gr and mx['meter'] in ((5, 8), (7, 8), (12, 8)):
                key = (g.METER_LABEL[mx['meter']], '+'.join(map(str, gr)))
                var_bars[key] += 1
                var_songc[key].add(cfg['no'])
        if cnt:
            short_songs += 1
            short_notes += cnt
    print('최단음 %dms (%s)' % mn)
    print('최단 연음음 %dms (%s)' % mn_tup)
    print('111ms 미만 연음음 %d곡 %d음' % (short_songs, short_notes))
    for k in sorted(var_bars):
        print('  변형 박 %s %s — %d마디 / %d곡'
              % (k[0], k[1], var_bars[k], len(var_songc[k])))

    # 빠른 연음·최단음 (타임라인)
    print('\n== 실전·모의고사 250 ==')
    P = load_js(os.path.join(ROOT, 'data', 'practice.js'), '{')
    items = P['items']
    print('별점', P['meta']['stars'], '유형', P['meta']['cats'])
    print('조성', dict(collections.Counter(it['key'] for it in items)))
    half_total = sum((it['metrics'].get('halfhole') or 0) for it in items)
    print('반규법(조표 밖 음) 빠른 자리 합계', half_total)
    print('역취 평균 %.1f%%' % (sum(it['metrics']['yo'] for it in items) / len(items)))
    bands = collections.defaultdict(lambda: collections.defaultdict(list))
    for it in items:
        m = it['metrics']
        b = bands[it['stars']]
        b['byeon'].append(it['byeon'])
        b['tup'].append(m['tup'])
        b['yo'].append(m['yo'])
        b['grace'].append(m['grace'])
        b['bpm'].append(m['tempoMax'])
        b['half'].append(m.get('halfhole') or 0)
    for st in sorted(bands):
        b = bands[st]
        print('★%.1f (%d곡) 변박 %d~%d · 잇단 %d~%d · 역취 %d~%d%% · 장식음 %d~%d · ♩%d~%d · 반규법 %d~%d'
              % (st, len(b['byeon']), min(b['byeon']), max(b['byeon']), min(b['tup']), max(b['tup']),
                 round(min(b['yo'])), round(max(b['yo'])), min(b['grace']), max(b['grace']),
                 min(b['bpm']), max(b['bpm']), min(b['half']), max(b['half'])))
    ys = [it['metrics']['yo'] for it in items]
    print('역취 25%% 이상 곡 %d' % sum(1 for y in ys if y >= 25))

    if '--json' in sys.argv:
        path = sys.argv[sys.argv.index('--json') + 1]
        json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
