"""Check finished posts: the size and weight of the pictures, whether the words stand out, whether slides repeat, and the
caption. Also draws them as large as a phone shows them. Requires NumPy and FFmpeg.

    python check.py out/posts/launch --sheet work/launch.png
    python check.py out/posts/*/

Whether words are large enough and inside the picture is said by posts.mjs when it renders. Exit code 0: nothing to change.
1: something to change. 2: it could not run.
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

SHAPES = {"portrait": (1080, 1350), "square": (1080, 1080), "wide": (1600, 900)}
PHONE = 375  # px, the width of a post on a phone
LONGEST = {"x": 280, "linkedin": 3000}


def die(text):
    print(text, file=sys.stderr)
    sys.exit(2)


def run(args, data=None):
    try:
        return subprocess.run([str(a) for a in args], input=data, capture_output=True, check=True).stdout
    except FileNotFoundError:
        die(f"{args[0]} is not installed.")
    except subprocess.CalledProcessError as e:
        die(f"{args[0]} failed: {e.stderr.decode(errors='replace').strip()[-400:]}")


def size_of(path):
    w, h = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path]).decode().split(",")[:2]
    return int(w), int(h)


def pixels(path, w, h):
    raw = run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-frames:v", "1", "-vf", f"scale={w}:{h}:flags=area,format=rgb24", "-f", "rawvideo", "-"])
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(float) / 255


def light(x):
    """Relative luminance, as WCAG counts it."""
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    return x @ np.array([0.2126, 0.7152, 0.0722])


def contrast(x):
    """Between the letters and their ground, in a box that holds both: the ground is what most of the box is, the letters
    are the few points furthest from it."""
    y = light(x).ravel()
    ground = np.median(y)
    far = np.sort(np.abs(y - ground))[-max(1, len(y) // 25)]
    ink = np.median(y[np.abs(y - ground) >= far])
    a, b = sorted((float(ground), float(ink)))
    return (b + 0.05) / (a + 0.05)


def part(x, box):
    h, w = x.shape[:2]
    x0, y0 = max(0, int(box[0] * w)), max(0, int(box[1] * h))
    return x[y0:max(y0 + 1, int((box[1] + box[3]) * h)), x0:max(x0 + 1, int((box[0] + box[2]) * w))]


def check(folder, change, look):
    try:
        post = json.loads((folder / "post.json").read_text())
        words = json.loads((folder / "words.json").read_text())
    except (OSError, ValueError):
        die(f"{folder} is not a finished post. Render it with: node scripts/posts.mjs make")
    w, h = SHAPES[post["shape"]]
    small = []
    for i, name in enumerate(post["slides"]):
        file, at = folder / name, f"slide {i + 1}"
        got = size_of(file)
        if got[0] * h != got[1] * w or got[0] < w:
            change(f"{at} is {got[0]}x{got[1]}, and should be {w}x{h} or twice that")
        if file.stat().st_size > 5_000_000:
            change(f"{at} is {file.stat().st_size / 1e6:.1f} MB. X takes up to 5")
        x = pixels(file, w, h)
        weak = {}
        for t in words[i] if i < len(words) else []:
            if len(t["text"]) < 2 or min(t["box"][2] * w, t["box"][3] * h) < 8:
                continue
            c = contrast(part(x, t["box"]))
            if c < (3 if t["size"] * PHONE / w >= 20 else 4.5):
                weak[t["text"][:40]] = c
        if weak:
            say = change if min(weak.values()) < 3 else look
            say(f"{at}: weak against the ground: " + ", ".join(f'"{k}" {c:.1f} to 1' for k, c in list(weak.items())[:4]) + ". Large words need 3, small ones 4.5")
        if any(re.search(r"\[[^\]]+\]", t["text"]) for t in (words[i] if i < len(words) else [])):
            change(f"{at} still has words in [brackets]. A picture cannot be filled in later: leave the claim out, or ask")
        small.append(pixels(file, PHONE, round(PHONE * h / w)))
    for i in range(len(small)):
        for j in range(i):
            if np.abs(small[i] - small[j]).mean() < 0.012:
                change(f"slides {j + 1} and {i + 1} look the same. Each slide earns its swipe with something new to see")
    if post["place"] == "linkedin" and len(post["slides"]) > 1:
        if not post.get("pdf") or not (folder / post["pdf"]).is_file():
            change("the PDF is missing. Render the post again")
        if not 4 <= len(post["slides"]) <= 12:
            look(f"{len(post['slides'])} slides. 5 to 10 is what people finish")
    caption = post["caption"]
    if len(caption) > LONGEST[post["place"]]:
        change(f"the caption is {len(caption)} characters. {'X takes 280 without a paid account' if post['place'] == 'x' else 'LinkedIn takes 3000'}")
    if "\u2014" in caption or any("\u2014" in t["text"] for s in words for t in s):
        change("there is an em dash. Use a full stop, a comma or a colon")
    if len(re.findall(r"(?<!\w)#\w+", caption)) > 3:
        change("more than three hashtags, which reads as spam")
    gaps = re.findall(r"\[[^\]]+\]", caption)
    if gaps and not post.get("gaps"):
        change(f"{', '.join(gaps)} in the caption is not in `gaps`, so nobody is asked for it")
    for g in post.get("gaps") or []:
        look(f"only the person knows: {g}")
    return small


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("posts", nargs="+", help="folders in out/posts")
    a.add_argument("--sheet", help="a .png with every slide as large as a phone shows it")
    o = a.parse_args()
    wrong, tiles = 0, []
    for folder in map(Path, o.posts):
        if folder.name == "styles":
            continue

        def change(text):
            nonlocal wrong
            wrong += 1
            print(f"CHANGE  {folder.name}: {text}")

        tiles += check(folder, change, lambda text: print(f"LOOK    {folder.name}: {text}"))
    if o.sheet and tiles:
        high = max(t.shape[0] for t in tiles) + 24
        cells = [np.pad(t, ((12, high - t.shape[0] - 12), (12, 12), (0, 0)), constant_values=0.5) for t in tiles]
        cells += [np.full_like(cells[0], 0.5)] * (-len(cells) % 4 if len(cells) > 4 else 0)
        rows = [np.concatenate(cells[i:i + 4], 1) for i in range(0, len(cells), 4)]
        s = (np.concatenate(rows, 0) * 255 + 0.5).astype(np.uint8)
        Path(o.sheet).parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix="launchxd-posts-") as d:
            raw = Path(d) / "s.rgb"
            raw.write_bytes(s.tobytes())
            run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{s.shape[1]}x{s.shape[0]}", "-i", raw, "-frames:v", "1", "-update", "1", o.sheet])
        print(f"{o.sheet}: each slide as large as a phone shows it.")
    print("Nothing to change." if not wrong else f"{wrong} to change.")
    sys.exit(1 if wrong else 0)


if __name__ == "__main__":
    main()
