"""Website vs Android app: are the screens the same?

Opens every screen twice on the phone that is plugged in (USB, adb): the website in the phone's Chrome and the
Shubix app. The same phone means the same width, density and font size, so the two can be compared pixel by pixel.
For each screen it keeps, from the screen's own layout (uiautomator):
  - the texts, with where they are and how tall (the size of the letters),
  - what can be tapped (buttons, links),
and a screenshot of the first screen and of each scroll.

It then reports, per screen:
  - texts on the website and not in the app, and the other way round,
  - texts in both but in another place or another size,
  - buttons on one side only,
  - a picture with the website, the app and where their pixels differ (red).
and writes the screen's spec (what is on it, top to bottom, from the website: the website is the one the app follows).

    python scripts/parity/parity.py                 # every screen in routes.json
    python scripts/parity/parity.py explore reels   # some screens
    python scripts/parity/parity.py --site https://qa.shubix.in --scrolls 3

Out: scripts/parity/out/report.html (open it in a browser), out/<screen>/{web,app,diff}.png, report.json, spec.md.
Needs: adb (Android SDK platform-tools), Python 3 with Pillow and numpy, the app on the phone (a release or the
development build with Metro running), the website signed in in the phone's Chrome with the same account as the app.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET
from dataclasses import dataclass, asdict, field
from pathlib import Path

import numpy as np
import websocket  # pip install websocket-client
from PIL import Image

HERE = Path(__file__).resolve().parent
PKG = "in.shubix.reelmaker"
CHROME = "com.android.chrome"
ADB = os.environ.get("ADB") or str(Path(os.environ.get("LOCALAPPDATA", "")) / "Android/Sdk/platform-tools/adb.exe")
if not Path(ADB).exists():
    ADB = "adb"

# how far apart counts as "moved" or "another size" (phone pixels; the phone is ~2.6 px a point)
MOVED_PX, SIZE_PX, PIXEL_DIFF = 16, 5, 40
THEME = "light"


def adb(*a: str, out: bool = False, timeout: int = 60):
    for i in range(3):
        try:
            r = subprocess.run([ADB, *a], capture_output=True, timeout=timeout, env={**os.environ, "MSYS_NO_PATHCONV": "1"})
            return r.stdout if out else r.returncode
        except subprocess.TimeoutExpired:
            subprocess.run([ADB, "wait-for-device"], timeout=300)
    raise RuntimeError("adb did not answer: is the phone connected?")


@dataclass
class Node:
    text: str
    x: int
    y: int
    w: int
    h: int
    tap: bool = False
    screen: int = 0  # which scroll it was seen on
    label: bool = False  # a description (content-desc / aria-label), not text on screen
    font: float = 0  # the website's font size (phone px)


@dataclass
class Capture:
    nodes: list[Node] = field(default_factory=list)
    shots: list[str] = field(default_factory=list)
    top: int = 0
    bottom: int = 0
    readable: bool = True  # False: the screen never went idle (a video playing), only its pictures are compared


def bounds(b: str):
    x1, y1, x2, y2 = map(int, re.findall(r"\d+", b))
    return x1, y1, x2, y2


def norm(t: str) -> str:
    return re.sub(r"\s+", " ", t.replace(" ", " ")).strip()


def dump() -> ET.Element:
    adb("shell", "rm", "-f", "/sdcard/parity.xml")  # a failed dump (the screen never idle) leaves the last one
    adb("shell", "uiautomator", "dump", "/sdcard/parity.xml")
    raw = adb("exec-out", "cat", "/sdcard/parity.xml", out=True)
    try:
        return ET.fromstring(raw.decode("utf-8", "replace"))
    except ET.ParseError:
        return ET.fromstring("<hierarchy/>")


SCREEN_H = 2316
STATUS = 94  # the status bar's height on this phone (read from Chrome's layout, which starts below it)


def app_area(root: ET.Element):
    """the app's page: below the status bar, to the bottom of its window"""
    for n in root.iter("node"):
        if n.get("resource-id") == "android:id/content" and n.get("package") == PKG:
            x1, y1, x2, y2 = bounds(n.get("bounds"))
            return x1, max(y1, STATUS), x2, y2
    raise RuntimeError("the app is not on the screen")


def read_app(root: ET.Element, area, screen: int) -> list[Node]:
    x0, y0, x1, y1 = area
    out = []
    for n in root.iter("node"):
        if n.get("package") != PKG:
            continue
        text = norm(n.get("text") or "")
        t = text or norm(n.get("content-desc") or "")
        bx1, by1, bx2, by2 = bounds(n.get("bounds"))
        if not t or by2 <= y0 or by1 >= y1 or bx2 <= x0 or bx1 >= x1 or by2 - by1 < 4:
            continue
        out.append(Node(t, bx1 - x0, by1 - y0, bx2 - bx1, by2 - by1, n.get("clickable") == "true", screen, not text))
    return out


# the website, read from the phone's Chrome through its DevTools (adb forward): Chrome does not show a page's
# layout to uiautomator unless an accessibility service is on
READ_JS = r"""(() => {
  const dpr = devicePixelRatio, out = [], vh = innerHeight, vw = innerWidth;
  const tap = (e) => !!e.closest('a,button,[role=button],[role=tab],[role=link],input,select,label,[onclick]') || getComputedStyle(e).cursor === 'pointer';
  const shown = (e) => { for (let a = e; a; a = a.parentElement) { const c = getComputedStyle(a); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity === 0) return false; } return true; };
  const add = (e, t, r, label) => {
    t = (t || '').replace(/\s+/g, ' ').trim();
    if (!t || r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw || !shown(e)) return;
    out.push({ text: t, x: Math.round(r.left * dpr), y: Math.round(r.top * dpr), w: Math.round(r.width * dpr), h: Math.round(r.height * dpr),
      tap: tap(e), label, font: Math.round(parseFloat(getComputedStyle(e).fontSize) * dpr) });
  };
  for (const e of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'svg', 'path'].includes(e.tagName)) continue;
    const own = [...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
    if (own) { const rg = document.createRange(); rg.selectNodeContents(e); add(e, e.innerText, rg.getBoundingClientRect(), false); }
    else if (e.getAttribute('aria-label') && !e.innerText?.trim()) add(e, e.getAttribute('aria-label'), e.getBoundingClientRect(), true);
    else if (e.placeholder && !e.value) add(e, e.placeholder, e.getBoundingClientRect(), false);
  }
  return { nodes: out, h: Math.round(vh * dpr) };
})()"""


class Page:
    """the phone Chrome's tab that shows url"""
    def __init__(self, url: str):
        adb("forward", "tcp:9222", "localabstract:chrome_devtools_remote")
        import urllib.request
        for _ in range(20):
            tabs = json.load(urllib.request.urlopen("http://127.0.0.1:9222/json"))
            tab = next((t for t in tabs if t["type"] == "page" and t["url"].split("?")[0].rstrip("/") == url.rstrip("/")), None)
            if tab:
                break
            time.sleep(1)
        else:
            raise RuntimeError(f"Chrome on the phone has no tab with {url}")
        self.ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=30, suppress_origin=True)
        self.n = 0

    def call(self, method: str, params: dict):
        self.n += 1
        self.ws.send(json.dumps({"id": self.n, "method": method, "params": params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("id") == self.n:
                return m.get("result", {})

    def eval(self, js: str):
        return self.call("Runtime.evaluate", {"expression": js, "returnByValue": True})["result"].get("value")

    def shot(self, path: Path):
        """the page itself, without Chrome's bars (their height changes as the page scrolls)"""
        import base64
        path.write_bytes(base64.b64decode(self.call("Page.captureScreenshot", {"format": "png"})["data"]))


def chrome_bottom(root: ET.Element) -> int:
    global STATUS
    bottom = SCREEN_H - 42  # above the gesture bar, when the layout could not be read
    for n in root.iter("node"):
        if n.get("resource-id") == "com.android.chrome:id/coordinator":
            STATUS = bounds(n.get("bounds"))[1]
        if n.get("resource-id") == "com.android.chrome:id/edge_to_edge_bottom_chin":
            bottom = bounds(n.get("bounds"))[1]
    return bottom


def shoot(path: Path):
    path.write_bytes(adb("exec-out", "screencap", "-p", out=True))


def open_url(url: str, web: bool, wait: float):
    if web:
        adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url, CHROME)
    else:
        adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", url, PKG)
    time.sleep(wait)


def capture(url: str, web: bool, scrolls: int, wait: float, folder: Path) -> Capture:
    open_url(url, web, wait)
    c = Capture()
    page = Page(url) if web else None
    if page:
        # the app's look (light or dark), on this page only: the website's saved choice is left as it is
        page.eval(f"document.documentElement.dataset.theme = {json.dumps(THEME)}")
        last, t0 = -1, time.time()
        while time.time() - t0 < 25:  # until the page has drawn and stopped changing (its loader gone)
            n = page.eval("document.readyState === 'complete' && !/^[^\\n]{2,40}(\\.\\.\\.|…)\\s*$/m.test(document.body.innerText) ? document.body.innerText.length : -2")
            if n == last and n > 0:
                break
            last = n
            time.sleep(1.5)
        time.sleep(1)
    for s in range(scrolls + 1):
        root = dump()
        if web:
            got = page.eval(READ_JS)
            bottom = chrome_bottom(root)
            c.top, c.bottom = bottom - got["h"], bottom  # the toolbar hides when the page scrolls
            c.nodes += [Node(n["text"], n["x"], n["y"], n["w"], n["h"], n["tap"], s, n["label"], n["font"]) for n in got["nodes"]]
        else:
            area = None
            for _ in range(5):  # the app may still be opening, or a video on it keeps it from going idle
                try:
                    area = app_area(root)
                    break
                except RuntimeError:
                    time.sleep(2)
                    root = dump()
            if area:
                c.top, c.bottom = area[1], area[3]
                c.nodes += read_app(root, area, s)
            else:
                c.top, c.bottom, c.readable = STATUS, 2316 - 42, False
        p = folder / f"{'web' if web else 'app'}_{s}.png"
        if page:
            page.shot(p)
            c.top, c.bottom = 0, Image.open(p).height
        else:
            shoot(p)
        c.shots.append(str(p))
        if s < scrolls:  # the same slow swipe on both (no fling), half a screen
            mid = (c.top + c.bottom) // 2
            adb("shell", "input", "swipe", "540", str(mid + 400), "540", str(mid - 400), "1500")
            time.sleep(1.5)
    if page:
        page.ws.close()
    return c


def first_seen(nodes: list[Node]) -> dict[str, Node]:
    """each text once: where it is first seen, its words on screen before a description of the same words"""
    seen: dict[str, Node] = {}
    for n in nodes:
        o = seen.get(n.text)
        if o is None or (o.label and not n.label and n.screen == o.screen):
            seen[n.text] = n
    return seen


def compare(web: Capture, app: Capture) -> dict:
    if not app.readable:
        return {"only_web": [], "only_app": [], "moved": [], "sized": [], "buttons_only_web": [], "buttons_only_app": []}
    w, a = first_seen(web.nodes), first_seen(app.nodes)
    only_web = [t for t in w if t not in a]
    only_app = [t for t in a if t not in w]
    moved, sized = [], []
    for t in w:
        if t in a and w[t].screen == 0 and a[t].screen == 0:
            dw, da = w[t], a[t]
            # from the top, or from the bottom for what is fixed there (the tab bar): the website's view is shorter,
            # Chrome's address bar takes its top
            dy = min(abs(dw.y - da.y), abs((web.bottom - web.top - dw.y) - (app.bottom - app.top - da.y)))
            if dy > MOVED_PX or abs(dw.x - da.x) > MOVED_PX:
                moved.append({"text": t, "web": [dw.x, dw.y], "app": [da.x, da.y]})
            if not dw.label and not da.label and abs(dw.h - da.h) > SIZE_PX and len(t) < 80:
                sized.append({"text": t, "web_h": dw.h, "app_h": da.h})
    taps_w = {n.text for n in web.nodes if n.tap}
    taps_a = {n.text for n in app.nodes if n.tap}
    return {
        "only_web": only_web, "only_app": only_app, "moved": moved, "sized": sized,
        "buttons_only_web": sorted(taps_w - taps_a), "buttons_only_app": sorted(taps_a - taps_w),
    }


def pixel_diff(web_png: str, app_png: str, wtop: int, wbot: int, atop: int, abot: int, out: Path) -> float:
    a = Image.open(web_png).convert("RGB").crop((0, wtop, 1080, wbot))
    b = Image.open(app_png).convert("RGB").crop((0, atop, 1080, abot))
    h = min(a.height, b.height)
    a, b = a.crop((0, 0, a.width, h)), b.crop((0, 0, b.width, h))
    if a.size != b.size:
        b = b.resize(a.size)
    d = np.abs(np.asarray(a, dtype=np.int16) - np.asarray(b, dtype=np.int16)).max(axis=2)
    mask = d > PIXEL_DIFF
    heat = np.asarray(a.convert("L").convert("RGB"), dtype=np.uint8).copy() // 2 + 100
    heat[mask] = [230, 30, 40]
    pad = 12
    sheet = Image.new("RGB", (a.width * 3 + pad * 2, h), "white")
    sheet.paste(a, (0, 0))
    sheet.paste(b, (a.width + pad, 0))
    sheet.paste(Image.fromarray(heat), (2 * (a.width + pad), 0))
    sheet.thumbnail((1620, 1200))
    sheet.save(out)
    return float(mask.mean() * 100)


def spec(name: str, web: Capture) -> str:
    """the screen as the website has it, top to bottom: what the app must show"""
    lines = [f"## {name}", "", "| # | What | Kind | Font (px) | Line (px tall) | From the left (px) |", "|---|---|---|---|---|---|"]
    seen, k = set(), 0
    for n in sorted(web.nodes, key=lambda n: (n.screen, n.y, n.x)):
        if n.text in seen:
            continue
        seen.add(n.text)
        k += 1
        kind = ("icon button" if n.label else "button / link") if n.tap else ("heading" if n.font >= 55 else ("label" if n.label else "text"))
        lines.append(f"| {k} | {n.text.replace('|', '/')[:120]} | {kind} | {n.font} | {n.h} | {n.x} |")
    return "\n".join(lines) + "\n"


def report_html(rows: list[dict], out: Path):
    def ul(items, fmt=lambda x: x):
        return "<ul>" + "".join(f"<li>{html.escape(str(fmt(i)))}</li>" for i in items) + "</ul>" if items else "<p class=ok>none</p>"
    body = []
    for r in rows:
        c = r["compare"]
        n = sum(len(c[k]) for k in c)
        body.append(f"""<section><h2>{html.escape(r['name'])} <small>{n} differences · {r['pixels']:.1f}% of pixels differ</small></h2>
{'' if r.get('readable', True) else '<p><b>The app screen could not be read (a video plays on it): compare the pictures.</b></p>'}
<p><img src="{html.escape(r['name'])}/diff.png" alt="website, app, differences"></p>
<div class=grid><div><h3>On the website, not in the app</h3>{ul(c['only_web'])}</div>
<div><h3>In the app, not on the website</h3>{ul(c['only_app'])}</div>
<div><h3>In another place</h3>{ul(c['moved'], lambda m: f"{m['text']}: website {m['web']}, app {m['app']}")}</div>
<div><h3>Another size</h3>{ul(c['sized'], lambda m: f"{m['text']}: website {m['web_h']} px, app {m['app_h']} px")}</div>
<div><h3>Buttons only on the website</h3>{ul(c['buttons_only_web'])}</div>
<div><h3>Buttons only in the app</h3>{ul(c['buttons_only_app'])}</div></div></section>""")
    total = sum(sum(len(r["compare"][k]) for k in r["compare"]) for r in rows)
    (out / "report.html").write_text(f"""<!DOCTYPE html><html><head><meta charset=utf-8><title>Website vs app</title><style>
body{{font:14px system-ui;margin:24px;max-width:1700px}}h2 small{{font-weight:400;color:#777}}img{{max-width:100%;border:1px solid #ddd}}
.grid{{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}}.ok{{color:#2a8a4a}}section{{border-top:2px solid #eee;padding-top:12px;margin-top:24px}}
</style></head><body><h1>Website vs Android app</h1><p>{len(rows)} screens · {total} differences. Each picture: website · app · red where they differ.</p>
{''.join(body)}</body></html>""", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("screens", nargs="*")
    ap.add_argument("--site", default="https://qa.shubix.in")
    ap.add_argument("--scrolls", type=int, default=2)
    ap.add_argument("--wait", type=float, default=8)
    ap.add_argument("--theme", default="light", help="the app's look: the website is shown in it too")
    args = ap.parse_args()
    global THEME, SCREEN_H
    THEME = args.theme
    SCREEN_H = int(re.findall(r"(\d+)x(\d+)", adb("shell", "wm", "size", out=True).decode())[-1][1])
    routes = json.loads((HERE / "routes.json").read_text(encoding="utf-8"))
    names = args.screens or list(routes)
    out = HERE / "out"
    out.mkdir(exist_ok=True)
    adb("shell", "settings", "put", "global", "stay_on_while_plugged_in", "7")
    # the app's looping animations (the chat button's ring) keep its screen from going idle, and uiautomator reads
    # a screen only when it is idle: animations off while this runs, as they were after
    ANIMS = ("window_animation_scale", "transition_animation_scale", "animator_duration_scale")
    was = {k: adb("shell", "settings", "get", "global", k, out=True).decode().strip() for k in ANIMS}
    for k in ANIMS:
        adb("shell", "settings", "put", "global", k, "0")
    rows, specs = [], ["# Shubix screens: what each one shows\n", "From the website (phone size). The app shows the same, in the same order and size.\n"]
    try:
        for name in names:
            r = routes[name]
            folder = out / name
            folder.mkdir(exist_ok=True)
            print(f"{name}: website…", flush=True)
            web = capture(args.site.rstrip("/") + "/" + r["web"], True, args.scrolls, args.wait, folder)
            print(f"{name}: app…", flush=True)
            app = capture("shubix:///" + r["app"], False, args.scrolls, args.wait - 2, folder)
            c = compare(web, app)
            px = pixel_diff(web.shots[0], app.shots[0], web.top, web.bottom, app.top, app.bottom, folder / "diff.png")
            row = {"name": name, "compare": c, "pixels": px, "readable": app.readable, "web": [asdict(n) for n in web.nodes], "app": [asdict(n) for n in app.nodes]}
            (folder / "report.json").write_text(json.dumps(row, indent=1, ensure_ascii=False), encoding="utf-8")
            rows.append(row)
            specs.append(spec(name, web))
            print(f"{name}: {sum(len(v) for v in c.values())} differences, {px:.1f}% pixels", flush=True)
    finally:
        adb("shell", "settings", "put", "global", "stay_on_while_plugged_in", "0")
        for k, v in was.items():
            adb("shell", "settings", "put", "global", k, v if v not in ("", "null") else "1")
        if rows:
            report_html(rows, out)
            (out / "spec.md").write_text("\n".join(specs), encoding="utf-8")
            print("report:", out / "report.html")


if __name__ == "__main__":
    sys.exit(main())
