"""Measure the sound of a finished film and say in plain words what to change: loudness, true peak, clipping, voice against
music, silence by accident, clicks at cuts, a cut-off ending and a dead channel. Requires NumPy and FFmpeg.

    python check.py out/film.mp4 --kind talking-head
    python check.py out/film.mp4 --voice stems/voice.wav --music stems/music.wav     # measures the voice against the music
    python check.py out/main.mp4 --cut-ts src/films/main/cut.ts --words src/films/main/words.json

Exit code 0: nothing to change. 1: something to change. 2: it could not run. It measures. It does not listen.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

import soundlib as sl
from soundlib import RATE

EAR = ["Does every word come through on a phone speaker, at low volume?",
       "Does the music fit this film, and does it end rather than stop?",
       "Does each effect sound like what is seen, and does any of them annoy on the third play?",
       "Do breaths, room tone and the voice itself sound natural after the clean-up?"]


def spoken(spans):
    return ", ".join(sl.clock(t if np.isscalar(t) else t[0]) for t in spans[:6]) + (" and more" if len(spans) > 6 else "")


def clipped(x):
    """Places with flat tops, at any level. A clean low note is nearly still at its top too, but it eases away from
    there; a clipped wave breaks away at a corner."""
    out = []
    for c in range(x.shape[1]):
        y = np.asarray(x[:, c])
        top = float(np.abs(y).max(initial=0))
        if top < 0.05:
            continue
        for a, b in sl.runs((np.abs(np.diff(y)) <= 4e-5) & (np.abs(y[1:]) > 0.7 * top)):
            if b - a < 6:
                continue
            away = max(2, (b - a) // 2)
            sides = [abs(float(y[k]) - float(y[a + 1])) for k in (a - away, b + away) if 0 <= k < len(y)]
            if max(sides, default=0) > 1e-3 * max(1, top):
                out.append(a / RATE)
    return sorted(out)


def clicks(x, joins, reach=0.05):
    """Joins with a jump in the wave that stands alone. Returns [(time of the jump, its size)]."""
    out = []
    for t in joins:
        a, b = max(0, int((t - reach - 0.06) * RATE)), min(len(x), int((t + reach + 0.06) * RATE))
        worst = None
        for c in range(x.shape[1]):
            y = np.asarray(x[a:b, c], np.float64)
            if len(y) < RATE // 50:
                continue
            bend = np.abs(np.diff(y, 2))
            lo, hi = int(max(0, (t - reach) * RATE - a)), int((t + reach) * RATE - a)
            if hi <= lo or not len(bend[lo:hi]):
                continue
            k = lo + int(np.argmax(bend[lo:hi]))
            near = np.concatenate((bend[max(0, k - 2880):max(0, k - 72)], bend[k + 72:k + 2880]))
            usual = np.percentile(near, 99.5) if len(near) else 0
            if bend[k] > 0.01 and bend[k] > 4 * usual and (worst is None or bend[k] > worst[1]):
                worst = ((a + k) / RATE, float(bend[k]))
        if worst:
            out.append(worst)
    return out


def holes(x, shortest, allowed=()):
    """Stretches of dead silence inside the film, and how long it is silent at either end."""
    lv = sl.levels(x)
    quiet = lv < sl.gain(-60)
    if quiet.all():
        return None
    first, last = int(np.argmin(quiet)), len(quiet) - int(np.argmin(quiet[::-1]))
    inner = [((a + first) / 100, (b + first) / 100) for a, b in sl.runs(quiet[first:last])]
    inner = [(a, b) for a, b in inner if b - a >= shortest
             and not any(p <= a + 0.1 and b - 0.1 <= q for p, q in allowed)]
    return inner, first / 100, (len(quiet) - last) / 100


def distance(voice, music, talk):
    """How far the music sits below the voice while it speaks: over the film, and in the closest 2 s."""
    v, m = sl.steps(voice), sl.steps(music)
    n = min(len(v), len(m))
    on = sl.step_mask(talk, n)
    if on.sum() < 5:
        return None
    v, m, at = v[:n][on], m[:n][on], np.flatnonzero(on)
    whole = float(sl.lufs(v.mean()) - sl.lufs(m.mean()))
    size = min(20, len(v))
    kernel = np.ones(size) / size
    each = sl.lufs(np.convolve(v, kernel, "valid")) - sl.lufs(np.convolve(m, kernel, "valid"))
    k = int(np.argmin(each))
    return whole, float(each[k]), at[k] / 10


def guess_distance(x, talk):
    """The same from the finished mix: the level in the pauses against the level under speech. None without pauses."""
    p = sl.steps(x)
    on = sl.step_mask(talk, len(p))
    pauses = [(a[1] + 0.2, b[0] - 0.2) for a, b in zip(talk, talk[1:]) if b[0] - a[1] >= 0.7]
    off = sl.step_mask(pauses, len(p))
    if on.sum() < 5 or off.sum() < 5:
        return None
    both, bed = p[on].mean(), p[off].mean()
    return float(sl.lufs(max(both - bed, 1e-12)) - sl.lufs(bed))


def inspect(x, kind, *, target=None, peak=-1.0, talk=None, stems=None, joins=(), allowed=(), picture=None):
    """Every measurement on decoded sound. Returns rows of (verdict, what, words); verdicts are OK, CHANGE and LISTEN."""
    k = sl.KINDS[kind]
    lo, hi = (target - 1, target + 1) if target is not None else k["range"]
    aim = k["lufs"] if target is None else target
    rows, facts = [], {}

    def say(verdict, what, words):
        rows.append((verdict, what, words))

    found = holes(x, k["hole"], allowed)
    if found is None:
        say("CHANGE", "silence", "There is no sound in this file. If that is meant, nothing here needs checking.")
        return rows, dict(silent=True)
    I = facts["lufs"] = round(sl.integrated(sl.steps(x)), 2)
    if I <= -69:
        say("CHANGE", "loudness", "It is too quiet to measure. Check that the right track is in the file.")
    elif lo <= round(I, 1) <= hi:
        say("OK", "loudness", f"{I:.1f} LUFS, inside {lo:g} to {hi:g} for this kind of film.")
    else:
        way = "up" if I < lo else "down"
        say("CHANGE", "loudness", f"{I:.1f} LUFS. Turn the whole mix {way} by {abs(aim - I):.1f} dB to reach {aim:g}.")
    tp = facts["true_peak"] = round(sl.true_peak(x), 2)
    if tp <= peak + 0.05:
        say("OK", "true peak", f"{tp:.1f} dBTP, under {peak:g}.")
    else:
        say("CHANGE", "true peak", f"{tp:.1f} dBTP, over {peak:g}. Limit the master {tp - peak:.1f} dB lower, or turn it down.")
    flat = facts["clipped"] = clipped(x)
    if len(flat) >= 3:
        say("CHANGE", "clipping", f"The wave is cut flat in {len(flat)} places, first at {spoken(flat)}. Turning it down does "
            "not mend this. Go back to the source, or to the step that was too loud.")
    else:
        say("OK", "clipping", "No flat tops found. Clipping from before a lossy encode can hide from this.")
    if talk is None:
        say("LISTEN", "voice and music", "Not measured: no speech is known. Pass --words, or the --voice and --music stems.")
    else:
        near, far = k["under"]
        real = distance(*stems, talk) if stems else None
        guess = None if stems else guess_distance(x, talk)
        if real:
            whole, worst, at = real
            facts.update(voice_over_music=round(whole, 1), closest=round(worst, 1))
            note = f"The music is {whole:.1f} LU under the voice while it speaks; closest {worst:.1f} at {sl.clock(at)}."
            if whole < near - 0.5:
                say("CHANGE", "voice and music", f"{note} Lower the music by {near - whole:.1f} dB or more.")
            elif worst < near - 6:
                say("CHANGE", "voice and music", f"{note} Dip the music there, or lift those words.")
            elif whole > far + 8:
                say("LISTEN", "voice and music", f"{note} That is a lot. Is the music still heard, and is it needed?")
            else:
                say("OK", "voice and music", note)
        elif guess is not None and guess > 45:
            say("LISTEN", "voice and music", "Not measured: the pauses are silent, so no music shows there.")
        elif guess is not None:
            facts["voice_over_music_guess"] = round(guess, 1)
            note = f"In the pauses the sound is {guess:.1f} LU under the speech (from the mix, so the true distance can be larger)."
            if guess < near - 4:
                say("CHANGE", "voice and music", f"{note} Lower the music, or check the stems with --voice and --music.")
            else:
                say("OK", "voice and music", note)
        else:
            say("LISTEN", "voice and music", "Not measured: the mix has no pause to compare. Pass the --voice and --music stems.")
    inner, before, after = found
    facts["holes"] = inner
    if inner:
        parts = ", ".join(f"{sl.clock(a)} for {b - a:.1f} s" for a, b in inner[:6])
        say("CHANGE", "silence", f"Dead silence inside the film: {parts}. Let room tone or music run through, "
            "or pass --silence FROM-TO when it is meant.")
    else:
        say("OK", "silence", "No dead silence inside the film.")
    if before > 2:
        say("LISTEN", "opening", f"The first {before:.1f} s are silent. Meant?")
    if after > 2.5:
        say("LISTEN", "ending", f"The last {after:.1f} s are silent. Meant?")
    if joins:
        bad = facts["clicks"] = clicks(x, joins)
        if bad:
            say("CHANGE", "clicks", f"A jump in the wave at {len(bad)} of {len(joins)} cuts: {spoken([t for t, _ in bad])}. Fade both "
                "sides over 5 to 10 ms, or move the cut. A very short effect on the join can look the same.")
        else:
            say("OK", "clicks", f"No jump in the wave. Cuts looked at: {len(joins)}.")
    else:
        say("LISTEN", "clicks", "Not measured: no cuts are known. Pass --cuts.")
    tail = sl.levels(x[-RATE:])
    if len(tail) >= 60 and tail[-3:].max() > sl.gain(-40) and sl.db(tail[-3:].mean()) > sl.db(tail[:-20].mean()) - 12:
        say("CHANGE", "ending", "The sound is cut off at full level. Fade it over 0.5 s or more, or end on the music's own last note.")
    if picture and abs(len(x) / RATE - picture) > 0.25:
        say("CHANGE", "length", f"The sound is {len(x) / RATE:.2f} s and the picture {picture:.2f} s.")
    if x.shape[1] == 2:
        a, b = (sl.integrated(sl.steps(x[:, c:c + 1])) for c in (0, 1))
        fold = sl.integrated(sl.steps(_mono(x)))
        if abs(a - b) > 12:
            say("CHANGE", "channels", f"The {'right' if a > b else 'left'} side is {abs(a - b):.0f} LU quieter. Put a voice in the middle.")
        elif fold < max(a, b) - 6:
            say("CHANGE", "channels", "Left and right cancel: on one speaker most of the sound is gone. Flip one side of the source.")
    else:
        say("LISTEN", "channels", "One channel. Most players send it to both speakers, which measures 3 LU louder.")
    return rows, facts


def _mono(x):
    return ((np.asarray(x[:, 0]) + np.asarray(x[:, 1])) / 2)[:, None]


def show(rows):
    for verdict, what, words in rows:
        print(f"{verdict:<7} {what}: {words}")
    print("\nJudge by ear, a script cannot:")
    for q in EAR:
        print(f"  {q}")
    n = sum(v == "CHANGE" for v, _, _ in rows)
    print(f"\n{n} thing{'s' * (n != 1)} to change." if n else "\nNothing measured needs a change.")
    return n


def span(text):
    try:
        a, b = (float(v) for v in text.split("-"))
        return a, b
    except ValueError:
        raise argparse.ArgumentTypeError("write it as 12.5-14") from None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("film", type=Path)
    ap.add_argument("--kind", choices=sl.KINDS, default="launch")
    ap.add_argument("--target", type=float, help="The LUFS the destination asks for, within 1 LU")
    ap.add_argument("--peak", type=float, default=-1.0, help="Highest true peak in dBTP")
    ap.add_argument("--voice", type=Path, help="The voice alone, as it is in the mix (mix.py --stems writes it)")
    ap.add_argument("--music", type=Path, help="The music alone, as it is in the mix")
    ap.add_argument("--words", type=Path, help="words.json of the kit, or cut.json of LaunchXd Talking Head")
    ap.add_argument("--cut-ts", type=Path, help="A kit film's cut.ts: its joins, and the clock of its words")
    ap.add_argument("--cuts", help="Seconds where the sound is joined, such as 3.2,8.44 (default: the cuts seen in the picture)")
    ap.add_argument("--silence", type=span, action="append", default=[], help="A silence that is meant, such as 12.5-14. Repeat")
    ap.add_argument("--json", type=Path, help="Write the measurements here too")
    a = ap.parse_args()
    if bool(a.voice) != bool(a.music):
        ap.error("--voice and --music go together.")
    info = sl.probe(a.film)
    if not info["channels"]:
        sl.die("CHANGE  silence: this film has no sound track.", 1)
    placed = sl.read_cut(a.cut_ts, info["fps"] or 30) if a.cut_ts else None
    if a.cuts:
        joins = [float(v) for v in a.cuts.split(",") if v.strip()]
    elif placed:
        joins = [p["start"] for p in placed[1:]]
    elif info["fps"]:
        from spot import picture
        joins = picture(a.film, min(info["fps"], 60))[0]
    else:
        joins = []
    with sl.Work() as w:
        x = w.decode(a.film)
        stems = (w.decode(a.voice), w.decode(a.music)) if a.voice else None
        talk = sl.said(sl.read_words(a.words, placed)) if a.words else sl.speech(stems[0]) if stems else None
        rows, facts = inspect(x, a.kind, target=a.target, peak=a.peak, talk=talk or None, stems=stems, joins=joins,
                              allowed=a.silence, picture=info["picture"])
    bad = show(rows)
    if a.json:
        a.json.write_text(json.dumps(dict(film=str(a.film), kind=a.kind, facts=facts, rows=[
            dict(verdict=v, what=k, words=s) for v, k, s in rows]), indent=1) + "\n", "utf8")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
