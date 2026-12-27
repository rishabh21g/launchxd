// Finds the layers of the picture that is on the stage now and tells how heavy they are to draw. It only reads the film.
import { rasterMB, weigh } from './raster.mjs';
import { chainOf, drawsBox, isMedia } from './select.js';

const MOST = 1500; // elements looked at in one go
const EVERY = 500; // ms between two looks, at least
const SETTLE = 80; // ms for a frame to be drawn
// without perspective nothing is drawn larger than it is seen
const DEEP = '[style*="perspective"],[style*="matrix3d"]';
const FLAT = new DOMMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);

const lengths = (s) => s.split(' ').map((v) => parseFloat(v) || 0);
const around = (m, [x, y, z = 0]) => new DOMMatrix().translate(x, y, z).multiply(m).translate(-x, -y, -z);
const both = (a, b) => {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
};
const join = (a, b) => {
  if (!a) return b;
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};
/** The box round a flat box after a flat matrix. */
function moved(m, w, h) {
  const at = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => m.transformPoint({ x, y }));
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
const hasText = (node) => [...node.childNodes].some((c) => c.nodeType === 3 && c.data.trim());
/** Video and canvas have their own memory and are not drawn in pieces. */
const paints = (node, s) => node.tagName !== 'VIDEO' && node.tagName !== 'CANVAS' && (isMedia(node) || drawsBox(s) || hasText(node));

/**
 * Every layer in 3D under the root: { node, box, m, clip }. An element with a 3D transform is a layer; what is in it and
 * has none of its own is painted into it. Sizes are the layout's, which transforms leave alone.
 */
function layersOf(root) {
  const layers = [];
  const spots = new Map(); // where each element is in its parent, by the layout
  const spotOf = (node) => {
    const from = node.offsetParent;
    let [x, y] = [node.offsetLeft + (from?.clientLeft ?? 0), node.offsetTop + (from?.clientTop ?? 0)];
    // it counts from an ancestor that may be further up than its parent
    for (let n = node.parentElement; n && n !== from && n !== root; n = n.parentElement) {
      x -= spots.get(n).x;
      y -= spots.get(n).y;
    }
    return { x, y };
  };
  let left = MOST;
  // `screen`: from here to the screen. `inner`: from here to the layer. `clip` is in the screen's pixels, `fence` in the layer's.
  const walk = (node, on) => {
    if (left-- <= 0) return;
    const s = getComputedStyle(node);
    if (s.display === 'none' || s.opacity === '0') return;
    const html = node instanceof HTMLElement;
    const [w, h] = html ? [node.offsetWidth, node.offsetHeight] : [parseFloat(s.width) || 0, parseFloat(s.height) || 0];
    const spot = node === root ? { x: 0, y: 0 } : html ? spotOf(node) : { x: parseFloat(s.left) || 0, y: parseFloat(s.top) || 0 }; // an <svg> does not say where it is
    spots.set(node, spot);
    let own = new DOMMatrix().translate(spot.x, spot.y);
    if (s.transform !== 'none') own = own.multiply(around(new DOMMatrix(s.transform), lengths(s.transformOrigin)));
    const screen = on.screen.multiply(own);
    let { layer, fence, clip } = on;
    let inner = on.inner.multiply(own);
    if (s.transform.startsWith('matrix3d')) {
      const f = screen.multiply(FLAT);
      layer = { node, box: null, clip, m: [f.m11, f.m21, f.m41, f.m12, f.m22, f.m42, f.m14, f.m24, f.m44] };
      layers.push(layer);
      inner = new DOMMatrix();
      fence = null;
    }
    if (layer && w && h && paints(node, s)) {
      const box = moved(inner, w, h);
      const kept = fence ? both(box, fence) : box;
      if (kept.w && kept.h) layer.box = join(layer.box, kept);
    }
    if (html && s.overflowX !== 'visible') {
      if (layer) fence = fence ? both(fence, moved(inner, w, h)) : moved(inner, w, h);
      else clip = both(clip, moved(screen, w, h)); // no layer yet, so no perspective either
    }
    if (node.tagName.toLowerCase() === 'svg') return; // painted as one
    // children that keep their depth see this one's; for the others it is a flat sheet
    let deep = s.transformStyle === 'preserve-3d' ? screen : screen.multiply(FLAT);
    if (s.perspective !== 'none') {
      const p = new DOMMatrix();
      p.m34 = -1 / Math.max(1, parseFloat(s.perspective));
      deep = deep.multiply(around(p, lengths(s.perspectiveOrigin)));
    }
    for (const child of node.children) walk(child, { screen: deep, inner, layer, fence, clip });
  };
  walk(root, { screen: new DOMMatrix(), inner: new DOMMatrix(), layer: null, fence: null, clip: { x: 0, y: 0, w: innerWidth, h: innerHeight } });
  return layers.filter((l) => l.box);
}

/** What the picture weighs when that is too much, with the line that wrote its heaviest layer. Null when it is fine. */
function heavyOf(root) {
  if (!root.querySelector(DEEP)) return null;
  const over = weigh(layersOf(root).map((l) => ({ node: l.node, mb: rasterMB({ ...l, dpr: devicePixelRatio }) })));
  if (!over) return null;
  const chain = chainOf(over.culprit.node);
  const { name, file, line } = chain.find((c) => c.file.startsWith('src/films/')) ?? chain[0] ?? {};
  return { mb: over.mb, limit: over.limit, name, file, line };
}

/** Call the answer after each frame. It looks once that frame is drawn, and tells only what is new. Never while the film plays: a look can cost it a frame. */
export function createMeter(root, tell, still) {
  let timer = null;
  let last = -EVERY;
  let told = 'null';
  const look = () => {
    timer = null;
    if (!still()) return;
    last = performance.now();
    try {
      const heavy = heavyOf(root);
      const is = JSON.stringify(heavy && [heavy.name, heavy.file, heavy.line]);
      if (is === told) return;
      told = is;
      tell(heavy);
    } catch {} // a guess about the film is never worth an error in it
  };
  return () => {
    if (still()) timer ??= setTimeout(look, Math.max(SETTLE, last + EVERY - performance.now()));
  };
}
