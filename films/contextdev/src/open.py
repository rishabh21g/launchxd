"""Open, f0-360 (bars 1-3): Scrape, Map, Crawl, Search, Answers.

The web is dots; Context.dev gives them structure. Every result here condenses from grid dots
(cells of the shared 16 px PITCH grid, lifted from the bands or from the previous result) and
dissolves back into dots that either build the next result or rejoin the bands.

Beat sheet (60 fps, beat = 30 f, bar = 120 f):
  f0      already moving: the Context.dev mark, the circle rolling right into the notch on the
          site's own hover curve cubic-bezier(.34,1.8,.64,1) with its springy lift.
  f20     circle seated: the mark is one filled square. It stretches into the hero panel (blue
          darkens to blue-20, the ink field opens like an eye) while the circle peels off the
          corner and rolls along the field into the blue arrow button (lands f34). The dotted
          ring condenses from field dots, the tabs rack in with Scrape active.
  f34     "Scrape any page." (common.headline).  f37-57 example.com types.
  f60     k=2: the arrow is pressed, light runs out of the button and dots lift off the bands.
  f62-78  the box compacts to the top of the stage; the page arrives AS DOTS: a wireframe of the
          real example.com (page frame, title tab, three centred paragraph lines), f70-80.
  f80-98  the wireframe dots stretch into a code card and resolve left-to-right into the page's
          Markdown (example.com's live text) with metadata.title "Example Domain" and the real
          request `"formats": {"markdown": true}`.
  f110    the box and the card dissolve into dots; "example.com" itself flies out of the input
          and becomes the root of a site map (f125).
  f120    Map (GET /v1/web/urls): dots pour down the trunk and run along the branches; rows land
          on a 5-frame pulse f127.5-157.5, each path resolving from dots, dot leaders out to the
          page title.
  f180    Crawl (POST /v1/web/crawl): five paths fly out of the tree into the headers of a fan of
          page cards; the rest of the tree becomes dots that condense into the cards, which
          resolve top-down into Markdown (f190-212).
  f224    the cards dissolve; their dots rebuild the hero box's dotted ring at the top: the box
          returns (f230-242) and on f240 the tab switches Scrape -> Search on the beat.
  f243    the query types, f262 press, four ranked rows condense from dots (f264-290).
  f300    tab -> Answer on the beat; the task types; the rows break into dots and re-form as the
          JSON answer card (json_content + sources), the two cited URLs dock as sources 1 and 2.
  f336    hand-off: the box (f336-346) and the card (diagonal, f338-349) dissolve into dots. Most
          stream down-right into the bands and are gone by f359.5. About 80 from the right half of
          the card are still in flight at f359, spread over x 685-1366, y 450-860, moving ~30 px/f
          toward build.py's Brand mark at (680, 600) (they would land f372-382).
"""
import math
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import *  # noqa: F401,F403

# ================================================================= small helpers


@lru_cache(maxsize=8192)
def _P(h, a8, s20):
    return paint(h, a8 / 255.0, stroke=s20 / 20.0)


def P(h, a=1.0, stroke=0.0):
    """Cached paint (alpha quantised to 1/255, stroke to 1/20 px)."""
    return _P(h, int(round(max(0.0, min(1.0, a)) * 255)), int(round(stroke * 20)))


def cbez(x1, y1, x2, y2):
    """CSS cubic-bezier easing."""
    def f(x):
        if x <= 0:
            return 0.0
        if x >= 1:
            return 1.0
        lo, hi = 0.0, 1.0
        t = x
        for _ in range(30):
            t = (lo + hi) / 2
            bx = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t * t * x2 + t ** 3
            if bx < x:
                lo = t
            else:
                hi = t
        return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t * t * y2 + t ** 3
    return f


HOVER = cbez(0.34, 1.8, 0.64, 1.0)   # the site's logo hover curve (560 ms)


def ease(t, p=2.0):
    if t <= 0:
        return 0.0
    if t >= 1:
        return 1.0
    return t ** p / (t ** p + (1 - t) ** p)


def pulse(f, t, down=1.5, hold=1.0, up=3.5):
    """0..1 press around a click at t."""
    if f < t - down or f > t + hold + up:
        return 0.0
    if f < t:
        return smooth(f, t - down, t)
    if f < t + hold:
        return 1.0
    return 1 - smooth(f, t + hold, t + hold + up)


def gx(i):
    return PITCH * 0.5 + i * PITCH


gy = gx


def toks(c, parts, x, y, name, size, a=1.0, wght=400):
    """Draw [(text, hex), ...] left to right from x on baseline y. Returns the end x."""
    for s, h in parts:
        text(c, s, x, y, name, size, h, a, wght=wght)
        x += tw(name, size, s, wght)
    return x


def mono_base(cy, size):
    """Baseline that puts a mono line's x-height centre on cy (so its dot row sits on the grid)."""
    return cy + size * 0.36


def globe(c, x, y, r, h, a, sw=1.4):
    c.drawCircle(x, y, r, P(h, a, sw))
    c.drawLine(x - r, y, x + r, y, P(h, a, sw * 0.85))
    c.drawOval(sk.Rect.MakeLTRB(x - r * 0.42, y - r, x + r * 0.42, y + r), P(h, a, sw * 0.85))


def traffic(c, x, y, a=1.0):
    for k, h in enumerate(("FF5F57", "FEBC2E", "28C840")):
        c.drawCircle(x + 20 * k, y, 6, P(h, 0.9 * a))


# ================================================================= reveal fronts
class Front:
    """A straight wipe: coordinate s = x*ux + y*uy runs s0 -> s1 over frames t0 -> t1."""

    def __init__(self, t0, t1, s0, s1, u=(1.0, 0.0)):
        n = math.hypot(*u)
        self.t0, self.t1, self.s0, self.s1, self.u = t0, t1, s0, s1, (u[0] / n, u[1] / n)

    def pos(self, f):
        return lerp(self.s0, self.s1, ph(f, self.t0, self.t1))

    def time(self, x, y):
        s = x * self.u[0] + y * self.u[1]
        return self.t0 + (s - self.s0) / (self.s1 - self.s0) * (self.t1 - self.t0)


def reveal(c, bounds, fr, f, soft, keep, fn):
    """Draw fn() masked by a soft wipe. keep='behind': visible where the front has passed
    (a result resolving); keep='ahead': visible where it has not passed yet (dissolving)."""
    s = fr.pos(f)
    u = fr.u
    xs = (bounds.left(), bounds.right())
    ys = (bounds.top(), bounds.bottom())
    cs = [x * u[0] + y * u[1] for x in xs for y in ys]
    lo, hi = min(cs), max(cs)
    if keep == "behind":
        if s - soft >= hi:
            fn()
            return
        if s <= lo:
            return
        a_s, b_s, cols = s - soft, s, [sk.ColorBLACK, sk.ColorTRANSPARENT]
    else:
        if s + soft <= lo:
            fn()
            return
        if s >= hi:
            return
        a_s, b_s, cols = s, s + soft, [sk.ColorTRANSPARENT, sk.ColorBLACK]
    c.saveLayer(bounds, None)
    fn()
    sh = sk.GradientShader.MakeLinear([(u[0] * a_s, u[1] * a_s), (u[0] * b_s, u[1] * b_s)], cols)
    p = sk.Paint(Shader=sh)
    p.setBlendMode(sk.BlendMode.kDstIn)
    c.drawRect(bounds, p)
    c.restore()


def both(c, bounds, fin, fout, f, soft, fn):
    """Resolve with `fin`, dissolve with `fout` (either may be None)."""
    if fout is not None and f >= fout.t0:
        if fin is not None:
            reveal(c, bounds, fout, f, soft, "ahead", lambda: reveal(c, bounds, fin, f, soft, "behind", fn))
        else:
            reveal(c, bounds, fout, f, soft, "ahead", fn)
    elif fin is not None:
        reveal(c, bounds, fin, f, soft, "behind", fn)
    else:
        fn()


# ================================================================= dots: kinds and formations
FORM_ON = mixhex(DOT_ON, BLUE_70, 0.35)    # a formation dot (a little brighter than the field)


def fdot(c, x, y, k, a=1.0, pop=0.0):
    """One resting formation dot. k: on | hot | ring | lead | ('hr', k) hero-ring dot."""
    if a <= 0.003:
        return
    g = 1 + 0.55 * pop
    if isinstance(k, tuple):
        c.drawCircle(x, y, 3.1 * k[1] * g, P(BLUE_70 if pop < 0.05 else mixhex(BLUE_70, WHITE, pop), 0.35 * a + 0.5 * pop * a, 1.1 * k[1]))
        return
    if k == "ring":
        c.drawCircle(x, y, RING_R * g, P(BLUE_80, 0.6 * a, 1.3))
    elif k == "lead":
        c.drawCircle(x, y, 2.2 * g, P(DOT_ON, a))
    elif k == "hot":
        c.drawCircle(x, y, DOT_R * g, P(BLUE, a))
    else:
        c.drawCircle(x, y, DOT_R * g, P(FORM_ON, a))
    if pop > 0.02:
        c.drawCircle(x, y, DOT_R * 0.8 * g, P(WHITE, 0.85 * pop * a))


def mixkind(i, j, seed, ring=0.16, hot=0.14):
    h = hash01(i, j, seed)
    return "hot" if h < hot else "ring" if h < hot + ring else "on"


def row_cells(x0, x1, cy, seed, hold=None, kind=None, step=1):
    i0, j = nearest_cell(x0, cy)
    i1, _ = nearest_cell(x1, cy)
    out = []
    for i in range(i0, i1 + 1, step):
        x, y = cell_xy(i, j)
        out.append((x, y, kind or mixkind(i, j, seed), hold))
    return out


def outline_cells(x0, y0, x1, y1, seed, hold=None, ring=0.55):
    i0, j0 = nearest_cell(x0, y0)
    i1, j1 = nearest_cell(x1, y1)
    cells = [(i, j0) for i in range(i0 + 1, i1)] + [(i, j1) for i in range(i0 + 1, i1)]
    cells += [(i0, j) for j in range(j0 + 1, j1)] + [(i1, j) for j in range(j0 + 1, j1)]
    out = []
    for i, j in cells:
        x, y = cell_xy(i, j)
        out.append((x, y, mixkind(i, j, seed, ring=ring, hot=0.08), hold))
    return out


def dedupe(pts):
    seen, out = set(), []
    for p in pts:
        key = (round(p[0]), round(p[1]))
        if key not in seen:
            seen.add(key)
            out.append(p)
    return out


@lru_cache(maxsize=None)
def band_cells(fr):
    """Grid cells that hold a band dot around frame fr (where dots lift off / rejoin)."""
    out = []
    for j in range(ROWS):
        for i in range(COLS):
            x, y = cell_xy(i, j)
            if 120 < y < 1010:
                s = cm._band_strength(x, y, fr)
                if s > 0.3 and hash01(i, j, 7) < s:
                    out.append((x, y))
    return np.array(out, dtype=np.float64)


def pick_source(fr, x, y, R, pool=90, ymin=None):
    c = band_cells(fr)
    if ymin is not None:
        c = c[c[:, 1] > ymin]
    d = (c[:, 0] - x) ** 2 + (c[:, 1] - y) ** 2
    idx = np.argpartition(d, min(pool, len(d) - 1))[:pool]
    k = idx[int(R.random() * len(idx))]
    return float(c[k, 0]), float(c[k, 1])


def pick_target(fr, x, y, R, direction, reach=420, pool=70):
    c = band_cells(fr)
    dx, dy = direction
    n = math.hypot(dx, dy)
    dx, dy = dx / n, dy / n
    proj = (c[:, 0] - x) * dx + (c[:, 1] - y) * dy
    ok = proj > 120
    cc = c[ok] if ok.sum() > pool else c
    tx, ty = x + dx * reach, y + dy * reach
    d = (cc[:, 0] - tx) ** 2 + (cc[:, 1] - ty) ** 2
    idx = np.argpartition(d, min(pool, len(d) - 1))[:pool]
    k = idx[int(R.random() * len(idx))]
    return float(cc[k, 0]), float(cc[k, 1])


# ================================================================= the particle move
class Move:
    """Dots travelling from formation A to formation B.

    A/B points are (x, y, kind, hold). hold on A: frames the dot is visible at rest before it
    departs (None = from the start of the window: a dot-only formation). hold on B: frames it rests
    after arriving before the crisp UI takes over (None = it stays: a dot structure).
    dep(x, y) / arr(x, y) give each point's departure / arrival frame. A points are paired with B
    points whose arrival fits [dep+min_dur, dep+max_dur] (nearest first); unpaired B points lift
    from the bands, unpaired A points rejoin them."""

    def __init__(self, A, B, dep, arr, seed, window, min_dur=6, max_dur=18, bend=0.22,
                 band_fr=None, out_dir=(0.6, 0.8), via=None, p=2.0, in_dur=(10, 18), out_dur=(9, 16),
                 out_fade=5, end_fade=None, pool=90, out_frac=1.0, src_ymin=None):
        self.window, self.p, self.out_fade, self.end_fade = window, p, out_fade, end_fade
        R = rng(seed)
        bf = band_fr if band_fr is not None else window[0]
        tdA = [dep(a[0], a[1]) for a in A]
        taB = [arr(b[0], b[1]) for b in B]
        order = sorted(range(len(A)), key=lambda i: tdA[i])
        used = [False] * len(A)
        self.P = []
        lo = 0
        for j in sorted(range(len(B)), key=lambda j: taB[j]):
            bx, by = B[j][0], B[j][1]
            ta = taB[j]
            while lo < len(order) and (used[order[lo]] or tdA[order[lo]] < ta - max_dur):
                lo += 1
            best, bd, cnt, k = None, 1e18, 0, lo
            while k < len(order) and cnt < 14:
                i = order[k]
                if not used[i]:
                    if tdA[i] > ta - min_dur:
                        break
                    if tdA[i] >= ta - max_dur:
                        d = (A[i][0] - bx) ** 2 + (A[i][1] - by) ** 2
                        if d < bd:
                            bd, best = d, i
                        cnt += 1
                k += 1
            if best is None:
                sx, sy = pick_source(bf, bx, by, R, pool, src_ymin)
                dur = max(in_dur[0], min(in_dur[1], math.hypot(bx - sx, by - sy) / 55))
                self._add("in", (sx, sy, "on", None), B[j], ta - dur, ta, R, via, bend)
            else:
                used[best] = True
                self._add("pair", A[best], B[j], tdA[best], ta, R, via, bend)
        for i in range(len(A)):
            if not used[i] and R.random() >= out_frac:
                # sink: drift a short way along out_dir and melt into the field
                d = 18 + 46 * R.random()
                tx = A[i][0] + out_dir[0] * d + (R.random() - 0.5) * 16
                ty = A[i][1] + out_dir[1] * d + (R.random() - 0.5) * 16
                self._add("sink", A[i], (tx, ty, "on", None), tdA[i], tdA[i] + 7 + 5 * R.random(), R, None, 0.05)
                used[i] = True
        for i in range(len(A)):
            if not used[i]:
                tx, ty = pick_target(bf, A[i][0], A[i][1], R, out_dir)
                dur = max(out_dur[0], min(out_dur[1], math.hypot(tx - A[i][0], ty - A[i][1]) / 60))
                self._add("out", A[i], (tx, ty, "on", None), tdA[i], tdA[i] + dur, R, None, bend)

    def _add(self, mode, a, b, td, ta, R, via, bend):
        ax, ay = a[0], a[1]
        bx, by = b[0], b[1]
        pts = [(ax, ay)]
        if via is not None and mode not in ("out", "sink"):
            pts += via(bx, by)
        pts.append((bx, by))
        if len(pts) == 2:
            mx, my = (ax + bx) / 2, (ay + by) / 2
            dx, dy = bx - ax, by - ay
            sgn = (R.random() - 0.5) * 2
            pts = [(ax, ay), (mx - dy * bend * sgn, my + dx * bend * sgn), (bx, by)]
            kind = "bez"
            lens = None
        else:
            kind = "poly"
            lens = [0.0]
            for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
                lens.append(lens[-1] + math.hypot(x1 - x0, y1 - y0))
        self.P.append((mode, a, b, float(td), float(ta), kind, pts, lens))

    @staticmethod
    def _at(kind, pts, lens, e):
        if kind == "bez":
            (x0, y0), (x1, y1), (x2, y2) = pts
            u = 1 - e
            return (u * u * x0 + 2 * u * e * x1 + e * e * x2, u * u * y0 + 2 * u * e * y1 + e * e * y2)
        d = e * lens[-1]
        for n in range(1, len(lens)):
            if d <= lens[n] or n == len(lens) - 1:
                seg = lens[n] - lens[n - 1]
                q = 0 if seg <= 0 else (d - lens[n - 1]) / seg
                return lerp2(pts[n - 1], pts[n], max(0.0, min(1.0, q)))
        return pts[-1]

    def draw(self, c, f, a=1.0):
        if not self.window[0] <= f < self.window[1]:
            return
        flight = []
        for mode, A, B, td, ta, kind, pts, lens in self.P:
            if f < td:
                if mode == "in":
                    continue
                hold = A[3]
                if hold is not None and f < td - hold:
                    continue
                al = 1.0 if hold is None else smooth(f, td - hold, td - hold + 1.5)
                fdot(c, A[0], A[1], A[2], a * al)
            elif f >= ta:
                if mode == "sink":
                    continue
                if mode == "out":
                    al = 1 - ph(f, ta, ta + self.out_fade)
                    if al > 0:
                        c.drawCircle(B[0], B[1], DOT_R, P(DOT_ON, a * al))
                    continue
                hold = B[3]
                age = f - ta
                if hold is not None and age > hold:
                    continue
                al = 1.0 if hold is None else 1 - smooth(f, ta + hold * 0.35, ta + hold)
                fdot(c, B[0], B[1], B[2], a * al, pop=1 - ph(f, ta, ta + 4))
            else:
                flight.append((mode, td, ta, kind, pts, lens))
        for mode, td, ta, kind, pts, lens in flight:
            t = (f - td) / (ta - td)
            pp = self.p if mode != "out" else 1.6
            e = ease(t, pp)
            x, y = self._at(kind, pts, lens, e)
            e0 = ease(max(0.0, t - 0.3 / (ta - td)), pp)
            x0, y0 = self._at(kind, pts, lens, e0)
            al = a
            if mode == "in":
                al *= smooth(t, 0.0, 0.2)
            if mode == "sink":
                fdot(c, x, y, "on", a * (1 - smooth(t, 0.1, 1.0)))
                continue
            if mode == "out":
                al *= 1 - 0.5 * smooth(t, 0.6, 1.0)
                if self.end_fade:
                    al *= 1 - smooth(f, *self.end_fade)
            hcol = BLUE if mode != "out" else mixhex(BLUE, DOT_ON, t)
            if abs(x - x0) + abs(y - y0) > 1.5:
                c.drawLine(x0, y0, x, y, P(hcol, al * 0.7, DOT_R * 1.7))
            c.drawCircle(x, y, DOT_R, P(hcol, al))
            c.drawCircle(x, y, DOT_R * 0.45, P(BLUE_60, al * 0.9))


# ================================================================= the hero box (animated copy of common.hero_box)
HB_BIG = (420.0, 415.0, 1080.0, 250.0)   # centred on (960, 540)
HB_TOP = (520.0, 252.0, 880.0, 200.0)    # compact, top of the stage


def ring_pts(rect):
    x, y, w, h = rect
    k = h / 210.0
    pts = []
    for yy in (y + 13 * k, y + h - 13 * k):
        n = int((w - 60 * k) // (14 * k))
        pts += [(x + 30 * k + i * 14 * k, yy) for i in range(n)]
    for xx in (x + 13 * k, x + w - 13 * k):
        n = int((h - 40 * k) // (14 * k))
        pts += [(xx, y + 20 * k + i * 14 * k) for i in range(n)]
    return pts


def hero_geom(rect):
    x, y, w, h = rect
    k = h / 210.0
    ix, iy, iw, ih = x + 40 * k, y + 32 * k, w - 80 * k, h - 64 * k
    bw, bh = 64 * k, 46 * k
    bx, by = ix + iw - 18 * k - bw, iy + ih - 18 * k - bh
    return k, (ix, iy, iw, ih), (bx, by, bw, bh), iy + ih - 40 * k


def hero(c, rect, a=1.0, tab=1, tab2=None, tab_t=0.0, text_in="", caret=False, press=0.0,
         ring=True, tabs_a=1.0, globe_a=1.0, sel=0.0, panel=True):
    """common.hero_box, plus: a sliding active tab (tab -> tab2 by tab_t), per-tab entrance
    alphas, a text selection, the ring optional (when dots are drawing it) and press < 0 = pop."""
    if a <= 0.002:
        return
    x, y, w, h = rect
    k, (ix, iy, iw, ih), (bx, by, bw, bh), gy_ = hero_geom(rect)
    if panel:
        c.drawRRect(rrect(x, y, w, h, 30 * k), P(PANEL, a))
    if ring:
        for px, py in ring_pts(rect):
            c.drawCircle(px, py, 3.1 * k, P(BLUE_70, 0.35 * a, 1.1 * k))
    c.drawRRect(rrect(ix, iy, iw, ih, 18 * k), P(BLUE_80, a))
    c.drawRRect(rrect(ix + 5 * k, iy + 5 * k, iw - 10 * k, ih - 10 * k, 14 * k), P(INK, a))
    # tab strip
    ta = tabs_a if isinstance(tabs_a, (list, tuple)) else [tabs_a] * len(HERO_TABS)
    tx, ty, th = ix + 18 * k, iy + 18 * k, 44 * k
    widths = [tw(SANS, 15 * k, t, 500) + 44 * k for t in HERO_TABS]
    xs = [tx + 4 * k + sum(widths[:i]) for i in range(len(HERO_TABS))]
    strip_a = max(ta)
    c.drawRRect(rrect(tx, ty, sum(widths) + 8 * k, th, 9 * k), P(INK_2, a * strip_a))
    e = ease(tab_t, 2.2) if tab2 is not None else 0.0
    t2 = tab2 if tab2 is not None else tab
    px_ = lerp(xs[tab], xs[t2], e)
    pw_ = lerp(widths[tab], widths[t2], e)
    c.drawRRect(rrect(px_, ty + 4 * k, pw_, th - 8 * k, 7 * k), P(INK, a * strip_a))
    for i, (t, wd) in enumerate(zip(HERO_TABS, widths)):
        on = (1 - e) * (i == tab) + e * (i == t2) if tab2 is not None and tab2 != tab else float(i == tab)
        al = a * ta[i]
        c.drawCircle(xs[i] + 16 * k, ty + th / 2, 4.5 * k, P(mixhex(TEXT_3, BLUE, on), al, 1.4 * k))
        text(c, t, xs[i] + 28 * k, ty + th / 2 + 5.5 * k + 6 * (1 - ta[i]), SANS, 15 * k,
             mixhex(TEXT_2, WHITE, on), al, wght=500)
    # globe + input
    if globe_a > 0.002:
        c.drawCircle(ix + 34 * k, gy_, 8 * k, P(TEXT_2, a * globe_a, 1.4 * k))
        c.drawLine(ix + 26 * k, gy_, ix + 42 * k, gy_, P(TEXT_2, a * globe_a, 1.2 * k))
    tx0 = ix + 56 * k
    if sel > 0.002 and text_in:
        c.drawRRect(rrect(tx0 - 2 * k, gy_ - 14 * k, tw(SANS, 20 * k, text_in) + 4 * k, 28 * k, 4 * k),
                    P(BLUE, 0.55 * a * sel))
    if text_in:
        text(c, text_in, tx0, gy_ + 7 * k, SANS, 20 * k, WHITE, a, wght=400)
    if caret:
        cx_ = tx0 + tw(SANS, 20 * k, text_in) + 3 * k
        c.drawRect(sk.Rect.MakeXYWH(cx_, gy_ - 12 * k, 2 * k, 24 * k), P(WHITE, a))
    # arrow button
    sc = 1 - 0.08 * press
    c.save()
    c.translate(bx + bw / 2, by + bh / 2)
    c.scale(sc, sc)
    c.drawRRect(rrect(-bw / 2, -bh / 2, bw, bh, 9 * k), P(BLUE, a))
    arrow(c, k, a)
    c.restore()


def arrow(c, k, a):
    pw = P(WHITE, a, 1.8 * k)
    c.drawLine(-8 * k, 0, 8 * k, 0, pw)
    c.drawLine(3 * k, -5 * k, 8 * k, 0, pw)
    c.drawLine(3 * k, 5 * k, 8 * k, 0, pw)


def hero_cells(rect, seed, hold=3):
    """The box as dots: its dotted ring (exact positions), the bright inner border, the tab strip
    and the input line on the grid."""
    k, (ix, iy, iw, ih), (bx, by, bw, bh), gy_ = hero_geom(rect)
    pts = [(x, y, ("hr", k), None) for x, y in ring_pts(rect)]
    pts += outline_cells(ix, iy, ix + iw, iy + ih, seed, hold=hold, ring=0.2)
    pts += row_cells(ix + 24 * k, ix + 24 * k + 420 * k, iy + 40 * k, seed + 1, hold=hold, step=2)
    pts += row_cells(ix + 56 * k, ix + 56 * k + 180 * k, gy_, seed + 2, hold=hold)
    pts += row_cells(bx + 6, bx + bw - 6, by + bh / 2, seed + 3, hold=hold, kind="hot")
    return dedupe(pts)


# ================================================================= timing
T_ROLL = (-2.0, 20.0)       # circle rolls into the notch (site hover curve), mark recentres
T_MORPH = (20.0, 34.0)      # square -> panel, circle -> arrow button
T_TYPE = 37.0               # first key of example.com, one key per 2 f
T_PRESS = 60.0              # k=2
T_COMPACT = (62.0, 78.0)
TYPE = "example.com"

# Map rows (a 5-frame pulse from the 16th after the downbeat)
R_ROW = [127.5 + 5 * n for n in range(7)]

T_TAB_SEARCH = 240.0        # k=8
QUERY = "Port Ellis ferry times"
T_QUERY = 243.0
T_PRESS2 = 262.0
T_TAB_ANSWER = 300.0        # k=10
TASK = "When do Port Ellis ferries run?"
T_TASK = 303.0

# ================================================================= the opening: mark -> hero box
HM = 230.0                  # mark height at f0
S_MARK = HM / MARK_H


def mark_pose(f):
    t = ph(f, *T_ROLL)
    r = HOVER(t)
    shift = smooth(f, *T_ROLL)
    s = S_MARK
    dx = (MARK_W / 2 - (260.5 + 772.32) / 2) * s
    dy = (MARK_H / 2 - 511.83 / 2) * s
    return lerp(960, 960 + dx, shift), lerp(540, 540 + dy, shift), r, r


def circle_at(f):
    mx, my, r, l = mark_pose(f)
    s = S_MARK
    tlx, tly = mx - MARK_W * s / 2, my - MARK_H * s / 2
    return tlx + (CIRCLE_C[0] + 260.5 * r) * s, tly + (CIRCLE_C[1] - 19.36 * l) * s


def draw_open(c, f):
    if f < T_MORPH[0]:
        mx, my, r, l = mark_pose(f)
        draw_mark(c, mx, my, HM, roll=r, lift=l)
        return
    # ---- the filled square stretches into the panel
    s = S_MARK
    S = 511.83 * s
    x, y, w, h = HB_BIG
    kf = h / 210.0
    pw = cm.overshoot(f, T_MORPH[0], T_MORPH[1] - 1, 1.0)
    phh = travel(f, T_MORPH[0], T_MORPH[1] - 1, 2.0)
    cw, ch = lerp(S, w, pw), lerp(S, h, phh)
    px, py = 960 - cw / 2, 540 - ch / 2
    r_std = lerp(27.06 * s, 30 * kf, phh)
    r_bl = min(lerp(153.55 * s, 30 * kf, arrive(f, 20, 28, 2)), ch / 2, cw / 2)
    rr = sk.RRect()
    rr.setRectRadii(sk.Rect.MakeXYWH(px, py, cw, ch),
                    [sk.Point(r_std, r_std), sk.Point(r_std, r_std), sk.Point(r_std, r_std), sk.Point(r_bl, r_bl)])
    c.drawRRect(rr, P(mixhex(BLUE, PANEL, smooth(f, 21, 29))))
    # ---- the ink field opens like an eye
    k = ch / 210.0
    q = arrive(f, 22.5, 32, 3)
    if q > 0.01:
        ix, iw = px + 40 * k, cw - 80 * k
        ih = (ch - 64 * k) * q
        icy = py + 32 * k + (ch - 64 * k) / 2
        if iw > 4 and ih > 2:
            c.drawRRect(rrect(ix, icy - ih / 2, iw, ih, min(18 * k, ih / 2)), P(BLUE_80, smooth(f, 22.5, 25)))
            if ih > 12 * k:
                c.drawRRect(rrect(ix + 5 * k, icy - ih / 2 + 5 * k, iw - 10 * k, ih - 10 * k,
                                  min(14 * k, (ih - 10 * k) / 2)), P(INK))
    # ---- the circle peels off the corner and rolls into the arrow button
    k1, _, (bx, by, bw, bh), _ = hero_geom(HB_BIG)
    c0 = circle_at(T_MORPH[0])
    r0 = CIRCLE_R * s
    qc = travel(f, 20.5, 33.5, 2.0)
    cxc = lerp(c0[0], bx + bw / 2, qc)
    cyc = lerp(c0[1], by + bh / 2, qc) - 12 * math.sin(math.pi * qc)
    qs = arrive(f, 20.5, 31, 2.5)
    sw, sh = lerp(2 * r0, bw, qs), lerp(2 * r0, bh, qs)
    rad = min(lerp(r0, 9 * k1, arrive(f, 24, 33)), sw / 2, sh / 2)
    c.drawRRect(rrect(cxc - sw / 2, cyc - sh / 2, sw, sh, rad), P(BLUE))
    if f > 31:
        c.save()
        c.translate(cxc, cyc)
        arrow(c, k1, smooth(f, 31, 33.5))
        c.restore()


def hero_state1(f):
    """Hero box parameters for f34-122 (Scrape)."""
    n = sum(1 for i in range(len(TYPE)) if f >= T_TYPE + 2 * i)
    typing = T_TYPE - 1 <= f < T_TYPE + 2 * len(TYPE)
    caret = 35.5 <= f < T_PRESS and (typing or ((f - 35.5) % 20) < 12)
    land = -math.sin(math.pi * ph(f, 33.5, 38.5)) * (1 - ph(f, 33.5, 38.5))
    press = pulse(f, T_PRESS) + land * 1.4
    q = travel(f, *T_COMPACT, 2.2)
    rect = tuple(lerp(a, b, q) for a, b in zip(HB_BIG, HB_TOP))
    tabs_a = [arrive(f, 30.5 + 2.2 * i, 37 + 2.2 * i, 3) for i in range(len(HERO_TABS))]
    return dict(rect=rect, text_in=TYPE[:n], caret=caret, press=press, tabs_a=tabs_a,
                globe_a=smooth(f, 33, 38))


# ---- ring condensing (bands -> the dotted ring of the big box)
_RING_BIG = [(x, y, ("hr", HB_BIG[3] / 210.0), None) for x, y in ring_pts(HB_BIG)]
MV_RING = Move([], _RING_BIG, dep=lambda x, y: 0,
               arr=lambda x, y: 27 + 13 * (abs(x - 960) / 540) ** 1.15 + 2 * hash01(int(x), int(y), 3),
               seed=11, window=(18, 44), band_fr=20, in_dur=(10, 16), bend=0.08, pool=30)


def draw_press_light(c, f, rect, t):
    if not t - 1 <= f < t + 18:
        return
    _, _, (bx, by, bw, bh), _ = hero_geom(rect)
    cx, cy = bx + bw / 2, by + bh / 2
    q = arrive(f, t, t + 16, 3)
    al = (1 - ph(f, t, t + 16)) * smooth(f, t - 1, t)
    c.drawCircle(cx, cy, 40 + 300 * q, P(BLUE_70, 0.55 * al, 2.0))
    c.drawCircle(cx, cy, 30 + 170 * q, P(BLUE_70, 0.25 * al, 1.2))
    glow(c, rrect(bx, by, bw, bh, 10), BLUE, 0.6 * al, 18)


# ================================================================= Scrape: the page as dots, then Markdown
# wireframe of the real example.com (title tab, one centred paragraph in three lines)
W_I0, W_I1, W_J0, W_J1 = 42, 77, 33, 47       # page frame, x 680-1240, y 536-760
EXAMPLE_TITLE = "Example Domain"
# example.com's live text (curl https://example.com, 2026-12-18): <title>Example Domain</title> and one
# paragraph. Wrapped for a 24 px mono line. (The page no longer has an h1 or a "More information" link.)
EXAMPLE_MD = ["This domain is for use in documentation examples without needing",
              "permission. This is not a service; avoid relying on it for testing",
              "and monitoring purposes."]


def _wire():
    pts = outline_cells(gx(W_I0), gy(W_J0), gx(W_I1), gy(W_J1), 21, ring=0.7)
    pts += row_cells(gx(W_I0 + 2), gx(W_I0 + 10), gy(W_J0 + 2), 22, kind="on")
    for n, (a, b) in enumerate(((48, 71), (48, 70), (54, 65))):
        pts += row_cells(gx(a), gx(b), gy(40 + 2 * n), 23 + n)
    return dedupe(pts)


WIRE = _wire()

MD_X0, MD_X1, MD_Y0, MD_Y1 = gx(26), gx(93), gy(31), gy(47)     # 424-1496 x 504-760
MD_HEAD = gy(33)
MD_LINES = [gy(37), gy(40), gy(43)]
MD_TX = MD_X0 + 40
MD_SIZE = 24
MD_REQ = [('"formats"', CODE_KEY), (": {", CODE_FG), ('"markdown"', CODE_KEY), (": ", CODE_FG),
          ("true", CODE_KEY), ("}", CODE_FG)]
MD_BOUNDS = sk.Rect.MakeLTRB(MD_X0 - 4, MD_Y0 - 4, MD_X1 + 4, MD_Y1 + 4)


def _md_cells():
    pts = outline_cells(MD_X0, MD_Y0, MD_X1, MD_Y1, 31, hold=5, ring=0.5)
    pts += row_cells(MD_X0 + 22, MD_X0 + 74, MD_HEAD, 32, hold=5, kind="hot")
    pts += row_cells(MD_X0 + 92, MD_X0 + 92 + tw(SANS, 19, EXAMPLE_TITLE, 500), MD_HEAD, 33, hold=5)
    rw = sum(tw(MONO, 17, s) for s, _ in MD_REQ)
    pts += row_cells(MD_X1 - 28 - rw, MD_X1 - 28, MD_HEAD, 34, hold=5, step=2)
    for n, s in enumerate(EXAMPLE_MD):
        pts += row_cells(MD_TX + 4, MD_TX + tw(MONO, MD_SIZE, s) - 4, MD_LINES[n], 35 + n, hold=5)
    return dedupe(pts)


MD_CELLS = _md_cells()
FR_MD_IN = Front(84, 98, MD_X0 - 60, MD_X1 + 60)
FR_MD_OUT = Front(113, 123, MD_X0 - 60, MD_X1 + 60)


def draw_md(c):
    c.drawRRect(rrect(MD_X0, MD_Y0, MD_X1 - MD_X0, MD_Y1 - MD_Y0, 14), P(CODE_BG))
    c.drawRRect(rrect(MD_X0, MD_Y0, MD_X1 - MD_X0, MD_Y1 - MD_Y0, 14), P(HAIR, 1, 1.2))
    traffic(c, MD_X0 + 28, MD_HEAD)
    text(c, EXAMPLE_TITLE, MD_X0 + 92, MD_HEAD + 6.5, SANS, 19, TEXT_2, wght=500)
    rw = sum(tw(MONO, 17, s) for s, _ in MD_REQ)
    toks(c, MD_REQ, MD_X1 - 28 - rw, MD_HEAD + 6, MONO, 17, 0.85)
    c.drawLine(MD_X0 + 1, MD_HEAD + 26, MD_X1 - 1, MD_HEAD + 26, P(HAIR, 1, 1.2))
    for n, s in enumerate(EXAMPLE_MD):
        text(c, s, MD_TX, mono_base(MD_LINES[n], MD_SIZE), MONO, MD_SIZE, CODE_FG)


MV_FW = Move([], [(x, y, k, None) for x, y, k, _ in WIRE], dep=lambda x, y: 0,
             arr=lambda x, y: 70 + 9 * ph((x - 680) * 0.5 + (y - 536), 0, 500) + 1.5 * hash01(int(x), int(y), 5),
             seed=12, window=(52, 80), band_fr=60, in_dur=(10, 17), src_ymin=560)
MV_WM = Move([(x, y, k, None) for x, y, k, _ in WIRE], MD_CELLS,
             dep=lambda x, y: 80 + 6 * ph(x, 680, 1240) + 1.2 * hash01(int(x), int(y), 6),
             arr=lambda x, y: FR_MD_IN.time(x, y) - 1, seed=13, window=(80, 104), min_dur=4, max_dur=14,
             band_fr=84, bend=0.12)

# ================================================================= Map: a tree of URLs
TREE_GX, TREE_GY = gx(38), gy(21)          # globe of the root (616, 344)
ROOT_X = 640
ROOT_SIZE = 28
TRUNK1 = gx(38)
TRUNK2 = gx(43)
TREE = [  # path, level, parent row, page title (urls[].title)
    ("/docs", 1, None, "Docs"),
    ("/docs/quickstart", 2, 0, "Quickstart"),
    ("/docs/api", 2, 0, "API reference"),
    ("/blog", 1, None, "Blog"),
    ("/blog/changelog", 2, 3, "Changelog"),
    ("/pricing", 1, None, "Pricing"),
    ("/about", 1, None, "About"),
]
TR_J = [25 + 4 * n for n in range(len(TREE))]
TR_Y = [gy(j) for j in TR_J]
TR_SIZE = 24
TITLE_R = 1328
TITLE_SIZE = 22


def tr_label_x(n):
    return gx(42) - 6 if TREE[n][1] == 1 else gx(47) - 6


def tr_label_w(n):
    return tw(MONO, TR_SIZE, TREE[n][0])


def _tree_cells():
    """Persistent dot structure (trunks, branches, leaders) + label/title rows that resolve."""
    pts = []
    last1 = max(j for j, t in zip(TR_J, TREE) if t[1] == 1)
    y0 = TREE_GY + 32
    y_last = gy(last1)
    for j in range(23, last1 + 1):
        x, y = cell_xy(38, j)
        pts.append((x, y, "on" if hash01(38, j, 41) > 0.2 else "hot", None,
                    123 + (y - y0) / (y_last - y0) * (R_ROW[6] - 125)))
    for n, (path, lvl, par, title) in enumerate(TREE):
        j, y = TR_J[n], TR_Y[n]
        if lvl == 1:
            for i in (39, 40):
                pts.append((gx(i), y, "on", None, R_ROW[n] - 2 + 0.6 * (i - 39)))
        else:
            for i in (44, 45):
                pts.append((gx(i), y, "on", None, R_ROW[n] - 2 + 0.6 * (i - 44)))
        lx, lw = tr_label_x(n), tr_label_w(n)
        for p in row_cells(lx + 4, lx + lw - 4, y, 50 + n, hold=4):
            pts.append(p + (R_ROW[n] + 6 * ph(p[0], lx, lx + lw),))
        tw_ = tw(SANS, TITLE_SIZE, title, 500)
        a0, a1 = lx + lw + 26, TITLE_R - tw_ - 26
        for p in row_cells(a0, a1, y, 60 + n, kind="lead"):
            pts.append(p[:3] + (None, R_ROW[n] + 4 + 6 * ph(p[0], a0, a1)))
        for p in row_cells(TITLE_R - tw_ + 4, TITLE_R - 4, y, 70 + n, hold=4):
            pts.append(p + (R_ROW[n] + 9 + 4 * ph(p[0], TITLE_R - tw_, TITLE_R),))
    # second-level trunks
    for par in sorted({t[2] for t in TREE if t[2] is not None}):
        kids = [n for n, t in enumerate(TREE) if t[2] == par]
        jl = TR_J[kids[-1]]
        for j in range(TR_J[par] + 2, jl + 1):
            x, y = cell_xy(43, j)
            pts.append((x, y, "on", None, R_ROW[par] + 1 + (j - TR_J[par] - 2) / max(1, jl - TR_J[par] - 2)
                        * (R_ROW[kids[-1]] - R_ROW[par] - 3)))
    return pts


TREE_PTS = _tree_cells()
_TRUNK2 = {(round(p[0]), round(p[1])) for p in TREE_PTS if round(p[0]) == round(TRUNK2) and p[3] is None
           and all(abs(p[1] - y) > 2 for y in TR_Y)}
_TREE_ARR = {(round(p[0]), round(p[1])): p[4] for p in TREE_PTS}
TREE_CELLS = dedupe([p[:4] for p in TREE_PTS])
_PERSIST = {(round(p[0]), round(p[1])) for p in TREE_PTS if p[3] is None}


def _tree_via(bx, by):
    """Dots run from the root down the trunk, then along their branch."""
    top = (TREE_GX, TREE_GY + 18)
    if round(bx) == round(TRUNK1):
        return [top]
    if (round(bx), round(by)) in _TRUNK2:
        par = max(p for p in {t[2] for t in TREE if t[2] is not None} if TR_Y[p] < by)
        py = TR_Y[par] + 16
        return [top, (TRUNK1, py), (TRUNK2, py)]
    n = min(range(len(TREE)), key=lambda m: abs(TR_Y[m] - by))
    if abs(TR_Y[n] - by) > 2 or bx > tr_label_x(n) + tr_label_w(n) + 12:
        return []          # leaders and titles: straight in
    if TREE[n][1] == 1:
        return [top, (TRUNK1, TR_Y[n])]
    py = TR_Y[TREE[n][2]] + 16
    return [top, (TRUNK1, py), (TRUNK2, py), (TRUNK2, TR_Y[n])]


_HERO_TOP_CELLS = hero_cells(HB_TOP, 81)
FR_HERO_OUT = Front(110, 121, HB_TOP[0] - 40, HB_TOP[0] + HB_TOP[2] + 40)
_MT_A = [p for p in MD_CELLS] + _HERO_TOP_CELLS


def _mt_dep(x, y):
    if HB_TOP[1] - 4 <= y <= HB_TOP[1] + HB_TOP[3] + 4:
        return FR_HERO_OUT.time(x, y) + 1 + 1.5 * hash01(int(x), int(y), 9)
    return FR_MD_OUT.time(x, y) + 1 + 1.5 * hash01(int(x), int(y), 8)


MV_MT = Move([(x, y, k, (3 if h is not None else None)) for x, y, k, h in _MT_A], TREE_CELLS,
             dep=_mt_dep, arr=lambda x, y: _TREE_ARR[(round(x), round(y))], seed=14, window=(108, 178),
             min_dur=6, max_dur=30, band_fr=120, via=_tree_via, p=1.6, out_dir=(0.55, 0.85), out_frac=0.22)

T_ROOT = (111.0, 125.0)     # example.com flies from the input to the root


def root_flight(f):
    k, (ix, iy, iw, ih), _, gy_ = hero_geom(HB_TOP)
    q = travel(f, *T_ROOT, 2.2)
    x0, y0, s0 = ix + 56 * k, gy_ + 7 * k, 20 * k
    s1 = ROOT_SIZE
    x1, y1 = ROOT_X, TREE_GY + cap_height(SANS, s1, 500) / 2
    return lerp(x0, x1, q), lerp(y0, y1, q) - 40 * math.sin(math.pi * q), lerp(s0, s1, q), q


FR_TREE_OUT = Front(179, 187, 560, 1360)
FR_TREE_ROW = [Front(R_ROW[n] + 0.5, R_ROW[n] + 8, tr_label_x(n) - 30, tr_label_x(n) + tr_label_w(n) + 30)
               for n in range(len(TREE))]
FR_TITLE = [Front(R_ROW[n] + 9.5, R_ROW[n] + 15, TITLE_R - tw(SANS, TITLE_SIZE, TREE[n][3], 500) - 30, TITLE_R + 30)
            for n in range(len(TREE))]
CRAWL_ROWS = [0, 1, 2, 3, 5]        # the rows that open into page cards


def tr_label(c, n, x, y, size, a=1.0):
    path, lvl, par, _ = TREE[n]
    if lvl == 2:
        pre = TREE[par][0]
        x = toks(c, [(pre, CODE_DIM)], x, y, MONO, size, a)
        text(c, path[len(pre):], x, y, MONO, size, CODE_FG, a)
    else:
        text(c, path, x, y, MONO, size, CODE_FG, a)


def draw_tree(c, f):
    # root
    if f >= T_ROOT[1]:
        ga = smooth(f, T_ROOT[1] - 4, T_ROOT[1])
        x1, y1 = ROOT_X, TREE_GY + cap_height(SANS, ROOT_SIZE, 500) / 2
        b = sk.Rect.MakeLTRB(590, TREE_GY - 26, ROOT_X + 200, TREE_GY + 26)

        def root():
            globe(c, TREE_GX, TREE_GY, 11, BLUE_70, ga, 1.6)
            text(c, TYPE, x1, y1, SANS, ROOT_SIZE, WHITE, wght=500)
        both(c, b, None, FR_TREE_OUT if f >= 179 else None, f, 40, root)
    elif f >= T_ROOT[0]:
        x, y, s, q = root_flight(f)
        text(c, TYPE, x, y, SANS, s, WHITE, wght=400 if q < 0.5 else 500)
        globe(c, TREE_GX, TREE_GY, 11 * smooth(f, T_ROOT[1] - 4, T_ROOT[1]), BLUE_70, smooth(f, T_ROOT[1] - 4, T_ROOT[1]), 1.6)
    # rows
    for n in range(len(TREE)):
        if f < R_ROW[n]:
            continue
        lx, y = tr_label_x(n), TR_Y[n]
        bl = mono_base(y, TR_SIZE)
        if n not in CRAWL_ROWS or f < 180:
            b = sk.Rect.MakeLTRB(lx - 6, y - 24, lx + tr_label_w(n) + 6, y + 24)
            both(c, b, FR_TREE_ROW[n], FR_TREE_OUT if n not in CRAWL_ROWS else None, f, 36,
                 lambda n=n, lx=lx, bl=bl: tr_label(c, n, lx, bl, TR_SIZE))
        title = TREE[n][3]
        t_w = tw(SANS, TITLE_SIZE, title, 500)
        b = sk.Rect.MakeLTRB(TITLE_R - t_w - 6, y - 24, TITLE_R + 6, y + 24)
        both(c, b, FR_TITLE[n], FR_TREE_OUT, f, 36,
             lambda title=title, y=y: text(c, title, TITLE_R, y + 7.5, SANS, TITLE_SIZE, TEXT_2, align="right", wght=500))


# ================================================================= Crawl: a fan of page cards
CARD_W, CARD_H = 290.0, 300.0


def BAR(fr):
    return ("bar", fr)


KEY, FG, DIM, NUM = CODE_KEY, CODE_FG, CODE_DIM, CODE_NUM
CARDS = [
    [[("# Docs", KEY)], BAR(0.86), BAR(0.62), None, [("- ", NUM), ("Quickstart", FG)], [("- ", NUM), ("API", FG)]],
    [[("# Quickstart", KEY)], BAR(0.9), BAR(0.7), [("```bash", DIM)], BAR(0.55), [("```", DIM)]],
    [[("# API", KEY)], [("## Endpoints", KEY)], BAR(0.82), BAR(0.9), BAR(0.46), BAR(0.7)],
    [[("# Blog", KEY)], [("## Changelog", KEY)], BAR(0.88), BAR(0.74), BAR(0.5), BAR(0.66)],
    [[("# Pricing", KEY)], [("| Plan | Credits |", FG)], [("|------|---------|", DIM)], BAR(0.72), BAR(0.72), BAR(0.4)],
]
CARD_ORD = [2, 1, 0, 1, 2]                    # outer cards resolve last
CARD_DRAW = [0, 1, 2, 3, 4]                   # a hand of cards: each covers its left neighbour's edge
CARD_LINE0, CARD_LH, CARD_SIZE = 86.0, 33.0, 20.0
CARD_HX = 18 + tw(DOTO, 22, "200", 700) + 10        # header path starts after the status
CARD_HS = 19.0                                       # header path size


def card_xf(i):
    d = i - 2
    return 960 + d * 256, 604 + 11 * d * d, d * 3.2


def card_pt(i, lx, ly):
    cx, cy, th = card_xf(i)
    a = math.radians(th)
    dx, dy = lx - CARD_W / 2, ly - CARD_H / 2
    return cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)


def card_bounds(i):
    xs, ys = zip(*[card_pt(i, x, y) for x in (0, CARD_W) for y in (0, CARD_H)])
    return sk.Rect.MakeLTRB(min(xs) - 6, min(ys) - 6, max(xs) + 6, max(ys) + 6)


def _card_line_w(item):
    if item is None:
        return 0
    if item[0] == "bar":
        return (CARD_W - 40) * item[1]
    return sum(tw(MONO, CARD_SIZE, s) for s, _ in item)


def _card_cells(i):
    pts = []
    for lx in np.arange(16, CARD_W - 8, 16):
        pts += [card_pt(i, lx, 0), card_pt(i, lx, CARD_H)]
    for ly in np.arange(16, CARD_H - 8, 16):
        pts += [card_pt(i, 0, ly), card_pt(i, CARD_W, ly)]
    out = []
    for x, y in pts:
        ci, cj = nearest_cell(x, y)
        out.append(cell_xy(ci, cj) + (mixkind(ci, cj, 90 + i, ring=0.55, hot=0.08), 4))
    for n, item in enumerate(CARDS[i]):
        w_ = _card_line_w(item)
        ly = CARD_LINE0 + n * CARD_LH - 7
        for lx in np.arange(24, 20 + w_, 16):
            x, y = card_pt(i, lx, ly)
            ci, cj = nearest_cell(x, y)
            out.append(cell_xy(ci, cj) + (mixkind(ci, cj, 95 + i), 4))
    return dedupe(out)


CARD_CELLS = [_card_cells(i) for i in range(5)]
FR_CARD_IN = [Front(190 + 3 * CARD_ORD[i], 204 + 3 * CARD_ORD[i], card_bounds(i).top() - 30,
                    card_bounds(i).bottom() + 30, (0, 1)) for i in range(5)]
FR_CARD_OUT = [Front(224 + 2 * CARD_ORD[i], 234 + 2 * CARD_ORD[i], card_bounds(i).top() - 30,
                     card_bounds(i).bottom() + 30, (0, 1)) for i in range(5)]
T_CARD_FLY = [(180 + 1.5 * k, 194 + 1.5 * k) for k in range(5)]


def _card_of(x, y):
    best, bd = 0, 1e18
    for i in range(5):
        cx, cy, _ = card_xf(i)
        d = (x - cx) ** 2 + (y - cy) ** 2
        if d < bd:
            best, bd = i, d
    return best


def _tc_dep(x, y):
    if (round(x), round(y)) in _PERSIST:
        return 180 + 8 * ph(y, TREE_GY, TR_Y[-1]) + 2 * hash01(int(x), int(y), 12)
    return FR_TREE_OUT.time(x, y) + 1 + hash01(int(x), int(y), 13)


_TC_A = [(x, y, k, (None if (round(x), round(y)) in _PERSIST else 3)) for x, y, k, _ in TREE_CELLS]
_CARDS_ALL = dedupe([p for cc in CARD_CELLS for p in cc])
MV_TC = Move(_TC_A, _CARDS_ALL, dep=_tc_dep,
             arr=lambda x, y: FR_CARD_IN[_card_of(x, y)].time(x, y) - 1,
             seed=15, window=(178, 215), min_dur=7, max_dur=22, band_fr=185, bend=0.3, out_frac=0.3)


def draw_card(c, i, header=True):
    cx, cy, th = card_xf(i)
    c.save()
    c.translate(cx, cy)
    c.rotate(th)
    c.translate(-CARD_W / 2, -CARD_H / 2)
    c.drawRRect(rrect(0, 0, CARD_W, CARD_H, 12), P(CODE_BG))
    c.drawRRect(rrect(0, 0, CARD_W, CARD_H, 12), P(HAIR, 1, 1.2))
    text(c, "200", 18, 34, DOTO, 22, CODE_OK, 0.85, wght=700)
    if header:
        tr_label(c, CRAWL_ROWS[i], CARD_HX, 33, CARD_HS)
    c.drawLine(1, 50, CARD_W - 1, 50, P(HAIR, 1, 1.2))
    for n, item in enumerate(CARDS[i]):
        if item is None:
            continue
        y = CARD_LINE0 + n * CARD_LH
        if item[0] == "bar":
            c.drawRRect(rrect(20, y - 13, (CARD_W - 40) * item[1], 8, 4), P(CODE_DIM, 0.45))
        else:
            toks(c, item, 20, y, MONO, CARD_SIZE)
    c.restore()


def card_label_flight(c, f, i):
    n = CRAWL_ROWS[i]
    a, b = T_CARD_FLY[i]
    q = travel(f, a, b, 2.2)
    x0, y0 = tr_label_x(n), mono_base(TR_Y[n], TR_SIZE)
    x1, y1 = card_pt(i, CARD_HX, 33)
    _, _, th = card_xf(i)
    c.save()
    c.translate(lerp(x0, x1, q), lerp(y0, y1, q) - 30 * math.sin(math.pi * q))
    c.rotate(th * q)
    tr_label(c, n, 0, 0, lerp(TR_SIZE, CARD_HS, q))
    c.restore()


def draw_cards(c, f):
    """Each card with its own header label (so overlapping cards occlude correctly)."""
    for i in CARD_DRAW:
        fly = T_CARD_FLY[i]
        b = card_bounds(i)
        fout = FR_CARD_OUT[i] if f >= FR_CARD_OUT[i].t0 else None
        if f >= FR_CARD_IN[i].t0:
            both(c, b, FR_CARD_IN[i], fout, f, 50, lambda i=i: draw_card(c, i, header=False))
        if f >= fly[0]:
            both(c, b, None, fout, f, 50, lambda i=i, fly=fly: card_label_flight(c, min(f, fly[1]), i))


# ================================================================= the box returns (cards -> dots -> ring)
_RING_TOP = [(x, y, ("hr", HB_TOP[3] / 210.0), None) for x, y in ring_pts(HB_TOP)]


def _card_dep(x, y):
    return FR_CARD_OUT[_card_of(x, y)].time(x, y) + 1 + hash01(int(x), int(y), 14)


MV_CH = Move([(x, y, k, 3) for x, y, k, _ in _CARDS_ALL], _RING_TOP, dep=_card_dep,
             arr=lambda x, y: 231 + 9 * (abs(x - 960) / 440) ** 1.1 + 1.5 * hash01(int(x), int(y), 15),
             seed=16, window=(222, 246), min_dur=6, max_dur=14, band_fr=230, out_dir=(0.5, 0.86), out_frac=0.25)
FR_HERO_IN = Front(229, 241, HB_TOP[0] - 40, HB_TOP[0] + HB_TOP[2] + 40)


def hero_state2(f):
    if f < T_TAB_ANSWER:
        tab, tab2, tab_t = (1, 0, ph(f, T_TAB_SEARCH, T_TAB_SEARCH + 6)) if f >= T_TAB_SEARCH else (1, None, 0)
        if f < T_TAB_SEARCH + 2.5:
            s, sel = TYPE, smooth(f, T_TAB_SEARCH - 0.5, T_TAB_SEARCH + 1) if f >= T_TAB_SEARCH - 0.5 else 0
        else:
            n = sum(1 for i in range(len(QUERY)) if f >= T_QUERY + 0.7 * i)
            s, sel = QUERY[:n], 0
        typing = T_QUERY - 1 <= f < T_QUERY + 0.7 * len(QUERY) + 1
        caret = T_TAB_SEARCH + 2.5 <= f < T_PRESS2 and (typing or ((f - 240) % 20) < 12)
        press = pulse(f, T_PRESS2)
    else:
        tab, tab2, tab_t = 0, 2, ph(f, T_TAB_ANSWER, T_TAB_ANSWER + 6)
        if f < T_TAB_ANSWER + 2.5:
            s, sel = QUERY, smooth(f, T_TAB_ANSWER - 0.5, T_TAB_ANSWER + 1)
        else:
            n = sum(1 for i in range(len(TASK)) if f >= T_TASK + 0.45 * i)
            s, sel = TASK[:n], 0
        typing = T_TASK - 1 <= f < T_TASK + 0.45 * len(TASK) + 1
        caret = T_TAB_ANSWER + 2.5 <= f < 336 and (typing or ((f - 300) % 20) < 12)
        press = 0.0
    return dict(rect=HB_TOP, tab=tab, tab2=tab2, tab_t=tab_t, text_in=s, sel=sel, caret=caret, press=press)


# ================================================================= Search: ranked rows
RES = [  # title, url, description (invented, under .example)
    ("Ferry timetable | Port Ellis", "portellis.example/ferry", "Daily sailings to Gull Island"),
    ("Harbour news: winter sailings", "harbournews.example/winter", "Changes to the evening crossings"),
    ("Getting to Gull Island", "gullisland.example/travel", "Ferries leave from Pier 2"),
    ("Port Ellis visitor guide", "visitellis.example/guide", "Where to stay, eat and park"),
]
RS_X0, RS_X1 = MD_X0 + 20, MD_X1 - 20
RS_TJ = [32, 38, 44, 50]                       # title row centres (cells)
RS_TITLE_X = RS_X0 + 92
RS_TS, RS_US = 26, 19


def _rs_cells(r):
    ty, uy = gy(RS_TJ[r]), gy(RS_TJ[r] + 2)
    title, url, desc = RES[r]
    pts = []
    # the rank numeral is itself dot matrix (Doto): a 2 x 3 block of dots
    for i in range(2):
        for j in range(3):
            x, y = cell_xy(nearest_cell(RS_X0 + 22, ty)[0] + i, RS_TJ[r] + j)
            pts.append((x, y, "hot", 5))
    pts += row_cells(RS_TITLE_X + 4, RS_TITLE_X + tw(SANS, RS_TS, title, 500) - 4, ty, 100 + r, hold=5)
    uw = tw(MONO, RS_US, url)
    pts += row_cells(RS_TITLE_X + 4, RS_TITLE_X + uw - 4, uy, 110 + r, hold=5, kind="hot")
    dx = RS_TITLE_X + uw + 30
    pts += row_cells(dx, dx + tw(SANS, 19, desc), uy, 120 + r, hold=5, kind="ring", step=1)
    return dedupe(pts)


RS_CELLS = [_rs_cells(r) for r in range(4)]
FR_RS_IN = [Front(265 + 4 * r, 276 + 4 * r, RS_X0 - 40, RS_X1 + 40) for r in range(4)]
FR_RS_OUT = Front(301, 312, gy(30), gy(54), (0, 1))
MV_FS = Move([], dedupe([p for cc in RS_CELLS for p in cc]), dep=lambda x, y: 0,
             arr=lambda x, y: FR_RS_IN[min(range(4), key=lambda r: abs(gy(RS_TJ[r] + 1) - y))].time(x, y) - 1,
             seed=17, window=(250, 300), band_fr=262, in_dur=(10, 17))
DOCK = {0: 0, 2: 1}                             # result row -> sources entry


def draw_row(c, r, parts=("rank", "title", "url", "desc", "rule")):
    ty, uy = gy(RS_TJ[r]), gy(RS_TJ[r] + 2)
    title, url, desc = RES[r]
    if "rank" in parts:
        text(c, f"{r + 1:02d}", RS_X0 + 30, (ty + uy) / 2 + 12, DOTO, 38, BLUE_70 if r else BLUE_60, align="center", wght=700)
    if "title" in parts:
        text(c, title, RS_TITLE_X, ty + 9, SANS, RS_TS, WHITE, wght=500)
    if "url" in parts:
        text(c, url, RS_TITLE_X, mono_base(uy, RS_US), MONO, RS_US, BLUE_70)
    if "desc" in parts:
        dx = RS_TITLE_X + tw(MONO, RS_US, url) + 14
        c.drawCircle(dx + 2, uy, 2, P(TEXT_3))
        text(c, desc, dx + 16, uy + 6.5, SANS, 19, TEXT_3)
    if "rule" in parts and r < 3:
        c.drawLine(RS_X0, uy + 40, RS_X1, uy + 40, P(HAIR, 1, 1.0))


def draw_rows(c, f):
    for r in range(4):
        if f < FR_RS_IN[r].t0:
            continue
        b = sk.Rect.MakeLTRB(RS_X0 - 10, gy(RS_TJ[r]) - 34, RS_X1 + 10, gy(RS_TJ[r] + 2) + 42)
        parts = ("rank", "title", "desc", "rule") if (r in DOCK and f >= T_DOCK[0]) else ("rank", "title", "url", "desc", "rule")
        both(c, b, FR_RS_IN[r], FR_RS_OUT if f >= FR_RS_OUT.t0 else None, f, 50,
             lambda r=r, parts=parts: draw_row(c, r, parts))
        if r not in DOCK and f >= FR_RS_OUT.t0:
            pass


# ================================================================= Answers: the JSON card
AN_X0, AN_X1, AN_Y0, AN_Y1 = gx(26), gx(93), gy(30), gy(54)      # 424-1496 x 488-872
AN_HEAD = gy(32)
AN_SIZE = 22
AN_TX = AN_X0 + 64
AN_J = [35 + 2 * n for n in range(9)]
S_, K_, F_ = CODE_STR, CODE_KEY, CODE_FG
SRC = ["https://portellis.example/ferry", "https://gullisland.example/travel"]
AN_LINES = [
    [('"json_content"', K_), (": {", F_)],
    [("  ", F_), ('"first_ferry"', K_), (": ", F_), ('"06:40"', S_), (",", F_)],
    [("  ", F_), ('"last_ferry"', K_), (": ", F_), ('"21:15"', S_), (",", F_)],
    [("  ", F_), ('"departs_from"', K_), (": ", F_), ('"Pier 2"', S_)],
    [("},", F_)],
    [('"sources"', K_), (": [", F_)],
    [("  ", F_), ('"https://', S_), ("@0", S_), ('",', S_)],
    [("  ", F_), ('"https://', S_), ("@1", S_), ('"', S_)],
    [("]", F_)],
]
AN_HEAD_REQ = [('"mode"', CODE_KEY), (": ", CODE_FG), ('"fast"', CODE_STR)]
T_DOCK = (303.0, 320.0)
T_BADGE = (321.0, 325.0)


def _an_parts(n):
    out = []
    for s, h in AN_LINES[n]:
        if s.startswith("@"):
            out.append((SRC[int(s[1])][len("https://"):], h))
        else:
            out.append((s, h))
    return out


def dock_xy(m):
    """Where the docked URL (without https://) sits in sources line m."""
    n = 6 + m
    x = AN_TX + tw(MONO, AN_SIZE, '  "https://')
    return x, mono_base(gy(AN_J[n]), AN_SIZE)


def _an_cells():
    pts = outline_cells(AN_X0, AN_Y0, AN_X1, AN_Y1, 130, hold=5, ring=0.5)
    pts += row_cells(AN_X0 + 22, AN_X0 + 74, AN_HEAD, 131, hold=5, kind="hot")
    pts += row_cells(AN_X0 + 92, AN_X0 + 92 + tw(SANS, 19, "Answer", 500), AN_HEAD, 132, hold=5)
    for n in range(9):
        if n in (6, 7):
            continue
        w_ = sum(tw(MONO, AN_SIZE, s) for s, _ in _an_parts(n))
        lead = tw(MONO, AN_SIZE, "  ") if AN_LINES[n][0][0] == "  " else 0
        pts += row_cells(AN_TX + lead + 4, AN_TX + w_ - 4, gy(AN_J[n]), 140 + n, hold=5)
    return dedupe(pts)


AN_CELLS = _an_cells()
FR_AN_IN = Front(308, 323, AN_Y0 - 40, AN_Y1 + 40, (0, 1))
FR_AN_OUT = Front(338, 349, (AN_X0 + AN_Y0) * 0.7071 - 60, (AN_X1 + AN_Y1) * 0.7071 + 60, (1, 1))
FR_HERO_OUT2 = Front(336, 346, HB_TOP[0] - 40, HB_TOP[0] + HB_TOP[2] + 40)


def _sa_A():
    pts = []
    for r in range(4):
        for p in RS_CELLS[r]:
            if r in DOCK and abs(p[1] - gy(RS_TJ[r] + 2)) < 2 and p[2] == "hot" and p[0] < RS_TITLE_X + 420:
                continue      # the URL row itself docks as crisp text
            pts.append((p[0], p[1], p[2], 3))
    return dedupe(pts)


MV_SA = Move(_sa_A(), AN_CELLS, dep=lambda x, y: FR_RS_OUT.time(x, y) + 1 + hash01(int(x), int(y), 16),
             arr=lambda x, y: FR_AN_IN.time(x, y) - 1, seed=18, window=(298, 332), min_dur=5, max_dur=18,
             band_fr=305, bend=0.25, out_frac=0.3)


def draw_answer(c, f, docked=True):
    c.drawRRect(rrect(AN_X0, AN_Y0, AN_X1 - AN_X0, AN_Y1 - AN_Y0, 14), P(CODE_BG))
    c.drawRRect(rrect(AN_X0, AN_Y0, AN_X1 - AN_X0, AN_Y1 - AN_Y0, 14), P(HAIR, 1, 1.2))
    traffic(c, AN_X0 + 28, AN_HEAD)
    text(c, "Answer", AN_X0 + 92, AN_HEAD + 6.5, SANS, 19, TEXT_2, wght=500)
    rw = sum(tw(MONO, 17, s) for s, _ in AN_HEAD_REQ)
    toks(c, AN_HEAD_REQ, AN_X1 - 28 - rw, AN_HEAD + 6, MONO, 17, 0.85)
    c.drawLine(AN_X0 + 1, AN_HEAD + 26, AN_X1 - 1, AN_HEAD + 26, P(HAIR, 1, 1.2))
    for n in range(9):
        y = mono_base(gy(AN_J[n]), AN_SIZE)
        if n in (6, 7):
            m = n - 6
            parts = AN_LINES[n]
            x = toks(c, parts[:2], AN_TX, y, MONO, AN_SIZE)
            if docked:
                text(c, SRC[m][len("https://"):], x, y, MONO, AN_SIZE, CODE_STR)
            x += tw(MONO, AN_SIZE, SRC[m][len("https://"):])
            toks(c, parts[3:], x, y, MONO, AN_SIZE)
        else:
            toks(c, AN_LINES[n], AN_TX, y, MONO, AN_SIZE)


def draw_badges(c, f, a=1.0):
    for m in range(2):
        t = T_BADGE[m]
        if f < t - 1:
            continue
        q = overshoot(f, t - 1, t + 6, 2.2)
        y = gy(AN_J[6 + m])
        x = AN_X0 + 34
        s = max(0.0, q)
        c.save()
        c.translate(x, y)
        c.scale(s, s)
        c.drawRRect(rrect(-13, -13, 26, 26, 7), P(BLUE, a))
        text(c, str(m + 1), 0, 8, DOTO, 22, WHITE, a, align="center", wght=800)
        c.restore()


def dock_flight(c, f):
    """The two cited result URLs travel into sources[0] and sources[1]."""
    for r, m in DOCK.items():
        q = travel(f, T_DOCK[0] + 3 * m, T_DOCK[1] + 3 * m, 2.3)
        x0, y0 = RS_TITLE_X, mono_base(gy(RS_TJ[r] + 2), RS_US)
        x1, y1 = dock_xy(m)
        size = lerp(RS_US, AN_SIZE, q)
        text(c, RES[r][1], lerp(x0, x1, q) - 70 * math.sin(math.pi * q), lerp(y0, y1, q), MONO, size,
             mixhex(BLUE_70, CODE_STR, q))


# ================================================================= hand-off: everything to dots
HANDOFF = (680.0, 600.0)   # build.py's Brand mark forms here


def _handoff_cells():
    out = []
    ci, cj = nearest_cell(*HANDOFF)
    for di in range(-10, 11):
        for dj in range(-10, 11):
            d = math.hypot(di, dj)
            if d <= 10 and hash01(ci + di, cj + dj, 300) < 0.75 * (1 - d / 12):
                x, y = cell_xy(ci + di, cj + dj)
                out.append((x, y, "on", None))
    return out


HAND_CELLS = _handoff_cells()


def _out_dep(x, y):
    if y < HB_TOP[1] + HB_TOP[3] + 6:
        return FR_HERO_OUT2.time(x, y) + 1 + hash01(int(x), int(y), 18)
    return FR_AN_OUT.time(x, y) + 1 + hash01(int(x), int(y), 17)


_OUT_A = dedupe([(x, y, k, 3) for x, y, k, _ in AN_CELLS]
                + [(x, y, k, (None if isinstance(k, tuple) else 3)) for x, y, k, _ in _HERO_TOP_CELLS]
                + [(x, y, "on", 3) for x, y, _, _ in row_cells(AN_TX + tw(MONO, AN_SIZE, '  "https://'), AN_TX + 520, gy(AN_J[6]), 150)]
                + [(x, y, "on", 3) for x, y, _, _ in row_cells(AN_TX + tw(MONO, AN_SIZE, '  "https://'), AN_TX + 540, gy(AN_J[7]), 151)])
_HAND_A = [p for p in _OUT_A if not isinstance(p[2], tuple) and p[0] > 780 and p[1] > 470
           and hash01(int(p[0]), int(p[1]), 23) < 0.55]
_HAND_KEYS = {(round(p[0]), round(p[1])) for p in _HAND_A}
MV_OUT = Move([p for p in _OUT_A if (round(p[0]), round(p[1])) not in _HAND_KEYS], [], dep=_out_dep,
              arr=lambda x, y: 0, seed=19, window=(334, 360), band_fr=350, out_dir=(0.62, 0.78),
              out_dur=(7, 10), out_fade=3, bend=0.18, end_fade=(354.0, 359.5))
# the hand-off: at f359 these are spread to the right of (700, 560), mid-flight at full speed toward
# build.py's Brand mark at (680, 600); they would land f372-382, build.py takes over at f360.
MV_HAND = Move(_HAND_A, HAND_CELLS, dep=_out_dep, arr=lambda x, y: 372 + 10 * hash01(int(x), int(y), 19),
               seed=20, window=(334, 360), min_dur=20, max_dur=46, band_fr=350, out_dir=(0.62, 0.78),
               out_dur=(7, 10), out_fade=3, bend=0.12, end_fade=(354.0, 359.5))


# ================================================================= the stage
def stage(c, f):
    # --- opening and Scrape (f0-124)
    if f < 34:
        draw_open(c, f)
    elif f < 122:
        st = hero_state1(f)
        draw_press_light(c, f, st["rect"], T_PRESS)
        txt = st["text_in"] if f < T_ROOT[0] else ""
        b = sk.Rect.MakeXYWH(st["rect"][0] - 4, st["rect"][1] - 4, st["rect"][2] + 8, st["rect"][3] + 8)
        both(c, b, None, FR_HERO_OUT if f >= FR_HERO_OUT.t0 else None, f, 60,
             lambda: hero(c, st["rect"], text_in=txt, caret=st["caret"], press=st["press"],
                          ring=f >= 44 and f < MV_MT.window[0], tabs_a=st["tabs_a"], globe_a=st["globe_a"]))
    MV_RING.draw(c, f)
    if FR_MD_IN.t0 <= f < FR_MD_OUT.t1 + 1:
        both(c, MD_BOUNDS, FR_MD_IN, FR_MD_OUT if f >= FR_MD_OUT.t0 else None, f, 60, lambda: draw_md(c))
    MV_FW.draw(c, f)
    MV_WM.draw(c, f)
    # --- Map (f108-190)
    if T_ROOT[0] <= f < 190:
        draw_tree(c, f)
    MV_MT.draw(c, f)
    # --- Crawl (f178-240)
    if 180 <= f < 240:
        draw_cards(c, f)
    MV_TC.draw(c, f)
    # --- the box returns; Search; Answers (f229-352)
    if FR_HERO_IN.t0 <= f < 352:
        st = hero_state2(f)
        b = sk.Rect.MakeXYWH(HB_TOP[0] - 4, HB_TOP[1] - 4, HB_TOP[2] + 8, HB_TOP[3] + 8)
        fin = FR_HERO_IN if f < FR_HERO_IN.t1 + 1 else None
        fout = FR_HERO_OUT2 if f >= FR_HERO_OUT2.t0 else None
        ring = MV_CH.window[1] <= f < MV_OUT.window[0]
        both(c, b, fin, fout, f, 60, lambda: hero(c, HB_TOP, tab=st["tab"], tab2=st["tab2"], tab_t=st["tab_t"],
                                                    text_in=st["text_in"], sel=st["sel"], caret=st["caret"],
                                                    press=st["press"], ring=ring))
        draw_press_light(c, f, HB_TOP, T_PRESS2)
    MV_CH.draw(c, f)
    if FR_RS_IN[0].t0 <= f < FR_RS_OUT.t1 + 1:
        draw_rows(c, f)
    MV_FS.draw(c, f)
    if FR_AN_IN.t0 <= f < FR_AN_OUT.t1 + 1:
        docked = f >= T_DOCK[1] + 3
        both(c, sk.Rect.MakeLTRB(AN_X0 - 4, AN_Y0 - 4, AN_X1 + 4, AN_Y1 + 4), FR_AN_IN,
             FR_AN_OUT if f >= FR_AN_OUT.t0 else None, f, 70,
             lambda: (draw_answer(c, f, docked), draw_badges(c, f)))
    if T_DOCK[0] <= f < T_DOCK[1] + 3:
        dock_flight(c, f)
    MV_SA.draw(c, f)
    MV_OUT.draw(c, f)
    MV_HAND.draw(c, f)


def draw(c, f):
    background(c, f, ENERGY(f))
    stage(c, f)
    headline(c, f)
    route_chip(c, f)
    finish(c, f)


# ================================================================= sound
SOUND_CUES = [
    (0.0, "whoosh", "f0 already moving: the mark's circle rolls right into the notch (site hover curve)"),
    (9.0, "pop", "circle seats in the notch at the peak of its springy overshoot"),
    (20.0, "whoosh", "the filled square stretches into the hero panel, the circle peels off the corner"),
    (27.0, "form", "field dots condense into the hero box's dotted ring (f27-42)"),
    (34.0, "snap", "the circle lands as the blue arrow button"),
    (36.0, "tab", "tabs rack in, Scrape active"),
] + [(T_TYPE + 2 * i, "type", f"key '{ch}' of example.com") for i, ch in enumerate(TYPE)] + [
    (T_PRESS, "click", "k=2: the arrow button is pressed, light runs out of it"),
    (62.0, "whoosh", "the box compacts to the top of the stage while dots lift off the bands"),
    (72.0, "form", "dots land as a wireframe of example.com (page frame, title tab, paragraph lines)"),
    (90.0, "form", "k=3: wireframe dots stretch into the Markdown card, resolving left to right"),
    (112.0, "dissolve", "box and Markdown card break into dots"),
    (120.0, "whoosh", "example.com flies from the input to the root; dots pour down the trunk"),
] + [(R_ROW[n], "snap", f"map row {TREE[n][0]}") for n in range(len(TREE))] + [
    (180.0, "whoosh", "five paths fly out of the tree into a fan of page cards; the tree becomes dots"),
    (192.0, "form", "cards condense from dots and resolve into Markdown, centre card first"),
    (225.0, "dissolve", "the cards break into dots that stream up into the box's dotted ring"),
    (238.0, "form", "the hero box re-forms at the top of the stage"),
    (T_TAB_SEARCH, "tab", "k=8: tab Scrape -> Search on the beat"),
    (T_QUERY, "type", "query burst starts: Port Ellis ferry times (0.7 f per key, to f258)"),
    (T_PRESS2, "click", "arrow pressed"),
    (265.0, "form", "result 01 condenses from dots"),
    (269.0, "snap", "result 02"),
    (273.0, "snap", "result 03"),
    (277.0, "snap", "result 04"),
    (T_TAB_ANSWER, "tab", "k=10: tab Search -> Answer on the beat"),
    (T_TASK, "type", "task burst: When do Port Ellis ferries run? (to f317)"),
    (302.0, "dissolve", "result rows break into dots"),
    (310.0, "form", "dots condense into the JSON answer card, top to bottom"),
    (318.0, "whoosh", "the two cited URLs dock into sources"),
    (T_BADGE[0], "pop", "source 1 badge"),
    (T_BADGE[1], "pop", "source 2 badge"),
    (337.0, "dissolve", "hand-off: box and answer card break into dots, streaming down-right into the bands"),
    (350.0, "whoosh", "the last dots stream toward the Brand mark at (680, 600); build.py takes over at f360"),
]

# fast moves that want 12 motion-blur samples (film.py's FAST list currently covers only (0, 60))
FAST = [(0, 40), (58, 82), (108, 130), (178, 200), (222, 246), (262, 282), (300, 326), (338, 360)]
CUTS = []
