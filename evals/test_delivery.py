"""Small integration checks for the loop example.

From the repository root, run python -m unittest discover -s evals.
No network, cloud renderer, secrets or Git writes are involved.
"""

import runpy
import sys
import unittest
from unittest.mock import patch

import numpy as np

from studio import ROOT

EXAMPLE = ROOT / "examples" / "loop"
sys.path.insert(0, str(EXAMPLE))
import artwork  # noqa: E402


class LoopTests(unittest.TestCase):
    def test_loop_uses_default_cover(self):
        with patch.object(artwork, "press") as render:
            runpy.run_path(str(EXAMPLE / "cover.py"))
            render.assert_called_once_with("Bloom")
        self.assertIn('cover = "Bloom"', (EXAMPLE / "cover.py").read_text("utf-8"))
        self.assertEqual(set(artwork.PAPER), {"Bloom", "Orbit", "Ripple"})

    def test_timing_and_artwork(self):
        # The same time should produce the same image, including at the seam.
        self.assertEqual((artwork.FPS, artwork.DURATION), (60, 4))
        labels = []
        for name in artwork.PAPER:
            with self.subTest(name=name):
                start = artwork.frame(name, 0)
                spread = artwork.frame(name, 1)
                self.assertEqual(start.shape, (1080, 1920, 3))
                self.assertEqual(start.dtype, np.uint8)
                self.assertGreater(np.mean(start != spread), 0.1)
                self.assertTrue(np.array_equal(start, artwork.frame(name, 4)))
                labels.append(spread[490:560, 1290:1370])
        for a, b in zip(labels, labels[1:] + labels[:1]):
            self.assertGreater(np.mean(a != b), 0.2)
        with self.assertRaises(ValueError):
            artwork.frame("Unknown", 0)


if __name__ == "__main__":
    unittest.main()
