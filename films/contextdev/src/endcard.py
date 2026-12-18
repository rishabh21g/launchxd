"""End card, f960-1200 (bars 9-10): the drop, the lockup, the line, the CTA, a still tail.

f960      THE DROP. The mark (resting pose from rush.py: h150 at 960,470) pops 1.0 -> 1.12 -> 1.0
          (damped), light flares in its own silhouette and blooms around it, a ring of grid dots
          rides out from it across the field, and the field exhales back to full. On the same hit
          the circle does the site's hover: rolls right into the notch with the springy lift
          (cubic-bezier(.34,1.8,.64,1), 560 ms) so the mark closes into a solid square.
f988-1022 the mark travels left/up and scales to its lockup size (h112) while "Context.dev"
          (96 px Medium) slides out from behind it under a mask at the mark's right edge.
f996-1030 the circle rolls back out of the notch (the site's un-hover, same curve).
f1008     "Search & scrape infrastructure for AI products and agents" racks in word by word.
f1032     "Start for free" pill pops; f1040 context.dev (small) under it.
f1110+    locked: every move has finished; field drift and grain are frozen too.
"""
import math
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import (W, H, PITCH, BLUE, BLUE_60, BLUE_70, WHITE, TEXT, TEXT_2, TEXT_3, SANS,
                    paint, text, smooth, ph, arrive, lerp, travel, tw, cap_height, col)
import finale as fn

T0 = float(cm.DROP)
T_STILL = fn.T_STILL

# ---------------------------------------------------------------- layout
MARK_H_END = 112.0
WORD_SIZE = 96
GAP = 50.0
LINE = "Search & scrape infrastructure for AI products and agents"
LINE_SIZE = 40
PILL_SIZE = 24
URL = "context.dev"
URL_SIZE = 24

LOCK_Y = 402.0                     # lockup centre (mark centre = wordmark cap centre)
LINE_Y = LOCK_Y + 140.0            # cap centre of the hero line
PILL_Y = LINE_Y + 98.0
URL_Y = PILL_Y + 72.0

# ---------------------------------------------------------------- timing
T_OUT = 996.0                      # circle rolls back out
T_MOVE = (988.0, 1022.0)           # mark travels to the lockup
T_WORD = 994.0
T_LINE = 1008.0
T_PILL = 1032.0
T_URL = 1040.0


@lru_cache(maxsize=None)
def ink_bounds(s, name, size, wght, tracking=0.0):
    """Exact ink extent (left, top, right, bottom) of a string drawn at x=0 on baseline 0."""
    pad = int(size * 2)
    wdt = int(tw(name, size, s, wght) + 2 * pad)
    surf = sk.Surface(wdt, int(size * 3))
    c = surf.getCanvas()
    c.clear(sk.ColorTRANSPARENT)
    text(c, s, pad, size * 2, name, size, "FFFFFF", 1.0, wght=wght, tracking=tracking)
    a = surf.makeImageSnapshot().toarray()[:, :, 3]
    ys, xs = np.where(a > 8)
    return xs.min() - pad, ys.min() - size * 2, xs.max() + 1 - pad, ys.max() + 1 - size * 2


@lru_cache(maxsize=1)
def lockup():
    """(mark centre x, wordmark x) for the final, optically centred lockup."""
    mark_w = cm.MARK_W / cm.MARK_H * MARK_H_END
    l, _, r, _ = ink_bounds("Context.dev", SANS, WORD_SIZE, 500, -0.01 * WORD_SIZE)
    total = mark_w + GAP + (r - l)
    left = W / 2 - total / 2
    return left + mark_w / 2, left + mark_w + GAP - l


# ---------------------------------------------------------------- the mark's motion
def pop(f):
    return 1 + 0.12 * fn.damped(f - T0, 10.0, 7.0)


def roll(f):
    return fn.hover(ph(f, T0, T0 + fn.HOVER_F)) - fn.hover(ph(f, T_OUT, T_OUT + fn.HOVER_F))


def mark_pose(f):
    mx, _ = lockup()
    m = travel(f, *T_MOVE, p=2.6)
    cx = lerp(fn.MARK_CX, mx, m)
    cy = lerp(fn.MARK_CY, LOCK_Y, m)
    ht = lerp(fn.MARK_HT, MARK_H_END, m) * pop(f)
    return cx, cy, ht


# ---------------------------------------------------------------- the hit
_GX, _GY = np.meshgrid(PITCH * 0.5 + PITCH * np.arange(cm.COLS), PITCH * 0.5 + PITCH * np.arange(cm.ROWS))
_GX, _GY = _GX.ravel(), _GY.ravel()
_GD = np.hypot(_GX - fn.MARK_CX, _GY - fn.MARK_CY)
_GH = np.array([cm.hash01(int(x), int(y), 31) for x, y in zip(_GX, _GY)])


def ripple(c, f):
    """A ring of grid dots rides out from the mark on the hit (light passing through the field)."""
    for delay, amp in ((0.0, 0.85), (5.0, 0.35)):
        p = ph(f, T0 + delay, T0 + delay + 44)
        if p <= 0 or p >= 1:
            continue
        r = 70 + 1500 * (1 - (1 - p) ** 2.2)
        w = 22 + 40 * p
        a = amp * (1 - p) ** 1.4
        sel = np.nonzero(np.abs(_GD - r) < w)[0]
        for j in sel:
            k = 1 - abs(_GD[j] - r) / w
            if _GH[j] > 0.35 + 0.4 * p:          # break the ring up like the field's own dots
                continue
            c.drawCircle(float(_GX[j]), float(_GY[j]), cm.DOT_R, paint(BLUE if _GH[j] > 0.08 else BLUE_60, a * k * k))


def bloom(c, f, cx, cy, ht):
    a = 1 - arrive(f, T0, T0 + 34, 2.0)
    if a <= 0.004:
        return
    r = ht * lerp(1.2, 2.6, arrive(f, T0, T0 + 34, 3))
    sh = sk.GradientShader.MakeRadial((cx, cy), r, [col(BLUE_60, 0.42 * a), col(BLUE, 0.16 * a), col(BLUE, 0)],
                                      [0.0, 0.45, 1.0])
    p = sk.Paint(Shader=sh, AntiAlias=True)
    p.setBlendMode(sk.BlendMode.kPlus)
    c.drawCircle(cx, cy, r, p)


# ---------------------------------------------------------------- type
def wordmark(c, f, cx, cy, ht):
    if f < T_WORD - 0.5:
        return
    _, tx = lockup()
    k = arrive(f, T_WORD, T_WORD + 26, 4)
    a = smooth(f, T_WORD - 0.5, T_WORD + 8)
    edge = cx + cm.MARK_W / cm.MARK_H * ht / 2 + 6      # the mark's right edge
    c.save()
    c.clipRect(sk.Rect.MakeLTRB(edge, 0, W, H))
    y = LOCK_Y + cap_height(SANS, WORD_SIZE, 500) / 2
    cm.wordmark(c, tx - 120 * (1 - k), y, WORD_SIZE, a)
    c.restore()


def hero_line(c, f):
    if f < T_LINE - 0.5:
        return
    words = LINE.split(" ")
    space = tw(SANS, LINE_SIZE, " ")
    x = W / 2 - tw(SANS, LINE_SIZE, LINE) / 2
    y = LINE_Y + cap_height(SANS, LINE_SIZE) / 2
    for i, wd in enumerate(words):
        t = T_LINE + 1.1 * i
        k = arrive(f, t, t + 14, 3)
        a = smooth(f, t - 0.5, t + 8)
        text(c, wd, x, y + 18 * (1 - k), SANS, LINE_SIZE, TEXT, a, blur=5 * (1 - k))
        x += tw(SANS, LINE_SIZE, wd) + space


def cta(c, f):
    if f >= T_PILL - 0.5:
        s = lerp(0.88, 1.0, cm.overshoot(f, T_PILL, T_PILL + 16, 2.2))
        a = smooth(f, T_PILL - 0.5, T_PILL + 5)
        c.save()
        c.translate(W / 2, PILL_Y)
        c.scale(s, s)
        cm.pill_button(c, 0, 0, "Start for free", PILL_SIZE, a)
        c.restore()
    if f >= T_URL - 0.5:
        k = arrive(f, T_URL, T_URL + 14, 3)
        a = smooth(f, T_URL - 0.5, T_URL + 10)
        text(c, URL, W / 2, URL_Y + cap_height(SANS, URL_SIZE) / 2 + 10 * (1 - k), SANS, URL_SIZE, TEXT_3, a,
             "center")


def calm(c, f):
    """The field quiets behind the type (the site keeps its centre calm): an ink ellipse that
    rises as the lockup sets, so the drop itself keeps the full field."""
    a = 0.88 * smooth(f, 988.0, 1040.0)
    if a <= 0.003:
        return
    cy = (LOCK_Y - MARK_H_END / 2 + URL_Y) / 2
    m = sk.Matrix()
    m.setScale(1.0, 0.36)
    m.postTranslate(W / 2, cy)
    sh = sk.GradientShader.MakeRadial((0, 0), 900, [col(cm.INK, a), col(cm.INK, a), col(cm.INK, 0)],
                                      [0.0, 0.55, 1.0], sk.TileMode.kClamp, 0, m)
    c.drawRect(sk.Rect.MakeWH(W, H), sk.Paint(Shader=sh))


# ---------------------------------------------------------------- frame
def field(c, f):
    z = lerp(0.985, 1.0, arrive(f, T0, T0 + 16, 3))
    c.save()
    c.translate(fn.MARK_CX, fn.MARK_CY)
    c.scale(z, z)
    c.translate(-fn.MARK_CX, -fn.MARK_CY)
    cm.background(c, fn.field_time(f), cm.ENERGY(f))
    c.restore()


def draw(c, f):
    f = min(f, T_STILL - 0.5)      # every move has finished by T_STILL; locked from f1110 (whole shutter)
    field(c, f)
    ripple(c, f)
    calm(c, f)
    cx, cy, ht = mark_pose(f)
    r = roll(f)
    bloom(c, f, cx, cy, ht)
    cm.draw_mark(c, cx, cy, ht, roll=r, lift=r)
    fn.glint(c, cx, cy, ht, 0.5 * (1 - smooth(f, T0, T0 + 7)), 5.0, roll=r, lift=r)
    wordmark(c, f, cx, cy, ht)
    hero_line(c, f)
    cta(c, f)
    cm.finish(c, f)


FAST = [(958, 1036)]
SOUND_CUES = [
    (960.0, "impact", "THE DROP: the mark pops (1.12) and the circle rolls into the notch"),
    (960.0, "bloom", "light in the mark + a ring of grid dots rides out across the field"),
    (976.0, "snap", "the circle seats in the notch (springy overshoot peaks ~f977)"),
    (1003.0, "whoosh", "mark slides left to the lockup (peak speed ~f1005), circle rolls back out"),
    (1016.0, "snap", "'Context.dev' set beside the mark"),
    (1032.0, "pop", "'Start for free' pill"),
]
