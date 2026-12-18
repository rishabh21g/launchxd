#!/usr/bin/env python3
"""Cut a talking-head recording tight: pauses, fillers, retakes and false starts come out.

    python cut.py work/words.json --out work/cut.json                 # paper edit, printed
    python cut.py work/words.json --out work/cut.json --render work/rough.mp4
    python cut.py work/words.json --out work/cut.json --drop 4 --keep 7 --remove 31.2-33.0
    python cut.py work/words.json --out work/cut.json --only 2-9      # a test video from one passage

Sentences are numbered in the printout. The later of two takes that start alike is kept, so
tell the speaker to restart the whole sentence after a slip. --drop N removes sentence N,
--keep N restores one the script dropped, --remove A-B removes source seconds.

Each boundary is moved to where the voice actually starts or stops (the audio level, not only the
transcript), padded, and latched to the source frame grid so picture and sound stay in sync.
Pauses up to --pause stay as spoken; longer ones close to the --pad breath. A strong edit of a
fluent speaker lands near 190-230 words a minute with almost no audible breath between sentences.

cut.json: {"source", "fps", "duration", "segments": [{"in", "out", "at"}], "words": [{"w","s","e"}]
on the output timeline, "sentences": [[first, last] word indices], "dropped": [...]}.
"""

import argparse
import math
import re
import subprocess
import sys
from array import array
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from thlib import FILLERS, clock, die, load, need, norm, probe, save, sentences  # noqa: E402

HOP = 0.01  # envelope step, seconds


def envelope(src):
    """RMS level in dB every 10 ms, from a 16 kHz mono decode."""
    need("ffmpeg")
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-i", str(src), "-vn", "-ac", "1",
                          "-ar", "16000", "-f", "s16le", "-"], check=True, capture_output=True).stdout
    pcm = array("h")
    pcm.frombytes(raw[: len(raw) // 2 * 2])
    if sys.byteorder == "big":
        pcm.byteswap()
    n = 160
    env = []
    for i in range(0, len(pcm) - n + 1, n):
        chunk = pcm[i:i + n]
        ms = sum(x * x for x in chunk) / n
        env.append(10 * math.log10(ms / (32768.0 ** 2) + 1e-12))
    return env


def voiced(env):
    """Threshold between the noise floor and speech level."""
    if not env:
        return lambda t: True
    srt = sorted(env)
    floor = srt[int(0.08 * len(srt))]
    loud = srt[int(0.9 * len(srt))]
    thr = floor + max(6.0, 0.28 * (loud - floor))

    def on(t):
        i = int(t / HOP)
        return 0 <= i < len(env) and env[i] > thr
    return on


def refine(seg_s, seg_e, on, lead=0.25, tail=0.3, lo=None, hi=None):
    """Start where the voice starts near the first word, end where it stops after the last.

    lo and hi are where the neighbouring words in the recording end and start. The search never
    crosses them, so a word cut out by hand next to a kept one can't bleed back in.
    """
    s = seg_s
    t = seg_s - lead if lo is None else max(seg_s - lead, min(lo, seg_s))
    while t < seg_e:
        if on(t) and on(t + HOP):
            s = t
            break
        t += HOP
    e = seg_e
    t = seg_e + tail if hi is None else min(seg_e + tail, max(hi, seg_e))
    while t > s:
        if on(t) and on(t - HOP):
            e = t + HOP
            break
        t -= HOP
    return s, e


def settle(words, on):
    """Trust the audio over the transcript: a word ends where the silence after it begins.

    Whisper often stretches a word over the pause that follows it, which hides the pause and,
    without punctuation, the sentence break. Returns the words with corrected ends.
    """
    out = [dict(w) for w in words]
    for a, b in zip(out, out[1:]):
        t = a["s"] + 0.08
        run_start, best = None, (0.0, None)
        while t < b["s"]:
            if not on(t):
                run_start = t if run_start is None else run_start
                if t + HOP - run_start > best[0]:
                    best = (t + HOP - run_start, run_start)
            else:
                run_start = None
            t += HOP
        length, start = best
        if start is not None and length >= 0.2 and start < a["e"]:
            a["e"] = round(max(a["s"] + 0.06, start), 3)
    return out


def retakes(words, sents):
    """Sentences to drop because a later take of the same line follows, with the reason."""
    drop = {}
    toks = [[norm(words[i]["w"]) for i in idx] for idx in sents]
    for a in range(len(sents)):
        ta = [t for t in toks[a] if t]
        if not ta:
            continue
        for b in range(a + 1, min(len(sents), a + 4)):
            tb = [t for t in toks[b] if t]
            k = min(3, len(ta), len(tb))
            if k >= 2 and ta[:k] == tb[:k] and len(ta) <= len(tb) + 3:
                drop[a] = f"retake of {b + 1}"
                break
            if len(ta) <= 6 and len(ta) >= 2 and tb[: len(ta)] == ta:
                drop[a] = f"false start of {b + 1}"
                break
    return drop


def stutters(words, idx):
    """Word indices inside a sentence that repeat the next 1-4 words ('we built, we built it')."""
    out = set()
    toks = [norm(words[i]["w"]) for i in idx]
    i = 0
    while i < len(toks):
        hit = False
        for n in (4, 3, 2, 1):
            if i + 2 * n <= len(toks) and toks[i:i + n] == toks[i + n:i + 2 * n] and all(toks[i:i + n]):
                if n == 1 and toks[i] in {"very", "really", "so", "no", "yes", "bye", "ha"}:
                    continue
                out.update(idx[i:i + n])
                i += n
                hit = True
                break
        if not hit:
            i += 1
    return out


def spans(text):
    out = []
    for part in text or []:
        m = re.fullmatch(r"\s*([\d.]+)\s*-\s*([\d.]+)\s*", part)
        if not m:
            die(f"--remove takes A-B in seconds, got {part!r}.")
        out.append((float(m[1]), float(m[2])))
    return out


def ranges(text, n):
    out = set()
    for part in (text or "").split(","):
        part = part.strip()
        if not part:
            continue
        a, _, b = part.partition("-")
        lo, hi = int(a), int(b or a)
        if not (1 <= lo <= hi <= n):
            die(f"Sentence numbers run 1-{n}, got {part!r}.")
        out.update(range(lo - 1, hi))
    return out


def plan(data, a, on):
    words = data["words"] = settle(data["words"], on)
    sents = sentences(words, pause=0.7)
    reasons = {}
    if not a.keep_retakes:
        reasons.update(retakes(words, sents))
    for i in ranges(",".join(a.drop), len(sents)):
        reasons[i] = "dropped by hand"
    if a.only:
        allowed = ranges(a.only, len(sents))
        for i in range(len(sents)):
            if i not in allowed:
                reasons.setdefault(i, "outside --only")
    for i in ranges(",".join(a.keep), len(sents)):
        reasons.pop(i, None)
    removed = spans(a.remove)

    keep = []  # word indices
    dropped = []
    for si, idx in enumerate(sents):
        text = " ".join(words[i]["w"] for i in idx)
        if si in reasons:
            dropped.append({"n": si + 1, "text": text, "why": reasons[si],
                            "s": words[idx[0]]["s"], "e": words[idx[-1]]["e"]})
            continue
        cut = stutters(words, idx) if not a.keep_retakes else set()
        for i in idx:
            w = words[i]
            bare = norm(w["w"])
            if i in cut:
                dropped.append({"n": si + 1, "text": w["w"], "why": "repeat", "s": w["s"], "e": w["e"]})
            elif bare in FILLERS and not a.keep_fillers:
                dropped.append({"n": si + 1, "text": w["w"], "why": "filler", "s": w["s"], "e": w["e"]})
            elif any(s0 <= (w["s"] + w["e"]) / 2 <= s1 for s0, s1 in removed):
                dropped.append({"n": si + 1, "text": w["w"], "why": "removed by hand", "s": w["s"], "e": w["e"]})
            else:
                keep.append(i)
    if not keep:
        die("Nothing left to keep.", 1)

    # runs of kept words that are contiguous in the recording and closer than --pause
    runs = [[keep[0]]]
    for i in keep[1:]:
        prev = runs[-1][-1]
        if i == prev + 1 and words[i]["s"] - words[prev]["e"] <= a.pause:
            runs[-1].append(i)
        else:
            runs.append([i])

    fps = data["fps"]
    pad_in, pad_out = a.pad
    kept = set(keep)
    segs = []
    for run in runs:
        i0, i1 = run[0], run[-1]
        lo = words[i0 - 1]["e"] if i0 > 0 and i0 - 1 not in kept else None
        hi = words[i1 + 1]["s"] if i1 + 1 < len(words) and i1 + 1 not in kept else None
        s, e = refine(words[i0]["s"], words[i1]["e"], on, lo=lo, hi=hi)
        s = s - pad_in if lo is None else max(s - pad_in, min(lo, s))
        e = e + pad_out if hi is None else min(e + pad_out, max(hi, e))
        segs.append([max(0.0, s), min(data["duration"] or e, e), run])
    # neighbours in the source must not overlap; split the difference
    for x, y in zip(segs, segs[1:]):
        if x[1] > y[0] and y[0] >= x[0]:
            mid = (x[1] + y[0]) / 2
            x[1] = y[0] = mid
    out_segs, out_words, t = [], [], 0.0
    for k, (s, e, run) in enumerate(segs):
        fs, fe = math.floor(s * fps + 1e-6), math.ceil(e * fps - 1e-6)
        if fe <= fs:
            fe = fs + 1
        s, e = fs / fps, fe / fps
        out_segs.append({"in": round(s, 6), "out": round(e, 6), "at": round(t, 6)})
        d = e - s
        for i in run:
            w = words[i]
            ws = min(max(0.0, w["s"] - s), max(0.0, d - 0.08))
            we = min(max(ws + 0.04, w["e"] - s), d)
            out_words.append({"w": w["w"], "s": round(t + ws, 3), "e": round(t + max(we, ws + 0.04), 3)})
        t += e - s
    return out_segs, out_words, dropped, t


def render(src, segs, out, fps):
    need("ffmpeg")
    info = probe(src)
    parts, vs, as_ = [], [], []
    for k, s in enumerate(segs):
        d = s["out"] - s["in"]
        fade = min(0.012, d / 4)
        parts.append(f"[0:v]trim=start={s['in']}:end={s['out']},setpts=PTS-STARTPTS[v{k}]")
        if info["audio"]:
            parts.append(f"[0:a]atrim=start={s['in']}:end={s['out']},asetpts=PTS-STARTPTS,"
                         f"afade=t=in:d={fade},afade=t=out:st={d - fade:.6f}:d={fade}[a{k}]")
        vs.append(f"[v{k}]")
        as_.append(f"[a{k}]")
    n = len(segs)
    if info["audio"]:
        parts.append("".join(v + a for v, a in zip(vs, as_)) + f"concat=n={n}:v=1:a=1[v][a]")
        maps = ["-map", "[v]", "-map", "[a]", "-c:a", "aac", "-b:a", "192k"]
    else:
        parts.append("".join(vs) + f"concat=n={n}:v=1:a=0[v]")
        maps = ["-map", "[v]"]
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-i", str(src),
                    "-filter_complex", ";".join(parts), *maps, "-c:v", "libx264", "-preset", "fast",
                    "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out)], check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("words", help="words.json from transcribe.py")
    ap.add_argument("--out", required=True, help="cut.json to write")
    ap.add_argument("--source", help="the recording, if not the one named in words.json")
    ap.add_argument("--pause", type=float, default=0.3, help="keep pauses up to this long (s, default 0.3)")
    ap.add_argument("--pad", type=lambda x: tuple(float(v) for v in x.split(",")), default=(0.05, 0.09),
                    help="head,tail padding around speech in seconds (default 0.05,0.09)")
    ap.add_argument("--drop", action="append", default=[], help="sentence numbers to remove: 4 or 4-6")
    ap.add_argument("--keep", action="append", default=[], help="sentence numbers to keep anyway")
    ap.add_argument("--only", help="keep only these sentences: 2-9 or 1,3,5")
    ap.add_argument("--remove", action="append", help="source seconds to remove: 31.2-33.0")
    ap.add_argument("--keep-fillers", action="store_true")
    ap.add_argument("--keep-retakes", action="store_true")
    ap.add_argument("--render", help="also write a rough cut MP4")
    ap.add_argument("--fps", type=float, default=30, help="frame grid for a voice-only take (default 30)")
    a = ap.parse_args()

    data = load(a.words)
    src = Path(a.source or data["source"])
    if not src.is_file():
        die(f"The recording is not at {src}. Pass --source.")
    info = probe(src)
    if not info["fps"]:
        # a voice-only take: cut it on a 30 fps grid; compose.py puts a still or cutaways over it
        info["fps"] = float(a.fps)
        if a.render:
            die("--render needs a picture. A voice-only take is heard in compose.py's output.")
    data["fps"] = info["fps"]
    data["duration"] = info["duration"]
    on = voiced(envelope(src))
    segs, out_words, dropped, total = plan(data, a, on)

    sents = sentences(out_words, pause=0.7)
    result = {"source": str(src.resolve()), "fps": info["fps"], "duration": round(total, 6),
              "segments": segs, "words": out_words, "sentences": [[x[0], x[-1]] for x in sents],
              "dropped": dropped}
    save(a.out, result)

    before = data["words"][-1]["e"] - data["words"][0]["s"]
    print(f"Paper edit: {clock(before)} of speech -> {clock(total)}, {len(segs)} segments, "
          f"{60 * len(out_words) / max(total, 0.1):.0f} words a minute.\n")
    all_sents = sentences(data["words"], pause=0.7)
    gone = {d["n"]: d for d in dropped if d["why"] not in ("filler", "repeat", "removed by hand")}
    for n, idx in enumerate(all_sents, 1):
        text = " ".join(data["words"][i]["w"] for i in idx)
        if n in gone:
            print(f"  {n:>3}  --  {text}   [{gone[n]['why']}]")
        else:
            print(f"  {n:>3}  {clock(data['words'][idx[0]]['s'])}  {text}")
    small = [d for d in dropped if d["why"] in ("filler", "repeat", "removed by hand")]
    if small:
        print("\n  also out: " + ", ".join(f"{d['text']!r} ({d['why']}, {clock(d['s'])})" for d in small))
    long_ = [(clock(x["s"]), clock(y["s"])) for x, y in zip(out_words, out_words[1:]) if y["s"] - x["e"] > 0.45]
    if long_:
        print("\n  pauses over 0.45 s remain at: " + ", ".join(p for _, p in long_))
    print(f"\n-> {a.out}")
    if a.render:
        render(src, segs, a.render, info["fps"])
        print(f"-> {a.render}")


if __name__ == "__main__":
    main()
