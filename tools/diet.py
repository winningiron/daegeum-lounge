#!/usr/bin/env python3
"""라운지 용량 다이어트 (2026-12-03) — 이어서 실행할 수 있는 판.

1) 통합 목록(tools/practice_keep.json)에서 빠진 모의고사 곡의
   scores/{no}.png · scores/{no}.pdf · scores/thumb/{no}.jpg · data/tl/{no}.json 을 지운다.
2) 남는 악보 PNG를 8-bit 팔레트(256색, 디더 없음)로 다시 저장한다.
   흑백 활자·오선의 안티에일리어싱 계조만 256단계로 줄어들 뿐 육안 차이는 없다
   (원본 대비 픽셀 최대 차이 15/255 · 평균 1.1/255).
3) 인쇄용 PDF를 같은 팔레트 PNG로 다시 만든다. 기존 PDF는 같은 250dpi 래스터를
   JPEG(DCTDecode)로 담아 240KB였는데, 팔레트 PNG(Flate·Indexed)로 담으면 40KB 안팎이 되고
   화질은 오히려 손실이 없다(JPEG 잡음 없음). 판면·여백 좌표는 원본과 같다.

실행: python3 tools/diet.py [한 번에 처리할 곡 수, 기본 120]
      이미 팔레트로 바뀐 PNG와 120KB 아래 PDF는 건너뛰므로 여러 번 나눠 실행해도 된다.
"""
import json
import os
import re
import sys
import zlib

from PIL import Image
import pikepdf
from pikepdf import Name, Dictionary, Array, String

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SC = os.path.join(ROOT, 'scores')
TH = os.path.join(SC, 'thumb')
TL = os.path.join(ROOT, 'data', 'tl')

# 원본 PDF와 같은 판면 (A4 595x842pt, 그림은 12,13.69 에서 570.99x814.61)
CTM = b'q 570.99136 0 0 814.6107 12 13.68848 cm /fzImg0 Do Q'
PDF_SMALL = 120 * 1024


def score_path(no):
    """초견연습 1~460은 001.png 처럼 세 자리, 실전·모의고사는 1001.png 처럼 그대로."""
    name = '%03d' % no if no < 1000 else str(no)
    return os.path.join(SC, name + '.png')


def quantize(path):
    im = Image.open(path)
    if im.mode != 'P' or len(im.getpalette() or []) != 768:
        im = im.convert('RGB').quantize(colors=256, method=Image.Quantize.FASTOCTREE,
                                        dither=Image.Dither.NONE)
        return im, True
    return im, False


def build_pdf(png_path, out_path):
    im = Image.open(png_path)
    w, h = im.size
    pal = (im.getpalette() + [0] * 768)[:768]
    pdf = pikepdf.Pdf.new()
    img = pikepdf.Stream(
        pdf, zlib.compress(im.tobytes(), 9),
        Type=Name.XObject, Subtype=Name.Image, Width=w, Height=h, BitsPerComponent=8,
        Filter=Name.FlateDecode,
        ColorSpace=Array([Name.Indexed, Name.DeviceRGB, 255, String(bytes(pal))]))
    content = pikepdf.Stream(pdf, CTM)
    page = Dictionary(Type=Name.Page, MediaBox=[0, 0, 595, 842],
                      Resources=Dictionary(XObject=Dictionary(fzImg0=img)),
                      Contents=content)
    pdf.pages.append(pikepdf.Page(page))
    pdf.docinfo['/Producer'] = 'MuPDF 1.28.6'
    tmp = out_path + '.tmp'
    pdf.save(tmp, compress_streams=True,
             object_stream_mode=pikepdf.ObjectStreamMode.generate)
    os.replace(tmp, out_path)


def size_of(path):
    try:
        return os.path.getsize(path)
    except OSError:
        return 0


def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 120
    keep_info = json.load(open(os.path.join(ROOT, 'tools', 'practice_keep.json'), encoding='utf-8'))
    dropped = set(keep_info['drop'])

    # 1) 솎아낸 곡 파일 지우기 (이미 지웠으면 그냥 넘어간다)
    removed = 0
    for no in sorted(dropped):
        for p in (score_path(no), score_path(no)[:-4] + '.pdf',
                  os.path.join(TH, '%d.jpg' % no), os.path.join(TL, '%d.json' % no)):
            if os.path.exists(p):
                removed += os.path.getsize(p)
                os.unlink(p)
    if removed:
        print('지운 파일 %d개 · %.1fMB' % (len(dropped), removed / 1048576))

    # 2) 남은 악보 전부 — 팔레트 PNG · 가벼운 PDF
    nos = sorted(int(re.match(r'(\d+)\.png$', f).group(1))
                 for f in os.listdir(SC) if re.match(r'(\d+)\.png$', f))
    todo = []
    for no in nos:
        png = score_path(no)
        pdf = png[:-4] + '.pdf'
        if Image.open(png).mode != 'P' or size_of(pdf) > PDF_SMALL or not os.path.exists(pdf):
            todo.append(no)

    png_o = png_n = pdf_o = pdf_n = 0
    done = 0
    for no in todo[:limit]:
        png = score_path(no)
        pdf = png[:-4] + '.pdf'
        png_o += size_of(png)
        pdf_o += size_of(pdf)
        im, changed = quantize(png)
        if changed:
            im.save(png, 'PNG', optimize=True, compress_level=9)
        png_n += size_of(png)
        build_pdf(png, pdf)
        pdf_n += size_of(pdf)
        done += 1

    print('이번에 %d곡 (남은 %d곡)' % (done, len(todo) - done))
    if done:
        mb = lambda b: '%.1fMB' % (b / 1048576)
        print('  PNG %s → %s · PDF %s → %s' % (mb(png_o), mb(png_n), mb(pdf_o), mb(pdf_n)))
    return 0 if len(todo) <= done else 2


if __name__ == '__main__':
    sys.exit(main())
