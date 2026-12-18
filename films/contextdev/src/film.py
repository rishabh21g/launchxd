"""Context.dev | ramp-up endpoint film. 20 s at 60 fps, 1920 x 1080.

Each section module owns a frame range [a, b) and draws the whole picture for it,
including its own kinetic type. Section modules expose:
    draw(c, f)        f = fractional film frame (exposure sample)
    SOUND_CUES        list of (frame, cue_name, note) using names from audio/CUES.md
    CUTS (optional)   integer frames inside the section that are hard cuts

Run:  .venv/bin/python src/film.py --frame 30 130 300       (stills to work/)
      .venv/bin/python src/film.py --sheet 0 120 6           (contact sheet of a range)
      .venv/bin/python src/film.py --render out/picture.mp4 [--start A --stop B]
"""
import argparse
import importlib
import sys
from pathlib import Path

import numpy as np
import skia as sk

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import FPS, SECONDS, W, H, ROOT, OPEN, BUILD, RUSH, END, col, INK  # noqa: E402
import stage as st  # noqa: E402

SECTIONS = [(OPEN, "open"), (BUILD, "build"), (RUSH, "rush"), (END, "endcard")]


def modules():
    out = []
    for (a, b), name in SECTIONS:
        try:
            out.append((a, b, importlib.import_module(name)))
        except ModuleNotFoundError as e:
            if e.name != name:
                raise
            out.append((a, b, importlib.import_module("placeholder")))
    return out


MODS = modules()
CUTS = sorted({a for a, _, _ in MODS if a} | {x for _, _, m in MODS for x in getattr(m, "CUTS", [])})

INFO = sk.ImageInfo.Make(W, H, sk.kRGBA_8888_ColorType, sk.kPremul_AlphaType)


def draw(c, f):
    for a, b, mod in MODS:
        if a <= f < b or (mod is MODS[-1][2] and f >= a):
            mod.draw(c, f)
            return


def scene(t, frame):
    # Keep every exposure sample inside the shot that owns `frame` (no blur across hard cuts).
    f = t * FPS
    for k in CUTS:
        if frame >= k > f:
            f = float(k)
        if frame < k <= f:
            f = k - 1e-3
    surf = sk.Surface.MakeRaster(INFO)
    c = surf.getCanvas()
    c.clear(col(INK))
    draw(c, f)
    return np.ascontiguousarray(surf.makeImageSnapshot().toarray()[:, :, :3])


def still(fr, samples=3):
    import cv2
    (ROOT / "work").mkdir(exist_ok=True)
    img = st.expose(scene, fr, FPS, samples=samples, cut=fr in CUTS)
    out = ROOT / "work" / f"f{fr:04d}.png"
    cv2.imwrite(str(out), img[:, :, ::-1])
    return out


def sheet(a, b, step, cols=6, scale=0.25):
    import cv2
    tiles = []
    for fr in range(a, b + 1, step):
        img = st.expose(scene, fr, FPS, samples=1)[:, :, ::-1].copy()
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        cv2.putText(img, str(fr), (8, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 220, 255), 2)
        tiles.append(img)
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    rows = [np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]
    out = ROOT / "work" / f"sheet-{a:04d}-{b:04d}.png"
    cv2.imwrite(str(out), np.vstack(rows))
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--frame", type=int, nargs="*")
    ap.add_argument("--sheet", type=int, nargs=3, metavar=("A", "B", "STEP"))
    ap.add_argument("--render")
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--stop", type=int)
    ap.add_argument("--samples", type=int, default=4)
    ap.add_argument("--threads", type=int, default=4)
    args = ap.parse_args()
    for fr in args.frame or []:
        print(still(fr, args.samples))
    if args.sheet:
        print(sheet(*args.sheet))
    if args.render:
        # Extra exposure samples on the fastest moves (frame ranges), so blur reads as blur, not strobing.
        FAST = [(0, 60), (590, 1000)] + [r for _, _, m in MODS for r in getattr(m, "FAST", [])]

        def samples(t):
            fr = t * FPS
            return max(args.samples, 12) if any(a <= fr < b for a, b in FAST) else args.samples

        st.render(scene, args.render, SECONDS, fps=FPS, start=args.start, stop=args.stop,
                  samples=samples, threads=args.threads, crf=14, cuts=CUTS)
