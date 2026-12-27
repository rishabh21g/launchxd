// From a point on the picture to the source that drew it.
import { around, fills } from './box.mjs';
import { sources } from './jsx-runtime.js';

const fiberOf = (node) => {
  const key = Object.keys(node).find((k) => k.startsWith('__reactFiber$'));
  return key ? node[key] : null;
};
const nameOf = (type) => {
  if (typeof type === 'string') return type;
  const t = type?.type ?? type?.render ?? type;
  const name = type?.displayName || t?.displayName || t?.name;
  // Remotion wraps its own parts: withInteractivitySchema(AbsoluteFillInner) is AbsoluteFill to whoever wrote it
  return name ? name.replace(/^\w+\((.+)\)$/, '$1').replace(/Inner$/, '') : null;
};
const IN_FILM = /^src\/films\//;

/** Every written element around a node, innermost first: { name, file, line, column, host }. */
export function chainOf(node) {
  const out = [];
  for (let f = fiberOf(node); f; f = f.return) {
    const s = sources.get(f.memoizedProps);
    const name = s && nameOf(f.type);
    if (!name || s.fileName.includes('node_modules') || s.fileName.startsWith('..')) continue;
    const last = out.at(-1);
    if (last && last.file === s.fileName && last.line === s.lineNumber && last.column === s.columnNumber) continue;
    out.push({ name, file: s.fileName, line: s.lineNumber, column: s.columnNumber, host: typeof f.type === 'string' });
  }
  return out;
}

const MEDIA = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'PATH', 'CIRCLE', 'RECT', 'LINE', 'POLYGON', 'POLYLINE', 'ELLIPSE', 'TEXT', 'USE']);
const clear = (c) => !c || c === 'transparent' || /,\s*0\)$/.test(c) || /\/\s*0\)$/.test(c);

function textAt(node, x, y) {
  for (const child of node.childNodes) {
    if (child.nodeType !== 3 || !child.data.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(child);
    for (const r of range.getClientRects()) if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}

export const isMedia = (node) => MEDIA.has(node.tagName.toUpperCase());
export const drawsBox = (s) => !clear(s.backgroundColor) || s.backgroundImage !== 'none' || (s.borderTopStyle !== 'none' && parseFloat(s.borderTopWidth) > 0);

/** Does this node draw anything here? Films stack full-frame transparent layers; those are never what was clicked. */
const paints = (node, x, y) => isMedia(node) || textAt(node, x, y) || drawsBox(getComputedStyle(node));

const rectOf = (r) => ({ x: r.left, y: r.top, w: r.width, h: r.height });
/** The title or graphic a node belongs to (kit/src/kit/layers.tsx), or null. */
export const layerOf = (node) => node.closest('[data-layer]');
/** A see-through shade over the whole picture, as a title can have: what is under it was meant, not the title. */
function isShade(node, x, y) {
  if (!layerOf(node) || isMedia(node) || textAt(node, x, y)) return false;
  const s = getComputedStyle(node);
  return s.backgroundImage === 'none' && /[,/]\s*0?\.\d+\)$/.test(s.backgroundColor) && fills(rectOf(node.getBoundingClientRect()), innerWidth, innerHeight);
}

/** The box round what is seen of a layer: its words or its drawing, not the empty frame that holds them. Null when it is not there now. */
export function seenBox(layer) {
  const measure = (faint) => {
    const rects = [];
    const add = (r) => rects.push(rectOf(r));
    const walk = (node) => {
      const s = getComputedStyle(node);
      if (!faint && Number(s.opacity) <= 0.04) return;
      if (isMedia(node) || drawsBox(s)) add(node.getBoundingClientRect());
      for (const child of node.childNodes) {
        if (child.nodeType === 1) walk(child);
        if (child.nodeType !== 3 || !child.data.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(child);
        [...range.getClientRects()].forEach(add);
      }
    };
    walk(layer);
    return around(rects, innerWidth, innerHeight);
  };
  // on its first frame a title is there and not seen yet
  return measure(false) ?? measure(true);
}
function visible(node, root) {
  let opacity = 1;
  for (let n = node; n && n !== root; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
  return opacity > 0.04;
}

/** The thing a person sees at a point: the front node that paints, and that a film's source wrote. */
export function pick(root, x, y) {
  for (const node of document.elementsFromPoint(x, y)) {
    if (node === root || !root.contains(node)) continue;
    if (paints(node, x, y) && !isShade(node, x, y) && visible(node, root) && chainOf(node).length) return node;
  }
  return null;
}

/** The whole of what the film's own code wrote here: a line of type, not the word inside the kit's `Words`. */
export function wholeOf(root, node) {
  let top = node;
  for (let f = fiberOf(node); f; f = f.return) {
    if (typeof f.type === 'string' && f.stateNode instanceof Element) {
      if (!root.contains(f.stateNode) || f.stateNode === root) break;
      top = f.stateNode;
    }
    const s = sources.get(f.memoizedProps);
    if (s && IN_FILM.test(s.fileName)) return top;
  }
  return node;
}

/** The nearest ancestor that is a different size and was written by a different line. */
export function parentOf(root, node) {
  const a = node.getBoundingClientRect();
  const from = chainOf(node)[0];
  for (let n = node.parentElement; n && n !== root && root.contains(n); n = n.parentElement) {
    const b = n.getBoundingClientRect();
    const to = chainOf(n)[0];
    if (!to || (to.file === from?.file && to.line === from.line)) continue;
    if (Math.abs(b.width - a.width) > 2 || Math.abs(b.height - a.height) > 2) return n;
  }
  return null;
}

export const textOf = (node) => (node.innerText ?? node.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);

/** What an area holds, from a grid of points: canvas and 3D scenes have no node for each object in them. */
export function inArea(root, box) {
  const seen = new Set();
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 6; j++) {
      const n = pick(root, box.x + (box.w * (i + 0.5)) / 6, box.y + (box.h * (j + 0.5)) / 6);
      if (n) seen.add(n);
    }
  }
  return [...seen].slice(0, 12);
}
