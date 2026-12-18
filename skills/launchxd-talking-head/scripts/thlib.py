"""Shared helpers for the talking-head scripts. Standard library only."""

import json
import re
import shutil
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

END = re.compile(r"[.?!…]+[\"')\]]*$")
SOFT = re.compile(r"[,;:—–]+[\"')\]]*$")
FILLERS = {"um", "uh", "uhm", "umm", "erm", "er", "ah", "hmm", "mm", "mhm"}


def die(msg, code=2):
    print(msg, file=sys.stderr)
    raise SystemExit(code)


def need(tool):
    if not shutil.which(tool):
        die(f"{tool} was not found. Install FFmpeg (brew install ffmpeg, apt install ffmpeg).")


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


def norm(word):
    """Lower-case letters and digits only, so 'Context.dev,' and 'context dev' compare."""
    return re.sub(r"[^0-9a-z]+", "", word.lower().replace("’", "'"))


def probe(path):
    """Width, height, fps (float), exact fps (Fraction), duration and whether there is audio."""
    need("ffprobe")
    out = run([
        "ffprobe", "-v", "error", "-show_entries",
        "stream=codec_type,width,height,avg_frame_rate,r_frame_rate:stream_side_data=rotation"
        ":format=duration", "-of", "json", str(path),
    ]).stdout
    data = json.loads(out)
    info = {"width": None, "height": None, "fps": None, "rate": None, "audio": False,
            "duration": float(data.get("format", {}).get("duration") or 0)}
    for s in data.get("streams", []):
        if s.get("codec_type") == "audio":
            info["audio"] = True
        if s.get("codec_type") == "video" and info["width"] is None:
            w, h = s.get("width"), s.get("height")
            rot = 0
            for side in s.get("side_data_list") or []:
                rot = int(side.get("rotation", 0) or 0)
            if abs(rot) in (90, 270):
                w, h = h, w
            rate = s.get("avg_frame_rate") or s.get("r_frame_rate") or "0/1"
            if rate in ("0/0", "0/1"):
                rate = s.get("r_frame_rate") or "30/1"
            fr = Fraction(rate)
            info.update(width=w, height=h, rate=fr, fps=float(fr))
    return info


def load(path):
    return json.loads(Path(path).read_text("utf8"))


def save(path, data):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", "utf8")


def sentences(words, pause=1.0):
    """Group word dicts {w,s,e} into sentences: end punctuation or a long pause closes one.

    A pause-closed sentence whose remainder is one or two words that end the sentence (a word
    the transcriber stamped after the pause) is merged back, so it is not cut as a line of its own.
    """
    out, cur, by_pause = [], [], []
    for i, w in enumerate(words):
        if cur and w["s"] - words[i - 1]["e"] > pause:
            out.append(cur)
            by_pause.append(True)
            cur = []
        cur.append(i)
        if END.search(w["w"]):
            out.append(cur)
            by_pause.append(False)
            cur = []
    if cur:
        out.append(cur)
        by_pause.append(False)
    merged = []
    for k, idx in enumerate(out):
        if merged and k and by_pause[k - 1] and len(idx) <= 2 and END.search(words[idx[-1]]["w"]):
            merged[-1] = merged[-1] + idx
        else:
            merged.append(idx)
    return merged


def clock(t):
    m, s = divmod(max(0.0, t), 60)
    return f"{int(m):02d}:{s:05.2f}"


def match_times(text, words, t0, t1, slack=0.6):
    """Times at which each token of `text` is spoken between t0 and t1 (output seconds).

    Tokens not found in the transcript are spread between their found neighbours, so a
    rewritten or shortened on-screen line still lands near the voice.
    """
    tokens = [t for t in re.split(r"\s+", text.strip()) if t]
    pool = [w for w in words if t0 - slack <= w["s"] <= t1 + slack]
    times, j, found = [], 0, False
    for tok in tokens:
        key = norm(tok)
        hit = None
        for k in range(j, len(pool) if not found else min(len(pool), j + 8)):
            pk = norm(pool[k]["w"])
            if key and pk and (pk == key or (len(key) > 3 and (pk.startswith(key) or key.startswith(pk)))):
                hit = k
                break
        if hit is None:
            times.append(None)
        else:
            times.append(max(t0, pool[hit]["s"]))
            j, found = hit + 1, True
    # fill gaps evenly
    known = [(i, t) for i, t in enumerate(times) if t is not None]
    if not known:
        span = max(0.2, min(t1 - t0, 0.32 * len(tokens)))
        return tokens, [t0 + span * i / max(1, len(tokens)) for i in range(len(tokens))]
    first_i, first_t = known[0]
    for i in range(first_i):
        times[i] = max(t0, first_t - 0.18 * (first_i - i))
    for (a, ta), (b, tb) in zip(known, known[1:]):
        for i in range(a + 1, b):
            times[i] = ta + (tb - ta) * (i - a) / (b - a)
    last_i, last_t = known[-1]
    for i in range(last_i + 1, len(tokens)):
        times[i] = min(t1, last_t + 0.22 * (i - last_i))
    return tokens, times
