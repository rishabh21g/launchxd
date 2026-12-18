"""LOCAL, f960-1560 (bars 9-13): never leaves -> offline -> 4,000,000+ -> rush -> inhale.

f960       inherited: browser(BROWSER, wifi=1, local=1) + handoff_file() at (960, 641).
f962-992   the window eases left and down to WIN1 to make room; a cloud-upload drifts in at the right.
f994-1008  anticipation: the photo tile leans back (narrow and tall) while a dashed path draws to the cloud.
f1008-1020 launch: it shoots at the cloud, stretched along its velocity.
f1020-1031 contact on the beat: the window's right side stretches out like a membrane (bulge 140 px),
           the tile squashes against it, nearly reaching the cloud.
f1031-1037 the membrane snaps back and flings the tile; the side overshoots inward and wobbles.
f1037-1051 the tile hops back across the window and lands at the centre (f1051) with a wobble.
f1054      "Uploaded: 0 B" (mono) under the window.  f1064 the cloud crosses out (coral slash, cloud-off).
f1111-1114 wifi flips (globe -> wifi-off) with a coral flash and a 2.3x pulse of the glyph.
f1114-1130 the photo parks at the left; "Compress PDF" header; report.pdf drops in, lands f1141.
f1150-1170 a big slow squeeze leaves it smaller; 12.4 MB -> 3.2 MB rolls in mono, bar to 26 %.
f1230-1250 the window shrinks to a mini-browser tile at the field centre, lands f1260.
f1268-1346 it divides like a cell, 12 generations, each faster, into a field of 4,032 mini-browser
           tiles that fills the frame under the headline. Counter (mono) rolls to 4,000,000+ by f1356.
f1356-1410 the field sparkles with small hops; a ripple at f1380.
f1410-1526 the rush: the field drains toward the mark in a light vortex, accelerating, every tile
           stretched along its velocity, into four jelly tiles in the logo's colours that grow as
           they absorb it. Last tile in at ~f1526.
f1530-1559 inhale: still; the four tiles draw in 4% (f1530-1550) and release to exactly 1.0 by f1557.
f1559      exactly background(lift=0) + draw_logo(c, *LOGO_END, outer_a=0, jelly=1) + finish.
"""
import math
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import (W, H, SANS, MONO, TEXT, TEXT_2, TEXT_3, SURF, SURF_2, INK_2, HAIR, CORAL, SUN,
                    TILE_INK, LOCAL_GREEN, BAR_H, smooth, ph, arrive, depart, travel, lerp, mixhex,
                    hash01, wobble, text, tw, cap_height)

# ---------------------------------------------------------------- local helpers


@lru_cache(maxsize=8192)
def P(h, a8=255, stroke=0.0, blur=0.0):
    """Cached paint (alpha as a byte). Never mutate the result."""
    return cm.paint(h, a8 / 255.0, stroke=stroke, blur=blur)


def pa(h, a, stroke=0.0, blur=0.0):
    return P(h, max(0, min(255, round(a * 255))), stroke, blur)


def stretch(c, cx, cy, vx, vy, k_per=0.0055, cap=0.38):
    """Directional, volume-preserving stretch about (cx, cy) along the velocity (content stays upright).
    Caller must c.save() first and c.restore() after."""
    v = math.hypot(vx, vy)
    k = min(cap, v * k_per)
    if k < 0.004:
        return 0.0
    ang = math.degrees(math.atan2(vy, vx))
    c.translate(cx, cy)
    c.rotate(ang)
    c.scale(1 + k, 1 / (1 + k))
    c.rotate(-ang)
    c.translate(-cx, -cy)
    return k


@lru_cache(maxsize=64)
def _icon_dom(name, hexcol, stroke):
    """Local copy of common._icon_dom that keeps the SVG bytes alive (sk.Data.MakeWithCopy):
    common's inline MemoryStream(bytes) fails to parse icons over ~450 bytes, e.g. wifi-off."""
    s = (cm.ICONS / f"{name}.svg").read_text()
    s = s.replace("currentColor", "#" + hexcol).replace('stroke-width="2"', f'stroke-width="{stroke}"')
    raw = s.encode()
    data = sk.Data.MakeWithCopy(raw)
    stream = sk.MemoryStream(data)        # hold every wrapper until the parse is done
    d = sk.SVGDOM.MakeFromStream(stream)
    del stream, data, raw
    if d is None:
        raise FileNotFoundError(name)
    return d


def icon(c, name, cx, cy, size, color=TEXT, a=1.0, stroke=2.0):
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


def win_rect(f):
    return cm.lerp_rect(cm.BROWSER, WIN1, travel(f, 962, 992, 2.2))


def content_c(r):
    return (r.centerX(), (r.top() + BAR_H + r.bottom()) / 2)


# ---------------------------------------------------------------- geometry
WIN1 = sk.Rect.MakeLTRB(250, 280, 1310, 860)
C1 = content_c(WIN1)                     # (780, 599): the photo's home in the moved window
WIN_CY = WIN1.centerY()                  # 570: the right side's apex (the bulge peaks mid-side)
CLOUD = (1530, 500)
CLOUD_S = 150
TS = 150                                 # the photo tile

T_ANT, T_GO, T_HIT, T_PEAK, T_REL, T_LAND = 994.0, 1008.0, 1020.0, 1031.0, 1037.0, 1051.0
B_MAX = 140.0
HIT_SQ = -0.27


# ---------------------------------------------------------------- beat 1: the membrane bounce
def membrane(f):
    """Right-side bulge in px (+ out) and the bulge pair for browser()."""
    if f < T_HIT:
        b = 0.0
    elif f < T_PEAK:
        b = B_MAX * arrive(f, T_HIT, T_PEAK, 2.0)
    elif f < T_REL:
        b = B_MAX * (1 - depart(f, T_PEAK, T_REL, 2.2))
    else:
        t = (f - T_REL) / 60.0
        b = -0.42 * B_MAX * math.exp(-6.0 * t) * math.sin(2 * math.pi * 2.8 * t)
    side = -0.10 * max(0.0, b) + 0.06 * max(0.0, -b)            # top/bottom pull in while the side is out
    bb = side + 28 * wobble(f, T_LAND, 0.26, 3.0, 6.5)        # the landing jiggles the floor a little
    return b, (0.0, side, b, bb)


def _contact_x(b, s):
    w = TS * (1 + s)
    return WIN1.right() + 0.90 * b - w / 2


def photo_pos(f):
    """(cx, cy, sq, anchor) of the photo tile, pure in f. sq is the tile's own axis squash."""
    if f < 994:
        cx, cy = content_c(win_rect(f))
        return cx, cy, 0.0, "center"
    if f < T_GO:
        q = smooth(f, T_ANT, T_GO)
        return C1[0] - 30 * q, C1[1] + 6 * q, -0.13 * q, "center"
    if f < T_HIT:
        u = depart(f, T_GO, T_HIT, 1.7)
        a = (C1[0] - 30, C1[1] + 6)
        k = (_contact_x(0.0, 0.0), WIN_CY)
        s = -0.13 * (1 - smooth(f, T_GO, T_GO + 3))
        return lerp(a[0], k[0], u), lerp(a[1], k[1], u), s, "center"
    if f < T_REL:
        b, _ = membrane(f)
        if f < T_PEAK:
            s = HIT_SQ * arrive(f, T_HIT, T_HIT + 5, 2.0)
        else:
            s = HIT_SQ * (1 - smooth(f, T_PEAK + 1, T_REL))
        return _contact_x(b, s), WIN_CY, s, "center"
    if f < T_LAND:
        u = ph(f, T_REL, T_LAND)
        x = lerp(_contact_x(0.0, 0.0), C1[0], arrive(f, T_REL, T_LAND, 1.7))
        y = lerp(WIN_CY, C1[1], u) - 62 * math.sin(math.pi * u)
        return x, y, 0.0, "center"
    if f < 1114:
        return C1[0], C1[1], wobble(f, T_LAND, 0.27), "bottom"
    # beat 2: hop to the left and park smaller
    return park_pos(f)


PARK = (430, 640, 104)


def park_pos(f):
    u = ph(f, 1114, 1128)
    x = lerp(C1[0], PARK[0], arrive(f, 1114, 1128, 1.6))
    y = lerp(C1[1], PARK[1], u) - 70 * math.sin(math.pi * u)
    return x, y, wobble(f, 1128, 0.2), ("bottom" if f >= 1128 else "center")


def photo_size(f):
    return lerp(TS, PARK[2], smooth(f, 1114, 1126))


def draw_photo(c, f):
    cx, cy, s, anchor = photo_pos(f)
    vx = photo_pos(f + 0.5)[0] - photo_pos(f - 0.5)[0]
    vy = photo_pos(f + 0.5)[1] - photo_pos(f - 0.5)[1]
    if T_HIT - 0.5 <= f < T_REL + 0.5:
        vx = vy = 0.0                    # pressed against the membrane: its own squash, no flight stretch
    if anchor == "bottom":
        vx = vy = 0.0
    size = photo_size(f)
    c.save()
    stretch(c, cx, cy, vx, vy)
    cm.tile(c, cx, cy, size, CORAL, sq=s, anchor=anchor, icon="image", label="photo.jpg")
    c.restore()


def draw_cloud(c, f, a_mul=1.0):
    a = smooth(f, 972, 994) * a_mul
    if a <= 0.003:
        return
    bob = 7 * math.sin(2 * math.pi * (f - 972) / 110.0)
    x = CLOUD[0] + 60 * (1 - arrive(f, 972, 996, 3))
    y = CLOUD[1] + bob
    # it leans in as the file comes for it, then gets crossed out
    reach = 0.10 * smooth(f, T_GO, T_PEAK) * (1 - smooth(f, T_PEAK, T_REL + 6))
    pulse = wobble(f, 1064, 0.22, 3.2, 6.0)
    sx, sy = cm.squash(pulse)
    sc = 1 + reach
    off = smooth(f, 1062, 1068)
    halo_a = a * (0.55 - 0.35 * off)
    c.save()
    c.translate(x, y)
    c.scale(sc * sx, sc * sy)
    dash = sk.Paint(AntiAlias=True)
    dash.setColor(cm.col(TEXT_3, halo_a))
    dash.setStyle(sk.Paint.kStroke_Style)
    dash.setStrokeWidth(2.0)
    dash.setPathEffect(sk.DashPathEffect.Make([10.0, 9.0], (f * 0.6) % 19))
    c.drawCircle(0, 0, 112, dash)
    col_on = mixhex(TEXT, TEXT_3, off)
    icon(c, "cloud-upload", 0, 0, CLOUD_S, col_on, a * (1 - smooth(f, 1063, 1067)), stroke=1.6)
    if off > 0:
        icon(c, "cloud-off", 0, 0, CLOUD_S, TEXT_3, a * smooth(f, 1063, 1067), stroke=1.6)
        # the coral slash over the icon's own diagonal (2,2)->(22,22) in the 24 box
        s = CLOUD_S / 24.0
        p = sk.Path()
        p.moveTo(-10 * s, -10 * s)
        p.lineTo(10 * s, 10 * s)
        c.drawPath(cm.partial(p, arrive(f, 1062, 1069, 2.5)), pa(CORAL, a, stroke=5.0))
    c.restore()


def draw_intent(c, f, r):
    """A dashed path from the photo toward the cloud: the file's intention."""
    a = smooth(f, 994, 1000) * (1 - smooth(f, 1014, 1020))
    if a <= 0.003:
        return
    x0, y0 = photo_pos(f)[0] + TS / 2 + 14, photo_pos(f)[1]
    x1, y1 = CLOUD[0] - 92, CLOUD[1] + 10
    path = sk.Path()
    path.moveTo(x0, y0)
    path.quadTo((x0 + x1) / 2, min(y0, y1) - 40, x1, y1)
    dash = sk.Paint(AntiAlias=True)
    dash.setColor(cm.col(TEXT_2, 0.8 * a))
    dash.setStyle(sk.Paint.kStroke_Style)
    dash.setStrokeWidth(3.0)
    dash.setStrokeCap(sk.Paint.kRound_Cap)
    dash.setPathEffect(sk.DashPathEffect.Make([2.0, 14.0], -f * 1.5))
    c.drawPath(cm.partial(path, arrive(f, 994, 1006, 2.2)), dash)


def draw_uploaded(c, f, a_mul=1.0):
    q = arrive(f, 1054, 1063, 3)
    a = q * a_mul
    if a <= 0.003:
        return
    size = 30
    cx = WIN1.centerX()
    y = WIN1.bottom() + 52 - 10 * (1 - q)
    s1, s2 = "Uploaded: ", "0 B"
    w1, w2 = tw(MONO, size, s1, 500), tw(MONO, size, s2, 700)
    x = cx - (w1 + w2) / 2
    text(c, s1, x, y, MONO, size, TEXT_2, a, wght=500, blur=3 * (1 - q))
    pop = 1 + 0.5 * wobble(f, 1056, 0.3, 3.2, 7)
    c.save()
    c.translate(x + w1 + w2 / 2, y - cap_height(MONO, size, 700) / 2)
    c.scale(pop, 1 / pop)
    text(c, s2, -w2 / 2, cap_height(MONO, size, 700) / 2, MONO, size, LOCAL_GREEN, a, wght=700)
    c.restore()


def draw_contact_light(c, f, r, bul):
    """Light on contact: the stretched side charges as the file presses it, falls off after the fling."""
    t = smooth(f, T_HIT - 1, T_HIT + 3) * (1 - smooth(f, T_REL, T_REL + 14))
    if t <= 0.003 or f >= 1110:
        return
    b = max(0.0, bul[2])
    a = t * (0.25 + 0.6 * b / B_MAX)
    path = cm.membrane_path(r, 18.0, bul)
    c.save()
    c.clipRect(sk.Rect.MakeLTRB(r.right() - 30, r.top() - 40, r.right() + 400, r.bottom() + 40))
    g = cm.paint(CORAL, 0.35 * a, stroke=10, blur=9)
    g.setBlendMode(sk.BlendMode.kPlus)
    c.drawPath(path, g)
    c.drawPath(path, pa("FFFFFF", 0.55 * a, stroke=2.2))
    c.restore()


# ---------------------------------------------------------------- beat 2: offline
WIFI_ON, WIFI_OFF = 1111.0, 1114.0
PDF_LAND = 1141.0
PDF_BASE = 690.0                       # the PDF tile's floor (its bottom edge at rest)
PDF_S0, PDF_S1 = 176.0, 124.0


def wifi_state(f):
    return 1 - smooth(f, WIFI_ON, WIFI_OFF)


def draw_wifi_flash(c, f, r):
    if f < WIFI_ON - 1:
        return
    gx, gy = r.right() - 186, r.top() + BAR_H / 2
    # cover the chrome's own glyph and redraw it pulsing
    c.drawRRect(cm.rrect(gx - 16, gy - 16, 32, 32, 6), pa(INK_2, 1))
    t = f - WIFI_OFF
    if f < WIFI_OFF:
        sc = 1 + 1.3 * smooth(f, WIFI_ON, WIFI_OFF)
    else:
        sc = 1 + 1.3 * math.exp(-0.2 * t) * math.cos(0.42 * t)
    sq = 0.22 * math.exp(-0.18 * max(0, t)) * math.sin(0.55 * max(0, t))
    fl = math.exp(-max(0.0, f - WIFI_ON - 2) / 7.0) * smooth(f, WIFI_ON, WIFI_ON + 2)
    if fl > 0.01:
        g = cm.paint(CORAL, 0.55 * fl, blur=22)
        g.setBlendMode(sk.BlendMode.kPlus)
        c.drawCircle(gx, gy, 30, g)
        rr = lerp(16, 74, arrive(f, WIFI_ON + 1, WIFI_ON + 18, 2.5))
        c.drawCircle(gx, gy, rr, pa(CORAL, 0.7 * (1 - ph(f, WIFI_ON + 1, WIFI_ON + 18)), stroke=2.5))
    w = wifi_state(f)
    sx, sy = cm.squash(sq)
    c.save()
    c.translate(gx, gy)
    c.scale(sc * sx, sc * sy)
    if w > 0.002:
        icon(c, "globe", 0, 0, 20, TEXT_2, w)
    if w < 0.998:
        icon(c, "wifi-off", 0, 0, 20, CORAL, 1 - w, stroke=2.3)
    c.restore()


def pdf_state(f):
    """(cx, cy, size, sq, anchor, vy) of report.pdf."""
    if f < 1126:
        return None
    if f < PDF_LAND:
        u = ph(f, 1126, PDF_LAND)
        y_end = PDF_BASE - PDF_S0 / 2
        y = lerp(WIN1.top() - 40, y_end, u * u)
        vy = 2 * u * (y_end - (WIN1.top() - 40)) / (PDF_LAND - 1126)
        return C1[0], y, PDF_S0, 0.0, "center", vy
    size = lerp(PDF_S0, PDF_S1, smooth(f, 1158, 1170))
    sq = wobble(f, PDF_LAND, 0.28)
    sq += 0.38 * smooth(f, 1150, 1163) * (1 - smooth(f, 1163, 1169))
    sq += wobble(f, 1168, 0.2, 3.0) * smooth(f, 1166, 1169)
    return C1[0], PDF_BASE - size / 2, size, sq, "bottom", 0.0


def pdf_value(f):
    return lerp(12.4, 3.2, smooth(f, 1152, 1170))


def draw_offline_content(c, f):
    # tool header
    ha = arrive(f, 1118, 1128, 3)
    if ha > 0.003:
        hx, hy = WIN1.left() + 44, WIN1.top() + BAR_H + 56
        cm.tile(c, hx + 20, hy - 9 + 6 * (1 - ha), 40, cm.CAT["PDF"], ha, icon="file-text", gloss=0.4, shadow=0)
        text(c, "Compress PDF", hx + 56, hy + 1 + 6 * (1 - ha), SANS, 28, TEXT, ha, wght=650)
    st = pdf_state(f)
    if st is None:
        return
    cx, cy, size, sq, anchor, vy = st
    c.save()
    stretch(c, cx, cy, 0, vy)
    cm.tile(c, cx, cy, size, SUN, sq=sq, anchor=anchor, icon="file-text", label="report.pdf")
    c.restore()
    # readout
    ra = arrive(f, PDF_LAND + 1, PDF_LAND + 9, 3)
    if ra <= 0.003:
        return
    size_t = 30
    y = PDF_BASE + 62
    mid = C1[0]
    split = arrive(f, 1150, 1160, 3)
    left = "12.4 MB"
    wl = tw(MONO, size_t, left, 600)
    xl = lerp(mid - wl / 2, mid - 40 - wl, split)
    text(c, left, xl, y - 8 * (1 - ra), MONO, size_t, mixhex(TEXT, TEXT_3, split), ra, wght=600)
    if split > 0.003:
        icon(c, "arrow-right", mid, y - cap_height(MONO, size_t) / 2, 26, TEXT_3, split)
        v = pdf_value(f)
        right = f"{v:.1f} MB"
        done = smooth(f, 1168, 1172)
        land = 1 + 0.6 * wobble(f, 1170, 0.25, 3.2, 7)
        wr = tw(MONO, size_t, right, 700)
        c.save()
        c.translate(mid + 40 + wr / 2, y - cap_height(MONO, size_t, 700) / 2)
        c.scale(land, 1 / land)
        text(c, right, -wr / 2, cap_height(MONO, size_t, 700) / 2, MONO, size_t, mixhex(TEXT, LOCAL_GREEN, done),
             split, wght=700)
        c.restore()
    # ratio bar
    ba = ra
    bw, bh = 360, 8
    bx, by = mid - bw / 2, y + 26
    c.drawRRect(cm.rrect(bx, by, bw, bh, bh / 2), pa(SURF_2, ba))
    fill = pdf_value(f) / 12.4
    c.drawRRect(cm.rrect(bx, by, bw * fill, bh, bh / 2), pa(mixhex(TEXT_2, LOCAL_GREEN, smooth(f, 1152, 1172)), ba))


# ---------------------------------------------------------------- the window (beats 1-3)
SHRINK = (1230.0, 1250.0)
S_END = 200.0 / WIN1.width()
O = (960.0, 665.0)                      # the field's centre (y 250..1080)


def shrink_xform(c, f):
    q = travel(f, *SHRINK, 2.6)
    s = lerp(1.0, S_END, q)
    cx0, cy0 = WIN1.centerX(), WIN1.centerY()
    cx, cy = lerp(cx0, O[0], q), lerp(cy0, O[1], q)
    c.translate(cx, cy)
    c.scale(s, s)
    c.translate(-cx0, -cy0)
    return s


def draw_window(c, f):
    r = win_rect(f)
    b, bul = membrane(f) if f < 1110 else (0.0, (0, 0, 0, 0))
    content_a = 1 - smooth(f, 1230, 1240)
    c.save()
    if f >= SHRINK[0]:
        shrink_xform(c, f)
    cm.browser(c, r, wifi=1, local=1, bulge=bul)
    draw_contact_light(c, f, r, bul)
    draw_wifi_flash(c, f, r)
    # content, clipped to the (stretched) window below the chrome
    c.save()
    c.clipPath(cm.membrane_path(r, 18.0, bul), doAntiAlias=True)
    c.clipRect(sk.Rect.MakeLTRB(-4000, r.top() + BAR_H, 6000, 6000))
    if content_a < 0.999:
        c.saveLayerAlpha(None, round(255 * content_a))
    if f < 1230 or content_a > 0.003:
        draw_photo(c, f)
        if f >= 1110:
            draw_offline_content(c, f)
    if content_a < 0.999:
        c.restore()
    c.restore()
    c.restore()


# ---------------------------------------------------------------- beat 3: the field
PITCH = 20.0
LEAF = PITCH * 0.80                    # 16 px tiles, 4 px gaps
FIELD = (0.0, 252.0, 1920.0, 1080.0)
PASTELS = [h for _, h, _, _ in cm.CATS]
PALETTE = cm.LOGO + PASTELS


@lru_cache(maxsize=1)
def field_plan():
    x0, y0, x1, y1 = FIELD
    nx = int((x1 - x0) // PITCH)
    ny = int((y1 - y0) // PITCH) + 1
    ox = O[0] - (nx - 1) * PITCH / 2
    oy = O[1] - (ny - 1) * PITCH / 2
    gx, gy = np.meshgrid(np.arange(nx), np.arange(ny))
    pts = np.stack([ox + gx.ravel() * PITCH, oy + gy.ravel() * PITCH], 1).astype(np.float64)
    n = len(pts)
    # leaf colours: a third logo colours, the rest pastels
    cols = np.empty(n, dtype=np.int64)
    for i in range(n):
        h = hash01(i, 11)
        cols[i] = int(hash01(i, 12) * 4) if h < 0.32 else 4 + int(hash01(i, 13) * len(PASTELS))
    # kd-bisection by levels
    levels = [[np.arange(n)]]
    while True:
        nxt, done = [], True
        for g in levels[-1]:
            if len(g) > 1:
                done = False
                p = pts[g]
                ext = p.max(0) - p.min(0)
                ax = 0 if ext[0] >= ext[1] else 1
                o = g[np.argsort(p[:, ax], kind="stable")]
                h_ = len(o) // 2
                nxt += [o[:h_], o[h_:]]
            else:
                nxt.append(g)
        if done:
            break
        levels.append(nxt)
    D = len(levels) - 1
    depth = []
    for d, groups in enumerate(levels):
        cent = np.array([pts[g].mean(0) for g in groups])
        # a cluster's tile fits inside its bounding box with a gap (so daughters never overlap)
        size = np.array([0.8 * min(np.ptp(pts[g][:, 0]) + PITCH, np.ptp(pts[g][:, 1]) + PITCH) for g in groups])
        col_ = np.array([cols[g[len(g) // 2]] for g in groups])
        jit = np.array([hash01(d, k, 31) for k in range(len(groups))])
        depth.append(dict(cent=cent, size=size, col=col_, jit=jit, groups=groups))
    for d in range(D):
        kids = np.zeros((len(levels[d]), 2), dtype=np.int64)
        k = 0
        for i, g in enumerate(levels[d]):
            if len(g) > 1:
                kids[i] = (k, k + 1)
                k += 2
            else:
                kids[i] = (k, k)
                k += 1
        depth[d]["kids"] = kids
    # leaf index -> its depth-D node (identity order differs): map
    leaf_node = np.zeros(n, dtype=np.int64)
    for k, g in enumerate(levels[D]):
        leaf_node[g[0]] = k
    return dict(pts=pts, cols=cols, depth=depth, D=D, n=n, leaf_node=leaf_node)


DIV0, DIV1 = 1268.0, 1346.0             # division window
DIV_P = 0.62                            # time-to-generation exponent (<1: each generation faster)
GEN0 = 130.0                            # the window-tile's size


def level(f):
    D = field_plan()["D"]
    x = ph(f, DIV0, DIV1)
    return D * x ** (1 / DIV_P)


def gen_time(L):
    """Frame at which generation L completes."""
    D = field_plan()["D"]
    return DIV0 + (DIV1 - DIV0) * (L / D) ** DIV_P


def zoom(L):
    plan = field_plan()
    z0 = GEN0 / plan["depth"][0]["size"][0]
    return z0 * (1 / z0) ** (L / plan["D"])


GEN0_COL = "D8D3C9"                    # the window-tile: a cream body under the dark chrome strip


def field_colour(ci):
    """Field tiles are toned 14 % toward the ink so 4,000 of them don't shout."""
    return _field_cols()[ci]


@lru_cache(maxsize=1)
def _field_cols():
    return [mixhex(h, cm.INK, 0.0 if i < 4 else 0.14) for i, h in enumerate(PALETTE)]


def node_colour(ci, L):
    """Palette colour, from the cream window-tile over the first generations."""
    m = smooth(L, 0.3, 2.6)
    return mixhex(GEN0_COL, field_colour(ci), round(m * 8) / 8)


def mini(c, cx, cy, w, h, colr, a=1.0, glossy=False, sq=0.0, anchor="center"):
    """A mini-browser tile: a jelly body in colr with a dark chrome strip across the top."""
    if glossy:
        x0, y0, x1, y1 = cm.tile(c, cx, cy, min(w, h), colr, a, sq=sq, anchor=anchor, wh=(w, h), shadow=0.8)
        ww, hh = x1 - x0, y1 - y0
        rr = cm.TILE_R * min(w, h)
        c.save()
        c.clipRRect(cm.rrect(x0, y0, ww, hh, rr), doAntiAlias=True)
        c.drawRect(sk.Rect.MakeLTRB(x0, y0, x1, y0 + 0.2 * hh), pa(INK_2, 0.85 * a))
        dr = 0.028 * ww
        for i in range(3):
            c.drawCircle(x0 + 0.12 * ww + i * 2.7 * dr, y0 + 0.1 * hh, dr, pa("5A554D", a))
        c.restore()
        return
    rr = cm.TILE_R * min(w, h)
    c.drawRRect(cm.rrect(cx - w / 2, cy - h / 2, w, h, rr), pa(INK_2, a))
    c.drawRRect(cm.rrect(cx - w / 2, cy - h / 2 + 0.22 * h, w, 0.78 * h, rr), pa(colr, a))


def draw_divide(c, f, L):
    plan = field_plan()
    D = plan["D"]
    z = zoom(L)
    ox, oy = O
    if L >= D:
        draw_field_rest(c, f)
        return
    d = int(L)
    u_raw = L - d
    lv, nx = plan["depth"][d], plan["depth"][d + 1]
    u = np.clip((u_raw - lv["jit"] * 0.4) / 0.6, 0.0, 1.0)
    e = 1 - np.exp(-5.0 * u) * np.cos(2.2 * np.pi * u)
    e2 = np.clip(u / 0.7, 0, 1)
    e2 = e2 * e2 * (3 - 2 * e2)
    kids = lv["kids"]
    par = lv["cent"]
    for side in (0, 1):
        ki = kids[:, side]
        if side == 1:
            sel = ki != kids[:, 0]
        else:
            sel = np.ones(len(ki), bool)
        pc = par[sel]
        kc = nx["cent"][ki[sel]]
        pos = pc + (kc - pc) * e[sel, None]
        sz = lv["size"][sel] + (nx["size"][ki[sel]] - lv["size"][sel]) * e2[sel]
        xs = ox + z * (pos[:, 0] - ox)
        ys = oy + z * (pos[:, 1] - oy)
        ss = z * sz
        # stretch along the split while separating
        dx = np.abs(kc[:, 0] - pc[:, 0])
        dy = np.abs(kc[:, 1] - pc[:, 1])
        k = 0.22 * np.sin(np.pi * np.clip(u[sel] / 0.55, 0, 1))
        kx = np.where(dx >= dy, 1 + k, 1 / (1 + k))
        cols_ = nx["col"][ki[sel]] if side == 1 else lv["col"][sel]
        mix_ = np.where(e2[sel] > 0.5, nx["col"][ki[sel]], cols_)
        for j in range(len(xs)):
            s_ = ss[j]
            if s_ < 0.6:
                continue
            w_, h_ = s_ * kx[j], s_ / kx[j]
            colr = node_colour(int(mix_[j]), L)
            mini(c, xs[j], ys[j], w_, h_, colr, glossy=s_ >= 44)


# rest: sparkle + ripple
def rest_mods(f):
    """Per-leaf uniform scale, squash and y-offset while the field sits (f1346-1410)."""
    plan = field_plan()
    pts = plan["pts"]
    n = plan["n"]
    sc = np.ones(n)
    sq = np.zeros(n)
    dy = np.zeros(n)
    hop_t = _hop_times()
    t = f - hop_t
    on = (t > 0) & (t < 26)
    tt = np.clip(t, 0, 26)
    # a hop: up 7 px over 6 f, land, squash
    up = np.where(tt < 9, 9 * np.sin(np.pi * tt / 9), 0)
    land = np.where(tt >= 9, 0.35 * np.exp(-(tt - 9) / 5) * np.cos((tt - 9) * 0.9), 0)
    dy -= np.where(on, up, 0)
    sq += np.where(on, land, 0)
    # the ripple on the beat (f1380), from the centre outward
    r = np.hypot(pts[:, 0] - O[0], pts[:, 1] - O[1])
    t2 = f - (1380 + r / 26.0)
    rip = np.where(t2 > 0, 0.32 * np.exp(-t2 / 7.0) * np.cos(t2 * 0.55), 0.0)
    sc *= 1 + rip
    # pre-rush anticipation: every tile draws in a little (f1400-1412)
    sc *= 1 - 0.18 * smooth(f, 1400, 1411)
    return sc, sq, dy


@lru_cache(maxsize=1)
def _hop_times():
    plan = field_plan()
    n = plan["n"]
    h = np.array([hash01(i, 71) for i in range(n)])
    tt = np.array([hash01(i, 72) for i in range(n)])
    # ~14 % of tiles hop once in f1346-1404
    return np.where(h < 0.14, 1346 + tt * 58, 1e9)


def draw_field_rest(c, f):
    plan = field_plan()
    pts, cols = plan["pts"], plan["cols"]
    sc, sq, dy = rest_mods(f)
    hop_t = _hop_times()
    for i in range(plan["n"]):
        s = LEAF * sc[i]
        x, y = pts[i, 0], pts[i, 1] + dy[i]
        colr = field_colour(cols[i])
        lit = f - hop_t[i]
        if 0 < lit < 20:
            colr = mixhex("FFFFFF", colr, round((0.35 + 0.65 * lit / 20) * 8) / 8)
        if sq[i] != 0.0:
            w_, h_ = s * (1 + sq[i]), s / (1 + sq[i])
            mini(c, x, y + (s - h_) / 2, w_, h_, colr)
        else:
            mini(c, x, y, s, s, colr)


def draw_gen0(c, f):
    """The shrunk window becomes the first jelly tile (f1244-1268)."""
    m = smooth(f, 1246, 1258)
    w0, h0 = WIN1.width() * S_END, WIN1.height() * S_END
    w, h = lerp(w0, GEN0, m), lerp(h0, GEN0, m)
    hop = 28 * math.sin(math.pi * ph(f, 1249, 1260)) if f < 1260 else 0.0
    sq = wobble(f, 1260, 0.24)
    colr = mixhex(SURF, GEN0_COL, m)
    a = smooth(f, 1244, 1250)
    if f < 1260:
        mini(c, O[0], O[1] - hop, w, h, colr, a=a, glossy=True)
    else:
        mini(c, O[0], O[1], w, h, colr, a=a, glossy=True, sq=sq, anchor="bottom")


# ---------------------------------------------------------------- the counter
CNT_SIZE = 52
CNT_Y = 958
CNT = "4,000,000"


def draw_counter(c, f):
    q = arrive(f, 1306, 1318, 3)
    a = q * (1 - smooth(f, 1408, 1418))
    if a <= 0.003:
        return
    v = 4_000_000 * arrive(f, 1310, 1356, 2.6) if f < 1356 else 4_000_000
    vp = 4_000_000 * arrive(f + 0.5, 1310, 1356, 2.6) if f + 0.5 < 1356 else 4_000_000
    rate = max(0.0, vp - v) * 2               # per frame
    plus = smooth(f, 1356, 1360)
    cw = tw(MONO, CNT_SIZE, "0", 600)
    full = CNT + "+"
    tot = cw * len(full)
    padx, pady = 30, 20
    ch = cap_height(MONO, CNT_SIZE, 600)
    pw, phh = tot + 2 * padx, ch + 2 * pady + 8
    cy = CNT_Y - 6 * (1 - q)
    x0 = W / 2 - tot / 2
    c.drawRRect(cm.rrect(W / 2 - pw / 2, cy - phh / 2, pw, phh, 16), pa(cm.INK, 0.94 * a))
    c.drawRRect(cm.rrect(W / 2 - pw / 2, cy - phh / 2, pw, phh, 16), pa("FFFFFF", 0.09 * a, stroke=1.4))
    base = cy + ch / 2
    c.save()
    c.clipRect(sk.Rect.MakeLTRB(x0 - 4, cy - phh / 2 + 4, x0 + tot + 4, cy + phh / 2 - 4))
    lead = True
    digit_pos = [i for i, ch_ in enumerate(CNT) if ch_ != ","]
    nd = len(digit_pos)
    for slot, i in enumerate(digit_pos):
        k = nd - 1 - slot                    # power of ten
        val = v / 10 ** k
        dv = rate / 10 ** k
        dgt = int(val) % 10
        frac = val - int(val)
        is_lead = val < 1 and k > 0
        colr = TEXT_3 if is_lead else TEXT
        x = x0 + i * cw
        if dv > 0.6:
            # spinning fast: a blurred column
            blur = min(14.0, 2 + dv * 2.5)
            for j in (-1, 0, 1):
                text(c, str((dgt + j) % 10), x, base - j * ch * 1.6 + frac * ch * 1.6, MONO, CNT_SIZE, colr,
                     a * 0.55, wght=600, blur=blur)
        else:
            roll = smooth(frac, 0.75, 1.0) if dv > 0.01 else 0.0
            text(c, str(dgt), x, base - roll * ch * 1.6, MONO, CNT_SIZE, colr, a, wght=600)
            if roll > 0:
                text(c, str((dgt + 1) % 10), x, base + (1 - roll) * ch * 1.6, MONO, CNT_SIZE, colr, a, wght=600)
    for i, ch_ in enumerate(CNT):
        if ch_ == ",":
            text(c, ",", x0 + i * cw, base, MONO, CNT_SIZE, TEXT_2 if v >= 1000 else TEXT_3, a, wght=600)
    c.restore()
    if plus > 0.003:
        pq = 1 + 0.8 * wobble(f, 1357, 0.3, 3.2, 6)
        px = x0 + len(CNT) * cw + cw / 2
        c.save()
        c.translate(px, base - ch / 2)
        c.scale(pq * (0.4 + 0.6 * plus), (0.4 + 0.6 * plus) / pq)
        text(c, "+", 0, ch / 2, MONO, CNT_SIZE, TEXT, a * plus, align="center", wght=700)
        c.restore()


# ---------------------------------------------------------------- the rush (f1410-1528)
R0, R_LAST = 1410.0, 1526.0
SWIRL = 0.55
TARGETS = [(r.centerX(), r.centerY(), r.width(), colr) for r, _, colr in cm.logo_rects(*cm.LOGO_END)[2]]


@lru_cache(maxsize=1)
def rush_plan():
    plan = field_plan()
    pts = plan["pts"]
    n = plan["n"]
    q = (pts[:, 0] >= O[0]).astype(int) + 2 * (pts[:, 1] >= O[1]).astype(int)   # TL TR BL BR
    tc = np.array([[TARGETS[k][0], TARGETS[k][1]] for k in q])
    off = np.clip((pts - np.array(O)) * 0.05, -30, 30)
    tgt = tc + off
    dist = np.hypot(*(pts - tgt).T)
    r = dist / dist.max()
    h1 = np.array([hash01(i, 91) for i in range(n)])
    h2 = np.array([hash01(i, 92) for i in range(n)])
    start = R0 + 2 + 26 * r + 6 * h1
    end = np.minimum(R_LAST, 1446 + 76 * r ** 0.85 + 3 * h2)
    tcol = np.array([cm.LOGO[k] for k in q])
    return dict(q=q, tgt=tgt, start=start, end=end, tcol=tcol)


def rush_pos(f):
    plan, rp = field_plan(), rush_plan()
    pts = plan["pts"]
    u = np.clip((f - rp["start"]) / (rp["end"] - rp["start"]), 0, 1)
    e = u ** 2.5
    ang = SWIRL * e
    d = (pts - rp["tgt"]) * (1 - e)[:, None]
    ca, sa = np.cos(ang), np.sin(ang)
    x = rp["tgt"][:, 0] + ca * d[:, 0] - sa * d[:, 1]
    y = rp["tgt"][:, 1] + sa * d[:, 0] + ca * d[:, 1]
    return x, y, u, e


def draw_rush(c, f):
    plan, rp = field_plan(), rush_plan()
    x, y, u, e = rush_pos(f)
    x1, y1, _, _ = rush_pos(f + 0.5)
    x0, y0, _, _ = rush_pos(f - 0.5)
    vx, vy = x1 - x0, y1 - y0
    v = np.hypot(vx, vy)
    k = np.minimum(1.6, v * 0.045)
    ang = np.degrees(np.arctan2(vy, vx))
    sc0 = 1 - 0.18 * (1 - smooth(f, 1411, 1420))
    size = LEAF * sc0 * (1 - 0.45 * e)
    cols = plan["cols"]
    for i in np.nonzero(u < 1)[0]:
        s = size[i]
        m = round(min(1.0, e[i] * 1.4) * 6) / 6
        colr = mixhex(field_colour(cols[i]), rp["tcol"][i], m)
        if k[i] < 0.05:
            if u[i] <= 0:
                mini(c, x[i], y[i], s, s, colr)
            else:
                c.drawRRect(cm.rrect(x[i] - s / 2, y[i] - s / 2, s, s, s * cm.TILE_R), pa(colr, 1))
            continue
        c.save()
        c.translate(x[i], y[i])
        c.rotate(ang[i])
        sx = 1 + k[i]
        c.drawRRect(cm.rrect(-s * sx / 2, -s / sx / 2, s * sx, s / sx, s / sx * 0.45), pa(colr, 1))
        c.restore()


def arrived(f):
    rp = rush_plan()
    out = []
    for qd in range(4):
        m = rp["q"] == qd
        out.append(float(np.count_nonzero(rp["end"][m] <= f)) / max(1, np.count_nonzero(m)))
    return out


def inhale_scale(f):
    if f <= 1530:
        return 1.0
    if f <= 1550:
        return 1 - 0.04 * smooth(f, 1530, 1550)
    return 1 - 0.04 * (1 - ph(f, 1550, 1557.5) ** 2)


STAGGER = [0, 2, 6, 4]                   # TL, TR, BL, BR land order TL -> TR -> BR -> BL


def draw_marks(c, f):
    if f >= 1528:
        settle = 1 - smooth(f, 1538, 1550)
        sq = tuple(wobble(f, 1526 + STAGGER[k], 0.14, 3.0, 5.5) * settle for k in range(4))
        if f >= 1557.5:
            sq = (0.0, 0.0, 0.0, 0.0)
        cm.draw_logo(c, cm.LOGO_END[0], cm.LOGO_END[1], cm.LOGO_END[2] * inhale_scale(f), sq=sq,
                     outer_a=0, jelly=1)
        return
    fr = arrived(f)
    frp = arrived(f - 3)
    for k, (cx, cy, full, colr) in enumerate(TARGETS):
        if fr[k] <= 0:
            continue
        s = full * math.sqrt(fr[k])
        jig = min(0.16, (fr[k] - frp[k]) * 2.2) * math.sin(f * 1.7 + k)
        cm.tile(c, cx, cy, s, colr, 1.0, sq=jig, gloss=1.0, shadow=0.0)


# ---------------------------------------------------------------- frame
def lift(f):
    return 0.55 * smooth(f, 1262, 1340) * (1 - smooth(f, 1500, 1532))


def draw(c, f):
    cm.background(c, f, lift=lift(f))
    if f < SHRINK[1]:
        draw_cloud(c, f, a_mul=1 - smooth(f, 1230, 1240))
        draw_window(c, f)
        if f < 1110:
            draw_intent(c, f, win_rect(f))
        draw_uploaded(c, f, a_mul=1 - smooth(f, 1112, 1124))
    if SHRINK[1] - 6 <= f < DIV0 + 8:
        if f < DIV0 + 0.5:
            draw_gen0(c, f)
    if DIV0 <= f < R0:
        draw_divide(c, f, max(0.0, level(f)) if f < DIV1 else field_plan()["D"])
        draw_counter(c, f)
    elif f >= R0:
        if f < R_LAST + 1:
            draw_rush(c, f)
        draw_counter(c, f)
        draw_marks(c, f)
    cm.headline(c, f)
    cm.finish(c, f)


FAST = [(1008, 1052), (1232, 1250), (1440, 1528)]


def _div_cues():
    out = []
    for L in range(1, 6):
        out.append((round(gen_time(L - 0.5)), "divide", f"generation {L}: {2 ** L} tiles"))
    return out


SOUND_CUES = [
    (964, "swipe", "the window eases left to make room"),
    (980, "chip", "the cloud-upload drifts in, upper right"),
    (998, "squish", "anticipation: the photo leans back (soft, short)"),
    (1010, "whoosh", "launch at the cloud"),
    (1031, "bounce", "the membrane at full stretch (140 px) flings it back: the rubber twang (contact f1020)"),
    (1051, "land", "the photo lands back in the centre"),
    (1053, "wobble", "its wobble tail"),
    (1056, "tick", "'Uploaded: 0 B'"),
    (1064, "snap", "the cloud crosses out (coral slash)"),
    (1112, "snap", "wifi flips off: coral flash on the glyph", {"db": -2}),
    (1120, "swipe", "the photo hops aside"),
    (1141, "land", "report.pdf lands"),
    (1150, "squish", "the long squeeze, f1150-1168"),
    (1170, "chip", "3.2 MB lands"),
    (1232, "whoosh", "the window shrinks to a tile"),
    (1260, "land", "the window-tile lands"),
    *_div_cues(),
    (1310, "tick", "the counter starts rolling (ticks thin out to f1356)"),
    (1357, "snap", "'+' snaps on: 4,000,000+"),
    (1380, "bloom", "ripple across the field"),
    (1410, "riser", "riser f1410 -> f1530 under the rush"),
    (1446, "whoosh", "the field drains toward the mark"),
    (1500, "merge", "the four tiles swell as the stream pours in"),
    (1526, "snap", "the last tiles seat: four jelly tiles"),
    (1530, "inhale", "gap f1530-1560: near-still, the tiles draw in 4%"),
]
