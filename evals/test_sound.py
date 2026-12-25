"""Tests for the sound skill: the meter against FFmpeg's, every check on a good and a bad file, spotting and the mix.

All sound is made here. Each check must fail on the file with the fault and pass on the same file without it.
"""

import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills" / "launchxd-sound" / "scripts"
sys.path.insert(0, str(SCRIPTS))

try:
    import numpy as np

    import check
    import mix
    import soundlib as sl
    import spot
except ImportError:
    np = None

READY = np is not None and shutil.which("ffmpeg") and shutil.which("ffprobe")
R = 48000
LINES = [(0.6, 2.6), (3.4, 5.4), (8.4, 10.4)]  # a short pause, then a long one


def voice(seconds=12.0, lines=LINES):
    """Voice-like: a gliding 120 Hz buzz through two resonances, in syllables, with the lines' pauses."""
    t = np.arange(int(seconds * R)) / R
    phase = 2 * np.pi * np.cumsum(120 + 15 * np.sin(2 * np.pi * 0.7 * t)) / R
    y = np.zeros(len(t))
    for h in range(1, 30):
        f = 120 * h
        y += np.sin(h * phase + h) * (np.exp(-((f - 600) / 350) ** 2) + 0.5 * np.exp(-((f - 1800) / 500) ** 2) + 0.05)
    y *= 0.55 + 0.45 * np.sin(2 * np.pi * 4 * t) ** 2
    on = np.zeros(len(t))
    for a, b in lines:
        on[int(a * R):int(b * R)] = 1
    on = np.convolve(on, np.ones(960) / 960, "same")
    return stereo(0.12 * y * on)


def bed(seconds=12.0, level=0.1):
    t = np.arange(int(seconds * R)) / R
    y = sum(np.sin(2 * np.pi * f * t + f) for f in (110, 164.8, 220, 329.6, 440, 880)) / 6
    return stereo(level * y * (0.8 + 0.2 * np.sin(2 * np.pi * 2 * t)))


def tap():
    t = np.arange(int(0.1 * R)) / R
    y = np.random.default_rng(1).normal(size=len(t)) * np.exp(-t / 0.015)
    return stereo(np.concatenate((np.zeros(R // 50), 0.4 * y / np.abs(y).max())))


def stereo(y):
    return np.repeat(y[:, None], 2, 1).astype(np.float32)


def write(path, x):
    with wave.open(str(path), "wb") as f:
        f.setnchannels(x.shape[1])
        f.setsampwidth(2)
        f.setframerate(R)
        f.writeframes((np.clip(x, -1, 1) * 32767).round().astype("<i2").tobytes())
    return path


def at_level(x, target):
    return x * np.float32(sl.gain(target - sl.integrated(sl.steps(x))))


def ff(*cmd):
    subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-y", *map(str, cmd)], check=True)


def ebur128(path):
    err = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True, check=True).stderr
    return (float(re.findall(r"I:\s+(-?[\d.]+) LUFS", err)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", err)[-1]))


def script(name, *a):
    return subprocess.run([sys.executable, str(SCRIPTS / name), *map(str, a)], capture_output=True, text=True)


def verdicts(x, kind="talking-head", **kw):
    rows, facts = check.inspect(x, kind, **kw)
    return {what: v for v, what, _ in rows}, facts


@unittest.skipUnless(READY, "needs NumPy and FFmpeg")
class SoundCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()


class Meter(SoundCase):
    def test_loudness_and_true_peak_agree_with_ffmpeg(self):
        t = np.arange(8 * R) / R
        loud_then_quiet = bed(8, 0.5)
        loud_then_quiet[4 * R:] *= 0.03  # the relative gate has to leave this out
        between = stereo(0.7 * np.sin(2 * np.pi * 12000 * t + np.pi / 4))  # its peaks lie between the samples
        mix.edges(between, 0.5, 0.5)
        cases = {"voice": voice(), "bed": bed(), "gate": loud_then_quiet, "between": between,
                 "noise": np.random.default_rng(2).normal(0, 0.05, (8 * R, 2)).astype(np.float32), "mono": voice()[:, :1]}
        for name, x in cases.items():
            with self.subTest(name), sl.Work() as w:
                got = w.decode(write(self.dir / f"{name}.wav", x))
                I, tp = ebur128(self.dir / f"{name}.wav")
                self.assertAlmostEqual(sl.integrated(sl.steps(got)), I, delta=0.15)
                self.assertAlmostEqual(sl.true_peak(got), tp, delta=0.2)
        self.assertGreater(sl.true_peak(between), sl.db(np.abs(between).max()) + 2)

    def test_a_long_file_is_the_same_as_its_blocks(self):
        x = bed(31)
        p = sl.steps(x)
        self.assertEqual(len(p), 310)
        np.testing.assert_allclose(sl.lufs(p[150:290]), sl.lufs(sl.steps(x[10 * R:])[50:190]), atol=0.01)

    def test_a_late_sound_track_stays_late(self):
        write(self.dir / "late.wav", bed(2))
        ff("-f", "lavfi", "-i", "color=s=64x36:r=30:d=3", "-itsoffset", "1", "-i", self.dir / "late.wav", "-map", "0:v", "-map", "1:a",
           "-c:a", "pcm_s16le", self.dir / "late.mkv")
        with sl.Work() as w:
            x = w.decode(self.dir / "late.mkv")
            self.assertLess(np.abs(x[:int(0.95 * R)]).max(), 1e-3)
            self.assertGreater(np.abs(x[int(1.05 * R):]).max(), 0.05)


class Checks(SoundCase):
    """The good film passes everything. Each fault is one change to it."""

    def setUp(self):
        self.voice = at_level(voice(), -15)
        self.bed = at_level(bed(), -34)
        self.good = self.voice + self.bed
        self.good[-R:] *= np.linspace(1, 0, R, dtype=np.float32)[:, None]
        self.stems = (self.voice, self.bed)

    def look(self, x, **kw):
        return verdicts(x, **{"talk": LINES, "stems": self.stems, "joins": [3.0, 7.0], "picture": 12.0, **kw})

    def test_the_good_film_passes(self):
        got, facts = self.look(self.good)
        self.assertNotIn("CHANGE", got.values(), got)
        self.assertNotIn("LISTEN", got.values(), got)
        self.assertAlmostEqual(facts["voice_over_music"], 19, delta=1.5)

    def test_too_quiet_and_too_loud(self):
        for d in (-8, 8):
            self.assertEqual(self.look(self.good * np.float32(sl.gain(d)))[0]["loudness"], "CHANGE")
        self.assertEqual(self.look(self.good, target=-23)[0]["loudness"], "CHANGE")

    def test_true_peak(self):
        x = self.good.copy()
        x[5 * R:5 * R + 40] += (0.95 * np.hanning(40))[:, None].astype(np.float32)
        self.assertEqual(self.look(x)[0]["true peak"], "CHANGE")

    def test_clipping_is_found_even_when_turned_down(self):
        hot = np.clip(self.good * 6, -1, 1)
        for x in (hot, hot * np.float32(0.2)):
            self.assertEqual(self.look(x)[0]["clipping"], "CHANGE")
        # a loud low note is not clipping, and neither is a limited one
        t = np.arange(4 * R) / R
        for f, top in ((30, 0.9), (30, 0.2), (45, 1), (100, 0.5)):
            low = (np.round(stereo(top * np.sin(2 * np.pi * f * t)) * 32767) / 32768).astype(np.float32)
            self.assertEqual(check.clipped(low), [], f)

    def test_music_over_the_voice(self):
        near = self.bed * np.float32(sl.gain(14))
        got, facts = self.look(self.voice + near, stems=(self.voice, near))
        self.assertEqual(got["voice and music"], "CHANGE")
        self.assertAlmostEqual(facts["voice_over_music"], 5, delta=1.5)
        # from the finished mix alone, by its pauses
        self.assertEqual(self.look(self.voice + near, stems=None)[0]["voice and music"], "CHANGE")
        self.assertEqual(self.look(self.good, stems=None)[0]["voice and music"], "OK")

    def test_music_that_swells_over_one_line(self):
        swell = self.bed.copy()
        swell[int(8.4 * R):int(10.4 * R)] *= np.float32(sl.gain(13))
        got, facts = self.look(self.voice + swell, stems=(self.voice, swell))
        self.assertEqual(got["voice and music"], "CHANGE")
        self.assertLess(facts["closest"], facts["voice_over_music"])

    def test_it_says_when_the_voice_was_not_measured(self):
        self.assertEqual(self.look(self.good, talk=None)[0]["voice and music"], "LISTEN")
        self.assertEqual(self.look(self.voice, stems=None)[0]["voice and music"], "LISTEN")  # no music in it
        self.assertEqual(self.look(self.good, joins=[])[0]["clicks"], "LISTEN")

    def test_silence_by_accident(self):
        x = self.good.copy()
        x[int(6.2 * R):int(7.2 * R)] = 0
        got, facts = self.look(x)
        self.assertEqual(got["silence"], "CHANGE")
        self.assertAlmostEqual(facts["holes"][0][0], 6.2, delta=0.02)
        self.assertEqual(self.look(x, allowed=[(6.2, 7.2)])[0]["silence"], "OK")
        self.assertEqual(self.look(np.zeros((R, 2), np.float32))[0]["silence"], "CHANGE")

    def test_a_breath_before_the_hit_is_not_a_fault_in_a_launch_film(self):
        x = at_level(bed(), -16)
        x[-R:] *= np.linspace(1, 0, R, dtype=np.float32)[:, None]
        x[int(6 * R):int(6.5 * R)] = 0
        self.assertEqual(verdicts(x, "launch")[0]["silence"], "OK")
        self.assertEqual(verdicts(x, "talking-head")[0]["silence"], "CHANGE")

    def test_clicks_at_cuts(self):
        x = self.good.copy()
        x[7 * R:] += 0.06  # the wave jumps at the join
        x[7 * R + 4800:] -= 0.06 * np.ones((1, 2), np.float32)
        got, facts = self.look(x)
        self.assertEqual(got["clicks"], "CHANGE")
        self.assertAlmostEqual(facts["clicks"][0][0], 7.0, delta=0.002)
        # an effect that starts on the cut is not a click
        fine = self.good.copy()
        mix.add(fine, tap(), 7.0 - 0.02)
        self.assertEqual(self.look(fine)[0]["clicks"], "OK")

    def test_a_click_survives_the_encode(self):
        x = self.good.copy()
        x[7 * R:7 * R + 4800] += 0.12
        for name, y, want in (("bad", x, "CHANGE"), ("good", self.good, "OK")):
            write(self.dir / f"{name}.wav", y)
            ff("-i", self.dir / f"{name}.wav", "-c:a", "aac", "-b:a", "256k", self.dir / f"{name}.m4a")
            with sl.Work() as w:
                self.assertEqual(self.look(w.decode(self.dir / f"{name}.m4a"))[0]["clicks"], want)

    def test_endings_channels_and_length(self):
        self.assertEqual(self.look(self.voice + self.bed * 10)[0].get("ending"), "CHANGE")
        self.assertNotIn("ending", self.look(self.good)[0])
        side, flipped = self.good.copy(), self.good.copy()
        side[:, 1] *= 0.01
        flipped[:, 1] *= -1
        for x in (side, flipped):
            self.assertEqual(self.look(x)[0].get("channels"), "CHANGE")
        self.assertEqual(self.look(self.good, picture=9.0)[0]["length"], "CHANGE")


class Clocks(SoundCase):
    def test_a_kit_cut_and_its_words(self):
        cut = self.dir / "cut.ts"
        cut.write_text("import type { Segment } from './kit';\nexport const SOURCE = { fps: 30, seconds: 20 };\n"
                       "// { from: 90, to: 99 }\nexport const CUT: Segment[] = [\n  { from: 1, to: 3 },\n  { from: 5, to: 9, speed: 2 },\n];\n")
        placed = sl.read_cut(cut, 30)
        self.assertEqual([(p["start"], p["end"]) for p in placed], [(0, 2), (2, 4)])
        words = self.dir / "words.json"
        words.write_text(json.dumps([dict(text="Hi", **{"from": 1.5, "to": 2}), dict(text="gone", **{"from": 3.5, "to": 4}),
                                     dict(text="fast", **{"from": 6, "to": 7})]))
        self.assertEqual(sl.read_words(words, placed), [(0.5, 1.0, "Hi"), (2.5, 3.0, "fast")])
        words.write_text(json.dumps(dict(words=[dict(w="Hi", s=0.2, e=0.5)])))
        self.assertEqual(sl.read_words(words), [(0.2, 0.5, "Hi")])

    def test_speech_is_found_by_its_level(self):
        noise = np.random.default_rng(3).normal(0, 0.0008, (12 * R, 2)).astype(np.float32)
        got = sl.speech(voice() + noise)
        self.assertEqual(len(got), 3)
        for (a, b), (c, d) in zip(got, LINES):
            self.assertAlmostEqual(a, c, delta=0.1)
            self.assertAlmostEqual(b, d, delta=0.1)
        self.assertIsNone(sl.speech(bed()))


class Film(SoundCase):
    """A synthetic video all the way through: spot it, mix it, check it."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        d = cls.dir
        write(d / "voice.wav", voice())
        write(d / "bed.wav", at_level(bed(14), -12))
        write(d / "tap.wav", tap())
        # dark until 3 s, light after it; a box appears at 6 s and nothing else moves
        ff("-f", "lavfi", "-i", "color=c=0x202020:s=320x180:r=30:d=3", "-f", "lavfi", "-i", "color=c=0xC0C0C0:s=320x180:r=30:d=9",
           "-i", d / "voice.wav", "-filter_complex",
           "[1:v]drawbox=x=40:y=40:w=80:h=60:color=0x303030:t=fill:enable='gte(t,3)'[b];[0:v][b]concat=n=2:v=1[v]",
           "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", d / "film.mp4")
        cls.sheet = dict(kind="talking-head", video="film.mp4", out="out/mixed.mp4", voice=[dict(file="film.mp4")],
                         music=[dict(file="bed.wav", fade_out=1.5)],
                         effects=[dict(file="tap.wav", at=6.0, over=6, why="the box lands")])
        (d / "sound.json").write_text(json.dumps(cls.sheet))

    def test_spotting(self):
        r = script("spot.py", self.dir / "film.mp4", "--out", self.dir / "spots.json")
        self.assertEqual(r.returncode, 0, r.stderr)
        rows = json.loads((self.dir / "spots.json").read_text("utf8"))["spots"]
        at = {k: [s["at"] for s in rows if s["kind"] == k] for k in ("cut", "movement starts", "no speech")}
        self.assertEqual([round(t, 2) for t in at["cut"]], [3.0])
        self.assertEqual([round(t, 2) for t in at["movement starts"]], [6.0])
        self.assertAlmostEqual(at["no speech"][-2], 5.4, delta=0.15)
        self.assertTrue(all(s["default"] for s in rows))

    def test_mix_check_and_stems(self):
        d = self.dir
        r = script("mix.py", d / "sound.json", "--stems", d / "stems")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        out = d / "out" / "mixed.mp4"
        I, tp = ebur128(out)
        self.assertAlmostEqual(I, -14, delta=0.5)
        self.assertLessEqual(tp, -0.9)
        # the picture is the same, packet for packet
        md5 = [subprocess.run(["ffmpeg", "-v", "error", "-i", str(f), "-map", "0:v", "-c", "copy", "-f", "md5", "-"],
                              capture_output=True, text=True).stdout for f in (d / "film.mp4", out)]
        self.assertEqual(*md5)
        with sl.Work() as w:
            music, fx, talk = (w.decode(d / "stems" / f"{n}.wav") for n in ("music", "effects", "voice"))
            self.assertAlmostEqual(check.distance(talk, music, LINES)[0], 19, delta=1)
            lv = sl.levels(music, 100)
            self.assertGreater(sl.db(lv[72]) - sl.db(lv[45]), 6)  # up in the long pause
            self.assertLess(abs(sl.db(lv[30]) - sl.db(lv[20])), 2.5)  # not in the short one
            # the tap's attack, 20 ms into its file, is on the frame
            self.assertAlmostEqual(float(np.argmax(np.abs(fx[:, 0]) > 0.3 * np.abs(fx[:, 0]).max())) / R, 6.0, delta=0.003)
        r = script("check.py", out, "--kind", "talking-head", "--voice", d / "stems/voice.wav", "--music", d / "stems/music.wav")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("Judge by ear", r.stdout)

    def test_check_fails_a_bad_film(self):
        ff("-i", self.dir / "film.mp4", "-c:v", "copy", "-af", "volume=-20dB,volume=0:enable='between(t,9,9.6)'", self.dir / "bad.mp4")
        r = script("check.py", self.dir / "bad.mp4", "--kind", "talking-head", "--json", self.dir / "bad.json")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        bad = {row["what"] for row in json.loads((self.dir / "bad.json").read_text())["rows"] if row["verdict"] == "CHANGE"}
        self.assertTrue({"loudness", "silence"} <= bad, bad)
        ff("-i", self.dir / "film.mp4", "-an", "-c", "copy", self.dir / "mute.mp4")
        self.assertEqual(script("check.py", self.dir / "mute.mp4").returncode, 1)

    def test_the_noise_filter_keeps_the_lips_in_time(self):
        with sl.Work() as w:
            was, x = w.decode(self.dir / "voice.wav"), mix.cleaned(w, dict(file=self.dir / "voice.wav", clean="noisy"), None)
        self.assertEqual(len(x), len(was))
        n = len(x)
        a, b = (np.fft.rfft(y[:, 0], 2 * n) for y in (was, x))
        late = int(np.argmax(np.fft.irfft(b * np.conj(a))))
        self.assertLess(min(late, 2 * n - late), 48)

    def test_the_levels_for_a_kit_film(self):
        r = script("mix.py", self.dir / "sound.json", "--kit", "30")
        self.assertEqual(r.returncode, 0, r.stderr)
        volume = float(re.search(r'<Music src="music/bed.wav".*?volume=\{([\d.]+)\}', r.stdout)[1])
        self.assertIn("{ at: 180, src: 'sfx/tap.wav', leadMs: 2", r.stdout)
        # played like that, the music has the same distance
        v = voice() * np.float32(re.search(r"voice film.mp4: volume ([\d.]+)", r.stdout)[1])
        m = at_level(bed(14), -12)[:12 * R] * np.float32(volume)
        self.assertAlmostEqual(check.distance(v, m, LINES)[0], 19, delta=1.5)

    def test_a_sheet_with_a_mistake_says_which(self):
        for change, words in ((dict(kind="opera"), "kind is one of"), (dict(out="film.mp4"), "one of the sources"),
                              (dict(music=[dict(file="bed.wav", volume=2)]), "no field volume"),
                              (dict(music=[dict(file="gone.wav")]), "no file at"), (dict(effects=[dict(file="tap.wav", at=40)]), "after the end")):
            p = self.dir / "wrong.json"
            p.write_text(json.dumps({**self.sheet, **change}))
            r = script("mix.py", p, "--plan")
            self.assertEqual(r.returncode, 2, r.stdout)
            self.assertIn(words, r.stderr)

    def test_house_rules_are_pointed_out(self):
        sheet = dict(kind="launch", seconds=6, out="x.wav", music=[dict(file="bed.wav", breaths=[3])],
                     effects=[dict(file="tap.wav", at=5.5), dict(file="tap.wav", at=2, over=18)])
        (self.dir / "launch.json").write_text(json.dumps(sheet))
        r = script("mix.py", self.dir / "launch.json", "--plan")
        self.assertIn("The ending belongs to the music", r.stdout)
        self.assertIn("effect 2 is 18 dB over the bed", r.stdout)
        self.assertFalse((self.dir / "x.wav").exists())


if __name__ == "__main__":
    unittest.main()
