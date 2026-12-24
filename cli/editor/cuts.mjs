// Cutting by hand: the list of parts in src/films/main/cut.ts, read as data and written back whole. The agent changes the
// same list, so there is one truth, and a version of the file stands behind every change.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { plain } from './plain.mjs';
import { writeJson } from './taste.mjs';

const MAIN = path.join('src', 'films', 'main');
const FILE = path.join(MAIN, 'cut.ts');
const MOST = 4000; // parts
const KEEP = 100; // steps back
const revOf = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
const read = (file) => {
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
function valueAt(src, name) {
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

function valueOf(src, name, deep = 0) {
  const at = deep < 8 ? valueAt(src, name) : null;
  if (!at) throw new Error(`${name} is not in the file`);
  return plain(src.slice(at.from, at.to), (other) => valueOf(src, other, deep + 1));
}

const isPart = (s, seconds) => [s?.from, s?.to, s?.speed ?? 1].every(Number.isFinite) && s.from >= 0 && s.to > s.from && s.to <= seconds + 0.05 && (s.speed ?? 1) >= 0.1 && (s.speed ?? 1) <= 16;
const bare = ({ from, to, speed = 1 }) => (speed === 1 ? { from, to } : { from, to, speed });

/** Whether the main film is the person's own video, played through its cut. A film that only shows a clip has a cut too. */
const follows = (root) => /\bduration\b[^;\n]*=\s*cutFrames\(\s*CUT\b/.test(read(path.join(root, MAIN, 'Film.tsx')) ?? '');

/** The cut as it is now: { rev, segments, source, why }, where `why` says what keeps it from being changed. Null for a film without one. */
export function readCut(root) {
  const text = read(path.join(root, FILE));
  if (text === null || !follows(root)) return null;
  const rev = revOf(text);
  try {
    const s = valueOf(text, 'SOURCE');
    const source = { seconds: Number(s.seconds), fps: Number(s.fps) >= 50 ? 60 : 30, width: Number(s.width), height: Number(s.height), sound: Boolean(s.sound) };
    const segments = valueOf(text, 'CUT');
    if (!(source.seconds > 0) || !Array.isArray(segments) || !segments.every((x) => isPart(x, source.seconds))) throw new Error('not a list of parts');
    return { rev, segments: segments.map(bare), source, why: null };
  } catch {
    return { rev, segments: [], source: null, why: 'The cut is written in a way the timeline cannot read. Ask for it as a plain list, and it can be cut by hand.' };
  }
}

/** The file with another list in it; everything round the list stays. A line for each part, so an undo elsewhere can tell them apart. */
function withCut(text, segments) {
  const at = valueAt(text, 'CUT');
  const row = (s) => `  { from: ${s.from}, to: ${s.to}${s.speed ? `, speed: ${s.speed}` : ''} },`;
  return `${text.slice(0, at.from)}[\n${segments.map(row).join('\n')}\n]${text.slice(at.to)}`;
}

/** What of it can be seen and heard: a part split in two plays as before. */
const played = (segments) =>
  JSON.stringify(
    segments.reduce((out, s) => {
      const last = out.at(-1);
      if (last && last.to === s.from && (last.speed ?? 1) === (s.speed ?? 1)) last.to = s.to;
      else out.push({ ...s });
      return out;
    }, []),
  );

/** What is said and where it is quiet, for the transcript. */
export const wordsAt = (root) => Math.round(fs.statSync(path.join(root, MAIN, 'words.json'), { throwIfNoEntry: false })?.mtimeMs ?? 0);
export function readWords(root) {
  const list = (file) => {
    try {
      const rows = JSON.parse(read(path.join(root, file)));
      return Array.isArray(rows) ? rows.filter((r) => Number.isFinite(r?.from) && Number.isFinite(r?.to) && r.to > r.from) : [];
    } catch {
      return [];
    }
  };
  const words = list(path.join(MAIN, 'words.json')).filter((w) => typeof w.text === 'string');
  const why = /^There is no transcript: (.+?)\. Captions/m.exec(read(path.join(root, 'footage', 'NOTES.md')) ?? '')?.[1] ?? null;
  return { words, silences: list(path.join('footage', 'silences.json')), why: words.length ? null : why };
}

/**
 * Changes by hand and the way back. The steps belong to the file as the last of them left it (`rev`): once an agent has
 * changed the list they wait, and are good again when that change is taken back.
 */
export function createCuts(root) {
  const kept = path.join(root, '.launchxd', 'cuts.json');
  let h = { version: 1, rev: null, past: [], future: [] };
  try {
    const saved = JSON.parse(read(kept));
    if (Array.isArray(saved?.past) && Array.isArray(saved.future)) h = saved;
  } catch {
    // broken: the film matters, not the steps to it
  }
  let changed = false;
  let wrote = null;
  const own = (now) => now && h.rev === now.rev;
  const now = () => {
    const c = readCut(root);
    if (!c) throw new Error('This film has no video to cut.');
    if (c.why) throw new Error(c.why);
    return c;
  };
  /** Writes a list, and says whether the film plays differently for it. */
  const put = (segments, next, c) => {
    const file = path.join(root, FILE);
    const text = withCut(fs.readFileSync(file, 'utf8'), segments);
    fs.writeFileSync(file, text);
    wrote = revOf(text);
    h = { version: 1, ...next, rev: wrote };
    changed = true;
    writeJson(kept, h);
    return played(segments) !== played(c.segments);
  };
  return {
    state() {
      const c = readCut(root);
      return c && { ...c, undo: own(c) && !c.why ? h.past.length : 0, redo: own(c) && !c.why ? h.future.length : 0 };
    },
    /** `base` is the version the person was looking at: a list drawn from another one would throw away what came between. */
    save({ base, segments }) {
      const c = now();
      if (base !== c.rev) throw new Error('The cut was changed by something else just now. This is how it is; do it again if you still want it.');
      if (!Array.isArray(segments) || segments.length > MOST || !segments.every((s) => isPart(s, c.source.seconds))) throw new Error('That cut could not be saved.');
      if (!segments.length) throw new Error('Something has to be left to play.');
      const next = segments.map(bare);
      if (JSON.stringify(next) === JSON.stringify(c.segments)) return false;
      return put(next, { past: [...(own(c) ? h.past : []), { at: Date.now(), cut: c.segments }].slice(-KEEP), future: [] }, c);
    },
    /** When the newest change by hand was made, or 0 when there is none to take back. */
    last() {
      return own(readCut(root)) ? (h.past.at(-1)?.at ?? 0) : 0;
    },
    undo() {
      const c = now();
      const step = own(c) && h.past.at(-1);
      if (!step) throw new Error('There is nothing to undo.');
      return put(step.cut, { past: h.past.slice(0, -1), future: [...h.future, { at: step.at, cut: c.segments }] }, c);
    },
    redo() {
      const c = now();
      const step = own(c) && h.future.at(-1);
      if (!step) throw new Error('There is nothing to redo.');
      return put(step.cut, { past: [...h.past, { at: Date.now(), cut: c.segments }], future: h.future.slice(0, -1) }, c);
    },
    /** Whether the file is as it was just written here: its change on disk is no news. */
    mine: () => wrote !== null && revOf(read(path.join(root, FILE)) ?? '') === wrote,
    /** Whether it was changed by hand since this was last asked. */
    told() {
      const was = changed;
      changed = false;
      return was;
    },
  };
}
