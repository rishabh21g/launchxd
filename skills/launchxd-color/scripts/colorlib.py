"""Shared helpers for the colour scripts: reading frames, shots, and the colour maths. NumPy and FFmpeg."""

import json
import os
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
import numpy as np

HDR = ("arib-std-b67", "smpte2084")
LUMA = np.array([0.2126, 0.7152, 0.0722])
GAMMA = 2.4  # how a screen shows ordinary video

# Every value that can be set, where it does nothing, and how far it goes.
FIELDS = {"exposure": (0, -3, 3), "temperature": (0, -1, 1), "tint": (0, -1, 1), "contrast": (1, 0.5, 1.6), "pivot": (0.42, 0.1, 0.9),
          "blacks": (0, -0.15, 0.15), "whites": (0, -0.15, 0.15), "saturation": (1, 0, 2), "vibrance": (0, -1, 1),
          "lut_strength": (1, 0, 1)}
TINTS = ("shadows", "highlights")  # [r, g, b], each -0.2..0.2, added where the picture is dark or bright

# Looks to start from. Small on purpose: a look goes over a corrected picture.
LOOKS = {
    "natural": {},
    "clean": dict(contrast=1.05, vibrance=0.1),
    "warm": dict(temperature=0.18, contrast=1.04, shadows=[0.0, 0.0, 0.008]),
    "cool": dict(temperature=-0.16, contrast=1.05, highlights=[0.008, 0.002, -0.004]),
    "punchy": dict(contrast=1.14, vibrance=0.3),
    "soft": dict(contrast=0.92, blacks=0.025, saturation=0.94),
    "mono": dict(saturation=0, contrast=1.08),
}


def die(msg, code=2):
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def run(cmd, raw=False):
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            die(f"{tool} was not found. Install FFmpeg (brew install ffmpeg, apt install ffmpeg).")
    r = subprocess.run([str(c) for c in cmd], capture_output=True, stdin=subprocess.DEVNULL)
    if r.returncode:
        die(f"{cmd[0]} failed: {(r.stderr.decode(errors='replace').strip().splitlines() or ['no reason given'])[-1]}")
    return r.stdout if raw else (r.stdout.decode(errors="replace"), r.stderr.decode(errors="replace"))


def clock(t):
    m, s = divmod(max(0.0, t), 60)
    return f"{int(m)}:{s:05.2f}"


def probe(path):
    """The facts of a video's picture, as it is shown (a phone's turn counted in)."""
    if not Path(path).is_file():
        die(f"There is no file at {path}.")
    data = json.loads(run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", path])[0])
    v = next((s for s in data["streams"] if s["codec_type"] == "video" and not s.get("disposition", {}).get("attached_pic")), None)
    if not v:
        die(f"{path} has no picture.")
    turn = next((abs(int(d["rotation"])) for d in v.get("side_data_list", []) if "rotation" in d), 0)
    w, h = (v["height"], v["width"]) if turn % 180 == 90 else (v["width"], v["height"])
    rate = v.get("avg_frame_rate", "0/0")
    rate = v.get("r_frame_rate") if rate.startswith("0/") or rate.endswith("/0") else rate
    matrix = v.get("color_space", "unknown")
    if matrix in ("unknown", "reserved"):
        matrix = "bt709" if min(w, h) >= 720 else "smpte170m"  # what players assume when the file does not say
    return {"index": v["index"], "width": w, "height": h, "fps": float(Fraction(rate)),
            "seconds": float(v.get("duration") or data["format"].get("duration") or 0), "matrix": matrix,
            "transfer": v.get("color_transfer", "unknown"), "primaries": v.get("color_primaries", "unknown"),
            "full": v.get("color_range") == "pc", "deep": bool(re.search(r"1[026](le|be)$", v.get("pix_fmt", ""))),
            "timescale": v.get("time_base", "1/90000").split("/")[1], "hdr": v.get("color_transfer") in HDR,
            "wide": v.get("color_primaries") == "bt2020", "sound": any(s["codec_type"] == "audio" for s in data["streams"])}


def to_rgb(p):
    """The filter that turns this video's picture into RGB with the right matrix. FFmpeg's own guess is wrong for untagged HD."""
    m = {"smpte170m": "bt601", "bt470bg": "bt601", "bt2020nc": "bt2020", "gbr": "bt709"}.get(p["matrix"], p["matrix"])
    return f"scale=in_color_matrix={m}:in_range={'pc' if p['full'] else 'tv'}:flags=accurate_rnd+full_chroma_int"


def frame(path, p, second, width=320):
    """One frame as an array of 0..1 (height, width, 3)."""
    w = min(width, p["width"])
    h = max(2, round(p["height"] * w / p["width"]))
    raw = run(["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{max(0, second):.3f}", "-i", path, "-map", f"0:{p['index']}",
               "-frames:v", "1", "-vf", f"{to_rgb(p)},scale={w}:{h}:flags=area,format=rgb24", "-f", "rawvideo", "-"], raw=True)
    if len(raw) != w * h * 3:
        return None  # past the last frame
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3) / 255.0


def shots(path, p, level=0.3):
    """Where each shot begins and ends, in seconds."""
    _, err = run(["ffmpeg", "-hide_banner", "-nostdin", "-i", path, "-map", f"0:{p['index']}", "-vf",
                  f"scale=320:-2,select='gt(scene,{level})',showinfo", "-fps_mode", "passthrough", "-f", "null", "-"])
    cuts = [float(t) for t in re.findall(r"pts_time:\s*([\d.]+)", err)]
    edges = [0.0]
    for t in cuts:
        if t - edges[-1] >= 0.4:
            edges.append(t)
    return list(zip(edges, edges[1:] + [p["seconds"]]))


def clean(values, where="the grade"):
    """A grade with every value checked. What is missing does nothing."""
    out = {}
    for key, v in values.items():
        if key in FIELDS:
            _, least, most = FIELDS[key]
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not least <= v <= most:
                die(f"{key} in {where} must be a number from {least} to {most}.")
            out[key] = float(v)
        elif key in TINTS:
            if not (isinstance(v, list) and len(v) == 3 and all(isinstance(x, (int, float)) and abs(x) <= 0.2 for x in v)):
                die(f"{key} in {where} must be three numbers from -0.2 to 0.2.")
            out[key] = [float(x) for x in v]
        elif key == "lut":
            out[key] = str(v)
        else:
            die(f"{where} has a value that is not known: {key}. Known: {', '.join([*FIELDS, *TINTS, 'lut'])}.")
    return out


def over(under, top):
    """A look laid over a correction: what adds is added, what multiplies is multiplied."""
    out = dict(under)
    for key, v in top.items():
        if key in ("contrast", "saturation") and key in out:
            out[key] = out[key] * v
        elif key in ("exposure", "temperature", "tint", "blacks", "whites", "vibrance") and key in out:
            out[key] = out[key] + v
        elif key in TINTS and key in out:
            out[key] = [a + b for a, b in zip(out[key], v)]
        else:
            out[key] = v
    for key, (_, least, most) in FIELDS.items():
        if key in out:
            out[key] = min(most, max(least, out[key]))
    return out


def read_cube(path):
    """A 3D .cube file as an array indexed [r, g, b]."""
    if not Path(path).is_file():
        die(f"There is no LUT at {path}.")
    size, rows = 0, []
    for line in Path(path).read_text(encoding="utf-8", errors="replace").splitlines():
        line = line.split("#")[0].strip()
        if m := re.match(r"LUT_3D_SIZE\s+(\d+)", line):
            size = int(m[1])
        elif re.match(r"LUT_1D_SIZE", line):
            die(f"{path} is a 1D LUT. Export it as a 3D .cube.")
        elif m := re.match(r"DOMAIN_(MIN|MAX)\s+(.+)", line):
            if any(abs(float(x) - (m[1] == "MAX")) > 1e-6 for x in m[2].split()):
                die(f"{path} is not made for the range 0 to 1.")
        elif re.match(r"[-+.\d]", line):
            rows.append([float(x) for x in line.split()[:3]])
    if size < 2 or len(rows) != size ** 3:
        die(f"{path} could not be read as a 3D .cube LUT.")
    return np.array(rows).reshape(size, size, size, 3).transpose(2, 1, 0, 3)


def through(cube, x):
    """Colours through a LUT, between its points in all three directions."""
    n = cube.shape[0] - 1
    at = np.clip(x, 0, 1) * n
    lo = np.minimum(at.astype(int), n - 1)
    f = at - lo
    out = np.zeros_like(x)
    for i in range(8):
        d = np.array([i >> 2 & 1, i >> 1 & 1, i & 1])
        w = np.prod(np.where(d, f, 1 - f), axis=-1, keepdims=True)
        out += w * cube[lo[..., 0] + d[0], lo[..., 1] + d[1], lo[..., 2] + d[2]]
    return out


def apply(x, g):
    """The grade on colours of 0..1: light first, then contrast, then colour, then the LUT."""
    get = lambda k: g.get(k, FIELDS[k][0])
    x = np.asarray(x, float)
    gains = 2.0 ** (np.array([0.5, 0.0, -0.5]) * get("temperature") + np.array([0.15, -0.3, 0.15]) * get("tint"))
    gains = gains / (gains @ LUMA) * 2.0 ** get("exposure")  # white balance alone changes no brightness
    if not np.allclose(gains, 1):
        y = x ** GAMMA * gains
        knee = 0.8  # light pushed past white rolls off instead of breaking
        y = np.where((y > knee) & (gains.max() > 1.0001), knee + (1 - knee) * (1 - np.exp(-(y - knee) / (1 - knee))), y)
        if gains.max() > 1.0001:
            top = knee + (1 - knee) * (1 - np.exp(-(gains.max() - knee) / (1 - knee))) if gains.max() > knee else 1
            y = np.where(y > knee, knee + (y - knee) * (1 - knee) / max(1e-6, top - knee), y)
        x = np.clip(y, 0, 1) ** (1 / GAMMA)
    b, w = get("blacks"), get("whites")
    x = b * (1 - x) ** 3 + w * x ** 3 + x
    c, p = get("contrast"), get("pivot")
    if c != 1:  # an S that keeps black, white and the pivot where they are
        x = np.clip(x, 0, 1)
        x = np.where(x < p, p * (x / p) ** c, 1 - (1 - p) * ((1 - x) / (1 - p)) ** c)
    y = (x @ LUMA)[..., None]
    for key, share in (("shadows", (1 - np.clip(y, 0, 1)) ** 2), ("highlights", np.clip(y, 0, 1) ** 2)):
        if key in g:
            t = np.array(g[key])
            x = x + (t - t @ LUMA) * share * np.clip(4 * np.minimum(y, 1 - y), 0, 1)  # black and white stay neutral
    s, v = get("saturation"), get("vibrance")
    if s != 1 or v:
        y = (x @ LUMA)[..., None]
        chroma = (x.max(-1) - x.min(-1))[..., None]
        x = y + (x - y) * s * (1 + v * (1 - np.clip(chroma, 0, 1)) ** 2 * (chroma > 0))
    x = np.clip(x, 0, 1)
    if "lut" in g:
        k = get("lut_strength")
        x = x * (1 - k) + np.clip(through(read_cube(g["lut"]), x), 0, 1) * k
    return x


def write_cube(path, g, size=33):
    a = np.linspace(0, 1, size)
    b, gr, r = np.meshgrid(a, a, a, indexing="ij")
    rows = apply(np.stack([r, gr, b], -1).reshape(-1, 3), g)
    Path(path).write_text(f"LUT_3D_SIZE {size}\n" + "\n".join("%.6f %.6f %.6f" % tuple(x) for x in rows) + "\n")
