"""Build, f360-720 (bars 4-6): ops 6-20, the middle of the ramp.

One pool of grid dots carries the whole section. Every result is drawn once offscreen to find
its ink on the 16 px dot grid; the pool's dots travel into those cells (taking the cell's colour),
then the crisp UI opens out of them through a halftone of growing circles on the same grid, and
closes back into dots the same way. A shared card frame (crisp hairline rounded rects) morphs from
result to result so related ops read as one object changing.

f360-420  Brand          dots converge on (680, 600) into the Context.dev mark; the card draws on
                         around it; the mark sheds dots that condense into swatches #2563EB #0C0C0D
                         #FFFFFF, a Rethink Sans specimen and the request {"domain": "context.dev"}.
f420-450  Autocomplete   the card splits into an input + dropdown; "cont" types; three rows form;
                         the mark flies into row 1 as its favicon; completion to context.dev.
f450-480  Prefetch       row 1 stays as the header; the dropdown grows into a ring grid that fills
                         blue in a left-to-right warm-up wave.
f480-510  Enrich         one person card: email -> Ada Park, Doto match score counts to 96/100.
f510-540  People         the card splits into three person cards.
f540-570  Companies      the three cards fold into three table rows (Doto employee counts).
f570-600  News           same rows, dated headlines.
f600-615  Scholar        same rows, papers with year and a "Full text" tag.
f615-630  Parse          a PDF icon pours into a Markdown card.
f630-645  Batch          a 64 x 20 grid of dots fills: "up to 100,000 URLs".
f645-660  Create monitor a page wireframe with a dashed watched region.
f660-675  NAICS          code chip 541511.
f675-690  SIC            same chip, 7371.
f690-705  Run monitor    the page again, a blue scan line sweeps it.
f705-720  Changes        the watched region turns into a red/green diff + change.detected, then
                         everything returns to dots that line up as 12 route-row dashes for rush.
"""
import math
from functools import lru_cache

import numpy as np
import skia as sk

import common as cm
from common import (W, H, PITCH, DOT_R, INK, INK_2, HAIR, BLUE, BLUE_70, BLUE_80, PANEL, PANEL_2,
                    DOT_ON, WHITE, TEXT, TEXT_2, TEXT_3, CODE_BG, CODE_FG, CODE_KEY, CODE_STR, CODE_OK,
                    CODE_DIM, SANS, DOTO, MONO, text, rrect, paint, smooth, arrive, travel, lerp, ph,
                    hash01, tw)

N = 900                  # dots in the pool
HT_R = PITCH * 0.74      # halftone circle radius at full cover (> 8*sqrt2, so circles merge)
HT_SPREAD = 1.1          # how much the halftone sweep lags across an element
CARD = "111113"
CARD_LINE = "2A2B30"
BAR = "2A2B31"
BAR_2 = "1F2024"
RED = "FF7B72"
RED_T = "FFA198"

# ---------------------------------------------------------------- frame timing (see module doc)
T_MARK_REV = (374.0, 384.0)
T_MARK_FLY = (411.0, 423.0)
T_TYPE = [419.0, 421.0, 423.0, 425.0]
T_GHOST = 432.0
T_ACCEPT = 440.0
T_ROW_HL = 435.0
T_WARM = (452.0, 470.0)
T_SCORE = (486.0, 495.0)
T_BATCH = (630.0, 638.0)
T_SCAN = (690.0, 703.0)

FAST = [(360, 384), (409, 426), (590, 720)]
CUTS = []

SOUND_CUES = [
    (366, "whoosh", "incoming dots rush to centre-left"),
    (378, "form", "dots condense into the Context.dev mark"),
    (386, "bloom", "card frame draws on around the mark, mark sheds dots"),
    (390, "snap", "three colour swatches land (beat 13)"),
    (400, "form", "Rethink Sans specimen condenses"),
    (414, "dissolve", "brand card breaks into dots"),
    (417, "whoosh", "mark flies into the autocomplete row as its favicon"),
    (419, "type", "c"), (421, "type", "o"), (423, "type", "n"), (425, "type", "t"),
    (428, "form", "dropdown rows condense"),
    (435, "pop", "Context.dev row highlights"),
    (440, "snap", "input completes to context.dev"),
    (452, "form", "prefetch grid forms"),
    (461, "bloom", "warm-up wave fills the grid blue"),
    (476, "dissolve", "prefetch panel to dots"),
    (484, "form", "person card condenses from the email"),
    (488, "pop", "match score counts up"),
    (505, "dissolve", "person card to dots"),
    (512, "snap", "three people cards land"),
    (535, "dissolve", "cards to dots"),
    (542, "snap", "company rows land"),
    (565, "dissolve", "rows to dots"),
    (572, "snap", "news rows land"),
    (595, "dissolve", "rows to dots"),
    (602, "snap", "paper rows"),
    (611, "dissolve", "papers to dots"),
    (616, "form", "file icon"), (620, "form", "Markdown pours out"),
    (626, "dissolve", "parse to dots"),
    (631, "form", "batch grid forms"), (636, "bloom", "grid fills"),
    (641, "dissolve", "batch to dots"),
    (646, "form", "page wireframe"), (649, "pop", "watched region marked"),
    (656, "dissolve", "monitor to dots"),
    (661, "snap", "NAICS chip"), (671, "dissolve", "chip to dots"),
    (676, "snap", "SIC chip"), (686, "dissolve", "chip to dots"),
    (691, "form", "page returns"), (694, "whoosh", "scan line sweeps the page"),
    (706, "pop", "diff lights red/green, change.detected"),
    (712, "dissolve", "everything to dots"),
    (717, "snap", "dots line up as route rows for the rush"),
]


# ---------------------------------------------------------------- the mark
# common.mark_square() relies on sk.Path.FromSVGString / sk.SVGPathUtils, neither of which exists in
# this skia-python build (144.x). Until common is fixed, parse the same _SQUARE path data here
# (exact geometry, no edits) and draw the mark with the same maths as common.draw_mark.
def _svg_path(d):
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


@lru_cache(maxsize=None)
def _mark_square():
    try:
        return cm.mark_square()
    except Exception:
        p = _svg_path(cm._SQUARE)
        p.setFillType(sk.PathFillType.kEvenOdd)
        return p


def draw_mark(c, cx, cy, height, a=1.0, color=BLUE, roll=0.0, lift=0.0):
    """Same contract as common.draw_mark."""
    if a <= 0.002:
        return
    s = height / cm.MARK_H
    c.save()
    c.translate(cx - cm.MARK_W * s / 2, cy - cm.MARK_H * s / 2)
    c.scale(s, s)
    p = paint(color, a)
    c.drawPath(_mark_square(), p)
    c.drawCircle(cm.CIRCLE_C[0] + 260.5 * roll, cm.CIRCLE_C[1] - 19.36 * lift, cm.CIRCLE_R, p)
    c.restore()


# ---------------------------------------------------------------- small drawing helpers
def mono(c, s, x, y, size, h, a=1.0, align="left", wght=400):
    text(c, s, x, y, MONO, size, h, a, align, wght=wght)


def sans(c, s, x, y, size, h, a=1.0, align="left", wght=400):
    text(c, s, x, y, SANS, size, h, a, align, wght=wght)


def doto(c, s, x, y, size, h, a=1.0, align="left"):
    text(c, s, x, y, DOTO, size, h, a, align, wght=700)


def box(c, x, y, w, h, r, fill, a=1.0, line=None, lw=1.2):
    if fill:
        c.drawRRect(rrect(x, y, w, h, r), paint(fill, a))
    if line:
        c.drawRRect(rrect(x + lw / 2, y + lw / 2, w - lw, h - lw, r), paint(line, a, stroke=lw))


def tag(c, s, x, y, h=WHITE, fill=None, line=None, size=18, font=SANS, a=1.0, align="left"):
    """Small pill label, (x, y) = left (or right) edge, vertical centre."""
    w = tw(font, size, s, 500) + size * 1.2
    if align == "right":
        x -= w
    hh = size * 1.75
    box(c, x, y - hh / 2, w, hh, hh / 2, fill, a, line)
    text(c, s, x + w / 2, y + cm.cap_height(font, size, 500) / 2, font, size, h, a, "center", wght=500)
    return w


def tile(c, x, y, s, letter, fill):
    box(c, x, y, s, s, s * 0.25, fill)
    sans(c, letter, x + s / 2, y + s / 2 + cm.cap_height(SANS, s * 0.5, 500) / 2, s * 0.5, WHITE,
         align="center", wght=500)


def avatar(c, cx, cy, r, initials, fill):
    c.drawCircle(cx, cy, r, paint(fill))
    c.drawCircle(cx, cy, r - 0.75, paint(BLUE_80, 0.55, stroke=1.5))
    sans(c, initials, cx, cy + cm.cap_height(SANS, r * 0.7, 500) / 2, r * 0.7, WHITE, align="center",
         wght=500)


def search_glyph(c, x, y, s, h=TEXT_2):
    c.drawCircle(x, y, s * 0.36, paint(h, stroke=1.8))
    c.drawLine(x + s * 0.26, y + s * 0.26, x + s * 0.5, y + s * 0.5, paint(h, stroke=1.8))


# ---------------------------------------------------------------- layouts
BRAND_CARD = (400, 300, 1120, 520, 24)
MARK_BIG = (680.0, 600.0, 160.0)
AC_INPUT = (640, 360, 640, 72, 16)
AC_DROP = (640, 444, 640, 236, 16)
ROW_Y = [452 + 76 * i for i in range(3)]
MARK_FAV = (690.0, ROW_Y[0] + 36.0, 24.0)
PF_PANEL = (640, 444, 640, 330, 16)
EN_CARD = (600, 340, 720, 380, 24)
PP_CARDS = [(330 + 430 * i, 360, 400, 320, 22) for i in range(3)]
TB_ROWS = [(400, 396 + 96 * i, 1120, 84, 16) for i in range(3)]
PA_PANELS = [(430, 350, 380, 360, 22), (850, 350, 640, 360, 22)]
BA_PANEL = (420, 330, 1080, 420, 24)
PAGE = (600, 320, 720, 420, 20)
CHIP = (580, 440, 760, 220, 28)


# ---- brand
def el_brand_req(c, f):
    x, y = 436, 352
    for s, h in (("{ ", CODE_FG), ('"domain"', CODE_KEY), (": ", CODE_FG), ('"context.dev"', CODE_STR), (" }", CODE_FG)):
        mono(c, s, x, y, 21, h)
        x += tw(MONO, 21, s)


def el_brand_labels(c, f):
    c.drawLine(400, 378, 1520, 378, paint(CARD_LINE, stroke=1.2))
    c.drawLine(960, 378, 960, 820, paint(CARD_LINE, stroke=1.2))
    sans(c, "Logo", 436, 420, 20, TEXT_3, wght=500)
    sans(c, "Colors", 992, 420, 20, TEXT_3, wght=500)
    sans(c, "Typography", 992, 650, 20, TEXT_3, wght=500)


SWATCHES = [(BLUE, "#2563EB"), (INK, "#0C0C0D"), (WHITE, "#FFFFFF")]


def el_brand_swatches(c, f):
    for i, (h, _) in enumerate(SWATCHES):
        x = 992 + 172 * i
        box(c, x, 440, 150, 110, 14, h, line="3A3B40" if h == INK else None)


def el_brand_hex(c, f):
    for i, (_, s) in enumerate(SWATCHES):
        mono(c, s, 992 + 172 * i, 584, 21, TEXT_2)


def el_brand_type(c, f):
    sans(c, "Aa", 990, 760, 64, WHITE, wght=500)
    sans(c, "Rethink Sans", 1100, 734, 30, WHITE, wght=500)
    sans(c, "display · body", 1100, 766, 20, TEXT_3)


# ---- autocomplete
AC_ROWS = [("Context.dev", "context.dev", None), ("Contour Labs", "contour.example", PANEL_2),
           ("Contina", "contina.example", "3A3F4A")]


def ac_text(f):
    if f >= T_ACCEPT:
        return "context.dev", "", True
    n = sum(1 for t in T_TYPE if f >= t)
    typed = "cont"[:n]
    ghost = "ext.dev" if f >= T_GHOST and n == 4 else ""
    return typed, ghost, False


def el_ac_input(c, f):
    x, y, w, h, _ = AC_INPUT
    cy = y + h / 2
    search_glyph(c, x + 34, cy - 3, 20)
    typed, ghost, done = ac_text(f)
    tx = x + 64
    sans(c, typed, tx, cy + 10, 28, WHITE)
    gx = tx + tw(SANS, 28, typed)
    if ghost:
        sans(c, ghost, gx, cy + 10, 28, TEXT_3)
    if not done and (T_TYPE[0] - 2 <= f < T_TYPE[-1] + 4 or int(f) % 16 < 10):
        c.drawRect(sk.Rect.MakeXYWH(gx + 2, cy - 15, 2, 30), paint(WHITE, 0.9))
    if done:
        p = arrive(f, T_ACCEPT, T_ACCEPT + 6, 3)
        tag(c, "↵", x + w - 20, cy, TEXT_2, line="3A3B40", size=16, align="right", a=p)


def _ac_row(c, i, f, hl=0.0):
    name, dom, fill = AC_ROWS[i]
    y = ROW_Y[i]
    cy = y + 36
    if hl > 0:
        box(c, 648, y, 624, 72, 12, PANEL, 0.75 * hl, line=BLUE_80, lw=1.2)
    if fill:
        tile(c, 672, cy - 17, 34, name[0], fill)
    sans(c, name[:4], 724, cy + 9, 26, WHITE, wght=500)
    sans(c, name[4:], 724 + tw(SANS, 26, name[:4], 500), cy + 9, 26, TEXT_2)
    mono(c, dom, 1252, cy + 7, 20, TEXT_3, align="right")


def el_ac_row1(c, f):
    _ac_row(c, 0, f, smooth(f, T_ROW_HL, T_ROW_HL + 4))


def el_ac_rows23(c, f):
    _ac_row(c, 1, f)
    _ac_row(c, 2, f)


# ---- prefetch
def pf_cells():
    x0, y0, x1, y1 = 668, 548, 1252, 724
    out = []
    for j in range(cm.ROWS):
        for i in range(cm.COLS):
            x, y = cm.cell_xy(i, j)
            if x0 <= x <= x1 and y0 <= y <= y1:
                out.append((x, y, i, j))
    return out


PF_CELLS = pf_cells()


def warm_t(x, i, j):
    a, b = T_WARM
    return a + (b - a - 3) * (x - 668) / 584 + 3 * hash01(i, j, 5)


def el_pf_grid(c, f):
    ring = paint("33405E", 1.0, stroke=1.3)
    for x, y, i, j in PF_CELLS:
        t = warm_t(x, i, j)
        if f < t:
            c.drawCircle(x, y, cm.RING_R, ring)
        else:
            q = min(1.0, (f - t) / 4)
            r = DOT_R * (1 + 0.35 * math.sin(math.pi * q))
            hot = hash01(i, j, 9) < 0.18
            c.drawCircle(x, y, r, paint(cm.mixhex(WHITE, BLUE if not hot else BLUE_70, q), 1.0))


def el_pf_status(c, f):
    p = ph(f, *T_WARM)
    sans(c, "Brand data", 668, 760, 20, TEXT_3, wght=500)
    doto(c, f"{round(100 * p)}%", 1252, 764, 28, BLUE_70 if p < 1 else WHITE, align="right")


# ---- enrich
def el_en_email(c, f):
    x, y, w, h, _ = EN_CARD
    ex, ey = x + 40, y + 36
    box(c, ex, ey, 26, 19, 3, None, line=TEXT_2, lw=1.5)
    c.drawLine(ex + 2, ey + 3, ex + 13, ey + 11, paint(TEXT_2, stroke=1.5))
    c.drawLine(ex + 24, ey + 3, ex + 13, ey + 11, paint(TEXT_2, stroke=1.5))
    mono(c, "ada@northwind.example", ex + 42, ey + 17, 22, CODE_STR)
    c.drawLine(x, y + 84, x + w, y + 84, paint(CARD_LINE, stroke=1.2))


def el_en_person(c, f):
    x, y, w, h, _ = EN_CARD
    avatar(c, x + 92, y + 190, 52, "AP", PANEL_2)
    sans(c, "Ada Park", x + 172, y + 180, 36, WHITE, wght=500)
    sans(c, "Head of Data · Northwind Robotics", x + 172, y + 218, 22, TEXT_2)
    tag(c, "northwind.example", x + 40, y + 318, TEXT_2, line="34353B", size=18, font=MONO)
    tag(c, "Oslo, NO", x + 40 + tw(MONO, 18, "northwind.example", 500) + 18 * 1.2 + 12, y + 318,
        TEXT_2, line="34353B", size=18)


def el_en_score(c, f):
    x, y, w, h, _ = EN_CARD
    p = arrive(f, *T_SCORE, 2.2)
    n = round(96 * p)
    rx = x + w - 40
    doto(c, "/100", rx, y + 196, 30, TEXT_3, align="right")
    doto(c, f"{n}", rx - tw(DOTO, 30, "/100", 700) - 6, y + 196, 84, BLUE_70 if p < 1 else WHITE, align="right")
    sans(c, "match score", rx, y + 236, 20, TEXT_3, align="right", wght=500)


# ---- people
PEOPLE = [("Ada Park", "AP", "Head of Data", "northwind.example", PANEL_2),
          ("Leo Brandt", "LB", "Staff Engineer", "halcyon.example", "2A2F3A"),
          ("Mira Osei", "MO", "Product Lead", "lumen.example", "1F2C4A")]


def pp_card(i):
    def fn(c, f):
        x, y, w, h, _ = PP_CARDS[i]
        name, ini, role, dom, fill = PEOPLE[i]
        cx = x + w / 2
        avatar(c, cx, y + 102, 46, ini, fill)
        sans(c, name, cx, y + 196, 30, WHITE, align="center", wght=500)
        sans(c, role, cx, y + 230, 21, TEXT_2, align="center")
        mono(c, dom, cx, y + 276, 18, TEXT_3, align="center")
    return fn


# ---- companies / news / papers (three table rows)
COMPANIES = [("Northwind Robotics", "northwind.example", "Oslo, NO", "240", "Series B", "N", PANEL_2),
             ("Halcyon Grid", "halcyon.example", "Austin, US", "85", "Seed", "H", "3A3F4A"),
             ("Lumen Labs", "lumen.example", "Lisbon, PT", "1,200", "Series C", "L", "1F2C4A")]


def el_co_head(c, f):
    for s, x in (("Company", 424), ("Location", 900), ("Employees", 1110), ("Funding", 1320)):
        sans(c, s, x, 380, 18, TEXT_3, wght=500)


def el_co_rows(c, f):
    for i, (name, dom, loc, emp, fund, letter, fill) in enumerate(COMPANIES):
        x, y, w, h, _ = TB_ROWS[i]
        cy = y + h / 2
        tile(c, x + 24, cy - 22, 44, letter, fill)
        sans(c, name, x + 88, cy - 2, 26, WHITE, wght=500)
        mono(c, dom, x + 88, cy + 24, 18, TEXT_3)
        sans(c, loc, 900, cy + 8, 22, TEXT_2)
        doto(c, emp, 1110, cy + 12, 34, WHITE)
        sans(c, fund, 1320, cy + 8, 22, WHITE, wght=500)


NEWS = [("DEC 16", "Northwind Robotics opens a Lisbon office", "northwind.example/news"),
        ("DEC 15", "Halcyon Grid ships its first battery array", "halcyon.example/blog"),
        ("DEC 12", "Lumen Labs publishes an open dataset", "lumen.example/press")]


def el_nw_rows(c, f):
    for i, (d, head, src) in enumerate(NEWS):
        x, y, w, h, _ = TB_ROWS[i]
        cy = y + h / 2
        doto(c, d, x + 30, cy + 11, 30, BLUE_70)
        sans(c, head, x + 200, cy - 2, 26, WHITE, wght=500)
        mono(c, src, x + 200, cy + 24, 18, TEXT_3)


PAPERS = [("2026", "Grounding agents in live web context", "A. Park et al. · papers.example"),
          ("2025", "Sparse indexes for open-web retrieval", "L. Brandt, M. Osei · papers.example"),
          ("2024", "Measuring freshness in crawled corpora", "M. Osei · papers.example")]


def el_sc_rows(c, f):
    for i, (yr, title, by) in enumerate(PAPERS):
        x, y, w, h, _ = TB_ROWS[i]
        cy = y + h / 2
        doto(c, yr, x + 30, cy + 11, 30, BLUE_70)
        sans(c, title, x + 200, cy - 2, 26, WHITE, wght=500)
        sans(c, by, x + 200, cy + 24, 18, TEXT_3)
        tag(c, "Full text", x + w - 28, cy, CODE_OK, line="2F6B3A", size=18, align="right")


# ---- parse
def el_pa_file(c, f):
    x, y = 560, 398
    w, h, k = 120, 156, 32
    p = sk.Path()
    p.moveTo(x, y + 8)
    p.lineTo(x, y + h - 8)
    p.quadTo(x, y + h, x + 8, y + h)
    p.lineTo(x + w - 8, y + h)
    p.quadTo(x + w, y + h, x + w, y + h - 8)
    p.lineTo(x + w, y + k)
    p.lineTo(x + w - k, y)
    p.lineTo(x + 8, y)
    p.quadTo(x, y, x, y + 8)
    p.close()
    c.drawPath(p, paint("1A1B1F"))
    c.drawPath(p, paint(TEXT_2, stroke=2.0))
    fold = sk.Path()
    fold.moveTo(x + w - k, y)
    fold.lineTo(x + w - k, y + k)
    fold.lineTo(x + w, y + k)
    c.drawPath(fold, paint(TEXT_2, stroke=2.0))
    for j, ww in enumerate((70, 84, 60)):
        c.drawRRect(rrect(x + 18, y + 48 + 16 * j, ww, 6, 3), paint(BAR))
    box(c, x - 18, y + 104, 74, 34, 8, BLUE)
    sans(c, "PDF", x + 19, y + 127, 19, WHITE, align="center", wght=600)
    mono(c, "q3-report.pdf", 620, 640, 20, TEXT_2, align="center")


MD = [("# Q3 report", CODE_KEY, 600), ("## Highlights", CODE_KEY, 600), ("- New office in Lisbon", CODE_FG, 400),
      ("- Two product launches", CODE_FG, 400), ("", CODE_FG, 400), ("| Region | Status |", CODE_DIM, 400),
      ("| EMEA   | Live   |", CODE_DIM, 400)]


def el_pa_md(c, f):
    for j, (s, h, wg) in enumerate(MD):
        mono(c, s, 890, 408 + 43 * j, 22, h, wght=wg)


# ---- batch
def ba_cells():
    out = []
    for j in range(cm.ROWS):
        for i in range(cm.COLS):
            x, y = cm.cell_xy(i, j)
            if 456 <= x <= 1464 and 410 <= y <= 720:
                out.append((x, y, i, j))
    return out


BA_CELLS = ba_cells()


def batch_t(i, j, x, y):
    a, b = T_BATCH
    u = (x - 456) / 1008 * 0.8 + 0.2 * hash01(i, j, 21)
    return a + (b - a) * u


def el_ba_label(c, f):
    x, y = 456, 382
    sans(c, "up to", x, y, 24, TEXT_2)
    x += tw(SANS, 24, "up to ") + 2
    doto(c, "100,000", x, y + 2, 32, WHITE)
    x += tw(DOTO, 32, "100,000", 700) + 10
    sans(c, "URLs", x, y, 24, TEXT_2)


def el_ba_grid(c, f):
    ring = paint("2E3850", 1.0, stroke=1.2)
    on = paint(BLUE)
    hot = paint(BLUE_70)
    for x, y, i, j in BA_CELLS:
        if f < batch_t(i, j, x, y):
            c.drawCircle(x, y, cm.RING_R - 0.6, ring)
        else:
            c.drawCircle(x, y, DOT_R, hot if hash01(i, j, 3) < 0.2 else on)


# ---- monitor page
def page_body(c, f):
    x, y, w, h, _ = PAGE
    for k, hc in enumerate(("FF5F57", "FEBC2E", "28C840")):
        c.drawCircle(x + 28 + 18 * k, y + 30, 5.5, paint(hc, 0.75))
    mono(c, "northwind.example/pricing", x + 96, y + 37, 20, TEXT_2)
    c.drawLine(x, y + 60, x + w, y + 60, paint(CARD_LINE, stroke=1.2))
    c.drawRRect(rrect(640, 404, 300, 26, 6), paint(BAR))
    c.drawRRect(rrect(640, 446, 560, 12, 6), paint(BAR_2))
    c.drawRRect(rrect(640, 468, 480, 12, 6), paint(BAR_2))
    # the watched band: a pricing row
    c.drawRRect(rrect(664, 536, 200, 20, 6), paint(BAR))
    c.drawRRect(rrect(1096, 534, 160, 24, 6), paint(BAR))
    c.drawRRect(rrect(664, 578, 320, 12, 6), paint(BAR_2))
    c.drawRRect(rrect(664, 600, 260, 12, 6), paint(BAR_2))
    c.drawRRect(rrect(640, 664, 170, 42, 21), paint(BAR))


WATCH = (630, 508, 660, 124, 14)


def dashed_rrect(c, rect, p, h, a=1.0, lw=2.0):
    x, y, w, hh, r = rect
    path = sk.Path()
    path.addRRect(rrect(x, y, w, hh, r))
    path = cm.partial(path, p)
    pt = paint(h, a, stroke=lw, cap="butt")
    pt.setPathEffect(sk.DashPathEffect.Make([10.0, 7.0], 0.0))
    c.drawPath(path, pt)


def el_mo_page(c, f):
    page_body(c, f)


def el_mo_watch(c, f):
    p = arrive(f, 645.0, 651.0, 2.4)
    dashed_rrect(c, WATCH, p, BLUE_70)
    x, y, w, h, _ = WATCH
    tag(c, "watching", x + w - 18, y, WHITE, fill=BLUE, size=18, align="right", a=p)


def el_ru_page(c, f):
    page_body(c, f)
    dashed_rrect(c, WATCH, 1.0, BLUE_70, 0.8)


def el_df_diff(c, f):
    x, y, w, h, _ = WATCH
    c.drawRRect(rrect(x + 4, y + 4, w - 8, h - 8, 10), paint(CARD))
    for k, (s, hc, fc) in enumerate((("-  Team plan      $40 / mo", RED_T, RED), ("+  Team plan      $48 / mo", CODE_OK, CODE_OK))):
        ry = y + 12 + 52 * k
        c.drawRRect(rrect(x + 12, ry, w - 24, 46, 8), paint(fc, 0.15))
        mono(c, s, x + 30, ry + 31, 23, hc, wght=500)


def el_df_event(c, f):
    c.drawRRect(rrect(636, 660, 210, 50, 25), paint(CARD))
    tag(c, "change.detected", 640, 685, BLUE_70, fill=PANEL, line=BLUE_80, size=20, font=MONO)


# ---- industry codes
def _chip(c, kind, code, desc):
    x, y, w, h, _ = CHIP
    mono(c, "lumen.example", x + 40, y + 50, 20, TEXT_3)
    tag(c, kind, x + w - 36, y + 44, BLUE_70, fill=PANEL, line=BLUE_80, size=20, font=MONO, align="right")
    doto(c, code, x + 36, y + 146, 80, WHITE)
    sans(c, desc, x + 40, y + 190, 22, TEXT_2)


def el_na_chip(c, f):
    _chip(c, "NAICS", "541511", "Custom Computer Programming Services")


def el_si_chip(c, f):
    _chip(c, "SIC", "7371", "Computer Programming Services")


# ---------------------------------------------------------------- elements: reveal/dissolve windows
class El:
    def __init__(self, name, fn, rev, dis, hold=None):
        self.name, self.fn, self.rev, self.dis = name, fn, rev, dis
        self.hold = hold if hold is not None else (dis[0] - 0.5 if dis else rev[1] + 1)

    def v(self, f):
        a = smooth(f, *self.rev)
        if self.dis:
            a *= 1 - smooth(f, *self.dis)
        return a


ELS = [
    El("mark", lambda c, f: draw_mark(c, *MARK_BIG), T_MARK_REV, None, hold=400),
    El("br_labels", el_brand_labels, (384, 390), (411, 417)),
    El("br_req", el_brand_req, (385, 391), (411, 417)),
    El("br_sw", el_brand_swatches, (387, 392), (412, 418)),
    El("br_hex", el_brand_hex, (390, 396), (412, 418)),
    El("br_type", el_brand_type, (395, 402), (413, 419)),
    El("ac_input", el_ac_input, (417, 422), (447, 453), hold=446),
    El("ac_row1", el_ac_row1, (423, 429), (474, 480), hold=446),
    El("ac_rows", el_ac_rows23, (425, 432), (446, 452)),
    El("pf_grid", el_pf_grid, (452, 458), (474, 480), hold=452),
    El("pf_status", el_pf_status, (453, 458), (474, 480), hold=473),
    El("en_email", el_en_email, (480, 485), (503, 509)),
    El("en_person", el_en_person, (483, 489), (504, 510)),
    El("en_score", el_en_score, (485, 490), (504, 510), hold=500),
    El("pp_0", pp_card(0), (509, 515), (533, 539)),
    El("pp_1", pp_card(1), (510, 516), (534, 540)),
    El("pp_2", pp_card(2), (511, 517), (535, 541)),
    El("co_head", el_co_head, (539, 544), (563, 569)),
    El("co_rows", el_co_rows, (540, 547), (564, 570)),
    El("nw_rows", el_nw_rows, (569, 576), (594, 600)),
    El("sc_rows", el_sc_rows, (599, 605), (610, 614)),
    El("pa_file", el_pa_file, (613, 618), (625, 629)),
    El("pa_md", el_pa_md, (617, 623), (626, 630)),
    El("ba_label", el_ba_label, (629, 634), (640, 644)),
    El("ba_grid", el_ba_grid, (629, 634), (640, 644), hold=633),
    El("mo_page", el_mo_page, (643, 648), (655, 659)),
    El("mo_watch", el_mo_watch, (645, 649), (655, 659), hold=654),
    El("na_chip", el_na_chip, (658, 663), (670, 674)),
    El("si_chip", el_si_chip, (673, 678), (685, 689)),
    El("ru_page", el_ru_page, (688, 693), (711, 716)),
    El("df_diff", el_df_diff, (702.5, 706.5), (711, 716)),
    El("df_event", el_df_event, (703.5, 707.5), (711, 716)),
]
EL = {e.name: e for e in ELS}
EID = {e.name: k for k, e in enumerate(ELS)}

# ---------------------------------------------------------------- formations (where the dot pool goes)
# A = (a0, a1) travel window: each dot starts at a0 + stagger and takes ~60% of the window.
FORMS = [
    dict(A=(360, 377), els=["mark"], band=0.0, ease="arrive"),
    dict(A=(381, 399), els=["br_labels", "br_req", "br_sw", "br_hex", "br_type"], band=0.06),
    dict(A=(413, 429), els=["ac_input", "ac_row1", "ac_rows"], band=0.10),
    dict(A=(446, 456), els=["ac_row1", "pf_grid", "pf_status"], band=0.04),
    dict(A=(475, 488), els=["en_email", "en_person", "en_score"], band=0.08),
    dict(A=(504, 516), els=["pp_0", "pp_1", "pp_2"], band=0.06),
    dict(A=(534, 546), els=["co_head", "co_rows"], band=0.06),
    dict(A=(564, 575), els=["nw_rows"], band=0.06),
    dict(A=(594, 604), els=["sc_rows"], band=0.06),
    dict(A=(609, 621), els=["pa_file", "pa_md"], band=0.06),
    dict(A=(624, 633), els=["ba_label", "ba_grid"], band=0.0),
    dict(A=(639, 648), els=["mo_page", "mo_watch"], band=0.08),
    dict(A=(654, 663), els=["na_chip"], band=0.08),
    dict(A=(669, 678), els=["si_chip"], band=0.08),
    dict(A=(684, 693), els=["ru_page"], band=0.06),
    dict(A=(700, 708), els=["ru_page", "df_diff", "df_event"], band=0.04),
    dict(A=(710.5, 718), els=[], band=0.0, rows=True),
]

# ---- the handoff to rush: 12 route rows of dots, centred x=960, y = 300 + 46 n, 640 px wide.
# Matches rush.py's past-row dashes exactly (40 dots at 648 + 16 i; row n is rush's k = n - 12,
# coloured by its dot_kind and faded by its top_fade), so the cut at f720 is invisible.
ROW_X0, ROW_STEP, ROW_DOTS = 648.0, 16.0, 40


def row_points():
    pts = []
    for n in range(12):
        y = 300.0 + 46.0 * n
        k = n - 12
        a = smooth(y, 262.0, 344.0)
        for i in range(ROW_DOTS):
            h = BLUE if hash01(k + 40, i, 5) > 0.86 else DOT_ON
            pts.append((ROW_X0 + ROW_STEP * i, y, *[v / 255 for v in bytes.fromhex(h)], -1, a))
    return pts


# ---------------------------------------------------------------- silhouettes: each element's ink on the dot grid
_INFO = sk.ImageInfo.Make(W, H, sk.kRGBA_8888_ColorType, sk.kPremul_AlphaType)


@lru_cache(maxsize=None)
def silhouette(name):
    """(points, bbox) for an element: points = [(x, y, r, g, b, eid)] at grid-cell centres whose
    16x16 block carries visible ink; bbox = the element's drawn extent (for the halftone)."""
    e = EL[name]
    surf = sk.Surface.MakeRaster(_INFO)
    c = surf.getCanvas()
    c.clear(sk.ColorTRANSPARENT)
    e.fn(c, e.hold)
    arr = surf.makeImageSnapshot().toarray().astype(np.float32) / 255.0
    rows = int(H // PITCH)
    cols = int(W // PITCH)
    a = arr[:rows * 16, :cols * 16]
    rgb, al = a[..., :3], a[..., 3]
    lum = rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722
    wgt = np.maximum(lum, 0.12 * al)
    blk = wgt.reshape(rows, 16, cols, 16).mean(axis=(1, 3))
    asum = al.reshape(rows, 16, cols, 16).sum(axis=(1, 3))
    csum = rgb.reshape(rows, 16, cols, 16, 3).sum(axis=(1, 3))
    pts = []
    eid = EID[name]
    for j, i in zip(*np.nonzero(blk > 0.05)):
        col = csum[j, i] / max(asum[j, i], 1e-6)
        lumc = col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722
        if lumc < 0.22:   # very dark ink (the #0C0C0D swatch, grey bars) reads as a field dot
            on = np.array([v / 255 for v in bytes.fromhex(DOT_ON)])
            col = col * 0.3 + on * 0.7 + 0.04
        x, y = cm.cell_xy(int(i), int(j))
        pts.append((x, y, float(col[0]), float(col[1]), float(col[2]), eid))
    ys, xs = np.nonzero(al > 0.03)
    bbox = (xs.min() - 12, ys.min() - 12, xs.max() + 12, ys.max() + 12) if len(xs) else (0, 0, 0, 0)
    return pts, bbox


@lru_cache(maxsize=None)
def ht_cells(name):
    """Grid cells covering an element's bbox, with a 0..1 sweep order (left to right + jitter)."""
    _, (x0, y0, x1, y1) = silhouette(name)
    xs, ys, ds = [], [], []
    for j in range(cm.ROWS):
        for i in range(cm.COLS):
            x, y = cm.cell_xy(i, j)
            if x0 - 8 <= x <= x1 + 8 and y0 - 8 <= y <= y1 + 8:
                xs.append(x)
                ys.append(y)
                ds.append(0.75 * (x - x0) / max(1.0, x1 - x0) + 0.25 * hash01(i, j, 77))
    return np.array(xs), np.array(ys), np.array(ds)


def halftone(c, name, p, fn):
    """Draw fn() through a halftone of grid circles: p=0 nothing, p=1 the full crisp element."""
    if p <= 0.003:
        return
    if p >= 0.999:
        fn()
        return
    xs, ys, ds = ht_cells(name)
    r = np.clip(p * (1 + HT_SPREAD) - HT_SPREAD * ds, 0.0, 1.0) * HT_R
    path = sk.Path()
    for x, y, rr in zip(xs, ys, r):
        if rr > 0.35:
            path.addCircle(float(x), float(y), float(rr))
    c.save()
    c.clipPath(path, sk.ClipOp.kIntersect, True)
    fn()
    c.restore()


# ---------------------------------------------------------------- the dot pool plan
def _key(x, y):
    return x + 0.35 * y


def _band_spot(i, k):
    """A spot in the field's diagonal bands near the frame edge (dots rejoin the bands)."""
    ang = 2 * math.pi * hash01(i, k, 31)
    rad = 0.82 + 0.3 * hash01(i, k, 32)
    x = W / 2 + math.cos(ang) * W * 0.52 * rad
    y = H / 2 + math.sin(ang) * H * 0.55 * rad
    return x, y


@lru_cache(maxsize=None)
def plan():
    """Per formation: target xy (N,2), rgb (N,3), alpha (N), element id (N), stagger 0..1 (N)."""
    # incoming cloud at f360: dots streaming in from the previous section toward (700, 560)
    cloud = np.zeros((N, 2))
    for i in range(N):
        ang = math.radians(-115 + 230 * hash01(i, 1))
        d = 140 + 520 * hash01(i, 2) ** 0.8
        cloud[i] = (700 + math.cos(ang) * d * 1.25, 560 + math.sin(ang) * d * 0.62)
    prev_xy = cloud.copy()
    on = np.array([v / 255 for v in bytes.fromhex(DOT_ON)])
    prev_rgb = np.tile(on, (N, 1)) * 0.6 + np.array([0.15, 0.25, 0.55]) * 0.4
    prev_a = np.ones(N)
    prev_e = -np.ones(N, dtype=int)
    out = [dict(xy=prev_xy, rgb=prev_rgb, a=prev_a, e=prev_e)]
    for k, fm in enumerate(FORMS):
        if fm.get("rows"):
            pts = row_points()
        else:
            pts = [p for name in fm["els"] for p in silhouette(name)[0]]
        pts.sort(key=lambda p: _key(p[0], p[1]))
        M = len(pts)
        band = np.array([hash01(i, k, 41) < fm["band"] for i in range(N)])
        shape_idx = [i for i in range(N) if not band[i]]
        shape_idx.sort(key=lambda i: _key(*prev_xy[i]))
        xy = np.zeros((N, 2))
        rgb = np.zeros((N, 3))
        a = np.ones(N)
        e = -np.ones(N, dtype=int)
        used = set()
        for j, i in enumerate(shape_idx):
            m = min(M - 1, (j * M) // len(shape_idx))
            p = pts[m]
            xy[i] = p[:2]
            rgb[i] = p[2:5]
            e[i] = p[5]
            a[i] = p[6] if len(p) > 6 else 1.0
            if fm.get("rows") and m in used:   # exactly one dot per handoff position (no stacking)
                a[i] = 0.0
            used.add(m)
        for i in np.nonzero(band)[0]:
            xy[i] = _band_spot(i, k)
            rgb[i] = on
            a[i] = 0.0
        # timing: each dot lands just ahead of its element's halftone sweep (the design says when
        # an element appears; the dots are scheduled to condense there first), and leaves only once
        # its previous element has started to dissolve.
        a0, a1 = fm["A"]
        dur = max(4.0, 0.45 * (a1 - a0))
        kx = np.array([_key(*p) for p in xy])
        kn = (kx - kx.min()) / max(1.0, kx.max() - kx.min())
        start = a0 + (0.7 * kn + 0.3 * np.array([hash01(i, k, 43) for i in range(N)])) * (a1 - a0 - dur)
        end = start + dur
        if fm.get("rows"):  # rows lock in top to bottom
            sy = np.array([0.75 * (xy[i, 1] - 300) / 506 + 0.25 * hash01(i, k, 43) for i in range(N)])
            start = a0 + np.clip(sy, 0, 1) * (a1 - a0 - dur)
            end = start + dur
        if k == 0:  # incoming: every dot is already moving at f360, nearer ones land first
            u = np.clip((start - a0) / max(1e-6, a1 - a0 - dur), 0, 1)
            start = np.full(N, float(a0))
            end = a0 + 8.0 + 9.0 * u
        pe = out[-1]["e"]
        for i in range(N):
            if e[i] >= 0 and k > 0:
                el = ELS[e[i]]
                if el.rev[0] >= a0 - 0.5:       # a fresh element (not one carried over)
                    x0, _, x1, _ = silhouette(el.name)[1]
                    d = (xy[i, 0] - x0) / max(1.0, x1 - x0)
                    end[i] = el.rev[0] + (0.15 + 0.45 * d + 0.12 * hash01(i, k, 44)) * (el.rev[1] - el.rev[0])
                    start[i] = end[i] - dur
            if pe[i] >= 0 and ELS[pe[i]].dis and k > 0 and ELS[pe[i]].dis[0] <= a1 + 2:
                d0, d1 = ELS[pe[i]].dis   # only an element that is dissolving now holds its dots
                start[i] = max(start[i], d0 + 0.35 * (d1 - d0))
            start[i] = max(start[i], a0)
            end[i] = max(end[i], start[i] + 3.0)
        out.append(dict(xy=xy, rgb=rgb, a=a, e=e, start=start, end=end))
        prev_xy = xy
    return out


def _bend(i):
    return (hash01(i, 51) - 0.5) * 0.36


BEND = np.array([_bend(i) for i in range(N)])


def pool_state(f):
    """Positions (N,2), rgb (N,3), alpha (N) of the dot pool at film frame f."""
    P = plan()
    k = 0
    for n, fm in enumerate(FORMS):
        if f >= fm["A"][0]:
            k = n + 1
    if k == 0:
        st = P[0]
        return st["xy"].copy(), st["rgb"], np.ones(N), np.zeros(N), st["e"], st["e"]
    cur, prv = P[k], P[k - 1]
    x = np.clip((f - cur["start"]) / (cur["end"] - cur["start"]), 0.0, 1.0)
    if FORMS[k - 1].get("ease") == "arrive":
        q = 1 - (1 - x) ** 3
    else:
        p = 2.3
        q = np.where((x > 0) & (x < 1), x**p / (x**p + (1 - x) ** p + 1e-12), x)
    p0, p1 = prv["xy"], cur["xy"]
    d = p1 - p0
    perp = np.stack([-d[:, 1], d[:, 0]], axis=1)
    xy = p0 + d * q[:, None] + perp * (BEND * np.sin(np.pi * q))[:, None]
    rgb = prv["rgb"] + (cur["rgb"] - prv["rgb"]) * q[:, None]
    # data in transit runs brand blue
    blue = np.array([0x5B / 255, 0x8D / 255, 0xF2 / 255])
    tint = (0.55 * np.sin(np.pi * q))[:, None]
    rgb = rgb * (1 - tint) + blue * tint
    qa = np.where(cur["a"] < prv["a"], np.clip(q * 2.2, 0, 1), np.clip(q * 1.6 - 0.6, 0, 1))
    a = prv["a"] + (cur["a"] - prv["a"]) * qa
    return xy, rgb, a, q, prv["e"], cur["e"]


def draw_pool(c, f):
    xy, rgb, a, q, ep, ec = pool_state(f)
    xy0 = pool_state(f - 0.35)[0]
    vs = np.array([e.v(f) for e in ELS] + [0.0])   # index -1 -> 0
    w = q * q * (3 - 2 * q)
    hide = vs[ep] * (1 - w) + vs[ec] * w
    alpha = np.clip(a * (1 - hide), 0, 1)
    if f >= 711:  # the handoff rows: settle bright and steady
        alpha = np.clip(alpha, 0, 1)
    pt = sk.Paint(AntiAlias=True)
    st = sk.Paint(AntiAlias=True)
    st.setStyle(sk.Paint.kStroke_Style)
    st.setStrokeCap(sk.Paint.kRound_Cap)
    st.setStrokeWidth(DOT_R * 1.7)
    cols = np.clip(rgb * 255, 0, 255).astype(int)
    for i in np.nonzero(alpha > 0.01)[0]:
        x, y = xy[i]
        r, g, b = cols[i]
        colr = sk.ColorSetARGB(int(alpha[i] * 255), int(r), int(g), int(b))
        dx, dy = x - xy0[i][0], y - xy0[i][1]
        L = math.hypot(dx, dy)
        if L > 1.5:
            k = min(1.0, 34.0 / L)          # cap the streak; long smears thin out in alpha
            colr = sk.ColorSetARGB(int(alpha[i] * 255 * (0.55 + 0.45 * k)), int(r), int(g), int(b))
            st.setColor(colr)
            c.drawLine(float(x - dx * k), float(y - dy * k), float(x), float(y), st)
        else:
            pt.setColor(colr)
            c.drawCircle(float(x), float(y), DOT_R, pt)


# ---------------------------------------------------------------- the shared card frame
# (morph start, morph end, [rects]); rects are (x, y, w, h, r). Counts may change: the shorter
# list is padded with copies of its last rect, so one card splits into three and three fold into one.
FRAME_KEYS = [
    (378, 392, [BRAND_CARD]),
    (412, 424, [AC_INPUT, AC_DROP]),
    (446, 456, [AC_INPUT, PF_PANEL]),
    (474, 486, [EN_CARD]),
    (504, 515, PP_CARDS),
    (534, 545, TB_ROWS),
    (597, 604, TB_ROWS),
    (609, 618, PA_PANELS),
    (624, 632, [BA_PANEL]),
    (639, 647, [PAGE]),
    (654, 662, [CHIP]),
    (684, 692, [PAGE]),
]


def _pad(lst, n):
    return list(lst) + [lst[-1]] * (n - len(lst))


def frames_at(f):
    """[(x, y, w, h, r, alpha)] of the shared card frames at f."""
    k = -1
    for n, (t0, _, _) in enumerate(FRAME_KEYS):
        if f >= t0:
            k = n
    if k < 0:
        return []
    t0, t1, rects = FRAME_KEYS[k]
    alphas = [1.0] * len(rects)
    if k == 2:  # prefetch: the input field folds into the panel top
        alphas = [1 - smooth(f, 446, 452), 1.0]
        rects = [(AC_INPUT[0] + 40, AC_DROP[1], AC_INPUT[2] - 80, 8, 8), PF_PANEL]
    if k == 0 or f >= t1:
        return [(*r, al) for r, al in zip(rects, alphas)]
    prev = FRAME_KEYS[k - 1][2]
    pa = [1.0] * len(prev)
    if k == 3:
        prev, pa = [PF_PANEL], [1.0]
    n = max(len(prev), len(rects))
    A, B = _pad(prev, n), _pad(rects, n)
    al_a, al_b = _pad(pa, n), _pad(alphas, n)
    out = []
    for i in range(n):
        # each rect starts a frame after the last: splits fan out instead of moving as one
        p = travel(f, t0 + 1.2 * i, t1 - 1.2 * (n - 1 - i), 2.2)
        out.append(tuple(lerp(u, v, p) for u, v in zip(A[i], B[i])) + (lerp(al_a[i], al_b[i], p),))
    return out


def draw_frames(c, f):
    fr = frames_at(f)
    if not fr:
        return
    if f < 392:  # brand card draws on from the mark, fill follows
        p = travel(f, 378, 392, 2.0)
        x, y, w, h, r, _ = fr[0]
        c.drawRRect(rrect(x, y, w, h, r), paint(CARD, 0.95 * smooth(f, 382, 392)))
        path = sk.Path()
        path.addRRect(rrect(x + 0.6, y + 0.6, w - 1.2, h - 1.2, r), sk.PathDirection.kCCW, 6)
        c.drawPath(cm.partial(path, p), paint(BLUE_80 if p < 1 else CARD_LINE, 0.5 + 0.5 * (1 - p), stroke=1.4))
        if p < 1:
            seg = sk.Path()
            pm = sk.PathMeasure(path, False)
            L = pm.getLength()
            pm.getSegment(max(0, L * p - 60), L * p, seg, True)
            c.drawPath(seg, paint(BLUE_70, 0.9, stroke=2.2))
        return
    fade = 1 - smooth(f, 709, 716)
    if fade <= 0.002:
        return

    def body():
        for x, y, w, h, r, a in fr:
            if a <= 0.01 or w < 2 or h < 2:
                continue
            c.drawRRect(rrect(x, y, w, h, r), paint(CARD, 0.95 * a))
            c.drawRRect(rrect(x + 0.6, y + 0.6, w - 1.2, h - 1.2, r), paint(CARD_LINE, a, stroke=1.2))

    if fade < 1:
        _frame_halftone(c, fade, body)
    else:
        body()


@lru_cache(maxsize=1)
def _page_cells():
    xs, ys, ds = [], [], []
    for j in range(cm.ROWS):
        for i in range(cm.COLS):
            x, y = cm.cell_xy(i, j)
            if 590 <= x <= 1330 and 310 <= y <= 750:
                xs.append(x)
                ys.append(y)
                ds.append(0.6 * (1 - (y - 310) / 440) + 0.4 * hash01(i, j, 88))
    return np.array(xs), np.array(ys), np.array(ds)


def _frame_halftone(c, p, fn):
    xs, ys, ds = _page_cells()
    r = np.clip(p * (1 + HT_SPREAD) - HT_SPREAD * ds, 0.0, 1.0) * HT_R
    path = sk.Path()
    for x, y, rr in zip(xs, ys, r):
        if rr > 0.35:
            path.addCircle(float(x), float(y), float(rr))
    c.save()
    c.clipPath(path, sk.ClipOp.kIntersect, True)
    fn()
    c.restore()


# ---------------------------------------------------------------- the mark (brand -> favicon -> prefetch header)
def mark_pose(f):
    p = travel(f, *T_MARK_FLY, 2.6)
    return tuple(lerp(u, v, p) for u, v in zip(MARK_BIG, MARK_FAV)), p


def draw_the_mark(c, f):
    if f < T_MARK_REV[0] or f >= 480:
        return
    (x, y, h), p = mark_pose(f)
    a = 1 - smooth(f, 474, 479)
    if f < T_MARK_REV[1]:
        halftone(c, "mark", EL["mark"].v(f), lambda: draw_mark(c, x, y, h))
        return
    if 0 < p < 1:
        # directional smear on the flight (the stage adds real shutter samples on top)
        (x0, y0, h0), _ = mark_pose(f - 1.2)
        for k in range(1, 5):
            u = k / 5
            draw_mark(c, lerp(x, x0, u), lerp(y, y0, u), lerp(h, h0, u), a=0.16 * a)
    draw_mark(c, x, y, h, a=a)


# ---------------------------------------------------------------- run-monitor scan line
def draw_scan(c, f):
    if not (T_SCAN[0] <= f < T_SCAN[1] + 2):
        return
    p = travel(f, *T_SCAN, 1.6)
    y = lerp(388, 734, p)
    a = smooth(f, T_SCAN[0], T_SCAN[0] + 2) * (1 - smooth(f, T_SCAN[1] - 1, T_SCAN[1] + 2))
    x0, x1 = 606, 1314
    # trail of lit grid dots behind the line
    for j in range(cm.ROWS):
        _, yy = cm.cell_xy(0, j)
        dy = y - yy
        if 0 <= dy < 90:
            fall = 1 - dy / 90
            for i in range(cm.COLS):
                xx, _ = cm.cell_xy(i, j)
                if x0 + 8 <= xx <= x1 - 8 and hash01(i, j, 61) < 0.35:
                    c.drawCircle(xx, yy, DOT_R * 0.8, paint(BLUE, 0.6 * fall * a))
    glow = sk.Rect.MakeLTRB(x0, y - 3, x1, y + 3)
    cm.glow(c, glow, BLUE, 0.7 * a, 14)
    c.drawRect(sk.Rect.MakeLTRB(x0, y - 1.2, x1, y + 1.2), paint(BLUE_70, a))


# ---------------------------------------------------------------- draw
def draw(c, f):
    cm.background(c, f, cm.ENERGY(f))
    draw_frames(c, f)
    for e in ELS:
        if e.name == "mark":
            continue
        v = e.v(f)
        if v > 0.003:
            halftone(c, e.name, v, lambda e=e: e.fn(c, f))
    draw_the_mark(c, f)
    draw_scan(c, f)
    draw_pool(c, f)
    cm.headline(c, f)
    cm.route_chip(c, f)
    cm.finish(c, f)
