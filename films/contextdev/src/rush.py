"""Rush, f720-960 (bars 7-8): every remaining endpoint streams, then collapses into the mark.

f720      build.py leaves 12 dot dashes at y = 300 + 46n (x 648..1272). They are the log's past:
          op 21 condenses from dots below them and the whole log steps up one row (46 px).
f720-840  ops 21-36, one row per 1/4 beat. Each row condenses from dots at y852, steps up into
          the current slot (y806, bright), dims as it ages and falls back to a dot dash, which
          fades out before y262 (the headline owns y<230). The stepping turns continuous
          over f780-840.
f840-900  ops 37-52, one row per 1/8 beat: a continuous stream at ~12 px/f with directional
          (vertical) blur. The 52nd row lands at f896.
f900-930  collapse: every row drops to dots (text gone by f904) that keep their upward momentum,
          then curve into the mark: older rows fill the square, the three newest rows the
          circle. Dots land f916-927, fuse into the solid mark by f930.
f930-960  inhale: the field slows to a quarter and dims, pulled 1.5% toward the mark; the mark
          draws in 4% (f930-952) and releases back to rest on f959. Chip fades f930-940.
f959      exactly draw_mark(c, 960, 470, 150, roll=0, lift=0) over the background.
"""
import math
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import (W, H, PITCH, DOT_R, BLUE, BLUE_60, BLUE_70, DOT_ON, WHITE, CODE_FG, TEXT_3,
                    INK_2, HAIR, SANS, MONO, DOTO, METHOD_COL, paint, text, rrect, smooth, ph,
                    arrive, lerp, mixhex, hash01, tw, cap_height, col)
import finale as fn

T0 = 720.0
T_FAST = 840.0
T_COLLAPSE = 900.0
T_INHALE = 930.0
T_END = 960.0

OPS = cm.SCHEDULE[20:]               # ops 21-52
STARTS = [s[0] for s in OPS]
N = len(OPS)                         # 32

# ---------------------------------------------------------------- the log's geometry
ROW_DY = 46.0
Y_SLOT = 806.0                       # the current op's row (y = 300 + 46*11)
Y_IN = Y_SLOT + ROW_DY               # where a new row condenses
FADE_Y = (262.0, 344.0)              # rows are gone at FADE_Y[0], whole from FADE_Y[1]
PAST_X0 = 648.0                      # the handoff dashes: 40 dots at 648 + 16 i

CNT_SIZE, M_SIZE, P_SIZE = 28, 16, 26
PILL_W, PILL_H = 84, 30
X_PILL_OFF = 54
X_PATH_OFF = X_PILL_OFF + PILL_W + 16


def _layout():
    ws = [X_PATH_OFF + tw(MONO, P_SIZE, p) for _, _, p, _ in OPS]
    span = 0.5 * (max(ws) + sum(ws) / len(ws))      # centre the column between its mean and widest
    return round(W / 2 - span / 2), ws


X0, ROW_W = _layout()

# ---------------------------------------------------------------- timing helpers


def interval(k):
    if k < 0:
        return 7.5
    return (STARTS[k + 1] if k + 1 < N else T_COLLAPSE) - STARTS[k]


def scroll(f):
    """How many rows the log has stepped up (0 at f720, 32 at f900). Stepped (each row lands in
    ~90% of its slot) until f780, then blends into a continuous stream by f840."""
    if f <= T0:
        return 0.0
    if f >= T_COLLAPSE:
        return P_END
    k = 0
    for i, s in enumerate(STARTS):
        if f >= s:
            k = i
    a, b = STARTS[k], STARTS[k] + interval(k)
    x = (f - a) / (b - a)
    stepped = 1 - (1 - min(1.0, x / 0.9)) ** 2.2
    c = smooth(f, 780, 840)
    # continuous: the current row crosses the slot mid-interval (half a row of lead)
    return k + lerp(stepped, x + 0.5, c)


P_END = float(N) + 0.5                # scroll() at f900


def speed(f):
    """Upward speed of the log in px/frame (for the directional blur)."""
    if f >= T_COLLAPSE or f <= T0:
        return 0.0
    return (scroll(min(T_COLLAPSE - 1e-3, f + 0.2)) - scroll(max(T0, f - 0.2))) / 0.4 * ROW_DY


def row_y(k, P):
    return Y_IN - ROW_DY * (P - k)


AGE_DOTS = 6.4                        # rows older than this fall back to dot dashes


def top_fade(y):
    return smooth(y, FADE_Y[0], FADE_Y[1])


# ---------------------------------------------------------------- dots of a row


def row_dots(k):
    """x positions of row k's dash (field pitch). Past rows keep the handoff dash."""
    if k < 0:
        return [PAST_X0 + PITCH * i for i in range(40)]
    n = int((ROW_W[k] - 6) // PITCH) + 1
    return [X0 + 6 + PITCH * i for i in range(n)]


def dot_kind(k, i):
    return BLUE if hash01(k + 40, i, 5) > 0.86 else DOT_ON


def draw_dot(c, x, y, h, a, r=DOT_R):
    if a > 0.003:
        c.drawCircle(x, y, r, paint(h, a))


# ---------------------------------------------------------------- one row of the log


def draw_row(c, f, k, P):
    y = row_y(k, P)
    if y < FADE_Y[0] or y > Y_IN + 120:
        return
    A = P - k                              # 0 while forming at Y_IN, 1 in the slot, older above
    tf = top_fade(y)
    xs = row_dots(k)
    n = len(xs)

    if k < 0:                             # the handoff dashes: already the log's past
        for i, x in enumerate(xs):
            draw_dot(c, x, y, dot_kind(k, i), tf)
        return

    s = STARTS[k]
    iv = interval(k)
    lead = 0.0 if k == 0 else 0.4 * iv
    # 1) condense: dots rise from below into the dash
    q = ph(f, s - lead, s + 0.3 * iv)
    on = smooth(f, s + 0.1 * iv, s + 0.5 * iv)          # text resolves from the dots
    if q > 0 and on < 1:
        e = arrive(q, 0, 1, 3)
        for i, x in enumerate(xs):
            jx = (hash01(k, i, 1) - 0.5) * 70
            jy = 18 + 34 * hash01(k, i, 2)
            a = smooth(q, 0, 0.35) * (1 - on) * tf
            draw_dot(c, x + jx * (1 - e), y + jy * (1 - e), BLUE if hash01(k, i, 3) > 0.6 else DOT_ON, a)
    # 2) the row itself, bright while current, dimming as it ages
    dim = 1 - 0.45 * smooth(A, 1.5, 3.4)
    gone = smooth(A, AGE_DOTS, AGE_DOTS + 1.8)
    ta = on * dim * (1 - gone) * tf
    if ta > 0.003:
        blur = 3.0 * (1 - on)
        _, m, path, _ = OPS[k]
        hot = 1 - smooth(A, 1.1, 1.8)                    # the current row is white, older CODE_FG
        cy = y
        text(c, f"{21 + k:02d}", X0, cy + cap_height(DOTO, CNT_SIZE, 700) / 2, DOTO, CNT_SIZE,
             mixhex(TEXT_3, BLUE_70, hot), ta, wght=700, blur=blur)
        mc = METHOD_COL.get(m, BLUE_70)
        px = X0 + X_PILL_OFF
        c.drawRRect(rrect(px, cy - PILL_H / 2, PILL_W, PILL_H, 7), paint(mc, (0.12 + 0.1 * hot) * ta))
        c.drawRRect(rrect(px, cy - PILL_H / 2, PILL_W, PILL_H, 7), paint(mc, 0.5 * ta, stroke=1.2))
        text(c, m, px + PILL_W / 2, cy + cap_height(MONO, M_SIZE, 600) / 2, MONO, M_SIZE, mc, ta,
             "center", wght=600, blur=blur)
        text(c, path, X0 + X_PATH_OFF, cy + cap_height(MONO, P_SIZE) / 2, MONO, P_SIZE,
             mixhex(CODE_FG, WHITE, hot), ta, blur=blur)
    # 3) aged: the row falls back to a dot dash, left to right
    if A > AGE_DOTS - 0.1:
        for i, x in enumerate(xs):
            t = AGE_DOTS + 1.2 * i / max(1, n - 1)
            a = smooth(A, t, t + 0.5) * tf
            draw_dot(c, x, y, dot_kind(k, i), a)


def slot_bar(c, f):
    """A fixed, quiet 'current' slot the rows step through (the log's cursor)."""
    a = smooth(f, T0, T0 + 10) * (1 - smooth(f, T_COLLAPSE, T_COLLAPSE + 6))
    if a <= 0.003:
        return
    x0, x1 = X0 - 22, X0 + max(ROW_W) + 22
    c.drawRRect(rrect(x0, Y_SLOT - 21, x1 - x0, 42, 9), paint(INK_2, 0.9 * a))
    c.drawRRect(rrect(x0, Y_SLOT - 21, x1 - x0, 42, 9), paint(HAIR, a, stroke=1.2))
    c.drawRRect(rrect(x0 - 1, Y_SLOT - 12, 3, 24, 1.5), paint(BLUE, a))


def stream(c, f):
    P = scroll(f)
    v = speed(f)
    gain = lerp(0.08, 0.3, smooth(f, 760, 850)) + 0.32 * smooth(f, 856, 892)
    sig = min(9.0, gain * v)            # the smear grows with the ramp: a stream by f880
    layer = sig > 0.35
    if layer:
        p = sk.Paint()
        p.setImageFilter(sk.ImageFilters.Blur(0.05, sig))
        c.saveLayer(sk.Rect.MakeLTRB(X0 - 60, FADE_Y[0] - 30, X0 + max(ROW_W) + 60, Y_IN + 140), p)
    k_lo = max(-12, int(P) - 14)
    for k in range(k_lo, min(N, int(P) + 2)):
        draw_row(c, f, k, P)
    if layer:
        c.restore()


# ---------------------------------------------------------------- the collapse
V_UP = ROW_DY / 3.75                 # the stream's speed at f900, px/frame
CIRCLE_SHARE_ROWS = 3                # the three newest rows become the circle


@lru_cache(maxsize=1)
def collapse_plan():
    """Dots at f900 -> targets inside the mark (resting pose, h150 at 960,470)."""
    P = P_END
    src = []                         # (k, i, x, y, alpha0)
    for k in range(N - 13, N):
        y = row_y(k, P)
        tf = top_fade(y)
        if tf <= 0.02:
            continue
        for i, x in enumerate(row_dots(k)):
            src.append((k, i, x, y, tf))
    circ = [d for d in src if d[0] >= N - CIRCLE_SHARE_ROWS]
    sq = [d for d in src if d[0] < N - CIRCLE_SHARE_ROWS]

    s, ox, oy = fn.mark_frame(fn.MARK_CX, fn.MARK_CY, fn.MARK_HT)
    path = cm.mark_square()
    ccx, ccy, cr = ox + cm.CIRCLE_C[0] * s, oy + cm.CIRCLE_C[1] * s, cm.CIRCLE_R * s
    inset = 2.4

    def in_sq(x, y):
        return all(path.contains((x + dx - ox) / s, (y + dy - oy) / s)
                   for dx, dy in ((0, 0), (inset, 0), (-inset, 0), (0, inset), (0, -inset)))

    def in_c(x, y):
        return math.hypot(x - ccx, y - ccy) <= cr - inset

    def lattice(test, x0, y0, x1, y1, sp):
        pts = []
        j = 0
        y = y0 + sp / 2
        while y < y1:
            x = x0 + sp / 2 + (sp / 2 if j % 2 else 0)
            while x < x1:
                if test(x, y):
                    pts.append((x, y))
                x += sp
            y += sp * 0.866
            j += 1
        return pts

    def fit(test, box, n):
        lo, hi = 2.0, 40.0
        for _ in range(30):
            m = (lo + hi) / 2
            if len(lattice(test, *box, m)) >= n:
                lo = m
            else:
                hi = m
        pts = lattice(test, *box, lo)
        idx = np.round(np.linspace(0, len(pts) - 1, n)).astype(int)
        pts = [pts[i] for i in idx]
        return pts, lo

    sq_box = (ox + 260.5 * s, oy, ox + cm.MARK_W * s, oy + 511.83 * s)
    c_box = (ccx - cr, ccy - cr, ccx + cr, ccy + cr)
    t_sq, sp_sq = fit(in_sq, sq_box, len(sq))
    t_c, sp_c = fit(in_c, c_box, len(circ))
    # rank-match: rows top->bottom into the shape top->bottom
    sq.sort(key=lambda d: (d[0], d[2]))
    t_sq.sort(key=lambda p: (round(p[1], 1), p[0]))
    circ.sort(key=lambda d: (d[0], d[2]))
    t_c.sort(key=lambda p: (round(p[1], 1), p[0]))
    plan = []
    for group, tg, sp, is_c in ((sq, t_sq, sp_sq, False), (circ, t_c, sp_c, True)):
        for d, t in zip(group, tg):
            k, i, x, y, a0 = d
            h = hash01(k, i, 77)
            dist = math.hypot(t[0] - x, t[1] - y)
            dur = 15.0 + 0.012 * dist + 4.0 * h + (3.0 if is_c else 0.0)
            plan.append((x, y, t[0], t[1], a0, dur, sp, dot_kind(k, i), k))
    return plan


def _hermite(s, t, v0, u):
    h00 = 2 * u ** 3 - 3 * u ** 2 + 1
    h10 = u ** 3 - 2 * u ** 2 + u
    h01 = -2 * u ** 3 + 3 * u ** 2
    return h00 * s + h10 * v0 + h01 * t


def collapse(c, f):
    """f900-931: the rows' dots fly into the mark and fuse."""
    plan = collapse_plan()
    x = f - T_COLLAPSE
    # the text of the rows still readable at f900 drops to dots while still drifting up
    if x < 6:
        P = P_END + x * V_UP / ROW_DY
        c.save()
        for k in range(N - 9, N):
            y = row_y(k, P)
            A = P - k
            dim = 1 - 0.45 * smooth(A, 1.5, 3.4)
            ta = dim * (1 - smooth(A, AGE_DOTS, AGE_DOTS + 1.8)) * (1 - smooth(f, T_COLLAPSE, T_COLLAPSE + 4))
            if ta > 0.003:
                _, m, path, _ = OPS[k]
                text(c, path, X0 + X_PATH_OFF, y + cap_height(MONO, P_SIZE) / 2, MONO, P_SIZE,
                     CODE_FG, ta, blur=2 + 4 * ph(f, T_COLLAPSE, T_COLLAPSE + 4))
        c.restore()
    fuse = smooth(f, 921.0, 930.0)
    landed_clip = None
    late = []
    for (sx, sy, tx, ty, a0, dur, sp, kind, k) in plan:
        u = min(1.0, x / dur)
        # keeps its upward momentum, then curves in and settles (zero velocity on arrival)
        px = _hermite(sx, tx, 0.0, u)
        py = _hermite(sy, ty, -V_UP * dur * 0.9, u)
        a = lerp(a0, 1.0, smooth(u, 0, 0.3)) * (1 - smooth(f, 925.0, 931.0))
        h = mixhex(kind, BLUE, smooth(u, 0.2, 0.9))
        if u >= 1.0:
            r = lerp(DOT_R, sp * 0.66, smooth(x, dur, dur + 5.0))
        else:
            r = DOT_R * lerp(1.0, 0.85, math.sin(math.pi * u))
        if u >= 1.0:
            late.append((px, py, r, a, h))
        else:
            draw_dot(c, px, py, h, a, r)
    # landed dots are clipped to the silhouette, so the edge is crisp while they fill in
    if late:
        c.save()
        s, ox, oy = fn.mark_frame(fn.MARK_CX, fn.MARK_CY, fn.MARK_HT)
        clip = sk.Path(cm.mark_square())
        clip.setFillType(sk.PathFillType.kWinding)
        clip.addCircle(cm.CIRCLE_C[0], cm.CIRCLE_C[1], cm.CIRCLE_R)
        m = sk.Matrix()
        m.setScaleTranslate(s, s, ox, oy)
        clip.transform(m)
        c.clipPath(clip, sk.ClipOp.kIntersect, True)
        for px, py, r, a, h in late:
            draw_dot(c, px, py, h, a, r)
        c.restore()
    cm.draw_mark(c, fn.MARK_CX, fn.MARK_CY, fn.MARK_HT, a=fuse)


# ---------------------------------------------------------------- the inhale
def inhale_scale(f):
    """Draw in 4% (f930-952), then release back to exactly 1.0 on f959 (moving into the pop)."""
    if f <= T_INHALE:
        return 1.0
    if f <= 952.0:
        return 1 - 0.04 * smooth(f, T_INHALE, 952.0)
    return 1 - 0.04 * (1 - ph(f, 952.0, 959.0) ** 2)


def field(c, f):
    e = lerp(cm.ENERGY(f), 0.04, smooth(f, 924.0, 946.0))
    a = 1 - 0.42 * smooth(f, 926.0, 952.0)
    z = 1 - 0.015 * smooth(f, T_INHALE, 958.0)
    c.save()
    c.translate(fn.MARK_CX, fn.MARK_CY)
    c.scale(z, z)
    c.translate(-fn.MARK_CX, -fn.MARK_CY)
    cm.background(c, fn.field_time(f), e, a)
    c.restore()


# ---------------------------------------------------------------- frame
def draw(c, f):
    field(c, f)
    if f < T_COLLAPSE:
        slot_bar(c, f)
        stream(c, f)
    elif f < T_INHALE + 1:
        slot_bar(c, f)
        collapse(c, f)
    else:
        cm.draw_mark(c, fn.MARK_CX, fn.MARK_CY, fn.MARK_HT * inhale_scale(f))
    cm.headline(c, f)
    cm.route_chip(c, f, a=1 - smooth(f, T_INHALE, T_INHALE + 10))
    cm.finish(c, f)


FAST = [(780, 932)]
SOUND_CUES = [
    (720.0, "form", "op 21's row condenses from the handoff dots; the log steps up"),
    (720.0, "riser", "riser runs f720 -> f900 under the stream (ticks from SCHEDULE on top)"),
    (840.0, "whoosh", "gear change: the log goes continuous at 1/8 beat, 'One API key.'"),
    (900.0, "dissolve", "collapse: every row drops to dots and is pulled toward the mark"),
    (921.0, "form", "dots land in the square and fuse (solid by f930)"),
    (927.0, "snap", "the last dots seat the circle; the mark is whole"),
    (930.0, "inhale", "gap f930-960: the field slows/dims, the mark draws in 4%"),
]
