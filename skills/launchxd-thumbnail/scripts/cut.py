"""Cut a person or an object out of a picture, for a thumbnail. Runs rembg (MIT) with a BiRefNet model (MIT) on this computer.
Requires uv, FFmpeg and NumPy. The model is downloaded once: 224 MB, or 972 MB for `portrait`.

    python cut.py public/thumbs/face.png --out public/thumbs/face-cut.png
    python cut.py public/thumbs/face.png --out public/thumbs/face-cut.png --model portrait    # when hair or an edge looks wrong

Beside the cutout it writes <name>-room.png: the same picture with the subject taken away and the hole filled from what is
round it. That is good enough out of focus, behind the subject, and nowhere else.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

from pick import die, probe, run

REMBG = "rembg[cpu,cli]==2.0.98"
# Named in full, always: what rembg takes by itself (bria-rmbg) is not free for commercial use.
MODELS = {"light": ("birefnet-general-lite", 224), "portrait": ("birefnet-portrait", 972)}


def there(model):
    """Whether rembg has the model already, looked for where rembg looks."""
    share = os.environ.get("XDG_DATA_HOME")
    homes = [os.environ.get(k) for k in ("U2NET_HOME", "REMBG_HOME")] + [Path(share) / "rembg" if share else "~/.rembg"]
    return any(any(Path(h).expanduser().glob(f"**/{model}.onnx")) for h in homes if h)


def fill(x, known):
    """The picture with its unknown part filled from what is round it: averaged down until nothing is missing, then back up."""
    if known.min() > 0 or min(known.shape) < 2:
        return np.where(known[..., None] > 0, x, x[known > 0].mean(0) if (known > 0).any() else 0.5)
    h, w = known.shape
    k = np.pad(known, ((0, h % 2), (0, w % 2)), "edge")
    c = np.pad(x, ((0, h % 2), (0, w % 2), (0, 0)), "edge") * k[..., None]
    four = lambda v: v[::2, ::2] + v[1::2, ::2] + v[::2, 1::2] + v[1::2, 1::2]
    n = four(k)
    small = fill(four(c) / np.maximum(n, 1e-6)[..., None], np.minimum(n, 1))
    up = small.repeat(2, 0).repeat(2, 1)
    up = (up + np.roll(up, 1, 0) + np.roll(up, 1, 1) + np.roll(up, (1, 1), (0, 1))) / 4  # no stairs
    return x * known[..., None] + up[:h, :w] * (1 - known[..., None])


def grown(mask, by):
    """The mask, larger by `by` px each way, so that no rim of the subject stays in the room."""
    for axis in (0, 1):
        n = np.cumsum(np.pad(mask.astype(np.int32), [(by + 1, by) if i == axis else (0, 0) for i in (0, 1)]), axis)
        size = mask.shape[axis]
        mask = np.take(n, np.arange(size) + 2 * by + 1, axis, mode="clip") - np.take(n, np.arange(size), axis) > 0
    return mask


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("picture")
    a.add_argument("--out", required=True)
    a.add_argument("--model", choices=MODELS, default="light")
    o = a.parse_args()
    out = Path(o.out)
    if out.suffix.lower() != ".png":
        die("Write the cutout as a .png: it needs see-through parts.")
    room = out.with_name(f"{out.stem}-room.png")
    for f in (out, room):
        if f.exists():
            die(f"{f} is there already. Choose another name: nothing is replaced.")
    p = probe(o.picture)
    if not shutil.which("uvx"):
        die("uv was not found, and the cutout needs it (https://docs.astral.sh/uv). Install it, or choose a look that needs no cutout: the moment, the object or the screen.")
    model, size = MODELS[o.model]
    if not there(model):
        print(f"The model {model} is downloaded once: {size} MB.", flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="launchxd-cut-") as d:
        cut = Path(d) / "cut.png"
        # -dc takes the old background's colour out of the soft edge
        r = subprocess.run(["uvx", "--python", "3.12", "--from", REMBG, "rembg", "i", "-m", model, "-dc", str(Path(o.picture).resolve()), str(cut)], stdin=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True, errors="replace")
        if r.returncode or not cut.exists():
            die(f"The cutout failed: {(r.stderr.strip().splitlines() or ['no reason given'])[-1]}")
        alpha = np.frombuffer(run(["ffmpeg", "-v", "error", "-nostdin", "-i", cut, "-vf", "format=rgba,alphaextract,format=gray", "-f", "rawvideo", "-"]), np.uint8)
        share = float((alpha > 127).mean())
        if not 0.02 < share < 0.98:
            die(f"Nothing was cut out: {share:.0%} of the picture is left. Take a frame where the subject stands out more.", 1)
        w, h = p["w"], p["h"]
        rgb = np.frombuffer(run(["ffmpeg", "-v", "error", "-nostdin", "-i", o.picture, "-frames:v", "1", "-vf", "format=rgb24", "-f", "rawvideo", "-"]), np.uint8).reshape(h, w, 3) / 255
        empty = fill(rgb, 1.0 - grown(alpha.reshape(h, w) > 8, max(4, w // 80)))
        raw = Path(d) / "room.rgb"
        raw.write_bytes((np.clip(empty, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes())
        run(["ffmpeg", "-v", "error", "-nostdin", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-i", raw, "-frames:v", "1", "-update", "1", room])
        shutil.copyfile(cut, out)
    out.with_suffix(".source.json").write_text(json.dumps({"file": out.name, "source": Path(o.picture).name, "change": f"background removed with rembg, {model}", "licence": "that of the picture"}, indent=1) + "\n")
    print(f"{room}: the room without the subject, to use out of focus.")
    print(f"{out}: {p['w']}x{p['h']}, the subject fills {share:.0%}. Open it over a dark and a light ground, and look at hair, ears and hands.")


if __name__ == "__main__":
    main()
