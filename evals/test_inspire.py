"""Tests for the inspire skill: link parsing, colour science, the style measurements and the match."""

import contextlib
import importlib.util
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills" / "launchxd-inspire" / "scripts"
sys.path.insert(0, str(SCRIPTS))

import grab  # noqa: E402

READY = bool(shutil.which("ffmpeg")) and importlib.util.find_spec("numpy") is not None


class Links(unittest.TestCase):
    def test_platforms(self):
        cases = {
            "https://www.youtube.com/watch?v=jNQXAC9IVRw": ("youtube", "jNQXAC9IVRw"),
            "https://youtu.be/jNQXAC9IVRw?t=3": ("youtube", "jNQXAC9IVRw"),
            "https://www.youtube.com/shorts/abcDEF12345": ("youtube", "abcDEF12345"),
            "https://x.com/someone/status/2112208794847699032": ("x", "2112208794847699032"),
            "https://twitter.com/someone/status/123456789/video/1": ("x", "123456789"),
            "https://www.instagram.com/reel/Cxyz_12-a/": ("instagram", "Cxyz_12-a"),
            "https://www.instagram.com/p/ABC123/?img_index=2": ("instagram", "ABC123"),
            "https://www.linkedin.com/posts/someone_launch-activity-7123456789012345678-AbCd": (
                "linkedin", "7123456789012345678"),
            "https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/": (
                "linkedin", "7123456789012345678"),
        }
        for url, (plat, pid) in cases.items():
            self.assertEqual(grab.platform(url), plat, url)
            self.assertEqual(grab.post_id(url, plat), pid, url)
        self.assertEqual(grab.platform("https://example.com/a"), "web")

    def test_private_addresses_are_refused(self):
        for url in ("http://localhost/x", "http://192.168.1.2/x", "file:///etc/passwd", "http://10.0.0.1/"):
            with self.assertRaises(SystemExit), contextlib.redirect_stderr(io.StringIO()):
                grab.check_url(url)

    def test_share_tags_and_linkedin_sources(self):
        page = ('<meta property="og:image" content="https://cdn.example.com/cover.jpg">'
                '<meta property="og:video" content="https://cdn.example.com/clip.mp4">'
                '<video data-sources="[{&quot;src&quot;:&quot;https://dms.licdn.com/playlist/vid/v2/D5605AQ/'
                'mp4-720p-30fp-crf28/0/1?e=1&amp;v=beta&quot;}]"></video>')
        found = grab.candidates("https://www.linkedin.com/posts/x", page)
        self.assertEqual(found[0], "https://cdn.example.com/clip.mp4")
        self.assertTrue(found[1].startswith("https://dms.licdn.com/playlist/vid/"))
        self.assertEqual(found[-1], "https://cdn.example.com/cover.jpg")


@unittest.skipUnless(READY, "needs FFmpeg and NumPy")
class Colour(unittest.TestCase):
    def test_ciede2000_matches_sharma(self):
        import insplib as L
        # Sharma, Wu and Dalal (2005), pairs 1 and 7
        self.assertAlmostEqual(float(L.delta_e([50, 2.6772, -79.7751], [50, 0, -82.7485])), 2.0425, places=3)
        self.assertAlmostEqual(float(L.delta_e([50, 0, 0], [50, -1, 2])), 2.3669, places=3)

    def test_round_trip_and_contrast(self):
        import insplib as L
        for hx in ("#FF5B2E", "#0F0F13", "#F4F1EA", "#1D4ED8"):
            self.assertEqual(L.hex_of(L.lab_to_srgb(L.lab_of_hex(hx))), hx)
        self.assertAlmostEqual(L.contrast("#FFFFFF", "#000000"), 21.0, places=3)


def make(path, colours, boxes, audio=None, size="640x360"):
    """Three 1.5 s shots on the given grounds with a filled box each."""
    ins, chains = [], []
    for i, (c, (x, y, w, h, bc)) in enumerate(zip(colours, boxes)):
        ins += ["-f", "lavfi", "-i", f"color=c={c}:s={size}:r=30:d=1.5"]
        chains.append(f"[{i}]drawbox=x={x}:y={y}:w={w}:h={h}:c={bc}:t=fill[v{i}]")
    n = len(colours)
    graph = ";".join(chains) + ";" + "".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[v]"
    cmd = ["ffmpeg", "-v", "error", "-y", *ins]
    maps = ["-map", "[v]"]
    if audio:
        cmd += ["-f", "lavfi", "-i", audio]
        maps += ["-map", str(n), "-shortest", "-c:a", "aac"]
    subprocess.run(cmd + ["-filter_complex", graph, *maps, "-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)],
                   check=True)


@unittest.skipUnless(READY, "needs FFmpeg and NumPy")
class Study(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.dir = Path(cls.tmp.name)
        clicks = "aevalsrc='0.6*sin(2*PI*660*t)*exp(-30*mod(t,0.5))':d=4.5:s=44100"
        cls.ref = cls.dir / "ref.mp4"
        make(cls.ref, ["0x101014", "0xF4F1EA", "0x101014"],
             [(220, 140, 200, 80, "0xFF5B2E"), (100, 150, 440, 40, "0x111111"), (260, 120, 120, 120, "0xFF5B2E")],
             audio=clicks)
        cls.film = cls.dir / "film.mp4"
        make(cls.film, ["0x121216", "0xF1EEE6", "0x121216"],
             [(120, 200, 300, 50, "0xF85A30"), (300, 100, 60, 160, "0x121212"), (380, 90, 140, 140, "0xF85A30")],
             audio=clicks)
        import dna
        cls.dna, cls.data = dna.study(cls.ref)
        dna.add_sound(cls.dna, cls.ref, [s["start"] for s in cls.dna["shots"][1:]], cls.data["rate"])

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_cuts_and_pace(self):
        starts = [s["start"] for s in self.dna["shots"]]
        self.assertEqual(len(starts), 3)
        self.assertAlmostEqual(starts[1], 1.5, delta=0.1)
        self.assertAlmostEqual(starts[2], 3.0, delta=0.1)
        self.assertAlmostEqual(self.dna["pace"]["median_shot"], 1.5, delta=0.1)

    def test_palette_roles(self):
        import insplib as L
        roles = self.dna["palette"]["roles"]
        self.assertLess(float(L.delta_e(L.lab_of_hex(roles["ground"]), L.lab_of_hex("#101014"))), 3)
        self.assertLess(float(L.delta_e(L.lab_of_hex(roles["accent"]), L.lab_of_hex("#FF5B2E"))), 4)
        self.assertEqual(self.dna["palette"]["look"]["mode"], "dark")

    def test_tempo_and_onsets(self):
        snd = self.dna["sound"]
        self.assertAlmostEqual(snd["bpm"], 120, delta=3)
        self.assertAlmostEqual(snd["onsets"][0], 0.5, delta=0.03)
        self.assertEqual(snd["cuts_on_onset"], 1.0)

    def test_steady_tone_has_no_beat(self):
        import dna
        import numpy as np
        t = np.arange(22050 * 4) / 22050
        r = dna.rhythm(0.3 * np.sin(2 * np.pi * 220 * t))
        self.assertIsNone(r["bpm"])
        self.assertEqual(r["onsets"], [])

    def test_style_init_export_check(self):
        import style
        out = self.dir / "proj"
        out.mkdir(exist_ok=True)
        with contextlib.redirect_stdout(io.StringIO()):
            style.init(self.dna, out)
            st = json.loads((out / "style.json").read_text())
            notes, empty = style.check(st, quiet=True)
            style.export(st, out / "theme")
        self.assertEqual(st["palette"]["ground"], self.dna["palette"]["roles"]["ground"])
        self.assertIn("motion.signature", empty)
        self.assertTrue(any(n.startswith("ok") and "ink" in n for n in notes))
        th = json.loads((out / "theme" / "talking-head.json").read_text())
        self.assertEqual(th["size"], [640, 360])
        self.assertIn("--accent:", (out / "theme" / "theme.css").read_text())
        st["palette"]["marker"] = ["#FFC3AE", "#C8B9FF"]   # a gradient role exports as a CSS gradient
        with contextlib.redirect_stdout(io.StringIO()):
            style.export(st, out / "theme2")
        self.assertIn("--marker: linear-gradient(90deg, #FFC3AE, #C8B9FF);", (out / "theme2" / "theme.css").read_text())
        self.assertNotIn("{{", (out / "STYLE.md").read_text())

    def test_match_original_and_copied(self):
        import dna
        import match
        new, d = dna.study(self.film)
        self.assertEqual(match.copies(self.data["arr"], self.data["times"], d["arr"], d["times"]), [])
        same = match.copies(self.data["arr"], self.data["times"], self.data["arr"], self.data["times"])
        self.assertGreater(len(same), 10)
        rows = {r["what"]: r["verdict"] for r in match.palette_rows(self.dna["palette"], new["palette"])}
        self.assertEqual(rows["colour ground"], "close")
        self.assertEqual(rows["colour accent"], "close")


if __name__ == "__main__":
    unittest.main()
