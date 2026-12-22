"""Checks for the cursor that changes shape with its target.

The Studio script and the Remotion kit each carry the shapes, so this also keeps them alike.
From the repository root: python -m unittest discover -s evals
"""

import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "skills" / "launchxd-studio" / "scripts"))
import cursor  # noqa: E402

KIT = ROOT / "skills" / "launchxd" / "kit" / "src" / "kit" / "cursor.tsx"


def travel(t):
    return 10 * t, 50


class KindAt(unittest.TestCase):
    button = (100, 40, 50, 20, "hand")
    edge = (100, 0, 10, 100, "resize-x")

    def test_changes_on_the_frame_the_tip_enters_and_leaves(self):
        kinds = [cursor.kind_at(t, travel, [self.button]) for t in (9, 10, 15, 16)]
        self.assertEqual(kinds, ["arrow", "hand", "hand", "arrow"])

    def test_the_last_zone_is_on_top(self):
        self.assertEqual(cursor.kind_at(10, travel, [self.button, self.edge]), "resize-x")
        self.assertEqual(cursor.kind_at(10, travel, [self.edge, self.button]), "hand")

    def test_a_resize_holds_outside_its_edge_until_release(self):
        kinds = [cursor.kind_at(t, travel, [self.edge], [(10, 20)]) for t in (10, 15, 19, 20)]
        self.assertEqual(kinds, ["resize-x", "resize-x", "resize-x", "arrow"])

    def test_grab_closes_only_while_held(self):
        card = (0, 0, 1000, 100, "grab")
        kinds = [cursor.kind_at(t, travel, [card], [(10, 20)]) for t in (9, 10, 19, 20)]
        self.assertEqual(kinds, ["grab", "grabbing", "grabbing", "grab"])

    def test_a_zone_can_come_and_go(self):
        timed = (*self.button, 12, 14)
        kinds = [cursor.kind_at(t, travel, [timed]) for t in (11, 12, 14, 15)]
        self.assertEqual(kinds, ["arrow", "hand", "hand", "arrow"])

    def test_an_unknown_kind_is_refused(self):
        with self.assertRaises(ValueError):
            cursor.kind_at(10, travel, [(0, 0, 1000, 100, "pointer")])


class Shapes(unittest.TestCase):
    def test_the_kit_draws_the_same_shapes(self):
        source = KIT.read_text("utf-8")
        found = re.findall(r"^  '?([\w-]+)'?: \{ d: '([^']+)', hot: \[([\d.]+), ([\d.]+)\] \},$", source, re.M)
        kit = {name: (d, (float(x), float(y))) for name, d, x, y in found}
        self.assertEqual(kit, {k: (d, tuple(map(float, hot))) for k, (d, hot) in cursor.SHAPES.items()})

    def test_every_shape_draws_around_its_active_point(self):
        try:
            import skia
        except ImportError:
            self.skipTest("skia-python is not installed")
        for kind in cursor.SHAPES:
            surface = skia.Surface(200, 200)
            cursor.draw(surface.getCanvas(), kind, 100, 100, 96)
            alpha = surface.makeImageSnapshot().toarray()[:, :, 3] > 200
            self.assertTrue(alpha[97:104, 97:104].any(), kind)
            self.assertGreater(alpha.sum(), 700, kind)


if __name__ == "__main__":
    unittest.main()
