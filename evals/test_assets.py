"""Offline checks for the LaunchXd Assets downloader.

A local HTTP server stands in for Google Fonts, the icon sets, Openverse and Poly Haven,
so these run without network access. From the repository root:
python -m unittest discover -s evals
"""

import hashlib
import http.server
import io
import json
import sys
import tempfile
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills" / "launchxd-assets" / "scripts"))
import fetch  # noqa: E402

FILES = {}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        path = self.path.split("?", 1)[0]
        body = FILES.get(path)
        if body is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, format, *args):  # noqa: A002
        pass


class AssetTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{cls.server.server_port}"
        cls.base = base
        cls.saved = {k: getattr(fetch, k) for k in ("RAW", "GITHUB_API", "OPENVERSE", "POLYHAVEN")}
        fetch.RAW, fetch.GITHUB_API, fetch.OPENVERSE, fetch.POLYHAVEN = base, base, base + "/ov", base + "/ph"
        FILES.update({
            "/lucide-icons/lucide/main/icons/search.svg": b"<svg>search</svg>",
            "/gilbarbara/logos/main/logos/acme.svg": b"<svg>acme</svg>",
            "/repos/google/fonts/contents/ofl/demosans": json.dumps([
                {"name": "DemoSans[wght].ttf", "type": "file", "download_url": base + "/f/DemoSans.ttf"},
                {"name": "DemoSans-Italic[wght].ttf", "type": "file", "download_url": base + "/f/DemoSans-It.ttf"},
                {"name": "OFL.txt", "type": "file", "download_url": base + "/f/OFL.txt"},
                {"name": "METADATA.pb", "type": "file", "download_url": base + "/f/METADATA.pb"},
            ]).encode(),
            "/google/fonts/main/ofl/demosans/METADATA.pb": b'name: "Demo Sans"\ndesigner: "A. Designer"\n',
            "/f/DemoSans.ttf": b"\x00\x01\x00\x00roman",
            "/f/DemoSans-It.ttf": b"\x00\x01\x00\x00italic",
            "/f/OFL.txt": b"SIL Open Font License",
            "/ov/audio/": json.dumps({"results": [
                {"title": "Soft whoosh", "url": base + "/a/whoosh.mp3", "license": "cc0", "license_version": "1.0",
                 "creator": "Someone", "foreign_landing_url": "https://example.org/whoosh", "filetype": "mp3",
                 "duration": 900, "source": "freesound"},
                {"title": "Credit me", "url": base + "/a/credit.wav", "license": "by", "license_version": "4.0",
                 "creator": "Artist", "foreign_landing_url": "https://example.org/credit", "duration": 1200},
            ]}).encode(),
            "/a/whoosh.mp3": b"ID3whoosh",
            "/a/credit.wav": b"RIFFcredit",
            "/ph/assets": json.dumps({
                "grey_wall": {"name": "Grey Wall", "tags": ["concrete"], "categories": ["wall"],
                              "authors": {"Maker": "All"}, "download_count": 5},
                "lamp": {"name": "Desk Lamp", "tags": ["light"], "categories": ["props"],
                         "authors": {"Maker": "All"}, "download_count": 3},
                "trap": {"name": "Trap", "tags": ["trap"], "categories": ["props"],
                         "authors": {"Maker": "All"}, "download_count": 1},
                "red_brick": {"name": "Red Brick", "tags": ["brick"], "categories": ["wall"],
                              "authors": {"Maker": "All"}, "download_count": 9},
            }).encode(),
            "/ph/files/grey_wall": json.dumps({
                "Diffuse": {"1k": {"jpg": {"url": base + "/t/grey_wall_diff_1k.jpg"}}},
                "Rough": {"1k": {"jpg": {"url": base + "/t/grey_wall_rough_1k.jpg"}}},
            }).encode(),
            "/ph/files/lamp": json.dumps({"gltf": {"1k": {"gltf": {
                "url": base + "/t/lamp_1k.gltf",
                "include": {"textures/lamp_diff_1k.jpg": {"url": base + "/t/grey_wall_diff_1k.jpg"},
                            "lamp.bin": {"url": base + "/t/lamp.bin"}}}}}}).encode(),
            "/ph/files/trap": json.dumps({"gltf": {"1k": {"gltf": {
                "url": base + "/t/lamp_1k.gltf",
                "include": {"../../../escape.bin": {"url": base + "/t/lamp.bin"}}}}}}).encode(),
            "/t/lamp_1k.gltf": b'{"asset":{"version":"2.0"}}',
            "/t/lamp.bin": b"\x00lamp",
            "/t/grey_wall_diff_1k.jpg": b"\xff\xd8diffuse",
            "/t/grey_wall_rough_1k.jpg": b"\xff\xd8rough",
        })

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        for k, v in cls.saved.items():
            setattr(fetch, k, v)

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.film = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = fetch.main(["--project", str(self.film), *argv])
        return code, out.getvalue(), err.getvalue()

    def record(self):
        return {e["path"]: e for e in json.loads((self.film / "assets" / "sources.json").read_text("utf-8"))["assets"]}

    def test_licence_rules(self):
        self.assertEqual(fetch.classify("CC0 1.0"), ("cc0", "free"))
        self.assertEqual(fetch.classify("OFL"), ("ofl-1.1", "free"))
        self.assertEqual(fetch.classify("by-4.0"), ("cc-by-4.0", "credit"))
        self.assertEqual(fetch.classify("CC BY"), ("cc-by", "credit"))
        for bad in ("by-sa", "cc-by-nc-4.0", "by-nd", "nc-sampling+", "", "all rights reserved"):
            self.assertEqual(fetch.classify(bad)[1], "refused", bad)

    def test_url_and_name_safety(self):
        with self.assertRaises(fetch.Stop):
            fetch.check_url("http://example.org/a.png")
        with self.assertRaises(fetch.Stop):
            fetch.check_url("file:///etc/passwd")
        self.assertEqual(fetch.safe_name("../../etc/passwd"), "passwd")
        self.assertEqual(fetch.safe_name("..%2F..%2Fx.svg"), "x.svg")
        rec = fetch.Record(self.film)
        self.assertTrue(rec.target("icons", "../../../x").is_relative_to(rec.assets))

    def test_font_icon_logo(self):
        self.assertEqual(self.run_cli("font", "Demo Sans", "--no-italic")[0], 0)
        self.assertEqual(self.run_cli("icon", "lucide", "search")[0], 0)
        code, _, err = self.run_cli("icon", "lucide", "no-such-icon")
        self.assertEqual(code, 1)
        self.assertIn("no-such-icon", err)
        self.assertEqual(self.run_cli("logo", "Acme")[0], 0)
        rec = self.record()
        self.assertEqual(set(rec), {
            "assets/fonts/demosans/DemoSans[wght].ttf", "assets/fonts/demosans/OFL.txt",
            "assets/icons/lucide/search.svg", "assets/logos/acme.svg"})
        font = rec["assets/fonts/demosans/DemoSans[wght].ttf"]
        self.assertEqual((font["licence"], font["author"], font["kind"]), ("ofl-1.1", "A. Designer", "font"))
        self.assertEqual(font["sha256"], hashlib.sha256(b"\x00\x01\x00\x00roman").hexdigest())
        self.assertIn("trademark", rec["assets/logos/acme.svg"]["note"].lower())

    def test_search_get_credits_check(self):
        self.assertEqual(self.run_cli("search", "whoosh", "--kind", "audio")[0], 0)
        self.assertEqual(self.run_cli("get", "1")[0], 0)
        code, _, err = self.run_cli("get", "2")
        self.assertEqual(code, 2)
        self.assertIn("--allow-credit", err)
        self.assertEqual(self.run_cli("get", "2", "--allow-credit")[0], 0)
        rec = self.record()
        self.assertNotIn("credit", rec["assets/audio/Soft-whoosh.mp3"])
        self.assertIn("CC BY 4.0", rec["assets/audio/Credit-me.wav"]["credit"])

        self.assertEqual(self.run_cli("credits")[0], 0)
        credits = (self.film / "CREDITS.md").read_text("utf-8")
        self.assertIn("## Credit owed", credits)
        self.assertIn('"Credit me" by Artist', credits)

        self.assertEqual(self.run_cli("check")[0], 0)
        (self.film / "assets" / "audio" / "Soft-whoosh.mp3").write_bytes(b"edited")
        code, out, _ = self.run_cli("check")
        self.assertEqual(code, 1)
        self.assertIn("changed", out)

    def test_polyhaven_texture(self):
        code, out, _ = self.run_cli("search", "concrete", "--kind", "texture")
        self.assertEqual(code, 0)
        self.assertIn("Grey Wall", out)
        self.assertNotIn("Red Brick", out)
        self.assertEqual(self.run_cli("get", "1", "--res", "1k")[0], 0)
        self.assertEqual(set(self.record()), {
            "assets/textures/grey_wall/grey_wall_diff_1k.jpg", "assets/textures/grey_wall/grey_wall_rough_1k.jpg"})
        code, _, err = self.run_cli("get", "1", "--res", "8k")
        self.assertEqual(code, 2)
        self.assertIn("1k", err)

    def test_polyhaven_model(self):
        self.assertEqual(self.run_cli("search", "desk lamp", "--kind", "model")[0], 0)
        self.assertEqual(self.run_cli("get", "1", "--res", "1k")[0], 0)
        rec = self.record()
        self.assertEqual(set(rec), {"assets/models/lamp/lamp.gltf", "assets/models/lamp/lamp.bin",
                                    "assets/models/lamp/textures/lamp_diff_1k.jpg"})
        code, _, err = self.run_cli("get", "1", "--res", "8k")
        self.assertEqual(code, 2)
        self.assertIn("1k", err)

    def test_model_cannot_leave_its_folder(self):
        self.assertEqual(self.run_cli("search", "trap", "--kind", "model")[0], 0)
        code, _, err = self.run_cli("get", "1", "--res", "1k")
        self.assertEqual(code, 2)
        self.assertIn("refused", err)

    def test_url_needs_licence_and_never_overwrites(self):
        url = self.base + "/a/whoosh.mp3"
        code, _, err = self.run_cli("get", url)
        self.assertEqual(code, 2)
        self.assertIn("--license", err)
        self.assertEqual(self.run_cli("get", url, "--license", "by-nc-4.0")[0], 2)
        self.assertEqual(self.run_cli("get", url, "--license", "cc0", "--kind", "sfx", "--name", "hit.mp3")[0], 0)
        self.assertEqual(self.run_cli("get", url, "--license", "cc0", "--kind", "sfx", "--name", "hit.mp3")[0], 0)
        other = self.base + "/a/credit.wav"
        code, _, err = self.run_cli("get", other, "--license", "cc0", "--kind", "sfx", "--name", "hit.mp3")
        self.assertEqual(code, 2)
        self.assertIn("--force", err)
        self.assertEqual((self.film / "assets/sfx/hit.mp3").read_bytes(), b"ID3whoosh")
        self.assertEqual(list((self.film / "assets/sfx").glob(".part-*")), [])


if __name__ == "__main__":
    unittest.main()
