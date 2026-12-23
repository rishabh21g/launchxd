#!/usr/bin/env python3
"""Compose a talking-head film from footage, a cut and an edit plan. Requires NumPy, skia-python, FFmpeg.

    python compose.py edit.json --plan                              # timeline, pace and reading checks
    python compose.py edit.json --stills 0.5,4.2,16 --grid          # PNGs to look at (grid finds the face)
    python compose.py edit.json --out work/proof.mp4 --from 10 --to 18 --scale 0.5
    python compose.py edit.json --out out/film.mp4                  # picture, voice, music, sound, loudness

edit.json lists the footage angles, the shots (which angle, how tight), the captions and the
layers that animate on top of the speaker or replace them with a cutaway. All times are seconds
on the cut timeline (the times cut.py prints). See references/compose.md for every field.
The voice is the master clock: the picture follows the words in cut.json.
"""

import argparse
import importlib.util
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
import skia

sys.path.insert(0, str(Path(__file__).resolve().parent))
from thlib import END, SOFT, clock, die, match_times, need, norm, probe  # noqa: E402

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".heic"}
WGHT = 0x77676874  # 'wght'


# ---------------------------------------------------------------- timing

def clamp(x, a=0.0, b=1.0):
    return a if x < a else b if x > b else x


def expo_out(p):
    p = clamp(p)
    return 1.0 if p >= 1 else 1 - 2 ** (-10 * p)


def ease_io(p):
    p = clamp(p)
    return 0.5 - 0.5 * math.cos(math.pi * p)


def ramp(t, a, d):
    """0 -> 1 between a and a+d."""
    return clamp((t - a) / d) if d > 0 else float(t >= a)


def window(t, at, until, fin=0.0, fout=0.0):
    """Visibility 0..1 for a layer: fades in after `at`, out before `until`."""
    if t < at or t >= until:
        return 0.0
    a = expo_out(ramp(t, at, fin)) if fin else 1.0
    b = 1 - ease_io(ramp(t, until - fout, fout)) if fout else 1.0
    return min(a, b)


# ---------------------------------------------------------------- colour

def rgba(hexstr, alpha=1.0):
    h = hexstr.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    a = int(h[6:8], 16) / 255 if len(h) == 8 else 1.0
    return skia.Color4f(r / 255, g / 255, b / 255, a * alpha)


def paint(color, alpha=1.0, **kw):
    c = rgba(color, alpha) if isinstance(color, str) else color
    p = skia.Paint(AntiAlias=True, **kw)
    p.setColor4f(c)
    return p


THEME = {
    "ink": "#FFFFFF",       # words over footage and on the ground
    "dim": "#FFFFFFB3",     # secondary words
    "accent": "#2563EB",    # the brand colour: grounds, markers, the number
    "ground": "#0C0C0E",    # cutaway and end-card ground
    "card": "#16181D",      # surfaces on the ground
    "pattern": "dots",      # dots | grid | none
    "shadow": 0.55,         # caption shadow strength
}


# ---------------------------------------------------------------- type

def find_font(base, spec):
    if spec:
        return spec
    for pat in ("assets/fonts/**/Inter[[]*.ttf", "assets/fonts/**/Inter-*.ttf", "assets/**/*.ttf", "assets/**/*.otf"):
        for f in sorted(base.glob(pat)):
            if "italic" not in f.name.lower():
                return str(f)
    return None


class Type:
    """One sans family. A variable font is cloned per weight; static files can be given per weight."""

    def __init__(self, spec, base):
        self.files, self.cache, self.faces = {}, {}, {}
        if isinstance(spec, dict):
            self.files = {int(k): str((base / v).resolve()) for k, v in spec.items()}
        elif spec:
            self.files = {0: str((base / spec).resolve())}
        for f in self.files.values():
            if not Path(f).is_file():
                die(f"No font at {f}.")
        self.fallback = None
        if not self.files:
            for fam in ("Inter", "Helvetica Neue", "Helvetica", "Arial", "DejaVu Sans", "Liberation Sans"):
                tf = skia.Typeface(fam)
                if tf and tf.getFamilyName().lower() == fam.lower():
                    self.fallback = fam
                    break
            self.fallback = self.fallback or ""

    def face(self, weight):
        weight = int(weight)
        if weight in self.faces:
            return self.faces[weight]
        if self.fallback is not None:
            tf = skia.Typeface(self.fallback, skia.FontStyle(weight, 5, skia.FontStyle.kUpright_Slant))
        elif 0 in self.files:
            tf = skia.Typeface.MakeFromFile(self.files[0])
            axes = tf.getVariationDesignParameters() or []
            if any(int(ax.tag) == WGHT for ax in axes):
                VP = skia.FontArguments.VariationPosition
                args = skia.FontArguments()
                args.setVariationDesignPosition(VP(VP.Coordinates([VP.Coordinate(WGHT, float(weight))])))
                tf = tf.makeClone(args)
        else:
            near = min(self.files, key=lambda w: abs(w - weight))
            tf = skia.Typeface.MakeFromFile(self.files[near])
        self.faces[weight] = tf
        return tf

    def font(self, size, weight=400):
        key = (round(size * 4) / 4, int(weight))
        if key not in self.cache:
            f = skia.Font(self.face(weight), key[0])
            f.setSubpixel(True)
            f.setEdging(skia.Font.Edging.kAntiAlias)
            f.setHinting(skia.FontHinting.kNone)
            self.cache[key] = f
        return self.cache[key]

    def width(self, text, size, weight=400):
        return self.font(size, weight).measureText(text)

    def draw(self, canvas, text, x, y, size, weight, p, align=0.0):
        """Baseline at y; align 0 = left, 0.5 = centre, 1 = right."""
        f = self.font(size, weight)
        if align:
            x -= f.measureText(text) * align
        blob = skia.TextBlob.MakeFromShapedText(text, f) if text.strip() else None
        if blob is not None:
            # a shaped blob is laid out from the top of the line: move it up by the ascent
            canvas.drawTextBlob(blob, x, y + f.getMetrics().fAscent, p)
        return f.measureText(text)

    def cap(self, size, weight=400):
        m = self.font(size, weight).getMetrics()
        return m.fCapHeight or size * 0.72


# ---------------------------------------------------------------- media

class Footage:
    """Frames of a video by source time, read sequentially through FFmpeg. A still image works too."""

    def __init__(self, path, max_size=None):
        self.path = Path(path)
        if not self.path.is_file():
            die(f"No footage at {self.path}.")
        self.still = self.path.suffix.lower() in IMAGE_EXT
        self.proc = None
        self.cur = None
        self.cur_k = None
        if self.still:
            self.image = skia.Image.open(str(self.path))
            if self.image is None:
                die(f"Could not read {self.path}.")
            self.w, self.h = self.image.width(), self.image.height()
            self.fps, self.duration = 30.0, 1e9
            return
        info = probe(self.path)
        if not info["width"]:
            die(f"{self.path} has no picture.")
        self.fps, self.duration = info["fps"], info["duration"]
        w, h = info["width"], info["height"]
        if max_size:
            s = min(1.0, max(max_size[0] / w, max_size[1] / h))
            w, h = int(round(w * s / 2) * 2), int(round(h * s / 2) * 2)
        self.w, self.h = w, h
        self.bytes = w * h * 4

    def _open(self, k):
        self.close()
        t = max(0.0, (k - 0.25) / self.fps)
        self.proc = subprocess.Popen(
            ["ffmpeg", "-hide_banner", "-v", "error", "-ss", f"{t:.6f}", "-i", str(self.path), "-an",
             "-vf", f"scale={self.w}:{self.h}:flags=lanczos", "-f", "rawvideo", "-pix_fmt", "rgba", "-"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        self.next_k = k

    def _read(self):
        buf = self.proc.stdout.read(self.bytes) if self.proc else b""
        if len(buf) < self.bytes:
            return None
        arr = np.frombuffer(buf, np.uint8).reshape(self.h, self.w, 4)
        return skia.Image.fromarray(arr, skia.kRGBA_8888_ColorType, skia.kUnpremul_AlphaType, None, True)

    def get(self, t):
        if self.still:
            return self.image
        k = max(0, min(int(round(t * self.fps)), int(self.duration * self.fps) - 1))
        if self.cur_k == k and self.cur is not None:
            return self.cur
        if self.proc is None or k < self.next_k or k - self.next_k > 2 * self.fps:
            self._open(k)
        while self.next_k <= k:
            img = self._read()
            self.next_k += 1
            if img is None:
                break
            self.cur, self.cur_k = img, self.next_k - 1
        if self.cur is None:
            die(f"Could not decode {self.path} at {t:.2f} s.")
        return self.cur

    def close(self):
        if self.proc:
            self.proc.stdout.close()
            self.proc.kill()
            self.proc.wait()
            self.proc = None


class Images:
    """Stills and marks, rasterized once per size. SVG is drawn with Skia's SVG module."""

    def __init__(self, base):
        self.base, self.cache = base, {}

    def path(self, p):
        q = (self.base / p).resolve()
        if not q.is_file():
            die(f"No image at {q}.")
        return q

    def get(self, p, height=None):
        q = self.path(p)
        key = (str(q), int(height) if height else None)
        if key in self.cache:
            return self.cache[key]
        if q.suffix.lower() == ".svg":
            dom = skia.SVGDOM.MakeFromStream(skia.Stream.MakeFromFile(str(q)))
            size = dom.containerSize()
            w0, h0 = (size.width(), size.height()) if size.width() > 0 else (100, 100)
            if w0 <= 0 or h0 <= 0:
                w0, h0 = 100, 100
            hh = height or h0
            s = hh / h0
            surf = skia.Surface(max(1, int(math.ceil(w0 * s))), max(1, int(math.ceil(hh))))
            c = surf.getCanvas()
            c.scale(s, s)
            dom.setContainerSize(skia.Size(w0, h0))
            dom.render(c)
            img = surf.makeImageSnapshot()
        else:
            img = skia.Image.open(str(q))
            if img is None:
                die(f"Could not read {q}.")
            if height and abs(img.height() - height) > 1:
                w = max(1, int(round(img.width() * height / img.height())))
                img = img.resize(w, int(height), skia.SamplingOptions(skia.CubicResampler.Mitchell()))
        self.cache[key] = img
        return img


# ---------------------------------------------------------------- the edit

class Edit:
    def __init__(self, path, scale=1.0):
        self.path = Path(path).resolve()
        self.base = self.path.parent
        E = json.loads(self.path.read_text("utf8"))
        self.E = E
        cut_path = E.get("cut")
        if not cut_path:
            die("edit.json needs \"cut\": the cut.json from cut.py.")
        self.cut = json.loads((self.base / cut_path).read_text("utf8"))
        size = E.get("size", [1920, 1080])
        self.W, self.H = int(round(size[0] * scale / 2) * 2), int(round(size[1] * scale / 2) * 2)
        self.s = self.H / 1080 if self.W >= self.H else self.W / 1080
        self.fps = float(E.get("fps") or self.cut.get("fps") or 30)
        self.theme = dict(THEME, **E.get("theme", {}))
        self.type = Type(find_font(self.base, E.get("font")), self.base)
        self.images = Images(self.base)
        self.words = self.cut["words"]
        self.segs = self.cut["segments"]

        angles = E.get("angles") or {"A": {"path": self.cut["source"]}}
        self.angles = {}
        for name, spec in angles.items():
            spec = {"path": spec} if isinstance(spec, str) else dict(spec)
            spec["footage"] = Footage(self.base / spec["path"], (self.W * 2, self.H * 2))
            spec.setdefault("offset", 0.0)
            spec.setdefault("face", E.get("face", [0.5, 0.4]))
            self.angles[name] = spec
        self.main = "A" if "A" in self.angles else next(iter(self.angles))

        self.layers = []
        for i, L in enumerate(E.get("layers", [])):
            L = dict(L)
            L.setdefault("at", 0.0)
            if "until" not in L:
                L["until"] = L["at"] + float(L.get("dur", 2.5))
            L["_i"] = i
            self.layers.append(L)
        ends = [L["until"] for L in self.layers]
        self.duration = max([self.cut["duration"]] + ends)
        self.frames = int(round(self.duration * self.fps))

        shots = sorted(E.get("shots") or [{"at": 0, "angle": self.main}], key=lambda x: x["at"])
        if shots[0]["at"] > 0:
            shots.insert(0, {"at": 0, "angle": self.main})
        for k, sh in enumerate(shots):
            sh.setdefault("angle", self.main)
            if sh["angle"] not in self.angles:
                die(f"Shot at {sh['at']} uses angle {sh['angle']!r}, which edit.json does not define.")
            sh["end"] = shots[k + 1]["at"] if k + 1 < len(shots) else self.duration
        self.shots = shots

        # transitions: explicit ones, plus "in"/"out" on cutaways and insets
        self.trans = [L for L in self.layers if L["type"] in ("whip", "fade", "flash")]
        for L in self.layers:
            for side, at in (("in", L["at"]), ("out", L["until"])):
                kind = L.get(side)
                if L["type"] in ("cutaway", "end") and kind in ("whip", "fade", "flash"):
                    self.trans.append({"type": kind, "at": at, "dur": L.get(side + "_dur")})
        for T in self.trans:
            T["dur"] = T.get("dur") or {"whip": 0.27, "fade": 0.4, "flash": 0.3}[T["type"]]

        cap = E.get("captions", {})
        self.captions = None if cap is False else dict({"size": 46, "y": 0.86, "max": 4, "weight": 500,
                                                         "off": []}, **(cap or {}))
        self.phrases = self._phrases() if self.captions else []
        self.sampling = skia.SamplingOptions(skia.CubicResampler.Mitchell())
        self._ground_pts = None

    # ---- time on the cut timeline -> source time
    def src_time(self, t):
        for seg in self.segs:
            d = seg["out"] - seg["in"]
            if seg["at"] <= t < seg["at"] + d:
                return seg["in"] + (t - seg["at"])
        last = self.segs[-1]
        return last["out"] - 1 / self.fps if t >= last["at"] else self.segs[0]["in"]

    def shot_at(self, t):
        cur = self.shots[0]
        for sh in self.shots:
            if sh["at"] <= t + 1e-9:
                cur = sh
        return cur

    def active(self, kind, t):
        return [L for L in self.layers if L["type"] == kind and L["at"] <= t < L["until"]]

    # ---- captions
    def _phrases(self):
        cfg, words = self.captions, self.words
        cuts = {round(sh["at"], 3) for sh in self.shots[1:]}
        phrases, cur = [], []
        for i, w in enumerate(words):
            if cur:
                prev = words[i - 1]
                brk = (len(cur) >= cfg["max"] or END.search(prev["w"]) or SOFT.search(prev["w"])
                       or w["s"] - prev["e"] > 0.35 or any(prev["s"] < c <= w["s"] for c in cuts))
                if brk:
                    phrases.append(cur)
                    cur = []
            cur.append(w)
        if cur:
            phrases.append(cur)
        out = []
        for k, ph in enumerate(phrases):
            nxt = phrases[k + 1][0]["s"] if k + 1 < len(phrases) else 1e9
            out.append({"words": ph, "s": ph[0]["s"] - 0.04, "e": min(nxt - 0.02, ph[-1]["e"] + 0.45)})
        return out

    def captions_allowed(self, t):
        if not self.captions:
            return False
        if any(a <= t < b for a, b in self.captions["off"]):
            return False
        for L in self.layers:
            if L["at"] <= t < L["until"]:
                if L["type"] in ("words", "end", "name") and not L.get("captions"):
                    return False
                if L["type"] == "chips" and L.get("title") and not L.get("captions"):
                    return False
                if L["type"] == "cutaway" and not L.get("captions"):
                    return False
                if L["type"] == "inset" and L.get("title") and not L.get("captions"):
                    return False
        return True

    # ---- geometry helpers
    def side_of(self, L, angle=None):
        side = L.get("side", "auto")
        if side in ("left", "right", "center"):
            return side
        sh = angle or self.angles[self.shot_at(L["at"])["angle"]]
        fx = (sh.get("face") or [0.5, 0.4])[0]
        return "left" if fx >= 0.5 else "right"

    def face_y(self, t):
        sh = self.shot_at(t)
        return (sh.get("face") or self.angles[sh["angle"]]["face"])[1]


# ---------------------------------------------------------------- drawing

class Painter:
    def __init__(self, ed):
        self.ed = ed
        self.custom = {}

    # ---- ground
    def ground(self, c, t, rect=None, alpha=1.0):
        ed, th = self.ed, self.ed.theme
        W, H, s = ed.W, ed.H, ed.s
        r = rect or skia.Rect(0, 0, W, H)
        c.save()
        c.clipRect(r)
        c.drawRect(r, paint(th["ground"], alpha))
        acc = rgba(th["accent"])
        glow = skia.GradientShader.MakeRadial(
            (W * 0.5, H * 0.55), max(W, H) * 0.7,
            [skia.Color4f(acc.fR, acc.fG, acc.fB, 0.22 * alpha), skia.Color4f(acc.fR, acc.fG, acc.fB, 0.0)])
        c.drawRect(r, skia.Paint(Shader=glow))
        if th.get("pattern") == "dots":
            step = 30 * s
            if ed._ground_pts is None:
                ed._ground_pts = [skia.Point(x * step, y * step)
                                  for y in range(-1, int(H / step) + 2) for x in range(-1, int(W / step) + 2)]
            p = paint(th["accent"], 0.34 * alpha, StrokeWidth=4.2 * s, StrokeCap=skia.Paint.kRound_Cap)
            c.translate((t * 9 * s) % step, 0)
            c.drawPoints(skia.Canvas.kPoints_PointMode, ed._ground_pts, p)
        elif th.get("pattern") == "grid":
            step = 60 * s
            p = paint(th["ink"], 0.06 * alpha, StrokeWidth=1.0 * s, Style=skia.Paint.kStroke_Style)
            off = (t * 9 * s) % step
            for x in np.arange(-step + off, W + step, step):
                c.drawLine(x, 0, x, H, p)
            for y in np.arange(0, H + step, step):
                c.drawLine(0, y, W, y, p)
        c.restore()

    # ---- the speaker
    def crop(self, img, aspect, face, zoom, center=False):
        W, H = img.width(), img.height()
        if W / H > aspect:
            ch, cw = H, H * aspect
        else:
            cw, ch = W, W / aspect
        cw, ch = cw / zoom, ch / zoom
        fx, fy = face
        if center:
            x0, y0 = fx * W - cw / 2, fy * H - ch * 0.42
        else:
            x0, y0 = fx * (W - cw), fy * (H - ch)
        x0, y0 = clamp(x0, 0, W - cw), clamp(y0, 0, H - ch)
        return skia.Rect.MakeXYWH(x0, y0, cw, ch)

    def speaker(self, c, t, rect=None, radius=0.0, ref=None, hold=None, zoom_mul=1.0, alpha=1.0):
        ed = self.ed
        sh = ed.shot_at(ref if ref is not None else t)
        ang = ed.angles[sh["angle"]]
        src = (hold if hold is not None else ed.src_time(t)) + ang["offset"]
        img = ang["footage"].get(src)
        rect = rect or skia.Rect(0, 0, ed.W, ed.H)
        span = max(1e-6, sh["end"] - sh["at"])
        zoom = float(sh.get("zoom", 1.0)) * zoom_mul
        if sh.get("push"):
            zoom *= 1 + float(sh["push"]) * ease_io((t - sh["at"]) / span)
        face = sh.get("face") or ang["face"]
        src_rect = self.crop(img, rect.width() / rect.height(), face, zoom, sh.get("frame") == "center")
        p = skia.Paint(AntiAlias=True)
        p.setAlphaf(alpha)
        c.save()
        if radius:
            c.clipRRect(skia.RRect.MakeRectXY(rect, radius, radius), True)
        c.drawImageRect(img, src_rect, rect, ed.sampling, p)
        c.restore()

    def card_shadow(self, c, rect, radius, alpha=1.0):
        s = self.ed.s
        p = skia.Paint(AntiAlias=True, Color=skia.Color4f(0, 0, 0, 0.45 * alpha),
                       MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 22 * s))
        r = skia.Rect.MakeXYWH(rect.left(), rect.top() + 14 * s, rect.width(), rect.height())
        c.drawRRect(skia.RRect.MakeRectXY(r, radius, radius), p)

    # ---- words with shadow
    def text(self, c, text, x, y, size, weight=400, color=None, alpha=1.0, align=0.0, shadow=None, blur=0.0):
        ed = self.ed
        p = paint(color or ed.theme["ink"], alpha)
        sh = ed.theme["shadow"] if shadow is None else shadow
        filters = []
        if blur > 0.3:
            filters.append(skia.ImageFilters.Blur(blur, blur))
        if sh:
            ds = skia.ImageFilters.DropShadow(0, 2 * ed.s, 6 * ed.s, 6 * ed.s, skia.Color4f(0, 0, 0, sh * alpha),
                                              filters[0] if filters else None)
            filters = [ds]
        if filters:
            p.setImageFilter(filters[0])
        return ed.type.draw(c, text, x, y, size, weight, p, align)

    def reveal_words(self, c, t, tokens, times, x, y, size, weight, align=0.0, color=None, alpha=1.0,
                     shadow=None, rise=0.32, line=None):
        """Draw a line whose words appear when spoken: a short rise and a focus pull."""
        ed = self.ed
        space = ed.type.width(" ", size, weight)
        widths = [ed.type.width(tok, size, weight) for tok in tokens]
        total = sum(widths) + space * max(0, len(tokens) - 1)
        cx = x - total * align
        for tok, wd, at in zip(tokens, widths, times):
            p = ramp(t, at - 0.03, 0.2)
            if p > 0:
                e = expo_out(p)
                col = color
                if line and norm(tok) in line:
                    col = ed.theme["accent"]
                self.text(c, tok, cx, y + (1 - e) * size * rise, size, weight, col, alpha * min(1, p * 1.6),
                          shadow=shadow, blur=(1 - e) * 7 * ed.s)
            cx += wd + space
        return total

    # ---- glass pill
    def pill(self, c, rect, alpha=1.0, dark=False):
        s = self.ed.s
        rr = skia.RRect.MakeRectXY(rect, rect.height() / 2, rect.height() / 2)
        c.save()
        c.clipRRect(rr, True)
        # SaveLayerRec keeps raw pointers: hold the bounds, paint and filter until the layer is gone
        bounds, lp, frost = skia.Rect(rect.left(), rect.top(), rect.right(), rect.bottom()), skia.Paint(), \
            skia.ImageFilters.Blur(18 * s, 18 * s)
        rec = skia.Canvas.SaveLayerRec(bounds, lp, frost, 0)
        c.saveLayer(rec)
        c.restore()
        del rec
        c.drawRRect(rr, paint("#0E0F12" if dark else "#FFFFFF", (0.62 if dark else 0.16) * alpha))
        c.restore()
        c.drawRRect(rr, paint("#FFFFFF", 0.26 * alpha, Style=skia.Paint.kStroke_Style, StrokeWidth=1.2 * s))


# ---------------------------------------------------------------- layers

def draw_name(P, c, t, L):
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.0, 0.3)
    if vis <= 0:
        return
    side = ed.side_of(L)
    size, small = L.get("size", 54) * s, L.get("role_size", 30) * s
    x = ed.W * (0.08 if side == "left" else 0.92)
    al = 0.0 if side == "left" else 1.0
    y = ed.H * L.get("y", max(0.16, ed.face_y(L["at"]) - 0.16))
    toks = L["text"].split()
    times = [L["at"] + 0.06 * i for i in range(len(toks))]
    P.reveal_words(c, t, toks, times, x, y, size, L.get("weight", 500), align=al, alpha=vis)
    if L.get("role"):
        rt = L["role"].split()
        rtimes = [L["at"] + 0.18 + 0.05 * i for i in range(len(rt))]
        P.reveal_words(c, t, rt, rtimes, x, y + size * 0.42 + small * 1.1, small, 400, align=al,
                       color=ed.theme["dim"], alpha=vis)


def draw_words(P, c, t, L):
    """Words in the open space beside the speaker, each on the syllable it is spoken."""
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.0, 0.22)
    if vis <= 0:
        return
    side = ed.side_of(L)
    size = L.get("size", 62) * s
    weight = L.get("weight", 500)
    lines = L["text"].split("\n") if "\n" in L["text"] else _auto_lines(L["text"], L.get("per_line", 3))
    flat = " ".join(lines)
    _, times = match_times(flat, ed.words, L["at"], L["until"])
    if L.get("times"):
        times = [L["at"] + float(x) for x in L["times"]]
    lead = size * 1.12
    y0 = ed.H * L.get("y", ed.face_y(L["at"])) - lead * (len(lines) - 1) / 2 + ed.type.cap(size, weight) / 2
    if side == "center":
        x, al = ed.W / 2, 0.5
    else:
        x = ed.W * L.get("x", 0.08 if side == "left" else 0.92)
        al = 0.0 if side == "left" else 1.0
    stagger = L.get("stagger", 0.0) * size
    accent = {norm(w) for w in L.get("accent", [])}
    k = 0
    for i, ln in enumerate(lines):
        toks = ln.split()
        dx = stagger * i * (1 if al == 0 else -1)
        P.reveal_words(c, t, toks, times[k:k + len(toks)], x + dx, y0 + lead * i, size, weight, align=al,
                       alpha=vis, line=accent)
        k += len(toks)


def _auto_lines(text, per):
    toks = text.split()
    return [" ".join(toks[i:i + per]) for i in range(0, len(toks), per)] or [text]


def draw_chips(P, c, t, L):
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.0, 0.25)
    if vis <= 0:
        return
    side = ed.side_of(L)
    h = L.get("height", 72) * s
    size = h * 0.42
    gap = h * 0.28
    items = L.get("items", [])
    x = ed.W * L.get("x", 0.08 if side == "left" else 0.92)
    n_rows = len(items) if L.get("layout", "column") == "column" else 1
    y = ed.H * L.get("y", 0.6) - (n_rows * h + (n_rows - 1) * gap) / 2
    if L.get("title"):
        tsize = L.get("title_size", 52) * s
        toks = L["title"].split()
        _, tt = match_times(L["title"], ed.words, L["at"], L["until"])
        P.reveal_words(c, t, toks, tt, x, y - tsize * 0.75, tsize, 500, align=0.0 if side == "left" else 1.0,
                       alpha=vis)
    cx = x
    for k, it in enumerate(items):
        at = it.get("at")
        if at is None:
            _, tt = match_times(it.get("say", it.get("text", "")), ed.words, L["at"], L["until"])
            at = tt[0] if tt else L["at"] + 0.3 * k
        p = ramp(t, at - 0.06, 0.32)
        if p <= 0:
            if L.get("layout") == "row":
                cx += 0
            continue
        e = expo_out(p)
        logo = ed.images.get(it["logo"], int(h * 0.5)) if it.get("logo") else None
        label = it.get("text", "")
        tw = ed.type.width(label, size, 500) if label else 0
        lw = logo.width() if logo else 0
        inner = lw + (h * 0.22 if logo and label else 0) + tw
        w = inner + h * 0.7
        if L.get("layout") == "row":
            rx, ry = cx, y
            cx += w + gap
        else:
            ry = y + k * (h + gap)
            rx = x if side == "left" else x - w
        ry += (1 - e) * h * 0.4
        rect = skia.Rect.MakeXYWH(rx, ry, w, h)
        a = vis * min(1.0, p * 1.5)
        c.save()
        sc = 0.94 + 0.06 * e
        c.translate(rect.centerX(), rect.centerY())
        c.scale(sc, sc)
        c.translate(-rect.centerX(), -rect.centerY())
        P.pill(c, rect, a, dark=L.get("dark", False))
        ix = rx + h * 0.35
        if logo:
            lp = skia.Paint(AntiAlias=True)
            lp.setAlphaf(a)
            c.drawImage(logo, ix, ry + (h - logo.height()) / 2, ed.sampling, lp)
            ix += lw + h * 0.22
        if label:
            P.text(c, label, ix, ry + h / 2 + ed.type.cap(size, 500) / 2, size, 500, alpha=a, shadow=0)
        c.restore()


def fmt_number(v, decimals=0, sep=","):
    s = f"{v:,.{decimals}f}"
    return s.replace(",", sep) if sep != "," else s


def draw_counter(P, c, t, L):
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.12, 0.25)
    if vis <= 0:
        return
    land = L.get("land")
    if land is None and L.get("word"):
        _, tt = match_times(L["word"], ed.words, L["at"], L["until"])
        land = tt[-1] if tt else None
    land = land if land is not None else L["at"] + min(1.6, 0.6 * (L["until"] - L["at"]))
    p = expo_out(ramp(t, L["at"], max(0.2, land - L["at"])) ** 0.8)
    v0, v1 = float(L.get("from", 0)), float(L["to"])
    val = v0 + (v1 - v0) * p
    dec = int(L.get("decimals", 0))
    body = fmt_number(round(val, dec) if dec else math.floor(val + 1e-9) if p < 1 else v1, dec)
    text = L.get("prefix", "") + body + L.get("suffix", "")
    size = L.get("size", 92) * s
    weight = L.get("weight", 500)
    f = ed.type.font(size, weight)
    dw = max(f.measureText(d) for d in "0123456789")
    widths = [dw if ch.isdigit() else f.measureText(ch) for ch in text]
    total = sum(widths)
    cx = ed.W * L.get("x", 0.5) - total / 2
    cy = ed.H * L.get("y", 0.72)
    if L.get("plate", True):
        pad = size * 0.34
        rect = skia.Rect.MakeXYWH(cx - pad, cy - size * 0.86, total + 2 * pad, size * 1.12)
        P.pill(c, rect, vis, dark=True)
    x = cx
    for ch, wd in zip(text, widths):
        P.text(c, ch, x + (wd - f.measureText(ch)) / 2, cy, size, weight, alpha=vis, shadow=0.3)
        x += wd
    if L.get("label"):
        ls = L.get("label_size", 44) * s
        side = L.get("label_side", "right")
        lx = x + size * 0.5 if side == "right" else cx - size * 0.5
        P.text(c, L["label"], lx, cy - size * 0.5 + ls * 0.35, ls, 500, alpha=vis * expo_out(ramp(t, land - 0.2, 0.4)),
               align=0.0 if side == "right" else 1.0)


def draw_logo(P, c, t, L):
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.0, 0.25)
    if vis <= 0:
        return
    p = ramp(t, L["at"], 0.45)
    e = expo_out(p)
    h = L.get("height", 84) * s
    img = ed.images.get(L["image"], int(h)) if L.get("image") else None
    size = L.get("size", h / s * 0.78) * s
    tw = ed.type.width(L.get("text", ""), size, L.get("weight", 500)) if L.get("text") else 0
    total = (img.width() if img else 0) + (h * 0.24 if img and tw else 0) + tw
    side = ed.side_of(L)
    if side == "center":
        x = ed.W * L.get("x", 0.5) - total / 2
    elif side == "left":
        x = ed.W * L.get("x", 0.08)
    else:
        x = ed.W * L.get("x", 0.92) - total
    y = ed.H * L.get("y", 0.16) + (1 - e) * h * 0.35
    a = vis * min(1, p * 1.5)
    if img:
        lp = skia.Paint(AntiAlias=True)
        lp.setAlphaf(a)
        c.drawImage(img, x, y - h / 2, ed.sampling, lp)
        x += img.width() + h * 0.24
    if tw:
        P.text(c, L["text"], x, y + ed.type.cap(size, 500) / 2, size, L.get("weight", 500), alpha=a)


def draw_image(P, c, t, L):
    ed, s = P.ed, P.ed.s
    vis = window(t, L["at"], L["until"], 0.0, 0.25)
    if vis <= 0:
        return
    e = expo_out(ramp(t, L["at"], 0.5))
    x, y, w, h = (L.get("rect") or [0.55, 0.2, 0.37, 0.5])
    rect = skia.Rect.MakeXYWH(ed.W * x, ed.H * y + (1 - e) * 40 * s, ed.W * w, ed.H * h)
    rad = L.get("radius", 22) * s
    P.card_shadow(c, rect, rad, vis)
    img = ed.images.get(L["image"])
    src = P.crop(img, rect.width() / rect.height(), L.get("focus", [0.5, 0.5]), 1 + 0.04 * ease_io(ramp(t, L["at"], L["until"] - L["at"])))
    c.save()
    c.clipRRect(skia.RRect.MakeRectXY(rect, rad, rad), True)
    p = skia.Paint(AntiAlias=True)
    p.setAlphaf(vis * min(1, e * 1.4))
    c.drawImageRect(img, src, rect, ed.sampling, p)
    c.restore()


# ---- whole-frame states

def inset_state(P, c, t, L, ref):
    """The speaker shrinks into a card on the brand ground and comes back."""
    ed, s = P.ed, P.ed.s
    dur_in, dur_out = L.get("in_dur", 0.5), L.get("out_dur", 0.4)
    pin = expo_out(ramp(t, L["at"], dur_in))
    pout = ease_io(ramp(t, L["until"] - dur_out, dur_out)) if L.get("out", "expand") == "expand" else 0.0
    p = pin * (1 - pout)
    hh = ed.H * L.get("size", 0.56 if ed.W >= ed.H else 0.42)
    ww = hh * L.get("aspect", 1.2 if ed.W >= ed.H else 0.8)
    if ww > ed.W * 0.86:
        ww = ed.W * 0.86
        hh = ww / L.get("aspect", 1.2 if ed.W >= ed.H else 0.8)
    cx, cy = ed.W * L.get("x", 0.5), ed.H * L.get("y", 0.47)
    target = skia.Rect.MakeXYWH(cx - ww / 2, cy - hh / 2, ww, hh)
    full = skia.Rect(0, 0, ed.W, ed.H)
    rect = skia.Rect(full.left() + (target.left() - full.left()) * p, full.top() + (target.top() - full.top()) * p,
                     full.right() + (target.right() - full.right()) * p,
                     full.bottom() + (target.bottom() - full.bottom()) * p)
    rad = L.get("radius", 34) * s * p
    P.ground(c, t)
    P.card_shadow(c, rect, rad, p)
    P.speaker(c, t, rect, rad, ref=ref)
    c.drawRRect(skia.RRect.MakeRectXY(rect, rad, rad),
                paint(ed.theme["ink"], 0.22 * p, Style=skia.Paint.kStroke_Style, StrokeWidth=1.5 * s))
    if L.get("title"):
        size = L.get("title_size", 64) * s
        toks = L["title"].split()
        _, tt = match_times(L["title"], ed.words, L["at"], L["until"])
        ty = L.get("title_y")
        y = ed.H * ty if ty is not None else target.bottom() - size * 0.62
        P.reveal_words(c, t, toks, tt, cx, y, size, 500, align=0.5, alpha=p)


def freeze_state(P, c, t, L, ref):
    """Hold one frame, tint it in the brand colour and push in: marks a turn in the argument."""
    ed = P.ed
    hold = ed.src_time(L["at"])
    p = ramp(t, L["at"], L["until"] - L["at"])
    tint = expo_out(ramp(t, L["at"], 0.12)) * (1 - ease_io(ramp(t, L["until"] - 0.1, 0.1)))
    c.saveLayer(None, None)
    P.speaker(c, t, ref=ref, hold=hold, zoom_mul=1 + 0.05 * ease_io(p))
    if tint > 0:
        lo, hi = rgba(L.get("dark", "#0A1230")), rgba(L.get("color", ed.theme["accent"]))
        hi2 = rgba(L.get("light", "#DDE8FF"))
        # luminance -> dark..accent..light, blended by tint
        m = []
        for a, b, c2 in ((lo.fR, hi.fR, hi2.fR), (lo.fG, hi.fG, hi2.fG), (lo.fB, hi.fB, hi2.fB)):
            span = (c2 - a)
            m += [0.299 * span, 0.587 * span, 0.114 * span, 0, a]
        m += [0, 0, 0, 1, 0]
        ident = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0]
        mix = [i + (x - i) * tint for i, x in zip(ident, m)]
        lp = skia.Paint(ColorFilter=skia.ColorFilters.Matrix(mix))
        c.saveLayer(None, lp)
        P.speaker(c, t, ref=ref, hold=hold, zoom_mul=1 + 0.05 * ease_io(p))
        c.restore()
    c.restore()


def end_state(P, c, t, L, ref):
    ed, s = P.ed, P.ed.s
    fade = expo_out(ramp(t, L["at"], L.get("fade", 0.45)))
    if fade < 1:
        P.speaker(c, t, ref=ref)
    c.saveLayer(None, paint("#000000", fade))
    if L.get("ground", True):
        P.ground(c, t)
    else:
        c.drawRect(skia.Rect(0, 0, ed.W, ed.H), paint(ed.theme["ground"]))
    c.restore()
    p = ramp(t, L["at"] + L.get("delay", 0.2), 0.7)
    e = expo_out(p)
    h = L.get("height", 120) * s
    img = ed.images.get(L["mark"], int(h)) if L.get("mark") else None
    size = L.get("size", 72) * s
    tw = ed.type.width(L.get("text", ""), size, 500) if L.get("text") else 0
    total = (img.width() if img else 0) + (h * 0.26 if img and tw else 0) + tw
    sc = 0.94 + 0.06 * e
    c.save()
    c.translate(ed.W / 2, ed.H / 2)
    c.scale(sc, sc)
    x = -total / 2
    if img:
        lp = skia.Paint(AntiAlias=True)
        lp.setAlphaf(min(1, p * 1.6))
        c.drawImage(img, x, -img.height() / 2, ed.sampling, lp)
        x += img.width() + h * 0.26
    if tw:
        P.text(c, L["text"], x, ed.type.cap(size, 500) / 2, size, 500, alpha=min(1, p * 1.6), shadow=0)
    c.restore()
    if L.get("sub"):
        ss = L.get("sub_size", 34) * s
        P.text(c, L["sub"], ed.W / 2, ed.H / 2 + h * 0.5 + ss * 1.8, ss, 400, color=ed.theme["dim"],
               alpha=expo_out(ramp(t, L["at"] + 0.6, 0.6)), align=0.5, shadow=0)


# ---- cutaways

class Ctx:
    """What a custom cutaway scene gets: size, time, theme, type, images, words and drawing helpers."""

    def __init__(self, P, L, t):
        ed = P.ed
        self.P, self.L, self.ed = P, L, ed
        self.W, self.H, self.s = ed.W, ed.H, ed.s
        self.t, self.at, self.until = t - L["at"], L["at"], L["until"]
        self.dur = L["until"] - L["at"]
        self.theme, self.type, self.images = ed.theme, ed.type, ed.images
        self.expo_out, self.ease_io, self.ramp, self.clamp = expo_out, ease_io, ramp, clamp
        self.skia, self.np = skia, np
        self.data = L.get("data", {})

    def when(self, text):
        """Local times at which each word of `text` is spoken inside this cutaway."""
        toks, tt = match_times(text, self.ed.words, self.at, self.until)
        return [x - self.at for x in tt]

    def ground(self, c):
        self.P.ground(c, self.t + self.at)

    def text(self, c, text, x, y, size, weight=400, **kw):
        return self.P.text(c, text, x, y, size * self.s, weight, **kw)

    def words(self, c, text, x, y, size, weight=500, align=0.0, **kw):
        toks, tt = match_times(text, self.ed.words, self.at, self.until)
        return self.P.reveal_words(c, self.t + self.at, toks, tt, x, y, size * self.s, weight, align=align, **kw)

    def speaker(self, c, rect, radius=24):
        self.P.card_shadow(c, rect, radius * self.s)
        self.P.speaker(c, self.t + self.at, rect, radius * self.s)

    def image(self, path, height=None):
        return self.images.get(path, height)


def scene_file(base, scene):
    """The Python file and function of a custom scene. Only a file in the edit's own folder can be one."""
    mod, _, name = scene.partition(":")
    base = Path(base).resolve()
    file = (base / mod).resolve()
    if file.suffix != ".py" or not file.is_relative_to(base):
        die(f"A custom scene has to be a .py file in the edit's own folder: {mod}")
    if not file.is_file():
        die(f"No scene file at {file}.")
    return file, name or "scene"


def ask_before_running(ed, allowed):
    """An edit can name Python to run. Running it is the caller's decision, not the edit's."""
    files = sorted({scene_file(ed.base, L["scene"])[0] for L in ed.layers if L.get("kind") == "custom"})
    if files and not allowed:
        die("This edit runs Python from its own folder: " + ", ".join(map(str, files))
            + ". Read it, and if you trust it, add --run-scenes.")


def cutaway_state(P, c, t, L, ref):
    kind = L.get("kind", "title")
    ctx = Ctx(P, L, t)
    if kind == "custom":
        fn = P.custom.get(L["scene"])
        if fn is None:
            file, name = scene_file(P.ed.base, L["scene"])
            spec = importlib.util.spec_from_file_location(file.stem, file)
            m = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(m)
            fn = P.custom[L["scene"]] = getattr(m, name)
        fn(c, ctx.t, ctx)
    elif kind == "title":
        cut_title(P, c, t, L, ctx)
    elif kind == "list":
        cut_list(P, c, t, L, ctx)
    elif kind == "media":
        cut_media(P, c, t, L, ctx)
    else:
        die(f"Unknown cutaway kind {kind!r}: title, list, media or custom.")
    if L.get("speaker"):
        sp = L["speaker"]
        hh = P.ed.H * sp.get("h", 0.42)
        ww = hh * sp.get("aspect", 0.82)
        e = expo_out(ramp(t, L["at"] + sp.get("delay", 0.25), 0.5))
        r = skia.Rect.MakeXYWH(P.ed.W * sp.get("x", 0.78) - ww / 2,
                               P.ed.H * sp.get("y", 0.5) - hh / 2 + (1 - e) * 50 * P.ed.s, ww, hh)
        if e > 0:
            c.saveLayer(None, paint("#000000", min(1, e * 1.4)))
            ctx.speaker(c, r, sp.get("radius", 26))
            c.restore()


def cut_title(P, c, t, L, ctx):
    ed, s = P.ed, P.ed.s
    P.ground(c, t)
    size = L.get("size", 76) * s
    lines = L["text"].split("\n") if "\n" in L["text"] else [L["text"]]
    flat = " ".join(lines)
    toks, tt = match_times(flat, ed.words, L["at"], L["until"])
    lead = size * 1.15
    y0 = ed.H * L.get("y", 0.5) - lead * (len(lines) - 1) / 2 + ed.type.cap(size, 500) / 2
    accent = {norm(w) for w in L.get("accent", [])}
    k = 0
    for i, ln in enumerate(lines):
        n = len(ln.split())
        P.reveal_words(c, t, ln.split(), tt[k:k + n], ed.W / 2, y0 + lead * i, size, L.get("weight", 500),
                       align=0.5, shadow=0, line=accent)
        k += n
    if L.get("sub"):
        ss = L.get("sub_size", 36) * s
        P.text(c, L["sub"], ed.W / 2, y0 + lead * (len(lines) - 1) + ss * 2.2, ss, 400, color=ed.theme["dim"],
               alpha=expo_out(ramp(t, L["at"] + 0.4, 0.5)), align=0.5, shadow=0)


def marker(P, c, x, y, s, alpha, color=None):
    c.drawCircle(x, y, 7 * s, paint(color or P.ed.theme["ink"], alpha))


def cut_list(P, c, t, L, ctx):
    """Items that arrive on the word that names them: a label with a marker, optionally a picture."""
    ed, s = P.ed, P.ed.s
    P.ground(c, t)
    items = L.get("items", [])
    n = max(1, len(items))
    size = L.get("size", 46) * s
    row = L.get("layout", "row") == "row"
    has_img = any(it.get("image") for it in items)
    ih = ed.H * L.get("image_h", 0.36)
    if L.get("title"):
        P.reveal_words(c, t, *match_times(L["title"], ed.words, L["at"], L["until"]), ed.W * 0.08, ed.H * 0.16,
                       L.get("title_size", 56) * s, 500, shadow=0)
    for k, it in enumerate(items):
        at = it.get("at")
        if at is None:
            _, tt = match_times(it.get("say", it["text"]), ed.words, L["at"], L["until"])
            at = tt[0] if tt else L["at"] + 0.4 * k
        p = ramp(t, at - 0.05, 0.4)
        if p <= 0:
            continue
        e = expo_out(p)
        if row:
            lo, hi = 0.08, 0.92
            if L.get("speaker"):
                sp = L["speaker"]
                half = ed.H * sp.get("h", 0.42) * sp.get("aspect", 0.82) / 2 / ed.W
                if sp.get("x", 0.78) > 0.5:
                    hi = sp.get("x", 0.78) - half - 0.04
                else:
                    lo = sp.get("x", 0.22) + half + 0.04
            span = (hi - lo) / n
            cx = ed.W * (lo + span * (k + 0.5)) if "spacing" not in L else \
                ed.W * (0.5 + (k - (n - 1) / 2) * L["spacing"])
            cy = ed.H * L.get("y", 0.5)
        else:
            cx = ed.W * L.get("x", 0.3)
            cy = ed.H * (0.5 + (k - (n - 1) / 2) * L.get("spacing", 0.14))
        a = min(1, p * 1.6)
        dy = (1 - e) * 40 * s
        if it.get("image"):
            img = ed.images.get(it["image"])
            iw = ih * it.get("aspect", img.width() / img.height())
            r = skia.Rect.MakeXYWH(cx - iw / 2, cy - ih / 2 - size * 0.9 + dy, iw, ih)
            rad = 18 * s
            c.saveLayer(None, paint("#000000", a))
            P.card_shadow(c, r, rad)
            c.save()
            c.clipRRect(skia.RRect.MakeRectXY(r, rad, rad), True)
            c.drawImageRect(img, P.crop(img, iw / ih, [0.5, 0.5], 1.0 + 0.03 * e), r, ed.sampling, None)
            c.restore()
            c.restore()
            ly = r.bottom() + size * 1.5
        else:
            ly = cy + (0 if not has_img else ih / 2) + dy
        tw = ed.type.width(it["text"], size, 500)
        lx = (cx - tw / 2 + 12 * s) if row else cx + 28 * s
        marker(P, c, lx - 22 * s, ly - ed.type.cap(size, 500) / 2, s, a, ed.theme["accent"] if it.get("accent") else None)
        P.text(c, it["text"], lx, ly, size, 500, alpha=a, shadow=0, blur=(1 - e) * 6 * s)


def cut_media(P, c, t, L, ctx):
    ed, s = P.ed, P.ed.s
    path = ed.base / L["media"]
    p = ramp(t, L["at"], L["until"] - L["at"])
    if path.suffix.lower() in IMAGE_EXT or path.suffix.lower() == ".svg":
        img = ed.images.get(L["media"])
    else:
        fk = "_footage"
        if fk not in L:
            L[fk] = Footage(path, (ed.W * 2, ed.H * 2))
        img = L[fk].get(float(L.get("from", 0)) + (t - L["at"]))
    frame = L.get("frame", "full")
    zoom = 1 + L.get("push", 0.05) * ease_io(p)
    if frame == "full":
        r = skia.Rect(0, 0, ed.W, ed.H)
        c.drawImageRect(img, P.crop(img, ed.W / ed.H, L.get("focus", [0.5, 0.5]), zoom), r, ed.sampling, None)
    else:
        P.ground(c, t)
        e = expo_out(ramp(t, L["at"], 0.55))
        hh = ed.H * L.get("size", 0.72)
        ww = min(ed.W * 0.86, hh * img.width() / img.height())
        hh = ww * img.height() / img.width()
        sc = 0.92 + 0.08 * e
        r = skia.Rect.MakeXYWH(ed.W / 2 - ww * sc / 2, ed.H * L.get("y", 0.5) - hh * sc / 2 + (1 - e) * 40 * s,
                               ww * sc, hh * sc)
        rad = L.get("radius", 20) * s
        P.card_shadow(c, r, rad)
        c.save()
        c.clipRRect(skia.RRect.MakeRectXY(r, rad, rad), True)
        c.drawImageRect(img, P.crop(img, r.width() / r.height(), L.get("focus", [0.5, 0.5]), zoom), r,
                        ed.sampling, None)
        c.restore()
    if L.get("label"):
        size = L.get("label_size", 44) * s
        lx, ly = ed.W * 0.08 + 24 * s, ed.H * 0.12
        a = expo_out(ramp(t, L["at"] + 0.15, 0.35))
        marker(P, c, lx - 22 * s, ly - ed.type.cap(size, 500) / 2, s, a)
        P.text(c, L["label"], lx, ly, size, 500, alpha=a)


# ---------------------------------------------------------------- frame

OVERLAYS = {"name": draw_name, "words": draw_words, "chips": draw_chips, "counter": draw_counter,
            "logo": draw_logo, "image": draw_image}
STATES = {"end": end_state, "cutaway": cutaway_state, "freeze": freeze_state, "inset": inset_state}
PRIORITY = ["end", "cutaway", "freeze", "inset"]


def picture(P, c, t, ref):
    """Everything but the captions, with layer and shot choices made at time `ref`."""
    ed = P.ed
    state = None
    for kind in PRIORITY:
        hits = [L for L in ed.layers if L["type"] == kind and L["at"] <= ref < L["until"]]
        if hits:
            state = hits[-1]
            break
    if state is None:
        P.speaker(c, t, ref=ref)
    else:
        STATES[state["type"]](P, c, t, state, ref)
    if state is None or state["type"] in ("inset", "freeze") or state.get("overlays"):
        for L in ed.layers:
            if L["type"] in OVERLAYS and L["at"] <= ref < L["until"]:
                OVERLAYS[L["type"]](P, c, t, L)


def draw_captions(P, c, t):
    ed = P.ed
    if not ed.captions_allowed(t):
        return
    cfg = ed.captions
    size = cfg["size"] * ed.s
    for ph in ed.phrases:
        if ph["s"] <= t < ph["e"]:
            toks = [w["w"] for w in ph["words"]]
            if cfg.get("strip", True):
                toks = [re.sub(r"[.,;:!?…]+$", "", x) if not re.search(r"\d[.,]\d", x) else x for x in toks]
            out = expo_out(1 - ramp(t, ph["e"] - 0.12, 0.12))
            P.reveal_words(c, t, toks, [w["s"] for w in ph["words"]], ed.W / 2, ed.H * cfg["y"], size,
                           cfg["weight"], align=0.5, alpha=out, rise=0.18)
            break


def render_frame(P, surf, i):
    ed = P.ed
    t = i / ed.fps
    c = surf.getCanvas()
    c.clear(skia.Color4f(0, 0, 0, 1))
    trans = [T for T in ed.trans if abs(t - T["at"]) < T["dur"] / 2]
    if not trans:
        picture(P, c, t, t)
    else:
        T = trans[0]
        p = clamp((t - (T["at"] - T["dur"] / 2)) / T["dur"])
        a_ref, b_ref = T["at"] - 1e-4, T["at"] + 1e-4
        if T["type"] == "fade":
            picture(P, c, t, a_ref)
            c.saveLayer(None, paint("#000000", ease_io(p)))
            picture(P, c, t, b_ref)
            c.restore()
        elif T["type"] == "flash":
            picture(P, c, t, a_ref if p < 0.5 else b_ref)
            c.drawRect(skia.Rect(0, 0, ed.W, ed.H), paint("#FFFFFF", 0.85 * math.sin(math.pi * p)))
        else:  # whip
            e = ease_io(p)
            blur = 70 * ed.s * math.sin(math.pi * p)
            d = -1 if T.get("dir", "left") == "left" else 1
            for ref, off in ((a_ref, d * e * ed.W), (b_ref, d * (e - 1) * ed.W)):
                lp = skia.Paint(ImageFilter=skia.ImageFilters.Blur(blur, blur * 0.08)) if blur > 0.5 else None
                c.save()
                c.translate(off, 0)
                c.saveLayer(None, lp)
                picture(P, c, t, ref)
                c.restore()
                c.restore()
    if not trans or T["type"] != "whip":
        draw_captions(P, c, t)
    return surf


# ---------------------------------------------------------------- output

ENCODE = ["-vf", "scale=in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,setsar=1,"
          "setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709",
          "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]


def encode_range(edit_path, scale, start, stop, out, crf):
    ed = Edit(edit_path, scale)
    P = Painter(ed)
    info = skia.ImageInfo.Make(ed.W, ed.H, skia.kRGBA_8888_ColorType, skia.kPremul_AlphaType)
    surf = skia.Surface.MakeRaster(info)
    proc = subprocess.Popen(
        ["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba",
         "-video_size", f"{ed.W}x{ed.H}", "-framerate", f"{ed.fps}", "-i", "pipe:0", "-an", *ENCODE,
         "-c:v", "libx264", "-preset", "medium", "-crf", str(crf), "-g", str(int(ed.fps * 2)),
         "-movflags", "+faststart", str(out)], stdin=subprocess.PIPE)
    try:
        for i in range(start, stop):
            render_frame(P, surf, i)
            proc.stdin.write(surf.makeImageSnapshot().tobytes())
    finally:
        proc.stdin.close()
        code = proc.wait()
        for a in ed.angles.values():
            a["footage"].close()
    if code:
        die("The picture encoder failed.")


def render_picture(edit_path, scale, start, stop, out, workers, crf):
    total = stop - start
    workers = max(1, min(workers, total // 30 or 1))
    if workers == 1:
        encode_range(edit_path, scale, start, stop, out, crf)
        return
    with tempfile.TemporaryDirectory(dir=Path(out).parent) as tmp:
        bounds = [start + total * k // workers for k in range(workers + 1)]
        procs, parts = [], []
        for k in range(workers):
            part = Path(tmp) / f"part{k:02d}.mp4"
            parts.append(part)
            procs.append(subprocess.Popen([sys.executable, __file__, str(edit_path), "--_part",
                                           f"{bounds[k]}:{bounds[k + 1]}", "--out", str(part),
                                           "--scale", str(scale), "--crf", str(crf)]))
        bad = [p.wait() for p in procs]
        if any(bad):
            die("A render worker failed.")
        lst = Path(tmp) / "list.txt"
        lst.write_text("".join(f"file '{p}'\n" for p in parts), "utf8")
        subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst),
                        "-c", "copy", "-movflags", "+faststart", str(out)], check=True)


def loudnorm_args(src, lufs, tp):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(src), "-af",
                        f"loudnorm=I={lufs}:TP={tp}:LRA=11:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True)
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", r.stderr, re.S)
    if not m:
        return f"loudnorm=I={lufs}:TP={tp}:LRA=11"
    v = json.loads(m.group(0))
    return (f"loudnorm=I={lufs}:TP={tp}:LRA=11:measured_I={v['input_i']}:measured_TP={v['input_tp']}:"
            f"measured_LRA={v['input_lra']}:measured_thresh={v['input_thresh']}:offset={v['target_offset']}:linear=true")


def build_audio(ed, out_wav, t0=0.0, t1=None):
    """Voice from the cut, a ducked music bed, sound effects, normalised to the target loudness."""
    A = ed.E.get("audio", {})
    t1 = ed.duration if t1 is None else t1
    total = ed.duration
    inputs, parts, mix = [], [], []
    voice_src = A.get("voice")
    if voice_src:
        inputs += ["-i", str((ed.base / voice_src).resolve())]
        parts.append(f"[0:a]aresample=48000,aformat=channel_layouts=mono,apad=whole_dur={total}[vraw]")
    else:
        src = Path(ed.cut["source"])
        if not probe(src)["audio"]:
            die(f"{src} has no sound. Give edit.json an audio.voice file.")
        inputs += ["-i", str(src)]
        chunks = []
        for k, seg in enumerate(ed.segs):
            d = seg["out"] - seg["in"]
            f = min(0.012, d / 4)
            parts.append(f"[0:a]atrim=start={seg['in']}:end={seg['out']},asetpts=PTS-STARTPTS,aresample=48000,"
                         f"aformat=channel_layouts=mono,afade=t=in:d={f},afade=t=out:st={d - f:.6f}:d={f}[s{k}]")
            chunks.append(f"[s{k}]")
        parts.append("".join(chunks) + f"concat=n={len(chunks)}:v=0:a=1,apad=whole_dur={total}[vraw]")
    chain = A.get("voice_chain", "highpass=f=75,acompressor=threshold=-22dB:ratio=2.5:attack=6:release=140:makeup=2")
    parts.append(f"[vraw]{chain + ',' if chain else ''}pan=stereo|c0=c0|c1=c0,asplit=2[voice][key]")
    mix.append("[voice]")
    n = 1
    if A.get("music"):
        inputs += ["-stream_loop", "-1", "-i", str((ed.base / A["music"]).resolve())]
        db = A.get("music_db", -17)
        fo = A.get("music_fade", 1.6)
        start = A.get("music_from", 0)
        parts.append(f"[{n}:a]atrim=start={start}:duration={total},asetpts=PTS-STARTPTS,aresample=48000,"
                     f"aformat=channel_layouts=stereo,volume={db}dB,afade=t=in:d=0.4,"
                     f"afade=t=out:st={max(0, total - fo):.3f}:d={fo}[mus]")
        if A.get("duck", True):
            parts.append(f"[mus][key]sidechaincompress=threshold=0.02:ratio={A.get('duck_ratio', 6)}:attack=20:"
                         f"release=380:makeup=1[bed]")
            mix.append("[bed]")
        else:
            parts.append("[key]anullsink")
            mix.append("[mus]")
        n += 1
    else:
        parts.append("[key]anullsink")
    for k, fx in enumerate(A.get("sfx", [])):
        inputs += ["-i", str((ed.base / fx["file"]).resolve())]
        ms = int(round(float(fx["at"]) * 1000))
        parts.append(f"[{n}:a]aresample=48000,aformat=channel_layouts=stereo,volume={fx.get('db', -14)}dB,"
                     f"adelay={ms}|{ms}[fx{k}]")
        mix.append(f"[fx{k}]")
        n += 1
    parts.append("".join(mix) + f"amix=inputs={len(mix)}:normalize=0:dropout_transition=0,"
                 f"atrim=duration={total}[mix]")
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / "mix.wav"
        subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(parts),
                        "-map", "[mix]", "-c:a", "pcm_s24le", str(raw)], check=True)
        ln = loudnorm_args(raw, A.get("lufs", -14), A.get("true_peak", -1.0))
        subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-ss", f"{t0}", "-t", f"{t1 - t0}",
                        "-i", str(raw), "-af", ln + ",aresample=48000", "-c:a", "pcm_s24le", str(out_wav)], check=True)


def mux(picture_mp4, wav, out):
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(picture_mp4), "-i", str(wav),
                    "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k",
                    "-ar", "48000", "-shortest", "-movflags", "+faststart", str(out)], check=True)


# ---------------------------------------------------------------- plan

def plan(ed):
    print(f"{ed.W}x{ed.H} at {ed.fps:g} fps, {clock(ed.duration)} ({ed.frames} frames); "
          f"voice {clock(ed.cut['duration'])}, {60 * len(ed.words) / max(ed.cut['duration'], 0.1):.0f} words a minute")
    events = {0.0}
    rows = []
    for sh in ed.shots:
        events.add(round(sh["at"], 3))
        rows.append((sh["at"], sh["end"], "shot", f"{sh['angle']} zoom {sh.get('zoom', 1)}"
                     + (f" push {sh['push']}" if sh.get("push") else "")))
    for L in ed.layers:
        events.add(round(L["at"], 3))
        if L["type"] not in ("whip", "fade", "flash"):
            events.add(round(L["until"], 3))
        what = L.get("kind", "") + " " + str(L.get("text") or L.get("title") or L.get("label") or L.get("media")
                                               or L.get("scene") or L.get("to") or "")
        rows.append((L["at"], L["until"], L["type"], what.strip()[:60]))
    for a, b, kind, what in sorted(rows):
        print(f"  {clock(a)}–{clock(b)}  {kind:<8} {what}")
    ev = sorted(x for x in events if x < ed.duration) + [ed.duration]
    gaps = sorted(((b - a, a) for a, b in zip(ev, ev[1:])), reverse=True)
    cut_s = sum(L["until"] - L["at"] for L in ed.layers if L["type"] == "cutaway")
    print(f"\n  first change at {clock(ev[1] if len(ev) > 1 else ed.duration)}; "
          f"{len(ev) - 1} compositions, average {ed.duration / max(1, len(ev) - 1):.1f} s; "
          f"cutaways {100 * cut_s / ed.duration:.0f}% of the running time")
    warn = 0
    for g, a in gaps:
        if g > 4.0:
            print(f"  ! {g:.1f} s with no new composition from {clock(a)}: cut, punch in, or add a picture")
            warn += 1
    if ev[1] > 2.0 if len(ev) > 1 else True:
        print("  ! nothing changes in the first two seconds")
        warn += 1
    for L in ed.layers:
        if L["type"] == "words" and len(L["text"].split()) > 9:
            print(f"  ! words at {clock(L['at'])} has {len(L['text'].split())} words; keep one short phrase")
            warn += 1
    print("  ok" if not warn else "")


# ---------------------------------------------------------------- main

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("edit", help="edit.json")
    ap.add_argument("--out", help="the MP4 to write, or a folder for --stills")
    ap.add_argument("--plan", action="store_true", help="print the timeline and pace checks, render nothing")
    ap.add_argument("--stills", help="comma-separated times to save as PNG")
    ap.add_argument("--grid", action="store_true", help="draw a 10%% grid on stills, to read face positions")
    ap.add_argument("--from", dest="t0", type=float, default=0.0)
    ap.add_argument("--to", dest="t1", type=float)
    ap.add_argument("--scale", type=float, default=1.0, help="0.5 renders a half-size proof")
    ap.add_argument("--workers", type=int, default=max(1, min(6, (os.cpu_count() or 2) // 2)))
    ap.add_argument("--crf", type=int, default=16)
    ap.add_argument("--no-audio", action="store_true")
    ap.add_argument("--run-scenes", action="store_true",
                    help="run the Python files the edit names as custom scenes; read them first")
    ap.add_argument("--_part", help=argparse.SUPPRESS)
    a = ap.parse_args()
    need("ffmpeg")

    if a._part:
        s0, s1 = (int(x) for x in a._part.split(":"))
        encode_range(a.edit, a.scale, s0, s1, a.out, a.crf)
        return

    ed = Edit(a.edit, a.scale)
    if a.plan:
        plan(ed)
        return
    ask_before_running(ed, a.run_scenes)
    if a.stills:
        outdir = Path(a.out or "work/stills")
        outdir.mkdir(parents=True, exist_ok=True)
        P = Painter(ed)
        info = skia.ImageInfo.Make(ed.W, ed.H, skia.kRGBA_8888_ColorType, skia.kPremul_AlphaType)
        surf = skia.Surface.MakeRaster(info)
        for x in a.stills.split(","):
            t = float(x)
            render_frame(P, surf, int(round(t * ed.fps)))
            if a.grid:
                c = surf.getCanvas()
                gp = paint("#FF3B30", 0.8, StrokeWidth=1.5, Style=skia.Paint.kStroke_Style)
                for k in range(1, 10):
                    c.drawLine(ed.W * k / 10, 0, ed.W * k / 10, ed.H, gp)
                    c.drawLine(0, ed.H * k / 10, ed.W, ed.H * k / 10, gp)
                    ed.type.draw(c, f".{k}", ed.W * k / 10 + 4, 22, 18, 500, paint("#FF3B30"))
                    ed.type.draw(c, f".{k}", 4, ed.H * k / 10 - 4, 18, 500, paint("#FF3B30"))
            f = outdir / f"still-{t:07.2f}.png"
            surf.makeImageSnapshot().save(str(f))
            print(f)
        return
    if not a.out:
        die("Pass --out film.mp4.")
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    start = int(round(a.t0 * ed.fps))
    stop = int(round((a.t1 if a.t1 is not None else ed.duration) * ed.fps))
    stop = min(stop, ed.frames)
    for ang in ed.angles.values():
        ang["footage"].close()
    with tempfile.TemporaryDirectory(dir=out.parent) as tmp:
        pic = Path(tmp) / "picture.mp4"
        render_picture(Path(a.edit).resolve(), a.scale, start, stop, pic, a.workers, a.crf)
        if a.no_audio:
            shutil.move(str(pic), out)
        else:
            wav = Path(tmp) / "mix.wav"
            build_audio(ed, wav, start / ed.fps, stop / ed.fps)
            mux(pic, wav, out)
    print(f"-> {out}  ({clock((stop - start) / ed.fps)})")


if __name__ == "__main__":
    main()
