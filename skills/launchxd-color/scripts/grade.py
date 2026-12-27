"""Grade a video into a new file, or look at the grade first. The original is never changed; the sound is copied as it is.
Requires NumPy and FFmpeg.

    python grade.py film.mp4 --look clean --stills 2,9.5,31 --out work/grade.png     # before on the left, after on the right
    python grade.py film.mp4 --set exposure=0.3 --set temperature=-0.2 --out out/film-graded.mp4
    python grade.py --recipe grade.json --plan                                       # what it would do, writes nothing
    python grade.py --recipe grade.json

grade.json: { "video": "film.mp4", "out": "out/film-graded.mp4", "correct": { "exposure": 0.3 }, "look": "clean",
              "shots": [{ "from": 0, "to": 4.2, "exposure": 0.2 }] }
"""

import argparse
import json
import os
import tempfile
from pathlib import Path

import numpy as np

import colorlib as cl


def read(o):
    r = json.loads(Path(o.recipe).read_text(encoding="utf-8")) if o.recipe else {}
    if extra := set(r) - {"video", "out", "correct", "look", "shots"}:
        cl.die(f"The recipe has something that is not known: {', '.join(sorted(extra))}.")
    video, out = o.video or r.get("video"), o.out or r.get("out")
    if not video:
        cl.die("Say which video to grade.")
    correct = dict(r.get("correct", {}))
    for pair in o.set or []:
        key, _, value = pair.partition("=")
        try:
            correct[key] = value if key == "lut" else json.loads(value)
        except ValueError:
            cl.die(f"{pair} could not be read. Write it as exposure=0.3.")
    look = o.look or r.get("look") or "natural"
    if isinstance(look, str) and look not in cl.LOOKS:
        cl.die(f"There is no look named {look}. There are: {', '.join(cl.LOOKS)}.")
    look = cl.clean(cl.LOOKS[look] if isinstance(look, str) else look, "the look")
    correct = cl.clean(correct, "the correction")
    parts, last = [], 0.0
    for s in r.get("shots", []):
        a, b = s.get("from"), s.get("to")
        if not (isinstance(a, (int, float)) and isinstance(b, (int, float)) and last <= a < b):
            cl.die("Every shot needs a from and a to in seconds, in order and not overlapping.")
        parts.append((a, b, cl.over(cl.over(correct, cl.clean({k: v for k, v in s.items() if k not in ("from", "to")}, f"the shot at {a}")), look)))
        last = b
    return video, out, cl.over(correct, look), parts


def chain(p, whole, parts, folder):
    """The filters: one LUT for the film, or one for each stretch. Times are compared as `from <= t < to`, so no frame gets two."""
    def lut(g, name, when=""):
        cl.write_cube(folder / name, g)
        return f"lut3d=file={name}:interp=tetrahedral{when}"

    # half a frame early: a time written as 4.2 and a frame at 4.2000 or 4.1999 are the same moment
    slack = 0.5 / p["fps"]
    between = lambda a, b: f"gte(t,{max(0, a - slack):.5f})*lt(t,{b - slack:.5f})"
    steps = [lut(g, f"s{i}.cube", f":enable='{between(a, b)}'") for i, (a, b, g) in enumerate(parts) if g]
    if whole:
        rest = f":enable='not({'+'.join(between(a, b) for a, b, _ in parts)})'" if parts else ""
        steps.append(lut(whole, "all.cube", rest))
    return [cl.to_rgb(p), "format=gbrp16le", *steps]


def streams(path, kind):
    return cl.run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-map", f"0:{kind}?", "-c", "copy", "-f", "streamhash", "-"])[0] if kind == "a" else \
        cl.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0", path])[0].strip().strip(",")


def stills(video, p, whole, parts, times, out):
    rows = []
    for t in times:
        f = cl.frame(video, p, t, 640)
        if f is None:
            cl.die(f"There is no frame at {t} s.")
        g = next((g for a, b, g in parts if a <= t < b), whole)
        rows.append(np.concatenate([f, np.ones((f.shape[0], 6, 3)), cl.apply(f, g)], 1))
        rows.append(np.ones((6, rows[0].shape[1], 3)))
    sheet = (np.concatenate(rows[:-1]) * 255 + 0.5).astype(np.uint8)
    out.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="launchxd-color-") as d:
        raw = Path(d) / "sheet.rgb"
        raw.write_bytes(sheet.tobytes())
        cl.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{sheet.shape[1]}x{sheet.shape[0]}", "-i", raw, "-frames:v", "1", "-update", "1", out])
    print(f"{out}: before on the left, after on the right, top to bottom at {', '.join(f'{t:g}' for t in times)} s")


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("video", nargs="?")
    a.add_argument("--recipe")
    a.add_argument("--look", choices=list(cl.LOOKS))
    a.add_argument("--set", action="append", metavar="NAME=VALUE")
    a.add_argument("--stills", help="seconds, with commas: a before and after picture instead of a video")
    a.add_argument("--plan", action="store_true")
    a.add_argument("--cube", help="write the grade as a .cube LUT for another program")
    a.add_argument("--out")
    o = a.parse_args()
    video, out, whole, parts = read(o)
    p = cl.probe(video)
    if p["hdr"] or p["wide"]:
        cl.die("This is an HDR or wide-colour video. Graded as if it were ordinary it turns grey or garish: make an SDR, BT.709 copy first.")
    if o.cube:
        if parts:
            cl.die("A LUT cannot know the time, so a grade with shots cannot be one.")
        cl.write_cube(o.cube, whole)
        return print(o.cube)
    if o.plan:
        print(f"{video} -> {out or '(no out given)'}\nwhole film: {json.dumps(whole) if whole else 'unchanged'}")
        for s, e, g in parts:
            print(f"{cl.clock(s)}-{cl.clock(e)}: {json.dumps(g) if g else 'unchanged'}")
        return
    if o.stills:
        return stills(video, p, whole, parts, [float(t) for t in o.stills.split(",")], Path(out or "work/grade.png"))
    if not out:
        cl.die("Say where the new video goes, with --out.")
    if not whole and not any(g for *_, g in parts):
        cl.die("This grade changes nothing, and a needless encode only costs quality. No file was made.", 1)
    out = Path(out).resolve()
    if out.exists():
        cl.die(f"{out} is there already. Choose another name: nothing is replaced.")
    if out.suffix.lower() not in (".mp4", ".mov"):
        cl.die("The new video must be an .mp4 or a .mov.")
    out.parent.mkdir(parents=True, exist_ok=True)
    # a deep picture stays deep; an ordinary one stays H.264, which every browser plays
    code = ["-c:v", "libx265", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p10le", "-tag:v", "hvc1", "-x265-params", "log-level=error"] if p["deep"] else \
        ["-c:v", "libx264", "-crf", "14", "-preset", "medium", "-pix_fmt", "yuv420p"]
    part = out.with_name(f".{out.stem}.part{out.suffix}")
    with tempfile.TemporaryDirectory(prefix="launchxd-color-") as d:
        d = Path(d)
        steps = chain(p, whole, parts, d)
        look = ",".join([*steps, "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int", f"format={'yuv420p10le' if p['deep'] else 'yuv420p'}",
                         "setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"])
        here = os.getcwd()
        source = Path(video).resolve()
        try:
            os.chdir(d)  # the LUTs' names stay plain, whatever the folder is called
            cl.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-i", source, "-map", f"0:{p['index']}", "-map", "0:a?", "-vf", look, *code,
                    "-g", str(round(p["fps"])), "-fps_mode", "passthrough", "-enc_time_base", "demux", "-video_track_timescale", p["timescale"],
                    "-c:a", "copy", "-map_metadata", "-1", "-movflags", "+faststart", part])
        finally:
            os.chdir(here)
    q = cl.probe(part)
    wrong = [n for n, x, y in (("size", (p["width"], p["height"]), (q["width"], q["height"])), ("frame count", streams(source, "v"), streams(part, "v")), ("sound", streams(source, "a"), streams(part, "a"))) if x != y]
    if abs(p["fps"] - q["fps"]) > 0.01:
        wrong.append("frame rate")
    if wrong:
        part.unlink()
        cl.die(f"The new video did not match the original ({', '.join(wrong)}), so it was thrown away.")
    part.rename(out)
    print(f"{out}\nSame size, frames, frame rate and sound as the original, which was not changed.")


if __name__ == "__main__":
    main()
