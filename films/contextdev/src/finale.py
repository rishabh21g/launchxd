"""Helpers shared by rush.py and endcard.py (the climax and the ending). Pure functions of f.

field_time(f)  the dot field's clock: it slows for the inhale (f926-960), resumes on the drop and
               eases to a full stop by f1110, so the tail is truly still and the field's phase is
               continuous across the rush -> endcard boundary.
hover(p)       the site's own logo easing, cubic-bezier(0.34, 1.8, 0.64, 1), 560 ms.
"""
import math
from functools import lru_cache

import common as cm

# the mark's resting pose at the drop (TREATMENT.md handoff)
MARK_CX, MARK_CY, MARK_HT = 960.0, 470.0, 150.0
DROP = cm.DROP
T_STILL = 1110.0

# ---------------------------------------------------------------- the field's clock
# (frame where a segment starts, speed at its start, speed at its end); speed eases (smoothstep)
# from start value to end value across the segment, then holds until the next one.
_SEGS = [
    (926.0, 946.0, 1.0, 0.25),     # inhale: the field slows to a quarter
    (946.0, 960.0, 0.25, 0.25),
    (960.0, 1040.0, 1.0, 1.0),     # the drop: drift resumes at once
    (1040.0, T_STILL, 1.0, 0.0),   # settle to a dead stop for the still tail
]


def _seg_int(a, b, v0, v1, f):
    """Integral of the speed over [a, min(f, b)] for a smoothstep v0 -> v1 segment."""
    if f <= a:
        return 0.0
    L = b - a
    x = min(1.0, (f - a) / L)
    return L * (v0 * x + (v1 - v0) * (x ** 3 - x ** 4 / 2))


def field_time(f):
    if f <= 926.0:
        return f
    t = 926.0
    for a, b, v0, v1 in _SEGS:
        t += _seg_int(a, b, v0, v1, f)
    return t


# ---------------------------------------------------------------- the site's hover easing
def _bez(t, p1, p2):
    return 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t * t * p2 + t ** 3


@lru_cache(maxsize=4096)
def _hover_q(p):
    lo, hi = 0.0, 1.0
    for _ in range(40):
        m = (lo + hi) / 2
        if _bez(m, 0.34, 0.64) < p:
            lo = m
        else:
            hi = m
    return _bez((lo + hi) / 2, 1.8, 1.0)


def hover(p):
    """cubic-bezier(0.34, 1.8, 0.64, 1) at progress p (0..1). Overshoots to ~1.18."""
    if p <= 0:
        return 0.0
    if p >= 1:
        return 1.0
    return _hover_q(round(p, 5))


HOVER_F = 0.56 * cm.FPS     # 33.6 frames


# ---------------------------------------------------------------- mark geometry (screen space)
def mark_frame(cx, cy, height):
    """(scale, left, top) of draw_mark's transform for a mark centred on (cx, cy)."""
    s = height / cm.MARK_H
    return s, cx - cm.MARK_W * s / 2, cy - cm.MARK_H * s / 2


def mark_bounds(cx, cy, height):
    s, ox, oy = mark_frame(cx, cy, height)
    return ox, oy, ox + cm.MARK_W * s, oy + cm.MARK_H * s


def glint(c, cx, cy, height, a, radius, roll=0.0, lift=0.0, color=cm.WHITE):
    """Additive light in the exact silhouette of the mark (light on it, not a recolour)."""
    if a <= 0.003:
        return
    import skia as sk
    s, ox, oy = mark_frame(cx, cy, height)
    p = cm.paint(color, a, blur=radius / s)
    p.setBlendMode(sk.BlendMode.kPlus)
    c.save()
    c.translate(ox, oy)
    c.scale(s, s)
    circ = sk.Path()
    circ.addCircle(cm.CIRCLE_C[0] + 260.5 * roll, cm.CIRCLE_C[1] - 19.36 * lift, cm.CIRCLE_R)
    u = sk.Op(cm.mark_square(), circ, sk.PathOp.kUnion_PathOp)   # one silhouette: no double light
    c.drawPath(u if u is not None else cm.mark_square(), p)
    c.restore()


def damped(x, period, tau):
    """Damped sine normalised so its first peak is 1 (x in frames from the hit)."""
    if x <= 0:
        return 0.0
    w = math.pi / period
    tp = math.atan(w * tau) / w
    peak = math.exp(-tp / tau) * math.sin(w * tp)
    return math.exp(-x / tau) * math.sin(w * x) / peak
