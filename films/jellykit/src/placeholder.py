"""Stand-in for a section that is not written yet: the shared layers and the handoff poses."""
import common as cm


def draw(c, f):
    cm.background(c, f)
    if f < cm.WALL[0]:
        cx, cy, s = cm.OPEN_LAST
        cm.tile(c, cx, cy, s, cm.SUN, sq=cm.wobble(f, (f // 30) * 30, .2), icon="plus")
    elif f < cm.LOCAL[0]:
        r = cm.browser(c, cm.BROWSER, wifi=1); cm.handoff_file(c)
    elif f < cm.END[0]:
        r = cm.browser(c, cm.BROWSER, wifi=0 if f > 1110 else 1)
    else:
        cm.draw_logo(c, *cm.LOGO_END)
    cm.headline(c, f)
    cm.finish(c, f)


SOUND_CUES = []
