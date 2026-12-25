// Cutting by hand: the list of parts in src/films/main/cut.ts, read as data and written back whole. The agent changes the
// same list, so there is one truth, and a version of the file stands behind every change.
import fs from 'node:fs';
import path from 'node:path';
import { createHistory, read, revOf, valueAt } from './history.mjs';
import { plain } from './plain.mjs';

const MAIN = path.join('src', 'films', 'main');
const FILE = path.join(MAIN, 'cut.ts');
const MOST = 4000; // parts

function valueOf(src, name, deep = 0) {
  const at = deep < 8 ? valueAt(src, name) : null;
  if (!at) throw new Error(`${name} is not in the file`);
  return plain(src.slice(at.from, at.to), (other) => valueOf(src, other, deep + 1));
}

const isPart = (s, seconds) => [s?.from, s?.to, s?.speed ?? 1].every(Number.isFinite) && s.from >= 0 && s.to > s.from && s.to <= seconds + 0.05 && (s.speed ?? 1) >= 0.1 && (s.speed ?? 1) <= 16;
const bare = ({ from, to, speed = 1 }) => (speed === 1 ? { from, to } : { from, to, speed });

/** Whether the film ends with its cut. With an outro after it, the timeline does not reach the end. */
const endsWithCut = (root) => /\bduration\b[^;\n]*=\s*cutFrames\(\s*CUT\b[^()]*\)\s*(;|\/\/|$)/m.test(read(path.join(root, MAIN, 'Film.tsx')) ?? '');
/** Whether the main film is the person's own video, played through its cut. A film that only shows a clip has a cut too. */
const follows = (root) => /\bduration\b[^;\n]*=\s*cutFrames\(\s*CUT\b/.test(read(path.join(root, MAIN, 'Film.tsx')) ?? '');

/** The cut as it is now: { rev, segments, source, whole, why }, where `why` says what keeps it from being changed. Null for a film without one. */
export function readCut(root) {
  const text = read(path.join(root, FILE));
  if (text === null || !follows(root)) return null;
  const rev = revOf(text);
  try {
    const s = valueOf(text, 'SOURCE');
    const source = { seconds: Number(s.seconds), fps: Number(s.fps) >= 50 ? 60 : 30, width: Number(s.width), height: Number(s.height), sound: Boolean(s.sound) };
    const segments = valueOf(text, 'CUT');
    if (!(source.seconds > 0) || !Array.isArray(segments) || !segments.every((x) => isPart(x, source.seconds))) throw new Error('not a list of parts');
    return { rev, segments: segments.map(bare), source, whole: endsWithCut(root), why: null };
  } catch {
    return { rev, segments: [], source: null, whole: false, why: 'The cut is written in a way the timeline cannot read. Ask for it as a plain list, and it can be cut by hand.' };
  }
}

/** A line for each part, so an undo elsewhere can tell them apart. */
const listOf = (segments) => `[\n${segments.map((s) => `  { from: ${s.from}, to: ${s.to}${s.speed ? `, speed: ${s.speed}` : ''} },`).join('\n')}\n]`;

/** The file with another list in it. What is written round the list stays. */
export function cutText(text, segments) {
  const { from, to } = valueAt(text, 'CUT');
  return text.slice(0, from) + listOf(segments) + text.slice(to);
}

/** What of it can be seen and heard: a part split in two plays as before. */
export const played = (segments) =>
  JSON.stringify(
    segments.reduce((out, s) => {
      const last = out.at(-1);
      if (last && last.to === s.from && (last.speed ?? 1) === (s.speed ?? 1)) last.to = s.to;
      else out.push({ ...s });
      return out;
    }, []),
  );

/**
 * The list a person asks for, checked against the cut `c` they were looking at; null when it is that already. `base` is the
 * version it was drawn from: a list drawn from another one would throw away what came between.
 */
export function newCut(c, { base, segments }) {
  if (!c) throw new Error('This film has no video to cut.');
  if (c.why) throw new Error(c.why);
  if (base !== c.rev) throw new Error('The cut was changed by something else just now. This is how it is; do it again if you still want it.');
  if (!Array.isArray(segments) || segments.length > MOST || !segments.every((s) => isPart(s, c.source.seconds))) throw new Error('That cut could not be saved.');
  if (!segments.length) throw new Error('Something has to be left to play.');
  const next = segments.map(bare);
  return JSON.stringify(next) === JSON.stringify(c.segments) ? null : next;
}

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

/** Cutting by hand. The way back is one with the look's (history.mjs), so an undo here can also take back a change of the look. */
export function createCuts(root, history = createHistory(root)) {
  const now = () => {
    const c = readCut(root);
    if (!c) throw new Error('This film has no video to cut.');
    return c;
  };
  /** Makes a change that gives back which file it wrote, and says whether the film plays differently for it. */
  const plays = (change) => {
    const was = now();
    const file = change();
    return { file, plays: file !== 'cut.ts' || played(readCut(root).segments) !== played(was.segments) };
  };
  return {
    state() {
      const c = readCut(root);
      return c && { ...c, ...history.counts() };
    },
    save(change) {
      const next = newCut(readCut(root), change);
      return next ? plays(() => history.add('cut.ts', listOf(next))) : { file: 'cut.ts', plays: false };
    },
    /** When the newest change by hand was made, or 0 when there is none to take back. */
    last: () => (readCut(root) ? history.last() : 0),
    undo: () => plays(history.undo),
    redo: () => plays(history.redo),
    told: history.told,
  };
}
