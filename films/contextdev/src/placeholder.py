"""Stand-in for a section that is not written yet: the shared layers only."""
import common as cm


def draw(c, f):
    cm.background(c, f, cm.ENERGY(f))
    if f < 120:
        cm.hero_box(c, 480, 430, 960, 220, tab=1, text_in="example.com", caret=True)
    cm.headline(c, f)
    cm.route_chip(c, f)
    cm.finish(c, f)


SOUND_CUES = []
