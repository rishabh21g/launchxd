"""Measure the picture of a video and say in plain words whether it needs a grade: exposure, clipping, contrast, colour cast,
skin and shots that do not match. Requires NumPy and FFmpeg.

    python measure.py film.mp4
    python measure.py public/footage/clip.mp4 --json

Exit code 0: leave it alone. 1: something is worth a look. 2: it could not run. It measures. Whether a look fits is for eyes.
"""

import argparse
import json

import numpy as np

import colorlib as cl

SKIN = 123.0  # degrees: where skin of every tone lies on a vectorscope


def facts(px):
    """What a set of pixels (n, 3) says. `cast` is [warm minus cool, magenta minus green] of what should be grey."""
    crushed = float((px.max(1) <= 0.02).mean())
    if 0.05 < crushed < 0.98:  # bars, a black set, a dark app: they say nothing about the light on the rest
        px = px[px.max(1) > 0.02]
    y = px @ cl.LUMA
    chroma = px.max(1) - px.min(1)
    grey = (chroma < 0.22) & (y > 0.2) & (y < 0.92)
    cast = None
    if grey.mean() > 0.04:
        r, g, b = px[grey].T  # compared in each pixel, or a face in the frame would hide the cast of the wall behind it
        cast = [float(np.median(r - b)), float(np.median((r + b) / 2 - g))]
    cb, cr = (px[:, 2] - y) / 1.8556, (px[:, 0] - y) / 1.5748
    hue = np.degrees(np.arctan2(cr, cb)) % 360
    skin = (hue > 95) & (hue < 155) & (np.hypot(cb, cr) > 0.03) & (np.hypot(cb, cr) < 0.22) & (y > 0.12) & (y < 0.92)
    return {"black": float(np.percentile(y, 1)), "middle": float(np.median(y)), "white": float(np.percentile(y, 99)),
            "burnt": float((px.min(1) >= 0.992).mean()), "crushed": crushed,
            "colour": float(chroma.mean()), "cast": cast,
            "skin": {"share": float(skin.mean()), "hue": float(np.median(hue[skin]))} if skin.mean() > 0.03 else None}


def judge(f, shots):
    """[(what, why)] worth a look, each with its number."""
    out = []
    spread = f["white"] - f["black"]
    if f["black"] > 0.09 and f["white"] < 0.8 and f["colour"] < 0.13:
        out.append(("flat", f"flat and pale (black {f['black']:.2f}, white {f['white']:.2f}). It may be log footage: ask which camera profile it is and use its own LUT first"))
    elif spread < 0.55:
        out.append(("contrast", f"little contrast: from {f['black']:.2f} to {f['white']:.2f} of 1"))
    if f["middle"] < 0.2 and f["white"] < 0.82:
        out.append(("dark", f"dark: the middle of the picture is at {f['middle']:.2f}, its brightest at {f['white']:.2f}"))
    if f["middle"] > 0.74 and f["black"] > 0.1:
        out.append(("bright", f"washed out: the middle of the picture is at {f['middle']:.2f}"))
    if f["burnt"] > 0.03:
        out.append(("burnt", f"{f['burnt']:.0%} of it is pure white. No grade brings that back, and it must not be made brighter"))
    if f["crushed"] > 0.25:
        out.append(("crushed", f"{f['crushed']:.0%} of it is pure black. Fine for bars, a dark set or a dark app, a loss anywhere else. The other numbers leave it out"))
    if f["cast"]:
        warm, magenta = f["cast"]
        if abs(warm) > 0.06:
            out.append(("warm" if warm > 0 else "cool", f"greys lean {'warm' if warm > 0 else 'cool'} by {abs(warm):.2f}. Wrong for a white wall, right for a sunset or a lamp"))
        if abs(magenta) > 0.035:
            out.append(("tint", f"greys lean {'magenta' if magenta > 0 else 'green'} by {abs(magenta):.2f}, as cheap lamps do"))
    if f["skin"] and abs(f["skin"]["hue"] - SKIN) > 14:
        out.append(("skin", f"what looks like skin is {abs(f['skin']['hue'] - SKIN):.0f} degrees too {'red' if f['skin']['hue'] < SKIN else 'yellow'}. Look at a face: wood and sand read as skin too"))
    if len(shots) > 1:
        mid = np.array([s["middle"] for s in shots])
        warm = np.array([s["cast"][0] for s in shots if s["cast"]] or [0])
        if np.ptp(mid) > 0.16 or np.ptp(warm) > 0.09:
            out.append(("shots", f"shots differ: brightness by {np.ptp(mid):.2f}, warmth by {np.ptp(warm):.2f}. Only shots of the same place should match"))
    return out


def suggest(f, found):
    """Plain values for LOOK.grade of a kit film. A start, never more than a nudge."""
    names = {n for n, _ in found}
    if f["crushed"] > 0.5:  # mostly black is nearly always meant: numbers cannot say how bright the rest should be
        names -= {"dark", "contrast", "flat", "warm", "cool"}
    g = {"brightness": 1.0, "contrast": 1.0, "saturation": 1.0, "warmth": 0.0}
    if "dark" in names and "burnt" not in names:
        g["brightness"] = min(1.35, 0.9 / max(0.5, f["white"]))
    if "bright" in names:
        g["brightness"] = 0.92
    if names & {"contrast", "flat"}:
        g["contrast"] = min(1.25, 0.72 / max(0.3, f["white"] - f["black"]))
    if names & {"warm", "cool"}:
        g["warmth"] = max(-0.35, min(0.35, -f["cast"][0] / 0.062 * 0.35))
    return {k: round(v, 2) for k, v in g.items()}


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video")
    a.add_argument("--samples", type=int, default=40, help="how many frames to look at (40)")
    a.add_argument("--json", action="store_true")
    o = a.parse_args()
    p = cl.probe(o.video)
    if p["hdr"] or p["wide"]:
        cl.die("This is an HDR or wide-colour video, so these numbers would be wrong. Make an ordinary (SDR, BT.709) copy first; LaunchXd's own import does that.")
    spans = cl.shots(o.video, p)
    per = max(1, min(6, o.samples // len(spans)))
    if len(spans) > o.samples:  # a video of many cuts: look at some of them, evenly
        spans = [spans[i] for i in np.linspace(0, len(spans) - 1, o.samples).astype(int)]
    if len(spans) == 1:
        per = o.samples
    rows, every = [], []
    for a0, b0 in spans:
        px = [f.reshape(-1, 3) for t in a0 + (b0 - a0) * (np.arange(per) + 0.5) / per if (f := cl.frame(o.video, p, t)) is not None]
        if px:
            px = np.concatenate(px)
            rows.append({"from": round(a0, 2), "to": round(b0, 2), **facts(px)})
            every.append(px[:: max(1, len(px) // 40000)])
    if not rows:
        cl.die("No frame could be read.")
    whole = facts(np.concatenate(every))
    found = judge(whole, rows)
    grade = suggest(whole, found)
    if o.json:
        print(json.dumps({"video": {k: p[k] for k in ("width", "height", "fps", "seconds")}, "whole": whole, "shots": rows, "found": [{"what": n, "why": w} for n, w in found], "look": grade}, indent=1))
        raise SystemExit(1 if found else 0)
    print(f"{o.video}: {p['width']}x{p['height']}, {cl.clock(p['seconds'])}, {len(rows)} shot{'s' * (len(rows) > 1)}")
    print(f"black {whole['black']:.2f}  middle {whole['middle']:.2f}  white {whole['white']:.2f}  colour {whole['colour']:.2f}  " + (f"cast {whole['cast'][0]:+.2f} warm, {whole['cast'][1]:+.2f} magenta" if whole["cast"] else "cast: too little grey to tell"))
    for r in rows if len(rows) > 1 else []:
        print(f"  {cl.clock(r['from'])}-{cl.clock(r['to'])}  middle {r['middle']:.2f}  white {r['white']:.2f}  " + (f"warm {r['cast'][0]:+.2f}" if r["cast"] else "warm  ?"))
    if not found:
        print("No grade needed. A look is a choice from here, not a repair.")
        return
    for _, why in found:
        print(f"LOOK  {why}")
    if grade != {"brightness": 1.0, "contrast": 1.0, "saturation": 1.0, "warmth": 0.0}:
        print(f"For a kit film, a start for LOOK.grade: {{ brightness: {grade['brightness']}, contrast: {grade['contrast']}, saturation: {grade['saturation']}, warmth: {grade['warmth']} }}")
    raise SystemExit(1)


if __name__ == "__main__":
    main()
