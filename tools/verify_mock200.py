#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""모의고사 200곡 전수 검증.

기존 460곡 검수 규칙을 모의고사에도 그대로 적용한다.
  · validate_xml        음역 B♭3~F6 · 마디 시가 합 · 활 기호 0
  · check_grouping      박 묶음·빔·슬러 시작 자리 + 타임라인 박/묶음 대조
  · check_slur_dir      슬러가 기둥 반대쪽에 그려졌는지 (조판 SVG)
  · check_ornaments     모르덴트 방향 · 트릴 겹침
  · check_graces        장식음 끝음=본음 · 무리 안 같은 음
  · 110ms               연음 음 하나가 110ms보다 짧지 않은지 (템포 반영)
  · 타임라인            7단 · 마디 수 · 좌표

usage
  python3 tools/verify_mock200.py 1001 1050     # 구간 검증 → work/mock_verify/*.json
  python3 tools/verify_mock200.py --merge       # 구간 결과 합치기 + 통계
"""
import os, sys, json, glob, statistics, collections, math

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
import gen_mock200 as gm
import gen_real100 as gr
import check_grouping, check_slur_dir, check_ornaments, check_graces

ALL = gm.MOCK_PIECES + gr.real_pieces()

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = os.path.join(REPO, 'work', 'mock_verify')
TL = os.path.join(REPO, 'data', 'tl')


def bpm_at(cfg, mnum):
    keys = sorted(cfg['tempos'])
    cur = cfg['tempos'][keys[0]]
    for k in keys:
        if k <= mnum:
            cur = cfg['tempos'][k]
    return cur


def tuplet_ms_audit(cfg, mxs):
    """연음 음 하나의 실제 길이(ms). 110ms 미만이면 위반."""
    bad, shortest = [], (1e9, None)
    for mx in mxs:
        bpm = bpm_at(cfg, mx['number'])
        for it in mx['items']:
            if not it.get('tup') or it.get('grace'):
                continue
            if float(it['dur']) >= g.TUPLET_MIN_UNITS:
                continue
            ms = g.tuplet_note_ms(it['dur'], mx['meter'], bpm)
            if ms < shortest[0]:
                shortest = (ms, (mx['number'], it['dur']))
            if ms < g.TUPLET_MIN_MS:
                bad.append((mx['number'], float(it['dur']), round(ms)))
    return bad, shortest


def feature_profile(mxs):
    """한 곡에 실제로 섞여 나온 리듬 요소 (검수·보고용)."""
    feats = set()
    for mx in mxs:
        t = 0
        bounds = g.beat_bounds(mx['meter'], mx.get('groups'))[:-1]
        for it in mx['items']:
            if it.get('grace'):
                continue
            if it.get('tup'):
                feats.add('5잇단+' if (it['tup'] or (3, 2))[0] >= 5 else '3잇단')
            if it.get('dot') and it['ntype'] == 'eighth':
                feats.add('붓점')
            if it['rest'] and t not in (0,) and t in bounds:
                feats.add('엇박쉼표')
            if it.get('tie'):
                feats.add('붙임줄')
            if it['ntype'] in ('16th', '32nd') and not it.get('tup'):
                feats.add('16분')
            if it.get('acc'):
                feats.add('임시표')
            if it.get('trill'):
                feats.add('트릴')
            if it.get('mordent') or it.get('mordent_low'):
                feats.add('모르덴트')
            t += it['dur']
    return sorted(feats)


def verify(cfg):
    errs = []
    xml, mxs = gm.build_one(cfg)
    mt = gm.measure_metrics(cfg, mxs)
    try:
        g.validate_xml(xml, cfg)
    except AssertionError as e:
        errs.append(str(e))
    if '<down-bow' in xml or '<up-bow' in xml:
        errs.append('활 기호')
    bad, shortest = tuplet_ms_audit(cfg, mxs)
    if bad:
        errs.append(f'110ms 미만 연음 {len(bad)}건 {bad[:3]}')
    try:
        gbad, _used = check_grouping.check_piece(cfg, use_timeline=True)
    except Exception as e:
        gbad = [f'exception {e}']
    if gbad:
        errs.append(f'박 묶음 {len(gbad)}건 {gbad[:3]}')
    try:
        slur = [r for r in check_slur_dir.analyse(cfg) if not r['ok']]
    except Exception as e:
        slur = [dict(why=str(e))]
    if slur:
        errs.append(f'슬러 방향 {len(slur)}건 {slur[:2]}')
    orn = check_ornaments.scan(cfg)
    if orn['bad'] or orn['both']:
        errs.append(f"모르덴트 방향 {orn['bad']} · 겹침 {orn['both']}")
    last, inside, single, sizes = check_graces.scan(cfg)
    if last or inside or single:
        errs.append(f'장식음 끝음=본음 {len(last)} · 같은 음 {len(inside)} · 1음 {len(single)}')
    tl_path = os.path.join(TL, f"{cfg['no']:03d}.json")
    tl_ok = os.path.exists(tl_path)
    if tl_ok:
        tl = json.load(open(tl_path, encoding='utf-8'))
        if len(tl['bars']) != g.piece_total(cfg):
            errs.append(f"타임라인 마디 {len(tl['bars'])}")
        if len(tl['systems']) != 7:
            errs.append(f"타임라인 단 {len(tl['systems'])}")
    else:
        errs.append('타임라인 없음')
    return dict(no=cfg['no'], m=cfg['m'], tier=cfg['tier'],
                bars=mt['bars'], notes=mt['notes'],
                meters=len(set(m for _, m in cfg['sections'])),
                meter_changes=mt['meter_changes'], key_changes=mt['key_changes'],
                tuplets=mt['tup_bars'], tuplets5=mt['tup5_bars'],
                yeok_pct=round(mt['yeok_pct'], 1), low_pct=round(mt['low_pct'], 1),
                acc_pct=round(mt['acc_pct'], 1), leap_pct=round(mt['leap_pct'], 1),
                graces=mt['graces'], mords=mt['mords'], trills=mt['trills'],
                bpm=mt['bpm'], shortest_ms=round(shortest[0], 1) if shortest[1] else None,
                feats=feature_profile(mxs), errs=errs)


def main(a, b):
    os.makedirs(OUT, exist_ok=True)
    out = []
    for cfg in ALL:
        if not (a <= cfg['no'] <= b):
            continue
        r = verify(cfg)
        out.append(r)
        flag = 'OK ' if not r['errs'] else 'ERR'
        print(f"{flag} {cfg['m']} tier{r['tier']} {r['bars']}마디 {len(r['feats'])}요소 "
              f"min {r['shortest_ms']}ms " + ('; '.join(r['errs'])[:120]), flush=True)
    path = os.path.join(OUT, f'{a}-{b}.json')
    json.dump(out, open(path, 'w', encoding='utf-8'), ensure_ascii=False)
    print('saved', path, 'errors', sum(1 for r in out if r['errs']))


def merge():
    rows = []
    for p in sorted(glob.glob(os.path.join(OUT, '*.json'))):
        if os.path.basename(p) == 'report.json':
            continue
        rows += json.load(open(p, encoding='utf-8'))
    rows.sort(key=lambda r: r['no'])
    meta = {}
    for name in ('tools/source/mock.json', 'tools/source/real.json'):
        path = os.path.join(REPO, name)
        if os.path.exists(path):
            meta.update({r['no']: r for r in json.load(open(path, encoding='utf-8'))})
    for r in rows:
        r['stars'] = meta[r['no']]['stars']
    reps = [x for x in rows if x['errs']]
    stars = collections.Counter(r['stars'] for r in rows)
    feat = collections.Counter(len(r['feats']) for r in rows)
    mn = min(r['shortest_ms'] for r in rows if r['shortest_ms'])
    report = dict(
        pieces=len(rows), errors=len(reps), error_rows=reps[:10],
        stars={str(k): stars[k] for k in sorted(stars)},
        feature_count=dict(sorted(feat.items())),
        shortest_ms=mn,
        meters=sum(1 for r in rows if r['meters'] >= 3),
        key_changes=sum(1 for r in rows if r['key_changes']),
        tuplet5_bars=sum(1 for r in rows if r['tuplets5']),
        bars=[min(r['bars'] for r in rows), max(r['bars'] for r in rows)],
        yeok_pct=[round(statistics.mean(r['yeok_pct'] for r in rows), 1),
                  round(max(r['yeok_pct'] for r in rows), 1)],
        low_pct=[round(statistics.mean(r['low_pct'] for r in rows), 1),
                 round(max(r['low_pct'] for r in rows), 1)],
    )
    json.dump(report, open(os.path.join(OUT, 'report.json'), 'w', encoding='utf-8'),
              ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    if '--merge' in sys.argv:
        merge()
        sys.exit(0)
    args = [int(x) for x in sys.argv[1:] if x.isdigit()]
    main(args[0], args[1])
