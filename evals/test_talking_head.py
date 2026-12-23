"""Tests for the talking-head skill: transcript logic, the paper edit, references and a tiny render."""

import argparse
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS = ROOT / "skills" / "launchxd-talking-head" / "scripts"
sys.path.insert(0, str(SCRIPTS))

import cut  # noqa: E402
import refs  # noqa: E402
import thlib  # noqa: E402
import transcribe  # noqa: E402


def words(spec):
    """'Hi,@0.0-0.3 there.@0.3-0.6' -> word dicts."""
    out = []
    for item in spec.split():
        w, _, span = item.rpartition("@")
        s, e = (float(x) for x in span.split("-"))
        out.append({"w": w, "s": s, "e": e, "p": 0.9})
    return out


def args(**kw):
    base = dict(keep_retakes=False, keep_fillers=False, drop=[], keep=[], only=None, remove=None,
                pause=0.3, pad=(0.05, 0.09))
    base.update(kw)
    return argparse.Namespace(**base)


class TranscriptLogic(unittest.TestCase):
    def test_sentences_split_on_punctuation_and_pauses(self):
        w = words("Hi,@0-0.3 I'm@0.3-0.5 Sam.@0.5-0.9 Today@2.5-2.8 we@2.8-3.0 ship@3.0-3.3")
        self.assertEqual(thlib.sentences(w), [[0, 1, 2], [3, 4, 5]])

    def test_late_stamped_word_is_not_a_sentence(self):
        w = words("we@0-0.2 are@0.2-0.4 shipping.@1.4-1.6 Today@1.7-1.9 it@1.9-2.0 works.@2.0-2.3")
        self.assertEqual(thlib.sentences(w, pause=0.7), [[0, 1, 2], [3, 4, 5]])

    def test_match_times_finds_words_anywhere_in_the_window(self):
        w = words("It@0-0.2 cuts@0.2-0.5 your@0.5-0.6 recording,@0.6-1.0 adds@1.0-1.2 captions,@1.2-1.6 "
                  "and@1.6-1.7 then@1.7-1.8 it@1.8-1.9 animates@1.9-2.4 ideas.@2.4-2.8")
        _, t = thlib.match_times("Animates", w, 0.0, 3.0)
        self.assertAlmostEqual(t[0], 1.9)
        toks, t = thlib.match_times("adds clean captions", w, 0.0, 3.0)
        self.assertEqual(toks, ["adds", "clean", "captions"])
        self.assertTrue(t[0] < t[1] < t[2])

    def test_fixes_rewrite_names(self):
        w = words("Robert@0-0.2 Hood,@0.2-0.4 led@0.5-0.7")
        out = transcribe.apply_fixes(w, ["Robert Hood=Robinhood"])
        self.assertEqual([x["w"] for x in out], ["Robinhood,", "led"])
        self.assertEqual(out[0]["e"], 0.4)

    def test_prompt_is_given_as_a_sentence(self):
        self.assertTrue(transcribe.style("LaunchXd, Remotion").endswith("."))


class Trust(unittest.TestCase):
    """What the skill downloads and runs."""

    def test_only_the_expected_model_is_kept(self):
        with tempfile.TemporaryDirectory() as tmp:
            src, to = Path(tmp) / "m.bin", Path(tmp) / "m.part"
            src.write_bytes(b"model")
            transcribe.fetch_model(src.as_uri(), to, hashlib.sha256(b"model").hexdigest())
            self.assertEqual(to.read_bytes(), b"model")
            with self.assertRaises(SystemExit):
                transcribe.fetch_model(src.as_uri(), to, "0" * 64)
            self.assertFalse(to.exists())
        self.assertRegex(transcribe.HF, r"/resolve/[0-9a-f]{40}/$")

    @unittest.skipUnless(importlib.util.find_spec("skia"), "needs skia-python")
    def test_custom_scenes_stay_in_the_folder_and_need_a_yes(self):
        import compose
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp) / "edit"
            base.mkdir()
            (base / "hub.py").write_text("def scene(c, t, ctx): pass\n")
            (Path(tmp) / "out.py").write_text("")
            self.assertEqual(compose.scene_file(base, "hub.py:draw")[1], "draw")
            for bad in ("../out.py", str(Path(tmp) / "out.py"), "hub.txt", "none.py"):
                with self.assertRaises(SystemExit):
                    compose.scene_file(base, bad)
            ed = argparse.Namespace(base=base, layers=[{"type": "cutaway", "kind": "custom", "scene": "hub.py"}])
            compose.ask_before_running(ed, True)
            with self.assertRaises(SystemExit):
                compose.ask_before_running(ed, False)


class PaperEdit(unittest.TestCase):
    def plan(self, spec, **kw):
        w = words(spec)
        data = {"words": w, "fps": 30.0, "duration": 30.0}
        voiced = lambda t: any(x["s"] <= t <= x["e"] for x in w)  # noqa: E731
        return cut.plan(data, args(**kw), voiced)

    def test_retake_keeps_the_later_take(self):
        segs, out, dropped, total = self.plan(
            "Today@0-0.3 we@0.3-0.5 ship.@0.5-0.9 Today@2-2.3 we@2.3-2.5 ship@2.5-2.8 films.@2.8-3.2")
        self.assertEqual([w["w"] for w in out], ["Today", "we", "ship", "films."])
        self.assertIn("retake of 2", [d["why"] for d in dropped])

    def test_fillers_and_stutters_go(self):
        segs, out, dropped, total = self.plan("Um,@0-0.3 we@0.4-0.6 we@0.6-0.8 built@0.8-1.1 it.@1.1-1.4")
        self.assertEqual([w["w"] for w in out], ["we", "built", "it."])

    def test_segments_are_frame_aligned_and_contiguous(self):
        segs, out, dropped, total = self.plan("One.@0-0.5 Two.@3-3.5 Three.@7-7.4")
        self.assertEqual(len(segs), 3)
        for s in segs:
            for key in ("in", "out"):
                self.assertAlmostEqual(s[key] * 30, round(s[key] * 30), places=3)
        for a, b in zip(segs, segs[1:]):
            self.assertAlmostEqual(a["at"] + a["out"] - a["in"], b["at"], places=5)
        self.assertLess(total, 3.0)
        for w in out:
            self.assertLessEqual(w["s"], w["e"])

    def test_only_and_keep(self):
        spec = "One.@0-0.5 Two.@1-1.5 Three.@2-2.5"
        _, out, _, _ = self.plan(spec, only="2-3")
        self.assertEqual([w["w"] for w in out], ["Two.", "Three."])
        _, out, _, _ = self.plan(spec, drop=["2"], keep=["2"])
        self.assertEqual(len(out), 3)


class References(unittest.TestCase):
    def test_pinterest_page_resolves_to_the_original(self):
        page = ('<meta property="og:image" content="https://i.pinimg.com/736x/ab/cd/ef/abcdef.jpg">'
                '<meta property="og:title" content="Caption ideas">')
        found = refs.candidates("https://www.pinterest.com/pin/1/", page)
        self.assertEqual(found[0], "https://i.pinimg.com/originals/ab/cd/ef/abcdef.jpg")
        self.assertEqual(refs.title_of(page), "Caption ideas")

    def test_local_links_are_refused(self):
        with self.assertRaises(SystemExit):
            refs.check_url("http://localhost/secret.png")


def render_ready():
    if not shutil.which("ffmpeg"):
        return False
    return all(importlib.util.find_spec(m) for m in ("numpy", "skia"))


@unittest.skipUnless(render_ready(), "needs FFmpeg, NumPy and skia-python")
class Render(unittest.TestCase):
    def test_tiny_film(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            src = tmp / "take.mp4"
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=3",
                            "-f", "lavfi", "-i", "sine=f=330:d=3", "-shortest", "-c:v", "libx264",
                            "-pix_fmt", "yuv420p", "-c:a", "aac", str(src)], check=True)
            cutj = {"source": str(src), "fps": 30.0, "duration": 2.4,
                    "segments": [{"in": 0.0, "out": 1.2, "at": 0.0}, {"in": 1.6, "out": 2.8, "at": 1.2}],
                    "words": words("We@0.1-0.4 raised@0.4-0.8 nine@0.8-1.1 million.@1.3-1.9 Thanks.@1.9-2.3"),
                    "sentences": []}
            (tmp / "cut.json").write_text(json.dumps(cutj))
            edit = {"cut": "cut.json", "size": [640, 360], "face": [0.55, 0.4],
                    "shots": [{"at": 0}, {"at": 1.2, "zoom": 1.15}],
                    "layers": [
                        {"type": "name", "at": 0.0, "until": 0.6, "text": "Sam Rivera", "role": "Founder"},
                        {"type": "inset", "at": 0.6, "until": 1.2, "title": "Acme"},
                        {"type": "counter", "at": 0.6, "until": 1.2, "to": 9000000, "prefix": "$", "word": "nine"},
                        {"type": "cutaway", "kind": "title", "at": 1.2, "until": 1.9, "text": "nine million",
                         "in": "whip"},
                        {"type": "chips", "at": 1.9, "until": 2.4, "items": [{"text": "Thanks", "at": 1.95}]},
                        {"type": "end", "at": 2.4, "until": 3.0, "text": "Acme"}]}
            (tmp / "edit.json").write_text(json.dumps(edit))
            compose = [sys.executable, str(SCRIPTS / "compose.py"), str(tmp / "edit.json")]
            plan = subprocess.run(compose + ["--plan"], check=True, capture_output=True, text=True).stdout
            self.assertIn("compositions", plan)
            subprocess.run(compose + ["--stills", "0.3,0.9,1.25,2.6", "--out", str(tmp / "stills")], check=True,
                           capture_output=True)
            self.assertEqual(len(list((tmp / "stills").glob("*.png"))), 4)
            out = tmp / "film.mp4"
            subprocess.run(compose + ["--out", str(out), "--workers", "2"], check=True, capture_output=True)
            info = thlib.probe(out)
            self.assertEqual((info["width"], info["height"]), (640, 360))
            self.assertTrue(info["audio"])
            self.assertAlmostEqual(info["duration"], 3.0, delta=0.1)


if __name__ == "__main__":
    unittest.main()
