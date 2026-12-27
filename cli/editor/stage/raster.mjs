// How much graphics memory the browser needs to draw a layer. Pure: numbers go in, megabytes come out.
//
// A layer that is only moved, turned or shrunk flat is drawn at the size it has on screen. One that is seen in perspective
// is drawn at its full layout size, however small it ends up. A wall of full-size pictures that is tilted and far away can
// so take more than the browser gives a page, and pieces of the picture stay undrawn.

/** What Chromium gives one page, in MB. Its own default, not something a page can ask for. */
export const LIMIT = 512;

/** Seen in perspective: the depth of a point then depends on where it is, or is not 1. `m` is the 3 x 3 matrix, row by row, from the layer's plane to the screen. */
const inPerspective = (m) => Math.abs(m[6]) > 1e-9 || Math.abs(m[7]) > 1e-9 || Math.abs(m[8] - 1) > 1e-6;

/** The part of a polygon where `side` is 0 or more. `side` is linear. */
function cut(points, side) {
  return points.flatMap((p, n) => {
    const q = points[(n + 1) % points.length];
    const [a, b] = [side(p), side(q)];
    const cross = a >= 0 === b >= 0 ? [] : [[p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]];
    return a >= 0 ? [p, ...cross] : cross;
  });
}
const area = (points) => Math.abs(points.reduce((sum, [x, y], n) => sum + x * points[(n + 1) % points.length][1] - points[(n + 1) % points.length][0] * y, 0)) / 2;

/** `box` is what the layer paints, in its own layout pixels. `clip` is what can be seen of it, in pixels of the screen. */
export function rasterMB({ box, m, clip, dpr }) {
  const row = (n) => ([x, y]) => m[n] * x + m[n + 1] * y + m[n + 2];
  const [X, Y, W] = [row(0), row(3), row(6)];
  let seen = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.h], [box.x, box.y + box.h]];
  // the edges of the screen are straight lines in the layer's plane too; what is behind the eye is not seen
  for (const side of [(p) => W(p) - 1e-4, (p) => X(p) - clip.x * W(p), (p) => (clip.x + clip.w) * W(p) - X(p), (p) => Y(p) - clip.y * W(p), (p) => (clip.y + clip.h) * W(p) - Y(p)]) seen = cut(seen, side);
  const own = area(seen);
  if (!own) return 0;
  const shown = area(seen.map((p) => [X(p) / W(p), Y(p) / W(p)]));
  return ((inPerspective(m) ? Math.max(own, shown) : shown) * dpr * dpr * 4) / 1e6;
}

/** What all layers take together, and the largest of them when that is too much. */
export function weigh(layers, limit = LIMIT) {
  const sum = layers.reduce((all, l) => all + l.mb, 0);
  if (sum <= limit) return null;
  return { mb: Math.round(sum), limit, culprit: layers.reduce((a, b) => (b.mb > a.mb ? b : a)) };
}
