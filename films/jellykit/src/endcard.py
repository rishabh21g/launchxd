"""End card, f1560-1800 (bars 14-15): the drop, the lockup, the line, the URL, a still tail.

f1560      THE DROP. The #111 mould snaps in behind the four jelly tiles (it lands a touch large and
           clamps down in 6 f), the tiles spring out of the inhale (spread 1.05, damped) and each one
           squashes on its own hit: TL f1560, TR f1562, BR f1564, BL f1566. A short soft bloom in the
           tiles' own colours, and a ring of light rides out through the floor's lattice.
f1576-1616 the jelly material melts into flat brand art: corner radius 22 % -> the SVG's 1/8, gloss
           and rim fade, every squash gates to exactly 0.
f1582-1614 the mark shrinks 260 -> MARK px and slides left to its lockup place while JELLYKIT slides
           out from behind its right edge under a mask (f1588-1620).
f1614      "Everything you need." racks in; f1622 "Right in your browser."; the mustard grows
           under "browser." f1632-1646.
f1652      jellykit.site rises in under it.
f1700      locked: every move has finished (the stage is clamped to f1699); only finish() grain runs.
"""
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import W, H, SANS, TEXT, TEXT_2, paint, col, lerp, ph, smooth, arrive, travel

T0 = float(cm.DROP)
T_STILL = 1700.0

# ---------------------------------------------------------------- layout
CX0, CY0, SIZE0 = cm.LOGO_END            # the mark as LOCAL hands it over (260 px at 960, 452)
MARK = 176.0                             # final mark size (viewBox 24 -> visible outer square = 22/24)
WORD_SIZE = 112                          # JELLYKIT: cap height ~81 px (the site's header ratio: cap ~1.4 tiles)
GAP = 46.0                               # visible gap, mark's outer square -> J
LINE = "Everything you need. Right in your *browser.*"
LINE_SIZE = 48
URL = "jellykit.site"
URL_SIZE = 36
URL_WGHT = 600

LOCK_Y = 444.0                           # mark centre = wordmark cap centre (8 px above LOGO_END: group centre y 540)
LINE_Y = 616.0                           # hero line cap centre
URL_Y = 696.0                            # URL cap centre

# ---------------------------------------------------------------- timing
STAGGER = [0.0, 2.0, 6.0, 4.0]           # per-tile hit delay in draw order TL, TR, BL, BR (TL->TR->BR->BL)
T_MELT = (1576.0, 1616.0)
T_MOVE = (1582.0, 1614.0)
T_WORD = (1588.0, 1620.0)
T_LINE1, T_LINE2 = 1614.0, 1622.0
T_HL = (1632.0, 1646.0)
T_URL = 1652.0


@lru_cache(maxsize=None)
def ink_bounds(s, size, wght, tracking=0.0):
    """Exact ink extent (left, top, right, bottom) of a string drawn at x=0 on baseline 0."""
    pad = int(size * 2)
    wdt = int(cm.tw(SANS, size, s, wght) + 2 * pad)
    surf = sk.Surface(wdt, int(size * 3))
    c = surf.getCanvas()
    c.clear(sk.ColorTRANSPARENT)
    cm.text(c, s, pad, size * 2, SANS, size, "FFFFFF", 1.0, wght=wght, tracking=tracking)
    a = surf.makeImageSnapshot().toarray()[:, :, 3]
    ys, xs = np.where(a > 8)
    return xs.min() - pad, ys.min() - size * 2, xs.max() + 1 - pad, ys.max() + 1 - size * 2


@lru_cache(maxsize=1)
def lockup():
    """(mark centre x, wordmark pen x) for the lockup centred by its visible bounds."""
    vis = MARK * 22 / 24
    l, _, r, _ = ink_bounds("JELLYKIT", WORD_SIZE, cm.WORD_WGHT, cm.WORD_TRACK * WORD_SIZE)
    total = vis + GAP + (r - l)
    left = W / 2 - total / 2
    return left + vis / 2, left + vis + GAP - l


# ---------------------------------------------------------------- the mark
def mark_pose(f):
    mx, _ = lockup()
    m = travel(f, *T_MOVE, p=2.6)
    return lerp(CX0, mx, m), lerp(CY0, LOCK_Y, m), lerp(SIZE0, MARK, m)


def settle(f):
    """1 until the melt, then eases to exactly 0: gates every residual wobble."""
    return 1.0 - smooth(f, T_MELT[0] + 10, T_MELT[1])


def jelly_tile(c, cx, cy, s, rad, colr, sq, gl):
    """One logo tile: the film's jelly material (gl 1) melting into the flat SVG square (gl 0, sq 0)."""
    if gl <= 0.001 and abs(sq) < 1e-5:
        c.drawRRect(sk.RRect.MakeRectXY(sk.Rect.MakeXYWH(cx - s / 2, cy - s / 2, s, s), rad, rad), paint(colr))
        return
    sx, sy = cm.squash(sq)
    w, h = s * sx, s * sy
    shape = cm.jelly_path(cx, cy, w, h, rad, max(0.0, sq) * 0.10 * s, max(0.0, -sq) * 0.06 * s)
    c.drawPath(shape, paint(colr))
    if gl > 0.001:
        c.save()
        c.clipPath(shape, doAntiAlias=True)
        rim = sk.Paint(AntiAlias=True)
        rim.setShader(sk.GradientShader.MakeLinear(
            [sk.Point(cx, cy - h / 2), sk.Point(cx, cy + h / 2)],
            [col("000000", 0.0), col("000000", 0.0), col("000000", 0.22 * gl)], [0.0, 0.55, 1.0]))
        c.drawPath(shape, rim)
        c.drawOval(sk.Rect.MakeXYWH(cx - w * 0.40, cy - h * 0.44, w * 0.52, h * 0.30),
                   paint("FFFFFF", 0.30 * gl, blur=0.07 * s))
        c.restore()
        c.save()
        c.clipRect(sk.Rect.MakeLTRB(cx - w, cy - h / 2 - 2, cx + w, cy - h / 2 + rad * 0.9))
        c.drawPath(shape, paint("FFFFFF", 0.18 * gl, stroke=max(1.0, s * 0.012)))
        c.restore()


def draw_mark(c, f, cx, cy, size):
    jel = 1.0 - smooth(f, *T_MELT)
    g = settle(f)
    u = size / 24.0
    # the mould: there on the hit, a touch large, clamps down onto the tiles in 6 f
    mo = 1.0 + 0.07 * (1 - arrive(f, T0, T0 + 6, 2.5)) + cm.wobble(f, T0 + 6, 0.012, 3.0, 7.0) * g
    ow = 22 * u * mo
    orr = sk.RRect.MakeRectXY(sk.Rect.MakeXYWH(cx - ow / 2, cy - ow / 2, ow, ow), 3 * u * mo, 3 * u * mo)
    c.drawRRect(orr, paint(cm.TILE_INK))
    c.drawRRect(orr, paint("FFFFFF", 0.07, stroke=1.2))
    # the tiles spring out of the inhale (spread), each squashes on its own staggered hit
    spread = 1.0 + cm.wobble(f, T0, 0.05, 2.6, 6.0) * g
    _, _, tiles = cm.logo_rects(cx, cy, size)
    for (r, rad, colr), dt in zip(tiles, STAGGER):
        tx = cx + (r.centerX() - cx) * spread
        ty = cy + (r.centerY() - cy) * spread
        sq = cm.wobble(f, T0 + dt, 0.20, 2.8, 5.0) * g
        jelly_tile(c, tx, ty, r.width(), lerp(rad, cm.TILE_R * r.width(), jel), colr, sq, jel)


def bloom(c, f, cx, cy, size):
    """A short soft bloom on the hit: each tile glows in its own colour, plus a warm wash."""
    a = 1.0 - arrive(f, T0, T0 + 26, 2.2)
    if a <= 0.004 or f < T0:
        return
    _, _, tiles = cm.logo_rects(cx, cy, size)
    k = arrive(f, T0, T0 + 26, 3)
    for r, _, colr in tiles:
        cm.glow(c, r.makeOutset(6 + 30 * k, 6 + 30 * k), colr, 0.55 * a, 26 + 40 * k)
    rad = size * lerp(0.8, 2.4, k)
    sh = sk.GradientShader.MakeRadial((cx, cy), rad, [col("FFF1D0", 0.22 * a), col("FFF1D0", 0.0)])
    p = sk.Paint(Shader=sh, AntiAlias=True)
    p.setBlendMode(sk.BlendMode.kPlus)
    c.drawCircle(cx, cy, rad, p)


# the floor's lattice (same grid as cm.background) for the ring of light on the hit
_LAT = cm._LAT
_S = _LAT * 0.62
_GX, _GY = np.meshgrid((W % _LAT) / 2 + _LAT / 2 + _LAT * np.arange(int(W // _LAT) + 1),
                       (H % _LAT) / 2 + _LAT / 2 + _LAT * np.arange(int(H // _LAT) + 1))
_GX, _GY = _GX.ravel(), _GY.ravel()
_GD = np.hypot(_GX - CX0, _GY - CY0)


def ripple(c, f):
    p = ph(f, T0, T0 + 40)
    if p <= 0 or p >= 1:
        return
    r = 110 + 1350 * (1 - (1 - p) ** 2.2)
    wid = 70 + 90 * p
    amp = 0.16 * (1 - p) ** 1.3
    for j in np.nonzero(np.abs(_GD - r) < wid)[0]:
        k = 1 - abs(_GD[j] - r) / wid
        s = _S * (1 + 0.10 * k)
        x, y = float(_GX[j]), float(_GY[j])
        c.drawRRect(cm.rrect(x - s / 2, y - s / 2, s, s, s * cm.TILE_R), paint("FFFFFF", amp * k * k, stroke=1.4))


# ---------------------------------------------------------------- type
def wordmark(c, f, cx, size):
    if f < T_WORD[0]:
        return
    _, tx = lockup()
    k = arrive(f, *T_WORD, 4)
    a = smooth(f, T_WORD[0], T_WORD[0] + 10)
    edge = cx + size * 11 / 24 + 4                  # the mould's right edge: JELLYKIT slides out from behind it
    c.save()
    c.clipRect(sk.Rect.MakeLTRB(edge, 0, W, H))
    y = LOCK_Y + cm.cap_height(SANS, WORD_SIZE, cm.WORD_WGHT) / 2
    l, _, r, _ = ink_bounds("JELLYKIT", WORD_SIZE, cm.WORD_WGHT, cm.WORD_TRACK * WORD_SIZE)
    hidden = (edge - r) - tx                        # pen offset that tucks the whole word behind the mark
    cm.wordmark(c, tx + min(0.0, hidden) * (1 - k), y, WORD_SIZE, a)
    c.restore()


def hero_line(c, f):
    if f < T_LINE1:
        return
    left = W / 2 - cm.line_width(LINE, LINE_SIZE) / 2
    split = left + cm.tw(SANS, LINE_SIZE, "Everything you need. ", cm.HEAD_WGHT, cm.HEAD_TRACK * LINE_SIZE)
    hl = arrive(f, *T_HL, 3)
    for t, x0, x1 in ((T_LINE1, 0, split), (T_LINE2, split, W)):
        if f < t:
            continue
        q = arrive(f, t, t + 12, 3)
        c.save()
        c.clipRect(sk.Rect.MakeLTRB(x0, 0, x1, H))
        cm.set_line(c, LINE, W / 2, LINE_Y, LINE_SIZE, a=q, hl_p=hl, rise=12 * (1 - q), blur=4 * (1 - q))
        c.restore()


def url(c, f):
    if f < T_URL:
        return
    q = arrive(f, T_URL, T_URL + 14, 3)
    a = smooth(f, T_URL, T_URL + 10)
    y = URL_Y + cm.cap_height(SANS, URL_SIZE, URL_WGHT) / 2 + 10 * (1 - q)
    cm.text(c, URL, W / 2, y, SANS, URL_SIZE, TEXT_2, a, align="center", wght=URL_WGHT)


# ---------------------------------------------------------------- frame
def draw(c, f):
    ff = min(max(f, T0), T_STILL - 1.0)            # the stage is locked from f1700 (whole shutter)
    cm.background(c, ff, lift=0.9 * (1 - arrive(ff, T0, T0 + 30, 2.0)))
    ripple(c, ff)
    cx, cy, size = mark_pose(ff)
    bloom(c, ff, cx, cy, size)
    draw_mark(c, ff, cx, cy, size)
    wordmark(c, ff, cx, size)
    hero_line(c, ff)
    url(c, ff)
    cm.finish(c, f)


FAST = [(1560, 1572), (1586, 1612)]
SOUND_CUES = [
    (1560.0, "impact", "THE DROP: the mould snaps in, the four tiles slam into it"),
    (1560.0, "bloom", "short soft bloom in the tiles' colours + a ring of light through the lattice"),
    (1562.0, "wobble", "the tiles squash TL f1560, TR f1562, BR f1564, BL f1566 and wobble back",
     {"db": -4}),
    (1597.0, "swipe", "the mark slides left to the lockup (peak speed ~f1598); JELLYKIT slides out"),
    (1614.0, "type", "'Everything you need.' racks in", {"db": -6, "pan": -0.3}),
    (1622.0, "type", "'Right in your browser.' racks in", {"db": -6, "pan": 0.3}),
    (1636.0, "bloom", "the mustard highlight grows under 'browser.'", {"db": -8}),
    (1652.0, "type", "jellykit.site", {"db": -8}),
]
