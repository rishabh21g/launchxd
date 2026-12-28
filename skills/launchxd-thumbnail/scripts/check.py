"""Check finished thumbnails: size, weight, contrast of the words, what the site covers, and whether the ideas differ. Also
draws them as small as people see them. Requires NumPy and FFmpeg.

    python check.py out/thumbnails/*.jpg --sheet work/small.png
    python check.py out/thumbnails/price-16x9.jpg --text 0.06,0.2,0.5,0.4      # where the words are: x,y,width,height, 0 to 1

Exit code 0: nothing to change. 1: something to change. 2: it could not run.
"""

import argparse
import sys
import tempfile
from pathlib import Path

import numpy as np

from pick import die, probe, run

SIZES = {(1920, 1080): "16x9", (1280, 720): "16x9", (1080, 1920): "9x16", (1080, 1080): "1x1", (1080, 1350): "4x5"}
MOST = 2_000_000
SMALL = {"16x9": 168, "9x16": 110, "1x1": 120, "4x5": 120}  # px wide in a phone's list
# what the sites put over a thumbnail: (x, y, width, height) of 0..1
COVERED = {"16x9": [("the length of the video, bottom right", (0.86, 0.86, 0.14, 0.14))],
           "9x16": [("the caption and name, at the bottom", (0, 0.82, 1, 0.18)), ("the buttons on the right", (0.87, 0.5, 0.13, 0.32))]}


def pixels(path, w, h):
    p = probe(path)
    raw = run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=area,format=rgb24", "-f", "rawvideo", "-"])
    return p, np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(float) / 255


def light(x):
    """Relative luminance, as WCAG counts it."""
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    return x @ np.array([0.2126, 0.7152, 0.0722])


def part(x, box):
    h, w = x.shape[:2]
    a, b, c, d = box
    return x[int(b * h):max(int(b * h) + 1, int((b + d) * h)), int(a * w):max(int(a * w) + 1, int((a + c) * w))]


def contrast(x):
    """Between the words and what is behind them: the two groups of brightness in a box that holds both."""
    y = np.sort(light(x).ravel())
    n = len(y)
    left = np.cumsum(y)
    i = np.arange(1, n)
    low, high = left[:-1] / i, (left[-1] - left[:-1]) / (n - i)
    k = int(np.argmax(i * (n - i) * (high - low) ** 2))
    a, b = np.median(y[:k + 1]), np.median(y[k + 1:])
    return float((b + 0.05) / (a + 0.05))


def busy(x):
    """The share of a part with hard edges in it: words and faces have them, a plain ground has not."""
    y = light(x)
    e = np.maximum(np.abs(np.diff(y, axis=0))[:, :-1], np.abs(np.diff(y, axis=1))[:-1])
    return float((e > 0.12).mean())


def sticker(x):
    """How much of the picture is one smooth sweep of a loud colour with nothing in it: the ground of a cheap thumbnail."""
    h, w = x.shape[0] // 18, x.shape[1] // 18
    y = x[: h * 18, : w * 18].reshape(h, 18, w, 18, 3)
    empty = y.std((1, 3)).max(-1) < 0.012
    mean = y.mean((1, 3))
    loud = mean.max(-1) - mean.min(-1) > 0.35
    return float((empty & loud).mean())


# YouTube's page, dark and light
PAGES = (0.059, 1.0)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("files", nargs="+")
    a.add_argument("--text", action="append", default=[], help="x,y,width,height of the words, 0 to 1; more than once for more")
    a.add_argument("--sheet", help="a .png with every thumbnail as small as people see it")
    o = a.parse_args()
    try:
        boxes = [tuple(float(v) for v in t.split(",")) for t in o.text]
        assert all(len(b) == 4 and min(b) >= 0 and b[0] + b[2] <= 1.001 and b[1] + b[3] <= 1.001 and b[2] * b[3] > 0 for b in boxes)
    except (ValueError, AssertionError):
        die("Write --text as x,y,width,height, each from 0 to 1.")
    wrong, seen, tiles = 0, {}, []

    def change(file, text):
        nonlocal wrong
        wrong += 1
        print(f"CHANGE  {file}: {text}")

    for f in o.files:
        p = probe(f)
        shape = SIZES.get((p["w"], p["h"]))
        if not shape:
            change(f, f"{p['w']}x{p['h']} is none of the sizes: {', '.join(f'{w}x{h}' for w, h in SIZES)}")
            continue
        if (n := Path(f).stat().st_size) >= MOST:
            change(f, f"{n / 1e6:.1f} MB. Some sites refuse 2 MB or more")
        _, x = pixels(f, p["w"] // 3, p["h"] // 3)
        for b in boxes:
            if (c := contrast(part(x, b))) < 4.5:
                change(f, f"the words at {','.join(f'{v:g}' for v in b)} have a contrast of {c:.1f} to 1. Make it 4.5 or more: a plainer ground, not an outline")
        for what, box in COVERED.get(shape, []):
            if busy(part(x, box)) > 0.03:
                print(f"LOOK    {f}: something is under {what}. Nothing that matters may be there")
        if (e := sticker(x)) > 0.4:
            change(f, f"{e:.0%} of it is an empty, loud colour, which looks like a template. Give it a real place, or a quiet ground with light on it (looks.md)")
        w = SMALL[shape]
        h = round(w * p["h"] / p["w"])
        _, t = pixels(f, w, h)
        if np.percentile(light(t), 97) - np.percentile(light(t), 3) < 0.12:
            change(f, "it is nearly one tone when small, and disappears in a list")
        for g, u in seen.items():
            if u.shape == t.shape and np.abs(u - t).mean() < 0.06:
                change(f, f"it looks the same as {g} when small. Another idea, not another wording")
        seen[f] = t
        tiles.append(t)
    if o.sheet and tiles:
        h = max(t.shape[0] for t in tiles) + 24
        rows = [np.concatenate([np.pad(t, ((12, h - t.shape[0] - 12), (12, 12), (0, 0)), constant_values=page) for t in tiles], 1) for page in PAGES]
        s = (np.concatenate(rows, 0) * 255 + 0.5).astype(np.uint8)
        Path(o.sheet).parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="launchxd-thumb-") as d:
            raw = Path(d) / "s.rgb"
            raw.write_bytes(s.tobytes())
            run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{s.shape[1]}x{s.shape[0]}", "-i", raw, "-frames:v", "1", "-update", "1", o.sheet])
        print(f"{o.sheet}: each at the size of a phone's list, on a dark and a light page. Can you read it, and say what the video is?")
    print("Nothing to change." if not wrong else f"{wrong} to change.")
    sys.exit(1 if wrong else 0)


if __name__ == "__main__":
    main()
