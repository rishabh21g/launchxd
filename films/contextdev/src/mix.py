"""Score edit, synthesized effects, op ticks, cue mapping and the master mux for the Context.dev film.

    .venv/bin/python src/mix.py out/picture.mp4 out/ContextDev.mp4   # mux the master (20 s / 60 fps picture)
    .venv/bin/python src/mix.py --premix work/premix.wav             # the same mix as a WAV, no picture needed
    .venv/bin/python src/mix.py --check                              # rebuild everything and print measurements
    .venv/bin/python src/mix.py --stems work/audio-stems             # music-only and effects-only WAVs (same gain)

Every run rebuilds audio/score-20.wav, audio/fx/*.wav and audio/fx/ticks/*.wav
(deterministic numpy/scipy, a few seconds of CPU; ffmpeg decodes the MP3 and runs the meters).

Score: "Let's Move" by Michael Ramir C. (Mixkit Stock Music Free License), 120.000 BPM, F# minor / A major
intro over an A-rooted drop. Edit map (see audio/MUSIC.md):
  film 0.000   (f0)     <- source 0.0298 s   beat grid k=0; the source's 8-bar intro builds bar by bar and
                                            its drop transient (source 16.0298 s) lands on f960 = 16.000 s
  film 15.500-16.000    music gap: the bed is cut to -60 dB under the inhale (f930-960)
  film 18.000  (f1080)  <- source 96.0298 s  one cut (28 ms sin^2 crossfade ending on the downbeat) from
                                            drop bar 2 to the track's own final hit; its decay rings out
  film 19.0 -> 19.7     cos^2 fade of that decay to digital silence
The intro is ridden up (+9 dB at f0 easing to 0 dB at the drop) so the build is audible on a laptop.

Cues: section modules export SOUND_CUES = [(frame, name, note), ...] (audio/CUES.md). An optional 4th
element dict may carry {"db": offset dB, "pan": -1..1}. The mixer adds one tuned op tick per
common.SCHEDULE start and the music sweeteners in MUSIC_CUES (riser, inhale, impact). Section cues
named riser / inhale / impact inside the windows in OWNED merge into the music cue.
"""
import argparse
import importlib
import json
import math
import subprocess as sp
import sys
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, istft, lfilter, sosfilt, stft

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parent.parent / "skills" / "launchxd-studio" / "scripts"))
from common import BEAT_F, DROP, FPS, SCHEDULE, SECONDS  # noqa: E402
import stage as st  # noqa: E402

R = st.RATE
BEAT_S = BEAT_F / FPS                       # 0.5 s
MUSIC = ROOT / "assets" / "music" / "lets-move-836.mp3"
SCORE = ROOT / "audio" / "score-20.wav"
FX = ROOT / "audio" / "fx"
TICKS = FX / "ticks"
SECTIONS = ["open", "build", "rush", "endcard"]

# ---------------------------------------------------------------- measured landmarks (source seconds)
# Kick grid fitted over 16-32, 60-70 and 88-96 s: 0.499996 s/beat (120.0009 BPM), median residual 8 ms.
# Drop transient: >2 kHz peak 16.0299 s, full-band 10 % rise 16.0290 s. See audio/MUSIC.md.
SRC_ZERO = 0.0298          # beat k=0 of the source grid -> film 0
SRC_DROP = 16.0298         # drop: kick + sidechained A bass in (k=32)
SRC_FINAL = 96.0298        # the track's final hit (k=192), then a ~3 s decay
DROP_F = DROP              # 960
FINAL_F = 1080             # k=36, 18.000 s: the final hit
GAP = (15.500, 15.998)     # music gap (film s): the riser and the source build are cut under the inhale
GAP_FLOOR_DB = -60.0
TAIL_FADE = (19.0, 19.7)   # cos^2 fade of the final hit's decay, digital silence after
END_CLEAR = 19.85          # every effect has finished by this time (s)
TARGET_LUFS = -14.0
# Fader ride of the source intro (film s, dB): the source intro is ~25 dB under its drop.
# The source's own build steps up at bars 3 and 7, so the ride is nearly flat and dips at bar 3.
RIDE = [(0.0, 9.0), (3.95, 9.0), (4.05, 6.5), (8.0, 7.0), (12.0, 7.5), (15.5, 8.5), (15.9989, 8.5)]


# ================================================================ score
def decode(src, start=0.0, seconds=None):
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(src), "-map", "0:a:0", "-vn",
           "-f", "f32le", "-ar", str(R), "-ac", "2", "pipe:1"]
    x = np.frombuffer(sp.check_output(cmd), "<f4").reshape(-1, 2)
    a = round(start * R)
    return x[a: a + round(seconds * R)].astype("f8") if seconds else x[a:].astype("f8")


def cos2(t, a, b):
    """1 before a, 0 after b, cos^2 between."""
    g = np.clip((t - a) / (b - a), 0, 1)
    return np.cos(np.pi / 2 * g) ** 2


def build_score():
    n = SECONDS * R
    bus = st.music_cut(str(MUSIC), [(0, SRC_ZERO), (FINAL_F, SRC_FINAL)], SECONDS, FPS).astype("f8")
    t = np.arange(n) / R
    # Ride the intro up (linear in dB between keys, 0 dB from the drop on).
    kt, kd = zip(*RIDE)
    ride = np.where(t < kt[-1], np.interp(t, kt, kd), 0.0)
    g = 10 ** (ride / 20)
    # The gap: a 12 ms cos^2 out at 15.500 s (the riser and the source's snare roll stop), the floor,
    # and an 8 ms cos^2 back in that is complete before the drop's attack (film 15.9992 s).
    floor = 10 ** (GAP_FLOOR_DB / 20)
    out = cos2(t, GAP[0], GAP[0] + 0.012)
    back = 1 - cos2(t, GAP[1] - 0.008, GAP[1])
    gap = np.where(t < GAP[0] + 0.012, out, np.where(t < GAP[1] - 0.008, 0.0, back))
    gap = floor + (1 - floor) * np.where(t < GAP[0], 1.0, gap)
    gap[t >= GAP[1]] = 1.0
    bus *= (g * gap)[:, None]
    # The final hit's natural decay, then a gentle cos^2 to digital silence.
    bus *= (cos2(t, *TAIL_FADE) ** 1)[:, None]
    bus[t >= TAIL_FADE[1]] = 0.0
    SCORE.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(SCORE, R, bus.astype(np.float32))
    return bus.astype("f4")


# ================================================================ synthesis helpers
PRE = 0.005          # attack-aligned takes start 5 ms before the attack
TAKES = {}           # take name -> {hit: alignment point (s), length (s)}


def tt(n):
    return np.arange(n) / R


def N(sec):
    return int(round(sec * R))


def noise(n, seed):
    return np.random.default_rng(seed).standard_normal(n)


def _filt(kind, f, x, order):
    return sosfilt(butter(order, f, kind, fs=R, output="sos"), x, axis=0)


def lp(x, hz_, order=2):
    return _filt("lowpass", hz_, x, order)


def hp(x, hz_, order=2):
    return _filt("highpass", hz_, x, order)


def bp(x, lo, hi, order=2):
    return _filt("bandpass", [lo, hi], x, order)


def env(n, attack, decay, hold=0.0):
    t = tt(n)
    a = np.clip(t / max(attack, 1e-5), 0, 1)
    return a * np.exp(-np.maximum(0, t - attack - hold) / decay)


def osc(freq, n, phase=0.0):
    f = np.broadcast_to(np.asarray(freq, float), (n,))
    return np.sin(2 * np.pi * np.cumsum(f) / R + phase)


NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}


def hz(name):
    """'A1' -> 55 Hz. The score's intro is F# minor / A major (F#6, C#5, E4 pads); the drop sits on A."""
    return 440.0 * 2 ** ((NOTE[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


def soft(x, drive):
    return np.tanh(drive * x) / np.tanh(drive)


def gauss(t, mu, rise, fall):
    s = np.where(t < mu, rise, fall)
    return np.exp(-0.5 * ((t - mu) / s) ** 2)


def unit(x):
    return x / (np.max(np.abs(x)) + 1e-12)


def pan(x, p):
    """Mono -> stereo, constant power. p scalar or per-sample array in -1..1."""
    p = np.clip(np.broadcast_to(np.asarray(p, float), x.shape), -1, 1)
    return np.stack([x * np.sqrt((1 - p) / 2), x * np.sqrt((1 + p) / 2)], 1) * np.sqrt(2)


def stereo(x):
    return pan(x, 0.0) if x.ndim == 1 else x


def room(x, seed, rt=0.6, mix=0.15, lo=200, hi=7000, predelay=0.008):
    """Small synthetic room: decorrelated decaying filtered noise per channel."""
    x = stereo(x)
    n = N(rt * 1.1)
    t = tt(n)
    out = np.zeros((len(x) + n + N(predelay), 2))
    out[: len(x)] += x
    for ch in range(2):
        ir = bp(noise(n, seed * 7 + ch), lo, hi) * np.exp(-6.9 * t / rt)
        ir /= np.sqrt(np.sum(ir**2)) + 1e-12
        wet = fftconvolve(x[:, ch], ir)
        out[N(predelay): N(predelay) + len(wet), ch] += mix * wet
    return out


def swept(n, seed, fc, bw=0.5):
    """Noise through a moving gaussian band (log-frequency). fc: array of Hz per sample."""
    x = noise(n + 2048, seed)
    f, tk, Z = stft(x, R, nperseg=1024, noverlap=768)
    centre = np.interp(tk, tt(n), np.log2(fc))
    G = np.exp(-0.5 * ((np.log2(np.maximum(f, 20))[:, None] - centre[None, :]) / bw) ** 2)
    _, y = istft(Z * G, R, nperseg=1024, noverlap=768)
    y = y[:n]
    return y / (np.sqrt(np.mean(y**2)) + 1e-12)


def save(name, y, hit, fade_end=0.005, folder=FX):
    """Write a 48 kHz float stereo take peaking at -1 dBFS; hit = alignment point in seconds."""
    y = stereo(np.asarray(y, float)).copy()
    k = min(len(y), N(fade_end))
    y[len(y) - k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None] ** 2
    y *= 0.891 / (np.max(np.abs(y)) + 1e-12)
    folder.mkdir(parents=True, exist_ok=True)
    wavfile.write(folder / f"{name}.wav", R, y.astype(np.float32))
    TAKES[name] = dict(hit=float(hit), length=len(y) / R, file=str(folder / f"{name}.wav"))


def env_peak(y, win=0.01):
    """Time (s) of the loudest 10 ms of a take: the alignment point of whooshes."""
    e = np.convolve(np.sum(np.asarray(y, float).reshape(len(y), -1) ** 2, 1), np.ones(N(win)), "same")
    return int(e.argmax()) / R


def pre(x):
    """Prepend the attack pre-roll."""
    x = np.asarray(x, float)
    return np.concatenate([np.zeros((N(PRE),) + x.shape[1:]), x])


# ================================================================ takes
PENT = [0, 3, 5, 7, 10]                       # F# minor pentatonic (= A major pentatonic): F# A B C# E
PENT_NOTES = ["F#", "A", "B", "C#", "E"]


def key_strike(n, seed, bright=1.0, body=1.0):
    g = np.random.default_rng(seed)
    x = bp(noise(n, seed), 1600 + 400 * g.random(), 9000) * env(n, 0.0004, 0.0022 + 0.001 * g.random()) * bright
    x += 0.5 * body * bp(noise(n, seed + 1), 220, 900) * env(n, 0.0008, 0.010)
    x += 0.22 * body * osc(300 + 60 * g.random(), n) * env(n, 0.001, 0.009)
    d = N(0.007 + 0.004 * g.random())       # bottom-out a few ms after the touch
    x[d:] += 0.35 * bp(noise(n - d, seed + 2), 2500, 8000) * env(n - d, 0.0002, 0.0012)
    return x


def grain(n, f0, decay, seed, click=0.15):
    """One glassy dot: a pure partial, a faint inharmonic overtone and a tiny click."""
    x = osc(f0, n, seed * 0.7) * env(n, 0.0006, decay)
    x += 0.18 * osc(f0 * 2.756, n) * env(n, 0.0004, decay * 0.35)
    x += click * hp(noise(n, seed), 5000) * env(n, 0.0001, 0.0005)
    return x


def op_tick(i, spacing):
    """Op tick i (0..51): a Shepard-style pentatonic tick. The pitch class climbs one step of F# minor
    pentatonic per op (F# A B C# E F# ...), its octave partials sit under a spectral window whose centre
    rises from 950 Hz (op 1) to 2.6 kHz (op 52), so every op is heard one step higher than the last
    and the whole run also brightens. The decay shortens with the spacing (45 ms at 4 beats, 12 ms at
    1/8 beat) so ticks 62.5 ms apart stay separate (each is >40 dB down before the next)."""
    n = N(0.16)
    t = tt(n)
    tau = float(np.clip(0.2 * spacing, 0.011, 0.045))
    centre = math.log2(950) + (math.log2(2600) - math.log2(950)) * i / 51
    base = hz("F#1") * 2 ** (PENT[i % 5] / 12)
    x = np.zeros(n)
    for k in range(10):
        f = base * 2**k
        if not 160 < f < 12000:
            continue
        w = math.exp(-0.5 * ((math.log2(f) - centre) / 0.72) ** 2)
        if w < 0.02:
            continue
        d = tau * (1.15 - 0.12 * (math.log2(f) - centre))       # upper partials die first
        x += w * osc(f, n, 0.37 * k + i) * env(n, 0.0007, max(0.004, d))
    main = base * 2 ** round(centre - math.log2(base))
    x += 0.10 * osc(main * 2.756, n) * env(n, 0.0004, tau * 0.3)        # glass
    x += 0.22 * hp(noise(n, 400 + i), 4500) * env(n, 0.0001, 0.0007)     # the tick's edge
    return pre(x)


def synth():
    TAKES.clear()
    # --- click: crisp button press (the hero box arrow), faint release ~70 ms later
    for k in range(4):
        n = N(0.14)
        x = hp(noise(n, 10 + k), 3000, 2) * env(n, 0.0002, 0.0011 + 0.00025 * k)
        for f, a, d in ((2350 + 140 * k, 0.5, 0.0055), (4150 + 210 * k, 0.3, 0.0035), (7100 - 150 * k, 0.15, 0.002)):
            x += a * osc(f, n) * env(n, 0.0003, d)
        x += 0.32 * osc(165 + 14 * k, n) * env(n, 0.0008, 0.011)
        r = N(0.062 + 0.008 * k)
        x[r:] += 0.2 * (hp(noise(n - r, 20 + k), 3500, 2) * env(n - r, 0.0002, 0.0009)
                        + 0.4 * osc(2900 + 120 * k, n - r) * env(n - r, 0.0003, 0.003))
        save(f"click{k}", room(pre(x), 10 + k, rt=0.18, mix=0.05, lo=1500, hi=9000), PRE)
    # --- type: one soft, fast laptop key
    for k in range(6):
        x = key_strike(N(0.09), 30 + 3 * k, bright=0.9 + 0.05 * (k % 3), body=0.8 + 0.1 * (k % 2))
        save(f"type{k}", room(pre(x), 30 + k, rt=0.15, mix=0.04, lo=1000, hi=8000), PRE)
    # --- tab: a tab switch: a dry low clack with a short tuned blip (B5 / C#6), quieter than click
    for k, nm in enumerate(("B5", "C#6")):
        n = N(0.12)
        x = 0.6 * hp(noise(n, 50 + k), 2500, 2) * env(n, 0.0002, 0.0007)
        x += 0.55 * bp(noise(n, 52 + k), 400, 1800) * env(n, 0.0004, 0.006)
        x += 0.45 * osc(hz(nm), n) * env(n, 0.0005, 0.018) + 0.12 * osc(hz(nm) * 2, n) * env(n, 0.0004, 0.008)
        x += 0.25 * osc(190, n) * env(n, 0.0008, 0.008)
        save(f"tab{k}", room(pre(x), 50 + k, rt=0.2, mix=0.06, lo=800, hi=9000), PRE)
    # --- pop: soft UI pop (card / pill appears): a rounded tone that settles onto its note
    for k, nm in enumerate(("C#5", "E5", "A4")):
        f0, n = hz(nm), N(0.2)
        t = tt(n)
        f = f0 * (0.84 + 0.16 * (1 - np.exp(-t / 0.007)))
        x = osc(f, n) * env(n, 0.0015, 0.040) + 0.28 * osc(2 * f, n) * env(n, 0.001, 0.018)
        x += 0.25 * lp(noise(n, 90 + k), 2500) * env(n, 0.0005, 0.004)
        x = lp(x, 5000)
        save(f"pop{k}", room(pre(x), 90 + k, rt=0.3, mix=0.12, lo=500, hi=7000), PRE)
    # --- snap: a card or row lands: tight transient, a short knock and a tuned ping (C#6 / E6 / F#6)
    for k, nm in enumerate(("C#6", "E6", "F#6")):
        n = N(0.22)
        t = tt(n)
        x = 0.7 * hp(noise(n, 60 + k), 3000, 2) * env(n, 0.0001, 0.0008)
        x += 0.65 * bp(noise(n, 63 + k), 250, 1200) * env(n, 0.0003, 0.010)
        x += 0.5 * osc(140 + 20 * k + 60 * np.exp(-t / 0.006), n) * env(n, 0.0005, 0.016)
        f0 = hz(nm)
        x += 0.32 * (osc(f0, n) * env(n, 0.0004, 0.040) + 0.4 * osc(f0 * 2.756, n) * env(n, 0.0003, 0.012))
        save(f"snap{k}", room(pre(x), 60 + k, rt=0.3, mix=0.1, lo=600, hi=10000), PRE)
    # --- form: dots condense into a result. Grains converge in time, pitch and space onto a soft
    #     lock (A5 + E6). Aligned on the lock (the frame the result resolves).
    for k in range(3):
        g = np.random.default_rng(140 + k)
        D = 0.30
        n = N(D + 0.25)
        y = np.zeros((n, 2))
        pool = [hz(f"{nm}{o}") for o in (5, 6, 7) for nm in PENT_NOTES]
        m = 18
        for j in range(m):
            u = (j + 0.5 * g.random()) / m
            t0 = D * (1 - (1 - u) ** 1.8) - 0.012        # denser toward the lock
            if t0 < 0:
                continue
            a = N(t0)
            conv = u ** 1.5
            f0 = pool[int(g.integers(len(pool)))] * (1 - conv) + hz("A6") * conv
            f0 = 2 ** (round(12 * math.log2(f0 / 440)) / 12) * 440            # keep it on a semitone
            nm_ = 12 * math.log2(f0 / hz("F#0")) % 12
            if round(nm_) % 12 not in PENT:                                        # and in the pentatonic
                f0 *= 2 ** (1 / 12)
            p = (g.random() * 2 - 1) * (1 - conv) * 0.8
            gr = (0.35 + 0.65 * u) * grain(n - a, f0, 0.012 + 0.01 * g.random(), 150 + 20 * k + j, 0.12)
            y[a:] += pan(gr, p)
        L = N(D)
        lock = 0.9 * (osc(hz("A5"), n - L) * env(n - L, 0.0008, 0.06) + 0.6 * osc(hz("E6"), n - L) * env(n - L, 0.0008, 0.045))
        lock += 0.3 * hp(noise(n - L, 170 + k), 4000) * env(n - L, 0.0001, 0.0009)
        y[L:] += pan(lock, 0.0)
        air = bp(noise(n, 175 + k), 3000, 11000) * gauss(tt(n), D - 0.05, 0.12, 0.03) * 0.12
        y += pan(air, 0.0)
        save(f"form{k}", room(y, 140 + k, rt=0.5, mix=0.14, lo=1500, hi=12000), D, fade_end=0.03)
    # --- dissolve: a result breaks into dots. A soft release tick, then grains scatter outward and
    #     down, thinning, with a dusty hiss. Aligned on the attack.
    for k in range(3):
        g = np.random.default_rng(180 + k)
        n = N(0.55)
        y = np.zeros((n, 2))
        y += pan(0.45 * hp(noise(n, 181 + k), 3500) * env(n, 0.0002, 0.0012) + 0.4 * osc(hz("E6"), n) * env(n, 0.0005, 0.02), 0.0)
        pool = [hz(f"{nm}{o}") for o in (5, 6) for nm in PENT_NOTES]
        for j in range(14):
            u = (j + g.random()) / 14
            t0 = 0.012 + 0.36 * u ** 1.6
            a = N(t0)
            f0 = pool[int(g.integers(len(pool)))]
            p = (g.random() * 2 - 1) * (0.25 + 0.6 * u)
            y[a:] += pan((1 - 0.75 * u) * grain(n - a, f0, 0.010 + 0.008 * g.random(), 190 + 20 * k + j, 0.1), p)
        dust = bp(noise(n, 195 + k), 4000, 13000) * env(n, 0.01, 0.12) * 0.22
        y += np.stack([dust, bp(noise(n, 196 + k), 4000, 13000) * env(n, 0.01, 0.12) * 0.22], 1)
        save(f"dissolve{k}", room(pre(y), 180 + k, rt=0.5, mix=0.14, lo=1500, hi=12000), PRE, fade_end=0.05)
    # --- whoosh: three noise bands peaking in turn, panned across, peak-aligned
    for k in range(3):
        n, pk = N(0.9), 0.45
        t = tt(n)
        side = 1 if k % 2 == 0 else -1
        chans = []
        for ch in range(2):
            y = np.zeros(n)
            for j, ((f_a, f_b, f_c), gain, dt) in enumerate((((180, 380, 160), 0.9, -0.02),
                                                             ((650, 1900, 800), 0.6, 0.0),
                                                             ((2800, 7800, 3800), 0.32, 0.015))):
                fc = np.where(t < pk, f_a * (f_b / f_a) ** np.clip(t / pk, 0, 1),
                              f_b * (f_c / f_b) ** np.clip((t - pk) / (0.9 - pk), 0, 1))
                common = swept(n, 200 + 10 * k + j, fc, 0.55)
                own = swept(n, 330 + 10 * k + j + 100 * ch, fc, 0.55)
                y += gain * (0.8 * common + 0.45 * own) * gauss(t, pk + dt, 0.11 + 0.02 * k, 0.075)
            y += 0.5 * lp(noise(n, 220 + k), 110, 2) * gauss(t, pk, 0.05, 0.04) * 3
            chans.append(y)
        p = side * np.tanh((t - pk) / 0.12) * 0.55
        y = np.stack([chans[0] * np.sqrt(1 - p), chans[1] * np.sqrt(1 + p)], 1)
        save(f"whoosh{k}", y, env_peak(y), fade_end=0.05)
    # --- impact: the drop's sub layer: A1 boom with a fast pitch drop, punch, transient, dark tail
    for k in range(2):
        n = N(2.0)
        t = tt(n)
        f = hz("A1") + (160 - 20 * k - hz("A1")) * np.exp(-t / (0.026 + 0.008 * k))
        sub = soft(1.6 * osc(f, n) * env(n, 0.0008, 0.42 + 0.12 * k, hold=0.03), 1.0)
        punch = 0.8 * lp(noise(n, 230 + k), 280, 2) * env(n, 0.0005, 0.035)
        trans = 0.5 * hp(noise(n, 240 + k), 2500, 2) * env(n, 0.0001, 0.0035) + 0.3 * bp(noise(n, 250 + k), 700, 3000) * env(n, 0.0003, 0.014)
        tail = room(0.16 * bp(noise(n, 260 + k), 150, 2500) * env(n, 0.004, 0.25), 260 + k, rt=1.4, mix=0.9, lo=100, hi=2500)[:n]
        y = stereo(sub + punch) + stereo(trans) + tail
        save(f"impact{k}", pre(y), PRE, fade_end=0.3)
    # --- bloom: soft shimmer: A major add6/9 voicing (A4 C#5 E5 F#5 B5 E6) with a soft 25 ms attack,
    #     slow beating partials and an air bloom; long room. Attack-aligned.
    for k in range(2):
        n = N(2.4)
        t = tt(n)
        y = np.zeros(n)
        voic = (("A4", 0.40, 1.6), ("C#5", 0.34, 1.4), ("E5", 0.32, 1.3), ("F#5", 0.22, 1.1), ("B5", 0.16, 0.9), ("E6", 0.12, 0.7))
        for j, (nm, a, d) in enumerate(voic[k:] if k else voic):
            f0 = hz(nm)
            y += a * (osc(f0, n) + 0.5 * osc(f0 + 0.7 + 0.2 * j, n, 0.9)) * env(n, 0.025, d)
            y += 0.18 * a * osc(f0 * 3.0, n) * env(n, 0.01, d * 0.2)
        air = 0.2 * bp(noise(n, 280 + k), 5000, 15000) * env(n, 0.03, 0.4)
        y = room(0.6 * y + air, 280 + k, rt=2.2, mix=0.4, lo=400, hi=13000)[:n]
        fade = np.cos(np.pi / 2 * np.clip((t - 1.9) / 0.5, 0, 1)) ** 2
        save(f"bloom{k}", pre(y * fade[:, None]), PRE, fade_end=0.01)
    # --- riser (music sweetener): 3.5 s, f720 -> f930. Noise sweep + F# minor saw stack rising an
    #     octave, gated in 16ths that tighten to 32nds over the last bar; ends dead on the gap.
    D = (930 - 720) / FPS
    n = N(D + 0.01)
    t = tt(n)
    p = np.clip(t / D, 0, 1)
    nz = [swept(n, 290 + ch, 300 * (12000 / 300) ** (p**1.4), 0.7) for ch in range(2)]
    tone = np.zeros((n, 2))
    cut = 600 * (12000 / 600) ** p
    for v, (nm, det, side) in enumerate((("F#3", -7, -0.4), ("C#4", 6, 0.4), ("F#4", 3, -0.2), ("A3", 8, 0.25), ("E4", -4, 0.1))):
        f = hz(nm) * 2 ** (det / 1200) * 2 ** (p**2)
        ph = 2 * np.pi * np.cumsum(f) / R + v
        y = sum(np.sin(h * ph) / h / (1 + (h * f / cut) ** 4) for h in range(1, 13))
        tone += pan(y, side)
    rate = np.where(t < D - 2 * BEAT_S, 4.0, 8.0) / BEAT_S                 # gate frequency (Hz)
    phase = 2 * np.pi * np.cumsum(rate) / R
    depth = 0.55 * p
    gate = (1 - depth) + depth * (0.5 + 0.5 * np.cos(phase))
    amp = p**1.7 * np.cos(np.pi / 2 * np.clip((t - D) / 0.004, 0, 1)) ** 2
    y = (0.55 * np.stack(nz, 1) + 0.5 * tone / 5 * gate[:, None]) * amp[:, None]
    save("riser0", y, D, fade_end=0.002)
    # --- inhale (music sweetener): the gap f930 -> f960. A reversed breath of air and a reversed soft
    #     F#2/C#3 swell, very quiet, sucking toward the drop; it stops 4 ms before the hit.
    D = 0.5
    n = N(D)
    t = tt(n)
    x = 0.9 * bp(noise(n, 300), 600, 7000) * env(n, 0.002, 0.18)
    x += 0.5 * (osc(hz("F#2"), n) + 0.6 * osc(hz("C#3"), n) + 0.3 * osc(hz("F#3"), n)) * env(n, 0.003, 0.22)
    y = room(x, 300, rt=0.9, mix=0.6, lo=200, hi=9000)[:n][::-1].copy()
    y *= (np.clip(t / D, 0, 1) ** 1.2)[:, None]
    k = N(0.004)
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None] ** 2
    save("inhale0", np.concatenate([y, np.zeros((N(0.008), 2))]), D + 0.004, fade_end=0.001)
    # --- op ticks, one per SCHEDULE start
    for i, (s, *_rest) in enumerate(SCHEDULE):
        nxt = SCHEDULE[i + 1][0] if i + 1 < len(SCHEDULE) else s + 3.75
        prv = s - SCHEDULE[i - 1][0] if i else 120.0
        spacing = min(nxt - s, prv) / FPS
        save(f"op{i + 1:02d}", room(op_tick(i, spacing), 500 + i, rt=0.25, mix=0.08, lo=2000, hi=12000)[: N(0.16)],
             PRE, fade_end=0.01, folder=TICKS)
    (FX / "takes.json").write_text(json.dumps({k: {a: b for a, b in v.items() if a != "file"} for k, v in TAKES.items()}, indent=1))
    return TAKES


# ================================================================ cue map
# name: (takes, peak dBFS in the premix [bed normalized to -18 dBFS RMS], pan, min gap in frames for duplicates)
# Alignment comes from each take: attack (5 ms pre-roll), lock (form), peak (whoosh), end (riser, inhale).
CUE_MAP = {
    "form":     (["form0", "form1", "form2"], -18.0, 0.0, 6.0),
    "dissolve": (["dissolve0", "dissolve1", "dissolve2"], -20.0, 0.0, 6.0),
    "type":     (["type0", "type1", "type2", "type3", "type4", "type5"], -19.0, 0.0, 1.5),
    "click":    (["click0", "click1", "click2", "click3"], -11.0, 0.0, 3.0),
    "whoosh":   (["whoosh0", "whoosh1", "whoosh2"], -17.0, 0.0, 12.0),
    "snap":     (["snap0", "snap1", "snap2"], -16.0, 0.0, 4.0),
    "tab":      (["tab0", "tab1"], -16.0, 0.0, 4.0),
    "riser":    (["riser0"], -13.0, 0.0, 2.0),
    "inhale":   (["inhale0"], -19.0, 0.0, 2.0),
    "impact":   (["impact0", "impact1"], -9.0, 0.0, 4.0),
    "bloom":    (["bloom0", "bloom1"], -16.0, 0.0, 20.0),
    "pop":      (["pop0", "pop1", "pop2"], -18.0, 0.0, 3.0),
}
JITTER = {"type": (1.5, 0.12), "click": (1.0, 0.06), "pop": (0.5, 0.1), "snap": (0.8, 0.1),
          "form": (0.8, 0.0), "dissolve": (1.0, 0.0)}   # (dB, pan) spread, deterministic

# Sweeteners that belong to the music structure, on the beat grid (frame = 30 k).
# (frame, name, note, options)   options: db offset, pan
MUSIC_CUES = [
    (930, "riser", "music: bars 7-8 riser, f720 -> f930, cut dead into the gap", {}),
    (960, "inhale", "music: the gap f930-960, a reversed breath into the drop", {}),
    (960, "impact", "music: THE DROP sub layer, A1", {}),
]
# A section cue with one of these names inside its window merges into the music cue.
OWNED = {"riser": (690, 936), "inhale": (900, 962), "impact": (958, 962)}

# Op ticks: level by section (dB peak) and a small alternating pan in the stream so neighbours separate.
def tick_level(i):
    if i < 5:
        return -13.5          # ops 1-5, two to four beats apart: featured
    if i < 20:
        return -14.5          # ops 6-20, one beat to 1/2 beat
    if i < 36:
        return -15.5          # ops 21-36, 1/4 beat
    return -16.5              # ops 37-52, 1/8 beat (many: they sum)


def tick_pan(i):
    return 0.0 if i < 20 else (0.14 if i % 2 else -0.14)


# Score ducks (frame, lead s, recovery s, dB): a dip under the drop's sub layer keeps the
# peak-to-loudness ratio low so the -14 LUFS normalization in stage.finish stays linear.
DUCKS = [(DROP_F, 0.012, 0.30, 4.0)]
# Bed automation under the dense tick passages (film s, dB), applied to the score before mixing.
TICK_DUCK = [(9.8, 0.0), (10.0, -1.0), (12.0, -1.5), (14.0, -2.0), (15.5, -2.0), (15.55, 0.0)]
# Master: a deterministic look-ahead peak limiter on the summed mix (4x oversampled detection), with
# its ceiling set from the premix loudness so the final -14 LUFS gain lands near -2 dBTP. The source is
# a loud master (drop kicks at 0 dBFS) and the drop stacks the impact on its kick.
LIMIT_PLR = 12.0             # ceiling = integrated loudness (after limiting) + this (dB)
LIMIT_MAX_GR = 6.0           # never take more than this off a peak; the loudness target drops instead
LIMIT_LOOK, LIMIT_RELEASE = 0.002, 0.050


def section_cues():
    out = []
    for name in SECTIONS:
        try:
            mod = importlib.import_module(name)
        except Exception as e:  # sections are written in parallel: report, keep mixing
            print(f"!! could not import {name}: {type(e).__name__}: {e}")
            continue
        for entry in getattr(mod, "SOUND_CUES", []) or []:
            frame, cname, note, *rest = entry
            opts = rest[0] if rest and isinstance(rest[0], dict) else {}
            out.append((float(frame), str(cname), f"{name}: {note}", opts))
    return out


def op_cues():
    out = []
    for i, (s, m, path, short) in enumerate(SCHEDULE):
        out.append((float(s), f"op{i + 1:02d}", f"op {i + 1:02d}/52 {m} {path}", {}))
    return out


def make_cue(take, f, db, pan_, note, name):
    info = TAKES[take]
    hit, length = info["hit"], info["length"]
    t0 = f / FPS - hit
    tail = 0.028
    if t0 + length > END_CLEAR:       # keep the end clean
        length = max(hit + 0.05, END_CLEAR - t0)
        tail = min(0.4, max(0.03, length - hit - 0.01))
    start = 0.0
    if t0 < 0:                        # a take whose head would start before the film: trim the head
        start = -t0
    return st.Cue(info["file"], f, hit * 1000, start, length - start, db, f"{name} [{take}] {note}", pan=pan_, tail=tail)


def collect(verbose=True):
    """Return stage Cues for the music sweeteners, the op ticks and every section cue."""
    music = [(float(f), n, note, dict(o), True) for f, n, note, o in MUSIC_CUES]
    sect, absorbed = [], []
    for f, n, note, o in section_cues():
        if n in OWNED and OWNED[n][0] <= f <= OWNED[n][1]:
            absorbed.append((f, n, note))
            continue
        sect.append((f, n, note, o, False))
    unknown, merged, kept = {}, [], []
    for c in music + sorted(sect, key=lambda c: c[0]):
        f, name, note, opts, is_music = c
        if name not in CUE_MAP:
            unknown.setdefault(name, []).append(f)
            continue
        gap = CUE_MAP[name][3]
        twin = next((k for k in kept if k[1] == name and abs(k[0] - f) < gap), None)
        if twin is not None:
            merged.append((f, name, note, twin[0]))
            continue
        kept.append(c)
    kept.sort(key=lambda c: c[0])
    cues, count, lines = [], {}, []
    for f, name, note, opts, is_music in kept:
        takes, db, pn, _ = CUE_MAP[name]
        i = count[name] = count.get(name, -1) + 1
        take = takes[i % len(takes)]
        dj, pj = JITTER.get(name, (0.0, 0.0))
        h = math.sin(12.9898 * (i + 1) + 78.233 * len(name)) * 43758.5453
        r1, r2 = 2 * (h - math.floor(h)) - 1, math.sin(3.7 * i + 1.3)
        db_ = db + opts.get("db", 0.0) + dj * r1
        pan_ = max(-1.0, min(1.0, opts.get("pan", pn) + pj * r2))
        if not 0 <= f < SECONDS * FPS:
            print(f"!! cue outside the film skipped: {name} f{f:.1f} ({note})")
            continue
        if f / FPS > END_CLEAR - 0.05:
            print(f"!! cue in the silent tail skipped: {name} f{f:.1f} ({note})")
            continue
        cues.append(make_cue(take, f, db_, pan_, note, name))
        lines.append(f"  f{f:7.2f}  {f / FPS:6.3f}s  {name:<9} {take:<10} {db_:6.1f} dB  pan {pan_:+.2f}  {note}")
    ticks = []
    for f, take, note, _ in op_cues():
        i = int(take[2:]) - 1
        ticks.append(make_cue(take, f, tick_level(i), tick_pan(i), note, "tick"))
    if verbose:
        print(f"cues: {len(cues)} ({len(sect)} from sections, {len(music)} music sweeteners) + {len(ticks)} op ticks")
        for ln in lines:
            print(ln)
        for f, name, note, at in merged:
            print(f"  merged duplicate: {name} f{f:.1f} ({note}) -> kept f{at:.2f}")
        for f, name, note in absorbed:
            print(f"  owned by the score: {name} f{f:.1f} ({note}) -> the music {name}")
        if unknown:
            print("!! unknown cue names (not mixed):", {k: [round(x, 1) for x in v] for k, v in unknown.items()})
        frames = sorted(c.frame for c in cues if not c.action.startswith(("riser", "inhale", "type")))
        busy, last = [], -1e9
        for a in frames:
            k = sum(1 for b in frames if a <= b < a + BEAT_F)
            if k > 3 and a >= last + BEAT_F:
                busy.append(f"f{a:.0f} ({k})")
                last = a
        if busy:
            print("  note: more than 3 section cues (type excluded) within one beat from " + ", ".join(busy))
    return cues + ticks


# ================================================================ mix, meter, deliver
def bed(score):
    """The score with the mix automation (the duck under the dense ticks)."""
    t = np.arange(len(score)) / R
    kt, kd = zip(*TICK_DUCK)
    g = 10 ** (np.interp(t, kt, kd, left=0.0, right=0.0) / 20)
    return (score * g[:, None]).astype("f4")


def limiter_gain(bus, ceiling_db):
    """Per-sample gain (n,) that keeps the 4x-oversampled peak of bus under ceiling_db."""
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    from scipy.signal import resample_poly
    x = np.asarray(bus, "f8")
    up = resample_poly(x, 4, 1, axis=0)
    pk = np.abs(up).max(1)[: 4 * len(x)].reshape(-1, 4).max(1)
    need = np.minimum(1.0, 10 ** (ceiling_db / 20) / np.maximum(pk, 1e-9))
    L = max(1, round(LIMIT_LOOK * R))
    g = uniform_filter1d(minimum_filter1d(need, 2 * L + 1, mode="nearest"), L + 1, mode="nearest")
    rel = 1 - math.exp(-1 / (LIMIT_RELEASE * R))
    out = np.empty_like(g)
    cur = 1.0
    for i, v in enumerate(g.tolist()):
        cur = v if v < cur else min(v, cur + (1 - cur) * rel)
        out[i] = cur
    return out


def master(bus):
    """Limit the summed mix. Returns (limited bus, gain curve, ceiling dBFS)."""
    from scipy.signal import resample_poly
    peak = 20 * np.log10(np.abs(resample_poly(np.asarray(bus, "f8"), 4, 1, axis=0)).max())
    level = meter(bus)["input_i"]
    for _ in range(3):                      # the limited mix is a little quieter: settle the ceiling
        ceiling = max(level + LIMIT_PLR, peak - LIMIT_MAX_GR)
        g = limiter_gain(bus, ceiling)
        out = (bus * g[:, None]).astype("f4")
        new = meter(out)["input_i"]
        if abs(new - level) < 0.05 or ceiling == peak - LIMIT_MAX_GR:
            break
        level = new
    return out, g, ceiling


def meter(bus):
    v, _, _ = st._meter(np.asarray(bus, "f4"), f"loudnorm=I={TARGET_LUFS}:TP=-1.8:LRA=10")
    return {k: float(v[k]) for k in ("input_i", "input_tp", "input_lra")}


def loudness_target(bus):
    """Keep ffmpeg loudnorm in linear mode (no dynamic compression): peak + gain must stay <= -1.8 dBTP."""
    m = meter(bus)
    plr = m["input_tp"] - m["input_i"]
    target = min(TARGET_LUFS, -1.9 - plr)
    if target < TARGET_LUFS:
        print(f"!! peak-to-loudness {plr:.1f} dB: target lowered to {target:.1f} LUFS to stay linear")
    return target, m


def measure(path):
    r = sp.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
               stderr=sp.PIPE, text=True).stderr
    tail = r[r.rindex("Summary:"):]
    get = lambda key: float(tail.split(key)[1].split()[0])  # noqa: E731
    return dict(I=get("I:"), LRA=get("LRA:"), TP=get("Peak:"))


def kweight(x):
    """ITU-R BS.1770 K-weighting at 48 kHz (per channel)."""
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    return lfilter(b2, a2, lfilter(b1, a1, x, axis=0), axis=0)


def lufs(xk, a, b):
    seg = xk[round(a * R): round(b * R)]
    return -0.691 + 10 * np.log10(np.sum(np.mean(seg**2, axis=0)) + 1e-20)


def transient(x, t, w=0.06):
    """Attack measures near t, in seconds: the >2 kHz 1 ms-envelope peak, the full-band 10 % rise and
    the steepest 4 ms rise of the <200 Hz envelope (the kick, robust against a loud bar before it)."""
    m = np.asarray(x, "f8").mean(1)
    a, b = round((t - w) * R), round((t + w) * R)
    hi = hp(m[a - R // 10: b], 2000, 4)[R // 10:]
    e = np.convolve(hi**2, np.ones(48) / 48, "same")
    full = np.sqrt(np.convolve(m[a:b] ** 2, np.ones(48) / 48, "same"))
    k = int(full.argmax())
    lo = lp(m[a - R // 10: b], 200, 4)[R // 10:]
    le = 10 * np.log10(np.convolve(lo**2, np.ones(96) / 96, "same") + 1e-12)
    d = le[192:] - le[:-192]
    return (a + int(e.argmax())) / R, (a + int(np.argmax(full >= 0.1 * full[k]))) / R, (a + 96 + int(d.argmax())) / R


def check(score, bus=None, label="score"):
    """Print the measurements recorded in audio/MUSIC.md."""
    x = score.astype("f8")

    def rms(a, b):
        y = x[round(a * R): round(b * R)]
        return 20 * np.log10(np.sqrt(np.mean(y**2)) + 1e-12)

    def step(t, w=0.03):
        y = x[round((t - w) * R): round((t + w) * R)]
        return float(np.max(np.abs(np.diff(y, axis=0))))

    for name, t in (("drop", DROP_F / FPS), ("final hit (cut)", FINAL_F / FPS)):
        hf, rise, kick = transient(x, t)
        print(f"{label}: {name:15s} expected {t:7.4f}s  >2kHz peak {1000 * (hf - t):+5.1f} ms  "
              f"full-band 10% rise {1000 * (rise - t):+5.1f} ms  <200Hz steepest rise {1000 * (kick - t):+5.1f} ms")
    print(f"{label}: cut 18.000s  rms 50ms before/after {rms(17.92, 17.97):6.1f}/{rms(18.03, 18.08):6.1f} dB  "
          f"1s before/after {rms(17.0, 17.97):6.1f}/{rms(18.03, 19.0):6.1f} dB  max step {step(18.0):.3f} "
          f"(natural downbeats: {', '.join(f'{step(s):.3f}' for s in (16.5, 17.0, 17.5))})")
    xk = kweight(x)
    bars = [(f"bar {k + 1}", 2 * k, 2 * k + 2) for k in range(8)]
    bars[-1] = ("bar 8a", 14.0, 15.5)
    bars += [("gap", 15.5, 16.0), ("drop bar", 16.0, 18.0), ("hit+decay", 18.0, 19.0), ("fade", 19.0, 19.7), ("tail", 19.7, 20.0)]
    print(f"{label}: per-section loudness (K-weighted, ungated) and RMS")
    for nm, a, b in bars:
        print(f"   {nm:10s} {a:5.2f}-{b:5.2f}s  {lufs(xk, a, b):6.1f} LUFS  {rms(a, b):6.1f} dBFS")
    print(f"{label}: sample peak {20 * np.log10(np.max(np.abs(x)) + 1e-12):.2f} dBFS; last nonzero sample "
          f"{np.max(np.nonzero(np.any(x != 0, axis=1))[0]) / R:.3f}s")


def stems_out(b, full, lim_gain, cues, folder, gain_db):
    """Music-only and effects-only stems with the full mix's limiter gain and normalization."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    music = st.mix_audio(SECONDS, FPS, b, [], ducks=DUCKS)
    g = 10 ** (gain_db / 20) * lim_gain[:, None]
    for nm, y in (("music", music), ("fx", full - music), ("full", full)):
        p = folder / f"audio-{nm}.wav"
        wavfile.write(p, R, (y * g).astype(np.float32))
        print(p)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("picture", nargs="?")
    ap.add_argument("output", nargs="?")
    ap.add_argument("--premix", help="write the normalized mix to this WAV (no picture needed)")
    ap.add_argument("--check", action="store_true", help="print score and premix measurements")
    ap.add_argument("--stems", help="write normalized music-only, fx-only and full WAVs into this folder")
    args = ap.parse_args()
    if not (args.premix or args.check or args.stems or (args.picture and args.output)):
        ap.error("give <picture.mp4> <out.mp4>, or --premix <file.wav>, --stems <dir> or --check")

    score = build_score()
    synth()
    print(f"score: {SCORE.relative_to(ROOT)}; takes: {len(TAKES)} in {FX.relative_to(ROOT)}/")
    if args.check:
        check(score)
    cues = collect()
    b = bed(score)
    raw = st.mix_audio(SECONDS, FPS, b, cues, ducks=DUCKS)
    m0 = meter(raw)
    bus, lim, ceiling = master(raw)
    gr = -20 * np.log10(lim)
    print(f"mix: {m0['input_i']:.1f} LUFS, {m0['input_tp']:.1f} dBTP; limiter ceiling {ceiling:.1f} dBFS: max reduction "
          f"{gr.max():.1f} dB at {gr.argmax() / R:.3f}s, >1 dB for {np.mean(gr > 1) * SECONDS * 1000:.0f} ms, "
          f">3 dB for {np.mean(gr > 3) * SECONDS * 1000:.0f} ms")
    target, m = loudness_target(bus)
    gain = target - m["input_i"]
    print(f"premix: {m['input_i']:.1f} LUFS, {m['input_tp']:.1f} dBTP -> target {target:.1f} LUFS (gain {gain:+.2f} dB)")
    if args.check:
        norm = bus * 10 ** (gain / 20)
        mm = meter(norm)
        print(f"normalized premix: {mm['input_i']:.2f} LUFS integrated, {mm['input_tp']:.2f} dBTP, LRA {mm['input_lra']:.1f} LU")
        check(norm, label="premix")
        for a, b_ in ((0, 4), (4, 8), (8, 12), (12, 15.5), (16, 18), (18, 19.7)):
            print(f"   limiter {a:5.2f}-{b_:5.2f}s: max reduction {gr[round(a * R): round(b_ * R)].max():4.1f} dB")
    if args.stems:
        stems_out(b, raw, lim, cues, args.stems, gain)
    if args.premix:
        out = Path(args.premix)
        out.parent.mkdir(parents=True, exist_ok=True)
        wavfile.write(out, R, (bus * 10 ** (gain / 20)).astype(np.float32))
        print(out, measure(out))
    if args.picture and args.output:
        log = Path(args.output).with_suffix(".cues.json")
        if log.exists() and not Path(args.output).exists():
            log.unlink()   # left over from an interrupted run of this script
        if Path(args.output).exists():
            raise FileExistsError(args.output)
        # The limited premix is the bed; the cues are already in it (no cue is mixed twice).
        st.finish(args.picture, args.output, SECONDS, FPS, bed=bus, cues=(), ducks=(), fade=0.0, lufs=target)
        log.write_text(json.dumps([vars(c) for c in cues], default=str, indent=2), "utf8")
        dur = float(sp.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", args.output]))
        print(args.output, measure(args.output), f"duration {dur:.3f}s", log)


if __name__ == "__main__":
    main()
