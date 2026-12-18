"""WALL, f480-960 (bars 5-8): one tile divides into 552 tools, sorts, pours into the browser, refuses
a sign-up and an installer, and hands LOCAL one file.

f480      inherits ONE SUN tile at OPEN_LAST (960, 620, 200), icon 'plus', at rest.
f480-510  the first division: the tile breathes, stretches, pinches a waist, a neck thins and snaps (f510);
          two daughters spring apart and wobble, taking category pastels.
f510-578  nine more generations on an accelerating grid: half beats (525, 540), quarter beats
          (547.5, 555, 562.5), eighths (566.25 ... 577.5). The tree is a recursive bisection of a
          24 x 23 grid, so the last generation lands exactly 552 tiles. A mono counter under the wall
          shows the number of tiles on screen at every frame (1 -> 552).
f598-660  sort: every tile (same identity) flies to its category's bar; bars start 2.5 f apart,
          moves are 18-28 f with stretch along the velocity; names + the site's counts appear under
          each bar as it lands.
f658-680  "All in your browser.": the browser window closes in around the chart like a membrane
          (fades in from 230 px outside, ripples on arrival) and rests at BROWSER.
f674-742  the bars drain from the top: tiles arc into the 12 quick-action cards (real tool names),
          whose icon tiles inflate as they absorb them and land with a wobble (f729-741); names rack in.
          The grid ripples on the beats f780 / f810.
f834-885  a cream "Sign up" modal (email, password, Create account) slides in from the right, dents
          the window's membrane at f849 and pops into droplets at f856; the window springs back.
f895-940  an installer tile (download icon, Setup.dmg, progress bar) does the same from the left,
          dents f908, pops f914; the quick-action cards clear in a ripple away from the pop (f914-928).
f922-946  photo.jpg drops in from under the chrome, lands at f931 with a wobble, exactly at rest f946.
f959      exactly browser(c, BROWSER, wifi=1, local=1) + handoff_file(c) in its content area.
"""
import bisect
import math
from functools import lru_cache

import skia as sk

import common as cm
from common import (W, H, CATS, SUN, BLUE, TEXT, TEXT_2, TEXT_3, SURF, SURF_2, HAIR, TILE_INK, INK,
                    SANS, MONO, paint, col, text, rrect, ph, smooth, arrive, lerp, mixhex, hash01, tw,
                    cap_height, wobble, squash)

T0, T1 = cm.WALL

# ================================================================ the wall grid (24 x 23 = 552)
COLS, ROWS = 24, 23
P = 27.0                         # wall pitch
TS = 22.0                        # wall tile size
GCX, GCY = 960.0, 596.0
GX0, GY0 = GCX - COLS * P / 2, GCY - ROWS * P / 2
N = COLS * ROWS                  # 552


def slot_xy(s):
    i, j = s % COLS, s // COLS
    return GX0 + (i + 0.5) * P, GY0 + (j + 0.5) * P


def _cat_counts():
    tot = sum(n for _, _, n, _ in CATS)
    raw = [n * N / tot for _, _, n, _ in CATS]
    fl = [max(1, int(r)) for r in raw]
    order = sorted(range(len(CATS)), key=lambda k: -(raw[k] - int(raw[k])))
    for k in order[:N - sum(fl)]:
        fl[k] += 1
    return fl


CAT_N = _cat_counts()            # tiles per category on screen (proportional to the site's counts)


def _assign():
    cats = [k for k, n in enumerate(CAT_N) for _ in range(n)]
    r = cm.rng(17)
    r.shuffle(cats)
    return cats


SLOT_CAT = _assign()             # slot -> category index (a shuffled mosaic)

# ================================================================ the division tree
SNAP = {1: 510.0, 2: 525.0, 3: 540.0, 4: 547.5, 5: 555.0, 6: 562.5,
        7: 566.25, 8: 570.0, 9: 573.75, 10: 577.5}
PINCH = {1: 24.0, 2: 11.0, 3: 11.0, 4: 6.0, 5: 6.0, 6: 6.0, 7: 3.2, 8: 3.2, 9: 3.2, 10: 3.2}
SPRING_D = {1: 30.0, 2: 24.0, 3: 22.0, 4: 18.0, 5: 18.0, 6: 16.0, 7: 14.0, 8: 14.0, 9: 14.0, 10: 14.0}
TINT = [0.0, 0.45, 0.75, 0.92, 1.0]
ROOT_XY = (cm.OPEN_LAST[0], cm.OPEN_LAST[1])
ROOT_S = cm.OPEN_LAST[2]


def base_size(g):
    return ROOT_S * (TS / ROOT_S) ** (g / 10.0)


class Node:
    __slots__ = ("id", "depth", "reg", "parent", "kids", "axis", "T", "s", "cat", "slot", "start", "color")


NODES = []


def _build(reg, depth, parent):
    n = Node()
    n.id, n.depth, n.reg, n.parent, n.kids = len(NODES), depth, reg, parent, []
    NODES.append(n)
    x0, x1, y0, y1 = reg
    n.T = (GX0 + (x0 + x1) / 2 * P, GY0 + (y0 + y1) / 2 * P)
    if depth == 0:
        n.s = ROOT_S
    else:
        n.s = min(base_size(depth), (TS / P) * P * min(x1 - x0, y1 - y0))
    cx, cy = (x0 + x1 - 1) // 2, (y0 + y1 - 1) // 2
    rep = cy * COLS + cx
    n.cat = SLOT_CAT[rep]
    n.slot = rep if (x1 - x0) * (y1 - y0) == 1 else None
    n.axis = None
    if n.slot is None:
        if x1 - x0 >= y1 - y0:
            m = x0 + (x1 - x0 + 1) // 2
            n.axis = 0
            n.kids = [_build((x0, m, y0, y1), depth + 1, n), _build((m, x1, y0, y1), depth + 1, n)]
        else:
            m = y0 + (y1 - y0 + 1) // 2
            n.axis = 1
            n.kids = [_build((x0, x1, y0, m), depth + 1, n), _build((x0, x1, m, y1), depth + 1, n)]
    return n


ROOT = _build((0, COLS, 0, ROWS), 0, None)
LEAVES = sorted((n for n in NODES if n.slot is not None), key=lambda n: n.slot)
assert len(LEAVES) == N
MAXD = max(n.depth for n in NODES)
assert MAXD == 10


def node_color(n):
    t = TINT[min(n.depth, len(TINT) - 1)]
    return mixhex(SUN, CATS[n.cat][1], t)


for _n in NODES:
    _n.color = node_color(_n)


def jspring(x, freq=2.0, damp=4.6):
    """0 -> 1 with one soft overshoot, landing exactly on 1 at x = 1."""
    if x <= 0:
        return 0.0
    if x >= 1:
        return 1.0
    return 1 - math.exp(-damp * x) * math.cos(freq * math.pi * x) * (1 - x ** 4)


def split_sep(n):
    """Distance between the two lobes' centres at the moment the neck snaps."""
    a, b = n.kids
    return 1.38 * (a.s + b.s) / 2


def pos(n, f):
    if n.depth == 0:
        return ROOT_XY
    b = SNAP[n.depth]
    x = jspring((f - b) / SPRING_D[n.depth])
    return (lerp(n.start[0], n.T[0], x), lerp(n.start[1], n.T[1], x))


def _starts(n):
    for i, k in enumerate(n.kids):
        b = SNAP[k.depth]
        px, py = pos(n, b)
        d = split_sep(n) / 2 * (-1 if i == 0 else 1)
        k.start = (px + d, py) if n.axis == 0 else (px, py + d)
        _starts(k)


ROOT.start = ROOT_XY
_starts(ROOT)


def alive(n, f):
    born = n.depth == 0 or f >= SNAP[n.depth]
    gone = bool(n.kids) and f >= SNAP[n.depth + 1]
    return born and not gone


def count_at(f):
    """Tiles on screen (a pinching cell is still one tile until its neck snaps)."""
    c = 1
    for g in range(1, MAXD + 1):
        if f >= SNAP[g]:
            c += sum(1 for n in NODES if n.depth == g - 1 and n.kids)
    return c


_COUNTS = {g: count_at(SNAP[g]) for g in SNAP}


def visible_count(f):
    c = 1
    for g in range(1, MAXD + 1):
        if f >= SNAP[g]:
            c = _COUNTS[g]
    return c



# ================================================================ icons (a local loader: common._icon_dom lets the
# encoded SVG bytes be freed before Skia parses them, so longer icons such as 'calculator' fail to load)
@lru_cache(maxsize=512)
def _icon_dom(name, hexcol, stroke):
    s = (cm.ICONS / f"{name}.svg").read_text()
    s = s.replace("currentColor", "#" + hexcol).replace('stroke-width="2"', f'stroke-width="{stroke}"')
    data = sk.Data.MakeWithCopy(s.encode())
    d = sk.SVGDOM.MakeFromStream(sk.MemoryStream(data))
    if d is None:
        raise FileNotFoundError(name)
    d.setContainerSize(sk.Size(24, 24))
    return d, data


def icon(c, name, cx, cy, size, color=TILE_INK, a=1.0, stroke=2.0):
    if a <= 0.002 or size < 2:
        return
    d, _ = _icon_dom(name, color, stroke)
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


def jtile(c, cx, cy, size, color, a=1.0, sq=0.0, ico=None, ia=1.0, anchor="center", wh=None, icon_color=TILE_INK):
    """cm.tile with the icon drawn by the local loader (same placement as cm.tile without a label)."""
    r = cm.tile(c, cx, cy, size, color, a, sq=sq, anchor=anchor, wh=wh)
    if ico and ia > 0.002:
        x0, y0, x1, y1 = r
        icon(c, ico, (x0 + x1) / 2, (y0 + y1) / 2, min(x1 - x0, y1 - y0) * 0.42, icon_color, a * ia)
    return r


# ================================================================ cheap small tiles (cached rasters)
Q = 96.0                         # raster tile size
QPAD = 0.3


@lru_cache(maxsize=None)
def tile_img(k):
    n = int(Q * (1 + 2 * QPAD))
    surf = sk.Surface(n, n)
    c = surf.getCanvas()
    c.clear(sk.ColorTRANSPARENT)
    jtile(c, n / 2, n / 2, Q, CATS[k][1], ico=CATS[k][3])
    return surf.makeImageSnapshot().withDefaultMipmaps()


SAMP = sk.SamplingOptions(sk.FilterMode.kLinear, sk.MipmapMode.kLinear)
_IMG_K = 1 + 2 * QPAD
_PAINTS = {}


def _ipaint(a):
    key = round(a * 255)
    p = _PAINTS.get(key)
    if p is None:
        p = sk.Paint(AntiAlias=True)
        p.setAlphaf(key / 255)
        _PAINTS[key] = p
    return p


def small(c, k, cx, cy, s, sq=0.0, a=1.0, rot=0.0):
    """A category tile from the cached raster. sq: signed squash (cm convention). rot: degrees."""
    if a <= 0.004 or s <= 0.5:
        return
    sx, sy = squash(sq)
    w, h = s * _IMG_K * sx, s * _IMG_K * sy
    img = tile_img(k)
    if rot:
        c.save()
        c.translate(cx, cy)
        c.rotate(rot)
        c.drawImageRect(img, sk.Rect.MakeXYWH(-w / 2, -h / 2, w, h), SAMP, _ipaint(a))
        c.restore()
    else:
        c.drawImageRect(img, sk.Rect.MakeXYWH(cx - w / 2, cy - h / 2, w, h), SAMP, _ipaint(a))


# ================================================================ jelly material for merged shapes
def blob(c, shape, lobes, color, a=1.0, shader=None):
    """Fill `shape` (a union path) with the tile material. lobes: [(cx, cy, w, h)] for the glosses."""
    b = shape.getBounds()
    size = max(min(w, h) for _, _, w, h in lobes)
    c.save()
    c.translate(0, 0.05 * size)
    c.drawPath(shape, paint("000000", 0.45 * a, blur=max(2.0, 0.06 * size)))
    c.restore()
    fp = paint(color, a)
    if shader is not None:
        fp.setShader(shader)
    c.drawPath(shape, fp)
    c.save()
    c.clipPath(shape, doAntiAlias=True)
    rim = sk.Paint(AntiAlias=True)
    rim.setShader(sk.GradientShader.MakeLinear(
        [sk.Point(b.centerX(), b.top()), sk.Point(b.centerX(), b.bottom())],
        [col("000000", 0.0), col("000000", 0.0), col("000000", 0.22 * a)], [0.0, 0.55, 1.0]))
    c.drawRect(b, rim)
    for cx, cy, w, h in lobes:
        c.drawOval(sk.Rect.MakeXYWH(cx - w * 0.40, cy - h * 0.44, w * 0.52, h * 0.30),
                   paint("FFFFFF", 0.30 * a, blur=0.07 * min(w, h)))
    c.restore()
    lip = paint("FFFFFF", 0.18 * a, stroke=max(1.0, size * 0.012))
    c.save()
    c.clipRect(sk.Rect.MakeLTRB(b.left() - 4, b.top() - 2, b.right() + 4, b.top() + size * 0.2))
    c.drawPath(shape, lip)
    c.restore()


def neck_path(x0, x1, y, h0, h1, waist):
    """Horizontal bridge between lobe centres x0 < x1 (half-heights h0/h1 at the ends),
    pinched to `waist` (full height) at the middle."""
    p = sk.Path()
    xm = (x0 + x1) / 2
    ty = (4 * (y - waist / 2) - (y - h0) - (y - h1)) / 2
    by = (4 * (y + waist / 2) - (y + h0) - (y + h1)) / 2
    p.moveTo(x0, y - h0)
    p.quadTo(xm, ty, x1, y - h1)
    p.lineTo(x1, y + h1)
    p.quadTo(xm, by, x0, y + h0)
    p.close()
    return p


def _xf(p, axis, cx, cy):
    """Paths are built with the split axis along x around (0, 0); place them."""
    m = sk.Matrix()
    if axis == 1:
        m.setAll(0, 1, cx, 1, 0, cy, 0, 0, 1)    # swap x/y (mirror) then translate
    else:
        m.setTranslate(cx, cy)
    q = sk.Path(p)
    q.transform(m)
    return q


def draw_pinch(c, n, f):
    """A cell dividing. The body stretches along the split axis, its corners round off, a waist pinches
    in and holds as a gooey neck, the neck thins to a thread and snaps at SNAP[d+1]."""
    g = n.depth + 1
    t_snap = SNAP[g]
    t = ph(f, t_snap - PINCH[g], t_snap)
    a_, b_ = n.kids
    cx, cy = pos(n, f)
    e = smooth(t, 0.0, 1.0)
    sep = split_sep(n)
    # separation: pulls out to a peanut (0..0.45), holds on the neck, then lets go
    d = sep * (0.03 + 0.55 * smooth(t, 0.0, 0.45) + 0.42 * smooth(t, 0.45, 1.0))
    sa, sb = lerp(n.s, a_.s, e), lerp(n.s, b_.s, e)
    # lobes stretch along the axis while the neck holds them back
    st = 0.12 * math.sin(math.pi * min(1.0, t * 1.1))
    la, lb = (sa * (1 + st), sa / (1 + st)), (sb * (1 + st), sb / (1 + st))
    xa, xb = -d / 2, d / 2
    waist = min(la[1], lb[1]) * 0.62 * (1 - smooth(t, 0.3, 1.0)) ** 0.7
    rr = 0.22 + 0.20 * math.sin(math.pi * t)          # rounder while dividing
    ca = mixhex(n.color, a_.color, smooth(t, 0.35, 0.9))
    cb = mixhex(n.color, b_.color, smooth(t, 0.35, 0.9))
    big = max(sa, sb) >= 40 or TINT[min(n.depth, 4)] < 1
    pa = (cx + xa, cy) if n.axis == 0 else (cx, cy + xa)
    pb = (cx + xb, cy) if n.axis == 0 else (cx, cy + xb)
    if big:
        ra = cm.jelly_path(xa, 0, la[0], la[1], rr * sa)
        rb = cm.jelly_path(xb, 0, lb[0], lb[1], rr * sb)
        u = sk.Op(ra, rb, sk.PathOp.kUnion_PathOp)
        if waist > 0.6:
            u = sk.Op(u, neck_path(xa, xb, 0, la[1] * 0.40, lb[1] * 0.40, waist), sk.PathOp.kUnion_PathOp)
        u = _xf(u, n.axis, cx, cy)
        lobes = [_lobe(n.axis, cx, cy, xa, la), _lobe(n.axis, cx, cy, xb, lb)]
        shader = None
        if ca != cb or ca != n.color:
            shader = sk.GradientShader.MakeLinear([sk.Point(*pa), sk.Point(*pb)],
                                                  [col(ca), col(ca), col(cb), col(cb)], [0.0, 0.42, 0.58, 1.0])
        blob(c, u, lobes, ca, shader=shader)
        # icons: the parent's fades as the waist forms, each daughter's racks in on its lobe
        ico = "plus" if n.depth == 0 else CATS[n.cat][3]
        ia = 1 - smooth(t, 0.25, 0.5)
        ib = smooth(t, 0.55, 0.85)
        if ia > 0.002:
            icon(c, ico, cx, cy, n.s * 0.42, TILE_INK, ia)
        for k_, (px, py), (w_, h_) in ((a_, pa, la), (b_, pb, lb)):
            icon(c, CATS[k_.cat][3], px, py, min(w_, h_) * 0.42, TILE_INK, ib)
    else:
        if waist > 0.5:
            nk = _xf(neck_path(xa, xb, 0, sa * 0.3, sb * 0.3, waist), n.axis, cx, cy)
            c.drawPath(nk, paint(CATS[n.cat][1]))
        sq = st if n.axis == 0 else -st
        for k_, (px, py), s_ in ((a_, pa, sa), (b_, pb, sb)):
            small(c, k_.cat, px, py, s_, sq)


def _half(neck, first):
    b = neck.getBounds()
    xm = b.centerX()
    clip = sk.Path()
    if first:
        clip.addRect(sk.Rect.MakeLTRB(b.left() - 1, b.top() - 1, xm + 0.5, b.bottom() + 1))
    else:
        clip.addRect(sk.Rect.MakeLTRB(xm - 0.5, b.top() - 1, b.right() + 1, b.bottom() + 1))
    return sk.Op(neck, clip, sk.PathOp.kIntersect_PathOp)


def _lobe(axis, cx, cy, x, wh):
    w_, h_ = wh
    return (cx + x, cy, w_, h_) if axis == 0 else (cx, cy + x, h_, w_)


def draw_cell(c, n, f):
    x, y = pos(n, f)
    sq = 0.0
    if n.depth > 0:
        amp = 0.20 if n.depth <= 3 else 0.16
        w = wobble(f, SNAP[n.depth], amp, hz=3.4, decay=6.0)
        sq = w if n.parent.axis == 0 else -w
    if n.depth == 0:
        # the breath before the first division (anticipation): a slow inhale, then the stretch
        br = 0.04 * math.sin(math.pi * ph(f, T0, T0 + 12))
        jtile(c, x, y, n.s, SUN, sq=-br, ico="plus")
        return
    if n.s >= 40 or TINT[min(n.depth, 4)] < 1:
        jtile(c, x, y, n.s, n.color, sq=sq, ico=CATS[n.cat][3])
    else:
        small(c, n.cat, x, y, n.s, sq)


def division(c, f):
    order = []
    stack = [ROOT]
    while stack:
        n = stack.pop()
        if alive(n, f):
            order.append(n)
        elif n.kids and f >= SNAP.get(n.depth + 1, 1e9):
            stack.extend(n.kids)
    # big ones last so the smaller daughters never overlap a parent's gloss oddly
    for n in sorted(order, key=lambda n: n.depth, reverse=True):
        if n.kids and f >= SNAP[n.depth + 1] - PINCH[n.depth + 1]:
            draw_pinch(c, n, f)
        else:
            draw_cell(c, n, f)


def counter(c, f):
    a = smooth(f, T0 + 4, T0 + 14) * (1 - smooth(f, 598, 608))
    if a <= 0.002:
        return
    n = visible_count(f)
    s = f"{n}"
    size = 26
    lab = " tools" if n != 1 else " tool "
    w1 = tw(MONO, size, "552", 600)
    w2 = tw(MONO, size, lab, 500)
    x = 960 - (w1 + w2) / 2
    y = 950
    # tabular: the number right-aligned in a 3-digit slot so it does not jitter
    text(c, s, x + w1, y, MONO, size, TEXT, a, align="right", wght=600)
    text(c, lab, x + w1, y, MONO, size, TEXT_3, a, wght=500)


# ================================================================ the sort (bars by category)
SP = 24.0                        # bar pitch
SS = 19.5                        # bar tile size
BAR_ROWS = 18
BASE_Y = 834.0                   # bars' bottom edge
LAB_SIZE = 16
GAP = 14.0


def _bars():
    blocks = []
    for k, (name, _, cnt, _) in enumerate(CATS):
        ncol = max(1, math.ceil(CAT_N[k] / BAR_ROWS))
        lw = max(tw(SANS, LAB_SIZE, name, 600), tw(MONO, LAB_SIZE, str(cnt), 500)) + 6
        blocks.append((ncol, max(ncol * SP, lw)))
    total = sum(w for _, w in blocks) + GAP * (len(blocks) - 1)
    x = 960 - total / 2
    out = []
    for k, (ncol, w) in enumerate(blocks):
        cx = x + w / 2
        slots = []
        for idx in range(CAT_N[k]):
            r, a = divmod(idx, ncol)
            n_in_row = min(ncol, CAT_N[k] - r * ncol)
            # centre a short top row
            ox = (ncol - n_in_row) * SP / 2
            slots.append((cx - ncol * SP / 2 + ox + (a + 0.5) * SP, BASE_Y - (r + 0.5) * SP))
        out.append((cx, w, ncol, slots))
        x += w + GAP
    return out, total


BARS, BARS_W = _bars()


def _sort_map():
    """Leaf slot -> bar position. Tiles keep identity: within a category, the wall's lower tiles go to
    the bar's lower rows, left to right."""
    dest = [None] * N
    for k in range(len(CATS)):
        mine = [s for s in range(N) if SLOT_CAT[s] == k]
        mine.sort(key=lambda s: (-(s // COLS), s % COLS))
        slots = BARS[k][3]
        # bar slots in row-major from the bottom; take rows bottom-up, x left to right
        for s, xy in zip(mine, slots):
            dest[s] = xy
    return dest


SORT_DEST = _sort_map()
SORT_A = 598.0
BAR_STAGGER = 2.5


def _sort_times():
    out = []
    dmax = max(math.dist(slot_xy(s), SORT_DEST[s]) for s in range(N))
    for s in range(N):
        k = SLOT_CAT[s]
        d = math.dist(slot_xy(s), SORT_DEST[s])
        t0 = SORT_A + BAR_STAGGER * k + 4 * hash01(s, 3)
        out.append((t0, t0 + 18 + 10 * d / dmax))
    return out


SORT_T = _sort_times()
BAR_DONE = [max(SORT_T[s][1] for s in range(N) if SLOT_CAT[s] == k) for k in range(len(CATS))]


def sort_state(s, f):
    """(x, y, size, sq, rot) of leaf slot s during and after the sort (before the pour)."""
    t0, t1 = SORT_T[s]
    x0, y0 = slot_xy(s)
    x1, y1 = SORT_DEST[s]
    if f <= t0:
        return x0, y0, TS, 0.0, 0.0
    if f >= t1:
        w = wobble(f, t1, 0.22, hz=3.6, decay=7.0)
        return x1, y1, SS, w, 0.0

    def at(ff):
        u = cm.travel(ff, t0, t1, 2.2)
        # a sideways arc so crossing streams read as a swirl, not a smear
        bend = (hash01(s, 9) - 0.5) * 0.35
        dx, dy = x1 - x0, y1 - y0
        o = math.sin(math.pi * u) * bend
        return x0 + dx * u - dy * o, y0 + dy * u + dx * o, u

    x, y, u = at(f)
    xa, ya, _ = at(f - 0.5)
    xb, yb, _ = at(f + 0.5)
    vx, vy = xb - xa, yb - ya
    v = math.hypot(vx, vy)
    sq = min(0.5, v * 0.012)                 # stretched along the velocity
    rot = math.degrees(math.atan2(vy, vx)) if v > 0.3 else 0.0
    return x, y, lerp(TS, SS, u), sq, rot


def bar_labels(c, f, a=1.0):
    for k, (name, _, cnt, _) in enumerate(CATS):
        q = arrive(f, BAR_DONE[k] - 6, BAR_DONE[k] + 6, 3) * a
        if q <= 0.003:
            continue
        cx = BARS[k][0]
        rise = 8 * (1 - q)
        text(c, name, cx, BASE_Y + 30 + rise, SANS, LAB_SIZE, TEXT_2, q, align="center", wght=600)
        text(c, str(cnt), cx, BASE_Y + 52 + rise, MONO, LAB_SIZE, TEXT_3, q, align="center", wght=500)


# ================================================================ the browser forms around it
WIN_A, WIN_B = 658.0, 694.0


def win_state(f):
    """(rect, alpha, bulge) of the browser window."""
    B = cm.BROWSER
    if f < WIN_A:
        return None
    a = smooth(f, WIN_A, WIN_A + 12)
    u = arrive(f, WIN_A, WIN_A + 22, 3.2)
    big = sk.Rect.MakeLTRB(B.left() - 230, B.top() - 70, B.right() + 230, B.bottom() + 150)
    r = cm.lerp_rect(big, B, u)
    # membrane: sides ripple as it closes and as it settles
    w = wobble(f, WIN_A + 14, 1.0, hz=3.0, decay=6.0) * (1 - smooth(f, 720, 760))
    bulge = [-16 * w, 12 * w, -16 * w, 12 * w]
    # sign-up presses the right side, the installer the left
    bulge[2] += press_bulge(f, MODAL)
    bulge[0] += press_bulge(f, INST)
    if f >= 958.5:
        bulge = [0.0, 0.0, 0.0, 0.0]
    return r, a, tuple(bulge)


# ================================================================ the quick-action grid
TOOLS = [
    ("Photo Editor", 0, "wand-sparkles"),
    ("Image Compressor", 0, "minimize-2"),
    ("Image Converter", 0, "refresh-cw"),
    ("Merge PDF", 1, "combine"),
    ("Split PDF", 1, "scissors"),
    ("Compress PDF", 1, "minimize-2"),
    ("CSV Studio", 2, "sheet"),
    ("JSON Formatter", 3, "braces"),
    ("Password Generator", 11, "key-round"),
    ("Unit Converter", 8, "scaling"),
    ("ZIP Creator", 7, "file-archive"),
    ("Word Counter", 4, "hash"),
]
CARD_W, CARD_H, CARD_G = 270.0, 150.0, 22.0
ICON_S = 64.0
CONTENT_CY = cm.BROWSER.top() + cm.BAR_H + (cm.BROWSER.height() - cm.BAR_H) / 2


def card_xy(j):
    r, k = divmod(j, 4)
    x0 = 960 - (4 * CARD_W + 3 * CARD_G) / 2
    y0 = CONTENT_CY - (3 * CARD_H + 2 * CARD_G) / 2
    return x0 + k * (CARD_W + CARD_G) + CARD_W / 2, y0 + r * (CARD_H + CARD_G) + CARD_H / 2


def icon_xy(j):
    x, y = card_xy(j)
    return x, y - 22


POUR_A = 674.0


def _pour_plan():
    """Each tile -> one card; departure top-down per bar (the bars drain like glasses)."""
    by_cat = {}
    for j, (_, k, _) in enumerate(TOOLS):
        by_cat.setdefault(k, []).append(j)
    card_of = [0] * N
    for k in range(len(CATS)):
        mine = [s for s in range(N) if SLOT_CAT[s] == k]
        mine.sort(key=lambda s: SORT_DEST[s][0])
        if k in by_cat:
            js = sorted(by_cat[k], key=lambda j: card_xy(j)[0])
            for i, s in enumerate(mine):
                card_of[s] = js[min(len(js) - 1, i * len(js) // len(mine))]
        else:
            for s in mine:
                x, y = SORT_DEST[s]
                card_of[s] = min(range(len(TOOLS)), key=lambda j: math.dist(icon_xy(j), (x, y)) + 0.0)
    times = []
    for s in range(N):
        x, y = SORT_DEST[s]
        row_from_top = (y - (BASE_Y - BAR_ROWS * SP)) / SP          # 0 at the tallest bar's top
        k = SLOT_CAT[s]
        t0 = POUR_A + 2.1 * row_from_top + 0.8 * abs(k - 6) + 3.0 * hash01(s, 5)
        d = math.dist((x, y), icon_xy(card_of[s]))
        times.append((t0, t0 + 14 + 10 * min(1.0, d / 900)))
    return card_of, times


CARD_OF, POUR_T = _pour_plan()
CARD_ARR = [sorted(POUR_T[s][1] for s in range(N) if CARD_OF[s] == j) for j in range(len(TOOLS))]
CARD_DONE = [arr[-1] for arr in CARD_ARR]


def _bez(p0, p1, p2, u):
    a = (1 - u) * (1 - u)
    b = 2 * u * (1 - u)
    cc = u * u
    return a * p0[0] + b * p1[0] + cc * p2[0], a * p0[1] + b * p1[1] + cc * p2[1]


def pour_state(s, f):
    """None once absorbed; else (x, y, size, sq, rot)."""
    t0, t1 = POUR_T[s]
    if f >= t1:
        return None
    x0, y0 = SORT_DEST[s]
    if f <= t0:
        # a small lift right before leaving (anticipation)
        w = 0.0
        return x0, y0, SS, w, 0.0
    x2, y2 = icon_xy(CARD_OF[s])
    lift = 90 + 0.22 * abs(x2 - x0)
    x1, y1 = (x0 + x2) / 2, max(300.0, min(y0, y2) - lift)

    def at(ff):
        u = cm.travel(ff, t0, t1, 1.8)
        return _bez((x0, y0), (x1, y1), (x2, y2), u), u

    (x, y), u = at(f)
    (xa, ya), _ = at(f - 0.5)
    (xb, yb), _ = at(f + 0.5)
    vx, vy = xb - xa, yb - ya
    v = math.hypot(vx, vy)
    sq = min(0.55, v * 0.011)
    rot = math.degrees(math.atan2(vy, vx)) if v > 0.3 else 0.0
    return x, y, lerp(SS, 12.0, u ** 1.5), sq, rot


# small ripples through the grid from the side each popper presses
RIPPLES = [(849.0, 1590.0, 0.12), (908.0, 330.0, 0.12)]

# ---------------------------------------------------------------- the tools at work (f750-842)
# A travelling wave on sixteenths (7.5 f): row 1 right->left from f750, row 2 right->left from f780,
# row 3 left->right from f810. Every card hops and flashes its pastel; four do their job in place.
ACT_T = {3: 750.0, 2: 757.5, 1: 765.0, 0: 772.5,
         7: 780.0, 6: 787.5, 5: 795.0, 4: 802.5,
         8: 810.0, 9: 817.5, 10: 825.0, 11: 832.5}
# action: (key frame, close start, close end, wide w, wide h)  frames relative to the card's ACT_T
ACTIONS = {3: ("merge", 17.0, 30.0, 38.0, 184.0, 64.0),
           2: ("convert", 19.0, 32.0, 40.0, 184.0, 64.0),
           7: ("json", 16.0, 34.0, 42.0, 196.0, 84.0),
           8: ("password", 22.0, 26.0, 32.0, 196.0, 64.0)}
PW_FINAL = "k7#Qm2!x"
PW_SET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789#$%&!?@"


def card_flash(j, f):
    """0..1 pastel flash of card j's body (on activation, and on an action's key moment)."""
    t0 = ACT_T[j]
    out = 0.0
    keys = [t0]
    if j in ACTIONS:
        keys.append(t0 + ACTIONS[j][1])
    for k in keys:
        t = f - k
        if t < 0:
            continue
        out = max(out, smooth(t, 0, 2.0) * math.exp(-max(0.0, t - 2.0) / 6.5))
    return out


def card_hop(j, f):
    """(dy, sq) of a plain card's icon tile: squash, pop up, land, wobble."""
    t = f - ACT_T[j]
    if t < 0 or t > 50:
        return 0.0, 0.0
    dy = -30 * math.sin(math.pi * ph(t, 3, 13))
    sq = 0.18 * math.sin(math.pi * ph(t, 0, 3.5)) - 0.16 * math.sin(math.pi * ph(t, 3, 13))
    sq += wobble(t, 13, 0.22, hz=3.6, decay=7.0)
    return dy, sq


def _page(c, x, y, a, w=24.0, h=30.0):
    c.drawRRect(rrect(x - w / 2, y - h / 2, w, h, 3), paint(TEXT, a))
    for i in range(3):
        c.drawLine(x - w / 2 + 5, y - h / 2 + 8 + i * 6, x + w / 2 - 5 - (6 if i == 2 else 0), y - h / 2 + 8 + i * 6,
                   paint(TILE_INK, 0.45 * a, stroke=1.6))


def act_content(c, kind, t, x, y, a):
    if a <= 0.003:
        return
    if kind == "merge":
        # two pages slide together and snap into one
        u = cm.depart(t, 9, 17, 2.4)
        if t < 17:
            for side in (-1, 1):
                _page(c, x + side * 46 * (1 - u) + side * 0.5, y, a)
            if t < 14:
                text(c, "+", x, y + 7, SANS, 20, TILE_INK, a * (1 - smooth(t, 10, 14)), align="center", wght=700)
        else:
            _page(c, x + 4, y + 3, a * 0.75)
            _page(c, x, y, a)
    elif kind == "convert":
        flip = abs(math.cos(math.pi * ph(t, 15, 23)))
        lab = "JPG" if t < 19 else "PNG"
        c.save()
        c.translate(x, y)
        c.scale(1, max(0.02, flip))
        text(c, lab, 0, 9, MONO, 26, TILE_INK, a, align="center", wght=750)
        c.restore()
        if t >= 19:
            draw_arrow = a * smooth(t, 23, 27)
            text(c, "JPG", x - 62, y + 7, MONO, 16, TILE_INK, 0.55 * draw_arrow, align="center", wght=600)
            icon(c, "arrow-right", x - 36, y + 1, 16, TILE_INK, 0.55 * draw_arrow)
    elif kind == "json":
        q = smooth(t, 14, 18)
        if q < 1:
            text(c, '{"a":1}', x, y + 6, MONO, 18, TILE_INK, a * (1 - q), align="center", wght=650)
        if q > 0:
            sp = 21 * jspring(ph(t, 15, 27), freq=2.2, damp=4.0)
            x0 = x - 44
            for i, (ln, ind) in enumerate((("{", 0), ('"a": 1', 18), ("}", 0))):
                text(c, ln, x0 + ind, y + 6 + (i - 1) * sp, MONO, 18, TILE_INK, a * q, wght=650)
    elif kind == "password":
        out = []
        for i, ch in enumerate(PW_FINAL):
            lock = 12 + 1.3 * i
            if t < 9:
                out.append("\u2022")
            elif t < lock:
                out.append(PW_SET[int(hash01(i, int(t / 1.5), 77) * len(PW_SET))])
            else:
                out.append(ch)
        text(c, "".join(out), x, y + 7, MONO, 21, TILE_INK, a, align="center", wght=700, tracking=1.5)


def card_fill(j, f):
    arr = CARD_ARR[j]
    i = bisect.bisect_right(arr, f)
    return i / len(arr), (arr[i - 1] if i else None)


def draw_cards(c, f, clear_k=None):
    for j, (name, k, ic) in enumerate(TOOLS):
        fill, last = card_fill(j, f)
        if fill <= 0:
            continue
        sc = 1.0 if clear_k is None else clear_k(j, f)
        if sc <= 0.003:
            continue
        x, y = card_xy(j)
        ix, iy = icon_xy(j)
        done = CARD_DONE[j]
        pastel = CATS[k][1]
        tc = f - ACT_T[j]
        csq = 0.0
        if clear_k is None and 0 <= tc < 60:
            csq = 0.11 * math.sin(math.pi * ph(tc, 0, 4)) + wobble(tc, 4, -0.09, hz=3.4, decay=7.0)
        c.save()
        if csq:
            ksx, ksy = squash(csq)
            c.translate(0, -12 * math.sin(math.pi * ph(tc, 3, 13)))      # the whole card hops
            c.translate(x, y + CARD_H / 2)
            c.scale(ksx, ksy)
            c.translate(-x, -(y + CARD_H / 2))
        body = smooth(fill, 0.35, 1.0)
        fl = card_flash(j, f) if clear_k is None else 0.0
        if body > 0.003:
            bw, bh = CARD_W * lerp(0.6, 1.0, body) * sc, CARD_H * lerp(0.6, 1.0, body) * sc
            rr = rrect(x - bw / 2, y - bh / 2, bw, bh, 18 * sc)
            c.drawRRect(rr, paint(mixhex(SURF_2, pastel, 0.62 * fl), body))
            c.drawRRect(rr, paint("FFFFFF", 0.06 * body, stroke=1.2))
            if fl > 0.01:
                c.drawRRect(rr, paint(pastel, 0.8 * fl, stroke=2.0))
            if clear_k is None:
                # a pastel ring breaks off the card's edge on each activation
                for kt in [ACT_T[j]] + ([ACT_T[j] + ACTIONS[j][1]] if j in ACTIONS else []):
                    e = ph(f, kt + 1, kt + 13)
                    if 0 < e < 1:
                        g = 30 * (1 - (1 - e) ** 2)
                        ring = rrect(x - bw / 2 - g, y - bh / 2 - g, bw + 2 * g, bh + 2 * g, 18 + g)
                        c.drawRRect(ring, paint(pastel, 0.8 * (1 - e), stroke=5 * (1 - e) + 0.5))
        s = ICON_S * (0.3 + 0.7 * fill ** 0.8) * sc
        sq = 0.0
        if last is not None and f < done:
            sq += wobble(f, last, 0.10, hz=4.0, decay=9.0)
        sq += wobble(f, done, 0.24, hz=3.2, decay=6.0)
        for t_ev, ox, amp in RIPPLES:
            sq += wobble(f, t_ev + abs(x - ox) / 1260 * 9, amp, hz=3.6, decay=7.0)
        dy = 0.0
        act = ACTIONS.get(j)
        t = f - ACT_T[j]
        if clear_k is not None:
            sq = 0.0
        elif act is None:
            hdy, hsq = card_hop(j, f)
            dy, sq = hdy, sq + hsq
        if act is not None and clear_k is None and 0 <= t < act[3]:
            kind, key, c0, c1, ww, hh = act
            # the icon tile opens into a little jelly display, does its job, and closes again
            m = jspring(ph(t, 0, 10), freq=1.8, damp=4.4) * (1 - smooth(t, c0, c1))
            w_, h_ = lerp(s, ww, m), lerp(s, hh, m)
            sq += 0.14 * math.sin(math.pi * ph(t, 0, 3)) + wobble(t, key, 0.12, hz=3.6, decay=7.0)
            wob = wobble(t, c1 - 2, 0.16, hz=3.6, decay=7.0)
            cy_ = iy - (h_ - s) * 0.3     # tall displays grow upward, clear of the name
            cm.tile(c, ix, cy_, min(w_, h_), pastel, sq=sq + wob, wh=(w_, h_))
            ia = 1 - smooth(m, 0.0, 0.35)
            if ia > 0.002:
                icon(c, ic, ix, cy_, s * 0.42, TILE_INK, ia)
            ca = smooth(m, 0.55, 0.95) * (1 - smooth(t, c0 - 3, c0 + 1))
            sx, sy = squash(sq)
            c.save()
            c.translate(ix, cy_)
            c.scale(sx, sy)
            act_content(c, kind, t, 0, 0, ca)
            c.restore()
        else:
            jtile(c, ix, iy + dy, s, pastel, sq=sq, ico=ic if s > 26 else None)
        q = arrive(f, done + 2, done + 12, 3) * (1 if clear_k is None else smooth(sc, 0.5, 1.0))
        if q > 0.003:
            text(c, name, x, y + 52 + 6 * (1 - q), SANS, 21, TEXT, q, align="center", wght=600,
                 blur=3 * (1 - q))
        c.restore()


# ================================================================ sign-up modal and installer
class Pop:
    def __init__(self, side, t_in, t_hit, t_pop, w, h, cy):
        self.side, self.t_in, self.t_hit, self.t_pop, self.w, self.h, self.cy = side, t_in, t_hit, t_pop, w, h, cy


MODAL = Pop(+1, 834.0, 849.0, 856.0, 300.0, 336.0, 612.0)
INST = Pop(-1, 895.0, 908.0, 914.0, 230.0, 250.0, 612.0)
PRESS = 34.0


def pop_x(p, f):
    """Centre x of the popper (before it pops) and its signed squash."""
    B = cm.BROWSER
    edge = B.right() if p.side > 0 else B.left()
    touch = edge + p.side * (p.w / 2)
    start = (W + p.w / 2 + 40) if p.side > 0 else (-p.w / 2 - 40)
    if f < p.t_hit:
        u = arrive(f, p.t_in, p.t_hit, 1.7)
        x = lerp(start, touch, u)
        v = abs(lerp(start, touch, arrive(f + 0.5, p.t_in, p.t_hit, 1.7)) - lerp(start, touch, arrive(f - 0.5, p.t_in, p.t_hit, 1.7)))
        return x, min(0.3, v * 0.006)
    u = arrive(f, p.t_hit, p.t_pop - 1, 2.0)
    sq = -0.12 * u                          # pressing into the membrane: narrow and tall
    sx, _ = squash(sq)
    lead = edge - p.side * PRESS * u        # the leading edge rides the dented membrane
    return lead + p.side * p.w * sx / 2, sq


def press_bulge(f, p):
    if f < p.t_hit:
        return 0.0
    if f < p.t_pop:
        return -PRESS * arrive(f, p.t_hit, p.t_pop - 1, 2.0)
    # released: the membrane springs back past rest and settles
    env = 1 - smooth(f, p.t_pop + 14, min(945.0, p.t_pop + 40))
    return -PRESS * math.exp(-6.5 * (f - p.t_pop) / 60) * math.cos(2 * math.pi * 3.0 * (f - p.t_pop) / 60) * env


def draw_modal(c, cx, cy, w, h, sq, sw):
    sx, sy = squash(sq)
    c.save()
    c.translate(cx, cy)
    c.scale(sx * sw, sy * sw)
    x0, y0 = -w / 2, -h / 2
    shape = cm.jelly_path(0, 0, w, h, 22, bulge_x=max(0, -sq) * 0 + 0, bulge_y=0)
    c.save()
    c.translate(0, 14)
    c.drawPath(shape, paint("000000", 0.5, blur=22))
    c.restore()
    c.drawPath(shape, paint(TEXT))
    c.save()
    c.clipPath(shape, doAntiAlias=True)
    c.drawOval(sk.Rect.MakeXYWH(-w * 0.45, -h * 0.52, w * 0.6, h * 0.25), paint("FFFFFF", 0.35, blur=18))
    c.restore()
    px = x0 + 28
    text(c, "Sign up", px, y0 + 58, SANS, 32, TILE_INK, wght=760)
    fy = y0 + 92
    for lab, val in (("Email", ""), ("Password", "••••••••")):
        text(c, lab, px, fy + 14, SANS, 17, "57524A", wght=600)
        box = rrect(px, fy + 24, w - 56, 46, 10)
        c.drawRRect(box, paint("F7F4EE"))
        c.drawRRect(box, paint("C4BDB0", stroke=1.5))
        if val:
            text(c, val, px + 14, fy + 55, SANS, 20, TILE_INK, wght=700, tracking=2)
        fy += 86
    btn = rrect(px, y0 + h - 76, w - 56, 50, 12)
    c.drawRRect(btn, paint(TILE_INK))
    text(c, "Create account", 0, y0 + h - 44, SANS, 19, TEXT, align="center", wght=650)
    c.restore()


def draw_installer(c, cx, cy, w, h, sq, sw, f):
    sx, sy = squash(sq)
    c.save()
    c.translate(cx, cy)
    c.scale(sx * sw, sy * sw)
    cm.tile(c, 0, 0, w, BLUE, wh=(w, h))
    icon(c, "download", 0, -h * 0.18, 76, "FFFFFF", stroke=2.2)
    text(c, "Setup.dmg", 0, h * 0.14, MONO, 22, "FFFFFF", align="center", wght=600)
    bw = w - 60
    c.drawRRect(rrect(-bw / 2, h * 0.27, bw, 12, 6), paint(TILE_INK, 0.35))
    prog = 0.18 + 0.4 * ph(f, INST.t_in, INST.t_pop)
    c.drawRRect(rrect(-bw / 2, h * 0.27, bw * prog, 12, 6), paint("FFFFFF", 0.95))
    c.restore()


def burst(c, f, p, cx, colr, accent):
    """The bubble pops: the skin flashes out and vanishes in ~4 frames while the body breaks into a
    handful of jelly droplets that fly away from the window, fall and shrink."""
    t = f - p.t_pop
    if t < 0 or t > 32:
        return
    cy = p.cy
    rt = ph(t, 0, 4.5)
    if rt < 1:
        e = 1 - (1 - rt) ** 2
        ww, hh = p.w * (1.08 + 0.22 * e), p.h * (1.08 + 0.22 * e)
        rad = min(ww, hh) * (0.12 + 0.25 * e)
        c.drawRRect(rrect(cx - ww / 2, cy - hh / 2, ww, hh, rad), paint(colr, 0.9 * (1 - rt), stroke=4 * (1 - rt) + 0.5))
        ga = 0.55 * (1 - ph(t, 0, 2.5))
        if ga > 0:
            g = 1.08 + 0.05 * t
            c.drawRRect(rrect(cx - p.w * g / 2, cy - p.h * g / 2, p.w * g, p.h * g, 24), paint(colr, ga))
    r = cm.rng(int(p.t_pop) * 7 + 1)
    n = 14
    for i in range(n):
        ang = (i / n) * 2 * math.pi + r.uniform(-0.25, 0.25)
        edge = r.uniform(0.25, 0.85)
        ox, oy = math.cos(ang) * p.w * 0.5 * edge, math.sin(ang) * p.h * 0.5 * edge
        sp = r.uniform(6.0, 12.0)
        vx = math.cos(ang) * sp + p.side * r.uniform(3.0, 7.0)
        vy = math.sin(ang) * sp - r.uniform(1.0, 4.0)
        big = i % 3 == 0
        rad = r.uniform(20, 30) if big else r.uniform(7, 15)
        k = 1 - math.exp(-t / 7)
        x = cx + ox + vx * 7 * k
        y = cy + oy + vy * 7 * k + 0.17 * t * t
        t_die = (22 if big else 13) + 8 * r.random()
        life = 1 - ph(t, t_die * 0.4, t_die)
        if life <= 0:
            continue
        rr_ = rad * life ** 0.7
        vxx, vyy = vx * math.exp(-t / 7), vy * math.exp(-t / 7) + 0.34 * t
        v = math.hypot(vxx, vyy)
        stretch = 1 + min(0.7, v * 0.06) * min(1.0, t / 2.5)
        c.save()
        c.translate(x, y)
        c.rotate(math.degrees(math.atan2(vyy, vxx)))
        c.drawOval(sk.Rect.MakeXYWH(-rr_ * stretch, -rr_ / stretch, 2 * rr_ * stretch, 2 * rr_ / stretch),
                   paint(accent if i % 5 == 2 else colr, 1.0))
        c.restore()
        c.drawCircle(x - rr_ * 0.35, y - rr_ * 0.35, rr_ * 0.28, paint("FFFFFF", 0.55 * life, blur=1.2))


def popper(c, f, p, which):
    if f < p.t_in or f > p.t_pop + 28:
        return
    if f < p.t_pop:
        x, sq = pop_x(p, f)
        sw = 1 + 0.06 * smooth(f, p.t_pop - 3, p.t_pop)       # the swell before the burst
        if which == "modal":
            draw_modal(c, x, p.cy, p.w, p.h, sq, sw)
        else:
            draw_installer(c, x, p.cy, p.w, p.h, sq, sw, f)
    else:
        x, _ = pop_x(p, p.t_pop - 1e-3)
        if which == "modal":
            burst(c, f, p, x, TEXT, "F7F4EE")
        else:
            burst(c, f, p, x, BLUE, "8FA4FF")


# ================================================================ the cards clear, the file drops in
CLEAR_A = 914.0


def clear_k(j, f):
    x, _ = card_xy(j)
    d = (x - cm.BROWSER.left()) / cm.BROWSER.width()
    t0 = CLEAR_A + 6 * d + 1.5 * hash01(j, 4)
    u = ph(f, t0, t0 + 6)
    if u <= 0:
        return 1.0
    if u >= 1:
        return 0.0
    return (1 + 0.12 * math.sin(math.pi * min(1, u * 2.2))) * (1 - u ** 2.2) if u < 1 else 0.0


DROP_A, DROP_HIT = 922.0, 931.0


def photo(c, f):
    x, y, s = cm.HANDOFF_FILE
    if f < DROP_A:
        return
    if f < DROP_HIT:
        u = ph(f, DROP_A, DROP_HIT)
        yy = lerp(y - 430, y, u * u)
        v = 2 * 430 * u / (DROP_HIT - DROP_A)
        cm.handoff_file(c, sq=cm.stretch_for(v, k=0.0022, cap=0.3), cy=yy)
        return
    env = 1 - smooth(f, DROP_HIT + 6, 946)
    sq = wobble(f, DROP_HIT, 0.26, hz=3.3, decay=6.0) * env
    if f >= 946:
        cm.handoff_file(c)
    else:
        # land with the base planted
        h0 = s
        sx, sy = squash(sq)
        cm.handoff_file(c, sq=sq, cy=y + h0 / 2 - h0 * sy / 2)


# ================================================================ assembly
def lift(f):
    return 0.6 * smooth(f, 486, 575) * (1 - smooth(f, 664, 700))


def tiles_layer(c, f):
    """Every one of the 552 tiles from the end of the division to the end of the pour."""
    for s in range(N):
        if f < POUR_T[s][0]:
            if f < SORT_A:
                n = LEAVES[s]
                x, y = pos(n, f)
                w = wobble(f, SNAP[n.depth], 0.16, hz=3.4, decay=6.0)
                sq = w if n.parent.axis == 0 else -w
                small(c, SLOT_CAT[s], x, y, n.s, sq)
                continue
            x, y, size, sq, rot = sort_state(s, f)
        else:
            st = pour_state(s, f)
            if st is None:
                continue
            x, y, size, sq, rot = st
        small(c, SLOT_CAT[s], x, y, size, sq, rot=rot)


def stage(c, f):
    if f < SNAP[MAXD] + 0.0:
        division(c, f)
        counter(c, f)
        return
    ws = win_state(f)
    content = None
    if ws:
        r, a, bulge = ws
        cm.browser(c, r, a=a, wifi=1, local=1, bulge=bulge)
        content = (r, bulge)
    if f < SORT_A + 40:
        counter(c, f)
    if f < POUR_A + 20:
        bar_labels(c, f, 1 - smooth(f, POUR_A - 4, POUR_A + 10))
    if content:
        r, bulge = content
        c.save()
        clip = cm.membrane_path(r, bulge=bulge)
        c.clipPath(clip, doAntiAlias=True)
        c.clipRect(sk.Rect.MakeLTRB(r.left() - 40, r.top() + cm.BAR_H, r.right() + 40, r.bottom() + 40))
        if f >= POUR_A:
            draw_cards(c, f, clear_k if f >= CLEAR_A else None)
        if f < DROP_HIT:
            photo(c, f)            # still emerging from under the chrome: clipped
        c.restore()
        if f >= DROP_HIT:
            photo(c, f)
    if f < max(t for _, t in POUR_T) + 1:
        tiles_layer(c, f)
    popper(c, f, MODAL, "modal")
    popper(c, f, INST, "installer")


def draw(c, f):
    if f >= T1 - 1:
        # the handoff pose, exactly
        cm.background(c, f)
        cm.browser(c, cm.BROWSER, wifi=1, local=1)
        cm.handoff_file(c)
        cm.headline(c, f)
        cm.finish(c, f)
        return
    cm.background(c, f, lift=lift(f))
    stage(c, f)
    cm.headline(c, f)
    cm.finish(c, f)


# ================================================================ sound and blur
CUTS = []
FAST = [(560, 580), (598, 664), (658, 682), (674, 748), (834, 858), (895, 916), (914, 932)]


def _cues():
    out = [(495, "squish", "the first cell stretches and pinches a waist")]
    out += [(round(SNAP[g]), "divide", f"generation {g}: {_COUNTS[g]} tiles") for g in range(1, MAXD + 1)]
    out += [
        (578, "tick", "the counter lands on 552"),
        (600, "swipe", "the sort starts: the first tiles leave the wall"),
        (round(BAR_DONE[0]), "land", "first category bar lands (Images)"),
        (round(BAR_DONE[6]), "land", "middle bars land"),
        (round(max(BAR_DONE)), "land", "last category bar lands (Media)"),
        (658, "whoosh", "the browser window closes in around the chart"),
        (672, "bounce", "the window's membrane settles"),
        (678, "riser", "the bars start to pour into the window"),
    ]
    order = sorted(range(len(TOOLS)), key=lambda j: CARD_DONE[j])
    out += [(round(CARD_DONE[j]), "land", f"{TOOLS[j][0]} card fills") for j in order[::3]]
    out += [
        (750, "chip", "tools at work: Merge PDF opens, row 1 wave (16ths)"),
        (767, "snap", "Merge PDF: the two pages snap into one"),
        (780, "chip", "JSON Formatter opens, row 2 wave"),
        (796, "land", "JSON springs into indented lines"),
        (810, "chip", "Password Generator opens, row 3 wave"),
        (826, "tick", "the password's last characters lock"),
        (834, "whoosh", "Sign up modal slides in from the right"),
        (849, "bounce", "it presses the window's edge, the membrane dents"),
        (856, "pop", "Sign up modal bursts into droplets"),
        (895, "whoosh", "installer slides in from the left"),
        (908, "bounce", "it presses the window's edge"),
        (914, "pop", "installer bursts into droplets"),
        (916, "swipe", "the quick-action cards clear in a ripple"),
        (931, "land", "photo.jpg lands in the empty window"),
        (933, "wobble", "photo.jpg wobble tail"),
    ]
    return sorted(out, key=lambda x: x[0])


SOUND_CUES = _cues()
