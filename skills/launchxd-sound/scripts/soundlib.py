"""Shared helpers for the sound scripts: decoding, loudness, peaks, speech and joins. NumPy and FFmpeg."""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction
from pathlib import Path

os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")
import numpy as np

RATE = 48000
STEP = RATE // 10  # loudness is counted in steps of 100 ms

# What each kind of film aims at. `lufs` is the target, `range` what passes, `under` how far the music sits below a voice
# while it speaks (LU), `open` how far below the voice's level where nobody speaks, `hole` the seconds of dead silence
# inside the film that count as a fault. references/mix.md says why.
KINDS = {
    "launch": dict(lufs=-16, range=(-22, -13.5), under=(8, 12), open=3, hole=0.7),
    "talking-head": dict(lufs=-14, range=(-17, -13), under=(16, 22), open=10, hole=0.3),
    "tutorial": dict(lufs=-14, range=(-17, -13), under=(20, 26), open=16, hole=0.3),
    "vlog": dict(lufs=-14, range=(-17, -13), under=(14, 20), open=5, hole=0.3),
    "cinematic": dict(lufs=-18, range=(-24, -14), under=(10, 18), open=4, hole=1.0),
}


def die(msg, code=2):
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def need():
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            die(f"{tool} was not found. Install FFmpeg (brew install ffmpeg, apt install ffmpeg).")


def run(cmd):
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode:
        die(f"{cmd[0]} failed: {(r.stderr.strip().splitlines() or ['no reason given'])[-1]}")
    return r


def db(x):
    """Linear gain to decibels, with silence at -120."""
    return float(20 * np.log10(max(float(x), 1e-6)))


def gain(d):
    return float(10 ** (d / 20))


def clock(t):
    m, s = divmod(max(0.0, t), 60)
    return f"{int(m)}:{s:05.2f}"


def probe(path):
    """Length in seconds, the picture's fps and length (None without one) and the number of sound channels (0: none)."""
    need()
    if not Path(path).is_file():
        die(f"There is no file at {path}.")
    data = json.loads(run(["ffprobe", "-v", "error", "-show_entries",
                           "stream=codec_type,channels,avg_frame_rate,r_frame_rate,duration:stream_disposition=attached_pic"
                           ":format=duration", "-of", "json", path]).stdout)
    total = float(data.get("format", {}).get("duration") or 0)
    out = {"seconds": total, "fps": None, "picture": None, "channels": 0}
    for s in data.get("streams", []):
        if s["codec_type"] == "audio" and not out["channels"]:
            out["channels"] = int(s.get("channels") or 0)
        if s["codec_type"] == "video" and out["fps"] is None and not s.get("disposition", {}).get("attached_pic"):
            rate = s.get("avg_frame_rate") or "0/0"
            rate = s.get("r_frame_rate") if rate.startswith("0/") else rate
            out["fps"] = float(Fraction(rate)) if rate and not rate.endswith("/0") else 30.0
            out["picture"] = float(s.get("duration") or total)
    return out


class Work:
    """A temporary folder for sound too long to hold in memory. Deleted at the end."""

    def __enter__(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="launchxd-sound-")
        self.dir, self.count = Path(self.tmp.name), 0
        return self

    def __exit__(self, *_):
        self.tmp.cleanup()

    def file(self, ext):
        self.count += 1
        return self.dir / f"{self.count}{ext}"

    def blank(self, n):
        return np.memmap(self.file(".raw"), dtype=np.float32, mode="w+", shape=(max(1, n), 2))

    def decode(self, path, start=0.0, seconds=None, chain="", stereo=False):
        """The first sound track at 48 kHz as (samples, channels). Mono stays mono unless `stereo` is asked for."""
        ch = probe(path)["channels"]
        if not ch:
            die(f"{path} has no sound.")
        ch = min(ch, 2)
        raw = self.file(".raw")
        # first_pts keeps a track that starts after the picture in its place
        af = f"aresample={RATE}:async=1:first_pts=0" + (f",{chain}" if chain else "")
        run(["ffmpeg", "-v", "error", "-nostdin", "-y", *(["-ss", f"{start:.6f}"] if start else []),
             *(["-t", f"{seconds:.6f}"] if seconds is not None else []), "-i", path, "-map", "0:a:0", "-af", af,
             "-ac", ch, "-ar", RATE, "-f", "f32le", raw])
        if raw.stat().st_size < 4 * ch:
            die(f"{path} has no sound at {start:g} s.")
        x = np.memmap(raw, dtype=np.float32, mode="r").reshape(-1, ch)
        return np.broadcast_to(x, (len(x), 2)) if stereo and ch == 1 else x


# ---------------------------------------------------------------- loudness (ITU-R BS.1770, coefficients for 48 kHz)

SHELF = ([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585])
LOW_CUT = ([1, -2, 1], [1, -1.99004745483398, 0.99007225036621])


def _k_response(n):
    z = np.exp(-2j * np.pi * np.arange(n // 2 + 1) / n)
    h = np.ones_like(z)
    for b, a in (SHELF, LOW_CUT):
        h *= np.polyval(b[::-1], z) / np.polyval(a[::-1], z)
    return h


def steps(x):
    """K-weighted power of every whole 100 ms, summed over the channels."""
    n = len(x) // STEP
    if not n:
        return np.zeros(0)
    out, block, lead = np.zeros(n), 100, RATE // 2
    size = 1 << int(np.ceil(np.log2(block * STEP + 2 * lead)))
    h = _k_response(size)
    for i in range(0, n, block):
        k = min(block, n - i)
        a = i * STEP
        before = min(a, lead)
        for c in range(x.shape[1]):
            y = np.fft.irfft(np.fft.rfft(np.asarray(x[a - before:a + k * STEP, c], np.float64), size) * h, size)
            out[i:i + k] += (y[before:before + k * STEP].reshape(k, STEP) ** 2).mean(1)
    return out


def lufs(power):
    return -0.691 + 10 * np.log10(np.maximum(power, 1e-12))


def integrated(p):
    """Gated loudness of 100 ms steps: windows of 400 ms, 75 % overlap, gates at -70 LUFS and 10 LU below the rest."""
    if len(p) < 4:
        return -70.0
    blocks = np.convolve(p, np.ones(4) / 4, "valid")
    loud = blocks[lufs(blocks) > -70]
    if not len(loud):
        return -70.0
    loud = loud[lufs(loud) > lufs(loud.mean()) - 10]
    return float(lufs(loud.mean()))


def true_peak(x):
    """The peak between the samples in dBTP, found at four times the rate round the loudest places."""
    size, edge = 4096, 256
    tops = [np.abs(x[i:i + size]).max() for i in range(0, len(x), size)]
    top = max(tops, default=0)
    if top <= 0:
        return -120.0
    best = float(top)
    for k in np.flatnonzero(np.array(tops) > top * 0.6):
        a = max(0, k * size - edge)
        part = np.asarray(x[a:k * size + size + edge], np.float64)
        spec = np.fft.rfft(part, axis=0)
        up = np.fft.irfft(spec, 4 * len(part), axis=0) * 4
        keep = up[4 * (k * size - a):4 * (k * size - a + size)]
        best = max(best, float(np.abs(keep).max(initial=0)))
    return db(best)


def levels(x, ms=10):
    """RMS of every whole window of `ms`, the louder channel."""
    n = RATE * ms // 1000
    k = len(x) // n
    out = np.zeros(k)
    for i in range(0, k, 6000):
        part = np.asarray(x[i * n:min(k, i + 6000) * n], np.float64).reshape(-1, n, x.shape[1])
        out[i:i + len(part)] = np.sqrt((part ** 2).mean(1)).max(1)
    return out


# ---------------------------------------------------------------- speech, words and cuts

def runs(yes):
    """[first, end) of every stretch of True."""
    edge = np.flatnonzero(np.diff(np.concatenate(([0], np.asarray(yes, np.int8), [0]))))
    return list(zip(edge[::2].tolist(), edge[1::2].tolist()))


def join_spans(spans, gap, shortest=0.0):
    out = []
    for a, b in sorted(spans):
        if out and a - out[-1][1] < gap:
            out[-1][1] = max(b, out[-1][1])
        else:
            out.append([a, b])
    return [(a, b) for a, b in out if b - a >= shortest]


def speech(x):
    """Stretches of a voice recording that are louder than its own background, or None when nothing stands out."""
    lv = 20 * np.log10(np.maximum(levels(x, 20), 1e-6))
    if not len(lv) or lv.max() < -60:
        return None
    top, floor = np.percentile(lv, 95), max(np.percentile(lv, 5), -80)
    if top - floor < 9:
        return None
    on = lv > max(top - 25, floor + 0.4 * (top - floor))
    return join_spans([(a / 50, b / 50) for a, b in runs(on)], 0.3, 0.08)


def read_cut(path, fps):
    """The segments of a kit film's cut.ts with their place in the film, in seconds."""
    text = re.sub(r"//[^\n]*|/\*.*?\*/", "", Path(path).read_text("utf8"), flags=re.S)
    m = re.search(r"\bCUT\b[^=]*=\s*\[(.*?)\]\s*(?:as const)?\s*;?", text, re.S)
    if not m:
        die(f"{path} has no CUT list.")
    out, seconds, start = [], 0.0, 0
    for body in re.findall(r"\{([^}]*)\}", m[1]):
        v = {k: float(n) for k, n in re.findall(r"(\w+)\s*:\s*(-?[\d.]+)", body)}
        speed = v.get("speed", 1.0)
        if "from" not in v or "to" not in v or v["to"] <= v["from"] or speed <= 0:
            continue
        seconds += (v["to"] - v["from"]) / speed
        end = int(seconds * fps + 0.5)
        if end > start:
            out.append(dict(source=(v["from"], v["to"]), speed=speed, start=start / fps, end=end / fps))
        start = end
    return out


def read_words(path, placed=None):
    """[(from, to, word)] in film seconds. Takes the kit's words.json (source seconds, so it needs the cut) and the
    talking-head words.json or cut.json (`words` with w, s and e)."""
    data = json.loads(Path(path).read_text("utf8"))
    rows = data.get("words", []) if isinstance(data, dict) else data
    out = []
    for w in rows:
        a, b = w.get("from", w.get("s")), w.get("to", w.get("e"))
        if a is None or b is None:
            die(f"{path} has words without times.")
        text = w.get("text", w.get("w", ""))
        if placed is None:
            out.append((float(a), float(b), text))
            continue
        for p in placed:
            f, t = max(a, p["source"][0]), min(b, p["source"][1])
            if t > f:
                at = [min(p["end"], p["start"] + (s - p["source"][0]) / p["speed"]) for s in (f, t)]
                out.append((at[0], at[1], text))
    return sorted(out)


def said(words, gap=0.3):
    return join_spans([(a, b) for a, b, _ in words], gap)


def step_mask(spans, n):
    """Which 100 ms steps lie wholly inside the spans."""
    on = np.zeros(n, bool)
    for a, b in spans:
        on[int(np.ceil(a * 10 - 1e-6)):max(0, int(b * 10 + 1e-6))] = True
    return on
