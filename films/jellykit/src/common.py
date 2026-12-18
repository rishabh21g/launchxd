"""Shared contract for the Jellykit film. Every section imports this.

30.0 s at 60 fps, 1920 x 1080. Time is in film frames; f may be fractional (the stage samples
sub-frame exposures for motion blur). Drawing must be a pure function of f (no wall clock, no
unseeded random state). See TREATMENT.md for the story, the visual rule and the handoffs.

Beat grid: 120 BPM from frame 0, so beat k sits at frame 30*k exactly and a bar is 120 frames.
THE DROP is k=52, f1560 (26.000 s). The logo lands there.

Every section draws, in this order:
    background(c, f)        warm ink + the faint tile lattice (shared, continuous across sections)
    ... its own stage ...   jelly tiles, files, tools, the browser
    headline(c, f)          the one place to read (driven by LINES below)
    finish(c, f)            vignette + grain
"""
import math
import random
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
import skia as sk

ROOT = Path(__file__).resolve().parent.parent
FONTS = ROOT / "assets" / "fonts"
ICONS = ROOT / "assets" / "icons"
sys.path.insert(0, str(ROOT.parent.parent / "skills" / "launchxd-studio" / "scripts"))

FPS, SECONDS, W, H = 60, 30, 1920, 1080
FRAMES = FPS * SECONDS  # 1800

# ---------------------------------------------------------------- music grid
BPM = 120
BEAT_F = 30.0
BAR_F = 120.0


def beat(k):
    """Film frame of beat k (k=0 at f0)."""
    return k * BEAT_F


DROP = 1560              # k=52, 26.000 s

# Section boundaries (integer frames). Each module owns [a, b).
OPEN = (0, 480)          # bars 1-4    open.py     Drop anything -> compress / merge / clean / sign -> verb flashes
WALL = (480, 960)        # bars 5-8    wall.py     cell division into 552 tools -> into the browser -> no sign-up
LOCAL = (960, DROP)      # bars 9-13   local.py    files never leave -> offline -> 4M people -> collapse + inhale
END = (DROP, FRAMES)     # bars 14-15  endcard.py  logo, wordmark, line, URL, still tail

# ---------------------------------------------------------------- palette (sampled from jellykit.site, 2026-12-18)
INK = "161513"           # page ground (warm near-black)
INK_2 = "121110"         # sidebar / deeper ground
SURF = "1D1C19"          # raised card
SURF_2 = "26241F"        # hover / chip
HAIR = "2C2A26"          # hairline on ink (site: white 6 %)
TEXT = "E6E2DA"          # cream type (headings)
TEXT_2 = "A9A49A"        # secondary
TEXT_3 = "6F6A62"        # tertiary
MUSTARD = "D9C06A"       # the highlight behind "browser." and the coffee button
TILE_INK = "111111"      # ink on pastel tiles / on mustard, and the logo's outer square
# the logo's four tiles (exact, from the site's SVG)
SUN = "FFD84D"
BLUE = "4D6FFF"
CORAL = "FF6B5E"
LIME = "B8F34A"
LOGO = [SUN, BLUE, CORAL, LIME]          # TL, TR, BL, BR
# category pastels (exact, from the site's sidebar icon tiles) and tool counts (site, 2026-12-18)
CATS = [
    ("Images", "7F8FD0", 101, "image"),
    ("PDF", "D08F86", 64, "file-text"),
    ("Data", "A9C27F", 38, "sheet"),
    ("Developer", "A99FCB", 134, "braces"),
    ("Text", "D9C06A", 69, "type"),
    ("Design", "C99AB0", 45, "palette"),
    ("Career", "7FD8FF", 1, "file-stack"),
    ("Files", "86BFA1", 17, "file-archive"),
    ("Utilities", "CFA074", 91, "calculator"),
    ("Business", "B9A084", 32, "receipt"),
    ("Social", "C98CA6", 33, "globe"),
    ("Security", "83B9BF", 36, "shield-check"),
    ("Media", "B98EC4", 41, "video"),
]
CAT = {name: hexv for name, hexv, _, _ in CATS}
TOTAL_TOOLS = 552        # the site's own total (the category counts sum to 703 because tools sit in several)

# ---------------------------------------------------------------- fonts (OFL, assets/fonts)
SANS = "inter/Inter[opsz,wght].ttf"            # the site's face (Inter Variable)
MONO = "jetbrainsmono/JetBrainsMono[wght].ttf"  # numerals, sizes, file names (site uses a mono for ranks)


def _tag(s):
    return (ord(s[0]) << 24) | (ord(s[1]) << 16) | (ord(s[2]) << 8) | ord(s[3])


@lru_cache(maxsize=None)
def face(name, wght=400, opsz=None):
    p = FONTS / name
    base = sk.Typeface.MakeFromFile(str(p))
    if base is None:
        raise FileNotFoundError(p)
    coords = [sk.FontArguments.VariationPosition.Coordinate(_tag("wght"), float(wght))]
    if opsz is not None:
        coords.append(sk.FontArguments.VariationPosition.Coordinate(_tag("opsz"), float(opsz)))
    # keep every wrapper alive until makeClone (temporaries are collected and the axes silently drop)
    cs = sk.FontArguments.VariationPosition.Coordinates(coords)
    vp = sk.FontArguments.VariationPosition(cs)
    args = sk.FontArguments()
    args.setVariationDesignPosition(vp)
    return base.makeClone(args)


@lru_cache(maxsize=4096)
def font(name, size, wght=400):
    opsz = max(14.0, min(32.0, size)) if name == SANS else None
    f = sk.Font(face(name, wght, opsz), size)
    f.setSubpixel(True)
    f.setEdging(sk.Font.Edging.kAntiAlias)
    f.setHinting(sk.FontHinting.kNone)
    f.setLinearMetrics(True)
    return f


def tw(name, size, s, wght=400, tracking=0.0):
    f = font(name, round(size, 2), wght)
    return f.measureText(s) + tracking * max(0, len(s) - 1)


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
    """Deterministic 0..1 from integers (per-item variation without state)."""
    h = 2166136261
    for v in k:
        h = ((h ^ (int(v) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 1274126177) & 0xFFFFFFFF
    return (h & 0xFFFFFF) / 0x1000000


# ---------------------------------------------------------------- JELLY: the film's motion signature
def wobble(f, t0, amp=0.22, hz=3.2, decay=5.5):
    """Signed squash after an impact at frame t0: positive = squashed (wide and short).
    A damped cosine in seconds: amp * exp(-decay*t) * cos(2*pi*hz*t). 0 before t0.
    Typical: a file landing amp .22-.30, a tap amp .10, a big logo hit amp .18 with hz 2.6."""
    if f < t0:
        return 0.0
    t = (f - t0) / FPS
    return amp * math.exp(-decay * t) * math.cos(2 * math.pi * hz * t)


def squash(s):
    """Volume-preserving scale pair from a signed squash value: (sx, sy)."""
    sx = 1.0 + s
    return sx, 1.0 / max(0.2, sx)


def stretch_for(vy, k=0.0016, cap=0.35):
    """Signed squash for an object moving at vy px/frame: a falling tile stretches (negative)."""
    return -max(-cap, min(cap, abs(vy) * k))


def jelly_path(cx, cy, w, h, r, bulge_x=0.0, bulge_y=0.0, skew=0.0):
    """Rounded-rect outline whose sides can bulge like jelly.
    bulge_x pushes the left/right sides out (+) or in (-) at their middles, bulge_y the top/bottom,
    in px. skew shears the top edge sideways by that many px (a lagging top on a sideways move)."""
    x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
    r = max(0.0, min(r, w / 2, h / 2))
    k = 0.5523 * r
    sx = skew
    p = sk.Path()
    # top edge (shifted by skew), right edge, bottom edge, left edge; each side is a cubic with a bulge
    p.moveTo(x0 + r + sx, y0)
    p.cubicTo(x0 + r + sx + (w - 2 * r) / 3, y0 - bulge_y * 4 / 3, x1 - r + sx - (w - 2 * r) / 3, y0 - bulge_y * 4 / 3, x1 - r + sx, y0)
    p.cubicTo(x1 - r + sx + k, y0, x1 + sx * 0.0, y0 + r - k, x1, y0 + r)
    p.cubicTo(x1 + bulge_x * 4 / 3, y0 + r + (h - 2 * r) / 3, x1 + bulge_x * 4 / 3, y1 - r - (h - 2 * r) / 3, x1, y1 - r)
    p.cubicTo(x1, y1 - r + k, x1 - r + k, y1, x1 - r, y1)
    p.cubicTo(x1 - r - (w - 2 * r) / 3, y1 + bulge_y * 4 / 3, x0 + r + (w - 2 * r) / 3, y1 + bulge_y * 4 / 3, x0 + r, y1)
    p.cubicTo(x0 + r - k, y1, x0, y1 - r + k, x0, y1 - r)
    p.cubicTo(x0 - bulge_x * 4 / 3, y1 - r - (h - 2 * r) / 3, x0 - bulge_x * 4 / 3, y0 + r + (h - 2 * r) / 3, x0, y0 + r)
    p.cubicTo(x0, y0 + r - k, x0 + r + sx - k, y0, x0 + r + sx, y0)
    p.close()
    return p


TILE_R = 0.22            # corner radius as a fraction of tile size (jelly is rounder than the logo's 1/8)


def tile(c, cx, cy, size, color, a=1.0, sq=0.0, anchor="center", rot=0.0, gloss=1.0, shadow=1.0,
         icon=None, icon_color=TILE_INK, label=None, label_color=TILE_INK, wh=None, skew=0.0):
    """THE jelly tile. Every file, tool and logo square in the film is one of these.
    sq: signed squash (see wobble/stretch_for). anchor='bottom' keeps the base planted while it squashes
    (a landing); 'center' squashes about the middle (a tap). wh=(w, h) for non-square tiles.
    The material: flat colour, a soft top-left gloss, a darker lower rim and a soft contact shadow.
    icon: a Lucide icon name drawn centred (stroke in icon_color). label: small text under the icon.
    Returns the tile's (x0, y0, x1, y1) after squash, for things that sit on it."""
    if a <= 0.002 or size <= 0.5:
        return (cx, cy, cx, cy)
    w0, h0 = wh if wh else (size, size)
    sx, sy = squash(sq)
    w, h = w0 * sx, h0 * sy
    if anchor == "bottom":
        cy = cy + h0 / 2 - h / 2
    r = TILE_R * min(w0, h0)
    bx = max(0.0, sq) * 0.10 * h0       # squashed: sides bulge out
    by = max(0.0, -sq) * 0.06 * w0      # stretched: ends bulge
    c.save()
    if rot:
        c.rotate(rot, cx, cy)
    shape = jelly_path(cx, cy, w, h, r, bx, by, skew)
    if shadow > 0:
        sp = paint("000000", 0.45 * a * shadow, blur=max(2.0, 0.06 * size))
        c.save()
        c.translate(0, 0.05 * size)
        c.drawPath(shape, sp)
        c.restore()
    c.drawPath(shape, paint(color, a))
    if gloss > 0:
        c.save()
        c.clipPath(shape, doAntiAlias=True)
        # lower rim: the colour deepens toward the bottom edge (the body of the jelly)
        rim = sk.Paint(AntiAlias=True)
        rim.setShader(sk.GradientShader.MakeLinear(
            [sk.Point(cx, cy - h / 2), sk.Point(cx, cy + h / 2)],
            [col("000000", 0.0), col("000000", 0.0), col("000000", 0.22 * a * gloss)], [0.0, 0.55, 1.0]))
        c.drawPath(shape, rim)
        # gloss: a soft highlight blob up and to the left
        gp = paint("FFFFFF", 0.30 * a * gloss, blur=0.07 * size)
        c.drawOval(sk.Rect.MakeXYWH(cx - w * 0.40, cy - h * 0.44, w * 0.52, h * 0.30), gp)
        c.restore()
        # a thin bright lip along the top edge
        lip = paint("FFFFFF", 0.18 * a * gloss, stroke=max(1.0, size * 0.012))
        c.save()
        c.clipRect(sk.Rect.MakeLTRB(cx - w, cy - h / 2 - 2, cx + w, cy - h / 2 + r * 0.9))
        c.drawPath(shape, lip)
        c.restore()
    if icon:
        isz = min(w, h) * (0.42 if not label else 0.36)
        iy = cy - (0.08 * h if label else 0)
        draw_icon(c, icon, cx, iy, isz, icon_color, a)
    if label:
        ls = max(9.0, min(w, h) * 0.13)
        text(c, label, cx, cy + 0.30 * h, SANS, ls, label_color, a, align="center", wght=700)
    c.restore()
    return (cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2)


# ---------------------------------------------------------------- icons (Lucide, ISC, assets/icons)
_ICON_KEEP = []


@lru_cache(maxsize=512)
def _icon_dom(name, hexcol, stroke):
    s = (ICONS / f"{name}.svg").read_text()
    s = s.replace("currentColor", "#" + hexcol).replace('stroke-width="2"', f'stroke-width="{stroke}"')
    # keep the bytes and the stream alive for the parse (temporaries are collected mid-read)
    raw = s.encode()
    data = sk.Data.MakeWithCopy(raw)
    stream = sk.MemoryStream(data)
    d = sk.SVGDOM.MakeFromStream(stream)
    _ICON_KEEP.append((raw, data, stream))
    if d is None:
        raise FileNotFoundError(name)
    return d


def draw_icon(c, name, cx, cy, size, color=TEXT, a=1.0, stroke=2.0):
    """A Lucide icon centred at (cx, cy), size px square, in color. Names = files in assets/icons."""
    if a <= 0.002 or size < 2:
        return
    d = _icon_dom(name, color, stroke)
    d.setContainerSize(sk.Size(24, 24))
    c.save()
    c.translate(cx - size / 2, cy - size / 2)
    c.scale(size / 24, size / 24)
    if a < 0.999:
        c.saveLayerAlpha(None, round(255 * a))
        d.render(c)
        c.restore()
    else:
        d.render(c)
    c.restore()


ICON_NAMES = sorted(p.stem for p in ICONS.glob("*.svg"))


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
    p = paint(h, a, blur=blur)
    if tracking:
        widths = f.getWidths(f.textToGlyphs(s))
        total = sum(widths) + tracking * (len(s) - 1)
        x0 = x - (total / 2 if align == "center" else total if align == "right" else 0)
        for ch, wdt in zip(s, widths):
            c.drawString(ch, x0, y, f, p)
            x0 += wdt + tracking
        return
    if align == "center":
        x -= f.measureText(s) / 2
    elif align == "right":
        x -= f.measureText(s)
    c.drawString(s, x, y, f, p)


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


def chip(c, cx, cy, label, size=20, a=1.0, fill=SURF_2, ink=TEXT, outline=HAIR, mono=False, wght=600):
    """A small rounded label chip (file-type chips, sizes, badges). Returns its rect."""
    name = MONO if mono else SANS
    tw_ = tw(name, size, label, wght)
    w, h = tw_ + size * 1.1, size * 1.75
    rr = rrect(cx - w / 2, cy - h / 2, w, h, h * 0.28)
    if a > 0.002:
        c.drawRRect(rr, paint(fill, a))
        if outline:
            c.drawRRect(rr, paint(outline, a, stroke=1.2))
        text(c, label, cx, cy + cap_height(name, size, wght) / 2, name, size, ink, a, align="center", wght=wght)
    return sk.Rect.MakeXYWH(cx - w / 2, cy - h / 2, w, h)


# ---------------------------------------------------------------- the ground
_LAT = 96.0              # lattice pitch (px): faint rounded squares, the logo's grid at room scale


def background(c, f, a=1.0, lift=0.0):
    """Warm ink plus a faint lattice of rounded squares and a soft warm pool of light at the centre.
    lift (0..1) brightens the lattice (use it for energy: the wall, the rush)."""
    c.drawColor(col(INK))
    pool = sk.Paint(AntiAlias=True)
    pool.setShader(sk.GradientShader.MakeRadial(
        sk.Point(W / 2, H * 0.55), W * 0.62, [col("2A2620", 0.55 * a), col(INK, 0.0)]))
    c.drawRect(sk.Rect.MakeWH(W, H), pool)
    la = (0.035 + 0.05 * lift) * a
    if la > 0.003:
        p = paint("FFFFFF", la, stroke=1.0)
        s = _LAT * 0.62
        ox, oy = (W % _LAT) / 2, (H % _LAT) / 2
        for i in range(int(W // _LAT) + 1):
            for j in range(int(H // _LAT) + 1):
                x, y = ox + i * _LAT + (_LAT - s) / 2, oy + j * _LAT + (_LAT - s) / 2
                c.drawRRect(rrect(x, y, s, s, s * TILE_R), p)


# ---------------------------------------------------------------- the mark (the site's SVG, viewBox 24)
def logo_rects(cx, cy, size):
    """The logo's geometry at `size` px (the 24-unit viewBox scaled). Returns
    (outer_rect, outer_radius, [(rect, radius, colour) x4 in TL, TR, BL, BR order])."""
    u = size / 24.0
    x0, y0 = cx - size / 2, cy - size / 2
    outer = sk.Rect.MakeXYWH(x0 + 1 * u, y0 + 1 * u, 22 * u, 22 * u)
    tiles = []
    for (tx, ty), colr in zip([(3, 3), (13, 3), (3, 13), (13, 13)], LOGO):
        tiles.append((sk.Rect.MakeXYWH(x0 + tx * u, y0 + ty * u, 8 * u, 8 * u), 1 * u, colr))
    return outer, 3 * u, tiles


def draw_logo(c, cx, cy, size, a=1.0, sq=(0.0, 0.0, 0.0, 0.0), outer_a=1.0, jelly=0.0):
    """The Jellykit mark: #111 rounded square with four coloured tiles. At rest (sq all 0, jelly 0)
    it is the exact site geometry. sq: per-tile signed squash; jelly (0..1) blends the tiles toward
    the film's jelly material (rounder corners + gloss); 0 = flat brand art. Keep jelly=0 on the final rest."""
    outer, orad, tiles = logo_rects(cx, cy, size)
    if outer_a > 0:
        c.drawRRect(sk.RRect.MakeRectXY(outer, orad, orad), paint(TILE_INK, a * outer_a))
        c.drawRRect(sk.RRect.MakeRectXY(outer, orad, orad), paint("FFFFFF", 0.07 * a * outer_a, stroke=1.2))
    for (r, rad, colr), s in zip(tiles, sq):
        if jelly > 0.001 or abs(s) > 1e-4:
            tile(c, r.centerX(), r.centerY(), r.width(), colr, a, sq=s, gloss=jelly, shadow=0.0)
        else:
            c.drawRRect(sk.RRect.MakeRectXY(r, rad, rad), paint(colr, a))


WORD_WGHT = 900
WORD_TRACK = -0.03       # em (site: -0.04 em at 17 px; opened slightly for display size)


def wordmark(c, x, y, size, a=1.0, color=TEXT, align="left"):
    """'JELLYKIT' as the site sets it: Inter Black, uppercase, tight tracking. y is the baseline."""
    text(c, "JELLYKIT", x, y, SANS, size, color, a, align=align, wght=WORD_WGHT, tracking=WORD_TRACK * size)


def wordmark_width(size):
    return tw(SANS, size, "JELLYKIT", WORD_WGHT, WORD_TRACK * size)


# ---------------------------------------------------------------- the one place to read
HEAD_Y = 168             # optical centre (by cap height) of the headline
HEAD_SIZE = 78
HEAD_WGHT = 680          # the site sets headings at 800 with tight tracking; lighter here for a calmer read
HEAD_TRACK = -0.025      # em
HL_PAD = 0.14            # em: the mustard highlight's side padding (also added as extra advance around it)

# (in, out, text). Words wrapped in *...* sit on the mustard highlight (the site's "browser." treatment).
# Clauses (CLAUSES) rack in at their own frames inside a line whose full width is reserved from `in`.
LINES = [
    (8, 118, "Drop anything."),
    (120, 178, "Compress it."),
    (180, 238, "Merge it."),
    (240, 298, "Clean it."),
    (300, 358, "Sign it."),
    # f360-480: one verb per half beat, swapped in place (see VERBS)
    (480, 660, "552 free tools."),
    (660, 840, "All in your *browser.*"),
    (840, 958, "No sign-up. No install."),
    (962, 1110, "Your files never leave this device."),
    (1110, 1230, "Works offline, too."),
    (1230, 1410, "4,000,000+ people use it."),
]
CLAUSES = {
    "No sign-up. No install.": [(840, "No sign-up. "), (900, "No install.")],
}
VERBS_AT = 360
VERBS = ["Convert.", "Resize.", "Crop.", "Redact.", "Format.", "Trim.", "Protect.", "Watermark."]
VERB_F = 15              # frames per verb (half a beat)


def _segments(s):
    """Split a line into (text, highlighted) runs on *...*."""
    out, hl = [], False
    for i, part in enumerate(s.split("*")):
        if part:
            out.append((part, hl))
        hl = not hl
    return out


def plain(s):
    return s.replace("*", "")


def line_width(s, size=HEAD_SIZE):
    n_hl = sum(1 for _, hl in _segments(s) if hl)
    return tw(SANS, size, plain(s), HEAD_WGHT, HEAD_TRACK * size) + n_hl * 2 * HL_PAD * size


def set_line(c, s, cx, cy, size=HEAD_SIZE, a=1.0, color=TEXT, hl_p=1.0, rise=0.0, blur=0.0, upto=None):
    """Set a line centred at cx with its cap-height centre at cy. *...* runs get the mustard highlight
    (grows in with hl_p 0..1, ink flips to TILE_INK on it). upto: only draw the first n characters
    of the plain text (reserved width stays). Returns the line's left x and width."""
    track = HEAD_TRACK * size
    total = line_width(s, size)
    x = cx - total / 2
    base = cy + cap_height(SANS, size, HEAD_WGHT) / 2 + rise
    drawn = 0
    for part, hl in _segments(s):
        pw = tw(SANS, size, part, HEAD_WGHT, track)
        n = len(part) if upto is None else max(0, min(len(part), upto - drawn))
        pad_x, pad_y = HL_PAD * size, 0.16 * size
        if hl:
            x += pad_x
        if hl and hl_p > 0.001 and a > 0.002:
            ch = cap_height(SANS, size, HEAD_WGHT)
            rect = sk.Rect.MakeLTRB(x - pad_x, base - ch - pad_y, x - pad_x + (pw + 2 * pad_x) * hl_p, base + pad_y * 1.35)
            c.drawRRect(sk.RRect.MakeRectXY(rect, 0.11 * size, 0.11 * size), paint(MUSTARD, a))
        ink = TILE_INK if (hl and hl_p > 0.6) else color
        if n:
            text(c, part[:n], x, base, SANS, size, ink, a, wght=HEAD_WGHT, blur=blur, tracking=track)
        drawn += len(part)
        x += pw + track + (pad_x if hl else 0)
    return cx - total / 2, total


def headline(c, f, a=1.0):
    """Draw whichever LINES entry (or verb flash) is live: the film's one place to read.
    Entrance: a jelly drop of the line, 10 px over 9 frames with a small squash on landing and blur 5->0.
    Exit: 6-frame fade. Clauses rack in at their own frames inside a reserved full-width line."""
    cy = HEAD_Y
    if VERBS_AT <= f < VERBS_AT + VERB_F * len(VERBS):
        i = int((f - VERBS_AT) // VERB_F)
        on = VERBS_AT + i * VERB_F
        q = arrive(f, on, on + 4, 2)
        set_line(c, VERBS[i], W / 2, cy, a=a * q, rise=-8 * (1 - q), blur=3 * (1 - q))
        return
    for fin, fout, s in LINES:
        if not fin <= f < fout:
            continue
        out = 1 - smooth(f, fout - 6, fout)
        parts = CLAUSES.get(s)
        if not parts:
            q = arrive(f, fin, fin + 9, 3)
            hl = arrive(f, fin + 10, fin + 22, 3)
            set_line(c, s, W / 2, cy, a=a * q * out, rise=-10 * (1 - q), blur=5 * (1 - q), hl_p=hl)
            return
        total = line_width(s)
        x = W / 2 - total / 2
        base = cy + cap_height(SANS, HEAD_SIZE, HEAD_WGHT) / 2
        track = HEAD_TRACK * HEAD_SIZE
        for on, part in parts:
            pw = tw(SANS, HEAD_SIZE, part, HEAD_WGHT, track)
            if f >= on:
                q = arrive(f, on, on + 9, 3)
                text(c, part, x, base - 10 * (1 - q), SANS, HEAD_SIZE, TEXT, a * q * out, wght=HEAD_WGHT,
                     blur=5 * (1 - q), tracking=track)
            x += pw + track
        return


def line_at(f):
    """The text of the live headline at f (or None)."""
    if VERBS_AT <= f < VERBS_AT + VERB_F * len(VERBS):
        return VERBS[int((f - VERBS_AT) // VERB_F)]
    for fin, fout, s in LINES:
        if fin <= f < fout:
            return plain(s)
    return None


# ---------------------------------------------------------------- stage geometry
STAGE = sk.Rect.MakeLTRB(260, 260, 1660, 960)   # where the action lives, under the headline
STAGE_C = (960, 610)

# The universal drop tile (the site's "Drop anything" card as a jelly tile). OPEN owns it.
DROP_TILE = (960, 640, 300)                      # cx, cy, size


def vignette(c, a=0.30):
    p = sk.Paint(AntiAlias=True)
    p.setShader(sk.GradientShader.MakeRadial(sk.Point(W / 2, H / 2), W * 0.72,
                                            [col("000000", 0.0), col("000000", 0.0), col("000000", a)],
                                            [0.0, 0.55, 1.0]))
    c.drawRect(sk.Rect.MakeWH(W, H), p)


@lru_cache(maxsize=8)
def _grain_tile(k):
    g = np.random.default_rng(1000 + k).integers(0, 256, (256, 256), dtype=np.uint8)
    rgba = np.dstack([g, g, g, np.full_like(g, 255)])
    return sk.Image.fromarray(rgba, colorType=sk.kRGBA_8888_ColorType).makeShader(
        sk.TileMode.kRepeat, sk.TileMode.kRepeat)


def grain(c, f, a=0.025):
    p = sk.Paint()
    p.setShader(_grain_tile(int(f) % 8))
    p.setAlphaf(a)
    p.setBlendMode(sk.BlendMode.kOverlay)
    c.drawRect(sk.Rect.MakeWH(W, H), p)


def finish(c, f):
    """Shared top layers every section calls last."""
    vignette(c)
    grain(c, f)


# ---------------------------------------------------------------- the browser window (WALL builds it, LOCAL inherits it)
BROWSER = sk.Rect.MakeLTRB(330, 272, 1590, 952)   # the resting window at the WALL -> LOCAL handoff (f960)
BAR_H = 58                                         # chrome height
LOCAL_GREEN = "8FD0AA"                             # the site's "Local" status pill


def lerp_rect(a, b, p):
    return sk.Rect.MakeLTRB(lerp(a.left(), b.left(), p), lerp(a.top(), b.top(), p),
                            lerp(a.right(), b.right(), p), lerp(a.bottom(), b.bottom(), p))


def browser(c, rect=BROWSER, a=1.0, url="jellykit.site", wifi=1.0, local=1.0, bulge=(0.0, 0.0, 0.0, 0.0)):
    """A minimal browser window in the film's material: SURF body, hairline, chrome bar with three
    muted dots, a 'Jellykit' tab with the mark, the URL pill, a wifi glyph (wifi 1 = on, 0 = off, the
    glyph crossfades) and the green 'Local' pill (local = its alpha).
    bulge = (left, top, right, bottom) px: the frame's sides can stretch like a membrane (LOCAL's bounce).
    Returns the content rect (below the chrome). Draw content clipped to it, then call browser_frame()
    again only if you need the hairline on top."""
    if a <= 0.002:
        return sk.Rect.MakeLTRB(rect.left(), rect.top() + BAR_H, rect.right(), rect.bottom())
    x0, y0, x1, y1 = rect.left(), rect.top(), rect.right(), rect.bottom()
    r = 18.0
    path = _membrane(x0, y0, x1, y1, r, bulge)
    c.save()
    c.translate(0, 18)
    c.drawPath(path, paint("000000", 0.55 * a, blur=26))
    c.restore()
    c.drawPath(path, paint(SURF, a))
    c.save()
    c.clipPath(path, doAntiAlias=True)
    c.drawRect(sk.Rect.MakeLTRB(x0 - 40, y0 - 40, x1 + 40, y0 + BAR_H), paint(INK_2, a))
    c.drawLine(x0, y0 + BAR_H, x1, y0 + BAR_H, paint(HAIR, a, stroke=1.2))
    c.restore()
    c.drawPath(path, paint("FFFFFF", 0.08 * a, stroke=1.4))
    cy = y0 + BAR_H / 2
    for i, h_ in enumerate(["5A554D", "5A554D", "5A554D"]):
        c.drawCircle(x0 + 26 + i * 20, cy, 6.5, paint(h_, a))
    # tab
    tx = x0 + 102
    tab = rrect(tx, y0 + 10, 196, BAR_H - 20, 10)
    c.drawRRect(tab, paint(SURF, a))
    draw_logo(c, tx + 22, cy, 22, a)
    text(c, "Jellykit", tx + 42, cy + 6.5, SANS, 18, TEXT, a, wght=600)
    # url pill
    ux0, ux1 = tx + 216, x1 - 220
    c.drawRRect(rrect(ux0, y0 + 11, ux1 - ux0, BAR_H - 22, (BAR_H - 22) / 2), paint(SURF_2, a))
    draw_icon(c, "lock", ux0 + 22, cy, 15, TEXT_3, a)
    text(c, url, ux0 + 38, cy + 6.5, SANS, 18, TEXT_2, a, wght=500)
    # wifi + Local pill
    wx = x1 - 186
    if wifi > 0.002:
        draw_icon(c, "wifi", wx, cy, 20, TEXT_2, a * wifi)
    if wifi < 0.998:
        draw_icon(c, "wifi-off", wx, cy, 20, CORAL, a * (1 - wifi))
    if local > 0.002:
        lp = rrect(x1 - 152, y0 + 13, 128, BAR_H - 26, 8)
        c.drawRRect(lp, paint(LOCAL_GREEN, a * local))
        c.drawCircle(x1 - 132, cy, 5, paint("FFFFFF", 0.0))
        c.drawCircle(x1 - 132, cy, 5.5, paint(TILE_INK, a * local, stroke=1.6))
        text(c, "Local", x1 - 116, cy + 6.5, SANS, 18, TILE_INK, a * local, wght=600)
    return sk.Rect.MakeLTRB(x0, y0 + BAR_H, x1, y1)


def _membrane(x0, y0, x1, y1, r, bulge):
    bl, bt, br, bb = bulge
    w, h = x1 - x0, y1 - y0
    k = 0.5523 * r
    p = sk.Path()
    p.moveTo(x0 + r, y0)
    p.cubicTo(x0 + r + (w - 2 * r) / 3, y0 - bt * 4 / 3, x1 - r - (w - 2 * r) / 3, y0 - bt * 4 / 3, x1 - r, y0)
    p.cubicTo(x1 - r + k, y0, x1, y0 + r - k, x1, y0 + r)
    p.cubicTo(x1 + br * 4 / 3, y0 + r + (h - 2 * r) / 3, x1 + br * 4 / 3, y1 - r - (h - 2 * r) / 3, x1, y1 - r)
    p.cubicTo(x1, y1 - r + k, x1 - r + k, y1, x1 - r, y1)
    p.cubicTo(x1 - r - (w - 2 * r) / 3, y1 + bb * 4 / 3, x0 + r + (w - 2 * r) / 3, y1 + bb * 4 / 3, x0 + r, y1)
    p.cubicTo(x0 + r - k, y1, x0, y1 - r + k, x0, y1 - r)
    p.cubicTo(x0 - bl * 4 / 3, y1 - r - (h - 2 * r) / 3, x0 - bl * 4 / 3, y0 + r + (h - 2 * r) / 3, x0, y0 + r)
    p.cubicTo(x0, y0 + r - k, x0 + r - k, y0, x0 + r, y0)
    p.close()
    return p


def membrane_path(rect, r=18.0, bulge=(0.0, 0.0, 0.0, 0.0)):
    """The browser window's outline (with bulges) for clipping content."""
    return _membrane(rect.left(), rect.top(), rect.right(), rect.bottom(), r, bulge)


# ---------------------------------------------------------------- handoff poses
OPEN_LAST = (960, 620, 200)      # f479: ONE SUN tile, icon 'plus', no label, at rest (sq 0). WALL divides it at f480.
LOGO_END = (960, 452, 260)       # the logo at the drop: draw_logo(c, *LOGO_END). LOCAL's last frame (f1559) shows the
                                 # four tiles at exactly logo_rects(*LOGO_END) tile rects, jelly material, no outer square.


HANDOFF_FILE = (960, 641, 150)   # WALL f959 -> LOCAL f960: the one file tile in the browser's content area


def handoff_file(c, a=1.0, sq=0.0, cx=None, cy=None, size=None):
    """The file tile that crosses WALL -> LOCAL (CORAL, icon 'image', label 'photo.jpg')."""
    x, y, s = HANDOFF_FILE
    return tile(c, cx if cx is not None else x, cy if cy is not None else y, size or s, CORAL, a, sq=sq,
                icon="image", label="photo.jpg")
