import sys, json
from playwright.sync_api import sync_playwright

BASE = sys.argv[1]
OUT = sys.argv[2]
SIZES = [("m390", 390, 844, True), ("d1440", 1440, 900, False)]

INSPECT = r"""
() => {
  const out = {overflow: []};
  const de = document.documentElement;
  if (de.scrollWidth > de.clientWidth + 1) out.overflow.push({el:'html', sw:de.scrollWidth, cw:de.clientWidth});
  const vw = de.clientWidth;
  document.querySelectorAll('.modal *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return;
    const id = el.id ? '#'+el.id : '';
    const cls = typeof el.className === 'string' && el.className ? '.'+el.className.trim().split(/\s+/).join('.') : '';
    if (r.right > vw + 1.5 || r.left < -1.5) out.overflow.push({out: el.tagName.toLowerCase()+id+cls, l:Math.round(r.left), r:Math.round(r.right)});
    if (el.scrollWidth > el.clientWidth + 1 && st.overflowX !== 'visible') out.overflow.push({scroll: el.tagName.toLowerCase()+id+cls, sw:el.scrollWidth, cw:el.clientWidth});
  });
  return out;
}
"""

report = {}
with sync_playwright() as p:
    br = p.chromium.launch()
    for name, w, h, mobile in SIZES:
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if mobile else 1,
                             is_mobile=mobile, has_touch=mobile)
        page = ctx.new_page()
        errs, bad = [], []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append("pageerror " + str(e)))
        page.on("response", lambda r: bad.append(f"{r.status} {r.url[-60:]}") if r.status >= 400 else None)
        page.goto(BASE, wait_until="networkidle")
        page.wait_for_timeout(500)
        r = {}
        page.click('[data-view="practice"]')
        page.wait_for_timeout(600)
        page.query_selector("#practiceGrid .card").click()
        page.wait_for_timeout(1500)
        r["practice_modal"] = page.evaluate(INSPECT)
        r["hard"] = page.evaluate("()=>{const e=document.getElementById('hardChips'); const r=e.getBoundingClientRect(); return {hidden:e.hidden, h:Math.round(r.height), chips:e.children.length, sw:e.scrollWidth, cw:e.clientWidth, text:e.textContent.trim().slice(0,60)};}")
        page.screenshot(path=f"{OUT}/{name}-practice-modal.png")
        page.click("#pBreath")
        page.wait_for_timeout(400)
        r["breath"] = page.evaluate("()=>{const b=document.getElementById('breathLayer'); return {hidden:b.hidden, n:b.children.length};}")
        r["breath_state"] = page.evaluate("()=>document.getElementById('pBreath').getAttribute('aria-pressed')")
        page.click("#pFocus")
        page.wait_for_timeout(700)
        r["focus"] = page.evaluate(INSPECT)
        r["focus_ui"] = page.evaluate("()=>{const q=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {vis:!!(r.width&&r.height), t:Math.round(r.top), b:Math.round(r.bottom)};}; return {cls:document.getElementById('modal').className, nav:q('.bar-nav'), exit:q('#pFocusExit'), timer:q('#focusTimer'), zoom:q('.zoom')};}")
        page.screenshot(path=f"{OUT}/{name}-focus.png")
        page.click("#pFocusExit")
        page.wait_for_timeout(600)
        page.click("#pExam")
        page.wait_for_timeout(900)
        r["exam"] = page.evaluate(INSPECT)
        r["exam_ui"] = page.evaluate("()=>{const q=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {vis:!!(r.width&&r.height), t:Math.round(r.top), b:Math.round(r.bottom), w:Math.round(r.width)};}; return {cls:document.getElementById('modal').className, panel:q('#examPanel'), skip:q('#exSkip'), clock:q('#exMain'), bar:q('.modal-bar')};}")
        page.screenshot(path=f"{OUT}/{name}-exam.png")
        try:
            page.click("#exSkip", timeout=3000)
            page.wait_for_timeout(800)
            page.click("#exDone", timeout=3000)
            page.wait_for_timeout(1200)
            r["exam_done_ui"] = page.evaluate("()=>{const q=s=>{const e=document.querySelector(s); if(!e) return null; const r=e.getBoundingClientRect(); return {vis:!!(r.width&&r.height), t:Math.round(r.top), b:Math.round(r.bottom)};}; return {cls:document.getElementById('modal').className, report:q('#exReport'), assess:q('#exAssess'), again:q('#exAgain')};}")
            r["exam_done"] = page.evaluate(INSPECT)
            page.screenshot(path=f"{OUT}/{name}-exam-done.png")
        except Exception as e:
            r["exam_done_err"] = str(e)[:200]
        r["console_errors"] = errs[:]
        r["bad_responses"] = bad[:]
        report[name] = r
        ctx.close()
    br.close()

json.dump(report, open(f"{OUT}/report.json", "w"), ensure_ascii=False, indent=1)
for name, r in report.items():
    print("==", name, "==")
    print(" errors", r["console_errors"][:4], "bad", r["bad_responses"][:4])
    for k in ("practice_modal", "focus", "exam", "exam_done"):
        if k in r:
            print(" ", k, len(r[k]["overflow"]), r[k]["overflow"][:5])
    print("  hard:", r.get("hard"))
    print("  breath:", r.get("breath"), r.get("breath_state"))
    print("  focus_ui:", r.get("focus_ui"))
    print("  exam_ui:", r.get("exam_ui"))
    print("  exam_done_ui:", r.get("exam_done_ui"), r.get("exam_done_err"))
