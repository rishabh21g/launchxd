"""Tests for the thumbnail skill: which frames are found, and every check on a good and a bad picture. All pictures are made here."""

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills" / "launchxd-thumbnail" / "scripts"

try:
    import numpy as np
except ImportError:
    np = None

READY = np is not None and shutil.which("ffmpeg") and shutil.which("ffprobe")


def raw(path, frames, *args):
    h, w = frames[0].shape[:2]
    data = b"".join((np.clip(f, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes() for f in frames)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", "10", "-i", "-", *args, str(path)], input=data, check=True)
    return path


def blocks(seed, w=320, h=180):
    """A sharp picture, different for each seed."""
    r = np.random.default_rng(seed)
    return np.kron(r.uniform(0.1, 0.9, (h // 20, w // 20, 3)), np.ones((20, 20, 1)))


def soft(x):
    for _ in range(3):
        for axis in (0, 1):
            x = np.apply_along_axis(lambda v: np.convolve(np.pad(v, 12, "edge"), np.ones(25) / 25, "valid"), axis, x)
    return x


@unittest.skipUnless(READY, "needs NumPy and FFmpeg")
class Thumbnail(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="launchxd-thumbnail-test-")
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

    def script(self, name, *args):
        return subprocess.run([sys.executable, SCRIPTS / name, *map(str, args)], capture_output=True, text=True, cwd=self.dir)

    def test_sharp_and_different_frames_are_found(self):
        parts = [blocks(1), soft(blocks(2)), blocks(3) * 0.03, np.ones((180, 320, 3)), blocks(4), blocks(4)]
        raw(self.dir / "v.mp4", [p for p in parts for _ in range(20)], "-pix_fmt", "yuv420p", "-crf", "10")
        r = self.script("pick.py", "v.mp4", "--count", 4, "--out", "s.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        times = [float(line.split()[0]) for line in r.stdout.splitlines() if " s  " in line]
        self.assertEqual([int(t // 2) for t in times if t < 8], [0], r.stdout)  # not the soft, the dark or the white one
        self.assertEqual(len([t for t in times if t >= 8]), 1, r.stdout)  # the same picture twice is one
        self.assertTrue((self.dir / "s.png").exists())

    def test_someone_who_sits_still_gives_a_choice(self):
        room = np.full((180, 320, 3), 0.6)
        room[:, 220:] = blocks(7)[:, 220:]  # a shelf that never moves
        frames = []
        for k in range(12):
            f = room.copy()
            f[80:140, 40 + k * 8:80 + k * 8] = blocks(20 + k)[80:140, 40:80]  # hands
            frames += [f] * 10
        raw(self.dir / "v.mp4", frames, "-pix_fmt", "yuv420p", "-crf", "10")
        r = self.script("pick.py", "v.mp4", "--count", 6, "--out", "s.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertGreaterEqual(len([1 for line in r.stdout.splitlines() if " s  " in line]), 5, r.stdout)

    def test_a_cell_shows_the_second_it_is_stamped_with(self):
        raw(self.dir / "v.mp4", [np.full((180, 320, 3), i / 599) for i in range(600)], "-pix_fmt", "yuv420p", "-crf", "1")
        code = "import sys; sys.path.insert(0, sys.argv[1]); import pick; f, t = pick.small('v.mp4', pick.probe('v.mp4'), 60); print(max(abs(x.mean() / 255 * 59.9 - s) for x, s in zip(f, t)))"
        r = subprocess.run([sys.executable, "-c", code, str(SCRIPTS)], capture_output=True, text=True, cwd=self.dir)
        self.assertLess(float(r.stdout or 99), 0.5, r.stderr)  # the cells are 1 s apart

    def cut(self, *args):
        """cut.py with a uvx that notes how it was called and keeps the left half of the picture."""
        tools = self.dir / "bin"
        tools.mkdir(exist_ok=True)
        fake = tools / "uvx"
        fake.write_text(f'#!/bin/sh\necho "$@" > "{self.dir}/called"\nfor last; do :; done\nexec "{shutil.which("ffmpeg")}" -v error -i "{self.dir}/half.png" "$last"\n')
        fake.chmod(0o755)
        return subprocess.run([sys.executable, SCRIPTS / "cut.py", *map(str, args)], capture_output=True, text=True, cwd=self.dir, env={**os.environ, "PATH": f"{tools}{os.pathsep}{os.environ['PATH']}"})

    @unittest.skipIf(os.name == "nt", "the stand-in for uvx is a shell script")
    def test_a_cutout_names_a_free_model_and_leaves_an_empty_room(self):
        x = np.full((180, 320, 3), 0.8)
        x[:, :100] = (0.9, 0.1, 0.1)
        raw(self.dir / "p.png", [x], "-frames:v", "1", "-update", "1")
        subprocess.run(["ffmpeg", "-v", "error", "-i", self.dir / "p.png", "-vf", "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*lt(X,100)'", self.dir / "half.png"], check=True)
        r = self.cut("p.png", "--out", "c.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("-m birefnet-general-lite -dc", (self.dir / "called").read_text())
        room = subprocess.run(["ffmpeg", "-v", "error", "-i", self.dir / "c-room.png", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        room = np.frombuffer(room, np.uint8).reshape(180, 320, 3) / 255
        self.assertGreater(room[..., 1].min(), 0.7)  # nothing red is left
        self.assertIn("nothing is replaced", self.cut("p.png", "--out", "c.png").stderr)
        (self.dir / "called").unlink()
        self.assertNotEqual(self.cut("p.png", "--out", "d.png", "--model", "bria-rmbg").returncode, 0)
        self.assertFalse((self.dir / "called").exists())

    def test_the_second_that_is_named_is_the_one_that_is_taken(self):
        raw(self.dir / "v.mp4", [np.full((180, 320, 3), i / 59) for i in range(60)], "-pix_fmt", "yuv420p", "-crf", "1")
        r = self.script("pick.py", "v.mp4", "--take", 3, "--out", "f.png")
        self.assertEqual(r.returncode, 0, r.stderr)
        grey = subprocess.run(["ffmpeg", "-v", "error", "-i", self.dir / "f.png", "-vf", "scale=1:1,format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout[0]
        self.assertAlmostEqual(grey, 255 * 30 / 59, delta=6)
        again = self.script("pick.py", "v.mp4", "--take", 1, "--out", "f.png")
        self.assertIn("nothing is replaced", again.stderr)
        self.assertNotEqual(self.script("pick.py", "v.mp4", "--take", 99, "--out", "g.png").returncode, 0)

    def thumb(self, name, x, *args):
        return raw(self.dir / name, [x], "-frames:v", "1", "-update", "1", "-q:v", "2", *args)

    def plain(self, w=1920, h=1080, ground=(0.1, 0.2, 0.4), ink=(1, 1, 1)):
        """Words, as bars, on the left of a plain ground."""
        x = np.ones((h, w, 3)) * ground
        for i in range(4):
            x[int(h * (0.2 + i * 0.1)):int(h * (0.25 + i * 0.1)), int(w * 0.08):int(w * 0.5)] = ink
        return x

    def test_a_good_one_passes(self):
        r = self.script("check.py", self.thumb("a.jpg", self.plain()), "--text", "0.06,0.18,0.46,0.4", "--sheet", "small.png")
        self.assertEqual((r.returncode, "LOOK" in r.stdout), (0, False), r.stdout + r.stderr)
        self.assertTrue((self.dir / "small.png").exists())

    def test_each_fault_is_found(self):
        low = self.plain(ink=(0.3, 0.35, 0.5))
        corner = self.plain()
        corner[970:1050:20, 1700:1880] = 1
        grey = self.plain(ground=(0.5, 0.5, 0.5), ink=(0.52, 0.52, 0.52))
        noise = np.random.default_rng(1).uniform(0, 1, (1080, 1920, 3))
        for x, words, code in ((low, "contrast of", 1), (corner, "length of the video", 0), (grey, "nearly one tone", 1), (noise, "2 MB", 1), (self.plain(1000, 700), "none of the sizes", 1)):
            with self.subTest(words):
                r = self.script("check.py", self.thumb("b.jpg", x), "--text", "0.06,0.18,0.46,0.4")
                self.assertIn(words, r.stdout)
                if x is not noise:
                    self.assertEqual(r.returncode, code, r.stdout)

    def test_an_empty_loud_ground_is_found(self):
        x = np.full((1080, 1920, 3), (0.95, 0.33, 0.2))
        x[200:, 1100:] = blocks(3, 820, 880)
        self.assertIn("looks like a template", self.script("check.py", self.thumb("a.jpg", x)).stdout)
        x[:, :1100] = blocks(4, 1100, 1080) * 0.4
        self.assertNotIn("looks like a template", self.script("check.py", self.thumb("b.jpg", x)).stdout)

    def test_two_that_are_the_same_idea(self):
        a = self.thumb("a.jpg", self.plain())
        r = self.script("check.py", a, self.thumb("b.jpg", self.plain(ground=(0.12, 0.2, 0.38))))
        self.assertIn("looks the same as", r.stdout)
        r = self.script("check.py", a, self.thumb("c.jpg", self.plain(ground=(0.9, 0.7, 0.1), ink=(0, 0, 0))[:, ::-1]))
        self.assertNotIn("looks the same as", r.stdout)


if __name__ == "__main__":
    unittest.main()
