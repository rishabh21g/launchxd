"""Find the frames of a video that could carry a thumbnail: sharp, well lit, and spread over the film. Requires NumPy and FFmpeg.

    python pick.py film.mp4 --out work/frames.png                       # a sheet; each cell is stamped with its second
    python pick.py film.mp4 --take 12.4 --out public/thumbs/face.png    # one frame, full size

The script measures. It cannot see an expression, closed eyes or a good moment: open the sheet and choose.
"""

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

FONT = {c: [int(x, 2) for x in rows.split()] for c, rows in {
    "0": "111 101 101 101 111", "1": "010 110 010 010 111", "2": "111 001 111 100 111", "3": "111 001 111 001 111", "4": "101 101 111 001 001",
    "5": "111 100 111 001 111", "6": "111 100 111 101 111", "7": "111 001 001 001 001", "8": "111 101 111 101 111", "9": "111 101 111 001 111", ".": "000 000 000 000 010"}.items()}


def die(msg, code=2):
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def run(cmd):
    if not shutil.which(cmd[0]):
        die(f"{cmd[0]} was not found. Install FFmpeg (brew install ffmpeg, apt install ffmpeg).")
    r = subprocess.run([str(c) for c in cmd], capture_output=True, stdin=subprocess.DEVNULL)
    if r.returncode:
        die(f"{cmd[0]} failed: {(r.stderr.decode(errors='replace').strip().splitlines() or ['no reason given'])[-1]}")
    return r.stdout


def probe(path):
    if not Path(path).is_file():
        die(f"There is no file at {path}.")
    data = json.loads(run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path]))
    v = next((s for s in data["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    if not v:
        die(f"{path} has no picture.")
    turn = next((abs(int(d["rotation"])) for d in v.get("side_data_list", []) if "rotation" in d), 0)
    w, h = (v["height"], v["width"]) if turn % 180 == 90 else (v["width"], v["height"])
    # an untagged HD video is BT.709, which FFmpeg does not guess
    hd = v.get("color_space", "unknown") == "unknown" and min(w, h) >= 720
    return {"index": v["index"], "w": w, "h": h, "seconds": float(v.get("duration") or data["format"].get("duration") or 0),
            "rgb": "scale=in_color_matrix=bt709" if hd else "scale"}


def small(path, p, count, width=320):
    """`count` frames, evenly spread, and their seconds."""
    h = max(2, round(p["h"] * width / p["w"]))
    every = max(p["seconds"] / count, 0.04)
    raw = run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-map", f"0:{p['index']}", "-vf",
               f"fps=1/{every:.5f}:round=up:start_time=0,{p['rgb']},scale={width}:{h}:flags=area,format=rgb24", "-f", "rawvideo", "-"])
    f = np.frombuffer(raw, np.uint8)
    f = f[: len(f) // (width * h * 3) * width * h * 3].reshape(-1, h, width, 3)
    return f, np.arange(len(f)) * every


def score(f):
    """0..1 for one small frame: sharp, neither dark nor burnt, and not empty."""
    y = f @ np.array([0.2126, 0.7152, 0.0722]) / 255
    edges = np.abs(4 * y[1:-1, 1:-1] - y[:-2, 1:-1] - y[2:, 1:-1] - y[1:-1, :-2] - y[1:-1, 2:])
    e = np.percentile(edges, 98)  # the sharpest places: a soft background is no fault
    sharp = e / (e + 0.25)  # never full, so the best of many sharp frames can still be told
    light = 1 - min(1, max(0, (0.12 - y.mean()) / 0.12) + max(0, (y.mean() - 0.88) / 0.12))
    full = y.std() / (y.std() + 0.08)
    return float(sharp * (0.4 + 0.6 * light) * full)


def alike(a, b):
    """Whether two frames show the same: judged where they differ most, as someone who sits and talks moves only face and hands."""
    d = np.sort(np.abs(a - b).mean(-1).ravel())
    return d[-max(1, len(d) // 20):].mean() < 0.12


def choose(f, times, count):
    """The best of each stretch of the film, and no two that show the same."""
    marks = np.array([score(x) for x in f])
    tiny = np.stack([x[::12, ::12].astype(float) for x in f]) / 255
    taken = []
    for i in np.argsort(-marks):
        if marks[i] < 0.04 or len(taken) == count:
            break
        near = any(abs(times[i] - times[j]) < times[-1] / (count * 3) or alike(tiny[i], tiny[j]) for j in taken)
        if not near:
            taken.append(i)
    return sorted(taken), marks


def stamp(cell, text, size=4):
    x = 6
    cell[4:4 + 7 * size, 4:4 + (4 * len(text) + 1) * size] = 0
    for c in text:
        for r, bits in enumerate(FONT[c]):
            for k in range(3):
                if bits >> (2 - k) & 1:
                    cell[4 + (r + 1) * size:4 + (r + 2) * size, x + k * size:x + (k + 1) * size] = 255
        x += 4 * size


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video")
    a.add_argument("--count", type=int, default=12)
    a.add_argument("--take", type=float, metavar="SECOND")
    a.add_argument("--out", required=True)
    o = a.parse_args()
    out = Path(o.out)
    if out.suffix.lower() != ".png":
        die("Write the picture as a .png.")
    p = probe(o.video)
    out.parent.mkdir(parents=True, exist_ok=True)
    if o.take is not None:
        if out.exists():
            die(f"{out} is there already. Choose another name: nothing is replaced.")
        run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{o.take:.3f}", "-i", o.video, "-map", f"0:{p['index']}", "-frames:v", "1", "-vf", f"{p['rgb']},format=rgb24", "-update", "1", out])
        if not out.exists():
            die(f"There is no frame at {o.take} s.")
        return print(f"{out}: {p['w']}x{p['h']}, from {o.take:g} s")
    f, times = small(o.video, p, min(240, max(o.count * 8, 60)))
    taken, marks = choose(f, times, o.count)
    if not taken:
        die("No frame is sharp and bright enough to carry a thumbnail. Build one from type and the product instead.", 1)
    cells = []
    for i in taken:
        cell = f[i].copy()
        stamp(cell, f"{times[i]:.1f}")
        cells.append(cell)
        print(f"{times[i]:7.1f} s  {marks[i]:.2f}")
    cols = 4 if p["w"] > p["h"] else 6
    cells += [np.zeros_like(cells[0])] * (-len(cells) % cols)
    sheet = np.concatenate([np.concatenate(cells[i:i + cols], 1) for i in range(0, len(cells), cols)])
    with tempfile.TemporaryDirectory(prefix="launchxd-thumb-") as d:
        raw = Path(d) / "s.rgb"
        raw.write_bytes(sheet.tobytes())
        run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{sheet.shape[1]}x{sheet.shape[0]}", "-i", raw, "-frames:v", "1", "-update", "1", out])
    print(f"{out}: look at faces, eyes and hands before you choose. Take one with --take SECOND.")


if __name__ == "__main__":
    main()
