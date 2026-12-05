#!/usr/bin/env python3
"""라운지 레이아웃·도구 가시성 점검 (390x844 · 1440x900).

사용:
  python3 tools/audit_layout.py [base_url] [outdir]
base_url 기본값 http://127.0.0.1:8899/
"""
import sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8899/"
OUT = sys.argv[2] if len(sys.argv) > 2 else "tools/audit"

SIZES = [("m390", 390, 844, True), ("m360", 360, 800, True), ("d1440", 1440, 900, False), ("d1024", 1024, 768, False)]

INSPECT = r"""
() => {
  const out = {overflow: [], wide: []};
  const de = document.documentElement;
  // 문서 전체 가로 넘침
  if (de.scrollWidth > de.clientWidth + 1) out.wide.push({el: 'html', sw: de.scrollWidth, cw: de.clientWidth});
  const vw = de.clientWidth;
  document.querySelectorAll('body *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    const st = getComputedStyle(el);
    if (st.position === 'fixed' && st.visibility === 'hidden') return;
    if (r.right > vw + 1.5 || r.left < -1.5) {
      const id = el.id ? '#' + el.id : '';
      const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      out.overflow.push({el: el.tagName.toLowerCase() + id + cls, left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width)});
    }
    if (el.scrollWidth > el.clientWidth + 1 && st.overflowX !== 'visible' && st.display !== 'none') {
      const id = el.id ? '#' + el.id : '';
      const cls = el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      out.overflow.push({scroll: el.tagName.toLowerCase() + id + cls, sw: el.scrollWidth, cw: el.clientWidth});
    }
  });
  return out;
}
"""

VIS = r"""
(sel) => {
  const el = document.querySelector(sel);
  if (!el) return {sel, exists: false};
  const r = el.getBoundingClientRect();
  const st = getComputedStyle(el);
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const top = document.elementFromPoint(cx, cy);
  return {
    sel, exists: true,
    visible: !!(r.width && r.height) && st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0',
    w: Math.round(r.width), h: Math.round(r.height),
    left: Math.round(r.left), top: Math.round(r.top),
    inViewport: r.top >= -1 && r.bottom <= window.innerHeight + 1 && r.left >= -1 && r.right <= window.innerWidth + 1,
    hit: top ? (el.contains(top) || top.contains(el)) : false,
    text: (el.textContent || '').trim().slice(0, 24)
  };
}
"""

SELS = ["#pPlay", "#pSpeed", "#pAB", "#pCursorBtn", "#pBreath", "#pModeSeg",
        "#pMic", "#pTune", "#pFocus", "#pExam", "#zOut", "#zIn", "#zFit",
        "#fsBtn", "#mPdf", "#mPrint", "#prevBtnF", "#nextBtnF"]


def run():
    import os
    os.makedirs(OUT, exist_ok=True)
    report = {}
    with sync_playwright() as p:
        br = p.chromium.launch()
        for name, w, h, mobile in SIZES:
            ctx = br.new_context(viewport={"width": w, "height": h},
                                 device_scale_factor=2 if mobile else 1,
                                 is_mobile=mobile, has_touch=mobile)
            page = ctx.new_page()
            errors, bad = [], []
            page.on("console", lambda m: errors.append(m.type + ": " + m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
            page.on("response", lambda r: bad.append(f"{r.status} {r.url}") if r.status >= 400 else None)

            page.goto(BASE, wait_until="networkidle", timeout=60000)
            page.wait_for_timeout(600)
            r = {"console_errors": errors[:], "bad_responses": bad[:]}

            # 탭별 점검
            for tab in ["scores", "practice", "pieces", "docs"]:
                btn = page.query_selector(f'[data-view="{tab}"]')
                if btn:
                    btn.click()
                    page.wait_for_timeout(600)
                page.screenshot(path=f"{OUT}/{name}-tab-{tab}.png", full_page=False)
                r[f"tab_{tab}"] = page.evaluate(INSPECT)

            # 초견연습 카드 열기 → 악보 모달
            page.query_selector('[data-view="scores"]').click()
            page.wait_for_timeout(400)
            card = page.query_selector("#grid .card, #grid .mcard, #pieceGrid .card")
            if not card:
                card = page.query_selector(".card")
            card.click()
            page.wait_for_timeout(1500)
            r["modal"] = page.evaluate(INSPECT)
            r["vis"] = {s: page.evaluate(VIS, s) for s in SELS}
            page.screenshot(path=f"{OUT}/{name}-modal.png")

            # 조율 팝업
            try:
                page.click("#pTune", timeout=3000)
                page.wait_for_timeout(500)
                r["tunepop"] = page.evaluate(VIS, "#tunePop")
                r["tunepop_insp"] = page.evaluate(INSPECT)
                page.screenshot(path=f"{OUT}/{name}-tune.png")
                page.click("#tuneClose")
                page.wait_for_timeout(300)
            except Exception as e:
                r["tunepop"] = {"error": str(e)}

            # 전체 화면 모드
            try:
                page.click("#fsBtn", timeout=3000)
                page.wait_for_timeout(900)
                r["fs_class"] = page.evaluate("() => document.getElementById('modal').className")
                r["fs_insp"] = page.evaluate(INSPECT)
                r["fs_tools"] = page.evaluate(VIS, "#fsTools")
                r["fs_exit"] = page.evaluate(VIS, "#fsExit")
                page.screenshot(path=f"{OUT}/{name}-fs.png")
                page.click("#fsExit")
                page.wait_for_timeout(600)
                r["fs_after"] = page.evaluate("() => document.getElementById('modal').className")
            except Exception as e:
                r["fs"] = {"error": str(e)}

            report[name] = r
            ctx.close()
        br.close()
    with open(f"{OUT}/report.json", "w") as f:
        json.dump(report, f, ensure_ascii=False, indent=1)
    # 요약
    for name, r in report.items():
        print(f"== {name} ==")
        print(" console errors:", len(r["console_errors"]), r["console_errors"][:5])
        print(" bad responses:", len(r["bad_responses"]), r["bad_responses"][:5])
        for k in ("tab_main", "tab_practice", "tab_viewPieces", "tab_viewDocs", "modal"):
            if k in r:
                print(f"  {k}: overflow {len(r[k]['overflow'])}", r[k]["overflow"][:4])
        if "vis" in r:
            hidden = {s: v for s, v in r["vis"].items() if not v.get("visible") or not v.get("inViewport") or not v.get("hit")}
            print("  hidden/blocked tools:", hidden)
        print("  tunepop:", r.get("tunepop"))
        print("  fs class:", r.get("fs_class"), "| after:", r.get("fs_after"), "| tools:", r.get("fs_tools", {}).get("visible"), "| exit:", r.get("fs_exit", {}).get("visible"))


if __name__ == "__main__":
    run()
