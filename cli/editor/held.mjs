// What a person changes by hand while an agent's edit runs. Written at once it would count as the agent's, so it waits
// here: the page sees it over what is on disk, and it is written when the edit has ended. What waits is what the person
// did, not whole files, so what the agent did to the rest of a file stays.
import fs from 'node:fs';
import path from 'node:path';
import { cutText, newCut, played, readCut } from './cuts.mjs';
import { read, revOf } from './history.mjs';
import { cleanLayer, drawn, layersText, MOST, newLayers, readLayers } from './layers.mjs';
import { lookText, nameOf, newLook, readLook, valueAt, withValue } from './styles.mjs';

const NEAR = 0.002; // seconds this close are one moment: times are kept to the millisecond
const ms = (n) => Math.round(n * 1000) / 1000;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const speedOf = (s) => s.speed ?? 1;
const both = (what) => `You both changed the ${what}. Yours was kept.`;

// ---- the cut

/** The times where a part of either list begins or ends. */
const edgesOf = (a, b) => [...new Set([...a, ...b].flatMap((s) => [s.from, s.to]))].sort((x, y) => x - y).filter((t, i, all) => !i || t - all[i - 1] > NEAR);
/** A list as the pieces between those times, each { i, speed }, in the order they play. */
function piecesOf(list, edges) {
  const at = (t) => {
    let [low, high] = [0, edges.length];
    while (low < high) {
      const mid = (low + high) >> 1;
      if (edges[mid] <= t + NEAR) low = mid + 1;
      else high = mid;
    }
    return low - 1;
  };
  return list.flatMap((s) => Array.from({ length: Math.max(0, at(s.to) - at(s.from)) }, (_, k) => ({ i: at(s.from) + k, speed: speedOf(s) })));
}
/** What `b` plays of the source that `a` does not, and the other way round, and the pieces that both play. */
function compare(a, b) {
  const edges = edgesOf(a, b);
  const [A, B] = [a, b].map((list) => piecesOf(list, edges));
  const [inA, inB] = [A, B].map((all) => new Set(all.map((p) => p.i)));
  const ranges = (all) =>
    [...new Set(all.map((p) => p.i))]
      .sort((x, y) => x - y)
      .reduce((out, i) => {
        if (out.at(-1)?.to === edges[i]) out.at(-1).to = edges[i + 1];
        else out.push({ from: edges[i], to: edges[i + 1] });
        return out;
      }, []);
  const [left, right] = [A.filter((p) => inB.has(p.i)), B.filter((p) => inA.has(p.i))];
  return {
    removed: ranges(A.filter((p) => !inB.has(p.i))),
    added: ranges(B.filter((p) => !inA.has(p.i))),
    ordered: same(left.map((p) => p.i), right.map((p) => p.i)),
    paced: same(left.map((p) => p.speed), right.map((p) => p.speed)),
  };
}

const part = (from, to, speed) => (speed === 1 ? { from: ms(from), to: ms(to) } : { from: ms(from), to: ms(to), speed });
/** Takes stretches of the source out, wherever they play. What is left of a part has to be long enough for a frame. */
function without(cut, ranges, fps) {
  return cut.flatMap((s) => {
    const hit = ranges.filter((r) => r.from < s.to - NEAR && r.to > s.from + NEAR);
    if (!hit.length) return [s];
    const starts = [s.from, ...hit.map((r) => r.to)];
    const ends = [...hit.map((r) => r.from), s.to];
    return starts.map((from, i) => part(from, ends[i], speedOf(s))).filter((p) => p.to - p.from >= speedOf(s) / fps - 0.001);
  });
}
/** Brings a stretch of the source back beside what it was cut from, as the page does (cut-ops.ts). What still plays is not doubled. */
function withStretch(cut, stretch) {
  const next = [...cut];
  for (const { from, to } of compare(cut, [stretch]).added) {
    let i = -1;
    next.forEach((s, k) => s.to <= from + NEAR && (i < 0 || s.to > next[i].to) && (i = k));
    let first = -1;
    if (i < 0) next.forEach((s, k) => s.from >= to - NEAR && (first < 0 || s.from < next[first].from) && (first = k));
    const place = i >= 0 ? i + 1 : Math.max(0, first);
    const [before, after] = [next[i], next[place]];
    const joins = Boolean(before) && from - before.to < NEAR;
    const runsOn = Boolean(after) && Math.abs(after.from - to) < NEAR && (!joins || speedOf(after) === speedOf(before));
    const speed = joins ? speedOf(before) : runsOn ? speedOf(after) : 1;
    next.splice(joins ? place - 1 : place, Number(joins) + Number(runsOn), part(joins ? before.from : from, runsOn ? after.to : to, speed));
  }
  return next;
}

/** A cut made to the list the person saw (`was`), made again to the one that is there now. */
function landCut(now, { was, to, source }) {
  const no = (note) => ({ kept: false, notes: [note] });
  if (!now || now.why) return no('The cut can no longer be read, so your change to it was left out.');
  if (!same(now.source, source)) return no('The edit put another video in, so your change to the cut was left out.');
  const done = (segments, kept = true, notes = []) => ({ kept, notes, ...(!same(segments, now.segments) && { next: { ...now, segments }, plays: played(segments) !== played(now.segments) }) });
  if (same(now.segments, was) || same(now.segments, to)) return done(to);
  if (!compare(was, now.segments).ordered) return no('The edit put the parts of the video in another order, so your change to the cut was left out.');
  const { removed, added, paced } = compare(was, to);
  const next = added.reduce(withStretch, without(now.segments, removed, source.fps));
  if (!next.length) return no('Nothing would be left to play after the edit, so your change to the cut was left out.');
  const is = compare(next, to);
  if (!is.ordered) return no('The edit changed the cut too, so the new order you gave its parts was left out.');
  const notes = [];
  if (!paced && !is.paced) notes.push('The edit changed the cut too, so your change of speed was left out.');
  if (played(was) === played(to)) notes.push('The edit changed the cut too, so your split was left out.');
  return done(next, removed.length + added.length > 0 || !notes.length, notes);
}

// ---- the look

function landLook(now, { set, theme }) {
  const names = [...new Set(set.map((s) => nameOf(s.path)))];
  if (!now?.wired) return { kept: false, notes: names.map((name) => `The look can no longer be changed here, so your change to the ${name} was left out.`) };
  const is = (s) => valueAt(now.look, s.path);
  const notes = set.filter((s) => is(s) !== s.was && is(s) !== s.to).map((s) => both(nameOf(s.path)));
  // `was` is what it replaces in the film, as for a change made directly
  const fresh = set.filter((s) => is(s) !== s.to).map((s) => ({ ...s, was: is(s) }));
  return { kept: true, notes, ...(fresh.length && { ...(!theme && { set: fresh }), plays: true, next: { ...now, look: fresh.reduce((look, s) => withValue(look, s.path, s.to), now.look) } }) };
}

// ---- the layers

const CALLED = { from: 'time', to: 'time', text: 'words', sub: 'second line', color: 'colour', x: 'place', y: 'place', scale: 'strength', into: 'time it takes to go in', out: 'time it takes to go out', hidden: 'visibility', use: 'graphic', values: 'settings' };
const value = (layer, key) => layer[key] ?? null;

/** What was done to a list, by id: what went, what is new, and for the rest each value that is another now. */
function layerChanges(was, next, changes) {
  const [before, after] = [was, next].map((all) => new Map(all.map((l) => [l.id, l])));
  const again = new Set(changes.filter((c) => c.do === 'remove').map((c) => c.id)); // removed, though its id can be there again
  const gone = was.filter((l) => again.has(l.id) || !after.has(l.id));
  const out = new Set(gone.map((l) => l.id));
  const set = was.filter((l) => !out.has(l.id)).flatMap((l) => {
    const to = after.get(l.id);
    const keys = [...new Set([...Object.keys(l), ...Object.keys(to)])].filter((k) => !same(l[k], to[k]));
    return keys.length ? [{ do: 'set', id: l.id, name: l.name, keys: keys.map((key) => ({ key, was: value(l, key), to: value(to, key) })) }] : [];
  });
  const added = next.filter((l) => out.has(l.id) || !before.has(l.id));
  return [...gone.map((layer) => ({ do: 'remove', id: layer.id, name: layer.name, layer })), ...set, ...added.map((layer) => ({ do: 'add', id: layer.id, name: layer.name, layer }))];
}

/** One change to the list; gives back the new list, or null when it no longer fits. */
function landLayer(layers, c, seconds, dropped, notes) {
  const i = layers.findIndex((l) => l.id === c.id);
  const now = layers[i];
  try {
    if (c.do === 'add') {
      if (layers.length >= MOST) throw new Error('too many');
      return [...layers, cleanLayer(c.layer, seconds)];
    }
    if (c.do === 'remove') {
      if (now && !same(now, c.layer)) notes.push(`The edit changed “${c.name}”, which you removed. It stays removed.`);
      return now ? layers.toSpliced(i, 1) : layers;
    }
    if (!now) {
      // one of their own that did not fit is named already
      if (!dropped.has(c.id)) notes.push(`“${c.name}” was removed by the edit, so your change to it was left out.`);
      return null;
    }
    const next = cleanLayer(Object.fromEntries([...Object.entries(now), ...c.keys.map((k) => [k.key, k.to])].filter(([, v]) => v !== null)), seconds);
    const met = c.keys.filter((k) => !same(value(now, k.key), k.was) && !same(value(now, k.key), k.to)).map((k) => CALLED[k.key] ?? k.key);
    if (met.length) notes.push(both(`${[...new Set(met)].join(' and the ')} of “${c.name}”`));
    return layers.with(i, next);
  } catch {
    if (c.do === 'add') dropped.add(c.id);
    notes.push(c.do === 'add' ? `“${c.name}” no longer fits in the film, so it was left out.` : `Your change to “${c.name}” no longer fits after the edit, so it was left out.`);
    return null;
  }
}

function landLayers(now, { changes }, { seconds, dropped }) {
  const names = [...new Set(changes.map((c) => c.name))];
  if (!now || now.why) return { kept: false, notes: names.map((name) => `The list of layers can no longer be read, so your change to “${name}” was left out.`) };
  const notes = [];
  let layers = now.layers;
  let kept = false;
  for (const c of changes) {
    const next = landLayer(layers, c, seconds, dropped, notes);
    if (next) [layers, kept] = [next, true];
  }
  return { kept, notes, ...(!same(layers, now.layers) && { next: { ...now, layers }, plays: drawn(layers) !== drawn(now.layers) }) };
}
/** A layer they added whose id the agent has given to another since gets a new one, and so do their later changes to it. */
function ownIds(ops, at, layers) {
  const taken = new Set(layers.map((l) => l.id));
  const all = new Set([...taken, ...ops.flatMap((op) => op.changes?.map((c) => c.id) ?? [])]);
  const renamed = new Map();
  for (const c of ops[at].changes) {
    if (c.do === 'remove') taken.delete(c.id);
    if (c.do !== 'add' || !taken.has(c.id)) continue;
    const stem = c.id.slice(0, 34); // an id has at most 40 characters
    let n = 2;
    while (all.has(`${stem}-${n}`)) n++;
    renamed.set(c.id, `${stem}-${n}`);
    all.add(`${stem}-${n}`);
  }
  if (!renamed.size) return ops;
  const own = (c) => {
    const id = renamed.get(c.id);
    return id ? { ...c, id, ...(c.layer && { layer: { ...c.layer, id } }) } : c;
  };
  return ops.map((op, i) => {
    if (i < at || !op.changes) return op;
    return { ...op, changes: op.changes.map((c) => (i > at || c.do === 'add' ? own(c) : c)) };
  });
}

// ---- all three

/** For each file: its place in the view, how it is written, how a change is taken down, and how it is made again. */
const FILES = {
  'cut.ts': {
    key: 'cut',
    text: (text, cut) => cutText(text, cut.segments),
    take(film, change) {
      const to = newCut(film.cut, change);
      return to && { was: film.cut.segments, to, source: film.cut.source };
    },
    land: landCut,
  },
  'look.ts': {
    key: 'look',
    text: (text, { look }) => lookText(text, look),
    take(film, change) {
      if (!film.cut) throw new Error('This film has no video of yours to change the look of.');
      const set = newLook(film.look, film.look?.rev, change);
      return set.length ? { set, ...(change.theme === true && { theme: true }) } : null;
    },
    land: landLook,
  },
  'layers.ts': {
    key: 'layers',
    text: (text, { layers }) => layersText(text, layers),
    take(film, change) {
      const next = newLayers(film.layers, film.cut?.source?.seconds, change);
      return same(next, film.layers.layers) ? null : { changes: layerChanges(film.layers.layers, next, change.changes) };
    },
    land: landLayers,
  },
};

export function createHeld(root, history) {
  let ops = []; // in the order they were made
  const fileOf = (file) => path.join(root, 'src', 'films', 'main', file);
  const onDisk = () => {
    const cut = readCut(root);
    const look = readLook(root);
    return { cut, look: look && { ...look, rev: history.rev('look.ts') }, layers: readLayers(root, cut?.source?.seconds ?? 0) };
  };
  /** Makes every held change to the film as it is on disk. `wrote` is called for each that changes something. */
  const over = (wrote) => {
    const film = onDisk();
    const dropped = new Set();
    const results = [];
    for (let i = 0; i < ops.length; i++) {
      if (ops[i].changes && film.layers) ops = ownIds(ops, i, film.layers.layers);
      const { file } = ops[i];
      const { key, land } = FILES[file];
      const r = land(film[key], ops[i], { seconds: film.cut?.source?.seconds ?? 0, dropped });
      try {
        if (r.next) wrote(file, r);
        if (r.next) film[key] = r.next;
        results.push(r);
      } catch {
        results.push({ kept: false, notes: [`Your change to the ${key} could not be written, so it was left out.`] });
      }
    }
    return { film, results };
  };
  /** The film as the person sees it. A file's `rev` is that of the text it would have, so it is the same one once that is written. */
  const view = () => {
    const changed = new Set();
    const { film } = over((file) => changed.add(file));
    for (const file of changed) {
      const { key, text } = FILES[file];
      film[key] = { ...film[key], rev: revOf(text(read(fileOf(file)), film[key])) };
    }
    return film;
  };
  return {
    view,
    count: () => ops.length,
    /** Holds a change to a file, checked as one that is written at once. Gives back the version it makes. */
    add(file, change) {
      const { key, take } = FILES[file];
      const did = take(view(), change);
      if (did) ops.push({ file, ...did });
      return view()[key].rev;
    },
    /** Takes the newest one back, and gives back its file. */
    undo: () => ops.pop().file,
    /**
     * Writes them, each as a step of its own that is newer than `since`, when the edit was done: the way back takes the
     * newest first. Says how many are in the film, what to tell the person, and whether it plays differently.
     */
    async land(since = 0) {
      for (let i = 0; i < 20 && Date.now() <= since; i++) await new Promise((r) => setTimeout(r, 1));
      if (!ops.length) return null; // the last one was taken back just now
      try {
        const { results } = over((file, { next, set }) => {
          const text = FILES[file].text(read(fileOf(file)), next);
          history.add(file, () => fs.writeFileSync(fileOf(file), text), set);
        });
        return { kept: results.filter((r) => r.kept).length, notes: [...new Set(results.flatMap((r) => r.notes))], plays: results.some((r) => r.plays) };
      } finally {
        ops = [];
      }
    },
  };
}
