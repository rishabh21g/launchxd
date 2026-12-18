"""Shared contract for the Context.dev film. Every section imports this.

20.0 s at 60 fps, 1920 x 1080. Time is in film frames; f may be fractional (the stage
samples sub-frame exposures for motion blur). Drawing must be a pure function of f
(no wall clock, no unseeded random state).

Beat grid: 120 BPM from frame 0, so beat k sits at frame 30*k exactly, a bar is 120 frames.
THE DROP is k=32, f960 (16.000 s). See TREATMENT.md.

Every section draws, in this order:
    background(c, f)           ink + the moving dot field (shared, continuous across sections)
    ... its own stage ...       the endpoint's result, built from / dissolving into dots
    headline(c, f)             the one place to read (driven by LINES below)
    route_chip(c, f)           method + path + Doto counter (driven by SCHEDULE below)
The shared layers are pure functions of f, so section handoffs are seamless by construction.
"""
import math
import random
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import skia as sk

ROOT = Path(__file__).resolve().parent.parent
BRAND = ROOT / "brand"
FONTS = ROOT / "assets" / "fonts"
sys.path.insert(0, str(ROOT.parent.parent / "skills" / "launchxd-studio" / "scripts"))

FPS, SECONDS, W, H = 60, 20, 1920, 1080
FRAMES = FPS * SECONDS  # 1200

# ---------------------------------------------------------------- music grid
BPM = 120
BEAT_F = 30.0            # frames per beat at 60 fps
BAR_F = 120.0


def beat(k):
    """Film frame of beat k (k=0 at f0)."""
    return k * BEAT_F


DROP = 960               # k=32, 16.000 s. The logo lands here.

# Section boundaries (integer frames). Each module owns [a, b).
OPEN = (0, 360)          # bars 1-3   module open.py    Scrape, Map, Crawl, Search, Answers
BUILD = (360, 720)       # bars 4-6   module build.py   Brand ... Access policies (ops 6-20)
RUSH = (720, DROP)       # bars 7-8   module rush.py    ops 21-52 + collapse into the mark
END = (DROP, FRAMES)     # bars 9-10  module endcard.py  lockup, line, CTA, still tail

# ---------------------------------------------------------------- palette (sampled from context.dev, 2026-12-18)
INK = "0C0C0D"           # page ground (hsl 240 4% 4.9%)
INK_2 = "151516"         # tab strip / raised surface
INK_3 = "1C1C1C"         # announcement bar
HAIR = "26272B"          # hairline on ink
BLUE = "2563EB"          # --color-brand (logo, primary button)
BLUE_90 = "3B73ED"
BLUE_80 = "5182EF"       # hero-box inner ring
BLUE_70 = "6692F1"
BLUE_60 = "7CA1F3"
BLUE_SOFT = "60A5FA"     # --color-brand-accent
PANEL = "1C2D55"         # hero-box outer panel (blue-20)
PANEL_2 = "233A6D"       # blue-30
DOT_ON = "3B5487"        # filled dot in the diagonal bands
DOT_RING = "2A3246"      # hollow ring in the bands
WHITE = "FFFFFF"
TEXT = "F5F5F6"          # type on ink
TEXT_2 = "9CA3AF"        # neutral-60, secondary
TEXT_3 = "6B7280"
# code (the site's code blocks use GitHub-dark syntax colours)
CODE_BG = "0D1117"
CODE_FG = "E6EDF3"
CODE_KEY = "79C0FF"
CODE_STR = "A5D6FF"
CODE_NUM = "FFA657"
CODE_OK = "7EE787"
CODE_FN = "D2A8FF"
CODE_DIM = "8B949E"

# ---------------------------------------------------------------- fonts (OFL, assets/fonts, see assets/sources.json)
SANS = "rethinksans/RethinkSans[wght].ttf"   # the site's display + body face
DOTO = "doto/Doto[ROND,wght].ttf"            # the site's --font-data (dot matrix)
MONO = "jetbrainsmono/JetBrainsMono[wght].ttf"  # code (site uses ui-monospace)


def _tag(s):
    return (ord(s[0]) << 24) | (ord(s[1]) << 16) | (ord(s[2]) << 8) | ord(s[3])


@lru_cache(maxsize=None)
def face(name, wght=400, rond=None):
    p = FONTS / name
    base = sk.Typeface.MakeFromFile(str(p))
    if base is None:
        raise FileNotFoundError(p)
    coords = [sk.FontArguments.VariationPosition.Coordinate(_tag("wght"), float(wght))]
    if rond is not None:
        coords.append(sk.FontArguments.VariationPosition.Coordinate(_tag("ROND"), float(rond)))
    args = sk.FontArguments()
    args.setVariationDesignPosition(sk.FontArguments.VariationPosition(sk.FontArguments.VariationPosition.Coordinates(coords)))
    return base.makeClone(args)


@lru_cache(maxsize=2048)
def font(name, size, wght=400):
    f = sk.Font(face(name, wght), size)
    f.setSubpixel(True)
    f.setEdging(sk.Font.Edging.kAntiAlias)
    f.setHinting(sk.FontHinting.kNone)
    f.setLinearMetrics(True)
    return f


def tw(name, size, s, wght=400):
    return font(name, round(size, 2), wght).measureText(s)


def cap_height(name, size, wght=400):
    return font(name, round(size, 2), wght).getMetrics().fCapHeight


# ---------------------------------------------------------------- timing
def ph(f, a, b):
    return min(1.0, max(0.0, (f - a) / (b - a))) if b != a else float(f >= a)


def smooth(f, a, b):
    x = ph(f, a, b)
    return x * x * (3 - 2 * x)


def arrive(f, a, b, p=4.0):
    """Fast start, long settle (ease-out)."""
    return 1 - (1 - ph(f, a, b)) ** p


def depart(f, a, b, p=3.0):
    """Slow start, fast exit (ease-in)."""
    return ph(f, a, b) ** p


def travel(f, a, b, p=2.4):
    """Symmetric ease in-out with a sharp middle."""
    x = ph(f, a, b)
    return x**p / (x**p + (1 - x) ** p) if 0 < x < 1 else x


def overshoot(f, a, b, k=1.70158):
    x = ph(f, a, b) - 1
    return 1 + (k + 1) * x**3 + k * x**2


def spring(f, a, b, freq=2.2, damp=5.0):
    x = ph(f, a, b)
    return 1 - math.exp(-damp * x) * math.cos(freq * math.pi * x) if x < 1 else 1.0


def lerp(a, b, p):
    return a + (b - a) * p


def lerp2(a, b, p):
    return (lerp(a[0], b[0], p), lerp(a[1], b[1], p))


def mixhex(a, b, p):
    ca, cb = bytes.fromhex(a), bytes.fromhex(b)
    return bytes(round(lerp(x, y, max(0.0, min(1.0, p)))) for x, y in zip(ca, cb)).hex()


def rng(seed):
    return random.Random(seed)


def hash01(*k):
    """Deterministic 0..1 from integers (for per-dot variation without state)."""
    h = 2166136261
    for v in k:
        h = ((h ^ (int(v) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFFFF) / 0x1000000


# ---------------------------------------------------------------- paint
def col(h, a=1.0):
    return sk.ColorSetARGB(round(max(0.0, min(1.0, a)) * 255), *bytes.fromhex(h))


def paint(h, a=1.0, stroke=0.0, blur=0.0, cap="round"):
    p = sk.Paint(AntiAlias=True)
    p.setColor(col(h, a))
    if stroke:
        p.setStyle(sk.Paint.kStroke_Style)
        p.setStrokeWidth(stroke)
        p.setStrokeCap(sk.Paint.kRound_Cap if cap == "round" else sk.Paint.kButt_Cap)
        p.setStrokeJoin(sk.Paint.kRound_Join)
    if blur > 0.15:
        p.setMaskFilter(sk.MaskFilter.MakeBlur(sk.kNormal_BlurStyle, blur))
    return p


def glow(c, shape, h, a, radius):
    """Additive bloom under a bright element (draw before the element)."""
    p = paint(h, a, blur=radius)
    p.setBlendMode(sk.BlendMode.kPlus)
    if isinstance(shape, sk.Rect):
        c.drawRect(shape, p)
    elif isinstance(shape, sk.RRect):
        c.drawRRect(shape, p)
    else:
        c.drawPath(shape, p)


def text(c, s, x, y, name, size, h, a=1.0, align="left", wght=400, blur=0.0, tracking=0.0):
    """Draw s with its baseline at y. align: left | center | right (by advance width)."""
    if a <= 0.002 or not s:
        return
    f = font(name, round(size, 2), wght)
    if tracking:
        widths = f.getWidths(f.textToGlyphs(s))
        total = sum(widths) + tracking * (len(s) - 1)
        x0 = x - (total / 2 if align == "center" else total if align == "right" else 0)
        p = paint(h, a, blur=blur)
        for ch, wdt in zip(s, widths):
            c.drawString(ch, x0, y, f, p)
            x0 += wdt + tracking
        return
    if align == "center":
        x -= f.measureText(s) / 2
    elif align == "right":
        x -= f.measureText(s)
    c.drawString(s, x, y, f, paint(h, a, blur=blur))


def rrect(x, y, w, h, r):
    return sk.RRect.MakeRectXY(sk.Rect.MakeXYWH(x, y, w, h), r, r)


def partial(path, p):
    if p >= 0.999:
        return path
    m = sk.PathMeasure(path, False)
    d = sk.Path()
    if p > 0.001:
        m.getSegment(0, m.getLength() * p, d, True)
    return d


# ---------------------------------------------------------------- the dot field (the site's diagonal dot bands)
PITCH = 16.0          # dot grid pitch in px (site: ~12 css px at 1440 wide -> 16 px at 1920)
DOT_R = 3.6           # filled dot radius
RING_R = 4.4          # hollow ring radius
COLS = int(W // PITCH) + 2
ROWS = int(H // PITCH) + 2


def cell_xy(i, j):
    """Screen centre of dot-grid cell (i column, j row). The grid is fixed to the frame."""
    return (PITCH * 0.5 + i * PITCH, PITCH * 0.5 + j * PITCH)


def nearest_cell(x, y):
    return (int(round((x - PITCH * 0.5) / PITCH)), int(round((y - PITCH * 0.5) / PITCH)))


def _band_strength(x, y, f):
    """0..1 density of the diagonal bands at (x, y). Bands run top-left -> bottom-right like the
    site's, drifting slowly along their own direction so the ground is never frozen. Strongest at
    the frame edges, quiet in the centre (the centre belongs to the product)."""
    u = (x * 0.62 + y * 0.78)          # along the band normal
    v = (x * 0.78 - y * 0.62)          # along the band
    drift = f * 0.9                     # px per frame along the band normal
    s = 0.0
    for period, width, phase, amp in ((1500, 120, 0, 1.0), (1500, 70, 610, 0.75), (1500, 46, 1040, 0.5)):
        d = ((u + drift + phase) % period) - period / 2
        s = max(s, amp * math.exp(-(d / width) ** 2))
    # thin out with a slow wave along the band so the streaks break up like the site's
    s *= 0.55 + 0.45 * math.sin(v * 0.006 + f * 0.01)
    # keep the centre calm
    cx, cy = (x - W / 2) / (W * 0.36), (y - H / 2) / (H * 0.42)
    s *= min(1.0, 0.18 + (cx * cx + cy * cy) ** 1.2)
    # keep the two reading places clean (headline top centre, route chip bottom centre)
    for zy, zh in ((HEAD_Y, 70), (CHIP_Y, 42)):
        if abs(x - W / 2) < 760:
            s *= min(1.0, (abs(y - zy) / zh) ** 2)
    return max(0.0, min(1.0, s))


def background(c, f, energy=0.0, a=1.0):
    """Ink ground + the moving dot bands. energy 0..1 raises density/brightness for the ramp
    (sections pass ENERGY(f) unless they have a reason not to). Pure function of f."""
    c.drawColor(col(INK))
    if a <= 0.002:
        return
    ring = paint(DOT_RING, 0.9 * a, stroke=1.3)
    on = paint(DOT_ON, a)
    hot = paint(BLUE, a)
    t = int(f // 2)  # dots re-roll their on/off state every 2 frames for the shimmer, like the site
    for j in range(ROWS):
        for i in range(COLS):
            x, y = cell_xy(i, j)
            s = _band_strength(x, y, f) * (1 + 0.9 * energy)
            r = hash01(i, j, 7)
            if r > s:
                continue
            q = hash01(i, j, t // 6 + 13)
            if q < 0.55:
                c.drawCircle(x, y, RING_R, ring)
            elif q < 0.93 - 0.2 * energy:
                c.drawCircle(x, y, DOT_R, on)
            else:
                c.drawCircle(x, y, DOT_R, hot)


def dot(c, x, y, a=1.0, kind="on", r=None):
    """One field dot. kind: on | ring | hot | white."""
    if a <= 0.002:
        return
    if kind == "ring":
        c.drawCircle(x, y, r or RING_R, paint(DOT_RING if a < 1.5 else BLUE, a, stroke=1.3))
    else:
        c.drawCircle(x, y, r or DOT_R, paint({"on": DOT_ON, "hot": BLUE, "white": WHITE}[kind], a))


def ENERGY(f):
    """The ramp, 0..1: rises bar by bar to the drop, falls to a calm hold after it."""
    if f < DROP:
        return min(1.0, (f / DROP) ** 1.6)
    return 0.35 * (1 - smooth(f, DROP, DROP + 120))


# ---------------------------------------------------------------- the Context.dev mark (exact, from the site's SVG)
# viewBox 0 0 772.32 531.2. The square has a circular notch where the circle sits; on hover the
# circle slides right by 260.5 into the notch with a springy lift (the site's own logo motion).
MARK_W, MARK_H = 772.32, 531.2
_SQUARE = ("M287.56,0H745.26A27.06,27.06,0,0,1,772.32,27.06V484.77A27.06,27.06,0,0,1,745.26,511.83H284.51"
           "A24.01,24.01,0,0,1,260.5,487.82V27.06A27.06,27.06,0,0,1,287.56,0Z"
           "M260.5,358.28a153.55,153.55,0,1,0,307.1,0a153.55,153.55,0,1,0,-307.1,0Z")
CIRCLE_C, CIRCLE_R = (153.55, 377.64), 153.55


@lru_cache(maxsize=None)
def mark_square():
    p = svg_path(_SQUARE)
    p.setFillType(sk.PathFillType.kEvenOdd)
    return p


def svg_path(d):
    """Minimal SVG path parser (M L H V A Z, absolute and relative). skia-python 144 has no
    FromSVGString, so the site's path data is parsed here unchanged."""
    import re
    toks = re.findall(r"[MmHhVvAaLlZz]|-?\d*\.?\d+(?:e-?\d+)?", d)
    p = sk.Path()
    i, cmd, x, y, x0, y0 = 0, None, 0.0, 0.0, 0.0, 0.0

    def num():
        nonlocal i
        i += 1
        return float(toks[i - 1])
    while i < len(toks):
        if toks[i].isalpha():
            cmd = toks[i]
            i += 1
            if cmd in "Zz":
                p.close()
                x, y = x0, y0
                continue
        if cmd in "Mm":
            nx, ny = num(), num()
            x, y = (nx, ny) if cmd == "M" else (x + nx, y + ny)
            p.moveTo(x, y)
            x0, y0 = x, y
            cmd = "L" if cmd == "M" else "l"
        elif cmd in "Ll":
            nx, ny = num(), num()
            x, y = (nx, ny) if cmd == "L" else (x + nx, y + ny)
            p.lineTo(x, y)
        elif cmd in "Hh":
            nx = num()
            x = nx if cmd == "H" else x + nx
            p.lineTo(x, y)
        elif cmd in "Vv":
            ny = num()
            y = ny if cmd == "V" else y + ny
            p.lineTo(x, y)
        elif cmd in "Aa":
            rx, ry, rot, large, sweep, nx, ny = (num() for _ in range(7))
            if cmd == "a":
                nx, ny = x + nx, y + ny
            p.arcTo(rx, ry, rot, sk.Path.kLarge_ArcSize if large else sk.Path.kSmall_ArcSize,
                    sk.PathDirection.kCW if sweep else sk.PathDirection.kCCW, nx, ny)
            x, y = nx, ny
    return p


def draw_mark(c, cx, cy, height, a=1.0, color=BLUE, roll=0.0, lift=0.0):
    """The mark centred on (cx, cy), `height` px tall (MARK_H units). roll 0..1 slides the
    circle right into the notch (site hover motion), lift 0..1 raises it by 19.36 units."""
    if a <= 0.002:
        return
    s = height / MARK_H
    c.save()
    c.translate(cx - MARK_W * s / 2, cy - MARK_H * s / 2)
    c.scale(s, s)
    p = paint(color, a)
    c.drawPath(mark_square(), p)
    c.drawCircle(CIRCLE_C[0] + 260.5 * roll, CIRCLE_C[1] - 19.36 * lift, CIRCLE_R, p)
    c.restore()


def wordmark(c, x, y, size, a=1.0, color=WHITE, align="left"):
    """'Context.dev' set in Rethink Sans Medium (the site renders the nav wordmark as text)."""
    text(c, "Context.dev", x, y, SANS, size, color, a, align, wght=500, tracking=-0.01 * size)


# ---------------------------------------------------------------- the hero box (the site's input panel)
HERO_TABS = ["Search", "Scrape", "Answer", "Map", "Brand"]


def hero_box(c, x, y, w, h, a=1.0, tab=0, text_in="", caret=False, press=0.0, tab_p=1.0):
    """The landing-page hero panel: blue-20 rounded panel with a dotted ring, bright blue inner
    border, ink field, tab strip (Search/Scrape/Answer/Map/Brand), globe and blue arrow button.
    (x, y, w, h) is the OUTER panel. Proportions measured from the site (840x240 css crop)."""
    if a <= 0.002:
        return
    k = h / 210.0
    c.drawRRect(rrect(x, y, w, h, 30 * k), paint(PANEL, a))
    # dotted ring between panel and inner field
    for yy in (y + 13 * k, y + h - 13 * k):
        n = int((w - 60 * k) // (14 * k))
        for i in range(n):
            c.drawCircle(x + 30 * k + i * 14 * k, yy, 3.1 * k, paint(BLUE_70, 0.35 * a, stroke=1.1 * k))
    for xx in (x + 13 * k, x + w - 13 * k):
        n = int((h - 40 * k) // (14 * k))
        for i in range(n):
            c.drawCircle(xx, y + 20 * k + i * 14 * k, 3.1 * k, paint(BLUE_70, 0.35 * a, stroke=1.1 * k))
    ix, iy, iw, ih = x + 40 * k, y + 32 * k, w - 80 * k, h - 64 * k
    c.drawRRect(rrect(ix, iy, iw, ih, 18 * k), paint(BLUE_80, a))
    c.drawRRect(rrect(ix + 5 * k, iy + 5 * k, iw - 10 * k, ih - 10 * k, 14 * k), paint(INK, a))
    # tab strip
    tx, ty, th = ix + 18 * k, iy + 18 * k, 44 * k
    widths = [tw(SANS, 15 * k, t, 500) + 44 * k for t in HERO_TABS]
    c.drawRRect(rrect(tx, ty, sum(widths) + 8 * k, th, 9 * k), paint(INK_2, a * tab_p))
    xx = tx + 4 * k
    for i, (t, wd) in enumerate(zip(HERO_TABS, widths)):
        if i == tab:
            c.drawRRect(rrect(xx, ty + 4 * k, wd, th - 8 * k, 7 * k), paint(INK, a * tab_p))
        icol = BLUE if i == tab else TEXT_3
        c.drawCircle(xx + 16 * k, ty + th / 2, 4.5 * k, paint(icol, a * tab_p, stroke=1.4 * k))
        text(c, t, xx + 28 * k, ty + th / 2 + 5.5 * k, SANS, 15 * k, WHITE if i == tab else TEXT_2,
             a * tab_p, wght=500)
        xx += wd
    # globe + input text
    gy = iy + ih - 40 * k
    c.drawCircle(ix + 34 * k, gy, 8 * k, paint(TEXT_2, a, stroke=1.4 * k))
    c.drawLine(ix + 26 * k, gy, ix + 42 * k, gy, paint(TEXT_2, a, stroke=1.2 * k))
    if text_in:
        text(c, text_in, ix + 56 * k, gy + 7 * k, SANS, 20 * k, WHITE, a, wght=400)
    if caret:
        cx_ = ix + 56 * k + tw(SANS, 20 * k, text_in) + 3 * k
        c.drawRect(sk.Rect.MakeXYWH(cx_, gy - 12 * k, 2 * k, 24 * k), paint(WHITE, a))
    # arrow button
    bw, bh = 64 * k, 46 * k
    bx, by = ix + iw - 18 * k - bw, iy + ih - 18 * k - bh
    sc = 1 - 0.08 * press
    c.save()
    c.translate(bx + bw / 2, by + bh / 2)
    c.scale(sc, sc)
    c.drawRRect(rrect(-bw / 2, -bh / 2, bw, bh, 9 * k), paint(BLUE, a))
    c.drawLine(-8 * k, 0, 8 * k, 0, paint(WHITE, a, stroke=1.8 * k))
    c.drawLine(3 * k, -5 * k, 8 * k, 0, paint(WHITE, a, stroke=1.8 * k))
    c.drawLine(3 * k, 5 * k, 8 * k, 0, paint(WHITE, a, stroke=1.8 * k))
    c.restore()


def pill_button(c, cx, cy, label, size=22, a=1.0, fill=WHITE, ink="0A0A0A", outline=None):
    """The site's pill buttons ('Start for free' is white on ink, black text)."""
    w = tw(SANS, size, label, 500) + size * 1.7
    h = size * 2.0
    rr = rrect(cx - w / 2, cy - h / 2, w, h, h / 2)
    if fill:
        c.drawRRect(rr, paint(fill, a))
    if outline:
        c.drawRRect(rr, paint(outline, a, stroke=1.4))
    text(c, label, cx, cy + cap_height(SANS, size, 500) / 2, SANS, size, ink, a, "center", wght=500)
    return w, h


# ---------------------------------------------------------------- the 52 operations (docs.context.dev/openapi.json, read 2026-12-18)
# (start_frame, method, path, short name). Ops 1-20 are shown individually; 21-52 stream in the rush.
# Start frames ramp: 4 beats, then 2, 1, 1/2, 1/4, 1/8 beat per operation.
SCHEDULE: list = [
    (0,   "POST", "/v1/web/scrape", "Scrape"),
    (120, "GET",  "/v1/web/urls", "Map"),
    (180, "POST", "/v1/web/crawl", "Crawl"),
    (240, "POST", "/v1/search", "Search"),
    (300, "POST", "/v1/web/answers", "Answers"),
    (360, "POST", "/v1/brand", "Brand"),
    (420, "GET",  "/v1/brand/search", "Brand autocomplete"),
    (450, "POST", "/v1/utility/prefetch", "Prefetch brand"),
    (480, "POST", "/v1/people/enrich", "Enrich a person"),
    (510, "POST", "/v1/people/search", "Search people"),
    (540, "POST", "/v1/company/search", "Search companies"),
    (570, "POST", "/v1/news/search", "Search news"),
    (600, "POST", "/v1/scholar/search", "Search papers"),
    (615, "POST", "/v1/parse", "Parse a file"),
    (630, "POST", "/v1/batch/submit", "Submit a batch"),
    (645, "POST", "/v1/monitors", "Create a monitor"),
    (660, "GET",  "/v1/web/naics", "NAICS codes"),
    (675, "GET",  "/v1/web/sic", "SIC codes"),
    (690, "POST", "/v1/monitors/{id}/run", "Run a monitor"),
    (705, "GET",  "/v1/monitors/{id}/changes", "Monitor changes"),
]
_RUSH_OPS = [
    ("GET", "/v1/monitors"), ("GET", "/v1/monitors/{id}"), ("PATCH", "/v1/monitors/{id}"),
    ("DELETE", "/v1/monitors/{id}"), ("GET", "/v1/monitors/{id}/runs"), ("GET", "/v1/monitors/{id}/runs/{run_id}"),
    ("GET", "/v1/monitors/runs"), ("GET", "/v1/monitors/changes"), ("GET", "/v1/monitors/changes/{id}"),
    ("GET", "/v1/monitors/limits"), ("GET", "/v1/monitors/credit-usage"), ("POST", "/v1/monitors/{id}/webhook/rotate-secret"),
    ("GET", "/v1/batch/list"), ("GET", "/v1/batch/{id}"), ("GET", "/v1/batch/{id}/results"),
    ("POST", "/v1/batch/{id}/cancel"), ("DELETE", "/v1/batch/{id}"),
    ("POST", "/v1/access-policies"), ("GET", "/v1/access-policies"), ("GET", "/v1/access-policies/{id}"),
    ("PATCH", "/v1/access-policies/{id}"), ("DELETE", "/v1/access-policies/{id}"),
    ("POST", "/v1/webhooks/deliveries"), ("GET", "/v1/webhooks/deliveries/{id}"),
    ("GET", "/v1/webhooks/deliveries/{id}/attempts"), ("POST", "/v1/webhooks/deliveries/{id}/retry"),
    ("GET", "/v1/org/logs"), ("GET", "/v1/org/logs/{id}"), ("GET", "/v1/org/usage"),
    ("GET", "/v1/org/usage/history"), ("GET", "/v1/org/browser/profiles"), ("POST", "/v1/feedback"),
]
assert len(SCHEDULE) + len(_RUSH_OPS) == 52
# ops 21-36 every 1/4 beat (7.5 f) over bar 7, ops 37-52 every 1/8 beat (3.75 f) over f840-900.
for n, (m, p) in enumerate(_RUSH_OPS):
    start = 720 + 7.5 * n if n < 16 else 840 + 3.75 * (n - 16)
    SCHEDULE.append((start, m, p, ""))
COUNT_DONE = 900          # the counter reads 52 from here; f900-960 is the collapse


def op_index(f):
    """Index (0-based) of the operation on screen at frame f, or -1 before the first."""
    k = -1
    for i, s in enumerate(SCHEDULE):
        if f >= s[0]:
            k = i
    return k


# ---------------------------------------------------------------- the route chip (one fixed place, bottom centre)
CHIP_Y = 958              # vertical centre of the chip
METHOD_COL = {"GET": "7EE787", "POST": BLUE_70, "PATCH": "FFA657", "DELETE": "FF7B72"}


def route_chip(c, f, a=1.0, y=CHIP_Y):
    """Doto counter 'NN/52' + method pill + mono path, centred. Flips on every SCHEDULE start with a
    4-frame vertical slot roll (shorter once ops are faster than 8 frames). Sections may hide it
    (a=0) only where TREATMENT.md says so."""
    i = op_index(f)
    if i < 0 or a <= 0.002:
        return
    start = SCHEDULE[i][0]
    nxt = SCHEDULE[i + 1][0] if i + 1 < len(SCHEDULE) else start + 30
    roll = min(4.0, (nxt - start) * 0.5)
    p = arrive(f, start, start + roll, 3)
    _chip_row(c, i, y + 22 * (1 - p), a * p)
    if i > 0 and p < 1:
        _chip_row(c, i - 1, y - 22 * p, a * (1 - p))


def _chip_row(c, i, y, a):
    if a <= 0.002:
        return
    _, m, path, _ = SCHEDULE[i]
    cnt = f"{i + 1:02d}"
    size = 30
    mw = tw(MONO, 18, m, 600) + 22
    pw = tw(MONO, size, path, 400)
    cw = tw(DOTO, 34, cnt + "/52", 700)
    gap = 22
    total = cw + gap + mw + 14 + pw
    x = W / 2 - total / 2
    text(c, cnt, x, y + 12, DOTO, 34, BLUE_70, a, wght=700)
    text(c, "/52", x + tw(DOTO, 34, cnt, 700), y + 12, DOTO, 34, TEXT_3, a, wght=700)
    x += cw + gap
    mc = METHOD_COL.get(m, BLUE_70)
    c.drawRRect(rrect(x, y - 17, mw, 34, 8), paint(mc, 0.14 * a))
    c.drawRRect(rrect(x, y - 17, mw, 34, 8), paint(mc, 0.5 * a, stroke=1.2))
    text(c, m, x + mw / 2, y + 6.5, MONO, 18, mc, a, "center", wght=600)
    x += mw + 14
    text(c, path, x, y + 10.5, MONO, size, CODE_FG, a, wght=400)


# ---------------------------------------------------------------- the one place to read (top centre)
HEAD_Y = 150              # optical centre (by cap height) of the headline
HEAD_SIZE = 64
# (in, out, text). Words of a multi-clause line arrive on their own beats; see TREATMENT.md.
LINES = [
    (34, 120, "Scrape any page."),
    (120, 240, "Map it. Crawl it."),
    (240, 360, "Search it. Ask it."),
    (360, 480, "Know any brand."),
    (480, 600, "People. Companies. News."),
    (600, 615, "Papers."), (615, 630, "Files."), (630, 645, "Batches."), (645, 660, "Monitors."),
    (720, 840, "Every endpoint."),
    (840, 900, "One API key."),
]
# Clause onsets inside a line: a clause is hidden until its frame (second clause inherits the first's spot).
CLAUSES = {
    "Map it. Crawl it.": [(120, "Map it."), (180, " Crawl it.")],
    "Search it. Ask it.": [(240, "Search it."), (300, " Ask it.")],
    "People. Companies. News.": [(480, "People."), (540, " Companies."), (570, " News.")],
}


def headline(c, f, a=1.0):
    """Draw whichever LINES entry is live. Full line is centred from its first frame (later clauses
    are reserved space), each clause racks in: 8-frame rise of 14 px + blur 6->0 + alpha."""
    for fin, fout, s in LINES:
        if not fin <= f < fout:
            continue
        size = HEAD_SIZE
        y = HEAD_Y + cap_height(SANS, size, 500) / 2
        x0 = W / 2 - tw(SANS, size, s, 500) / 2
        out = 1 - smooth(f, fout - 6, fout) if fout - fin > 20 else 1.0
        parts = CLAUSES.get(s, [(fin, s)])
        x = x0
        for on, part in parts:
            if f >= on:
                q = arrive(f, on, on + 8, 3) if fout - fin > 20 else arrive(f, on, on + 4, 2)
                text(c, part, x, y + 14 * (1 - q), SANS, size, WHITE, a * q * out, wght=500,
                     blur=6 * (1 - q))
            x += tw(SANS, size, part, 500)


# ---------------------------------------------------------------- stage geometry
STAGE = sk.Rect.MakeLTRB(300, 250, 1620, 900)   # where results live, between headline and chip


def vignette(c, a=0.35):
    sh = sk.GradientShader.MakeRadial((W / 2, H / 2), W * 0.75, [col("000000", 0), col("000000", a)], [0.55, 1.0])
    c.drawRect(sk.Rect.MakeWH(W, H), sk.Paint(Shader=sh))


def grain(c, f, a=0.03):
    im = _grain_tile(int(f) % 4)
    p = sk.Paint()
    p.setAlphaf(a)
    p.setBlendMode(sk.BlendMode.kOverlay)
    c.drawImageRect(im, sk.Rect.MakeWH(W, H), sk.SamplingOptions(), p)


@lru_cache(maxsize=4)
def _grain_tile(k):
    g = np.random.default_rng(100 + k).integers(0, 255, (H // 2, W // 2), dtype=np.uint8)
    rgba = np.dstack([g, g, g, np.full_like(g, 255)])
    return sk.Image.fromarray(rgba, colorType=sk.kRGBA_8888_ColorType)


def finish(c, f):
    """Shared top layers every section calls last."""
    vignette(c, 0.3)
    grain(c, f)
