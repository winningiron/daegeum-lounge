#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""200곡의 연주 타임라인 + 악보 마디 좌표를 data/tl/*.json 으로 뽑는다.

음표·쉼표·붙임줄(tie)·장식음(grace)·템포·박자는 tools/gen_scores.py 의 build_piece()
결과(마디별 items)에서 그대로 가져온다. 악보 PNG/PDF 는 읽기만 하고 덮어쓰지 않는다.

마디별 `b`(박 시작 위치, 1/12 쿼터 단위)와 `g`(8분음표 박 묶음, 예 [2,3,2])는
그 마디의 실제 빔 묶음을 따른다. 5/8·7/8·12/8 변형 묶음 마디는 그룹마다 첫 8분음표가
박이 되어, 웹 플레이어의 메트로놈이 그 자리에 중강을 찍는다 (4/4 등은 g 없음 → 기존 규칙).

마디 좌표:
  1) 배포된 scores/NNN.png 에서 오선 5줄을 찾아 7단의 위/아래(y)와 그 줄의 왼·오른 끝(x)을 잰다.
  2) 조판에 쓴 SVG(tools/gen_scores.py 와 같은 경로로 다시 만든 것 — PNG 와 픽셀 단위로 같다)에서
     단 안의 마디별 가로 위치를 문서 단위로 얻는다.
  3) 단마다 1)의 왼·오른 끝에 맞춰 선형으로 환산한다 (세로는 오선 위치를 그대로 사용).

커서 시작점(마디 상자 왼쪽 끝):
  단 첫머리나 박자·조가 바뀌는 마디는 높은음자리표·조표·박자표가 마디 앞머리를 차지한다.
  그런 마디의 상자 왼쪽 끝은 마디줄이 아니라 layer(음표·쉼표·빔)의 가장 왼쪽 잉크에서
  반 칸 남짓 앞으로 잡는다. 그래야 커서가 기호 위를 지나가지 않고 첫 음표/쉼표에서 시작한다.
  앞머리 기호가 없는 마디는 예전처럼 마디줄 바로 뒤부터 시작한다. 마디 오른쪽 끝(세로줄)은 그대로.
결과는 이미지 크기로 나눈 비율(fx, fy, fw, fh)이라 화면 배율과 무관하다.
"""
import os, sys, json, re
import xml.etree.ElementTree as ET
from PIL import Image
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_scores as g
from pieces import PIECES

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(REPO, 'data', 'tl')
NS = '{http://www.w3.org/2000/svg}'
TICKS_PER_QUARTER = 12
COMPOUND = ((6, 8), (9, 8), (12, 8))
WARNINGS = []


def warn(msg):
    """조판·타임라인의 이상은 멈추지 않고 모아서 보고한다."""
    WARNINGS.append(msg)


# ------------------------------------------------------------------ SVG
# 커서 시작점을 앞머리 기호(음자리표·조표·박자표) 뒤로 미는 여백 — 오선 한 칸의 비율
HEAD_PAD_SPACES = 0.45


def _nums(s):
    return [float(v) for v in re.findall(r'-?\d+\.?\d*', s)]


def _ink_x(el, acc):
    """요소와 자손이 실제로 그려지는 x 좌표를 acc 에 모은다."""
    for e in el.iter():
        _ink_x_one(e, acc)


def _ink_x_one(el, acc):
    tag = el.tag.split('}')[-1]
    if tag == 'path':
        acc.extend(_nums(el.attrib.get('d', ''))[0::2])
    elif tag == 'ellipse':
        cx, rx = float(el.attrib.get('cx', 0)), float(el.attrib.get('rx', 0))
        acc.extend([cx - rx, cx + rx])
    elif tag == 'circle':
        cx, r = float(el.attrib.get('cx', 0)), float(el.attrib.get('r', 0))
        acc.extend([cx - r, cx + r])
    elif tag == 'rect':
        x, w = float(el.attrib.get('x', 0)), float(el.attrib.get('width', 0))
        acc.extend([x, x + w])
    elif tag == 'use':
        m = re.search(r'translate\(\s*(-?\d+\.?\d*)', el.attrib.get('transform', ''))
        if m:
            acc.append(float(m.group(1)))


def svg_systems(cfg):
    """마디별 (x0, x1, 커서 시작점) 문서 단위 + 오선 y. render() 안의 SVG 생성 부분과 같은 경로."""
    br = g.line_breaks(cfg)
    total = g.piece_total(cfg)
    xml, builder, mxs = g.build_piece(cfg, breaks_at=br)
    import verovio
    tk = verovio.toolkit()
    opts = g.layout_for(xml, dict(breaks='encoded'))
    tk.setOptions(opts)
    tk.loadData(xml)
    svg = tk.renderToSVG(1)
    if svg.count('class="measure"') != total:
        raise RuntimeError(f"#{cfg['no']}: 마디 수 불일치")
    svg = g.spread_systems(svg, opts['pageHeight'])
    svg = re.sub(r'<rect class="page-margin"[^>]*/>', '', svg)

    root = ET.fromstring(svg)
    ds = [c for c in root if c.attrib.get('class') == 'definition-scale'][0]
    pm = [c for c in ds.iter(NS + 'g') if c.attrib.get('class') == 'page-margin'][0]
    out = []
    for sysg in [c for c in pm.iter(NS + 'g') if c.attrib.get('class') == 'system']:
        measures, ys, line_ys = [], [], []
        for m in [c for c in sysg.iter(NS + 'g') if c.attrib.get('class') == 'measure']:
            xs, yv, content, head_x = [], [], [], []
            for st in [c for c in m if c.attrib.get('class') == 'staff']:
                for p in st.iter(NS + 'path'):
                    nums = [float(v) for v in re.findall(r'-?\d+\.?\d*', p.attrib.get('d', ''))]
                    if len(nums) >= 4:
                        xs.extend([nums[0], nums[2]])
                        yv.extend([nums[1], nums[3]])
                # staff 바로 아래: 오선(5줄) · clef/keySig/meterSig · layer
                for c in st:
                    cls = (c.attrib.get('class') or '').split()
                    if cls and cls[0] in ('clef', 'keySig', 'meterSig'):
                        acc = []
                        _ink_x(c, acc)                   # 마디 앞머리 기호의 오른끝
                        if acc:
                            head_x.append(max(acc))
                    elif cls and cls[0] == 'layer':
                        acc = []
                        _ink_x(c, acc)
                        if acc:
                            content.append(min(acc))
                    elif c.tag == NS + 'path' and not cls:
                        n = _nums(c.attrib.get('d', ''))
                        if len(n) == 4 and n[1] == n[3]:
                            line_ys.append(n[1])
            if xs:
                measures.append(dict(a=min(xs), b=max(xs),
                                     cx=(min(content) if content else None),
                                     head=(max(head_x) if head_x else None)))
                ys.extend(yv)
        # 마디줄 폭(2~10단위)이 겹치지 않게 이어 붙인다
        for i in range(len(measures) - 1):
            a, b = measures[i], measures[i + 1]
            if b['a'] < a['b'] - 20:
                measures[i]['b'] = max(a['b'], b['a'])
        lv = sorted(set(line_ys))
        gaps = [y1 - y0 for y0, y1 in zip(lv, lv[1:]) if 20 < y1 - y0 < 400]
        space = float(np.median(gaps)) if gaps else 140.0
        out.append(dict(measures=measures, space=space, y0=min(ys), y1=max(ys)))
    return out, mxs, total


# ------------------------------------------------------------------ PNG
def staff_rows(dark):
    h, w = dark.shape
    runs = []
    for y in range(h):
        row = dark[y]
        idx = np.flatnonzero(np.diff(np.concatenate(([0], row.view(np.int8), [0]))))
        best = (idx[1::2] - idx[0::2]).max() if len(idx) else 0
        if best > w * 0.55:
            if runs and y - runs[-1] <= 2:
                continue
            runs.append(y)
    systems, cur = [], []
    for y in runs:
        if cur and y - cur[-1] > 26:
            systems.append(cur)
            cur = []
        cur.append(y)
    if cur:
        systems.append(cur)
    out = []
    for s in systems:
        if len(s) >= 5:
            out.append((s[0], s[4]))
        elif len(s) == 4:
            out.append((s[0], s[0] + 48))
    return out


def png_systems(no):
    im = Image.open(os.path.join(REPO, 'scores', f'{no:03d}.png')).convert('L')
    W, H = im.size
    dark = np.array(im) < 160
    rows = staff_rows(dark)
    if len(rows) != 7:
        raise RuntimeError(f'#{no}: 단 {len(rows)}개 (7개여야)')
    out = []
    for (y0, y1) in rows:
        xs = np.flatnonzero(dark[y0])
        out.append(dict(y0=int(y0), y1=int(y1), x0=int(xs[0]), x1=int(xs[-1])))
    return out, W, H


def measure_boxes(cfg, svg_sys, png_sys, W, H, expect):
    boxes, sysinfo = [], []
    if len(svg_sys) != 7 or len(png_sys) != 7:
        raise RuntimeError(f"#{cfg['no']}: 단 수 불일치 (SVG {len(svg_sys)} · PNG {len(png_sys)})")
    for si, (sv, pn) in enumerate(zip(svg_sys, png_sys)):
        ms = sv['measures']
        if len(ms) != expect[si]:
            raise RuntimeError(f"#{cfg['no']}: {si + 1}단 마디 {len(ms)}개 (계획 {expect[si]})")
        d0, d1 = ms[0]['a'], ms[-1]['b']
        scale = (pn['x1'] - pn['x0']) / (d1 - d0)
        pad_top, pad_bot = 9, 10
        sysinfo.append(dict(y0=pn['y0'] - pad_top, y1=pn['y1'] + pad_bot))
        for mm in ms:
            a, b = mm['a'], mm['b']
            # 앞머리에 음자리표·조표·박자표가 있는 마디: 첫 음표/쉼표 잉크 앞에서 시작
            if (mm['head'] is not None and mm['cx'] is not None
                    and mm['head'] < mm['cx'] - sv['space'] * 0.5):
                a = max(a, mm['cx'] - sv['space'] * HEAD_PAD_SPACES)
            x0 = pn['x0'] + (a - d0) * scale
            x1 = pn['x0'] + (b - d0) * scale
            boxes.append(dict(s=si,
                              x=x0 / W, w=(x1 - x0) / W,
                              y=(pn['y0'] - pad_top) / H,
                              h=(pn['y1'] + pad_bot - pn['y0'] + pad_top) / H))
    return boxes, sysinfo


# ------------------------------------------------------------------ 타임라인
def midi_of(p):
    return 12 * (p[1] + 1) + g.LETTER_SEMI[p[0]] + p[2]


GRACE_MIN_GAP = 0.025   # 초 — 장식음 사이·본음 앞 최소 간격
GRACE_EPS = 0.008       # 초 — 직전 본음 시작과 같은 밀리초에 찍히지 않게


def bar_clock(cfg, mxs):
    """마디별 (번호, 시작 초, 길이 초, qpm, 초/틱). tempo·meter 로만 정해진다."""
    tempos = cfg['tempos']
    cur_bpm = None
    t = 0.0
    out = []
    for mx in mxs:
        n, meter = mx['number'], mx['meter']
        if n in tempos:
            cur_bpm = tempos[n]
        qpm = cur_bpm * (1.5 if meter in COMPOUND else 1.0)
        spt = 60.0 / (qpm * TICKS_PER_QUARTER)
        quarters = meter[0] * 4.0 / meter[1]
        dur = quarters * 60.0 / qpm
        out.append((n, t, dur, qpm, spt))
        t += dur
    return out


def score_notes(cfg, mxs, total):
    """마디 items 를 악보 순서대로 훑어 연주 음표 목록을 만든다 (악보 좌표와 무관).

    장식음은 본음 앞 짧은 선행 타격으로, 앞 음의 꼬리를 물고 들어가는 것은 그대로 두되
    직전 본음이 시작하기 전으로는 거슬러 올라가지 않는다. 본음 시각에서 lead×음수로
    계산한 시작이 직전 본음의 시작보다 앞서면, 시작 시각으로 정렬한 재생 타임라인에서
    장식음 무리가 끊기고(다른 음이 무리 사이로 끼고) 같은 시각·같은 음의 중복 항목이
    생긴다(예: 16분음표 둘 사이에 끼는 2음 장식). 그래서 직전 본음 시작 + GRACE_EPS 로
    클램프하고, 그 자리가 본음에 너무 붙으면 최소 간격만큼만 남긴다.
    """
    notes = []
    pending = None
    last_start = 0.0               # 직전에 소리 난 음이 시작한 시각(초)
    for (n, t, dur, qpm, sec_per_tick), mx in zip(bar_clock(cfg, mxs), mxs):
        items = mx['items']
        onsets, tick = [], 0
        for it in items:
            onsets.append(tick)
            tick += it['dur'] or 0

        _flat = [x for x in items if not x['rest'] and not x.get('grace')]
        _final_note = _flat[-1] if (n == total and _flat) else None
        i = 0
        while i < len(items):
            it = items[i]
            if it.get('grace'):
                gj = i
                group = []
                while gj < len(items) and items[gj].get('grace'):
                    group.append(items[gj])
                    gj += 1
                main = items[gj] if gj < len(items) else None
                if main is not None and not main.get('rest'):
                    lead = min(0.085, 0.22 * ((main.get('dur') or 12) * sec_per_tick))
                    lead = max(lead, 0.035)
                    main_ms = int(round((t + onsets[gj] * sec_per_tick) * 1000))
                    ng = len(group)
                    start = main_ms - lead * 1000.0 * ng
                    # 직전 본음의 시작보다 앞으로는 가지 않는다 — 무리가 끊기지 않는다
                    floor = last_start * 1000.0 + GRACE_EPS * 1000.0
                    if start < floor:
                        start = min(floor, main_ms - GRACE_MIN_GAP * 1000.0 * ng)
                    if start > main_ms - GRACE_MIN_GAP * 1000.0 * ng:
                        start = main_ms - GRACE_MIN_GAP * 1000.0 * ng
                    start = max(0.0, start)
                    gap = (main_ms - start) / ng
                    for k, gr in enumerate(group):
                        gms = int(round(start + gap * k))
                        if gms >= main_ms:
                            gms = main_ms - 1
                        if gms <= 0:
                            warn(f"#{cfg['no']} m{n}: 첫 마디 장식음이 0초에 겹칩니다")
                        notes.append(dict(t=gms, d=max(1, int(round(gap))),
                                          midi=midi_of(gr['pitch']), m=n, v=1, last=n))
                i = gj
                continue

            if not it['rest']:
                off = onsets[i]
                pitch = midi_of(it['pitch'])
                dur_t = it['dur'] * sec_per_tick
                # 표4 악상기호의 재생 — 페르마타는 2배 가까이 늘린다. 스타카토는 악보에 적힌
                # 시가 그대로 두고(피아노 샘플이 자연히 줄어든다) 타임라인 길이를 바꾸지 않는다 —
                # 길이를 줄이면 짧은 음으로 잘못 세어져 난이도·박 비율이 틀어진다.
                if it.get('fermata') or it is _final_note:
                    dur_t *= 1.8
                tie = it.get('tie') or []
                if 'stop' in tie:
                    if pending is None:
                        warn(f"#{cfg['no']} m{n}: 붙임줄 stop에 start가 없습니다")
                    elif pending['midi'] != pitch:
                        warn(f"#{cfg['no']} m{n}: 붙임줄 stop 음정 불일치 "
                             f"(start {pending['midi']} / stop {pitch})")
                if 'stop' in tie and pending is not None and pending['midi'] == pitch:
                    pending['d'] += dur_t          # 마디줄을 넘는 붙임줄: 길이만 이어 붙인다
                    pending['last'] = n
                    if 'start' not in tie:
                        notes.append(pending)
                        last_start = pending['t'] / 1000.0
                        pending = None
                    i += 1
                    continue
                rec = dict(t=int(round((t + off * sec_per_tick) * 1000)),
                           d=int(round(dur_t * 1000)), midi=pitch, m=n,
                           v=3 if off == 0 else 2, last=n)
                last_start = rec['t'] / 1000.0
                if 'start' in tie:
                    pending = rec                  # 마디 루프 밖에서 유지
                else:
                    notes.append(rec)
                    pending = None
            i += 1

    if pending is not None:
        notes.append(pending)
    return notes


def build_timeline(cfg, total, mxs, boxes, systems, page_h):
    if len(boxes) != total:
        raise RuntimeError(f"#{cfg['no']}: 좌표 {len(boxes)} != 마디 {total}")

    bars = []
    clock = bar_clock(cfg, mxs)
    for i, (mx, (n, t, dur, qpm, sec_per_tick)) in enumerate(zip(mxs, clock)):
        meter = mx['meter']
        box = boxes[i]
        bgroups = mx.get('groups') or g.DEFAULT_GROUPS.get(meter)
        bar = dict(n=n, t=round(t, 4), d=round(dur, 4), q=round(qpm, 3),
                   b=g.beat_bounds(meter, mx.get('groups'))[:-1],
                   s=box['s'],
                   x=round(box['x'], 5), y=round(box['y'], 5),
                   w=round(box['w'], 5), h=round(box['h'], 5))
        if bgroups:
            # 8분음표 박 묶음 (5/8 2+3, 7/8 2+3+2, 12/8 2+2+2+3+3 …) — 메트로놈 중강 자리
            bar['g'] = list(bgroups)
        bars.append(bar)

    notes = score_notes(cfg, mxs, total)
    notes.sort(key=lambda r: (r['t'], -r['d']))

    # 첫 마디 0초에 장식음이 있으면 제한 시간 시작과 함께 들려 본음 판정을 흐린다
    for r in notes:
        if r['v'] == 1 and r['t'] <= 0:
            warn(f"#{cfg['no']} 첫 마디 0초에 장식음(중간 {r['midi']}) — 본음과 겹칩니다")

    return dict(
        no=cfg['no'], level=cfg.get('tier', cfg['level']), title=cfg['title'],
        key=g.KEY_LABEL[cfg['key']], meters=[g.METER_LABEL[mm] for _, mm in cfg['sections']],
        bpm=cfg['tempos'][min(cfg['tempos'])], total=total, dur=round(clock[-1][1] + clock[-1][2], 3),
        systems=[dict(y0=round(s['y0'] / page_h, 5), y1=round(s['y1'] / page_h, 5))
                 for s in systems],
        bars=bars, notes=[[r['t'], r['d'], r['midi'], r['m'], r['v'], r['last']] for r in notes],
    )


def main(only=None):
    os.makedirs(OUT, exist_ok=True)
    t0 = __import__('time').time()
    fails = []
    for cfg in PIECES:
        if only and cfg['no'] not in only:
            continue
        br = g.line_breaks(cfg)
        total = g.piece_total(cfg)
        expect = g.line_counts(br, total)
        svg_sys, mxs, total = svg_systems(cfg)
        try:
            png_sys, W, H = png_systems(cfg['no'])
            boxes, systems = measure_boxes(cfg, svg_sys, png_sys, W, H, expect)
        except RuntimeError as e:
            fails.append(str(e))
            print('FAIL', e)
            continue
        tl = build_timeline(cfg, total, mxs, boxes, systems, H)
        path = os.path.join(OUT, f"{cfg['no']:03d}.json")
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(tl, f, ensure_ascii=False, separators=(',', ':'))
        assert len(tl['bars']) == total
        assert all(0 <= b['x'] <= 1 and 0 <= b['y'] <= 1 for b in tl['bars'])
        assert all(b['w'] > 0 and b['h'] > 0 for b in tl['bars'])
        print(f"#{cfg['no']:3d} {cfg['level']:2s} {total:2d}마디 {len(tl['notes']):3d}음 "
              f"{tl['dur']:6.1f}s {os.path.getsize(path)//1024}KB")
    for w in WARNINGS:
        print('WARN', w)
    print('elapsed', round(__import__('time').time() - t0, 1), 's', 'fails', len(fails),
          'warnings', len(WARNINGS))
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main([int(x) for x in sys.argv[1:]] or None))
