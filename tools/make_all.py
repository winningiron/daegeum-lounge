# -*- coding: utf-8 -*-
"""대금 200곡 악보를 조판한다 (PNG·PDF·썸네일) + pieces.json / data/pieces.js.

usage: python3 tools/make_all.py [곡번호 ...]
"""
import os, json, sys, time, collections
from PIL import Image
import gen_scores as g
import names
from pieces import PIECES

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SCORES = os.path.join(REPO, 'scores')
THUMBS = os.path.join(REPO, 'scores', 'thumb')
os.makedirs(SCORES, exist_ok=True)
os.makedirs(THUMBS, exist_ok=True)

ASSET_VER = 14      # 악보를 다시 조판할 때 올린다 (브라우저 캐시 무효화)
                    # v14: 2026-12-07 장식음이 앞 음두와 겹치던 31곡 재조판 (spacingLinear 자동 보정)
                    # v4: 2026-11-29 번호 재세팅 (151~240 은 같은 파일 이름에 다른 곡이 들어갔다)
                    # v5: 2026-11-30 360곡 확장 — 121번부터 번호가 밀려 같은 파일 이름에 다른 곡이 들어갔다
                    # v6: 2026-12-02 460곡 확장 — 중급 100곡이 121~340 에 끼어 고급이 341~460 으로 밀렸다
                    # v7: 2026-12-02 역취(시·도·레·미♭) 빈도 상향 — 460곡 선율을 전면 재생성했다
                    # v8: 2026-12-04 16분쉼표 리듬 패턴 다양화 (r16+n16+n8 · 16분 4연음 안 쉼표)
                    # v9: 2026-12-04 리듬·박자·선율 다양화 (역붓점·박 당김·두 박 당김)
                    # v10: 2026-12-05 역취 꼭짓점 파6(F6) 메인음
                    # v11: 2026-12-05 파6을 E♭6의 60% 수준으로 — 꼭짓점 제한을 풀고 선율 전체에
                    # v12: 2026-12-05 전 구간 역취(B♭5~) — 저취 B♭3~A4 정의, 프레이즈 앞뒤 분산,
                    #      초급 1~50·M201~208·실전 basic·gutgeori 소량 허용

PC = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']


def note_name(midi):
    return f"{PC[midi % 12]}{midi // 12 - 1}"


def meters_label(sections):
    labels = []
    for count, meter in sections:
        l = g.METER_LABEL[meter]
        if not labels or labels[-1] != l:
            labels.append(l)
    return labels


def register_stats(mxs):
    """실제로 찍힌 음표로 저취·평취·역취 사용과 도약·시퀀스를 센다.

    역취는 B♭5~F6(82~89) 전체다 — 예전에는 E♭6(87)까지만 세어 파6(F6)이 역취
    라벨에서 빠졌다(2026-12-06 교차 검수 #281 지적).
    """
    pitches = []
    seq = 0
    oct_seq = 0
    for mx in mxs:
        if mx.get('seq'):
            seq += 1
            if abs(mx.get('seq_shift') or 0) == 7:
                oct_seq += 1
        for it in mx['items']:
            if it['rest'] or it.get('grace'):
                continue
            pitches.append(it['pitch'])
    mid = [names.midi(p) for p in pitches]
    leaps = sum(1 for a, b in zip(mid, mid[1:]) if abs(b - a) >= 7)
    yeok = [p for p in pitches if g.YEOK_LO <= names.midi(p) <= g.YEOK_TOP]
    yeok_m = [names.midi(p) for p in yeok]
    yeok_bars = sum(1 for mx in mxs
                    if any(g.YEOK_LO <= names.midi(it['pitch']) <= g.YEOK_TOP
                           for it in mx['items'] if not it['rest'] and not it.get('grace')))
    loP, hiP = names.range_names(pitches)
    return dict(
        lo=min(mid), hi=max(mid), loP=loP, hiP=hiP,
        low=sum(1 for n in mid if n <= g.LOW_REG_MAX),
        high=sum(1 for n in mid if n >= g.HIGH_REG_MIN),
        yeok=len(yeok), yeok_bars=yeok_bars,
        yeok_lo=(min(yeok_m) if yeok_m else None), yeok_hi=(max(yeok_m) if yeok_m else None),
        yeok_names=names.yeok_degrees(yeok),
        leaps=leaps, seq=seq, oct_seq=oct_seq, notes=len(mid))


def focus_text(cfg, st):
    bits = [f"{names.spell(st['loP'])}~{names.spell(st['hiP'])}"]
    if st['low']:
        bits.append(f"저취 {names.spell(st['loP'])}")
    if st['yeok'] >= 8:
        degs = '·'.join(st['yeok_names'])
        bits.append(f"역취 {degs} {st['yeok']}음/{st['yeok_bars']}마디")
    if st['leaps']:
        bits.append(f"5도 이상 도약 {st['leaps']}회")
    if st['seq']:
        bits.append(f"시퀀스 {st['seq']}마디" + (f" (옥타브 {st['oct_seq']})" if st['oct_seq'] else ""))
    return " · ".join(bits)


def main(only=None, meta_only=False):
    out = []
    t0 = time.time()
    for cfg in PIECES:
        if only and cfg['no'] not in only:
            continue
        problems = g.check_line_plan(cfg)
        if problems:
            raise RuntimeError(f"#{cfg['no']}: " + '; '.join(problems))
        br = g.line_breaks(cfg)
        total = g.piece_total(cfg)
        xml, b, mxs = g.build_piece(cfg, breaks_at=br)
        g.validate_xml(xml, cfg)
        assert '<down-bow' not in xml and '<up-bow' not in xml
        expect = g.line_counts(br, total)
        if meta_only:
            counts = expect          # 조판은 그대로 두고 메타데이터만 다시 쓴다
        else:
            counts = g.system_measure_counts(xml, g.LAYOUT)
            if counts != expect:
                raise RuntimeError(f"#{cfg['no']}: 줄 마디 수 {counts} != 계획 {expect}")
            if len(counts) != g.SYSTEMS_PER_PAGE:
                raise RuntimeError(f"#{cfg['no']}: 줄이 {len(counts)}개")
        if not meta_only:
            png, pdf, size = g.render(xml, cfg['no'], SCORES,
                                      layout=dict(breaks='encoded'), total=total)
            im = Image.open(png)
            th = im.convert('RGB')
            th.thumbnail((560, 800), Image.LANCZOS)
            th.save(os.path.join(THUMBS, f"{cfg['no']:03d}.jpg"), quality=82, optimize=True)
        else:
            png = pdf = None
        st = register_stats(mxs)
        meta = dict(no=cfg['no'], level=cfg.get('tier', cfg['level']), key=g.KEY_LABEL[cfg['key']],
                    fifths=g.KEY_FIFTHS[cfg['key']], title=cfg['title'],
                    meters=meters_label(cfg['sections']),
                    tempos=[cfg['tempos'][k] for k in sorted(cfg['tempos'])],
                    bars=total, lines=counts,
                    midline=bool(cfg.get('midline')),
                    focus=focus_text(cfg, st),
                    loName=names.spell(st['loP']), hiName=names.spell(st['hiP']),
                    tags=cfg.get('tags', []),
                    mod=bool(cfg.get('key_changes')),   # 곡 중간 조바꿈이 있는 곡 (필터용)
                    rng=[st['lo'], st['hi']],
                    image=f"scores/{cfg['no']:03d}.png?v={ASSET_VER}",
                    pdf=f"scores/{cfg['no']:03d}.pdf?v={ASSET_VER}",
                    thumb=f"scores/thumb/{cfg['no']:03d}.jpg?v={ASSET_VER}")
        out.append(meta)
        if meta_only:
            print(f"#{cfg['no']:3d} {cfg['level']} {meta['key']:2s} {'/'.join(meta['meters']):18s} "
                  f"{'x'.join(map(str, counts))} {note_name(st['lo'])}~{note_name(st['hi'])} (meta)")
        else:
            print(f"#{cfg['no']:3d} {cfg['level']} {meta['key']:2s} {'/'.join(meta['meters']):18s} "
                  f"{'x'.join(map(str, counts))} {note_name(st['lo'])}~{note_name(st['hi'])} "
                  f"png {os.path.getsize(png)//1024}KB pdf {os.path.getsize(pdf)//1024}KB")
    json_path = os.path.join(REPO, 'tools', 'source', 'pieces.json')
    old = []
    if os.path.exists(json_path):
        try:
            old = json.load(open(json_path, encoding='utf-8'))
        except Exception:
            old = []
    merged = {p['no']: p for p in old}
    for p in out:
        merged[p['no']] = p
    rows = [merged[k] for k in sorted(merged)]
    with open(json_path, 'w', encoding='utf-8') as f:
        json.dump(rows, f, ensure_ascii=False, indent=1)
    js_path = os.path.join(REPO, 'data', 'pieces.js')
    with open(js_path, 'w', encoding='utf-8') as f:
        f.write('/* 자동 생성: tools/make_all.py */\nwindow.PIECES = ')
        json.dump(rows, f, ensure_ascii=False, indent=1)
        f.write(';\n')
    print('elapsed', round(time.time() - t0, 1), 's')


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if a != '--meta']
    only = [int(x) for x in args] or None
    main(only, meta_only='--meta' in sys.argv[1:])
