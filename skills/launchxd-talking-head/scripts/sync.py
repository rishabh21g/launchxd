#!/usr/bin/env python3
"""Find how far a second camera is offset from the main one, by their sound. Requires NumPy and FFmpeg.

    python sync.py footage/front.mp4 footage/side.mp4
    -> offset 1.734 s: side time = front time + 1.734   (put it in edit.json as "offset")

Both cameras must have recorded sound of the same take (a clap at the start helps). The first
--window seconds are compared. A confidence under about 4 means the match is doubtful: check by eye.
"""

import argparse
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from thlib import die, need  # noqa: E402

RATE = 2000  # onset envelope rate


def onsets(path, start, window):
    need("ffmpeg")
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-ss", str(start), "-t", str(window),
                          "-i", str(path), "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
                         check=True, capture_output=True).stdout
    x = np.frombuffer(raw, "<f4")
    if x.size < 16000:
        die(f"{path} has under a second of sound to compare.")
    hop = 16000 // RATE
    env = np.sqrt(np.mean(x[: x.size // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    env = np.log(env + 1e-4)
    d = np.maximum(0.0, np.diff(env, prepend=env[0]))
    return (d - d.mean()) / (d.std() + 1e-9)


def offset(a, b, window=90.0, start=0.0):
    ea, eb = onsets(a, start, window), onsets(b, start, window)
    n = 1 << int(np.ceil(np.log2(ea.size + eb.size)))
    xc = np.fft.irfft(np.fft.rfft(eb, n) * np.conj(np.fft.rfft(ea, n)), n)
    lag = int(np.argmax(xc))
    peak = xc[lag]
    if lag > n // 2:
        lag -= n
    conf = float((peak - xc.mean()) / (xc.std() + 1e-9))
    return lag / RATE, conf


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("main", help="the camera the cut was made from (angle A)")
    ap.add_argument("other", help="the second camera (angle B)")
    ap.add_argument("--window", type=float, default=90.0, help="seconds to compare (default 90)")
    ap.add_argument("--start", type=float, default=0.0, help="where to start comparing")
    a = ap.parse_args()
    off, conf = offset(a.main, a.other, a.window, a.start)
    print(f"offset {off:.3f} s: {Path(a.other).name} time = {Path(a.main).name} time + {off:.3f}"
          f"   (confidence {conf:.1f})")


if __name__ == "__main__":
    main()
