// The way back for what a person changes by hand in the main film: its cut (cut.ts), its look (look.ts) and what lies
// over it (layers.ts). It is one history for all, because a person has one undo.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { writeJson } from './taste.mjs';

const VALUES = { 'cut.ts': 'CUT', 'look.ts': 'LOOK', 'layers.ts': 'LAYERS' }; // the value that is changed in each file
const VERSION = 3;
const KEEP = 100; // steps back
export const revOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
export const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** Skips a string or a comment that starts at `i`; gives `i` back when none does. */
function past(src, i) {
  if (src.startsWith('//', i)) return Math.max(i, src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i));
  if (src.startsWith('/*', i)) return src.indexOf('*/', i) < 0 ? src.length : src.indexOf('*/', i) + 2;
  if (!`'"\``.includes(src[i])) return i;
  let k = i + 1;
  while (k < src.length && src[k] !== src[i]) k += src[k] === '\\' ? 2 : 1;
  return k + 1;
}

/** Where the value of `const name` is written: from its first character to the end of the expression. */
export function valueAt(src, name) {
  // found outside comments and strings only: a note about the list is not the list
  const is = new RegExp(`(?:export\\s+)?const\\s+${name}\\b[^=]*=\\s*`, 'y');
  let from = -1;
  for (let i = 0; i < src.length && from < 0; ) {
    const k = past(src, i);
    if (k > i) {
      i = k;
      continue;
    }
    is.lastIndex = i;
    if (!/\w/.test(src[i - 1] ?? '') && is.test(src)) from = is.lastIndex;
    i++;
  }
  if (from < 0) return null;
  let deep = 0;
  let i = from;
  while (i < src.length) {
    const k = past(src, i);
    if (k > i) {
      i = k;
      continue;
    }
    const c = src[i];
    if ('([{'.includes(c)) deep++;
    else if (')]}'.includes(c)) deep--;
    else if (!deep && c === ';') break;
    // without a semicolon it ends with its line, unless the next one goes on with it
    else if (!deep && c === '\n' && i > from && /[\])}\w'"]\s*$/.test(src.slice(from, i)) && !/^\s*[.?:+*/&|-]/.test(src.slice(i))) break;
    i++;
  }
  const type = /\s+(?:as|satisfies)\s+[\w\s[\]<>.,]+$/.exec(src.slice(from, i));
  return { from, to: type ? from + type.index : i };
}

const isStep = (s) => Object.hasOwn(VALUES, s?.file) && [s.text, s.from, s.to].every((x) => typeof x === 'string') && Number.isFinite(s.at) && Array.isArray(s.set ?? []);
/** What was kept beside the film. Version 2 knew only the cut, and called the text it replaced `list`. */
function load(file) {
  try {
    const saved = JSON.parse(read(file));
    if (saved?.version === 2 || saved?.version === VERSION) {
      const steps = (all) => all.map((s) => (saved.version === 2 ? { at: s.at, file: 'cut.ts', text: s.list, from: s.from, to: s.to } : s)).filter(isStep);
      return { past: steps(saved.past), future: steps(saved.future), told: saved.told !== false, chosen: saved.chosen ?? {} };
    }
  } catch {
    // broken: the film matters, not the steps to it
  }
  return { past: [], future: [], told: true, chosen: {} };
}

/**
 * Adds a step to what was chosen by hand since it was last learned from: for each path the value it had `first`, the
 * one it `was` changed from, and the one it was set `to`. When something else set it in between, `was` starts again
 * there: going from an agent's value and back to it is not a choice of the person's.
 */
function choose(chosen, { set = [] }) {
  const next = { ...chosen };
  for (const s of set) {
    const e = next[s.path];
    next[s.path] = { first: e ? e.first : s.was, was: e?.to === s.was ? e.was : s.was, to: s.to };
  }
  return next;
}

/**
 * A step says which file it is in, keeps the value it replaced word for word, and the versions of the file before and
 * after it (`from`, `to`): it can be taken only when the file is that version. So steps from before an agent's change
 * wait under it, and are good again when that change is taken back. The other file's steps do not wait with them.
 * A new change by hand ends the way forward for both files, as in any editor: undo and redo are one row of steps to the
 * person, and a step undone before the change would come back out of its turn. What an agent changes ends nothing.
 */
export function createHistory(root) {
  const kept = path.join(root, '.launchxd', 'cuts.json');
  const at = (file) => path.join(root, 'src', 'films', 'main', file);
  let h = load(kept);
  const keep = (next) => {
    h = { ...h, ...next };
    writeJson(kept, { version: VERSION, ...h });
  };
  const wrote = {};
  const rev = (file) => {
    const text = read(at(file));
    return text === null ? null : revOf(text);
  };
  const revs = () => Object.fromEntries(Object.keys(VALUES).map((file) => [file, rev(file)]));
  /** The place of the newest step that can be taken, or -1. `side` is the version its file has to be. */
  const newest = (steps, side, now = revs()) => steps.findLastIndex((s) => s[side] === now[s.file]);
  /** How many steps can be taken one after another. */
  const count = (steps, side, other) => {
    const [left, now] = [[...steps], revs()];
    let n = 0;
    for (let i; (i = newest(left, side, now)) >= 0; n++) {
      const [s] = left.splice(i, 1);
      now[s.file] = s[other];
    }
    return n;
  };
  /** Changes the value in a file: `to` is its new text, or a function that writes it. Gives back the step this was. */
  const change = (file, to) => {
    const old = read(at(file));
    const span = valueAt(old, VALUES[file]);
    const text = old.slice(span.from, span.to);
    if (typeof to === 'function') to();
    else fs.writeFileSync(at(file), old.slice(0, span.from) + to + old.slice(span.to));
    wrote[file] = rev(file);
    return { at: Date.now(), file, text, from: revOf(old), to: wrote[file] };
  };
  const tell = (file) => (file === 'cut.ts' ? { told: false } : {});
  return {
    rev,
    counts: () => ({ undo: count(h.past, 'to', 'from'), redo: count(h.future, 'from', 'to') }),
    /** A new change by hand. `set` lists the values it chose as { path, was, to }, to learn from. Gives back its file, as undo and redo do. */
    add(file, to, set) {
      const past = [...h.past, { ...change(file, to), ...(set && { set }) }];
      const old = past.splice(0, past.length - KEEP); // too old to be undone, but still chosen
      keep({ past, future: [], chosen: old.reduce(choose, h.chosen), ...tell(file) });
      return file;
    },
    /** When the newest change that can be taken back was made, or 0. */
    last: () => h.past[newest(h.past, 'to')]?.at ?? 0,
    undo() {
      const i = newest(h.past, 'to');
      if (i < 0) throw new Error('There is nothing to undo.');
      const step = h.past[i];
      const { text } = change(step.file, step.text);
      keep({ past: h.past.toSpliced(i, 1), future: [...h.future, { ...step, text }], ...tell(step.file) });
      return step.file;
    },
    redo() {
      const i = newest(h.future, 'from');
      if (i < 0) throw new Error('There is nothing to redo.');
      const step = h.future[i];
      const { at: time, text } = change(step.file, step.text);
      keep({ past: [...h.past, { ...step, at: time, text }], future: h.future.toSpliced(i, 1), ...tell(step.file) });
      return step.file;
    },
    /** Whether a file is as it was just written here: its change on disk is no news. Once something else wrote it, it is. */
    mine(file) {
      const is = wrote[file] !== undefined && rev(file) === wrote[file];
      if (!is) delete wrote[file];
      return is;
    },
    /** Whether the video was cut by hand since the agent was last told. The look it reads anyway. */
    told() {
      if (h.told) return false;
      keep({ told: true });
      return true;
    },
    /** What was chosen by hand and not learned from yet. A step that was undone is not among them. */
    chosen: () => h.past.reduce(choose, h.chosen),
    /** These paths were learned from. An undone step keeps its values: they were not, and it may be redone. */
    learned(paths) {
      const left = (where) => !paths.includes(where);
      keep({
        past: h.past.map((s) => (s.set ? { ...s, set: s.set.filter((x) => left(x.path)) } : s)),
        chosen: Object.fromEntries(Object.entries(h.chosen).filter(([where]) => left(where))),
      });
    },
  };
}
