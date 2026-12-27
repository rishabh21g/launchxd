// Lays a flat element on four corners of the frame: interface on a device in 3D, or on a screen in a clip.
type Px = { x: number; y: number };
/**
 * The CSS transform that lays a `w` x `h` element on four corners of the frame (top left, top right, bottom right, bottom
 * left, in px): interface on a device's screen, a card on a wall. The element needs `transform-origin: 0 0`. Null when the
 * corners do not make a surface seen from its front.
 */
export function quadMatrix(w: number, h: number, [a, b, c, d]: readonly [Px, Px, Px, Px]): string | null {
  // each corner turns the same way round on a surface that faces the lens
  const turn = (p: Px, q: Px, r: Px) => (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  if ([turn(a, b, c), turn(b, c, d), turn(c, d, a), turn(d, a, b)].some((t) => !(t > 1e-6))) return null;
  // the projective map of a unit square onto four points (Heckbert)
  const [sx, sy] = [a.x - b.x + c.x - d.x, a.y - b.y + c.y - d.y];
  const [x1, y1, x2, y2] = [b.x - c.x, b.y - c.y, d.x - c.x, d.y - c.y];
  const den = x1 * y2 - x2 * y1;
  const g = (sx * y2 - x2 * sy) / den;
  const k = (x1 * sy - sx * y1) / den;
  const m = [(b.x - a.x + g * b.x) / w, (b.y - a.y + g * b.y) / w, 0, g / w, (d.x - a.x + k * d.x) / h, (d.y - a.y + k * d.y) / h, 0, k / h, 0, 0, 1, 0, a.x, a.y, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(10)).join(',')})`;
}
