"""Mix a film from a plain JSON cue sheet: voice, music that makes room for it, effects on their frame, room sound and fades.
The picture is copied as it is. Requires NumPy and FFmpeg. references/mix.md lists every field.

    python mix.py sound.json --plan                 # levels and warnings, writes nothing
    python mix.py sound.json --stems stems          # the film, and its voice, music and effects apart
    python mix.py sound.json --kit 30               # the same levels as <Music> and <Cues> values for a kit film
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

import soundlib as sl
from check import distance, inspect, show
from soundlib import RATE

BASE = -20.0  # LUFS of the voice, or of the music without one, before the master gain
CLEAN = {
    "none": "",
    "light": "highpass=f=75,acompressor=threshold=-22dB:ratio=2.5:attack=6:release=140",
    "noisy": "highpass=f=80,afftdn=nr=10:tn=1,acompressor=threshold=-22dB:ratio=2.5:attack=6:release=140",
}
FIELDS = {
    "": {"kind", "video", "seconds", "out", "loudness", "true_peak", "words", "voice", "music", "effects", "room", "silence", "note"},
    "voice": {"file", "at", "from", "to", "db", "clean", "note"},
    "music": {"file", "at", "until", "from", "under", "open", "db", "fade_in", "fade_out", "breaths", "breath", "note"},
    "effects": {"file", "at", "hit_ms", "over", "peak", "length", "pan", "why"},
    "room": {"file", "at", "until", "from", "under", "note"},
}


def load(path):
    try:
        s = json.loads(path.read_text("utf-8-sig"))
    except (OSError, ValueError) as e:
        sl.die(f"{path} cannot be read: {e}")
    if not isinstance(s, dict):
        sl.die("A cue sheet is one JSON object.")

    def fields(row, known, where):
        extra = sorted(set(row) - known)
        if extra:
            sl.die(f"{where}: there is no field {', '.join(extra)}. Known: {', '.join(sorted(known))}.")

    fields(s, FIELDS[""], "sheet")
    if s.setdefault("kind", "launch") not in sl.KINDS:
        sl.die(f"kind is one of {', '.join(sl.KINDS)}.")
    base = path.resolve().parent
    for key in ("video", "words"):
        if s.get(key):
            s[key] = base / s[key]
    for group in ("voice", "music", "effects", "room"):
        s.setdefault(group, [])
        if not isinstance(s[group], list):
            sl.die(f"{group} is a list, even of one.")
        for i, row in enumerate(s[group]):
            where = f"{group} {i + 1}"
            fields(row, FIELDS[group], where)
            if "file" not in row or (group == "effects" and "at" not in row):
                sl.die(f"{where} needs a file{' and at' if group == 'effects' else ''}.")
            for k, v in row.items():
                if k not in ("file", "clean", "note", "why", "breaths") and (isinstance(v, bool) or not isinstance(v, (int, float))):
                    sl.die(f"{where}: {k} is a number.")
            if row.get("at", 0) < 0 or row.get("from", 0) < 0:
                sl.die(f"{where}: times start at 0.")
            row["file"] = base / row["file"]
            if not row["file"].is_file():
                sl.die(f"{where}: there is no file at {row['file']}.")
            if group == "voice" and row.get("clean", "light") not in CLEAN:
                sl.die(f"{where}: clean is one of {', '.join(CLEAN)}.")
    if not any(s[g] for g in ("voice", "music", "effects", "room")):
        sl.die("The sheet has no sound in it.")
    s["out"] = base / s.get("out", "out/film-sound.mp4")
    sources = [s.get("video")] + [r["file"] for g in ("voice", "music", "effects", "room") for r in s[g]]
    if any(f and s["out"].resolve() == Path(f).resolve() for f in sources):
        sl.die("out is one of the sources. Give the mix a name of its own.")
    if s.get("video"):
        info = sl.probe(s["video"])
        if not info["fps"]:
            sl.die("video has no picture. For sound alone give seconds and an out that ends in .wav.")
        s["length"] = info["picture"]
    elif s.get("seconds"):
        s["length"] = float(s["seconds"])
        if s["out"].suffix != ".wav":
            sl.die("Without a video, out has to end in .wav.")
    else:
        sl.die("Give a video, or seconds.")
    for g in ("voice", "music", "effects", "room"):
        for i, row in enumerate(s[g]):
            if row.get("at", 0) >= s["length"]:
                sl.die(f"{g} {i + 1} starts at {row['at']:g} s, after the end at {s['length']:.2f} s.")
    return s


def edges(x, fade_in, fade_out):
    """Fades in place, by a raised cosine."""
    for seconds, back in ((fade_in, False), (fade_out, True)):
        n = min(len(x), int(seconds * RATE))
        if n > 0:
            w = ((1 - np.cos(np.pi * (np.arange(n) + 0.5) / n)) / 2).astype(np.float32)[:, None]
            if back:
                x[-n:] *= w[::-1]
            else:
                x[:n] *= w


def add(bus, x, at):
    a = int(round(at * RATE))
    skip = max(0, -a)
    a = max(0, a)
    n = min(len(x) - skip, len(bus) - a)
    if n > 0:
        bus[a:a + n] += x[skip:skip + n]


def attack_ms(x):
    """Where a sound hits: the first millisecond within 10 dB of its loudest."""
    lv = sl.levels(x, 1)
    return float(np.argmax(lv >= lv.max() * 0.316)) if len(lv) else 0.0


def cleaned(w, row, length):
    """A voice clip after its clean-up. The noise filter hands the sound back late, which would break the lips: the delay is
    measured against the clip as it was and taken out."""
    kind = row.get("clean", "light")
    start = row.get("from", 0)
    if kind != "noisy":
        return np.array(w.decode(row["file"], start, length, CLEAN[kind], stereo=True))
    was = w.decode(row["file"], start, length, CLEAN["light"])
    x = np.array(w.decode(row["file"], start, length, "apad=pad_dur=0.2," + CLEAN[kind], stereo=True))
    n = min(len(was), RATE * 60)
    size = 1 << int(np.ceil(np.log2(2 * n)))
    a, b = (np.fft.rfft(np.asarray(y[:n, 0], np.float64), size) for y in (was, x))
    late = int(np.argmax(np.fft.irfft(b * np.conj(a), size)[:RATE // 5]))
    return x[late:late + len(was)].copy()


def ride(n, talk, under, open_, breaths, breath, at):
    """The music's gain over time in dB, 100 a second: down before a word, held through short pauses, up in long ones."""
    t = at + np.arange(n) / 100
    out = np.full(n, -float(open_))
    lead, back = 0.35, 0.9
    for a, b in sl.join_spans(talk, 1.5):
        down = np.clip((t - (a - lead)) / lead, 0, 1)
        up = np.clip((t - b) / back, 0, 1)
        shape = (1 - np.cos(np.pi * down)) / 2 * (1 + np.cos(np.pi * up)) / 2
        out = np.minimum(out, -open_ - (under - open_) * shape)
    for b in breaths:
        inside = (t >= b - breath) & (t < b)
        out[inside] = -60
    return out


def build(s, w, warn):
    n = int(round(s["length"] * RATE))
    k = sl.KINDS[s["kind"]]
    bus = {g: w.blank(n) for g in ("voice", "music", "effects", "room")}
    ledger = []

    for i, row in enumerate(s["voice"]):
        length = row["to"] - row.get("from", 0) if "to" in row else None
        if length is not None and length <= 0:
            sl.die(f"voice {i + 1}: to comes after from.")
        x = cleaned(w, row, length)
        I = sl.integrated(sl.steps(x))
        if I <= -69:
            sl.die(f"voice {i + 1} is silent.")
        g = BASE - I + row.get("db", 0)
        x *= sl.gain(g)
        edges(x, 0.01, 0.01)
        add(bus["voice"], x, row.get("at", 0))
        ledger.append(("voice", row, g))
    talk = []
    if s["voice"]:
        talk = sl.said(sl.read_words(s["words"])) if s.get("words") else sl.speech(bus["voice"])
        if not talk:
            warn("No speech stands out in the voice, so the music stays down all the way through. Give words to say where it is.")
            talk = [(0.0, s["length"])]

    for i, row in enumerate(s["music"]):
        at, until = row.get("at", 0), min(row.get("until", s["length"]), s["length"])
        if until <= at:
            sl.die(f"music {i + 1}: until comes after at.")
        x = np.array(w.decode(row["file"], row.get("from", 0), until - at, stereo=True))
        if len(x) / RATE < until - at - 0.1:
            warn(f"music {i + 1} runs out at {sl.clock(at + len(x) / RATE)}, before {sl.clock(until)}. Edit it longer, or end it on purpose.")
        I = sl.integrated(sl.steps(x))
        if I <= -69:
            sl.die(f"music {i + 1} is silent there.")
        under = row.get("under", sum(k["under"]) / 2) if talk else 0
        opened = min(row.get("open", k["open"]), under) if talk else 0
        curve = ride(len(x) // 480 + 2, talk, under, opened, row.get("breaths", []), row.get("breath", 0.33), at)
        spans = [(a - at, b - at) for a, b in talk]
        level = BASE - I + row.get("db", 0)
        x *= sl.gain(level)
        when = np.arange(len(curve)) * 480
        for a in range(0, len(x), RATE * 20):
            part = x[a:a + RATE * 20]
            part *= (10 ** (np.interp(np.arange(a, a + len(part)), when, curve) / 20)).astype(np.float32)[:, None]
        # the track is not equally loud everywhere: what counts is the part that plays under the words
        p = sl.steps(x)
        on = sl.step_mask([(max(0, a), b) for a, b in spans if b > 0], len(p))
        if on.sum() >= 5:
            more = float(np.clip(BASE - under + row.get("db", 0) - sl.lufs(p[on].mean()), -12, 12))
            x *= sl.gain(more)
            level += more
        edges(x, row.get("fade_in", 0.02), row.get("fade_out", 1.5 if until >= s["length"] - 0.1 else 0.5))
        add(bus["music"], x, at)
        ledger.append(("music", row, level - under))

    for i, row in enumerate(s["room"]):
        at, until = row.get("at", 0), min(row.get("until", s["length"]), s["length"])
        x = np.array(w.decode(row["file"], row.get("from", 0), until - at, stereo=True))
        I = sl.integrated(sl.steps(x))
        if I <= -69:
            sl.die(f"room {i + 1} is silent.")
        g = BASE - row.get("under", 26) - I
        x = lengthen(x * np.float32(sl.gain(g)), int((until - at) * RATE))
        edges(x, 0.2, 0.2)
        add(bus["room"], x, at)
        ledger.append(("room", row, g))

    bed = bus["music"] + bus["room"] if s["room"] else bus["music"]
    hits = []
    for i, row in enumerate(s["effects"]):
        x = np.array(w.decode(row["file"], 0, row.get("length"), stereo=True))
        hit = row.get("hit_ms")
        hit = attack_ms(x) if hit is None else hit
        loud = max(sl.levels(x, 10).max(initial=0), 1e-6)
        if loud <= 1e-5:
            sl.die(f"effect {i + 1} is silent.")
        a = int(row["at"] * RATE)
        before = np.asarray(bed[max(0, a - RATE * 2 // 5):a], np.float64)
        around = float(np.sqrt((before ** 2).mean(0)).max()) if len(before) else 0.0
        if "peak" in row:
            g = row["peak"] - sl.db(np.abs(x).max())
        elif sl.db(around) > -55:
            over = row.get("over", 6)
            g = sl.db(around) + over - sl.db(loud)
            if over > 14:
                warn(f"effect {i + 1} is {over:g} dB over the bed. Past 14 it sticks out; 3 to 9 is usual.")
        else:
            g = -30 - sl.db(loud)
            warn(f"effect {i + 1} at {sl.clock(row['at'])} has no bed under it, so its level is a guess. Set peak and listen.")
        x *= sl.gain(g)
        edges(x, 0, 0.005)
        pan = float(np.clip(row.get("pan", 0), -1, 1))
        x[:, 0] *= min(1, 1 - pan)
        x[:, 1] *= min(1, 1 + pan)
        add(bus["effects"], x, row["at"] - hit / 1000)
        row["hit_ms"] = hit
        hits.append(row["at"])
        ledger.append(("effect", row, g))
        lasting = np.flatnonzero(sl.levels(x) > sl.gain(sl.db(sl.levels(x).max()) - 30))
        if s["kind"] == "launch" and len(lasting) and lasting[-1] - lasting[0] > 45:
            warn(f"effect {i + 1} rings for {(lasting[-1] - lasting[0]) / 100:.1f} s. The house rule for launch films is under 0.4.")
    if s["kind"] == "launch":
        if len(hits) > max(3, s["length"]):
            warn(f"{len(hits)} effects in {s['length']:.0f} s. About one a second is the most a launch film carries.")
        if any(h > s["length"] - 2.5 for h in hits):
            warn("An effect sits in the last 2.5 s. The ending belongs to the music alone.")
    for a, b in zip(sorted(hits), sorted(hits)[1:]):
        if b - a < 0.02:
            warn(f"Two effects land together at {sl.clock(a)}. Keep one.")
    return bus, talk, ledger


def lengthen(x, n):
    """Repeats a steady room sound to n samples, each repeat faded across the last."""
    if len(x) >= n:
        return x[:n]
    over = min(len(x) // 4, RATE // 2)
    out = np.zeros((n, 2), np.float32)
    edge = np.sin(np.linspace(0, np.pi / 2, max(1, over), dtype=np.float32))[:, None]
    piece = x.copy()
    piece[-over:] *= edge[::-1]
    at = 0
    while at < n:
        part = piece.copy()
        if at:
            part[:over] *= edge
        add(out, part, at / RATE)
        at += len(x) - over
    return out


def save(x, path, chain=""):
    raw = Path(path).with_suffix(".f32")
    with raw.open("wb") as f:
        for a in range(0, len(x), RATE * 30):
            f.write(np.ascontiguousarray(x[a:a + RATE * 30], np.float32).tobytes())
    sl.run(["ffmpeg", "-v", "error", "-nostdin", "-y", "-f", "f32le", "-ar", RATE, "-ac", 2, "-i", raw,
            *(["-af", chain] if chain else []), "-ar", RATE, "-c:a", "pcm_f32le", path])
    raw.unlink()


def master(mix, s, w, target, peak):
    """One gain for the whole film and a true-peak limiter, encoded, measured and corrected until the file itself is right."""
    s["out"].parent.mkdir(parents=True, exist_ok=True)
    raw = w.file(".wav")
    save(mix, raw)
    g = target - sl.integrated(sl.steps(mix))
    ceiling = peak - 0.5
    for _ in range(4):
        limit = np.clip(sl.gain(ceiling), 0.0625, 1)
        chain = (f"volume={g:.3f}dB,aresample=192000,alimiter=limit={limit:.5f}:attack=1:release=60:level=false:latency=true,"
                 f"aresample={RATE}")
        cmd = ["ffmpeg", "-v", "error", "-nostdin", "-y"]
        if s.get("video"):
            codec = ["libopus", "-b:a", "192k"] if s["out"].suffix == ".webm" else ["aac", "-b:a", "256k"]
            fast = ["-movflags", "+faststart"] if s["out"].suffix in (".mp4", ".mov", ".m4v") else []
            cmd += ["-i", s["video"], "-i", raw, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-af", chain, "-c:a", *codec,
                    "-t", f"{s['length']:.4f}", *fast, s["out"]]
        else:
            cmd += ["-i", raw, "-af", chain, "-c:a", "pcm_s24le", s["out"]]
        sl.run(cmd)
        x = w.decode(s["out"])
        off, over = target - sl.integrated(sl.steps(x)), sl.true_peak(x) - peak
        if abs(off) <= 0.3 and over <= 0:
            break
        if over > 0:
            ceiling -= over + 0.1
        g += float(np.clip(off, -3, 3))
    return x, g


def kit(ledger, s, fps):
    """The mix as the kit writes it: linear gains, the loudest at 1."""
    voice = [g for what, _, g in ledger if what == "voice"]
    zero = max([voice[0] if voice else 0] + [g for what, _, g in ledger if what != "voice"])
    print("\nFor the kit. Its final sets the loudness itself, so only the distances count:")
    for what, row, g in ledger:
        v, name = sl.gain(g - zero), row["file"].name
        if what == "voice":
            print(f"voice {name}: volume {v:.3f}")
        elif what == "music":
            until = min(row.get("until", s["length"]), s["length"])
            breaths = [round(b * fps) for b in row.get("breaths", [])]
            print(f"<Music src=\"music/{name}\" startFrom={{{row.get('from', 0):g}}} volume={{{v:.3f}}} enterAt={{{round(row.get('at', 0) * fps)}}} "
                  f"endAt={{{round(until * fps)}}}" + (f" breaths={{{breaths}}} breathLen={{{round(row.get('breath', 0.33) * fps)}}}" if breaths else "") + " />")
        elif what == "effect":
            print(f"{{ at: {round(row['at'] * fps)}, src: 'sfx/{name}', leadMs: {row['hit_ms']:.0f}, volume: {v:.3f} }},")
        else:
            print(f"room {name}: volume {v:.3f}")
    if voice:
        print("The kit's music has one level. It is the level under the words; the rise in long pauses is not in it.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("sheet", type=Path)
    ap.add_argument("--plan", action="store_true", help="Work out the levels and write nothing")
    ap.add_argument("--stems", type=Path, help="Also write voice, music, effects and room apart, at the master's gain")
    ap.add_argument("--kit", type=float, metavar="FPS", help="Print the levels for a Remotion kit film and write nothing")
    a = ap.parse_args()
    s = load(a.sheet)
    k = sl.KINDS[s["kind"]]
    notes = []
    if a.kit:  # the kit plays the voice as it was recorded
        for row in s["voice"]:
            row["clean"] = "none"
    with sl.Work() as w:
        bus, talk, ledger = build(s, w, notes.append)
        for what, row, g in ledger:
            print(f"{what:<7} {sl.clock(row.get('at', 0))}  {g:+6.1f} dB  {row['file'].name}{'  ' + row['why'] if row.get('why') else ''}")
        mix = w.blank(len(bus["voice"]))
        for b in bus.values():
            mix += b
        if s["voice"] and s["music"]:
            d = distance(bus["voice"], bus["music"], talk)
            if d:
                print(f"The music is {d[0]:.1f} LU under the voice while it speaks; closest {d[1]:.1f} at {sl.clock(d[2])}.")
        for n in notes:
            print(f"NOTE    {n}")
        if a.kit:
            return kit(ledger, s, a.kit)
        if a.plan:
            return None
        target, peak = s.get("loudness", k["lufs"]), s.get("true_peak", -1.0)
        x, g = master(mix, s, w, target, peak)
        loud = sl.true_peak(mix) + g - peak
        if loud > 6:
            print(f"NOTE    The limiter takes {loud:.0f} dB off the highest peak. Aim for a lower loudness, or lower what peaks.")
        if a.stems:
            a.stems.mkdir(parents=True, exist_ok=True)
            for name, b in bus.items():
                if any(row[0] == ("effect" if name == "effects" else name) for row in ledger):
                    save(b * np.float32(sl.gain(g)), a.stems / f"{name}.wav")
        print(f"\nWrote {s['out']}, {g:+.1f} dB of master gain. Measured on the file:\n")
        joins = [t for r in s["voice"] + s["music"] for t in (r.get("at", 0),) if 0 < t < s["length"]]
        rows, _ = inspect(x, s["kind"], target=target, peak=peak, talk=talk or None,
                          stems=(bus["voice"], bus["music"]) if s["voice"] and s["music"] else None,
                          joins=joins, allowed=[tuple(v) for v in s.get("silence", [])], picture=s["length"])
        if s["voice"] and not s["music"]:
            rows = [r for r in rows if r[1] != "voice and music"]
        sys.exit(1 if show(rows) else 0)


if __name__ == "__main__":
    main()
