// The box round what is seen of a layer. Pure: rectangles go in, one comes out, or null when nothing is on the picture.

/** Whether a rectangle covers the whole picture, give or take a pixel or two. */
export const fills = (r, width, height) => r.x <= 2 && r.y <= 2 && r.x + r.w >= width - 2 && r.y + r.h >= height - 2;

/** Round everything that is on the picture. What covers all of it, such as a shade, counts only when there is nothing else. */
export function around(rects, width, height) {
  const on = rects
    .map((r) => {
      const [x, y] = [Math.max(0, r.x), Math.max(0, r.y)];
      return { x, y, w: Math.min(width, r.x + r.w) - x, h: Math.min(height, r.y + r.h) - y };
    })
    .filter((r) => r.w >= 1 && r.h >= 1);
  const parts = on.filter((r) => !fills(r, width, height));
  const all = parts.length ? parts : on;
  if (!all.length) return null;
  const [x, y] = [Math.min(...all.map((r) => r.x)), Math.min(...all.map((r) => r.y))];
  return { x, y, w: Math.max(...all.map((r) => r.x + r.w)) - x, h: Math.max(...all.map((r) => r.y + r.h)) - y };
}
