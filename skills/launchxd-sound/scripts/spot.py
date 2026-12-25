"""List the moments of a film where sound could go, with their times: cuts, movements that start, still stretches and gaps
in speech. They are candidates. Most of them should stay silent. Requires NumPy and FFmpeg.

    python spot.py film.mp4 --out spots.json
    python spot.py out/main.mp4 --cut-ts src/films/main/cut.ts --words src/films/main/words.json
"""

import argparse
import json
import subprocess
from pathlib import Path

import numpy as np

import soundlib as sl

W, H, COLS, ROWS = 96, 54, 12, 6


def changes(path, fps):
    """For every picture, in grey levels: how much the frame changed, how much its most changed part did, and how much of
    the frame changed at all (0 to 1)."""
    size = W * H
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-nostdin", "-i", str(path), "-map", "0:v:0", "-vf",
                             f"fps={fps:.6f},scale={W}:{H}:flags=area,format=gray", "-f", "rawvideo", "-"],
                            stdout=subprocess.PIPE)
    whole, part, wide, before = [], [], [], None
    while len(raw := proc.stdout.read(size)) == size:
        now = np.frombuffer(raw, np.uint8).astype(np.int16)
        if before is None:
            whole.append(0.0)
            part.append(0.0)
            wide.append(0.0)
        else:
            d = np.abs(now - before).reshape(H, W)
            whole.append(float(d.mean()))
            cells = d.reshape(ROWS, H // ROWS, COLS, W // COLS).mean((1, 3))
            part.append(float(cells.max()))
            wide.append(float((cells > 2).mean()))
        before = now
    proc.stdout.close()
    if proc.wait() or not whole:
        sl.die(f"The picture of {path} cannot be read.")
    return np.array(whole), np.array(part), np.array(wide)


def picture(path, fps):
    """Cuts, starts of movement and still stretches, in seconds."""
    whole, part, wide = changes(path, fps)
    n = len(whole)
    cuts, starts = [], []
    reach = max(2, round(fps * 0.2))
    for i in range(1, n):
        near = np.concatenate((whole[max(1, i - reach):i], whole[i + 1:i + 1 + reach]))
        usual = np.median(near) if len(near) else 0
        if wide[i] > 0.4 and whole[i] > 6 and whole[i] > 3 * usual + 2 and whole[i] >= near.max(initial=0):
            cuts.append(i)
    calm = max(1, round(fps * 0.25))
    for i in range(calm, n):
        if part[i] > 3 and part[i - calm:i].max() < 1.2 and all(abs(i - c) > reach for c in cuts):
            starts.append(i)
    still = [(a / fps, b / fps) for a, b in sl.runs(part < 0.6) if b - a >= 1.5 * fps]
    return [c / fps for c in cuts], [s / fps for s in starts], still


def spots(cuts, starts, still, talk, seconds):
    """One row for each candidate, in order, with what to do when there is no reason to do more."""
    def speaking(t):
        return any(a - 0.1 <= t <= b + 0.1 for a, b in talk or [])
    rows = []
    for t in cuts:
        rows.append(dict(at=t, kind="cut", default="silent. Most cuts are. If the story turns here, let the music turn"))
    for t in starts:
        rows.append(dict(at=t, kind="movement starts",
                         default="silent, unless something is pressed or lands. Then sound the contact, not the start"))
    for a, b in still:
        rows.append(dict(at=a, to=b, kind="still picture", default="silent. Check that the music alone holds it"))
    if talk:
        edges = [(0.0, talk[0][0])] + [(p[1], q[0]) for p, q in zip(talk, talk[1:])] + [(talk[-1][1], seconds)]
        for a, b in edges:
            if b - a >= 0.8:
                rows.append(dict(at=a, to=b, kind="no speech",
                                 default="the music can rise here" if b - a >= 1.5 else "leave the music down, it is too short"))
    for r in rows:
        r["under_speech"] = speaking(r["at"]) if r["kind"] != "no speech" else False
        r.update(sound="", why="")
    return sorted(rows, key=lambda r: (r["at"], r["kind"]))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("film", type=Path)
    ap.add_argument("--out", type=Path, help="Write the list as JSON, with empty `sound` and `why` to fill in")
    ap.add_argument("--words", type=Path, help="words.json of the kit or of LaunchXd Talking Head")
    ap.add_argument("--cut-ts", type=Path, help="A kit film's cut.ts: its joins, and the clock of its words")
    ap.add_argument("--fps", type=float, help="Frame numbers in this rate (default: the film's own)")
    a = ap.parse_args()
    info = sl.probe(a.film)
    fps = a.fps or info["fps"] or 30
    placed = sl.read_cut(a.cut_ts, fps) if a.cut_ts else None
    cuts, starts, still = picture(a.film, min(info["fps"], 60)) if info["fps"] else ([], [], [])
    talk, source = None, "no speech was looked for: the film has no sound"
    if a.words:
        talk, source = sl.said(sl.read_words(a.words, placed)), "speech from the words"
    elif info["channels"]:
        with sl.Work() as w:
            talk = sl.speech(w.decode(a.film))
        source = ("speech guessed from the level: music or noise can look like it. Pass --words to be sure" if talk
                  else "no speech could be told from the background. Pass --words if somebody speaks")
    rows = spots(cuts, starts, still, talk, info["seconds"])
    for p in (placed or [])[1:]:
        if all(abs(p["start"] - c) > 0.05 for c in cuts):
            rows.append(dict(at=p["start"], kind="join in the sound", default="silent. It must not be heard",
                             under_speech=False, sound="", why=""))
    rows.sort(key=lambda r: r["at"])
    for r in rows:
        r["at"] = round(r["at"], 3)
        r["frame"] = round(r["at"] * fps)
        if "to" in r:
            r["to"] = round(r["to"], 3)
        end = f" to {sl.clock(r['to'])}" if "to" in r else ""
        print(f"{sl.clock(r['at'])}{end:<11}  frame {r['frame']:<6} {r['kind']}{' (under speech)' if r['under_speech'] else ''}: {r['default']}")
    print(f"\n{sl.clock(info['seconds'])} long, {len(rows)} candidates; {source}.")
    print("Watch each one. This sees that the picture changed, not what it means.")
    if a.out:
        a.out.parent.mkdir(parents=True, exist_ok=True)
        a.out.write_text(json.dumps(dict(film=str(a.film), fps=fps, seconds=info["seconds"], speech=source,
                                         spots=rows), indent=1, ensure_ascii=False) + "\n", "utf8")
        print(f"Wrote {a.out}")


if __name__ == "__main__":
    main()
