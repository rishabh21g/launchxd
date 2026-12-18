"""Score edit, synthesized jelly effects, cue mapping and the master mux for the Jellykit film.

    .venv/bin/python src/mix.py out/picture.mp4 out/Jellykit.mp4   # mux the master (30 s / 60 fps picture)
    .venv/bin/python src/mix.py --premix work/premix.wav            # the same mix as a WAV, no picture needed
    .venv/bin/python src/mix.py --check                             # rebuild everything and print measurements
    .venv/bin/python src/mix.py --stems work/audio-stems            # music-only, effects-only and full WAVs (same gain)
    .venv/bin/python src/mix.py --premix work/t.wav --cues-json c.json   # add test cues ([frame, name, note, {opts}])

Every run rebuilds audio/score-30.wav and audio/fx/*.wav (deterministic numpy/scipy, a few seconds of
CPU; ffmpeg decodes the MP3 and runs the meters).

Score: "Be Happy" by Michael Ramir C. (Mixkit Stock Music Free License), 120.008 BPM measured (no
stretch), A minor / C major. Edit map (film <- source, see audio/MUSIC.md):
  film  0.000 (f0)     <- 0.0025 s   beat 0: the 8-bar intro (bass + drums, highs enter at bar 7)
  film 16.000 (f960)   <- 55.9989 s  cut to source bar 29, the fullest chorus (LOCAL starts)
  film 22.000 (f1320)  <- 67.9981 s  cut to source bar 35: the kick-less second half of the breakdown,
                                     its own riser climbing into the drop
  film 25.500-25.990   music gap (-60 dB) under the inhale (f1530-1560); the music returns on the
                                     drop's leading click (film 25.991 s), the kick body follows at ~26.000-26.006
  film 26.000 (f1560)  <- 71.998 s   THE DROP (source beat 144, kick and bass back), no cut
  film 28.000 (f1680)  <- 87.9968 s  cut to the track's own final note (source beat 176), natural decay
  film 29.0 -> 29.8    cos^2 fade of that decay to digital silence

Cues: section modules export SOUND_CUES = [(frame, name, note), ...] (audio/CUES.md). An optional 4th
element dict may carry {"db": offset dB, "pan": -1..1}. The mixer adds the music sweeteners in
MUSIC_CUES (riser, inhale, impact); a section cue with one of those names inside its OWNED window merges
into the music cue. Cue density is capped: duplicates of one name closer than its min gap merge, no more
than two section cues may start inside any 3-frame window, and the effects bus ducks gently (<= 4 dB)
where the onset rate is high.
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
from scipy.ndimage import gaussian_filter1d
from scipy.signal import butter, fftconvolve, istft, lfilter, sosfilt, stft

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT.parent.parent / "skills" / "launchxd-studio" / "scripts"))
from common import BEAT_F, DROP, FPS, SECONDS  # noqa: E402
import stage as st  # noqa: E402

R = st.RATE
BEAT_S = BEAT_F / FPS                       # 0.5 s
MUSIC = ROOT / "assets" / "music" / "be-happy-942.mp3"
SCORE = ROOT / "audio" / "score-30.wav"
FX = ROOT / "audio" / "fx"
SECTIONS = ["open", "wall", "local", "endcard"]

# ---------------------------------------------------------------- measured landmarks (source seconds)
# Kick-onset grid fitted over the whole track: 0.499968 s/beat (120.0077 BPM), beat 0 at 0.0025 s,
# median residual 2.5 ms. The drift over the edit is < 0.4 ms, so the score is not time-stretched.
SRC_ZERO = 0.0025          # beat 0 -> film 0
SRC_CHORUS = 55.9989       # beat 112, source bar 29: the fullest section before the breakdown
SRC_BREAK = 67.9981        # beat 136, source bar 35: second half of the breakdown (kick out, riser)
SRC_DROP = 71.9978         # beat 144: kick + bass return (lands at film 26.000 via the f1320 segment)
SRC_FINAL = 87.9968        # beat 176: the final note (A bass under a C/E chord), ~2 s natural decay
EDITS = [(0, SRC_ZERO), (960, SRC_CHORUS), (1320, SRC_BREAK), (1680, SRC_FINAL)]
DROP_F = DROP              # 1560
FINAL_F = 1680             # k=56, 28.000 s
GAP = (25.500, 25.990)     # music gap (film s); the drop's leading click starts at film 25.991 s
GAP_IN = 0.002             # back-in ramp, ending just before that click (masks the step)
GAP_FLOOR_DB = -60.0
TAIL_FADE = (29.0, 29.8)   # cos^2 fade of the final note's decay, digital silence after
END_CLEAR = 29.85          # every effect has finished by this time (s)
TARGET_LUFS = -14.0
# Gentle fader ride (film s, dB). The source intro is already sparser than its chorus (-18 vs -14 LUFS);
# a small extra dip under the busy open section leaves room for the landings.
RIDE = [(0.0, -1.5), (8.0, -0.75), (15.99, 0.0)]


# ================================================================ score
def cos2(t, a, b):
    """1 before a, 0 after b, cos^2 between."""
    g = np.clip((t - a) / (b - a), 0, 1)
    return np.cos(np.pi / 2 * g) ** 2


def build_score():
    n = SECONDS * R
    bus = st.music_cut(str(MUSIC), EDITS, SECONDS, FPS).astype("f8")
    t = np.arange(n) / R
    kt, kd = zip(*RIDE)
    ride = np.where(t < kt[-1], np.interp(t, kt, kd), 0.0)
    g = 10 ** (ride / 20)
    # The gap: 12 ms cos^2 out at 25.500 s, the floor, and a 2 ms cos^2 back in that completes as the
    # drop's leading click starts (film 25.991 s; source 71.989 s); the kick body follows at 26.000 s.
    # A slower or earlier return would put the breakdown's synth back in first, as a false attack.
    floor = 10 ** (GAP_FLOOR_DB / 20)
    out = cos2(t, GAP[0], GAP[0] + 0.012)
    back = 1 - cos2(t, GAP[1] - GAP_IN, GAP[1])
    gap = np.where(t < GAP[0] + 0.012, out, np.where(t < GAP[1] - GAP_IN, 0.0, back))
    gap = floor + (1 - floor) * np.where(t < GAP[0], 1.0, gap)
    gap[t >= GAP[1]] = 1.0
    bus *= (g * gap)[:, None]
    bus *= cos2(t, *TAIL_FADE)[:, None]
    bus[t >= TAIL_FADE[1]] = 0.0
    SCORE.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(SCORE, R, bus.astype(np.float32))
    return bus.astype("f4")


# ================================================================ synthesis helpers
PRE = 0.005          # attack-aligned takes start 5 ms before the attack
TAKES = {}           # take name -> {hit: alignment point (s), length (s), file}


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
PENT_NOTES = ["A", "C", "D", "E", "G"]          # A minor pentatonic (= C major pentatonic), the score's key


def hz(name):
    """'A1' -> 55 Hz."""
    return 440.0 * 2 ** ((NOTE[name[:-1]] + 12 * (int(name[-1]) + 1) - 69) / 12)


def pent(i, octave):
    """i-th note of A minor pentatonic counting up from A<octave> (A3, C4, D4, E4, G4, A4, ...)."""
    nm = PENT_NOTES[i % 5]
    return hz(f"{nm}{octave + i // 5 + (0 if nm == 'A' else 1)}")


def soft(x, drive):
    return np.tanh(drive * x) / np.tanh(drive)


def gauss(t, mu, rise, fall):
    s = np.where(t < mu, rise, fall)
    return np.exp(-0.5 * ((t - mu) / s) ** 2)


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


def formant_tone(f, n, fc, width=0.7, harmonics=10, phase=0.0):
    """Band-limited saw on the pitch track f whose harmonics are weighted by a moving formant fc (Hz):
    the rubbery 'boing' colour. f and fc are arrays (or scalars) per sample."""
    f = np.broadcast_to(np.asarray(f, float), (n,))
    fc = np.broadcast_to(np.asarray(fc, float), (n,))
    ph = 2 * np.pi * np.cumsum(f) / R + phase
    y = np.zeros(n)
    for h in range(1, harmonics + 1):
        fh = h * f
        w = np.exp(-0.5 * ((np.log2(np.maximum(fh, 20)) - np.log2(fc)) / width) ** 2) * (fh < 16000)
        y += w * np.sin(h * ph) / h ** 0.6
    return y


def save(name, y, hit, fade_end=0.005):
    """Write a 48 kHz float stereo take peaking at -1 dBFS; hit = alignment point in seconds."""
    y = stereo(np.asarray(y, float)).copy()
    k = min(len(y), N(fade_end))
    y[len(y) - k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None] ** 2
    y *= 0.891 / (np.max(np.abs(y)) + 1e-12)
    FX.mkdir(parents=True, exist_ok=True)
    wavfile.write(FX / f"{name}.wav", R, y.astype(np.float32))
    TAKES[name] = dict(hit=float(hit), length=len(y) / R, file=str(FX / f"{name}.wav"))


def env_peak(y, win=0.01):
    """Time (s) of the loudest 10 ms of a take: the alignment point of whooshes."""
    e = np.convolve(np.sum(np.asarray(y, float).reshape(len(y), -1) ** 2, 1), np.ones(N(win)), "same")
    return int(e.argmax()) / R


def pre(x):
    """Prepend the attack pre-roll."""
    x = np.asarray(x, float)
    return np.concatenate([np.zeros((N(PRE),) + x.shape[1:]), x])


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


def bubble(n, f0, seed, decay=0.02, rise=0.0035, level=1.0):
    """A bubble pop: a sine that sweeps up onto f0 in a few ms (the classic 'plop'), plus its click."""
    t = tt(n)
    f = f0 * (0.42 + 0.58 * (1 - np.exp(-t / rise)))
    x = osc(f, n, seed) * env(n, 0.0004, decay)
    x += 0.14 * osc(2.01 * f, n) * env(n, 0.0003, decay * 0.35)
    x += 0.22 * hp(noise(n, seed), 3500) * env(n, 0.0001, 0.0006)
    return level * x


def at(n, y, t0):
    """Place mono y into a zero array of length n starting at t0 seconds."""
    out = np.zeros(n)
    a = N(t0)
    k = min(len(y), n - a)
    if k > 0:
        out[a: a + k] = y[:k]
    return out


# ================================================================ takes
def synth():
    TAKES.clear()
    # --- land: a jelly tile lands. A soft wet thump: a low sine falling onto its note (G2..E3), a short
    #     dark splat, and a small wet bloop that bends up just after contact. Attack-aligned.
    for k, nm in enumerate(("A2", "C3", "G2", "D3", "E3", "A2")):
        f0, n = hz(nm), N(0.42)
        t = tt(n)
        f = f0 * (1 + 1.3 * np.exp(-t / (0.009 + 0.002 * (k % 3))))
        body = osc(f, n) * env(n, 0.0008, 0.07 + 0.012 * (k % 3)) + 0.3 * osc(2 * f, n) * env(n, 0.0006, 0.028)
        splat = lp(noise(n, 600 + k), 1300 + 150 * (k % 2), 2) * env(n, 0.0004, 0.015)
        fb = f0 * (3.6 + 0.3 * (k % 2)) * (0.72 + 0.28 * (1 - np.exp(-t / 0.016)))
        bloop = osc(fb, n) * gauss(t, 0.014 + 0.002 * k, 0.004, 0.02)
        x = soft(1.4 * body, 1.0) + 0.5 * splat + 0.2 * bloop
        save(f"land{k}", room(pre(x), 600 + k, rt=0.25, mix=0.06, lo=200, hi=6000), PRE)
    # --- wobble: the rubbery boing tail of a landing. A formant-coloured tone on A3/C4/D4/E4 with a
    #     ~6 Hz pitch and formant wobble that damps out in ~0.5 s (two lobes per 3 Hz squash cycle).
    for k, nm in enumerate(("A3", "C4", "D4", "E4")):
        f0, n = hz(nm), N(0.7)
        t = tt(n)
        rate = 6.0 + 0.35 * k
        wob = np.exp(-t / 0.19) * np.sin(2 * np.pi * rate * t)
        f = f0 * (1 + 0.065 * wob) * (1 + 0.22 * np.exp(-t / 0.018))
        fc = f0 * 2.6 * (1 + 0.55 * wob)
        x = formant_tone(f, n, fc, 0.75, 8, k)
        x *= env(n, 0.004, 0.17) * (0.72 + 0.28 * np.cos(2 * np.pi * rate * t))
        save(f"wobble{k}", room(pre(lp(x, 4500)), 620 + k, rt=0.3, mix=0.08, lo=300, hi=6000), PRE, fade_end=0.05)
    # --- squish: compress, a long squeeze (~0.45 s). A wet band of noise sinking 1.7 kHz -> 550 Hz with
    #     a 20-odd Hz squelch, a tone sagging a minor third (C3/D3/E3 down), little bubbles squeezed out.
    #     Aligned on its onset (the press starts); the body peaks ~110 ms later.
    for k, nm in enumerate(("C3", "D3", "E3")):
        n = N(0.8)
        t = tt(n)
        g = np.random.default_rng(640 + k)
        fc = 1700 * (0.32 + 0.68 * np.exp(-t / 0.2)) * (1 + 0.14 * np.sin(2 * np.pi * (21 + 2 * k) * t + k))
        nz = swept(n, 640 + k, fc, 0.33)
        f = hz(nm) * 2 ** (-3 / 12 * np.clip(t / 0.42, 0, 1))
        tone = osc(f, n) + 0.3 * osc(2 * f, n) + 0.12 * osc(3 * f, n)
        amp = gauss(t, 0.11, 0.045, 0.2) * (t < 0.62)
        x = (0.22 * nz + 0.55 * tone) * amp
        for j in range(5):
            t0 = 0.06 + 0.07 * j + 0.02 * g.random()
            x += at(n, bubble(N(0.08), pent(int(g.integers(0, 5)), 5), 650 + 10 * k + j, 0.014, level=0.18 * (1 - 0.15 * j)), t0)
        save(f"squish{k}", room(pre(lp(x, 7000)), 640 + k, rt=0.3, mix=0.08, lo=300, hi=7000), PRE, fade_end=0.06)
    # --- merge: a gloopy join. Two tones a fourth and a fifth away glide into one note (A3/C4/D4) while a
    #     bubbling band rises; at the join a fat bloop bends up onto the note over a soft low thump, then a
    #     short wobble. Aligned on the JOIN (0.22 s lead-in).
    for k, nm in enumerate(("A3", "C4", "D4")):
        D = 0.22
        n = N(D + 0.55)
        t = tt(n)
        ft = hz(nm)
        p = np.clip(t / D, 0, 1) ** 1.6
        fa, fb = ft * 2 ** (7 / 12) * (2 ** (-7 / 12)) ** p, ft * 2 ** (-5 / 12) * (2 ** (5 / 12)) ** p
        lead = (osc(fa, n) + osc(fb, n, 1.0)) * gauss(t, D, 0.09, 0.012) * 0.35
        gl = swept(n, 660 + k, 320 * (2.8 ** p), 0.35) * (0.6 + 0.4 * np.sin(2 * np.pi * 17 * t) ** 2)
        gl *= gauss(t, D - 0.01, 0.08, 0.02) * 0.18
        u = np.maximum(t - D, 0)
        wob = np.exp(-u / 0.15) * np.sin(2 * np.pi * 6.2 * u)
        bl = formant_tone(ft * (0.62 + 0.38 * (1 - np.exp(-u / 0.014))) * (1 + 0.04 * wob), n, ft * 2.5 * (1 + 0.4 * wob), 0.8, 6)
        bl *= (t >= D) * np.exp(-u / 0.16) * np.clip(u / 0.002, 0, 1)
        thump = osc(hz("A2") * (1 + 0.8 * np.exp(-u / 0.01)), n) * (t >= D) * np.exp(-u / 0.06) * np.clip(u / 0.001, 0, 1)
        x = lead + gl + 0.8 * bl + 0.45 * thump
        save(f"merge{k}", room(lp(x, 6000), 660 + k, rt=0.35, mix=0.1, lo=250, hi=6000), D, fade_end=0.06)
    # --- pop: a bubble pop (A5/C6/D6/E6), ~25 ms. Attack-aligned.
    for k, nm in enumerate(("C6", "A5", "E6", "D6")):
        x = bubble(N(0.14), hz(nm), 680 + k, 0.022 + 0.003 * (k % 2))
        x += 0.25 * lp(noise(N(0.14), 685 + k), 2500) * env(N(0.14), 0.0004, 0.004)
        save(f"pop{k}", room(pre(x), 680 + k, rt=0.22, mix=0.07, lo=600, hi=9000), PRE)
    # --- divide: a cell splitting. A soft pluck on A minor pentatonic with a tiny downward "thwip" as the
    #     daughters part. Eight takes ascending A3 -> D5; the round robin walks up the scale through a run
    #     of divisions. Attack-aligned.
    for k in range(8):
        f0, n = pent(k, 3), N(0.45)
        t = tt(n)
        x = np.zeros(n)
        for h in range(1, 9):
            x += (1 / h ** 1.4) * osc(f0 * h * (1 + 0.0007 * h * h), n, h) * env(n, 0.0015, 0.2 / h ** 0.7)
        x += 0.25 * lp(noise(n, 700 + k), 2500) * env(n, 0.0003, 0.004)
        x += 0.22 * osc(2 * f0 * (1 + 0.6 * np.exp(-t / 0.01)), n) * env(n, 0.0005, 0.014)
        save(f"divide{k}", room(pre(lp(x, 5500)), 700 + k, rt=0.3, mix=0.09, lo=300, hi=8000), PRE, fade_end=0.04)
    # --- tick: a counter tick: a tiny tuned glass dot (A6 -> A7, ascending round robin), 12 ms decay.
    for k in range(6):
        n = N(0.08)
        x = grain(n, pent(k, 6), 0.011, 720 + k, 0.3)
        save(f"tick{k}", room(pre(x), 720 + k, rt=0.15, mix=0.05, lo=2000, hi=12000), PRE)
    # --- chip: a chip lights: a tiny tonal click that settles up onto its note (E5 G5 A5 C6 D6).
    for k in range(5):
        n = N(0.12)
        t = tt(n)
        f0 = pent(3 + k, 4)
        f = f0 * (0.93 + 0.07 * (1 - np.exp(-t / 0.004)))
        x = osc(f, n) * env(n, 0.0005, 0.045) + 0.25 * osc(2 * f, n) * env(n, 0.0004, 0.018)
        x += 0.2 * osc(f * 2.756, n) * env(n, 0.0003, 0.01)
        x += 0.35 * hp(noise(n, 740 + k), 4000) * env(n, 0.0001, 0.0006)
        save(f"chip{k}", room(pre(x), 740 + k, rt=0.2, mix=0.06, lo=1500, hi=11000), PRE)
    # --- whoosh: three noise bands peaking in turn, panned across, peak-aligned (0.9 s).
    for k in range(3):
        n, pk = N(0.9), 0.45
        t = tt(n)
        side = 1 if k % 2 == 0 else -1
        chans = []
        for ch in range(2):
            y = np.zeros(n)
            for j, ((f_a, f_b, f_c), gain, dt) in enumerate((((180, 380, 160), 0.9, -0.02),
                                                             ((650, 1900, 800), 0.6, 0.0),
                                                             ((2800, 7800, 3800), 0.3, 0.015))):
                fc = np.where(t < pk, f_a * (f_b / f_a) ** np.clip(t / pk, 0, 1),
                              f_b * (f_c / f_b) ** np.clip((t - pk) / (0.9 - pk), 0, 1))
                common = swept(n, 760 + 10 * k + j, fc, 0.55)
                own = swept(n, 790 + 10 * k + j + 100 * ch, fc, 0.55)
                y += gain * (0.8 * common + 0.45 * own) * gauss(t, pk + dt, 0.11 + 0.02 * k, 0.075)
            y += 0.5 * lp(noise(n, 780 + k), 110, 2) * gauss(t, pk, 0.05, 0.04) * 3
            chans.append(y)
        p = side * np.tanh((t - pk) / 0.12) * 0.55
        y = np.stack([chans[0] * np.sqrt(1 - p), chans[1] * np.sqrt(1 + p)], 1)
        save(f"whoosh{k}", y, env_peak(y), fade_end=0.05)
    # --- swipe: a small fast move: two short bands, 0.35 s, peak-aligned.
    for k in range(3):
        n, pk = N(0.36), 0.17
        t = tt(n)
        side = -1 if k % 2 == 0 else 1
        chans = []
        for ch in range(2):
            y = np.zeros(n)
            for j, ((f_a, f_b, f_c), gain) in enumerate((((500, 1500, 700), 0.7), ((1800, 5600, 2600), 0.45))):
                fc = np.where(t < pk, f_a * (f_b / f_a) ** np.clip(t / pk, 0, 1),
                              f_b * (f_c / f_b) ** np.clip((t - pk) / (0.36 - pk), 0, 1))
                y += gain * (0.8 * swept(n, 820 + 10 * k + j, fc, 0.5) + 0.4 * swept(n, 850 + 10 * k + j + 100 * ch, fc, 0.5))
            chans.append(y * gauss(t, pk, 0.06, 0.04))
        p = side * np.tanh((t - pk) / 0.05) * 0.4
        y = np.stack([chans[0] * np.sqrt(1 - p), chans[1] * np.sqrt(1 + p)], 1)
        save(f"swipe{k}", y, env_peak(y), fade_end=0.03)
    # --- snap: a lock or card lands: tight transient, a short knock, a small rubbery thump and a tuned
    #     ping (E6 / G6 / A6). Attack-aligned.
    for k, nm in enumerate(("E6", "G6", "A6")):
        n = N(0.24)
        t = tt(n)
        x = 0.7 * hp(noise(n, 870 + k), 3000, 2) * env(n, 0.0001, 0.0008)
        x += 0.6 * bp(noise(n, 873 + k), 250, 1200) * env(n, 0.0003, 0.009)
        x += 0.5 * osc(hz("A2") * (1 + 0.9 * np.exp(-t / 0.006)), n) * env(n, 0.0005, 0.03)
        f0 = hz(nm)
        x += 0.32 * (osc(f0, n) * env(n, 0.0004, 0.04) + 0.4 * osc(f0 * 2.756, n) * env(n, 0.0003, 0.012))
        save(f"snap{k}", room(pre(x), 870 + k, rt=0.3, mix=0.09, lo=600, hi=10000), PRE)
    # --- scribble: a pen stroke, ~0.55 s: bumps of bright friction at an irregular ~10 Hz stroke rate
    #     with the band moving as the pen changes direction, fibre crackle and a soft paper bed.
    #     Aligned on the start of the stroke.
    for k in range(3):
        D = 0.55
        n = N(D + 0.06)
        t = tt(n)
        g = np.random.default_rng(890 + k)
        strokes = np.zeros(n)
        tc = 0.01
        while tc < D:
            strokes += (0.55 + 0.45 * g.random()) * gauss(t, tc, 0.012, 0.03)
            tc += 0.06 + 0.05 * g.random()
        fc = 3400 * (1 + 0.35 * np.sin(2 * np.pi * (9 + k) * t + g.random() * 6))
        fr = swept(n, 890 + k, fc, 0.55)
        crack = hp(noise(n, 893 + k), 6000) * (g.random(n) < 0.01) * 6
        paper = lp(noise(n, 896 + k), 900)
        gate = np.clip(t / 0.015, 0, 1) * np.clip((D - t) / 0.04, 0, 1)
        x = (0.5 * fr * (0.25 + strokes) + 0.15 * crack * strokes + 0.08 * paper) * gate
        save(f"scribble{k}", room(pre(x), 890 + k, rt=0.2, mix=0.05, lo=800, hi=11000), PRE, fade_end=0.03)
    # --- bounce: the membrane bounce, a stretched rubber twang. A 120 ms creak of rising tension, then at
    #     the fling a fat formant 'boinng' that drops onto A2/G2/C3 and wobbles out (~0.6 s) over a soft
    #     thwump. Aligned on the fling (end of the creak).
    for k, nm in enumerate(("A2", "G2", "C3")):
        L = 0.12
        n = N(L + 0.9)
        t = tt(n)
        f0 = hz(nm)
        u = np.maximum(t - L, 0)
        on = (t >= L) * np.clip(u / 0.0015, 0, 1)
        creak = formant_tone(f0 * 1.5 * (1 + 0.6 * np.clip(t / L, 0, 1)), n, f0 * 9, 0.6, 10) * gauss(t, L - 0.005, 0.05, 0.004) * 0.12
        wob = np.exp(-u / 0.24) * np.sin(2 * np.pi * (5.4 + 0.3 * k) * u)
        f = f0 * (1 + 0.85 * np.exp(-u / 0.035)) * (1 + 0.06 * wob)
        fc = f0 * (6.5 * np.exp(-u / 0.12) + 2.6) * (1 + 0.3 * wob)
        tw = formant_tone(f, n, fc, 0.8, 14, k) * on * np.exp(-u / 0.26)
        thw = (0.6 * lp(noise(n, 910 + k), 300, 2) * np.exp(-u / 0.035) + 0.5 * osc(f0 / 2 * (1 + np.exp(-u / 0.02)), n) * np.exp(-u / 0.08)) * on
        x = creak + 0.9 * tw + thw
        save(f"bounce{k}", room(lp(x, 6000), 910 + k, rt=0.35, mix=0.09, lo=200, hi=6000), L, fade_end=0.08)
    # --- riser (music sweetener): f1410 -> f1530 (2.0 s) under the rush, on top of the score's own
    #     breakdown riser. Noise sweep + an A minor saw stack rising an octave, gated in 16ths that
    #     tighten to 32nds over the last beat; ends dead on the gap (25.500 s). End-aligned.
    def riser(D, seed, depth=0.55):
        n = N(D + 0.01)
        t = tt(n)
        p = np.clip(t / D, 0, 1)
        nz = [swept(n, seed + ch, 300 * (12000 / 300) ** (p**1.4), 0.7) for ch in range(2)]
        tone = np.zeros((n, 2))
        cut = 600 * (12000 / 600) ** p
        for v, (nm, det, side) in enumerate((("A2", -7, -0.4), ("E3", 6, 0.4), ("A3", 3, -0.2), ("C3", 8, 0.25), ("G3", -4, 0.1))):
            f = hz(nm) * 2 ** (det / 1200) * 2 ** (p**2)
            ph = 2 * np.pi * np.cumsum(f) / R + v
            y = sum(np.sin(h * ph) / h / (1 + (h * f / cut) ** 4) for h in range(1, 13))
            tone += pan(y, side)
        rate = np.where(t < D - BEAT_S, 4.0, 8.0) / BEAT_S
        phase = 2 * np.pi * np.cumsum(rate) / R
        gate = (1 - depth * p) + depth * p * (0.5 + 0.5 * np.cos(phase))
        amp = p**1.7 * np.cos(np.pi / 2 * np.clip((t - D) / 0.004, 0, 1)) ** 2
        return (0.55 * np.stack(nz, 1) + 0.5 * tone / 5 * gate[:, None]) * amp[:, None]
    D = (1530 - 1410) / FPS
    save("riser0", riser(D, 930), D, fade_end=0.002)
    # short risers (0.8 s) for section 'riser' cues outside the music window: end-aligned
    for k in range(2):
        save(f"rshort{k}", riser(0.8, 940 + 10 * k, 0.3), 0.8, fade_end=0.002)
    # --- inhale (music sweetener): the gap f1530 -> f1560. A reversed breath of air and a reversed soft
    #     A2/E3 swell, very quiet, sucking toward the drop; it stops 4 ms before f1560.
    D = 0.5
    n = N(D)
    t = tt(n)
    x = 0.9 * bp(noise(n, 960), 600, 7000) * env(n, 0.002, 0.18)
    x += 0.5 * (osc(hz("A2"), n) + 0.6 * osc(hz("E3"), n) + 0.3 * osc(hz("A3"), n)) * env(n, 0.003, 0.22)
    y = room(x, 960, rt=0.9, mix=0.6, lo=200, hi=9000)[:n][::-1].copy()
    y *= (np.clip(t / D, 0, 1) ** 1.2)[:, None]
    k = N(0.004)
    y[-k:] *= np.cos(np.linspace(0, np.pi / 2, k))[:, None] ** 2
    save("inhale0", np.concatenate([y, np.zeros((N(0.008), 2))]), D + 0.004, fade_end=0.001)
    # --- impact: THE DROP's sub layer: an A1 boom with a fast pitch drop, a big wet jelly slap (dark
    #     splat + a fat bloop bending up onto A3), a transient and a dark tail. Attack-aligned.
    for k in range(2):
        n = N(2.0)
        t = tt(n)
        f = hz("A1") + (170 - 20 * k - hz("A1")) * np.exp(-t / (0.028 + 0.008 * k))
        sub = soft(1.6 * osc(f, n) * env(n, 0.0008, 0.42 + 0.12 * k, hold=0.03), 1.0)
        punch = 0.8 * lp(noise(n, 970 + k), 280, 2) * env(n, 0.0005, 0.035)
        splat = 0.5 * lp(noise(n, 975 + k), 1600, 2) * env(n, 0.0004, 0.03)
        bl = 0.3 * formant_tone(hz("A3") * (0.6 + 0.4 * (1 - np.exp(-t / 0.02))), n, hz("A3") * 2.5, 0.8, 6) * env(n, 0.001, 0.09)
        trans = 0.45 * hp(noise(n, 980 + k), 2500, 2) * env(n, 0.0001, 0.003)
        tail = room(0.16 * bp(noise(n, 985 + k), 150, 2500) * env(n, 0.004, 0.25), 985 + k, rt=1.4, mix=0.9, lo=100, hi=2500)[:n]
        y = stereo(sub + punch + splat + bl) + stereo(trans) + tail
        save(f"impact{k}", pre(y), PRE, fade_end=0.3)
    # --- bloom: soft shimmer, A minor pentatonic voicing (A4 C5 E5 G5 D6 E6) with a 25 ms attack, slow
    #     beating partials, an air bloom and a long room. Attack-aligned.
    for k in range(2):
        n = N(2.4)
        t = tt(n)
        y = np.zeros(n)
        voic = (("A4", 0.40, 1.6), ("C5", 0.34, 1.4), ("E5", 0.32, 1.3), ("G5", 0.22, 1.1), ("D6", 0.16, 0.9), ("E6", 0.12, 0.7))
        for j, (nm, a, d) in enumerate(voic[k:] if k else voic):
            f0 = hz(nm)
            y += a * (osc(f0, n) + 0.5 * osc(f0 + 0.7 + 0.2 * j, n, 0.9)) * env(n, 0.025, d)
            y += 0.18 * a * osc(f0 * 3.0, n) * env(n, 0.01, d * 0.2)
        air = 0.2 * bp(noise(n, 990 + k), 5000, 15000) * env(n, 0.03, 0.4)
        y = room(0.6 * y + air, 990 + k, rt=2.2, mix=0.4, lo=400, hi=13000)[:n]
        fade = np.cos(np.pi / 2 * np.clip((t - 1.9) / 0.5, 0, 1)) ** 2
        save(f"bloom{k}", pre(y * fade[:, None]), PRE, fade_end=0.01)
    # --- type: one soft, fast key (6 variants). Attack-aligned.
    for k in range(6):
        x = key_strike(N(0.09), 1000 + 3 * k, bright=0.9 + 0.05 * (k % 3), body=0.8 + 0.1 * (k % 2))
        save(f"type{k}", room(pre(x), 1000 + k, rt=0.15, mix=0.04, lo=1000, hi=8000), PRE)
    (FX / "takes.json").write_text(json.dumps({k: {a: b for a, b in v.items() if a != "file"} for k, v in TAKES.items()}, indent=1))
    return TAKES


# ================================================================ cue map
# name: (takes, peak dBFS in the premix [bed normalized to -18 dBFS RMS], pan, min gap in frames between
# two cues of this name; closer duplicates merge into the earlier one)
CUE_MAP = {
    "land":     ([f"land{k}" for k in range(6)], -13.0, 0.0, 3.0),
    "wobble":   ([f"wobble{k}" for k in range(4)], -21.0, 0.0, 6.0),
    "squish":   ([f"squish{k}" for k in range(3)], -16.0, 0.0, 10.0),
    "merge":    ([f"merge{k}" for k in range(3)], -15.0, 0.0, 10.0),
    "pop":      ([f"pop{k}" for k in range(4)], -16.0, 0.0, 3.0),
    "divide":   ([f"divide{k}" for k in range(8)], -18.0, 0.0, 3.0),
    "tick":     ([f"tick{k}" for k in range(6)], -22.0, 0.0, 3.0),
    "chip":     ([f"chip{k}" for k in range(5)], -19.0, 0.0, 3.0),
    "whoosh":   ([f"whoosh{k}" for k in range(3)], -18.0, 0.0, 12.0),
    "swipe":    ([f"swipe{k}" for k in range(3)], -21.0, 0.0, 5.0),
    "snap":     ([f"snap{k}" for k in range(3)], -15.0, 0.0, 3.0),
    "scribble": ([f"scribble{k}" for k in range(3)], -21.0, 0.0, 12.0),
    "bounce":   ([f"bounce{k}" for k in range(3)], -14.0, 0.0, 10.0),
    "riser":    (["rshort0", "rshort1"], -19.0, 0.0, 30.0),
    "inhale":   (["inhale0"], -19.0, 0.0, 2.0),
    "impact":   (["impact0", "impact1"], -9.0, 0.0, 4.0),
    "bloom":    (["bloom0", "bloom1"], -18.0, 0.0, 20.0),
    "type":     ([f"type{k}" for k in range(6)], -19.0, 0.0, 1.5),
}
JITTER = {"land": (1.5, 0.12), "pop": (1.0, 0.15), "divide": (1.0, 0.3), "tick": (1.0, 0.15),
          "chip": (1.0, 0.15), "type": (1.5, 0.12), "snap": (0.8, 0.1), "wobble": (1.0, 0.1),
          "swipe": (1.0, 0.0), "merge": (0.5, 0.0)}   # (dB, pan) spread, deterministic
# Which cues win when the 3-frame density cap must drop one (lower = more important).
PRIORITY = {"impact": 0, "bounce": 1, "land": 2, "snap": 2, "merge": 2, "pop": 3, "squish": 3, "whoosh": 3,
            "bloom": 3, "scribble": 3, "riser": 3, "inhale": 3, "divide": 4, "chip": 5, "wobble": 5,
            "swipe": 5, "type": 6, "tick": 7}
DENSE_WINDOW = 3.0       # frames: no more than DENSE_MAX section cues may start inside any such window
DENSE_MAX = 2

# Sweeteners that belong to the music structure. (frame, name, note, options); options may name a take.
MUSIC_CUES = [
    (1530, "riser", "music: riser f1410 -> f1530 under the rush, cut dead into the gap", {"take": "riser0", "db": 4.0}),
    (1560, "inhale", "music: the gap f1530-1560, a reversed breath into the drop", {}),
    (1560, "impact", "music: THE DROP sub layer, A1 + jelly slap", {}),
]
# A section cue with one of these names inside its window merges into the music cue.
OWNED = {"riser": (1290, 1536), "inhale": (1500, 1562), "impact": (1556, 1564)}

# Score ducks (frame, lead s, recovery s, dB): a dip under the drop's sub layer keeps the
# peak-to-loudness ratio low so the -14 LUFS normalization stays linear.
DUCKS = [(DROP_F, 0.012, 0.30, 4.0)]
# Effects-bus density duck: onset rate (Gaussian-smoothed, sigma 0.12 s) above FX_RATE0 per second
# takes the bus down 3 dB per doubling, at most FX_DUCK_MAX dB.
FX_RATE0, FX_DUCK_MAX = 6.0, 4.0
# Master: a deterministic look-ahead peak limiter on the summed mix (4x oversampled detection).
LIMIT_PLR = 12.0             # ceiling = integrated loudness (after limiting) + this (dB)
LIMIT_MAX_GR = 6.0           # never take more than this off a peak; the loudness target drops instead
LIMIT_LOOK, LIMIT_RELEASE = 0.002, 0.050
EXTRA_CUES = []              # test cues from --cues-json


def section_cues():
    out = []
    for name in SECTIONS:
        try:
            mod = importlib.import_module(name)
        except Exception as e:  # sections are written in parallel: report, keep mixing
            print(f"!! could not import {name}: {type(e).__name__}: {e}")
            continue
        for entry in getattr(mod, "SOUND_CUES", []) or []:
            try:
                frame, cname, note, *rest = entry
                opts = rest[0] if rest and isinstance(rest[0], dict) else {}
                out.append((float(frame), str(cname), f"{name}: {note}", dict(opts)))
            except Exception as e:
                print(f"!! bad cue in {name}: {entry!r} ({e})")
    for entry in EXTRA_CUES:
        frame, cname, note, *rest = entry
        out.append((float(frame), str(cname), f"test: {note}", dict(rest[0]) if rest else {}))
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
    """Return (stage Cues, onset times in s of the section cues) after merging and thinning."""
    music = [(float(f), n, note, dict(o), True) for f, n, note, o in MUSIC_CUES]
    sect, absorbed, unknown = [], [], {}
    for f, n, note, o in section_cues():
        if n in OWNED and OWNED[n][0] <= f <= OWNED[n][1]:
            absorbed.append((f, n, note))
            continue
        if n not in CUE_MAP:
            unknown.setdefault(n, []).append(f)
            continue
        sect.append((f, n, note, o, False))
    # 1) same-name duplicates closer than the name's min gap merge into the earlier one
    merged, kept = [], []
    for c in sorted(sect, key=lambda c: c[0]):
        f, name = c[0], c[1]
        twin = next((k for k in kept if k[1] == name and abs(k[0] - f) < CUE_MAP[name][3]), None)
        if twin is not None:
            merged.append((f, name, c[2], twin[0]))
            continue
        kept.append(c)
    # 2) density cap: at most DENSE_MAX section cues start inside any DENSE_WINDOW frames; the most
    #    important cues are placed first, the rest only where there is room
    thinned, final = [], []
    for c in sorted(kept, key=lambda c: (PRIORITY.get(c[1], 9), c[0])):
        near = [k for k in final if abs(k[0] - c[0]) < DENSE_WINDOW]
        if len(near) >= DENSE_MAX:
            thinned.append((c[0], c[1], c[2], [round(k[0], 1) for k in near]))
            continue
        final.append(c)
    allc = sorted(music + final, key=lambda c: c[0])
    cues, count, lines, onsets = [], {}, [], []
    for f, name, note, opts, is_music in allc:
        takes, db, pn, _ = CUE_MAP[name]
        if "take" in opts:
            take = opts["take"]
        else:
            i = count[name] = count.get(name, -1) + 1
            take = takes[i % len(takes)]
        i = count.get(name, 0)
        dj, pj = JITTER.get(name, (0.0, 0.0))
        h = math.sin(12.9898 * (i + 1) + 78.233 * len(name)) * 43758.5453
        r1, r2 = 2 * (h - math.floor(h)) - 1, math.sin(3.7 * i + 1.3)
        db_ = db + opts.get("db", 0.0) + (0.0 if is_music else dj * r1)
        pan_ = max(-1.0, min(1.0, opts.get("pan", pn) + (0.0 if is_music else pj * r2)))
        if not 0 <= f < SECONDS * FPS:
            print(f"!! cue outside the film skipped: {name} f{f:.1f} ({note})")
            continue
        if f / FPS > END_CLEAR - 0.05:
            print(f"!! cue in the silent tail skipped: {name} f{f:.1f} ({note})")
            continue
        cues.append(make_cue(take, f, db_, pan_, note, name))
        if not is_music:
            onsets.append(f / FPS)
        lines.append(f"  f{f:7.1f}  {f / FPS:6.3f}s  {name:<9} {take:<10} {db_:6.1f} dB  pan {pan_:+.2f}  {note}")
    if verbose:
        print(f"cues: {len(cues)} placed ({len(final)} from sections, {len(music)} music sweeteners); "
              f"{len(merged)} merged, {len(thinned)} thinned, {len(absorbed)} owned by the score")
        for ln in lines:
            print(ln)
        for f, name, note, at_ in merged:
            print(f"  merged duplicate: {name} f{f:.1f} ({note}) -> kept f{at_:.1f}")
        for f, name, note, near in thinned:
            print(f"  thinned (density): {name} f{f:.1f} ({note}) -> already {near}")
        for f, name, note in absorbed:
            print(f"  owned by the score: {name} f{f:.1f} ({note}) -> the music {name}")
        if unknown:
            print("!! unknown cue names (not mixed):", {k: [round(x, 1) for x in v] for k, v in unknown.items()})
    return cues, np.array(onsets)


# ================================================================ mix, meter, deliver
def fx_duck(onsets):
    """Per-sample gain (n,) for the effects bus from the section-cue onset rate."""
    n = SECONDS * R
    ctl = 100                                   # control rate (Hz)
    hist = np.zeros(SECONDS * ctl)
    for t in onsets:
        hist[min(len(hist) - 1, int(t * ctl))] += 1
    rate = gaussian_filter1d(hist * ctl, 0.12 * ctl, mode="constant")    # onsets per second
    db = -np.minimum(FX_DUCK_MAX, 3.0 * np.log2(np.maximum(1.0, rate / FX_RATE0)))
    g = np.interp(np.arange(n) / R, np.arange(len(db)) / ctl, 10 ** (db / 20))
    return g, rate, db


def render_fx(cues, onsets):
    n = SECONDS * R
    bus = np.zeros((n, 2), "f8")
    for c in cues:
        y, hit = c.sound(fps=FPS)
        k = round((c.frame / FPS - hit) * R)
        a, b = max(0, k), min(n, k + len(y))
        if a < b:
            bus[a:b] += y[a - k: b - k]
    g, rate, db = fx_duck(onsets)
    return (bus * g[:, None]).astype("f4"), rate, db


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


def attack(x, t, w=0.04):
    """Attack measures near t (s): the steepest 2 ms rise of the >2 kHz and of the <150 Hz envelope
    (1 ms resolution, 2 ms windows), each relative to t, in ms."""
    m = np.asarray(x, "f8").mean(1)
    a, b = round((t - w) * R), round((t + w) * R)
    out = []
    for kind, fc in (("highpass", 2000), ("lowpass", 150)):
        y = sosfilt(butter(4, fc, kind, fs=R, output="sos"), m[a - R // 10: b])[R // 10:]
        e = 10 * np.log10(np.convolve(y**2, np.ones(96) / 96, "same") + 1e-12)
        d = e[96:] - e[:-96]
        out.append(1000 * ((a + 48 + int(d.argmax())) / R - t))
    return out


def check(score, label="score"):
    """Print the measurements recorded in audio/MUSIC.md."""
    x = score.astype("f8")

    def rms(a, b):
        y = x[round(a * R): round(b * R)]
        return 20 * np.log10(np.sqrt(np.mean(y**2)) + 1e-12)

    def step(t, w=0.03):
        y = x[round((t - w) * R): round((t + w) * R)]
        return float(np.max(np.abs(np.diff(y, axis=0))))

    for name, t in (("drop f1560", DROP_F / FPS), ("final note f1680", FINAL_F / FPS),
                    ("cut f960", 16.0), ("cut f1320", 22.0)):
        hi, lo = attack(x, t)
        print(f"{label}: {name:17s} at {t:7.3f}s  >2 kHz steepest rise {hi:+6.1f} ms  <150 Hz steepest rise {lo:+6.1f} ms")
    for t in (16.0, 22.0, 28.0):
        nat = ", ".join(f"{step(s):.3f}" for s in (t - 1.5, t - 1.0, t - 0.5))
        print(f"{label}: cut {t:.3f}s  rms 50 ms before/after {rms(t - 0.08, t - 0.03):6.1f}/{rms(t + 0.03, t + 0.08):6.1f} dB  "
              f"max step {step(t):.3f} (beats before it: {nat})")
    xk = kweight(x)
    secs = [("bars 1-2", 0, 4), ("bars 3-4", 4, 8), ("bars 5-6", 8, 12), ("bars 7-8", 12, 16),
            ("bars 9-11", 16, 22), ("bars 12-13a", 22, 25.5), ("gap", 25.5, 26.0), ("drop bar", 26.0, 28.0),
            ("final note", 28.0, 29.0), ("fade", 29.0, 29.8), ("tail", 29.8, 30.0)]
    print(f"{label}: per-section loudness (K-weighted, ungated) and RMS")
    for nm, a, b in secs:
        print(f"   {nm:12s} {a:5.2f}-{b:5.2f}s  {lufs(xk, a, b):6.1f} LUFS  {rms(a, b):6.1f} dBFS")
    nz = np.nonzero(np.any(np.abs(x) > 1e-6, axis=1))[0]
    print(f"{label}: sample peak {20 * np.log10(np.max(np.abs(x)) + 1e-12):.2f} dBFS; last sample above -120 dBFS "
          f"{nz.max() / R:.3f}s")


def stems_out(bed, fx, lim_gain, folder, gain_db):
    """Music-only and effects-only stems with the full mix's limiter gain and normalization."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    g = 10 ** (gain_db / 20) * lim_gain[:, None]
    for nm, y in (("music", bed), ("fx", fx), ("full", bed + fx)):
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
    ap.add_argument("--cues-json", help="extra test cues: a JSON list of [frame, name, note, {opts}]")
    args = ap.parse_args()
    if not (args.premix or args.check or args.stems or (args.picture and args.output)):
        ap.error("give <picture.mp4> <out.mp4>, or --premix <file.wav>, --stems <dir> or --check")
    if args.cues_json:
        EXTRA_CUES.extend(json.loads(Path(args.cues_json).read_text()))

    score = build_score()
    synth()
    print(f"score: {SCORE.relative_to(ROOT)}; takes: {len(TAKES)} in {FX.relative_to(ROOT)}/")
    if args.check:
        check(score)
    cues, onsets = collect()
    bed = st.mix_audio(SECONDS, FPS, score, [], ducks=DUCKS)     # normalized to -18 dBFS RMS, drop duck
    fx, rate, duck_db = render_fx(cues, onsets)
    print(f"fx bus: peak onset rate {rate.max():.1f}/s at {rate.argmax() / 100:.2f}s; density duck max "
          f"{-duck_db.min():.1f} dB, active (> 0.5 dB) for {np.mean(duck_db < -0.5) * SECONDS:.2f} s")
    raw = bed + fx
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
        for a, b_ in ((0, 8), (8, 16), (16, 22), (22, 25.5), (25.5, 28), (28, 30)):
            print(f"   limiter {a:5.2f}-{b_:5.2f}s: max reduction {gr[round(a * R): round(b_ * R)].max():4.1f} dB")
    if args.stems:
        stems_out(bed, fx, lim, args.stems, gain)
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
