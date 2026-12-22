"""A mouse cursor that changes shape with what is under it, as an operating system's does.

Give the boxes under the cursor (zones) and the presses that are held (drags). `kind_at` picks
the shape: a hand over what can be clicked, an I-beam over text, a double arrow on an edge that
resizes, an open hand over what can be dragged and a closed one while it is held. `draw` paints
it with skia-python. The rest needs no packages. Any unit of time works if you use it throughout.
"""

import re

# Outlines in a 24 x 24 box, each with its active point. The Remotion kit's cursor.tsx has the same.
SHAPES = {
    "arrow": (
        "M3.2 2 L3.2 19.1 L7.25 15.3 L10.1 21.6 L12.75 20.45 L9.95 14.25 L15.4 14.25 Z",
        (3.2, 2),
    ),
    "hand": (
        "M8.2 2.6 C8.2 1.6 10.2 1.6 10.2 2.6 L10.2 9.6 L10.4 9.6 L10.4 8.2 C10.4 7.2 12.3 7.2 "
        "12.3 8.2 L12.3 9.8 L12.5 9.8 L12.5 8.8 C12.5 7.8 14.4 7.8 14.4 8.8 L14.4 10.3 L14.6 10.3 "
        "L14.6 9.7 C14.6 8.7 16.4 8.7 16.4 9.7 L16.4 15.2 C16.4 18.6 14.6 21.2 11.6 21.2 L10.6 "
        "21.2 C8.6 21.2 7.5 20.2 6.4 18.6 L3.6 14.4 C3.1 13.6 4.2 12.5 5.1 13.2 L8.2 15.6 Z",
        (9.2, 1.9),
    ),
    "text": (
        "M8.4 2.4 C10.2 2.4 11.3 2.8 12 3.7 C12.7 2.8 13.8 2.4 15.6 2.4 L15.6 4.1 C13.7 4.1 12.9 "
        "4.7 12.9 6.2 L12.9 17.8 C12.9 19.3 13.7 19.9 15.6 19.9 L15.6 21.6 C13.8 21.6 12.7 21.2 "
        "12 20.3 C11.3 21.2 10.2 21.6 8.4 21.6 L8.4 19.9 C10.3 19.9 11.1 19.3 11.1 17.8 L11.1 6.2 "
        "C11.1 4.7 10.3 4.1 8.4 4.1 Z",
        (12, 12),
    ),
    "resize-x": (
        "M2 12 L7 7 L7 10.8 L17 10.8 L17 7 L22 12 L17 17 L17 13.2 L7 13.2 L7 17 Z",
        (12, 12),
    ),
    "resize-y": (
        "M12 2 L17 7 L13.2 7 L13.2 17 L17 17 L12 22 L7 17 L10.8 17 L10.8 7 L7 7 Z",
        (12, 12),
    ),
    "resize-nwse": (
        "M4.93 4.93 L12 4.93 L9.31 7.62 L16.38 14.69 L19.07 12 L19.07 19.07 L12 19.07 L14.69 "
        "16.38 L7.62 9.31 L4.93 12 Z",
        (12, 12),
    ),
    "resize-nesw": (
        "M4.93 19.07 L4.93 12 L7.62 14.69 L14.69 7.62 L12 4.93 L19.07 4.93 L19.07 12 L16.38 9.31 "
        "L9.31 16.38 L12 19.07 Z",
        (12, 12),
    ),
    "move": (
        "M12 1.8 L15.6 5.7 L13.2 5.7 L13.2 10.8 L18.3 10.8 L18.3 8.4 L22.2 12 L18.3 15.6 L18.3 "
        "13.2 L13.2 13.2 L13.2 18.3 L15.6 18.3 L12 22.2 L8.4 18.3 L10.8 18.3 L10.8 13.2 L5.7 13.2 "
        "L5.7 15.6 L1.8 12 L5.7 8.4 L5.7 10.8 L10.8 10.8 L10.8 5.7 L8.4 5.7 Z",
        (12, 12),
    ),
    "grab": (
        "M7.4 12.4 L7.4 5.9 C7.4 4.6 9.4 4.6 9.4 5.9 L9.4 10.6 L9.75 10.6 L9.75 4.3 C9.75 3 11.75 "
        "3 11.75 4.3 L11.75 10.4 L12.1 10.4 L12.1 4.9 C12.1 3.6 14.1 3.6 14.1 4.9 L14.1 10.8 "
        "L14.45 10.8 L14.45 7 C14.45 5.8 16.35 5.8 16.35 7 L16.35 14.8 C16.35 18.6 14.5 21.2 11.5 "
        "21.2 L10.8 21.2 C8.8 21.2 7.6 20.2 6.5 18.6 L3.7 14.4 C3.1 13.4 4.3 12.2 5.3 13 L7.4 "
        "14.7 Z",
        (11, 12),
    ),
    "grabbing": (
        "M6.6 12.9 L6.6 10.7 C6.6 9.2 8.8 9.2 8.95 10.4 L8.95 11.4 L9.25 11.4 L9.25 9.9 C9.25 8.5 "
        "11.45 8.5 11.45 9.9 L11.45 11.2 L11.75 11.2 L11.75 10 C11.75 8.7 13.95 8.7 13.95 10 "
        "L13.95 11.4 L14.25 11.4 L14.25 10.8 C14.25 9.6 16.35 9.6 16.35 10.9 L16.35 14.8 C16.35 "
        "18.6 14.5 21.2 11.5 21.2 L10.8 21.2 C8.8 21.2 7.6 20.2 6.5 18.6 L4.9 16.2 C3.9 14.6 4.8 "
        "13 6.6 12.9 Z",
        (11, 12),
    ),
    "crosshair": (
        "M11.3 2.6 L12.7 2.6 L12.7 11.3 L21.4 11.3 L21.4 12.7 L12.7 12.7 L12.7 21.4 L11.3 21.4 "
        "L11.3 12.7 L2.6 12.7 L2.6 11.3 L11.3 11.3 Z",
        (12, 12),
    ),
}


def _under(t, at, zones, base):
    x, y = at(t)
    for zone in reversed(zones):
        left, top, width, height, kind = zone[:5]
        start, stop = zone[5:] or (float("-inf"), float("inf"))
        if start <= t <= stop and left <= x <= left + width and top <= y <= top + height:
            return kind
    return base


def kind_at(t, at, zones=(), drags=(), base="arrow"):
    """The shape at time t. at(t) gives the active point (x, y).

    A zone is (left, top, width, height, kind) or the same with (start, stop) added. The last
    match wins, as the thing painted on top does. A drag is (start, stop) or (start, stop, kind):
    the shape under the press holds until stop, even outside its zone, and "grab" closes.
    """
    kind = None
    for start, stop, *fixed in drags:
        if start <= t < stop:
            kind = fixed[0] if fixed else _under(start, at, zones, base)
            kind = "grabbing" if kind == "grab" else kind
            break
    kind = kind or _under(t, at, zones, base)
    if kind not in SHAPES:
        raise ValueError(f"Unknown cursor {kind!r}. Use one of: {', '.join(SHAPES)}.")
    return kind


def path(kind):
    """The outline as a skia.Path, with the active point at (0, 0)."""
    import skia

    outline, (hx, hy) = SHAPES[kind]
    out = skia.Path()
    for op, body in re.findall(r"([MLCZ])([^MLCZ]*)", outline):
        n = [float(v) for v in body.split()]
        n = [v - (hy if i % 2 else hx) for i, v in enumerate(n)]
        {"M": out.moveTo, "L": out.lineTo, "C": out.cubicTo, "Z": out.close}[op](*n)
    return out


def draw(canvas, kind, x, y, size=64, *, press=0.0, alpha=1.0, color=(17, 18, 22), outline=(255, 255, 255)):
    """Paint the cursor with its active point at (x, y). press 0..1 squashes it toward that point."""
    import skia

    scale = size / 24 * (1 - 0.16 * press)
    shape = path(kind)

    def paint(rgb, a, **more):
        return skia.Paint(AntiAlias=True, Color=skia.Color(*rgb, round(255 * a * alpha)), **more)

    edge = {"Style": skia.Paint.kStroke_Style, "StrokeWidth": 1.7, "StrokeJoin": skia.Paint.kRound_Join}
    canvas.save()
    canvas.translate(x, y)
    canvas.scale(scale, scale)
    canvas.save()
    canvas.translate(0, 0.9)
    canvas.drawPath(shape, paint((0, 0, 0), 0.3, MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 0.9)))
    canvas.restore()
    canvas.drawPath(shape, paint(outline, 1, **edge))
    canvas.drawPath(shape, paint(color, 1))
    canvas.restore()
