// Titles, zooms and graphics over the person's own video: the list in src/films/main/layers.ts, read as data and changed
// by id. The agent writes the same list. The kit draws it (kit/src/kit/layers.tsx).
import path from 'node:path';
import { read, revOf, valueAt } from './history.mjs';
import { plain } from './plain.mjs';
import { CHECKS, number, source } from './styles.mjs';

const MAIN = path.join('src', 'films', 'main');
export const MOST = 500;
const SHORTEST = 0.1; // seconds

const words = (most) => (v) => (typeof v === 'string' && v.trim() && v.length <= most ? v : undefined);
const named = (re) => (v) => (typeof v === 'string' && re.test(v) ? v : undefined);
const part = number(0, 1);
const values = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const all = Object.entries(v);
  const good = ([k, x]) => /^[a-z]\w{0,39}$/i.test(k) && ((typeof x === 'string' && x.length <= 2000) || typeof x === 'boolean' || Number.isFinite(x));
  return all.length <= 40 && all.every(good) ? v : undefined;
};
// out of range is refused here, not pulled in: a time is not a slider
const second = (v) => (Number.isFinite(v) && v >= 0 ? Math.round(v * 1000) / 1000 : undefined);
const BASE = { id: named(/^[a-z][\w-]{0,39}$/i), name: words(60), kind: named(/^(title|zoom|graphic)$/), from: second, to: second };
const { font, size, weight, color, place } = CHECKS.titles;
const { scale, into, out } = CHECKS.zoom;
const flag = (v) => (typeof v === 'boolean' ? v : undefined);
/** What each kind has to have, and what it may have. What is left out follows the look. */
const KINDS = {
  title: { needs: { ...BASE, text: words(500) }, may: { hidden: flag, sub: words(500), place, size, color, font, weight, shade: part } },
  zoom: { needs: BASE, may: { hidden: flag, x: part, y: part, scale, into, out } },
  graphic: { needs: { ...BASE, use: named(/^[A-Z]\w{0,59}$/) }, may: { hidden: flag, values } },
};

/** The layer with every value in its proper form, or what is wrong with it, thrown in words. */
export function cleanLayer(layer, seconds) {
  const kind = Object.hasOwn(KINDS, layer?.kind) && KINDS[layer.kind];
  if (!kind) throw new Error('A layer is a title, a zoom or a graphic.');
  const { needs, may } = kind;
  const extra = Object.keys(layer).find((k) => !Object.hasOwn(needs, k) && !Object.hasOwn(may, k));
  if (extra) throw new Error(`A ${layer.kind} has no such setting.`);
  const next = {};
  for (const [key, check] of [...Object.entries(needs), ...Object.entries(may)]) {
    if (layer[key] === undefined && Object.hasOwn(may, key)) continue;
    const v = check(layer[key]);
    if (v === undefined) throw new Error(`That ${key} cannot be used for a ${layer.kind}.`);
    if (key !== 'hidden' || v) next[key] = v;
  }
  if (next.to - next.from < SHORTEST - 1e-9 || next.to > seconds + 0.05) throw new Error('A layer has to start and end inside the video.');
  return next;
}
function cleanAll(list, seconds) {
  if (!Array.isArray(list) || list.length > MOST) throw new Error(`A film holds up to ${MOST} layers.`);
  const all = list.map((l) => cleanLayer(l, seconds));
  if (new Set(all.map((l) => l.id)).size < all.length) throw new Error('Two layers cannot have the same id.');
  return all;
}

/** Whether the film draws its layers from a list. */
export const hasLayers = (root) => read(path.join(root, MAIN, 'layers.ts')) !== null && /^\s*import\b[^;]*?from\s*['"]\.\/layers(\.ts)?['"]/m.test(read(path.join(root, MAIN, 'Film.tsx')) ?? '');

/** The kit beside the skill's guides, when it is new enough to have layers. */
export function layersKit(guides) {
  const kit = guides && path.join(path.dirname(guides), 'kit');
  return kit && ['src/kit/layers.tsx', 'starter/layers.ts'].every((f) => read(path.join(kit, f)) !== null) ? kit : null;
}

/** The layers as they are now: { rev, layers, why }, where `why` keeps them from being changed. Null for a film that draws none from a list. */
export function readLayers(root, seconds) {
  const text = read(path.join(root, MAIN, 'layers.ts'));
  if (!seconds || !hasLayers(root)) return null;
  const rev = revOf(text);
  try {
    const at = valueAt(text, 'LAYERS');
    return { rev, layers: cleanAll(plain(text.slice(at.from, at.to)), seconds), why: null };
  } catch {
    return { rev, layers: [], why: 'The layers are written in a way the timeline cannot read. Ask for them as a plain list, and they can be changed by hand.' };
  }
}

/** A line for each layer, so an undo elsewhere can tell them apart. */
const listOf = (layers) => (layers.length ? `[\n${layers.map((l) => `  ${source(l)},`).join('\n')}\n]` : '[]');

/** The file with another list in it. What is written round the list stays. */
export function layersText(text, layers) {
  const { from, to } = valueAt(text, 'LAYERS');
  return text.slice(0, from) + listOf(layers) + text.slice(to);
}

/** What of them can be seen. */
export const drawn = (layers) => JSON.stringify(layers.filter((l) => !l.hidden).map(({ name, ...l }) => l));

/** One change by id. In `set`, null takes a value away, so it follows the look again. */
function apply(layers, c) {
  if (c?.do === 'add') return [...layers, c.layer];
  const i = layers.findIndex((l) => l.id === c?.id);
  if (i < 0) throw new Error('That layer is no longer there.');
  if (c.do === 'remove') return layers.toSpliced(i, 1);
  if (c.do !== 'set' || !c.values || typeof c.values !== 'object' || Array.isArray(c.values) || 'id' in c.values || 'kind' in c.values) throw new Error('That is not a change a layer can have.');
  const next = { ...layers[i], ...c.values };
  return layers.with(i, Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null)));
}

/** The list with a person's changes made to it, all of them or none. `now` is what they are made to, `base` the version the person was looking at. */
export function newLayers(now, seconds, { base, changes }) {
  if (!now) throw new Error('This film keeps no list of layers yet. Ask for its titles and zooms on the timeline first.');
  if (now.why) throw new Error(now.why);
  if (base !== now.rev) throw new Error('The layers were changed by something else just now. This is how they are; do it again if you still want it.');
  if (!Array.isArray(changes) || !changes.length || changes.length > MOST) throw new Error('Say what to change in the layers.');
  return cleanAll(changes.reduce(apply, now.layers), seconds);
}

/** Changes layers by hand, in one step. */
export function changeLayers(root, history, seconds, change) {
  const now = readLayers(root, seconds);
  const next = newLayers(now, seconds, change);
  if (JSON.stringify(next) !== JSON.stringify(now.layers)) history.add('layers.ts', listOf(next));
  return { file: 'layers.ts', plays: drawn(next) !== drawn(now.layers) };
}
