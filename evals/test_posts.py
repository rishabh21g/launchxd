"""Tests for the posts skill's check: a good post passes, and every fault is found. All pictures are made here."""

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHECK = ROOT / "skills" / "launchxd-posts" / "scripts" / "check.py"
KIT = ROOT / "skills" / "launchxd" / "kit"

try:
    import numpy as np
except ImportError:
    np = None

READY = np is not None and shutil.which("ffmpeg") and shutil.which("ffprobe")
WORDS = [{"text": "Say no to one", "size": 104, "box": [0.1, 0.1, 0.6, 0.08]}]


def slide(k=0, ink=0.1, w=1080, h=1350):
    """Words, as bars, and a picture that moves with k."""
    x = np.ones((h, w, 3))
    for i in range(8):
        x[int(0.11 * h):int(0.17 * h), int((0.11 + i * 0.07) * w):int((0.14 + i * 0.07) * w)] = ink
    x[int((0.35 + k * 0.1) * h):int((0.55 + k * 0.1) * h), int(0.2 * w):int(0.8 * w)] = (0.9, 0.7, 0.1)
    return x


@unittest.skipUnless(READY, "needs NumPy and FFmpeg")
class Posts(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="launchxd-posts-test-")
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name) / "launch"

    def post(self, slides=None, words=None, **more):
        slides = slides if slides is not None else [slide(k) for k in range(4)]
        shutil.rmtree(self.dir, ignore_errors=True)
        self.dir.mkdir()
        names = []
        for i, x in enumerate(slides):
            names.append(f"{i + 1:02}.png")
            data = (np.clip(x, 0, 1) * 255 + 0.5).astype(np.uint8).tobytes()
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{x.shape[1]}x{x.shape[0]}", "-i", "-", "-frames:v", "1", "-update", "1", self.dir / names[-1]], input=data, check=True)
        (self.dir / "launch.pdf").write_bytes(b"%PDF")
        (self.dir / "words.json").write_text(json.dumps([words or WORDS] * len(slides)))
        (self.dir / "post.json").write_text(json.dumps({"id": "launch", "place": "linkedin", "shape": "portrait", "slides": names, "pdf": "launch.pdf", "caption": "You asked for three.", **more}))
        return self.check(self.dir, "--sheet", self.dir.parent / "sheet.png")

    def check(self, *args):
        return subprocess.run([sys.executable, CHECK, *map(str, args)], capture_output=True, text=True)

    def test_a_good_one_passes(self):
        r = self.post()
        self.assertEqual((r.returncode, "LOOK" in r.stdout), (0, False), r.stdout + r.stderr)
        self.assertTrue((self.dir.parent / "sheet.png").exists())

    def test_each_fault_is_found(self):
        four = [slide(k) for k in range(4)]
        bracket = [{**WORDS[0], "text": "[your number] teams"}]
        faults = [
            ("weak against", dict(slides=[slide(k, ink=0.8) for k in range(4)])),
            ("look the same", dict(slides=[*four[:3], four[0]])),
            ("should be 1080x1350", dict(slides=[slide(k, w=1000) for k in range(4)])),
            ("in [brackets]", dict(words=bracket)),
            ("not in `gaps`", dict(caption="Used by [number] teams.")),
            ("em dash", dict(caption="Fast \u2014 and yours.")),
            ("280", dict(place="x", caption="a" * 281, slides=four)),
            ("three hashtags", dict(caption="#a #b #c #d")),
            ("PDF is missing", dict(pdf=None)),
        ]
        for words, change in faults:
            with self.subTest(words):
                r = self.post(**change)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn(words, r.stdout)

    def test_a_gap_that_is_asked_for_is_not_a_fault(self):
        r = self.post(caption="Used by [number] teams.", gaps=["How many teams use it?"])
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("How many teams", r.stdout)

    def test_a_folder_that_is_no_post_is_an_error(self):
        self.assertEqual(self.check(self.dir.parent).returncode, 2)


@unittest.skipUnless(READY and shutil.which("node"), "needs Node, NumPy and FFmpeg")
class Document(unittest.TestCase):
    def test_other_programs_can_read_the_pdf(self):
        reader = shutil.which("pdfinfo")
        if not reader:
            self.skipTest("needs pdfinfo")
        with tempfile.TemporaryDirectory(prefix="launchxd-posts-test-") as d:
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=red:s=216x270", "-frames:v", "1", "-update", "1", f"{d}/a.jpg"], check=True)
            code = f"import fs from 'node:fs'; import {{ pdfOf }} from {json.dumps((KIT / 'scripts' / 'pdf.mjs').as_uri())}; const p = {{ jpeg: fs.readFileSync('a.jpg'), width: 216, height: 270 }}; fs.writeFileSync('a.pdf', pdfOf([p, p, p], {{ title: 'Launch' }}));"
            subprocess.run(["node", "--input-type=module", "-e", code], cwd=d, check=True)
            said = subprocess.run([reader, "a.pdf"], cwd=d, capture_output=True, text=True, check=True)
            self.assertEqual(said.stderr, "")
            self.assertRegex(said.stdout, r"Pages:\s+3\b")
            self.assertRegex(said.stdout, r"Page size:\s+1080 x 1350")


if __name__ == "__main__":
    unittest.main()
