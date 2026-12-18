"""Voice a script: pick a male or female voice, a tone and an energy arc, and get a timed voice-over.

    python voice.py tones
    python voice.py voices --gender female
    python voice.py say "Draw it in one sentence." --gender female --tone energetic --out vo.wav
    python voice.py read script.txt --gender male --tone confident --arc ramp --out vo.wav --fps 60
    python voice.py audition "Draw it in one sentence." --tones calm,energetic --genders female,male --out takes/

A tone sets pace, pitch, brightness, warmth and compression. An arc moves the energy across the
phrases: `ramp` starts calm and builds to the tone, `ramp-down` starts at the tone and settles,
`punch` opens and closes strong, `swell` peaks in the middle. Lines of a text file are phrases;
a single line is split at its punctuation. `@1.25 Text` in a text file starts that line at 1.25 s.

Engines: `say` (macOS, offline), `espeak` (espeak-ng, offline, robotic) and `openai`
(gpt-4o-mini-tts, needs OPENAI_API_KEY, sends the script to OpenAI, follows the tone most closely).
Every engine goes through the same FFmpeg chain, so a tone sounds alike across engines. The take
is mono, 48 kHz, normalized to -16 LUFS and -1.5 dBTP, for a bed mixed 8-12 dB under it.
A synthetic voice is a draft or a final only when the brief allows one: say so in the credits.
"""

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
import wave
from array import array
from dataclasses import dataclass, fields, replace
from pathlib import Path

RATE = 48000

# Delivery presets. rate is a multiple of the engine's natural pace, pitch is in semitones,
# warmth / presence / air are dB at about 200 Hz, 3.5 kHz and 9 kHz, squeeze is a compression ratio.
TONES: dict[str, dict] = {
    "neutral": dict(rate=1.00, pitch=0.0, warmth=0, presence=0, air=0, squeeze=2.0, gain=0,
                    pause=0.35, say="Read clearly and evenly, like a product explainer."),
    "calm": dict(rate=0.90, pitch=-1.0, warmth=2, presence=-1, air=0, squeeze=1.6, gain=-1,
                 pause=0.50, say="Speak slowly and calmly, relaxed and reassuring, with soft endings."),
    "warm": dict(rate=0.95, pitch=-0.5, warmth=3, presence=0, air=1, squeeze=1.8, gain=0,
                 pause=0.45, say="Speak warmly and kindly, with a smile, like talking to a friend."),
    "confident": dict(rate=1.00, pitch=-0.8, warmth=1, presence=2, air=1, squeeze=2.5, gain=0,
                      pause=0.35, say="Speak with calm authority and confidence. Firm, clear, unhurried."),
    "energetic": dict(rate=1.12, pitch=1.5, warmth=0, presence=3, air=2, squeeze=3.0, gain=1,
                      pause=0.22, say="Speak with high energy and excitement, upbeat and fast, punching key words."),
    "hype": dict(rate=1.18, pitch=2.0, warmth=-1, presence=4, air=3, squeeze=4.0, gain=2,
                 pause=0.15, say="Speak like a launch-event announcer: big, bold, thrilled, driving every line."),
    "playful": dict(rate=1.06, pitch=2.2, warmth=1, presence=2, air=2, squeeze=2.2, gain=0,
                    pause=0.30, say="Speak playfully and lightly, curious and bouncy, with a grin."),
    "serious": dict(rate=0.92, pitch=-1.6, warmth=2, presence=1, air=-1, squeeze=2.2, gain=0,
                    pause=0.50, say="Speak seriously, like a documentary narrator. Low, measured, weighty."),
    "intimate": dict(rate=0.88, pitch=-0.6, warmth=2, presence=-2, air=3, squeeze=2.0, gain=-3,
                     pause=0.55, say="Speak softly and close to the microphone, almost a whisper, intimate."),
}

# Energy curves over the phrases: 0 is the calm floor, 1 is the chosen tone.
ARCS = {
    "flat": "the whole script at the tone",
    "ramp": "start calm, build to the tone by the last phrase (ramp-up)",
    "ramp-down": "start at the tone, settle to calm by the last phrase",
    "punch": "open and close at the tone, the middle a step calmer",
    "swell": "start calm, peak at the tone in the middle, settle at the end",
}
ARC_ALIASES = {"ramp-up": "ramp", "build": "ramp", "rise": "ramp", "settle": "ramp-down", "fall": "ramp-down"}

# Preferred voices per engine, best first. Only installed ones are used.
VOICES = {
    "say": {
        "female": ["Ava (Premium)", "Zoe (Premium)", "Samantha", "Allison", "Susan", "Flo (English (US))",
                   "Shelley (English (US))", "Sandy (English (US))", "Karen", "Moira", "Tessa", "Tara",
                   "Flo (English (UK))", "Shelley (English (UK))", "Sandy (English (UK))", "Kathy"],
        "male": ["Evan (Enhanced)", "Tom", "Alex", "Daniel", "Reed (English (US))", "Eddy (English (US))",
                 "Rocko (English (US))", "Aaron", "Rishi", "Aman", "Reed (English (UK))",
                 "Eddy (English (UK))", "Rocko (English (UK))", "Fred", "Ralph"],
    },
    "espeak": {
        "female": ["en-us+f3", "en-us+f2", "en-us+f4", "en-gb+f3", "en-us+f1"],
        "male": ["en-us+m3", "en-us+m1", "en-us+m7", "en-gb+m3", "en-us+m2"],
    },
    "openai": {
        "female": ["coral", "nova", "shimmer", "sage"],
        "male": ["onyx", "ash", "echo", "verse", "ballad"],
    },
}
ACCENTS = {"us": "en_US", "gb": "en_GB", "uk": "en_GB", "au": "en_AU", "in": "en_IN", "ie": "en_IE", "za": "en_ZA"}


@dataclass(frozen=True)
class Delivery:
    rate: float
    pitch: float
    warmth: float
    presence: float
    air: float
    squeeze: float
    gain: float
    pause: float
    say: str


@dataclass
class Phrase:
    text: str
    at: float | None = None
    tone: str | None = None
    pause: float | None = None


def tone(name):
    key = name.strip().casefold()
    if key not in TONES:
        raise ValueError(f"Unknown tone {name!r}. Choose from: {', '.join(TONES)}.")
    return Delivery(**TONES[key])


def arc_name(name):
    key = ARC_ALIASES.get(name.strip().casefold(), name.strip().casefold())
    if key not in ARCS:
        raise ValueError(f"Unknown arc {name!r}. Choose from: {', '.join(ARCS)} (or ramp-up, build, settle).")
    return key


def arc_levels(arc, count):
    """Energy of each phrase in [0, 1]. Pure."""
    arc = arc_name(arc)
    if count <= 0:
        return []
    if count == 1 or arc == "flat":
        return [1.0] * count
    out = []
    for i in range(count):
        u = i / (count - 1)
        if arc == "ramp":
            v = u
        elif arc == "ramp-down":
            v = 1 - u
        elif arc == "punch":
            v = 1.0 if i in (0, count - 1) else 0.55
        else:  # swell
            v = math.sin(math.pi * u)
        out.append(round(v, 4))
    return out


def blend(low, high, t):
    """A delivery t of the way from low to high. The spoken direction follows the nearer end. Pure."""
    vals = {}
    for f in fields(Delivery):
        a, b = getattr(low, f.name), getattr(high, f.name)
        vals[f.name] = (b if t >= 0.5 else a) if isinstance(a, str) else a + (b - a) * t
    return Delivery(**vals)


def split_phrases(text):
    """Split one line at its punctuation so an arc has steps to move through. Pure."""
    parts = re.findall(r"[^,.;:!?—]+[,.;:!?—]*", text)
    parts = [p.strip() for p in parts if re.search(r"\w", p)]
    return parts or [text.strip()]


def parse_script(path):
    """Read phrases from .txt (one per line, optional `@seconds` prefix) or .json. Pure apart from reading."""
    raw = Path(path).read_text(encoding="utf-8-sig")
    if Path(path).suffix.lower() == ".json":
        data = json.loads(raw)
        rows = data["lines"] if isinstance(data, dict) else data
        out = []
        for row in rows:
            if isinstance(row, str):
                row = {"text": row}
            unknown = set(row) - {"text", "at", "tone", "pause"}
            if unknown or not str(row.get("text", "")).strip():
                raise ValueError(f"Each line needs text and may set at, tone, pause. Got {row}.")
            at, pause = row.get("at"), row.get("pause")
            out.append(Phrase(str(row["text"]).strip(), None if at is None else float(at), row.get("tone"),
                              None if pause is None else float(pause)))
        return out
    out = []
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        m = re.match(r"@(\d+(?:\.\d+)?)\s+(.*)", line)
        out.append(Phrase(m[2].strip(), float(m[1])) if m else Phrase(line))
    if not out:
        raise ValueError(f"No lines in {Path(path).name}.")
    return out


def plan(phrases, base, arc="flat", floor="calm"):
    """Pair each phrase with its delivery. A phrase's own tone overrides the arc. Pure."""
    if len(phrases) == 1 and arc_name(arc) != "flat":
        phrases = [replace(phrases[0], text=p) if i == 0 else Phrase(p)
                   for i, p in enumerate(split_phrases(phrases[0].text))]
    low = tone(floor)
    levels = arc_levels(arc, len(phrases))
    out = []
    for phrase, level in zip(phrases, levels):
        d = tone(phrase.tone) if phrase.tone else blend(low, base, level)
        if phrase.pause is not None:
            d = replace(d, pause=float(phrase.pause))
        out.append((phrase, d, None if phrase.tone else level))
    return out


def chain(d):
    """FFmpeg filters that put a delivery's pitch, colour and dynamics on a take at RATE. Pure."""
    f = []
    if abs(d.pitch) > 0.05:
        k = 2 ** (d.pitch / 12)
        f += [f"asetrate={RATE * k:.1f}", f"aresample={RATE}", f"atempo={1 / k:.5f}"]
    f.append("highpass=f=70")
    if d.warmth:
        f.append(f"bass=g={d.warmth:.2f}:f=200:w=0.8")
    if d.presence:
        f.append(f"equalizer=f=3500:t=q:w=1.1:g={d.presence:.2f}")
    if d.air:
        f.append(f"treble=g={d.air:.2f}:f=9000:w=0.7")
    f.append(f"acompressor=threshold=-22dB:ratio={max(1.0, d.squeeze):.2f}:attack=6:release=90:makeup=2")
    if d.gain:
        f.append(f"volume={d.gain:.2f}dB")
    return ",".join(f)


# ---------------------------------------------------------------- engines


def say_voices():
    if not shutil.which("say"):
        return {}
    out = subprocess.run(["say", "-v", "?"], capture_output=True, text=True, check=True).stdout
    found = {}
    for line in out.splitlines():
        m = re.match(r"(.+?)\s+([a-z]{2}_[A-Z]{2})\s+#", line)
        if m:
            found.setdefault(m[1].strip(), m[2])
    return found


def installed(engine):
    """Installed voice names for an engine, each with its locale (or None)."""
    if engine == "say":
        return say_voices()
    if engine == "espeak":
        return {v: None for g in VOICES["espeak"].values() for v in g} if espeak_bin() else {}
    if engine == "openai":
        return {v: None for g in VOICES["openai"].values() for v in g}
    raise ValueError(f"Unknown engine {engine!r}. Choose say, espeak or openai.")


def espeak_bin():
    return shutil.which("espeak-ng") or shutil.which("espeak")


def default_engine():
    if shutil.which("say"):
        return "say"
    if espeak_bin():
        return "espeak"
    if os.environ.get("OPENAI_API_KEY"):
        return "openai"
    raise RuntimeError("No voice engine. Use macOS, install espeak-ng, or set OPENAI_API_KEY and pass --engine openai.")


def pick_voice(engine, gender, accent=None, available=None, skip=0):
    """The best installed voice for a gender and accent. Pure given `available`."""
    gender = gender.casefold()
    if gender not in ("female", "male"):
        raise ValueError("Choose --gender female or male, or name a --voice.")
    available = installed(engine) if available is None else available
    locale = ACCENTS.get((accent or "").casefold()) if accent else None
    if accent and not locale:
        raise ValueError(f"Unknown accent {accent!r}. Choose from: {', '.join(sorted(set(ACCENTS)))}.")
    names = [v for v in VOICES[engine][gender] if v in available
             and (not locale or available[v] in (None, locale))]
    if not names:
        hint = " Install more in System Settings > Accessibility > Spoken Content." if engine == "say" else ""
        raise ValueError(f"No {gender} {engine} voice{f' for {accent}' if accent else ''} is installed.{hint}")
    return names[skip % len(names)]


def speak(engine, voice, text, d, out):
    """Write the raw take of one phrase to `out` (WAV)."""
    if engine == "say":
        wpm = round(185 * d.rate)
        subprocess.run(["say", "-v", voice, "-r", str(wpm), "-o", str(out), "--file-format=WAVE",
                        "--data-format=LEI16@24000", "--", text], check=True)
    elif engine == "espeak":
        subprocess.run([espeak_bin(), "-v", voice, "-s", str(round(170 * d.rate)), "-w", str(out), "--", text],
                       check=True, capture_output=True)
    elif engine == "openai":
        key = os.environ.get("OPENAI_API_KEY")
        if not key:
            raise RuntimeError("Set OPENAI_API_KEY to use --engine openai.")
        body = json.dumps(dict(model=os.environ.get("OPENAI_TTS_MODEL", "gpt-4o-mini-tts"), voice=voice,
                               input=text, instructions=d.say, response_format="wav",
                               speed=round(min(4.0, max(0.25, d.rate)), 3))).encode()
        req = urllib.request.Request("https://api.openai.com/v1/audio/speech", data=body, headers={
            "Authorization": f"Bearer {key}", "Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                Path(out).write_bytes(r.read())
        except urllib.error.HTTPError as ex:
            raise RuntimeError(f"OpenAI speech failed: {ex.code} {ex.read()[:300].decode(errors='replace')}")
    else:
        raise ValueError(f"Unknown engine {engine!r}.")


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)


def shaped(src, d, work):
    """Apply a delivery to a raw take. Returns mono 16-bit samples at RATE."""
    out = Path(work) / (Path(src).stem + "-shaped.raw")
    ffmpeg("-i", src, "-af", f"aresample={RATE},{chain(d)},silenceremove=start_periods=1:start_threshold=-50dB,"
           "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
           "-ac", 1, "-ar", RATE, "-f", "s16le", out)
    pcm = array("h")
    pcm.frombytes(out.read_bytes())
    if sys.byteorder == "big":
        pcm.byteswap()
    return pcm


def layout(lengths, rows, lead=0.0):
    """Start and end seconds of each phrase: an `at` wins, otherwise the last end plus the pause. Pure."""
    t, spans = lead, []
    for n, (phrase, d, _) in zip(lengths, rows):
        start = t if phrase.at is None else float(phrase.at)
        if spans and start < spans[-1][1] - 1e-6:
            raise ValueError(f"{phrase.text[:40]!r} starts at {start:.2f}s, before the last phrase ends at "
                             f"{spans[-1][1]:.2f}s. Move its @ time or shorten the earlier line.")
        spans.append((start, start + n / RATE))
        t = spans[-1][1] + d.pause
    return spans


def render(phrases, *, engine, voice, base, arc, out, floor="calm", lead=0.0, tail=0.4, loudness=-16.0, fps=None):
    rows = plan(phrases, base, arc, floor)
    with tempfile.TemporaryDirectory(prefix="voice-") as work:
        takes = []
        for i, (phrase, d, _) in enumerate(rows):
            raw = Path(work) / f"p{i:03}.wav"
            speak(engine, voice, phrase.text, d, raw)
            takes.append(shaped(raw, d, work))
        spans = layout([len(t) for t in takes], rows, lead)
        total = round((spans[-1][1] + tail) * RATE)
        mix = array("h", bytes(2 * total))
        for take, (start, _) in zip(takes, spans):
            i = round(start * RATE)
            mix[i:i + len(take)] = take
        if sys.byteorder == "big":
            mix.byteswap()
        dry = Path(work) / "dry.wav"
        with wave.open(str(dry), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(mix.tobytes())
        ffmpeg("-i", dry, "-af", f"loudnorm=I={loudness}:TP=-1.5:LRA=11", "-ar", RATE, "-ac", 1, out)
    cues = []
    for (phrase, d, level), (start, end) in zip(rows, spans):
        cue = dict(text=phrase.text, start=round(start, 3), end=round(end, 3), energy=level,
                   tone=phrase.tone or None, rate=round(d.rate, 3), pitch=round(d.pitch, 2))
        if fps:
            cue.update(first=math.floor(start * fps + 1e-6), last=math.ceil(end * fps - 1e-6))
        cues.append(cue)
    return cues


# ---------------------------------------------------------------- commands


def write_cues(out, meta, cues):
    path = Path(out).with_suffix(".cues.json")
    path.write_text(json.dumps(dict(meta, cues=cues), indent=2) + "\n", encoding="utf-8")
    return path


def report(out, cues, fps):
    for c in cues:
        frames = f"  f{c['first']}-{c['last']}" if fps else ""
        how = f"tone {c['tone']}" if c["tone"] else f"energy {c['energy']:.2f}"
        print(f"  {c['start']:6.2f}-{c['end']:6.2f}s{frames}  {how:16} {c['text']}")
    print(f"Wrote {out} ({cues[-1]['end']:.2f}s of voice).")


def resolve(a):
    engine = a.engine or default_engine()
    voice = a.voice or pick_voice(engine, a.gender, a.accent)
    return engine, voice


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("tones", help="List tones and arcs")
    v = sub.add_parser("voices", help="List installed voices by gender")
    v.add_argument("--engine", choices=list(VOICES))
    v.add_argument("--gender", choices=["female", "male"])

    def common(s):
        s.add_argument("--engine", choices=list(VOICES), help="Default: say on macOS, else espeak")
        s.add_argument("--gender", default="female", choices=["female", "male"])
        s.add_argument("--voice", help="An exact installed voice name instead of --gender")
        s.add_argument("--accent", help="us, gb, au, in, ie or za (say voices)")
        s.add_argument("--floor", default="calm", help="Where an arc starts or settles, default calm")
        s.add_argument("--lead", type=float, default=0.0, help="Silence before the first phrase, in seconds")
        s.add_argument("--loudness", type=float, default=-16.0, help="Integrated LUFS, default -16")
        s.add_argument("--fps", type=float, help="Also print each phrase as picture frames")

    s = sub.add_parser("say", help="Voice one line")
    s.add_argument("text")
    s.add_argument("--tone", default="neutral")
    s.add_argument("--arc", default="flat")
    s.add_argument("--out", type=Path, required=True)
    common(s)
    r = sub.add_parser("read", help="Voice a script file (.txt or .json)")
    r.add_argument("script", type=Path)
    r.add_argument("--tone", default="neutral")
    r.add_argument("--arc", default="flat")
    r.add_argument("--out", type=Path, required=True)
    common(r)
    au = sub.add_parser("audition", help="The same line in several tones and voices, side by side")
    au.add_argument("text")
    au.add_argument("--tones", default="calm,confident,energetic")
    au.add_argument("--genders", default="female,male")
    au.add_argument("--arc", default="flat")
    au.add_argument("--out", type=Path, required=True, help="A new folder for the takes")
    common(au)
    a = p.parse_args()

    try:
        if a.cmd == "tones":
            print("Tones (rate x, pitch st, then the direction an expressive engine is given):")
            for name, t in TONES.items():
                print(f"  {name:10} {t['rate']:.2f}x {t['pitch']:+.1f} st  {t['say']}")
            print("Arcs (energy across the phrases, from --floor up to --tone):")
            for name, text in ARCS.items():
                print(f"  {name:10} {text}")
            return
        if a.cmd == "voices":
            for engine in [a.engine] if a.engine else list(VOICES):
                have = installed(engine) if engine != "espeak" or espeak_bin() else {}
                for g in [a.gender] if a.gender else ["female", "male"]:
                    names = [f"{n}{f' [{have[n]}]' if have.get(n) else ''}" for n in VOICES[engine][g] if n in have]
                    print(f"{engine:7}{g:7} {', '.join(names) if names else '(none installed)'}")
            return
        if a.out.exists():
            p.error(f"{a.out} exists. Pass a new path.")
        engine, voice = resolve(a)
        meta = dict(engine=engine, voice=voice, gender=None if a.voice else a.gender, arc=arc_name(a.arc),
                    floor=a.floor, loudness=a.loudness, synthetic=True)
        if a.cmd in ("say", "read"):
            phrases = [Phrase(a.text)] if a.cmd == "say" else parse_script(a.script)
            base = tone(a.tone)
            print(f"{engine} voice {voice!r}, tone {a.tone}, arc {arc_name(a.arc)}")
            cues = render(phrases, engine=engine, voice=voice, base=base, arc=a.arc, out=a.out,
                          floor=a.floor, lead=a.lead, loudness=a.loudness, fps=a.fps)
            report(a.out, cues, a.fps)
            print(f"Cues in {write_cues(a.out, dict(meta, tone=a.tone), cues)}")
            return
        a.out.mkdir(parents=True)
        for g in [x.strip() for x in a.genders.split(",") if x.strip()]:
            vname = a.voice or pick_voice(engine, g, a.accent)
            for t in [x.strip() for x in a.tones.split(",") if x.strip()]:
                path = a.out / f"{g}-{t}.wav"
                cues = render([Phrase(a.text)], engine=engine, voice=vname, base=tone(t), arc=a.arc, out=path,
                              floor=a.floor, lead=a.lead, loudness=a.loudness)
                print(f"  {path.name:24} {vname:24} {cues[-1]['end']:.2f}s")
        print("Listen at matched loudness against the same picture before choosing.")
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as ex:
        sys.exit(f"voice: {ex}")


if __name__ == "__main__":
    main()
