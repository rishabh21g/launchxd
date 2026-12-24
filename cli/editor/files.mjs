// Snapshots of src/, so one edit can be taken back without touching anything else.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const hash = (buf) => (buf === null ? null : createHash('sha256').update(buf).digest('hex'));
export const readOrNull = (file) => (fs.existsSync(file) ? fs.readFileSync(file) : null);

/** Every file in src/, as a path from the film's root (with forward slashes) to its bytes. */
export function readSrc(root) {
  const out = new Map();
  for (const e of fs.readdirSync(path.join(root, 'src'), { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const full = path.join(e.parentPath, e.name);
    out.set(path.relative(root, full).split(path.sep).join('/'), fs.readFileSync(full));
  }
  return out;
}

const splitLines = (b) => (b === null || b.length === 0 ? [] : b.toString('utf8').replace(/\n$/, '').split('\n'));

/** Lines added and removed. Shared ends are cut off first, so the table only covers what changed. */
export function countLines(before, after) {
  let a = splitLines(before);
  let b = splitLines(after);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  a = a.slice(s, a.length - e);
  b = b.slice(s, b.length - e);
  if (a.length * b.length > 4e6) return { added: b.length, removed: a.length };
  let row = new Uint32Array(b.length + 1);
  for (const line of a) {
    const next = new Uint32Array(b.length + 1);
    for (let j = 0; j < b.length; j++) next[j + 1] = line === b[j] ? row[j] + 1 : Math.max(row[j + 1], next[j]);
    row = next;
  }
  return { added: b.length - row[b.length], removed: a.length - row[b.length] };
}

/** The files in src/ that differ between two readings, as absolute paths: a file written by a command is in none of an agent's events. */
export const differing = (root, before, after) =>
  [...new Set([...before.keys(), ...after.keys()])].filter((f) => !before.has(f) || !after.has(f) || !before.get(f).equals(after.get(f))).map((f) => path.join(root, f));

/** What differs from `before`, limited to the files the agent wrote: anything else is someone else's work. */
export function changesSince(root, before, touched) {
  const now = readSrc(root);
  const mine = new Set(touched.map((f) => path.relative(root, fs.existsSync(f) ? fs.realpathSync(f) : f).split(path.sep).join('/')));
  return [...new Set([...before.keys(), ...now.keys()])]
    .filter((p) => mine.has(p) && hash(before.get(p) ?? null) !== hash(now.get(p) ?? null))
    .map((p) => ({ path: p, created: !before.has(p), ...countLines(before.get(p) ?? null, now.get(p) ?? null) }));
}

/** Takes in a file the person handed over: into `dir`, under a name nothing there has. Returns where it is now. */
export function keepFile(file, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const { name, ext } = path.parse(file);
  let to = path.join(dir, name + ext);
  for (let i = 2; fs.existsSync(to); i++) to = path.join(dir, `${name}-${i}${ext}`);
  fs.copyFileSync(file, to);
  fs.rmSync(path.dirname(file), { recursive: true, force: true }); // an upload has a folder of its own
  return to;
}
