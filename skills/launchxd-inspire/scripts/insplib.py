"""Shared helpers for the inspire scripts: probing, decoding, colour science and small images.

Standard library, NumPy and FFmpeg only. Nothing here touches the network.
"""

import json
import shutil
import subprocess as sp
from pathlib import Path

try:
    import numpy as np
except ImportError:  # grab.py runs on the standard library alone
    np = None

VIDEO = {".mp4", ".mov", ".m4v", ".webm", ".mkv", ".gif"}
IMAGE = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".bmp"}


def need(tool):
    if not shutil.which(tool):
        raise SystemExit(f"{tool} is not on PATH. Install FFmpeg 6+ (macOS: brew install ffmpeg).")


def _rate(text):
    try:
        n, d = str(text).split("/")
        return float(n) / float(d) if float(d) else 0.0
    except (ValueError, ZeroDivisionError):
        return 0.0


def probe(path):
    """Width, height, fps, duration and audio of a movie or picture."""
    need("ffprobe")
    path = Path(path)
    run = sp.run(["ffprobe", "-v", "error", "-show_entries",
                  "stream=codec_type,width,height,avg_frame_rate,r_frame_rate,duration"
                  ":stream_side_data=rotation:format=duration",
                  "-of", "json", str(path)], capture_output=True, text=True)
    if run.returncode:
        raise SystemExit(f"Can't read {path}: {run.stderr.strip()}")
    m = json.loads(run.stdout or "{}")
    streams = m.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    if v is None:
        raise SystemExit(f"{path} has no picture.")
    w, h = int(v["width"]), int(v["height"])
    if any(int(float(d.get("rotation", 0))) % 180 for d in v.get("side_data_list", []) or []):
        w, h = h, w
    fps = _rate(v.get("avg_frame_rate")) or _rate(v.get("r_frame_rate"))
    try:
        dur = float(m.get("format", {}).get("duration") or v.get("duration") or 0)
    except ValueError:
        dur = 0.0
    still = path.suffix.lower() in IMAGE or dur <= 0 or fps <= 0
    return {"path": str(path), "width": w, "height": h, "fps": 0.0 if still else round(fps, 3),
            "duration": 0.0 if still else round(dur, 3), "still": still,
            "audio": any(s.get("codec_type") == "audio" for s in streams)}


def aspect(w, h):
    """The nearest common name for a frame shape."""
    named = {"16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1.0, "4:5": 4 / 5, "5:4": 5 / 4, "4:3": 4 / 3,
             "3:4": 3 / 4, "21:9": 21 / 9, "2:3": 2 / 3, "3:2": 3 / 2, "1.91:1": 1.91}
    r = w / h
    name, val = min(named.items(), key=lambda kv: abs(kv[1] - r))
    return name if abs(val - r) / val < 0.03 else f"{r:.2f}:1"


def fit(w, h, long_side):
    """Even dimensions with the given long side."""
    s = long_side / max(w, h)
    return max(2, int(round(w * s / 2)) * 2), max(2, int(round(h * s / 2)) * 2)


def decode(path, size, fps=None, start=None, end=None, limit=None):
    """Yield RGB frames at `size`, `fps` per second, between start and end seconds."""
    need("ffmpeg")
    w, h = size
    cmd = ["ffmpeg", "-v", "error", "-nostdin"]
    if start:
        cmd += ["-ss", f"{start:.3f}"]
    cmd += ["-i", str(path)]
    if end is not None:
        cmd += ["-t", f"{max(0.04, end - (start or 0)):.3f}"]
    vf = (f"fps={fps}," if fps else "") + f"scale={w}:{h}:flags=area,format=rgb24"
    cmd += ["-vf", vf, "-an"] + (["-frames:v", str(limit)] if limit else [])
    cmd += ["-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    n = w * h * 3
    proc = sp.Popen(cmd, stdout=sp.PIPE)
    try:
        while True:
            buf = proc.stdout.read(n)
            if len(buf) < n:
                break
            yield np.frombuffer(buf, np.uint8).reshape(h, w, 3)
    finally:
        if proc.poll() is None:
            proc.kill()  # stopped early on purpose; spare the broken-pipe noise
        proc.stdout.close()
        proc.wait()


def frame_at(path, t, size):
    """One frame at t seconds (a picture ignores t)."""
    for f in decode(path, size, start=t if t > 0 else None, limit=1):
        return f
    for f in decode(path, size, limit=1):  # past the end: the first frame is better than nothing
        return f
    raise SystemExit(f"No picture at {t:.2f}s in {path}")


def write_image(arr, path):
    """Save an RGB array as JPEG or PNG with FFmpeg."""
    need("ffmpeg")
    arr = np.ascontiguousarray(arr, dtype=np.uint8)
    h, w = arr.shape[:2]
    if w % 2 or h % 2:  # some encoders want even sizes
        arr = np.pad(arr, ((0, h % 2), (0, w % 2), (0, 0)), mode="edge")
        h, w = arr.shape[:2]
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
           "-i", "-", "-frames:v", "1"]
    if str(path).lower().endswith((".jpg", ".jpeg")):
        cmd += ["-q:v", "3"]
    sp.run(cmd + ["-update", "1", str(path)], input=arr.tobytes(), check=True)


def resize(img, w, h):
    """Area-average downscale (also fine for small upscales)."""
    H, W = img.shape[:2]
    if (W, H) == (w, h):
        return img
    if w > W or h > H:
        ys = (np.arange(h) * H / h).astype(int)
        xs = (np.arange(w) * W / w).astype(int)
        return img[ys][:, xs]
    ys = np.linspace(0, H, h + 1).astype(int)
    xs = np.linspace(0, W, w + 1).astype(int)
    c = np.pad(img.astype(np.float64).cumsum(0).cumsum(1), ((1, 0), (1, 0), (0, 0)))
    s = (c[ys[1:]][:, xs[1:]] - c[ys[:-1]][:, xs[1:]] - c[ys[1:]][:, xs[:-1]] + c[ys[:-1]][:, xs[:-1]])
    area = np.outer(ys[1:] - ys[:-1], xs[1:] - xs[:-1])[..., None]
    return (s / np.maximum(area, 1)).round().clip(0, 255).astype(np.uint8)


# ---- colour -------------------------------------------------------------------------------

def srgb_to_lab(rgb):
    """sRGB in 0..1 (any shape ending in 3) to CIE Lab, D65."""
    rgb = np.asarray(rgb, np.float64)
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    m = np.array([[0.4124564, 0.3575761, 0.1804375],
                  [0.2126729, 0.7151522, 0.0721750],
                  [0.0193339, 0.1191920, 0.9503041]])
    xyz = lin @ m.T / np.array([0.95047, 1.0, 1.08883])
    e = 216 / 24389
    f = np.where(xyz > e, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def lab_to_srgb(lab):
    lab = np.asarray(lab, np.float64)
    fy = (lab[..., 0] + 16) / 116
    fx = fy + lab[..., 1] / 500
    fz = fy - lab[..., 2] / 200
    e = 6 / 29
    f = np.stack([fx, fy, fz], -1)
    xyz = np.where(f > e, f ** 3, 3 * e * e * (f - 4 / 29)) * np.array([0.95047, 1.0, 1.08883])
    m = np.array([[3.2404542, -1.5371385, -0.4985314],
                  [-0.9692660, 1.8760108, 0.0415560],
                  [0.0556434, -0.2040259, 1.0572252]])
    lin = np.clip(xyz @ m.T, 0, 1)
    return np.where(lin <= 0.0031308, 12.92 * lin, 1.055 * lin ** (1 / 2.4) - 0.055)


def delta_e(lab1, lab2):
    """CIEDE2000 colour difference. Arrays broadcast; returns floats."""
    L1, a1, b1 = np.moveaxis(np.asarray(lab1, np.float64), -1, 0)
    L2, a2, b2 = np.moveaxis(np.asarray(lab2, np.float64), -1, 0)
    C1, C2 = np.hypot(a1, b1), np.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - np.sqrt(Cm ** 7 / (Cm ** 7 + 25.0 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = np.hypot(a1p, b1), np.hypot(a2p, b2)
    h1p = np.degrees(np.arctan2(b1, a1p)) % 360
    h2p = np.degrees(np.arctan2(b2, a2p)) % 360
    dLp = L2 - L1
    dCp = C2p - C1p
    dh = h2p - h1p
    dh = np.where(dh > 180, dh - 360, np.where(dh < -180, dh + 360, dh))
    dh = np.where(C1p * C2p == 0, 0, dh)
    dHp = 2 * np.sqrt(C1p * C2p) * np.sin(np.radians(dh / 2))
    Lpm = (L1 + L2) / 2
    Cpm = (C1p + C2p) / 2
    hs = h1p + h2p
    hpm = np.where(C1p * C2p == 0, hs,
                   np.where(np.abs(h1p - h2p) <= 180, hs / 2,
                            np.where(hs < 360, (hs + 360) / 2, (hs - 360) / 2)))
    T = (1 - 0.17 * np.cos(np.radians(hpm - 30)) + 0.24 * np.cos(np.radians(2 * hpm))
         + 0.32 * np.cos(np.radians(3 * hpm + 6)) - 0.20 * np.cos(np.radians(4 * hpm - 63)))
    dtheta = 30 * np.exp(-(((hpm - 275) / 25) ** 2))
    Rc = 2 * np.sqrt(Cpm ** 7 / (Cpm ** 7 + 25.0 ** 7))
    Sl = 1 + 0.015 * (Lpm - 50) ** 2 / np.sqrt(20 + (Lpm - 50) ** 2)
    Sc = 1 + 0.045 * Cpm
    Sh = 1 + 0.015 * Cpm * T
    Rt = -np.sin(np.radians(2 * dtheta)) * Rc
    return np.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


def hex_of(rgb01):
    r, g, b = (int(round(float(x) * 255)) for x in np.clip(rgb01, 0, 1))
    return f"#{r:02X}{g:02X}{b:02X}"


def rgb_of(hexstr):
    h = hexstr.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"not a hex colour: {hexstr}")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float64) / 255


def lab_of_hex(hexstr):
    return srgb_to_lab(rgb_of(hexstr))


def luminance(hexstr):
    c = rgb_of(hexstr)
    lin = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return float(lin @ [0.2126, 0.7152, 0.0722])


def contrast(a, b):
    """WCAG contrast ratio between two hex colours."""
    la, lb = sorted((luminance(a), luminance(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


def kmeans(x, k, iters=16, seed=7):
    """Plain k-means with k-means++ seeding. Returns centres and labels."""
    x = np.asarray(x, np.float64)
    k = max(1, min(k, len(x)))
    rng = np.random.default_rng(seed)
    centres = [x[rng.integers(len(x))]]
    d2 = ((x - centres[0]) ** 2).sum(1)
    for _ in range(1, k):
        if d2.sum() <= 0:
            break
        centres.append(x[rng.choice(len(x), p=d2 / d2.sum())])
        d2 = np.minimum(d2, ((x - centres[-1]) ** 2).sum(1))
    c = np.array(centres)
    labels = np.zeros(len(x), int)
    for _ in range(iters):
        dist = ((x[:, None, :] - c[None]) ** 2).sum(-1)
        labels = dist.argmin(1)
        new = np.array([x[labels == i].mean(0) if np.any(labels == i) else c[i] for i in range(len(c))])
        if np.allclose(new, c, atol=1e-3):
            c = new
            break
        c = new
    return c, labels


# ---- a tiny bitmap font for labels on contact sheets (no Pillow needed) --------------------

_GLYPHS = {
    "0": "111101101101111", "1": "010110010010111", "2": "111001111100111", "3": "111001111001111",
    "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001001001001",
    "8": "111101111101111", "9": "111101111001111", "A": "010101111101101", "B": "110101110101110",
    "C": "011100100100011", "D": "110101101101110", "E": "111100110100111", "F": "111100110100100",
    "N": "110101101101101", "R": "110101110101101", "W": "101101111111101", "S": "011100010001110",
    "T": "111010010010010", "O": "111101101101111", "X": "101101010101101", ".": "000000000000010",
    ":": "000010000010000", "#": "010111010111010", "-": "000000111000000", "/": "001001010100100",
    "%": "101001010100101", " ": "000000000000000", "G": "011100101101011", "H": "101101111101101",
    "I": "111010010010111", "J": "001001001101010", "K": "101101110101101", "L": "100100100100111",
    "M": "101111101101101", "P": "110101110100100", "Q": "010101101110011", "U": "101101101101111",
    "V": "101101101101010", "Y": "101101010010010", "Z": "111001010100111",
}


def stamp(img, text, x, y, scale=2, ink=(255, 255, 255), bg=(0, 0, 0)):
    """Draw short upper-case text (digits, hex, a few letters) onto img in place."""
    text = str(text).upper()
    gw, gh = 4 * scale, 5 * scale
    W = len(text) * gw + scale
    H = gh + 2 * scale
    y0, x0 = max(0, y), max(0, x)
    y1, x1 = min(img.shape[0], y + H), min(img.shape[1], x + W)
    if y1 <= y0 or x1 <= x0:
        return img
    if bg is not None:
        img[y0:y1, x0:x1] = bg
    for i, ch in enumerate(text):
        bits = _GLYPHS.get(ch, _GLYPHS[" "])
        for r in range(5):
            for c in range(3):
                if bits[r * 3 + c] == "1":
                    yy, xx = y + scale + r * scale, x + scale + i * gw + c * scale
                    img[max(0, yy):max(0, min(img.shape[0], yy + scale)),
                        max(0, xx):max(0, min(img.shape[1], xx + scale))] = ink
    return img


def grid(tiles, cols, gap=4, bg=(18, 18, 20)):
    """Lay same-size tiles out in rows."""
    th, tw = tiles[0].shape[:2]
    rows = (len(tiles) + cols - 1) // cols
    sheet = np.full((rows * th + (rows + 1) * gap, cols * tw + (cols + 1) * gap, 3), bg, np.uint8)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        y, x = gap + r * (th + gap), gap + c * (tw + gap)
        sheet[y:y + th, x:x + tw] = t
    return sheet


def media_in(folder):
    """Movies and pictures in a grabbed folder, in order, without thumbnails."""
    folder = Path(folder)
    items = [p for p in sorted(folder.iterdir())
             if p.suffix.lower() in VIDEO | IMAGE and not p.name.startswith(("thumb", "."))]
    return [p for p in items if p.suffix.lower() in VIDEO] + [p for p in items if p.suffix.lower() in IMAGE]
