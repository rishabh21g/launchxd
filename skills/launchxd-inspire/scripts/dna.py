#!/usr/bin/env python3
"""Measure the style of a reference post: format, pace, colour, layout, motion and sound.

    python dna.py refs/x-1234/ --out study/x-1234
    python dna.py refs/yt-abc/abc.mp4 --out study/yt-abc --colors 10
    python dna.py refs/ig-xyz/ --out study/ig-xyz          # pictures only: each slide is a shot
    python dna.py refs/x-1234/ --item 2 --out study/x-1234-2  # the second movie of a post

Writes into --out:
  dna.json         every measurement (style.py and match.py read it)
  DNA.md           the measurements as a page
  sheet.jpg        the middle frame of every shot, numbered, with its start time
  opening.jpg      the first three seconds every quarter second: the hook
  palette.png      the palette with its roles (ground, ink, accent) and shares
  colorscript.png  each shot's colours in order, as wide as the shot lasts
  layout.png       where the detail sits across the whole film (bright = busy)
  shots/NN.jpg     the middle frame of every shot, 720 px on the long side
  transcript.txt   the captions grab.py saved, when there were any

Needs Python 3.10+, NumPy and FFmpeg. The numbers tell you where to look. They don't replace
watching the post with sound and then muted.
"""

import argparse
import json
import re
import subprocess as sp
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import insplib as L  # noqa: E402

SPARK = "▁▂▃▄▅▆▇█"


# ---- picture -------------------------------------------------------------------------------

def load(path, fps, long_side=192, cap=2400):
    """Frames for analysis, their times and the probe."""
    info = L.probe(path)
    size = L.fit(info["width"], info["height"], long_side)
    if info["still"]:
        return np.stack([L.frame_at(path, 0, size)]), np.array([0.0]), info, 0.0
    rate = min(fps, info["fps"] or fps)
    if info["duration"] * rate > cap:
        rate = max(2.0, cap / info["duration"])
    frames = list(L.decode(path, size, fps=round(rate, 3)))
    if not frames:
        raise SystemExit(f"No frames decoded from {path}")
    return np.stack(frames), np.arange(len(frames)) / rate, info, rate


def _luma(arr):
    return arr[..., :3].astype(np.float32) @ np.array([0.299, 0.587, 0.114], np.float32)


def _hist(frame):
    idx = (frame[..., 0] >> 6).astype(int) * 16 + (frame[..., 1] >> 6) * 4 + (frame[..., 2] >> 6)
    h = np.bincount(idx.ravel(), minlength=64).astype(np.float64)
    return h / h.sum()


def _change(ya, yb, ha, hb):
    mad = float(np.abs(ya - yb).mean() / 255)
    hd = float(0.5 * np.abs(ha - hb).sum())
    return max(hd, 2.5 * mad), mad


def changes(arr, rate):
    """Hard changes of picture (cuts, and graphic changes as big as a cut) and flashes."""
    n = len(arr)
    if n < 3:
        return [], [], np.zeros(n)
    Y = _luma(arr)[:, ::2, ::2]
    H = np.stack([_hist(f) for f in arr])
    s = np.zeros(n)
    mad = np.zeros(n)
    for i in range(1, n):
        s[i], mad[i] = _change(Y[i], Y[i - 1], H[i], H[i - 1])
    win = max(2, int(round(rate)))
    cand = []
    for i in range(1, n):
        lo, hi = max(1, i - win), min(n, i + win + 1)
        local = np.median(np.concatenate([s[lo:i], s[i + 1:hi]])) if hi - lo > 1 else 0.0
        if s[i] > 0.22 and s[i] > 2.5 * local + 0.04:
            cand.append(i)
    cuts, flashes = [], []
    i = 0
    while i < len(cand):
        c = cand[i]
        nxt = cand[i + 1] if i + 1 < len(cand) else None
        if nxt == c + 1 and c + 1 < n:
            back, _ = _change(Y[c + 1], Y[c - 1], H[c + 1], H[c - 1])
            if back < 0.5 * min(s[c], s[c + 1]):
                flashes.append(c)
                i += 2
                continue
            cuts.append(c if s[c] >= s[c + 1] else c + 1)
            i += 2
            continue
        cuts.append(c)
        i += 1
    return cuts, flashes, mad


def motion_class(m):
    return "hold" if m < 0.006 else "drift" if m < 0.025 else "moving"


def shots_of(cuts, times, mad, rate, duration):
    half = 0.5 / rate if rate else 0
    edges = [0.0] + [max(0.0, float(times[c]) - half) for c in cuts] + [duration]
    idx = [0] + list(cuts) + [len(times)]
    out = []
    for k in range(len(edges) - 1):
        a, b = idx[k], idx[k + 1]
        inner = mad[a + 1:b] if b - a > 1 else mad[a:b]
        m = float(inner.mean()) if len(inner) else 0.0
        out.append({"n": k + 1, "start": round(edges[k], 3), "length": round(edges[k + 1] - edges[k], 3),
                    "motion": round(m, 4), "kind": motion_class(m), "frames": [int(a), int(b)]})
    return out


def pace(shots, cuts, times, rate, duration):
    lengths = np.array([s["length"] for s in shots])
    bins = max(1, int(np.ceil(duration / 2)))
    curve = np.zeros(bins, int)
    for c in cuts:
        curve[min(bins - 1, int(times[c] // 2))] += 1
    holds = [s for s in shots if s["kind"] == "hold"]
    return {
        "shots": len(shots),
        "median_shot": round(float(np.median(lengths)), 2),
        "mean_shot": round(float(lengths.mean()), 2),
        "p10_shot": round(float(np.percentile(lengths, 10)), 2),
        "p90_shot": round(float(np.percentile(lengths, 90)), 2),
        "shortest": round(float(lengths.min()), 2),
        "longest": round(float(lengths.max()), 2),
        "first_change": round(shots[1]["start"], 2) if len(shots) > 1 else None,
        "changes_per_10s": round(10 * len(cuts) / duration, 2) if duration else 0,
        "longest_hold": round(max((s["length"] for s in holds), default=0.0), 2),
        "curve_2s": curve.tolist(),
        "moving_share": round(sum(s["length"] for s in shots if s["kind"] == "moving") / duration, 3)
        if duration else 0,
        "resolution_s": round(1 / rate, 3) if rate else None,
    }


# ---- colour --------------------------------------------------------------------------------

def palette(arr, k=8):
    """Global palette in Lab with roles, plus small saturated accents k-means would swallow."""
    step = max(1, len(arr) // 120)
    sample = arr[::step]
    n, h, w, _ = sample.shape
    px = sample.reshape(-1, 3)
    rng = np.random.default_rng(11)
    pick = rng.choice(len(px), size=min(len(px), 60000), replace=False)
    lab = L.srgb_to_lab(px[pick] / 255)
    centres, labels = L.kmeans(lab, k)
    shares = np.bincount(labels, minlength=len(centres)) / len(labels)
    centres, shares = _merge(centres, shares, 4.0)

    # backgrounds live at the edges of the frame
    bw, bh = max(1, w // 12), max(1, h // 12)
    border = np.concatenate([sample[:, :bh].reshape(-1, 3), sample[:, -bh:].reshape(-1, 3),
                             sample[:, :, :bw].reshape(-1, 3), sample[:, :, -bw:].reshape(-1, 3)])
    border = border[rng.choice(len(border), size=min(len(border), 30000), replace=False)]
    blab = L.srgb_to_lab(border / 255)
    bnear = ((blab[:, None, :] - centres[None]) ** 2).sum(-1).argmin(1)
    bshare = np.bincount(bnear, minlength=len(centres)) / len(bnear)

    chroma = np.hypot(lab[:, 1], lab[:, 2])
    accents = []
    hi = lab[chroma > 35]
    if len(hi) > 0.002 * len(lab):
        ac, al = L.kmeans(hi, min(4, len(hi)))
        ash = np.bincount(al, minlength=len(ac)) / len(lab)
        ac, ash = _merge(ac, ash, 8.0)
        accents = [(c, s) for c, s in zip(ac, ash) if s >= 0.001]

    colours = [{"lab": c, "share": float(s), "edge": float(b)} for c, s, b in zip(centres, shares, bshare)]
    colours.sort(key=lambda c: -c["share"])
    ground = max(colours, key=lambda c: c["edge"] + 0.25 * c["share"])

    def chroma_of(c):
        return float(np.hypot(c[1], c[2]))

    # ink is a near-neutral that contrasts with the ground; a saturated colour is an accent instead
    others = [c for c in colours if c is not ground and c["share"] >= 0.005 and chroma_of(c["lab"]) < 25]
    ink = max(others, key=lambda c: abs(c["lab"][0] - ground["lab"][0]) - 0.5 * chroma_of(c["lab"]),
              default=None)
    derived = []
    if ink is None or abs(ink["lab"][0] - ground["lab"][0]) < 30:
        ink = {"lab": L.srgb_to_lab(np.array([1.0, 1, 1]) if ground["lab"][0] < 55 else np.zeros(3)),
               "share": 0.0, "edge": 0.0}
        derived.append("ink")

    pool = [{"lab": c, "share": float(s)} for c, s in accents]
    pool += [c for c in colours if chroma_of(c["lab"]) >= 25]
    pool = [c for c in pool if L.delta_e(c["lab"], ground["lab"]) > 10 and L.delta_e(c["lab"], ink["lab"]) > 10]
    pool.sort(key=lambda c: -chroma_of(c["lab"]) * np.sqrt(max(c["share"], 1e-4)))
    accent = pool[0] if pool else None
    accent2 = next((c for c in pool[1:] if L.delta_e(c["lab"], accent["lab"]) > 15
                    and c["share"] >= 0.25 * accent["share"]), None) if accent else None

    def hx(c):
        return L.hex_of(L.lab_to_srgb(c["lab"]))

    dim_lab = ground["lab"] + 0.55 * (ink["lab"] - ground["lab"])
    derived.append("dim")
    roles = {"ground": hx(ground), "ink": hx(ink), "dim": L.hex_of(L.lab_to_srgb(dim_lab))}
    if accent:
        roles["accent"] = hx(accent)
    if accent2:
        roles["accent2"] = hx(accent2)
    swatches = [{"hex": hx(c), "share": round(c["share"], 4), "edge": round(c.get("edge", 0), 4),
                 "chroma": round(chroma_of(c["lab"]), 1), "L": round(float(c["lab"][0]), 1)}
                for c in colours]
    accent_list = [{"hex": L.hex_of(L.lab_to_srgb(c)), "share": round(float(s), 4)} for c, s in accents]
    Lall = lab[:, 0]
    look = {
        "mode": "dark" if ground["lab"][0] < 35 else "light" if ground["lab"][0] > 75 else "mid",
        "brightness": round(float(Lall.mean()), 1),
        "contrast": round(float(np.percentile(Lall, 95) - np.percentile(Lall, 5)), 1),
        "colourfulness": round(float(chroma.mean()), 1),
        "warmth": round(float(lab[:, 2].mean()), 1),
        "saturated_share": round(float((chroma > 35).mean()), 4),
    }
    return {"roles": roles, "derived": derived, "swatches": swatches, "accents": accent_list, "look": look,
            "_centres": centres}


def _merge(centres, shares, limit):
    centres = [np.array(c, np.float64) for c in centres]
    shares = [float(s) for s in shares]
    merged = True
    while merged and len(centres) > 1:
        merged = False
        for i in range(len(centres)):
            for j in range(i + 1, len(centres)):
                if L.delta_e(centres[i], centres[j]) < limit:
                    t = shares[i] + shares[j]
                    if t > 0:
                        centres[i] = (centres[i] * shares[i] + centres[j] * shares[j]) / t
                    shares[i] = t
                    del centres[j], shares[j]
                    merged = True
                    break
            if merged:
                break
    order = np.argsort(shares)[::-1]
    return np.array([centres[i] for i in order]), np.array([shares[i] for i in order])


def colour_script(arr, shots, centres):
    out = []
    for s in shots:
        a, b = s["frames"]
        fr = arr[a:max(a + 1, b)][:: max(1, (b - a) // 6)]
        lab = L.srgb_to_lab(fr.reshape(-1, 3)[::7] / 255)
        near = ((lab[:, None, :] - centres[None]) ** 2).sum(-1).argmin(1)
        share = np.bincount(near, minlength=len(centres)) / len(near)
        top = np.argsort(share)[::-1][:3]
        s["colours"] = [{"hex": L.hex_of(L.lab_to_srgb(centres[t])), "share": round(float(share[t]), 3)}
                        for t in top if share[t] > 0.02]
        out.append(s["colours"])
    return out


# ---- layout --------------------------------------------------------------------------------

def layout(arr):
    step = max(1, len(arr) // 200)
    Y = _luma(arr[::step])
    gx = np.abs(np.diff(Y, axis=2))[:, :-1, :]
    gy = np.abs(np.diff(Y, axis=1))[:, :, :-1]
    g = gx + gy
    heat = g.mean(0)
    n, h, w = g.shape
    bh, bw = max(1, h // 12), max(1, w // 12)
    cells = g[:, :h // bh * bh, :w // bw * bw].reshape(n, h // bh, bh, w // bw, bw).mean((2, 4))
    empty = float((cells < 4.0).mean())
    tot = heat.sum() or 1.0
    ys, xs = np.mgrid[0:h, 0:w]
    cx, cy = float((heat * xs).sum() / tot / w), float((heat * ys).sum() / tot / h)

    def bounds(profile):
        c = np.cumsum(profile) / (profile.sum() or 1)
        return float(np.searchsorted(c, 0.04) / len(profile)), float(1 - np.searchsorted(c, 0.96) / len(profile))

    left, right = bounds(heat.mean(0))
    top, bottom = bounds(heat.mean(1))
    thirds = heat[:h // 3 * 3, :w // 3 * 3].reshape(3, h // 3, 3, w // 3).sum((1, 3))
    thirds = (thirds / (thirds.sum() or 1)).round(3)
    return {"empty_share": round(empty, 3), "centre": [round(cx, 3), round(cy, 3)],
            "margins": {"left": round(left, 3), "right": round(right, 3), "top": round(top, 3),
                        "bottom": round(bottom, 3)},
            "thirds": thirds.tolist()}, heat


# ---- sound ---------------------------------------------------------------------------------

def loudness(path):
    run = sp.run(["ffmpeg", "-nostats", "-hide_banner", "-nostdin", "-i", str(path), "-vn",
                  "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True)
    text = run.stderr
    tail = text[text.rfind("Summary:"):] if "Summary:" in text else text

    def grab(pat):
        m = re.search(pat, tail)
        return float(m.group(1)) if m else None

    return {"lufs": grab(r"I:\s+(-?[\d.]+) LUFS"), "lra": grab(r"LRA:\s+(-?[\d.]+) LU"),
            "true_peak": grab(r"Peak:\s+(-?[\d.]+) dBFS")}


def audio(path, sr=22050):
    raw = sp.run(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-vn", "-ac", "1", "-ar", str(sr),
                  "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def rhythm(x, sr=22050, hop=256, n=1024):
    """Onset times, a tempo estimate and the loudness curve of a mono signal."""
    if len(x) < sr:
        return None
    frames = 1 + (len(x) - n) // hop
    win = np.hanning(n)
    flux = np.zeros(frames)
    prev = None
    top = 1e-9
    for a in range(0, frames, 2048):  # first pass: the loudest bin, so quiet noise stays near zero
        idx = np.arange(a, min(frames, a + 2048))[:, None] * hop + np.arange(n)[None]
        top = max(top, float(np.abs(np.fft.rfft(x[idx] * win, axis=1)).max()))
    for a in range(0, frames, 2048):
        idx = np.arange(a, min(frames, a + 2048))[:, None] * hop + np.arange(n)[None]
        mag = np.log1p(100 * np.abs(np.fft.rfft(x[idx] * win, axis=1)) / top)
        if prev is not None:
            mag_prev = np.vstack([prev[None], mag[:-1]])
        else:
            mag_prev = np.vstack([mag[:1], mag[:-1]])
        flux[a:a + len(mag)] = np.maximum(0, mag - mag_prev).sum(1)
        prev = mag[-1]
    fr = sr / hop
    k = max(1, int(fr * 0.5))
    smooth = np.convolve(flux, np.ones(k) / k, mode="same")
    env = np.maximum(0, flux - smooth)  # a steady tone stays under ~3; a drum hit reaches tens
    # tempo: autocorrelation between 60 and 200 BPM with a gentle preference near 120
    ac = np.correlate(env - env.mean(), env - env.mean(), mode="full")[len(env) - 1:]
    lags = np.arange(int(fr * 60 / 200), int(fr * 60 / 60) + 1)
    lags = lags[lags < len(ac)]
    bpm, conf = None, 0.0
    if len(lags):
        bpms = 60 * fr / lags
        score = ac[lags] * np.exp(-0.5 * (np.log2(bpms / 120) / 0.9) ** 2)
        best = int(np.argmax(score))
        conf = round(float(ac[lags][best] / (np.median(np.abs(ac[lags])) or 1)), 2)
        bpm = round(float(bpms[best]), 1) if conf >= 1.5 and env.max() > 6.0 else None
    # onsets: local peaks well above the running level, at least 100 ms apart
    thr = max(env.mean() + 1.5 * env.std(), 6.0)
    onsets, last = [], -1e9
    for i in range(1, len(env) - 1):
        if env[i] > thr and env[i] >= env[i - 1] and env[i] >= env[i + 1] and i - last > 0.1 * fr:
            onsets.append(round((i * hop + 0.75 * n) / sr, 3))  # when the attack fills the window
            last = i
    blk = int(sr * 0.5)
    rms = [float(np.sqrt(np.mean(x[i:i + blk] ** 2)) + 1e-9) for i in range(0, len(x) - blk + 1, blk)]
    db = [round(20 * np.log10(r), 1) for r in rms]
    return {"bpm": bpm, "tempo_confidence": conf, "onsets": onsets, "rms_db_halfsec": db,
            "quiet_share": round(float(np.mean(np.array(db) < -45)), 3) if db else 0.0}


# ---- captions ------------------------------------------------------------------------------

def read_vtt(path):
    text, lines_out, last = Path(path).read_text("utf-8", "replace"), [], None
    start = end = None
    for line in text.splitlines():
        m = re.match(r"(\d+:)?(\d+):(\d+)[.,](\d+)\s+-->\s+(\d+:)?(\d+):(\d+)[.,](\d+)", line)
        if m:
            g = m.groups()
            a = int((g[0] or "0:")[:-1]) * 3600 + int(g[1]) * 60 + int(g[2]) + int(g[3]) / 1000
            b = int((g[4] or "0:")[:-1]) * 3600 + int(g[5]) * 60 + int(g[6]) + int(g[7]) / 1000
            start = a if start is None else start
            end = b
            continue
        clean = re.sub(r"<[^>]+>", "", line).strip()
        if not clean or clean.startswith(("WEBVTT", "Kind:", "Language:", "NOTE")) or clean.isdigit():
            continue
        if clean != last:
            lines_out.append(clean)
            last = clean
    words = " ".join(lines_out).split()
    span = (end - start) if start is not None and end else 0
    return {"text": " ".join(lines_out), "words": len(words),
            "wpm": round(len(words) / span * 60) if span > 5 else None, "first_word": start}


# ---- pictures for the agent to look at -----------------------------------------------------

def sheets(path, info, shots, out, cap=120):
    W, H = info["width"], info["height"]
    big = L.fit(W, H, 720)
    tile = L.fit(W, H, 240 if W >= H else 200)
    (out / "shots").mkdir(parents=True, exist_ok=True)
    tiles = []
    chosen = shots if len(shots) <= cap else [shots[int(i)] for i in np.linspace(0, len(shots) - 1, cap)]
    for s in chosen:
        t = 0.0 if info["still"] else s["start"] + s["length"] / 2
        img = L.frame_at(path, t, big) if not s.get("file") else L.frame_at(s["file"], 0, big)
        L.write_image(img, out / "shots" / f"{s['n']:02d}.jpg")
        small = L.resize(img, *tile).copy()
        label = f"{s['n']} {s['start']:.1f}S" if not info["still"] else f"{s['n']}"
        L.stamp(small, label, 3, 3)
        tiles.append(small)
    cols = 6 if W >= H else 8
    L.write_image(L.grid(tiles, min(cols, len(tiles))), out / "sheet.jpg")
    if not info["still"]:
        size = L.fit(W, H, 200)
        frames = list(L.decode(path, size, fps=4, end=min(3.0, info["duration"])))
        for i, f in enumerate(frames):
            f = f.copy()
            L.stamp(f, f"{i * 0.25:.2f}S", 2, 2)
            frames[i] = f
        if frames:
            L.write_image(L.grid(frames, 6 if W >= H else 12), out / "opening.jpg")


def palette_image(pal, path):
    rows = [("GROUND", pal["roles"]["ground"]), ("INK", pal["roles"]["ink"]), ("DIM", pal["roles"]["dim"])]
    for key in ("accent", "accent2"):
        if key in pal["roles"]:
            rows.append((key.upper(), pal["roles"][key]))
    sw = 120
    img = np.zeros((sw + 60, sw * (len(rows) + len(pal["swatches"])) + 20, 3), np.uint8) + 18
    x = 0
    for name, hx in rows:
        img[0:sw, x:x + sw] = (L.rgb_of(hx) * 255).astype(np.uint8)
        L.stamp(img, hx, x + 4, sw + 6, 2)
        L.stamp(img, name, x + 4, 4, 2)
        x += sw
    x += 20
    for s in pal["swatches"]:
        h = max(4, int(sw * min(1.0, s["share"] * 3)))
        img[sw - h:sw, x:x + sw - 4] = (L.rgb_of(s["hex"]) * 255).astype(np.uint8)
        L.stamp(img, s["hex"], x + 2, sw + 6, 2)
        L.stamp(img, f"{round(s['share'] * 100)}%", x + 2, sw + 30, 2)
        x += sw
    L.write_image(img, path)


def colour_script_image(shots, duration, path, width=1200, height=90):
    img = np.zeros((height, width, 3), np.uint8) + 18
    total = duration or len(shots)
    x = 0.0
    for s in shots:
        span = (s["length"] if duration else 1) / total * width
        x0, x1 = int(round(x)), max(int(round(x)) + 2, int(round(x + span)))
        y = 0
        cols = s.get("colours") or []
        tot = sum(c["share"] for c in cols) or 1
        for c in cols:
            hh = int(round(c["share"] / tot * height))
            img[y:y + hh, x0:min(width, x1 - 1)] = (L.rgb_of(c["hex"]) * 255).astype(np.uint8)
            y += hh
        x += span
    L.write_image(img, path)


def layout_image(heat, path, width=480):
    h, w = heat.shape
    v = np.clip(heat / (np.percentile(heat, 99) or 1), 0, 1) ** 0.6
    img = (np.stack([v, v, v], -1) * 255).astype(np.uint8)
    scale = max(1, width // w)
    img = np.kron(img, np.ones((scale, scale, 1), np.uint8))
    for f in (1 / 3, 2 / 3):  # thirds
        img[int(img.shape[0] * f), :] = (255, 91, 46)
        img[:, int(img.shape[1] * f)] = (255, 91, 46)
    L.write_image(img, path)


# ---- the whole study -----------------------------------------------------------------------

def study(path, fps=12.0, colors=8, slides=None):
    """Measure one movie, or a list of pictures read as slides. Returns (dna, arrays)."""
    if slides:
        info0 = L.probe(slides[0])
        size = L.fit(info0["width"], info0["height"], 192)
        arr = np.stack([L.frame_at(p, 0, size) for p in slides])
        info = dict(info0, still=True, slides=len(slides), path=str(Path(slides[0]).parent))
        times, rate, duration = np.arange(len(arr), dtype=float), 0.0, 0.0
        cuts, flashes, mad = list(range(1, len(arr))), [], np.zeros(len(arr))
        shots = [{"n": i + 1, "start": 0.0, "length": 0.0, "motion": 0.0, "kind": "slide", "frames": [i, i + 1],
                  "file": str(p)} for i, p in enumerate(slides)]
    else:
        arr, times, info, rate = load(path, fps)
        duration = info["duration"]
        if info["still"]:
            cuts, flashes, mad = [], [], np.zeros(1)
            shots = [{"n": 1, "start": 0.0, "length": 0.0, "motion": 0.0, "kind": "still", "frames": [0, 1]}]
        else:
            cuts, flashes, mad = changes(arr, rate)
            shots = shots_of(cuts, times, mad, rate, duration)
    pal = palette(arr, colors)
    colour_script(arr, shots, pal["_centres"])
    lay, heat = layout(arr)
    fmt = {"width": info["width"], "height": info["height"], "aspect": L.aspect(info["width"], info["height"]),
           "fps": info["fps"], "duration": duration, "audio": info["audio"],
           "kind": "slides" if slides else "still" if info["still"] else "movie"}
    if slides:
        fmt["slides"] = len(slides)
    dna = {"file": str(path), "format": fmt, "palette": {k: v for k, v in pal.items() if not k.startswith("_")},
           "layout": lay, "shots": [{k: v for k, v in s.items() if k not in ("frames", "file")} for s in shots]}
    if not slides and not info["still"]:
        dna["pace"] = pace(shots, cuts, times, rate, duration)
        dna["pace"]["flashes"] = [round(float(times[f]), 2) for f in flashes]
    return dna, {"arr": arr, "times": times, "rate": rate, "heat": heat, "shots": shots, "info": info,
                 "cuts": cuts}


def add_sound(dna, path, cuts_at, rate):
    snd = loudness(path)
    r = rhythm(audio(path))
    if r:
        snd.update(r)
        tol = (0.5 / rate if rate else 0.05) + 0.05
        on = np.array(r["onsets"]) if r["onsets"] else np.array([1e9])
        hits = sum(1 for t in cuts_at if np.min(np.abs(on - t)) <= tol)
        snd["cuts_on_onset"] = round(hits / len(cuts_at), 2) if cuts_at else None
        snd["onsets_per_10s"] = round(10 * len(r["onsets"]) / max(dna["format"]["duration"], 1e-6), 1)
        snd["onsets"] = r["onsets"][:400]
    dna["sound"] = snd


def page(dna, source=None, transcript=None):
    f, pal, lay = dna["format"], dna["palette"], dna["layout"]
    out = ["# Style DNA", ""]
    if source:
        who = source.get("author") or "unknown"
        out += [f"Source: {source.get('url', '')} · {source.get('platform', '')} · {who}", ""]
    out += ["Measured by `dna.py`. Look at `sheet.jpg`, `opening.jpg` and `palette.png` beside this page, then "
            "watch the post at speed with sound and once muted. Write what you read by eye in `STYLE.md`.", "",
            "## Format", "", "| | |", "| --- | --- |",
            f"| Frame | {f['width']}×{f['height']} ({f['aspect']}) |"]
    if f["kind"] == "movie":
        out += [f"| Rate | {f['fps']} fps |", f"| Length | {f['duration']:.2f} s |", f"| Sound | {'yes' if f['audio'] else 'none'} |"]
    elif f["kind"] == "slides":
        out += [f"| Slides | {f['slides']} |"]
    p = dna.get("pace")
    if p:
        curve = p["curve_2s"]
        top = max(curve) or 1
        spark = "".join(SPARK[min(7, int(c / top * 7))] for c in curve)
        out += ["", "## Pace", "", "| | |", "| --- | --- |",
                f"| Shots | {p['shots']} (median {p['median_shot']} s, mean {p['mean_shot']} s) |",
                f"| Range | {p['shortest']}–{p['longest']} s (p10 {p['p10_shot']}, p90 {p['p90_shot']}) |",
                f"| First change | {p['first_change'] if p['first_change'] is not None else 'none (one shot)'}{' s' if p['first_change'] is not None else ''} |",
                f"| Changes per 10 s | {p['changes_per_10s']} |",
                f"| Longest still hold | {p['longest_hold']} s |",
                f"| Time in motion | {round(p['moving_share'] * 100)}% |",
                f"| Cuts per 2 s | `{spark}` |"]
        if p["flashes"]:
            out.append(f"| Flash frames | {', '.join(str(t) for t in p['flashes'])} s |")
        out += ["", f"Times are good to about {p['resolution_s']} s. Dissolves and long wipes count as motion, "
                "not cuts. Check them in the sheet."]
    out += ["", "## Colour", "", f"Mode **{pal['look']['mode']}**, brightness {pal['look']['brightness']}, "
            f"contrast {pal['look']['contrast']}, colourfulness {pal['look']['colourfulness']}, "
            f"warmth {pal['look']['warmth']} (b*; positive is warm).", "",
            "| Role | Colour | Note |", "| --- | --- | --- |"]
    for role, hx in pal["roles"].items():
        note = "derived" if role in pal["derived"] else ""
        out.append(f"| {role} | `{hx}` | {note} |")
    out += ["", "All clusters by share: " + ", ".join(f"`{s['hex']}` {round(s['share'] * 100)}%" for s in pal["swatches"])]
    if pal["accents"]:
        out.append("Saturated accents: " + ", ".join(f"`{a['hex']}` {a['share'] * 100:.1f}%" for a in pal["accents"]))
    m = lay["margins"]
    out += ["", "## Layout", "",
            f"Empty space {round(lay['empty_share'] * 100)}% of the frame. Detail centres at "
            f"x {lay['centre'][0]}, y {lay['centre'][1]}. Content margins: left {round(m['left'] * 100)}%, "
            f"right {round(m['right'] * 100)}%, top {round(m['top'] * 100)}%, bottom {round(m['bottom'] * 100)}%.",
            "", "Detail by thirds (rows top to bottom):", ""]
    out += ["    " + "  ".join(f"{v:.2f}" for v in row) for row in lay["thirds"]]
    s = dna.get("sound")
    if s:
        out += ["", "## Sound", "", "| | |", "| --- | --- |",
                f"| Loudness | {s.get('lufs')} LUFS, true peak {s.get('true_peak')} dBTP, range {s.get('lra')} LU |"]
        if s.get("bpm"):
            out += [f"| Tempo | about {s['bpm']} BPM (confidence {s['tempo_confidence']}; check by ear, "
                    "it may be half or double) |",
                    f"| Onsets per 10 s | {s.get('onsets_per_10s')} |",
                    f"| Cuts on an onset | {s.get('cuts_on_onset')} |",
                    f"| Quiet | {round(s.get('quiet_share', 0) * 100)}% of half-seconds under −45 dBFS |"]
    if transcript:
        out += ["", "## Words", "", f"{transcript['words']} words"
                + (f", about {transcript['wpm']} a minute" if transcript.get("wpm") else "")
                + (f", first at {transcript['first_word']:.1f} s" if transcript.get("first_word") is not None else "")
                + ". Full text in `transcript.txt`."]
    if f["kind"] == "movie":
        out += ["", "## Shots", "", "| # | Start | Length | Motion | Colours |", "| --- | --- | --- | --- | --- |"]
        for sh in dna["shots"]:
            cols = " ".join(f"`{c['hex']}`" for c in sh.get("colours", []))
            out.append(f"| {sh['n']} | {sh['start']:.2f} | {sh['length']:.2f} | {sh['kind']} | {cols} |")
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", type=Path, help="A movie, a picture or a folder made by grab.py")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--item", type=int, default=1, help="Which movie of a post with several (1-based)")
    ap.add_argument("--fps", type=float, default=12.0, help="Analysis rate (default 12)")
    ap.add_argument("--colors", type=int, default=8, help="Palette clusters before merging (default 8)")
    ap.add_argument("--subs", type=Path, help="A .vtt to read as the words (found beside the media otherwise)")
    ap.add_argument("--no-pictures", action="store_true", help="Measurements only")
    a = ap.parse_args()

    src, slides, source, folder = a.source, None, None, None
    if src.is_dir():
        folder = src
        media = L.media_in(src)
        movies = [p for p in media if p.suffix.lower() in L.VIDEO]
        pics = [p for p in media if p.suffix.lower() in L.IMAGE]
        if movies:
            if a.item > len(movies):
                raise SystemExit(f"{src} has {len(movies)} movie(s).")
            path = movies[a.item - 1]
            if len(movies) > 1:
                print(f"{len(movies)} movies in this post; reading #{a.item}: {path.name}. Use --item for the others.")
        elif len(pics) > 1:
            path, slides = src, pics
        elif pics:
            path = pics[0]
        else:
            raise SystemExit(f"No movie or picture in {src}. Run grab.py first.")
        sj = src / "source.json"
        source = json.loads(sj.read_text("utf-8")) if sj.exists() else None
    else:
        path = src
        folder = src.parent
        sj = folder / "source.json"
        source = json.loads(sj.read_text("utf-8")) if sj.exists() else None

    out = a.out
    out.mkdir(parents=True, exist_ok=True)
    (out / ".gitignore").write_text("# frames and words of someone else's post stay private\n"
                                    "*.jpg\n*.png\nshots/\ntranscript.txt\n")
    dna, d = study(path, a.fps, a.colors, slides)
    if source:
        dna["source"] = {k: source.get(k) for k in ("url", "platform", "author", "title", "date") if source.get(k)}
    fmt = dna["format"]
    if fmt["kind"] == "movie" and fmt["audio"]:
        cuts_at = [s["start"] for s in dna["shots"][1:]]
        add_sound(dna, path, cuts_at, d["rate"])
    vtt = a.subs or next(iter(sorted(folder.glob("*.vtt"))), None)
    transcript = None
    if vtt and Path(vtt).exists():
        transcript = read_vtt(vtt)
        (out / "transcript.txt").write_text(transcript["text"] + "\n", "utf-8")
        dna["words"] = {k: v for k, v in transcript.items() if k != "text"}
    if not a.no_pictures:
        sheets(path if not slides else slides[0], d["info"] if not slides else dict(d["info"], still=True),
               d["shots"], out)
        palette_image(dna["palette"], out / "palette.png")
        colour_script_image(dna["shots"], fmt["duration"], out / "colorscript.png")
        layout_image(d["heat"], out / "layout.png")
    (out / "dna.json").write_text(json.dumps(dna, indent=1), "utf-8")
    (out / "DNA.md").write_text(page(dna, source, transcript), "utf-8")

    r = dna["palette"]["roles"]
    print(f"{fmt['width']}×{fmt['height']} {fmt['aspect']}"
          + (f", {fmt['fps']} fps, {fmt['duration']:.1f} s" if fmt["kind"] == "movie" else f", {fmt['kind']}"))
    if "pace" in dna:
        p = dna["pace"]
        first = f"{p['first_change']} s" if p["first_change"] is not None else "none"
        print(f"{p['shots']} shots, median {p['median_shot']} s, first change {first}, "
              f"{p['changes_per_10s']} changes per 10 s")
    print("palette " + "  ".join(f"{k} {v}" for k, v in r.items()) + f"  ({dna['palette']['look']['mode']})")
    if dna.get("sound", {}).get("bpm"):
        s = dna["sound"]
        print(f"sound {s.get('lufs')} LUFS, ~{s['bpm']} BPM, cuts on an onset {s.get('cuts_on_onset')}")
    print(f"Wrote {out}/DNA.md, dna.json and the sheets. Look at sheet.jpg and opening.jpg next.")


if __name__ == "__main__":
    main()
