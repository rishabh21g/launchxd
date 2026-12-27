"""Tests for the colour skill: what it measures on a good and a bad picture, the maths, and a bake that keeps everything else.

All video is made here. Each check must fail on the picture with the fault and pass on the same picture without it.
"""

import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills" / "launchxd-color" / "scripts"
sys.path.insert(0, str(SCRIPTS))

try:
    import numpy as np

    import colorlib as cl
except ImportError:
    np = None

READY = np is not None and shutil.which("ffmpeg") and shutil.which("ffprobe")
W, H, FPS = 320, 180, 25


def scene():
    """A plain room: a grey ramp from dark to light, a skin-coloured patch, some blue and some green."""
    x = np.repeat(np.linspace(0.04, 0.94, W)[None, :, None], H, 0).repeat(3, 2)
    x[60:120, 120:190] = [0.78, 0.58, 0.47]
    x[20:50, 20:60] = [0.2, 0.3, 0.7]
    x[130:160, 230:300] = [0.25, 0.55, 0.3]
    return x


def write(path, frames, sound=True, extra=()):
    raw = b"".join((np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes() for f in frames)
    tone = ["-f", "lavfi", "-i", f"sine=440:duration={len(frames) / FPS}"] if sound else []
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", *tone,
                    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv",
                    "-c:v", "libx264", "-crf", "8", *(["-c:a", "aac"] if sound else []), *extra, str(path)], input=raw, check=True)
    return path


@unittest.skipUnless(READY, "needs NumPy and FFmpeg")
class Colour(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="launchxd-color-test-")
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def script(self, name, *args):
        return subprocess.run([sys.executable, SCRIPTS / name, *map(str, args)], capture_output=True, text=True, cwd=self.dir)

    def found(self, *frames):
        r = self.script("measure.py", write(self.dir / "m.mp4", frames), "--json")
        self.assertIn(r.returncode, (0, 1), r.stderr)
        d = json.loads(r.stdout)
        self.assertEqual(r.returncode, 1 if d["found"] else 0)
        return {f["what"] for f in d["found"]}, d

    def test_a_good_picture_is_left_alone(self):
        self.assertEqual(self.found(*[scene()] * 30)[0], set())
        self.assertIn("No grade needed", self.script("measure.py", self.dir / "m.mp4").stdout)

    def test_black_round_the_picture_is_not_a_dark_picture(self):
        bars = scene()
        bars[:30] = bars[-30:] = 0
        names, d = self.found(*[bars] * 30)
        self.assertFalse(names & {"dark", "contrast", "flat"}, names)
        self.assertEqual(d["look"], {"brightness": 1, "contrast": 1, "saturation": 1, "warmth": 0})
        self.assertIn("dark", self.found(*[bars * 0.3] * 30)[0])

    def test_each_fault_is_found(self):
        good = scene()
        white = good.copy()
        white[:60] = 1
        for what, bad in {"dark": good * 0.38, "flat": 0.3 + good * 0.4, "contrast": 0.02 + good * 0.55, "warm": good * [1.08, 1, 0.9], "cool": good * [0.9, 1, 1.08], "tint": good * [0.96, 1.06, 0.96], "burnt": white}.items():
            with self.subTest(what):
                self.assertIn(what, self.found(*[bad] * 30)[0])

    def test_shots_that_do_not_match(self):
        a, b = scene(), scene()[:, ::-1]
        self.assertNotIn("shots", self.found(*[a] * 30, *[b] * 30)[0])
        names, d = self.found(*[a] * 30, *[b * 0.55] * 30)
        self.assertIn("shots", names)
        self.assertEqual(len(d["shots"]), 2)

    def test_the_suggestion_goes_the_right_way(self):
        self.assertLess(self.found(*[scene() * [1.08, 1, 0.9]] * 30)[1]["look"]["warmth"], 0)
        self.assertGreater(self.found(*[scene() * 0.38] * 30)[1]["look"]["brightness"], 1)

    def test_the_maths(self):
        ramp = np.linspace(0, 1, 65)[:, None].repeat(3, 1)
        self.assertTrue(np.allclose(cl.apply(ramp, {}), ramp))
        for name, look in cl.LOOKS.items():
            y = cl.apply(ramp, cl.clean(look))
            self.assertTrue((np.diff(y @ cl.LUMA) > -1e-9).all(), f"{name} turns tones round")
            self.assertTrue(y.min() >= 0 and y.max() <= 1)
        for g in ({"exposure": 1.5}, {"exposure": -1}, {"contrast": 1.5}, {"temperature": 1}, {"blacks": 0.15}, {"whites": -0.15}):
            y = cl.apply(ramp, g)
            self.assertTrue((np.diff(y, axis=0) > -1e-9).all(), g)
        warm = cl.apply(np.full((1, 3), 0.5), {"temperature": 0.5})[0]
        self.assertGreater(warm[0], warm[2])
        self.assertAlmostEqual(cl.apply(np.array([[0.7, 0.3, 0.2]]), {"saturation": 0})[0].std(), 0, places=6)

    def test_a_lut_read_back_is_the_same_grade(self):
        g = {"contrast": 1.2, "temperature": 0.3, "vibrance": 0.3}
        cl.write_cube(self.dir / "g.cube", g)
        x = scene().reshape(-1, 3)
        self.assertLess(np.abs(cl.through(cl.read_cube(self.dir / "g.cube"), x) - cl.apply(x, g)).max(), 0.02)
        half = cl.apply(x, {"lut": str(self.dir / "g.cube"), "lut_strength": 0.5})
        self.assertLess(np.abs(half - (x + cl.apply(x, g)) / 2).max(), 0.02)

    def test_a_bake_keeps_everything_but_the_colour(self):
        video = write(self.dir / "it's a [film].mp4", [scene()] * 60)
        was = hashlib.sha256(video.read_bytes()).hexdigest()
        r = self.script("grade.py", video, "--set", "exposure=-0.5", "--out", "out/graded.mp4")
        self.assertEqual(r.returncode, 0, r.stderr)
        out = self.dir / "out" / "graded.mp4"
        self.assertEqual(hashlib.sha256(video.read_bytes()).hexdigest(), was)
        p, q = cl.probe(video), cl.probe(out)
        self.assertEqual([p[k] for k in ("width", "height", "fps", "seconds", "sound")], [q[k] for k in ("width", "height", "fps", "seconds", "sound")])
        want = cl.apply(cl.frame(video, p, 1), {"exposure": -0.5})
        self.assertLess(np.abs(cl.frame(out, q, 1) - want).mean(), 0.01)
        keys = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-skip_frame", "nokey", "-show_entries", "frame=pts_time", "-of", "csv=p=0", out], capture_output=True, text=True).stdout.split()
        self.assertGreaterEqual(len(keys), 3)  # one a second, so the editor can jump about in it
        again = self.script("grade.py", video, "--look", "warm", "--out", "out/graded.mp4")
        self.assertEqual(again.returncode, 2)
        self.assertIn("nothing is replaced", again.stderr)

    def test_a_shot_changes_on_its_own_frame(self):
        video = write(self.dir / "v.mp4", [scene()] * 50)
        (self.dir / "g.json").write_text(json.dumps({"video": "v.mp4", "out": "o.mp4", "shots": [{"from": 1, "to": 2, "exposure": -1}]}))
        r = self.script("grade.py", "--recipe", "g.json")
        self.assertEqual(r.returncode, 0, r.stderr)
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", self.dir / "o.mp4", "-vf", "scale=1:1:flags=area,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
        self.assertEqual(len(raw), 50)
        level = np.frombuffer(raw, np.uint8).astype(int)
        self.assertLess(np.ptp(level[:25]), 4)
        self.assertGreater(level[24] - level[25], 20)

    def test_what_is_refused(self):
        video = write(self.dir / "v.mp4", [scene()] * 10)
        for args, words in ((["--set", "exposure=9"], "from -3 to 3"), (["--set", "glow=1"], "not known"), ([], "changes nothing")):
            r = self.script("grade.py", video, *args, "--out", "x.mp4")
            self.assertNotEqual(r.returncode, 0)
            self.assertIn(words, r.stderr)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", video, "-vf", "setparams=color_trc=smpte2084", "-c:v", "libx264", "-color_trc", "smpte2084", self.dir / "hdr.mp4"], check=True)
        for name, args in (("measure.py", ()), ("grade.py", ("--look", "warm", "--out", "x.mp4"))):
            r = self.script(name, self.dir / "hdr.mp4", *args)
            self.assertEqual(r.returncode, 2)
            self.assertIn("HDR", r.stderr)
        self.assertFalse((self.dir / "x.mp4").exists())

    def test_stills(self):
        write(self.dir / "v.mp4", [scene()] * 30)
        r = self.script("grade.py", "v.mp4", "--look", "mono", "--stills", "0,1", "--out", "s.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue((self.dir / "s.png").stat().st_size > 1000)


if __name__ == "__main__":
    unittest.main()
