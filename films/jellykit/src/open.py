"""Open, f0-480 (bars 1-4): Drop anything -> Compress / Merge / Clean / Sign -> eight verb flashes.

Everything is a jelly tile. Subject files use the logo colours (photo CORAL, PDF BLUE, CSV LIME),
tools use the category pastels, the verb tile is SUN and becomes the handoff tile.

Beat sheet (60 fps, beat = 30 f, bar = 120 f):
  f0      already falling: the photo tile (procedural sunset, `photo.jpg`) drops, stretched, onto
          the "+" tile in the middle of the drop card. f9-10 it flattens the "+" (pop), f11 lands
          (squash .28), the card jiggles, the Image chip lights.
  f15-31  a PDF tile (`report.pdf`) is tossed in from the left, lands on its corner f31 (amp .20),
          rocks flat, the PDF chip lights.
  f44-61  a CSV tile (`contacts.csv`) arcs in from the right, lands tilted the other way f61
          (amp .24), the CSV chip lights.
  f82-93  all three hop on the beat and land f91/92/91.
  f98-120 squat, then PDF and CSV jump out of frame, the card folds away, the photo hops up and
          lands big in the middle (f120).
  f120    "Compress it." The Image Compressor tool tile (Images pastel) presses the photo f126-140;
          it springs back smaller (280 -> 200). The size rolls 4.2 MB -> 980 KB (f130-148) and a
          bar shrinks to 980/4200 of its track.
  f164    the photo hops and drops out the bottom of frame; two PDF tiles ("3 pages", "5 pages") slide in from
          the sides (f164-186).
  f180    "Merge it." f190-204 they drift together, a gooey neck reaches across, f204 they fuse
          into one pinched blob that relaxes into one tile, "8 pages" (wobble f206).
  f226    the merged tile is flung off right; the CSV tile arcs in from the left, lands f241.
  f240    "Clean it." f245-258 it opens into a 7-row table (invented names, .example emails).
          f259 rows 3 and 6 (duplicates) tint coral, f262 wobble, pop f268 / f271, rows close up
          (f271-285), f280 "2 duplicates removed".
  f288    the table folds away; a PDF page tile rises from below (settles f302).
  f300    "Sign it." f310-340 an illegible scribble writes itself on the signature line, f343 a
          lime check badge snaps on.
  f350    the page squeezes and pops (f355); the SUN verb tile springs out of it.
  f360-480 eight verbs, 15 f each, one tile, change lands at on+2..4 with a small squash:
          Convert (JPG pill flips to PNG), Resize (snaps small inside its old dashed outline, corner
          handles), Crop (L-marks bite in over the sunset), Redact (black bars slam over 3 of 4 lines),
          Format ({"a":1} springs open into indented JSON), Trim (handles close in, the waveform's
          ends drop away), Protect (a lock drops on, big wobble), Watermark (a faint diagonal DRAFT
          sweeps in over the plus, then clears while the tile eases to the handoff pose).
  f479    exactly one SUN tile at common.OPEN_LAST (960, 620, 200), icon 'plus', sq 0, alpha 1,
          drawn by common.tile itself.
"""
import math
from functools import lru_cache

import skia as sk

import common as cm
from common import (CAT, CORAL, BLUE, HAIR, LIME, MONO, SANS, SUN, SURF, SURF_2, TEXT, TEXT_2, TEXT_3,
                    TILE_INK, TILE_R, arrive, cap_height, col, depart, jelly_path, lerp, mixhex,
                    overshoot, paint, ph, smooth, spring, squash, text, travel, tw, wobble)


draw_icon = cm.draw_icon


# ================================================================= helpers (local to OPEN)


def ballistic(f, t0, t1, p0, p1, g=1.6):
    """Position and velocity on a parabola from p0 at t0 to p1 at t1 (gravity g px/f^2, +y down)."""
    T = float(t1 - t0)
    t = f - t0
    vx = (p1[0] - p0[0]) / T
    vy0 = (p1[1] - p0[1] - 0.5 * g * T * T) / T
    return p0[0] + vx * t, p0[1] + vy0 * t + 0.5 * g * t * t, vx, vy0 + g * t


def motion_sq(vx, vy, k=0.0085, cap=0.32):
    """Volume-preserving stretch along the dominant axis of motion (+ = wide, - = tall)."""
    return max(-cap, min(cap, k * (abs(vx) - abs(vy))))


def hop(f, t_up, t_land, height):
    """Parabolic upward offset (negative y) for a small hop."""
    if not t_up <= f < t_land:
        return 0.0
    u = (f - t_up) / (t_land - t_up)
    return -height * 4 * u * (1 - u)


def rock(f, t0, deg, hz=2.6, decay=7.0):
    """A tile that lands on a corner rocks flat: damped rotation in degrees."""
    if f < t0:
        return deg
    t = (f - t0) / cm.FPS
    return deg * math.exp(-decay * t) * math.cos(2 * math.pi * hz * t)


def mtext(c, s, x, y, size, h, a=1.0, align="center", wght=600):
    text(c, s, x, y, MONO, size, h, a, align=align, wght=wght)


def ctext(c, s, cx, cy, name, size, h, a=1.0, wght=600, align="center"):
    """Text with its cap-height centre on cy."""
    text(c, s, cx, cy + cap_height(name, size, wght) / 2, name, size, h, a, align=align, wght=wght)


def _geom(cx, cy, w0, h0, sq, anchor):
    sx, sy = squash(sq)
    w, h = w0 * sx, h0 * sy
    if anchor == "bottom":
        cyn = cy + h0 / 2 - h / 2
    elif anchor == "top":
        cyn = cy - h0 / 2 + h / 2
    else:
        cyn = cy
    return sx, sy, w, h, cyn


def jshape(cx, cy, w0, h0, sq=0.0, anchor="center", bx=0.0, by=0.0, skew=0.0, r=None):
    sx, sy, w, h, cyn = _geom(cx, cy, w0, h0, sq, anchor)
    r = TILE_R * min(w0, h0) if r is None else r
    return jelly_path(cx, cyn, w, h, r, max(0.0, sq) * 0.10 * h0 + bx, max(0.0, -sq) * 0.06 * w0 + by, skew)


def jtile(c, cx, cy, w0, h0, color, a=1.0, sq=0.0, anchor="center", rot=0.0, bx=0.0, by=0.0, skew=0.0,
          shadow=1.0, gloss=1.0, content=None, body=True, r=None):
    """common.tile's material (same shadow, rim, gloss, lip) with extra bulge/pinch (bx, by) and a
    content callback content(c, cx, cy, w0, h0) drawn in the unsquashed tile frame (the squash and
    rotation are applied to it). Returns the jelly outline path."""
    if a <= 0.002 or w0 < 1 or h0 < 1:
        return None
    sx, sy, w, h, cyn = _geom(cx, cy, w0, h0, sq, anchor)
    size = min(w0, h0)
    shape = jshape(cx, cy, w0, h0, sq, anchor, bx, by, skew, r)
    rr_ = TILE_R * size if r is None else r
    c.save()
    if rot:
        c.rotate(rot, cx, cyn)
    if body:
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
            rim = sk.Paint(AntiAlias=True)
            rim.setShader(sk.GradientShader.MakeLinear(
                [sk.Point(cx, cyn - h / 2), sk.Point(cx, cyn + h / 2)],
                [col("000000", 0.0), col("000000", 0.0), col("000000", 0.22 * a * gloss)], [0.0, 0.55, 1.0]))
            c.drawPath(shape, rim)
            gp = paint("FFFFFF", 0.30 * a * gloss, blur=0.07 * size)
            c.drawOval(sk.Rect.MakeXYWH(cx - w * 0.40, cyn - h * 0.44, w * 0.52, h * 0.30), gp)
            c.restore()
            lip = paint("FFFFFF", 0.18 * a * gloss, stroke=max(1.0, size * 0.012))
            c.save()
            c.clipRect(sk.Rect.MakeLTRB(cx - w, cyn - h / 2 - 2, cx + w, cyn - h / 2 + rr_ * 0.9))
            c.drawPath(shape, lip)
            c.restore()
    if content is not None:
        c.save()
        c.translate(cx, cyn)
        c.scale(sx, sy)
        c.translate(-cx, -cy)
        content(c, cx, cy, w0, h0)
        c.restore()
    c.restore()
    return shape


def droplets(c, f, t0, cx, cy, color, n=10, reach=90.0, r0=9.0, dur=9.0, seed=1, spread_y=1.0):
    """A bubble pop: small jelly beads fly out and shrink."""
    q = ph(f, t0, t0 + dur)
    if q <= 0 or q >= 1:
        return
    e = 1 - (1 - q) ** 2.2
    for i in range(n):
        ang = 2 * math.pi * (i + 0.5 * cm.hash01(seed, i)) / n
        d = reach * (0.6 + 0.5 * cm.hash01(seed, i, 7)) * e
        x, y = cx + math.cos(ang) * d, cy + math.sin(ang) * d * spread_y + 30 * q * q
        c.drawCircle(x, y, r0 * (1 - q) * (0.7 + 0.5 * cm.hash01(seed, i, 3)), paint(color, 1 - q * 0.6))


# ================================================================= the procedural photo (original)


def _hill(x0, x1, base, amp, k, ph0, y_bottom):
    p = sk.Path()
    n = 28
    pts = []
    for i in range(n + 1):
        t = i / n
        x = lerp(x0, x1, t)
        y = base - amp * (0.55 * math.sin(k * t * math.pi + ph0) + 0.45 * math.sin(2.3 * k * t * math.pi + ph0 * 1.7))
        pts.append((x, y))
    p.moveTo(x0, y_bottom)
    p.lineTo(*pts[0])
    for (ax, ay), (bx, by) in zip(pts, pts[1:]):
        p.quadTo(ax, ay, (ax + bx) / 2, (ay + by) / 2)
    p.lineTo(*pts[-1])
    p.lineTo(x1, y_bottom)
    p.close()
    return p


def photo(c, x0, y0, x1, y1, a=1.0, r=10.0):
    """A little sunset over hills, drawn in code (the photo inside photo.jpg)."""
    if a <= 0.002:
        return
    w, h = x1 - x0, y1 - y0
    rr = sk.RRect.MakeRectXY(sk.Rect.MakeLTRB(x0, y0, x1, y1), r, r)
    c.save()
    c.clipRRect(rr, doAntiAlias=True)
    if a < 0.999:
        c.saveLayerAlpha(sk.Rect.MakeLTRB(x0, y0, x1, y1), round(255 * a))
    sky = sk.Paint(AntiAlias=True)
    sky.setShader(sk.GradientShader.MakeLinear(
        [sk.Point(0, y0), sk.Point(0, y0 + h * 0.78)],
        [col("2A2252"), col("6E3A6E"), col("D9645C"), col("FFB463")], [0.0, 0.35, 0.72, 1.0]))
    c.drawRect(sk.Rect.MakeLTRB(x0, y0, x1, y1), sky)
    sx, sy, sr = x0 + w * 0.62, y0 + h * 0.60, w * 0.14
    c.drawCircle(sx, sy, sr * 1.7, paint("FFD58A", 0.25))
    c.drawCircle(sx, sy, sr, paint("FFE9B0"))
    c.drawPath(_hill(x0, x1, y0 + h * 0.70, h * 0.10, 2.2, 0.4, y1), paint("8E3F5E"))
    c.drawPath(_hill(x0, x1, y0 + h * 0.80, h * 0.09, 1.6, 2.1, y1), paint("4A2447"))
    c.drawPath(_hill(x0, x1, y0 + h * 0.92, h * 0.07, 2.8, 4.0, y1), paint("241529"))
    if a < 0.999:
        c.restore()
    c.restore()


# ================================================================= file tile contents


def label_size(s):
    return max(17.0, 0.105 * s)


def photo_content(a=1.0, show_label=True):
    def fn(c, cx, cy, w0, h0):
        s = min(w0, h0)
        m = 0.085 * s
        yb = cy + (0.17 if show_label else 0.5 - 0.085) * h0
        photo(c, cx - w0 / 2 + m, cy - h0 / 2 + m, cx + w0 / 2 - m, yb, a, r=0.11 * s)
        if show_label:
            mtext(c, "photo.jpg", cx, cy + 0.385 * h0, label_size(s), TILE_INK, a)
    return fn


def icon_content(icon, label=None, a=1.0, ink=TILE_INK, label_a=1.0):
    def fn(c, cx, cy, w0, h0):
        s = min(w0, h0)
        if label:
            draw_icon(c, icon, cx, cy - 0.10 * h0, 0.36 * s, ink, a)
            mtext(c, label, cx, cy + 0.36 * h0, label_size(s), ink, a * label_a)
        else:
            draw_icon(c, icon, cx, cy, 0.42 * s, ink, a)
    return fn


# ================================================================= beat 1: the drop card, f0-120
FILE = 214
FLOOR = 742                      # resting base y of the files on the drop card
CARD = (960, 606, 1040, 484)     # cx, cy, w, h  (y 364-848)
PLUS = (960, 670, 144)           # the card's "+" tile (the universal drop), near DROP_TILE
CHIPS = ["Image", "PDF", "CSV", "JSON", "ZIP", "Text", "Audio", "Video", "SVG", "Font"]
CHIP_SIZE = 19
CHIP_Y = 806
LIT = {"Image": (11, CORAL), "PDF": (31, BLUE), "CSV": (61, LIME)}
LANDS = [(11, 1.0), (31, 0.65), (61, 0.8), (91, 0.45), (92, 0.3)]


@lru_cache(maxsize=1)
def chip_xs():
    ws = [tw(SANS, CHIP_SIZE, s, 600) + CHIP_SIZE * 1.1 for s in CHIPS]
    gap = 12.0
    total = sum(ws) + gap * (len(ws) - 1)
    x = 960 - total / 2
    out = []
    for wd in ws:
        out.append(x + wd / 2)
        x += wd + gap
    return out


def card_out(f):
    """0 -> 1 as the drop card folds away (f104-118)."""
    return depart(f, 104, 118, 2.2)


def draw_card(c, f):
    q = card_out(f)
    if q >= 0.999:
        return
    a = 1 - q
    cx, cy, w, h = CARD
    sc = 1 - 0.35 * q
    sq = sum(0.032 * k * wobble(f, t, 1.0, hz=2.8, decay=6.0) for t, k in LANDS)
    sq += 0.05 * smooth(f, 98, 104) * (1 - q)
    sx, sy = squash(sq)
    ww, hh = w * sx * sc, h * sy * sc
    base = cy + h / 2
    cyn = base - hh / 2 - 60 * q
    bulge = max(0.0, sq) * 0.12 * h
    shape = jelly_path(cx, cyn, ww, hh, 40 * sc, bulge, 0)
    c.save()
    c.translate(0, 16)
    c.drawPath(shape, paint("000000", 0.40 * a, blur=24))
    c.restore()
    c.drawPath(shape, paint(SURF, a))
    c.drawPath(shape, paint(HAIR, a, stroke=1.4))
    # dashed inner outline: marching slowly, brightening on each landing
    flash = sum(k * math.exp(-max(0.0, f - t) / 7.0) for t, k in LANDS if f >= t)
    inner = jelly_path(cx, cyn, ww - 40 * sc, hh - 40 * sc, 28 * sc, bulge * 0.8, 0)
    dp = paint(mixhex(TEXT_3, TEXT, min(1.0, flash * 0.7)), a * (0.55 + 0.35 * min(1.0, flash)), stroke=2.2)
    dp.setPathEffect(sk.DashPathEffect.Make([14.0, 11.0], -f * 0.8))
    c.drawPath(inner, dp)
    # chip row (the site's list); lit chips take their file's colour
    xs = chip_xs()
    yy = cyn + (CHIP_Y - cy) * sy * sc
    for s, x in zip(CHIPS, xs):
        x = cx + (x - cx) * sx * sc
        fill, ink, outline, pop = SURF_2, TEXT_2, HAIR, 1.0
        if s in LIT:
            t, hexv = LIT[s]
            p = arrive(f, t, t + 4, 2)
            fill = mixhex(SURF_2, hexv, p)
            ink = mixhex(TEXT_2, TILE_INK, p)
            outline = None if p > 0.5 else HAIR
            pop = 1 + (0.22 * math.exp(-(f - t) / 4.0) * math.cos((f - t) * 0.9) if f >= t else 0)
        c.save()
        c.translate(x, yy)
        c.scale(pop * sc, pop * sc)
        cm.chip(c, 0, 0, s, CHIP_SIZE, a, fill=fill, ink=ink, outline=outline)
        c.restore()


def photo_bottom(f):
    x, y, sz, sq, anchor, rot = photo_pose(f)
    return y + sz / 2 * squash(sq)[1]


PLUS_POP = 9.0


def draw_plus(c, f):
    """The card's '+' tile: pressed flat by the falling photo's bottom edge, then popped (f9)."""
    cx, cy, s = PLUS
    base = cy + s / 2
    if f < PLUS_POP:
        h = max(0.30 * s, min(s, base - photo_bottom(f)))
        sy = h / s
        sq = 1.0 / sy - 1.0
        jtile(c, cx, cy, s, s, SUN, sq=sq, anchor="bottom", content=icon_content("plus"))


def photo_pose(f):
    """(cx, cy, size, sq, anchor, rot) for the photo tile, f0-180, or None."""
    if f < 11:
        T = 11 - f
        y = (FLOOR - FILE / 2) - (38 * T - 0.9 * T * T)
        vy = 38 - 1.8 * T
        return 960, y, FILE, motion_sq(0, vy, k=0.0095), "center", 4.0 * T / 11
    if f < 104:
        y = FLOOR - FILE / 2 + hop(f, 83, 91, 24)
        sq = wobble(f, 11, 0.28) + wobble(f, 91, 0.14) + 0.10 * smooth(f, 78, 83) * (f < 83) \
            + 0.12 * smooth(f, 97, 103.5)
        if 83 <= f < 91:
            sq += motion_sq(0, 6 * (1 - 2 * (f - 83) / 8), k=0.01)
        return 960, y, FILE, sq, "bottom", 0.0
    if f < 120:
        x, y, vx, vy = ballistic(f, 104, 120, (960, FLOOR - FILE / 2), (960, C_BASE - 150), g=1.7)
        s = lerp(FILE, 300, smooth(f, 104, 117))
        return x, y, s, motion_sq(vx, vy), "center", 0.0
    if f < 164:
        return 960, C_BASE - 150, compress_size(f), compress_sq(f), "bottom", 0.0
    if f < 180:
        s = 210
        x, y, vx, vy = ballistic(f, 164, 178, (960, C_BASE - s / 2), (1000, 1230), g=2.6)
        return x, y, s, motion_sq(vx, vy), "center", 18 * depart(f, 164, 178, 1.5)
    return None


def pdf_pose(f):
    if f < 15 or f >= 120:
        return None
    if f < 31:
        x, y, vx, vy = ballistic(f, 15, 31, (-180, 540), (700, FLOOR - FILE / 2), g=1.7)
        return x, y, motion_sq(vx, vy), "center", lerp(-200, 9, ph(f, 15, 31))
    if f < 104:
        y = FLOOR - FILE / 2 + hop(f, 84, 92, 20)
        sq = wobble(f, 31, 0.20) + wobble(f, 92, 0.10) + 0.12 * smooth(f, 97, 103.5)
        return 700, y, sq, "bottom", rock(f, 31, 9)
    x, y, vx, vy = ballistic(f, 104, 118, (700, FLOOR - FILE / 2), (-220, 400), g=1.6)
    return x, y, motion_sq(vx, vy), "center", -60 * ph(f, 104, 118)


def csv_pose(f):
    if f < 44 or f >= 121:
        return None
    if f < 61:
        x, y, vx, vy = ballistic(f, 44, 61, (2110, 490), (1220, FLOOR - FILE / 2), g=1.8)
        return x, y, motion_sq(vx, vy), "center", lerp(160, -11, ph(f, 44, 61))
    if f < 105:
        y = FLOOR - FILE / 2 + hop(f, 82, 91, 26)
        sq = wobble(f, 61, 0.24) + wobble(f, 91, 0.12) + 0.12 * smooth(f, 97, 104)
        return 1220, y, sq, "bottom", rock(f, 61, -11)
    x, y, vx, vy = ballistic(f, 105, 120, (1220, FLOOR - FILE / 2), (2150, 420), g=1.6)
    return x, y, motion_sq(vx, vy), "center", 60 * ph(f, 105, 120)


def draw_photo(c, f):
    p = photo_pose(f)
    if p is None:
        return
    x, y, s, sq, anchor, rot = p
    jtile(c, x, y, s, s, CORAL, sq=sq, anchor=anchor, rot=rot, content=photo_content())


def draw_drop(c, f):
    if f < 120:
        draw_card(c, f)
        draw_plus(c, f)
    p = pdf_pose(f)
    if p:
        x, y, sq, anchor, rot = p
        jtile(c, x, y, FILE, FILE, BLUE, sq=sq, anchor=anchor, rot=rot,
              content=icon_content("file-text", "report.pdf"))
    p = csv_pose(f)
    if p:
        x, y, sq, anchor, rot = p
        jtile(c, x, y, FILE, FILE, LIME, sq=sq, anchor=anchor, rot=rot,
              content=icon_content("sheet", "contacts.csv"))


# ================================================================= tool tag (bottom of stage)


def tool_tag(c, f, name, cat, t_in, t_out, y=902):
    a = arrive(f, t_in, t_in + 8, 2) * (1 - smooth(f, t_out - 6, t_out))
    if a <= 0.002:
        return
    hexv = CAT[cat]
    size = 20
    w = tw(SANS, size, name, 650) + 62
    x0 = 960 - w / 2
    rise = 8 * (1 - arrive(f, t_in, t_in + 8, 3))
    rr = cm.rrect(x0, y - 18 + rise, w, 36, 10)
    c.drawRRect(rr, paint(SURF_2, a))
    c.drawRRect(rr, paint(HAIR, a, stroke=1.2))
    c.drawRRect(cm.rrect(x0 + 7, y - 11 + rise, 22, 22, 6), paint(hexv, a))
    text(c, name, x0 + 40, y + rise + cap_height(SANS, size, 650) / 2, SANS, size, TEXT, a, wght=650)


# ================================================================= beat 2: compress, f120-180
C_BASE = 700
C_TOOL = 128          # tool tile size


def compress_press(f):
    return travel(f, 126, 140, 2.0)


def compress_sq(f):
    if f < 140:
        return wobble(f, 120, 0.20) + 0.46 * compress_press(f)
    return wobble(f, 140, 0.46 + wobble(140, 120, 0.20), hz=3.0, decay=6.0)


def compress_size(f):
    return lerp(300, 210, arrive(f, 140, 150, 3))


def kb_value(f):
    return lerp(4200, 980, arrive(f, 131, 149, 2.4))


def fmt_size(v):
    if v >= 999.5:
        return f"{v / 1000:.1f} MB"
    return f"{int(round(v))} KB"


def photo_top(f):
    return C_BASE - compress_size(f) * squash(compress_sq(f))[1]


def draw_compress(c, f):
    if not 112 <= f < 172:
        return
    out = 1 - smooth(f, 160, 168)
    # the tool tile: Image Compressor (Images pastel) presses the photo from above
    ta = arrive(f, 117, 124, 2) * (1 - smooth(f, 148, 157))
    if ta > 0.002:
        rest_base = 386.0                          # tool's base y while hovering (top 258)
        contact = photo_top(f) - 2
        if f < 140:
            tb = lerp(rest_base, max(rest_base, contact), smooth(f, 121, 127)) if f < 127 else contact
            tsq = 0.12 * compress_press(f)
        else:
            tb = lerp(photo_top(140) - 2, rest_base - 6, arrive(f, 140, 150, 2.5))
            tsq = wobble(f, 140, -0.14, hz=3.6)
        sc = lerp(0.6, 1.0, arrive(f, 117, 124, 3))
        ts = C_TOOL * sc
        jtile(c, 960, tb - ts / 2, ts, ts, CAT["Images"], a=ta, sq=tsq, anchor="bottom",
              content=icon_content("minimize-2", a=ta))
    # the reading: 4.2 MB -> 980 KB
    ra = arrive(f, 112, 120, 2) * out
    size = 44
    cy = 790
    slide = travel(f, 124, 132, 2)
    lx = lerp(960, 812, slide)
    v = kb_value(f)
    left_ink = mixhex(TEXT, TEXT_3, smooth(f, 140, 150))
    ctext(c, "4.2 MB", lx, cy, MONO, size, left_ink, ra, wght=600)
    if f >= 141:
        lw = tw(MONO, size, "4.2 MB", 600)
        sp = smooth(f, 141, 149)
        c.drawLine(lx - lw / 2 - 4, cy, lx - lw / 2 - 4 + (lw + 8) * sp, cy, paint(TEXT_3, ra, stroke=3))
    aa = ra * smooth(f, 126, 132)
    draw_icon(c, "arrow-right", 958, cy, 36, TEXT_2, aa)
    if aa > 0.002:
        done = smooth(f, 148, 152)
        ctext(c, fmt_size(v), 1112, cy, MONO, size, mixhex(TEXT_2, TEXT, done), aa, wght=700)
    # the bar: track = original size, fill = what's left
    bx0, bw, by_ = 712, 496, 848
    c.drawRRect(cm.rrect(bx0, by_ - 5, bw, 10, 5), paint(HAIR, ra))
    c.drawRRect(cm.rrect(bx0, by_ - 5, bw * (v / 4200), 10, 5), paint(CORAL, ra))
    tool_tag(c, f, "Image Compressor", "Images", 122, 168)


# ================================================================= beat 3: merge, f164-240
M_BASE = 712
M_S = 220
M_END = 290


def merge_x(f):
    """Centres of the two PDF tiles before the fusion."""
    xa = lerp(-170, 730, arrive(f, 164, 186, 3.2))
    xb = lerp(2090, 1190, arrive(f, 167, 189, 3.2))
    d = travel(f, 190, 207, 2.2)
    return xa + 140 * d, xb - 140 * d


def neck(c, xa, xb, cy, h, closeness):
    """The gooey bridge between two tiles: concave top and bottom pinched at the middle."""
    if closeness <= 0.01:
        return
    n = h * lerp(0.04, 0.42, closeness ** 1.3)
    ex = h * 0.34
    mx = (xa + xb) / 2
    p = sk.Path()
    p.moveTo(xa - 30, cy - ex)
    p.quadTo(mx, cy - n, xb + 30, cy - ex)
    p.lineTo(xb + 30, cy + ex)
    p.quadTo(mx, cy + n, xa - 30, cy + ex)
    p.close()
    c.drawPath(p, paint(BLUE))


@lru_cache(maxsize=4)
def _goo_paint(sigma):
    cf = sk.ColorFilters.Matrix([1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 18, -8])
    p = sk.Paint()
    p.setImageFilter(sk.ImageFilters.ColorFilter(cf, sk.ImageFilters.Blur(sigma, sigma)))
    return p


def merge_state(f):
    """[(cx, size, sq, skew)] for tile A, tile B and the growing merged tile C (all base-anchored)."""
    xa, xb = merge_x(f)
    va = merge_x(f + 0.5)[0] - merge_x(f - 0.5)[0]
    vb = merge_x(f + 0.5)[1] - merge_x(f - 0.5)[1]
    fuse = travel(f, 204, 216, 2.0)
    sa = lerp(M_S, 170, fuse)
    xa, xb = lerp(xa, 960, fuse), lerp(xb, 960, fuse)
    sqa = motion_sq(va, 0, k=0.004) + wobble(f, 186, -0.12)
    sqb = motion_sq(vb, 0, k=0.004) + wobble(f, 189, -0.12)
    ska = max(-30, min(30, -va * 0.6))
    skb = max(-30, min(30, -vb * 0.6))
    g = spring(f, 205, 224, freq=1.8, damp=5.0)
    sc_ = M_END * g
    sqc = wobble(f, 210, 0.12, hz=3.0)
    return (xa, sa, sqa, ska), (xb, sa, sqb, skb), (960, sc_, sqc, 0.0)


def draw_merge(c, f):
    if not 164 <= f < 240:
        return
    tool_tag(c, f, "Merge PDF", "PDF", 188, 232)
    if f >= 220:
        # one tile at rest, then flung off right
        x, y, sq, rot, anchor = 960, M_BASE - M_END / 2, wobble(f, 210, 0.12, hz=3.0), 0.0, "bottom"
        if f >= 226:
            x, y, vx, vy = ballistic(f, 226, 239, (960, M_BASE - M_END / 2), (2180, 440), g=1.6)
            sq, rot, anchor = motion_sq(vx, vy), 30 * depart(f, 226, 239, 1.5), "center"
        jtile(c, x, y, M_END, M_END, BLUE, sq=sq, anchor=anchor, rot=rot,
              content=icon_content("file-stack", "8 pages"))
        return
    A, B, C = merge_state(f)
    tiles = [t for t in (A, B, C) if t[1] > 2]
    # shadows under everything, then the bodies as one gooey layer
    for x, s, sq, sk_ in tiles:
        sx, sy, w, h, cyn = _geom(x, M_BASE - s / 2, s, s, sq, "bottom")
        c.save()
        c.translate(0, 0.05 * s)
        c.drawPath(jshape(x, M_BASE - s / 2, s, s, sq, "bottom", skew=sk_), paint("000000", 0.40, blur=0.06 * s))
        c.restore()
    c.saveLayer(sk.Rect.MakeLTRB(-200, 300, 2120, 900), _goo_paint(11.0))
    for x, s, sq, sk_ in tiles:
        jtile(c, x, M_BASE - s / 2, s, s, BLUE, sq=sq, anchor="bottom", skew=sk_, shadow=0.0)
    ea = A[0] + A[1] / 2 * squash(A[2])[0]
    eb = B[0] - B[1] / 2 * squash(B[2])[0]
    close = max(0.0, min(1.0, 1 - (eb - ea) / 90.0))
    hh = A[1] * squash(A[2])[1]
    neck(c, ea, eb, M_BASE - hh / 2, hh, close * (1 - smooth(f, 208, 214)))
    c.restore()
    # contents on top
    o = 1 - smooth(f, 205, 210)
    for (x, s, sq, sk_), lab in ((A, "3 pages"), (B, "5 pages")):
        jtile(c, x, M_BASE - s / 2, s, s, BLUE, sq=sq, anchor="bottom", skew=sk_, body=False,
              content=icon_content("file-text", lab, a=o))
    i = smooth(f, 209, 214)
    x, s, sq, _ = C
    if i > 0.002 and s > 20:
        jtile(c, x, M_BASE - M_END / 2, M_END, M_END, BLUE, sq=sq, anchor="bottom", body=False,
              content=icon_content("file-stack", "8 pages", a=i))


# ================================================================= beat 4: clean, f228-300
ROWS = [
    ("Ada Brook", "ada@north.example", False),
    ("Milo Chen", "milo@field.example", False),
    ("Ada Brook", "ada@north.example", True),
    ("Rosa Diaz", "rosa@lake.example", False),
    ("Ivo Park", "ivo@stone.example", False),
    ("Milo Chen", "milo@field.example", True),
    ("June Hale", "june@pine.example", False),
]
T_W = 720
T_X0 = 960 - T_W / 2
T_TOP = 328
T_HEAD = 60
T_COLS = 42
T_ROW = 50
T_EMAIL = 290      # email column offset from the card's left edge
POPS = {2: 268, 5: 271}


def table_close(f):
    return overshoot(f, 271, 283, 1.3), overshoot(f, 274, 286, 1.3)


def table_h(f):
    c1, c2 = table_close(f)
    return T_HEAD + T_COLS + T_ROW * (7 - c1 - c2) + 16


def draw_clean(c, f):
    if not 228 <= f < 295:
        return
    if f < 245:
        if f < 241:
            x, y, vx, vy = ballistic(f, 228, 241, (-160, 440), (960, 690 - FILE / 2), g=1.7)
            jtile(c, x, y, FILE, FILE, LIME, sq=motion_sq(vx, vy), rot=lerp(-150, 0, ph(f, 228, 241)) ,
                  content=icon_content("sheet", "contacts.csv"))
        else:
            jtile(c, 960, 690 - FILE / 2, FILE, FILE, LIME, sq=wobble(f, 241, 0.22), anchor="bottom",
                  content=icon_content("sheet", "contacts.csv"))
        return
    # open into a table
    p = spring(f, 245, 262, freq=1.6, damp=6.0)
    pc = smooth(f, 245, 252)
    out = depart(f, 285, 294, 2.0)
    full_h = table_h(f)
    w = lerp(FILE, T_W, p)
    h = lerp(FILE, full_h, p)
    top = lerp(690 - FILE, T_TOP, p)
    cy = top + h / 2
    a = 1 - out
    c.save()
    if out > 0:
        sc = 1 - 0.75 * out
        c.translate(960, cy - 40 * out)
        c.scale(sc, sc)
        c.translate(-960, -cy)
    shape = jtile(c, 960, cy, w, h, mixhex(LIME, SURF, pc), a=a, gloss=1 - 0.8 * pc,
                  r=lerp(TILE_R * FILE, 30, pc))
    if shape is not None:
        c.save()
        c.clipPath(shape, doAntiAlias=True)
        x0, y0 = 960 - w / 2, cy - h / 2
        ha = smooth(f, 248, 255) * a
        c.drawRect(sk.Rect.MakeXYWH(x0, y0, w, T_HEAD * p), paint(LIME, ha))
        draw_icon(c, "sheet", x0 + 38, y0 + T_HEAD / 2, 28, TILE_INK, ha)
        mtext(c, "contacts.csv", x0 + 64, y0 + T_HEAD / 2 + 8, 22, TILE_INK, ha, align="left", wght=700)
        ia = 1 - smooth(f, 245, 249)
        if ia > 0.01:
            icon_content("sheet", "contacts.csv", a=ia)(c, 960, cy, min(w, FILE), min(h, FILE))
        ra = arrive(f, 250, 257, 2) * a
        if ra > 0.002:
            cyc = y0 + T_HEAD + T_COLS / 2
            mtext(c, "name", T_X0 + 38, cyc + 6, 18, TEXT_3, ra, align="left", wght=500)
            mtext(c, "email", T_X0 + T_EMAIL, cyc + 6, 18, TEXT_3, ra, align="left", wght=500)
            c1, c2 = table_close(f)
            for i, (name, mail, dup) in enumerate(ROWS):
                ri = arrive(f, 250 + i * 0.9, 256 + i * 0.9, 2) * a
                shift = (c1 if i > 2 else 0) + (c2 if i > 5 else 0)
                ry = y0 + T_HEAD + T_COLS + T_ROW * (i - shift)
                ra_i, sc_i, dx = ri, 1.0, 0.0
                tint = 0.0
                if dup:
                    tp = POPS[i]
                    tint = smooth(f, 258 + (i == 5), 262 + (i == 5))
                    if f >= 262:
                        dx = 7 * math.exp(-(f - 262) / 3.5) * math.sin((f - 262) * 1.9) * (f < tp)
                    q = ph(f, tp, tp + 4)
                    if f >= tp + 4:
                        continue
                    ra_i *= 1 - q * q
                    sc_i = 1 + 0.16 * q + 0.03 * math.sin(min(1, ph(f, 262, tp)) * 9)
                rcy = ry + T_ROW / 2
                c.save()
                c.translate(960 + dx, rcy)
                c.scale(sc_i, sc_i)
                c.translate(-960, -rcy)
                if i > 0:
                    c.drawLine(T_X0 + 22, ry, T_X0 + T_W - 22, ry, paint(HAIR, ra_i, stroke=1.2))
                if tint > 0.002:
                    c.drawRRect(cm.rrect(T_X0 + 12, ry + 3, T_W - 24, T_ROW - 6, 10), paint(CORAL, ra_i * tint))
                ink1 = mixhex(TEXT, TILE_INK, tint)
                ink2 = mixhex(TEXT_2, TILE_INK, tint)
                text(c, name, T_X0 + 38, rcy + 8.5, SANS, 24, ink1, ra_i, wght=560)
                mtext(c, mail, T_X0 + T_EMAIL, rcy + 7.5, 21, ink2, ra_i, align="left", wght=500)
                c.restore()
        c.restore()
    c.restore()
    # the pops, outside the clip
    for i, tp in POPS.items():
        c1, _ = table_close(f)
        shift = c1 if i > 2 else 0
        ry = T_TOP + T_HEAD + T_COLS + T_ROW * (i - shift) + T_ROW / 2
        for k, dx in enumerate((-250, -90, 90, 250)):
            droplets(c, f, tp + 2, 960 + dx, ry, CORAL, n=7, reach=110, r0=9, dur=10, seed=20 + i * 7 + k,
                     spread_y=0.7)
    # result chip
    ca = arrive(f, 280, 285, 2) * (1 - smooth(f, 285, 290))
    if ca > 0.002:
        pop = overshoot(f, 280, 288, 2.2)
        c.save()
        cyy = T_TOP + T_HEAD + T_COLS + T_ROW * 5 + 16 + 56
        c.translate(960, cyy)
        c.scale(pop, pop)
        cm.chip(c, 0, 0, "2 duplicates removed", 21, ca, fill=LIME, ink=TILE_INK, outline=None, wght=650)
        c.restore()
    tool_tag(c, f, "CSV Cleaner", "Data", 248, 291)


# ================================================================= beat 5: sign, f290-360
P_W, P_H = 420, 520
P_CY = 600


@lru_cache(maxsize=1)
def sig_path():
    """An invented, illegible scribble signature (relative to the line start)."""
    p = sk.Path()
    p.moveTo(6, -4)
    p.cubicTo(10, -40, 30, -58, 34, -40)
    p.cubicTo(38, -20, 14, 4, 22, 6)
    n = 160
    L = 200.0
    x_prev = None
    for i in range(n + 1):
        t = i / n
        env = 0.65 + 0.35 * math.sin(3.1 * t + 0.8)
        x = 26 + L * t + 15 * math.sin(2 * math.pi * 4.2 * t) * env
        y = 2 - 20 * math.sin(2 * math.pi * 4.2 * t + 1.2) * env - 10 * math.sin(math.pi * t) - 5 * t
        p.lineTo(x, y)
        x_prev = (x, y)
    ex, ey = x_prev
    p.cubicTo(ex + 18, ey + 10, ex + 6, ey + 22, ex - 30, ey + 20)
    p.cubicTo(ex - 100, ey + 16, ex - 170, ey + 24, -4, 14)
    return p


def page_content(f, a):
    def fn(c, cx, cy, w0, h0):
        m = 22
        x0, y0, x1, y1 = cx - w0 / 2 + m, cy - h0 / 2 + 56, cx + w0 / 2 - m, cy + h0 / 2 - m
        mtext(c, "report.pdf", cx - w0 / 2 + m + 4, cy - h0 / 2 + 38, 20, TILE_INK, a, align="left", wght=700)
        c.drawRRect(cm.rrect(x0, y0, x1 - x0, y1 - y0, 12), paint("F4F1EA", a))
        ink = "2A2824"
        c.drawRRect(cm.rrect(x0 + 26, y0 + 30, 180, 16, 8), paint(ink, 0.75 * a))
        for i, wd in enumerate([300, 284, 314, 262, 296, 288, 150]):
            c.drawRRect(cm.rrect(x0 + 26, y0 + 70 + i * 25, wd, 9, 4.5), paint(ink, 0.20 * a))
        lx0, lx1, ly = x0 + 40, x1 - 28, y1 - 54
        mtext(c, "x", x0 + 26, ly - 4, 22, BLUE, a, align="center", wght=700)
        c.drawLine(lx0, ly, lx1, ly, paint("8A857C", a, stroke=2))
        text(c, "Signature", lx0, ly + 26, SANS, 16, "8A857C", a, wght=500)
        q = sig_progress(f)
        if q > 0:
            c.save()
            c.translate(lx0 + 8, ly - 8)
            c.scale(1.2, 1.2)
            part = cm.partial(sig_path(), q)
            c.drawPath(part, paint("1B2A6B", a, stroke=3.4))
            if q < 0.999:
                m_ = sk.PathMeasure(sig_path(), False)
                pos = m_.getPosTan(m_.getLength() * q)
                if pos:
                    (px, py), _ = pos if isinstance(pos[0], tuple) else ((pos[0].x(), pos[0].y()), None)
                    c.drawCircle(px, py, 4.5, paint("1B2A6B", a))
            c.restore()
    return fn


def sig_progress(f):
    x = ph(f, 310, 340)
    return 0.5 * x + 0.5 * (x * x * (3 - 2 * x))


def draw_sign(c, f):
    if not 291 <= f < 360:
        return
    y = lerp(1400, P_CY, arrive(f, 291, 303, 3.0))
    vy = lerp(1400, P_CY, arrive(f + 0.5, 291, 303, 3.0)) - lerp(1400, P_CY, arrive(f - 0.5, 291, 303, 3.0))
    sq = motion_sq(0, vy, k=0.004) + wobble(f, 303, -0.14) + wobble(f, 343, 0.06)
    sc = 1.0
    a = 1.0
    if f >= 349:
        sq += 0.22 * smooth(f, 349, 355)
        sc = lerp(1.0, 0.75, smooth(f, 349, 355))
    if f >= 355:
        a = 0.0
    if a > 0:
        c.save()
        c.translate(960, y)
        c.scale(sc, sc)
        c.translate(-960, -y)
        jtile(c, 960, y, P_W, P_H, BLUE, a=a, sq=sq, content=page_content(f, a))
        # the check badge
        ba = arrive(f, 342, 346, 2)
        if ba > 0.002:
            pop = overshoot(f, 342, 350, 2.4)
            sx_, sy_ = squash(sq)
            bx, by_ = 960 + P_W / 2 * sx_ - 10, y - P_H / 2 * sy_ + 10
            c.save()
            c.translate(bx, by_)
            c.scale(pop, pop)
            jtile(c, 0, 0, 84, 84, LIME, a=ba, content=icon_content("check", a=ba))
            c.restore()
        c.restore()
    droplets(c, f, 355, 960, P_CY, BLUE, n=16, reach=260, r0=13, dur=10, seed=40, spread_y=0.8)
    tool_tag(c, f, "Sign PDF", "PDF", 306, 352)


# ================================================================= beat 6: verb flashes, f354-480
V_CX, V_CY = cm.OPEN_LAST[0], cm.OPEN_LAST[1]
V_S = 300


def verb_index(f):
    if f < cm.VERBS_AT:
        return 0
    return min(len(cm.VERBS) - 1, int((f - cm.VERBS_AT) // cm.VERB_F))


def draw_verbs(c, f):
    if f < 354:
        return
    i = verb_index(f)
    on = cm.VERBS_AT + i * cm.VERB_F
    cx, cy = V_CX, V_CY
    s = V_S
    if i == 0:
        g = spring(f, 354, 368, freq=2.0, damp=5.5)
        s = V_S * lerp(0.25, 1.0, g)
        sq = wobble(f, 355, -0.10) + wobble(f, on + 3.5, 0.09, hz=4, decay=9)
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=verb_convert(f, on))
    elif i == 1:
        s = lerp(V_S, 190, arrive(f, on + 1, on + 4.5, 3))
        sq = wobble(f, on + 4.5, 0.12, hz=4, decay=9)
        oa = smooth(f, on + 0.5, on + 3)
        if oa > 0.002:
            dp = paint(TEXT_2, 0.85 * oa, stroke=3)
            dp.setPathEffect(sk.DashPathEffect.Make([12.0, 9.0], 0))
            c.drawPath(jshape(cx, cy, V_S, V_S), dp)
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=icon_content("scaling"))
        sx, sy = squash(sq)
        hw, hh = s * sx / 2, s * sy / 2
        for kx in (-1, 1):
            for ky in (-1, 1):
                hx, hy = cx + kx * hw, cy + ky * hh
                c.drawRRect(cm.rrect(hx - 11, hy - 11, 22, 22, 5), paint(TEXT, oa))
                c.drawRRect(cm.rrect(hx - 11, hy - 11, 22, 22, 5), paint(TILE_INK, oa, stroke=2.6))
    elif i == 2:
        sq = wobble(f, on + 4, 0.10, hz=4, decay=9)
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=verb_crop(f, on))
    elif i == 3:
        sq = sum(wobble(f, on + t + 1.5, 0.05, hz=4, decay=10) for t in (0, 1.5, 3))
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=verb_redact(f, on))
    elif i == 4:
        sq = wobble(f, on + 3, 0.10, hz=4, decay=9)
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=verb_format(f, on))
    elif i == 5:
        sq = wobble(f, on + 4, 0.09, hz=4, decay=9)
        jtile(c, cx, cy, s, s, SUN, sq=sq, content=verb_trim(f, on))
    elif i == 6:
        draw_protect(c, f, on)
    else:
        draw_watermark(c, f, on)


def verb_convert(f, on):
    fl = ph(f, on + 1.5, on + 5.5)

    def fn(c, cx, cy, w0, h0):
        s = w0
        draw_icon(c, "image", cx, cy - 0.17 * s, 0.30 * s, TILE_INK)
        lab = "JPG" if fl < 0.5 else "PNG"
        k = abs(math.cos(math.pi * fl))
        py = cy + 0.20 * s
        c.save()
        c.translate(cx, py)
        c.scale(1.0, max(0.02, k))
        c.translate(-cx, -py)
        pw, phh = 0.58 * s, 0.25 * s
        c.drawRRect(cm.rrect(cx - pw / 2, py - phh / 2, pw, phh, phh * 0.3), paint(TILE_INK))
        ctext(c, lab, cx, py, MONO, 0.155 * s, SUN, 1.0, wght=800)
        c.restore()
    return fn


def verb_crop(f, on):
    p = arrive(f, on + 1, on + 4, 3)

    def fn(c, cx, cy, w0, h0):
        s = w0
        m = 0.085 * s
        x0, y0, x1, y1 = cx - s / 2 + m, cy - s / 2 + m, cx + s / 2 - m, cy + s / 2 - m
        photo(c, x0, y0, x1, y1, 1.0, r=0.11 * s)
        d = lerp(-34, 30, p)       # negative = outside the photo, positive = bitten in
        ix0, iy0, ix1, iy1 = x0 + d, y0 + d, x1 - d, y1 - d
        if p > 0.01:
            c.save()
            c.clipRRect(sk.RRect.MakeRectXY(sk.Rect.MakeLTRB(x0, y0, x1, y1), 0.11 * s, 0.11 * s), doAntiAlias=True)
            pth = sk.Path()
            pth.addRect(sk.Rect.MakeLTRB(x0 - 2, y0 - 2, x1 + 2, y1 + 2))
            pth.addRect(sk.Rect.MakeLTRB(ix0, iy0, ix1, iy1))
            pth.setFillType(sk.PathFillType.kEvenOdd)
            c.drawPath(pth, paint(TILE_INK, 0.62 * p))
            c.restore()
        L = 0.17 * s
        pen = paint(TEXT, 1.0, stroke=7)
        pen.setStrokeCap(sk.Paint.kSquare_Cap)
        for (ax, ay, kx, ky) in ((ix0, iy0, 1, 1), (ix1, iy0, -1, 1), (ix0, iy1, 1, -1), (ix1, iy1, -1, -1)):
            c.drawLine(ax, ay, ax + kx * L, ay, pen)
            c.drawLine(ax, ay, ax, ay + ky * L, pen)
    return fn


def verb_redact(f, on):
    def fn(c, cx, cy, w0, h0):
        s = w0
        xl = cx - 0.33 * s
        ys = [-0.24, -0.08, 0.08, 0.24]
        ws = [0.62, 0.48, 0.66, 0.40]
        for y, wd in zip(ys, ws):
            c.drawRRect(cm.rrect(xl, cy + y * s - 0.026 * s, wd * s, 0.052 * s, 0.026 * s), paint(TILE_INK, 0.32))
        for k, (li, t) in enumerate(((0, 0.0), (1, 1.5), (3, 3.0))):
            q = arrive(f, on + 0.5 + t, on + 2.5 + t, 2)
            if q <= 0.002:
                continue
            y, wd = ys[li], ws[li] + 0.04
            bh = 0.115 * s * lerp(1.6, 1.0, q)
            bw = wd * s * lerp(1.25, 1.0, q)
            bx = xl - 0.02 * s - (bw - wd * s) / 2
            c.drawRRect(cm.rrect(bx, cy + y * s - bh / 2, bw, bh, 0.02 * s), paint(TILE_INK, q))
    return fn


def verb_format(f, on):
    sp = spring(f, on + 2, on + 13, freq=2.0, damp=5.0)

    def fn(c, cx, cy, w0, h0):
        s = w0
        size = 0.16 * s
        cw = tw(MONO, size, "0", 700)
        one = '{"a":1}'
        x1 = cx - len(one) * cw / 2
        # single-line positions -> indented positions
        pieces = [("{", (x1, 0.0), (cx - 3.0 * cw, -0.22 * s)),
                  ('"a": 1' if sp > 0.5 else '"a":1', (x1 + cw, 0.0), (cx - 1.4 * cw, 0.0)),
                  ("}", (x1 + 6 * cw, 0.0), (cx - 3.0 * cw, 0.22 * s))]
        for sstr, (ax, ay), (bx, by) in pieces:
            x = lerp(ax, bx, sp)
            y = cy + lerp(ay, by, sp)
            text(c, sstr, x, y + cap_height(MONO, size, 700) / 2, MONO, size, TILE_INK, 1.0, wght=700)
    return fn


def verb_trim(f, on):
    hp = arrive(f, on + 1, on + 4, 3)
    drop = ph(f, on + 3.5, on + 11)

    def fn(c, cx, cy, w0, h0):
        s = w0
        n = 19
        x0, x1 = cx - 0.38 * s, cx + 0.38 * s
        lim = lerp(0.44 * s, 0.215 * s, hp)
        for k in range(n):
            x = lerp(x0, x1, k / (n - 1))
            amp = 0.06 + 0.40 * abs(math.sin(k * 1.7 + 0.4) * math.sin(k * 0.61 + 1.3)) ** 0.8
            bh = amp * s
            out = abs(x - cx) > lim + 2
            yo, aa = 0.0, 1.0
            if out:
                yo = 170 * drop * drop
                aa = 1 - drop * drop
            if aa <= 0.01:
                continue
            c.drawRRect(cm.rrect(x - 0.016 * s, cy - bh / 2 + yo, 0.032 * s, bh, 0.016 * s),
                        paint(CORAL if out and drop > 0 else TILE_INK, aa))
        for kx in (-1, 1):
            hx = cx + kx * lim
            pen = paint(TILE_INK, 1.0, stroke=7)
            c.drawLine(hx, cy - 0.30 * s, hx, cy + 0.30 * s, pen)
            c.drawLine(hx, cy - 0.30 * s, hx - kx * 18, cy - 0.30 * s, pen)
            c.drawLine(hx, cy + 0.30 * s, hx - kx * 18, cy + 0.30 * s, pen)
    return fn


def draw_protect(c, f, on):
    cx, cy, s = V_CX, V_CY, V_S
    t_land = on + 4
    sq = wobble(f, t_land, 0.15, hz=3.4, decay=7)
    jtile(c, cx, cy, s, s, SUN, sq=sq, content=icon_content("file-text", a=0.35))
    # the lock drops on
    q = depart(f, on, t_land, 2.0)
    ly = lerp(cy - 250, cy + 6, q) if f < t_land else cy + 6
    lsq = motion_sq(0, (250 / 4) * 2 * q, k=0.003) if f < t_land else wobble(f, t_land, 0.2, hz=4, decay=8)
    jtile(c, cx, ly, 0.50 * s, 0.50 * s, TILE_INK, sq=lsq, gloss=0.5,
          content=lambda c_, x, y, w0, h0: draw_icon(c_, "lock", x, y, 0.56 * w0, SUN, 1.0, stroke=2.4))


def draw_watermark(c, f, on):
    """The last verb: a faint diagonal DRAFT sweeps in over the plus tile, then clears while the
    tile eases to the exact handoff pose. Drawn with common.tile so f479 matches WALL exactly."""
    cx, cy, _ = cm.OPEN_LAST
    s = lerp(V_S, cm.OPEN_LAST[2], travel(f, on + 6, on + 12, 2.0))
    sq = (wobble(f, on + 4, 0.08, hz=4, decay=9) + 0.05 * math.sin(math.pi * ph(f, on + 6, on + 12))) \
        * (1 - smooth(f, on + 9, on + 13))
    cm.tile(c, cx, cy, s, SUN, sq=sq, icon="plus")
    sweep = arrive(f, on + 0.5, on + 4, 3)
    a = 0.40 * smooth(f, on + 0.5, on + 2.5) * (1 - smooth(f, on + 9, on + 12.5))
    if a <= 0.002:
        return
    shape = jshape(cx, cy, s, s, sq)
    c.save()
    c.clipPath(shape, doAntiAlias=True)
    d = lerp(-1.0, 0.0, sweep) * s
    c.translate(cx + d * 0.7, cy - d * 0.7)
    c.rotate(-35)
    ctext(c, "DRAFT", 0, 0, SANS, 0.25 * s, TILE_INK, a, wght=850)
    c.drawLine(-0.62 * s, 0.17 * s, 0.62 * s, 0.17 * s, paint(TILE_INK, a * 0.7, stroke=3))
    c.drawLine(-0.62 * s, -0.17 * s, 0.62 * s, -0.17 * s, paint(TILE_INK, a * 0.7, stroke=3))
    c.restore()


# ================================================================= frame


def stage(c, f):
    if f < 121:
        draw_drop(c, f)
    draw_compress(c, f)
    if f < 180:
        draw_photo(c, f)
    if f < 24:
        droplets(c, f, PLUS_POP, PLUS[0], PLUS[1] + PLUS[2] / 2 - 20, SUN, n=14, reach=260, r0=12, dur=13,
                 seed=3, spread_y=0.32)
    draw_merge(c, f)
    draw_clean(c, f)
    draw_sign(c, f)
    draw_verbs(c, f)


def draw(c, f):
    cm.background(c, f)
    stage(c, f)
    cm.headline(c, f)
    cm.finish(c, f)


# ================================================================= edit + sound
CUTS = [375, 390, 405, 420, 435, 450, 465]          # verb content swaps (keep blur samples on one side)
FAST = [(0, 12), (15, 32), (44, 62), (104, 121), (164, 190), (226, 242), (290, 303), (349, 358)]

SOUND_CUES = [
    (0, "whoosh", "f0 already falling: photo.jpg drops toward the drop card"),
    (9, "pop", "the falling photo presses the card's '+' tile flat and it pops into SUN beads"),
    (11, "land", "photo lands on the drop card, big squash (amp .28), card jiggles"),
    (12, "chip", "Image chip lights coral"),
    (16, "swipe", "report.pdf tossed in from the left"),
    (31, "land", "PDF lands on its corner and rocks flat (amp .20)"),
    (32, "chip", "PDF chip lights blue"),
    (45, "swipe", "contacts.csv arcs in from the right"),
    (61, "land", "CSV lands tilted the other way (amp .24)"),
    (62, "chip", "CSV chip lights lime"),
    (91, "land", "all three hop on the beat and land (91/92/91)", {"db": -4}),
    (104, "whoosh", "PDF and CSV jump out of frame, the card folds away, the photo hops up"),
    (120, "land", "the photo lands big in the middle for Compress"),
    (126, "squish", "Image Compressor presses the photo (f126-140)"),
    (140, "wobble", "photo springs back smaller, 280 -> 200"),
    (134, "tick", "size reading rolls down", {"db": -6}),
    (148, "tick", "lands on 980 KB"),
    (166, "whoosh", "photo hops and drops out the bottom; two PDF tiles slide in from the sides"),
    (204, "merge", "the gooey neck closes, the two PDFs fuse"),
    (210, "wobble", "one tile relaxes: 8 pages"),
    (227, "swipe", "merged PDF flung off right, CSV arcs in from the left"),
    (241, "land", "CSV lands (amp .22)"),
    (246, "swipe", "CSV opens into a 7-row table"),
    (259, "chip", "two duplicate rows tint coral"),
    (268, "pop", "duplicate row 3 pops"),
    (271, "pop", "duplicate row 6 pops"),
    (274, "swipe", "rows close up", {"db": -6}),
    (281, "chip", "'2 duplicates removed'"),
    (286, "whoosh", "table folds away up, then the PDF page rises from below (f291-303)"),
    (303, "land", "the page tile settles"),
    (310, "scribble", "signature writes itself along the line (f310-340)"),
    (343, "snap", "lime check badge snaps on"),
    (355, "pop", "the signed page pops, the SUN verb tile springs out"),
    (364, "chip", "Convert: JPG flips to PNG"),
    (379, "snap", "Resize: the tile snaps small inside its old outline"),
    (394, "snap", "Crop: crop marks bite the corners"),
    (408, "snap", "Redact: three black bars slam on"),
    (423, "chip", "Format: {\"a\":1} springs open"),
    (439, "chip", "Trim: handles close, the waveform's ends drop"),
    (454, "snap", "Protect: the lock lands, big wobble"),
    (471, "chip", "Watermark: DRAFT sweeps in over the plus"),
]
SOUND_CUES.sort(key=lambda x: x[0])
