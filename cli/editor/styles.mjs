// Editing styles for films made from the person's own video. A film keeps its look in src/films/main/look.ts; saved
// looks are in ~/.launchxd/styles.json. What the person keeps changing to is counted there and offered to them; nothing
// goes into a style until they approve it. No path, no name of a video and nothing said in one is ever stored.
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { plain } from './plain.mjs';
import { writeJson } from './taste.mjs';

export const DEFAULT_LOOK = {
  colors: { brand: '#ffffff', accent: '#ff5b2e' },
  grade: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 },
  captions: { show: false, font: 'inter', size: 58, weight: 620, color: '#ffffff', highlight: null, y: null },
  titles: { font: 'inter', size: 112, weight: 560, color: '#ffffff', place: 'center' },
  zoom: { scale: 1.35, into: 0.7, out: 0.7 },
  music: { volume: 0.12 },
  cutting: { pause: 0.6, breath: 0.15, fillers: ['um', 'uh', 'er', 'erm', 'hmm'] },
};

// Each check gives back a good value, or undefined for one that cannot be used.
export const number = (least, most) => (v) => (Number.isFinite(v) ? Math.round(Math.min(most, Math.max(least, v)) * 1000) / 1000 : undefined);
export const oneOf = (...names) => (v) => (names.includes(v) ? v : undefined);
const orNull = (check) => (v) => (v === null ? null : check(v));
export const color = (v) => {
  if (typeof v !== 'string' || !/^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(v)) return undefined;
  // one spelling for one colour, so #FFF and #ffffff are the same choice
  return (v.length < 7 ? v.replace(/[^#]/g, '$&$&') : v).toLowerCase();
};
const fillers = (v) => {
  if (!Array.isArray(v)) return undefined;
  const words = v.filter((w) => typeof w === 'string').map((w) => w.replace(/\s+/g, ' ').trim().toLowerCase());
  return [...new Set(words)].filter((w) => w && w.length <= 24).slice(0, 40);
};
export const font = oneOf('inter', 'geist', 'mono', 'serif', 'hand');
const weight = number(100, 900);
export const CHECKS = {
  colors: { brand: color, accent: color },
  grade: { brightness: number(0.2, 2), contrast: number(0.2, 2), saturation: number(0, 3), warmth: number(-1, 1) },
  captions: { show: oneOf(true, false), font, size: number(16, 200), weight, color, highlight: orNull(color), y: orNull(number(0.05, 0.95)) },
  titles: { font, size: number(20, 400), weight, color, place: oneOf('center', 'top', 'bottom', 'left', 'top-left', 'bottom-left') },
  zoom: { scale: number(1, 4), into: number(0, 5), out: number(0, 5) },
  music: { volume: number(0, 1) },
  cutting: { pause: number(0.1, 10), breath: number(0, 1), fillers },
};
const PATHS = Object.entries(CHECKS).flatMap(([group, keys]) => Object.keys(keys).map((key) => `${group}.${key}`));

/** A whole look from any value: what is missing or cannot be used is the default, what is unknown is dropped. */
export function cleanLook(value) {
  const one = (group, key, check) => check(value?.[group]?.[key]) ?? structuredClone(DEFAULT_LOOK[group][key]);
  return Object.fromEntries(Object.entries(CHECKS).map(([group, keys]) => [group, Object.fromEntries(Object.entries(keys).map(([key, check]) => [key, one(group, key, check)]))]));
}

const MAIN = ['src', 'films', 'main'];
const lookFile = (root) => path.join(root, ...MAIN, 'look.ts');
const readText = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
};

/** Where the braces of `export const LOOK = { ... }` start and end. A brace in a string or a comment does not count. */
function literal(src) {
  const start = /^export const LOOK\b[^={]*=\s*(?=\{)/m.exec(src);
  if (!start) return null;
  const from = start.index + start[0].length;
  const token = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`|[{}]/g;
  token.lastIndex = from;
  let deep = 0;
  for (let m; (m = token.exec(src)); ) {
    if (m[0] === '{') deep++;
    else if (m[0] === '}' && --deep === 0) return [from, token.lastIndex];
  }
  return null;
}

/** The film's look, and whether Film.tsx uses it. Null when there is none, or none that can be read as plain values. */
export function readLook(root) {
  const src = readText(lookFile(root));
  const found = src && literal(src);
  if (!found) return null;
  try {
    const look = cleanLook(plain(src.slice(...found)));
    return { look, wired: /^\s*import\b[^;]*?from\s*['"]\.\/look(\.ts)?['"]/m.test(readText(path.join(root, ...MAIN, 'Film.tsx')) ?? '') };
  } catch {
    return null; // an agent wrote something that is not plain data
  }
}

/** A plain value as it is written in a film's file. */
export const source = (v) => {
  if (Array.isArray(v)) return `[${v.map(source).join(', ')}]`;
  if (typeof v === 'string') return `'${v.replace(/[\\']/g, '\\$&').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`)}'`;
  return v && typeof v === 'object' ? `{ ${Object.entries(v).map(([k, x]) => `${k}: ${source(x)}`).join(', ')} }` : String(v);
};

const valuesOf = (look) => `{\n${Object.entries(look).map(([group, v]) => `  ${group}: ${source(v)},\n`).join('')}}`;
/** The file with another look in it, or null when it has none. What is written round the values stays. */
export function lookText(src, look) {
  const found = literal(src);
  return found && src.slice(0, found[0]) + valuesOf(look) + src.slice(found[1]);
}

/** Puts a look in the film and gives back what was written. What an agent wrote round the values stays. */
export function writeLook(root, look) {
  const file = lookFile(root);
  const next = cleanLook(look);
  const src = readText(file);
  const text = src && lookText(src, next);
  if (text) {
    fs.writeFileSync(file, text);
    return next;
  }
  // a film made before the kit had looks has no type to import, and would no longer build
  const typed = fs.existsSync(path.join(root, 'src', 'kit', 'look.ts'));
  const head = [
    '// How this film looks: colours, grade, captions, titles, zoom, music level and cutting habits. The editor reads and',
    '// writes these values, so keep them plain: no names, no sums.',
    ...(typed ? ["import type { Look } from '../../kit';"] : []),
    '',
  ];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${head.join('\n')}\nexport const LOOK${typed ? ': Look' : ''} = ${valuesOf(next)};\n`);
  return next;
}

export const valueAt = (look, where) => where.split('.').reduce((o, k) => o[k], look);
/** The same choice: numbers a person cannot tell apart are one, and the order of filler words does not matter. */
const same = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 0.03 * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;
  if (Array.isArray(a) && Array.isArray(b)) return [...a].sort().join('\n') === [...b].sort().join('\n');
  return a === b;
};
/** A look with one value changed. */
export const withValue = (look, where, value) => {
  const [group, key] = where.split('.');
  return { ...look, [group]: { ...look[group], [key]: value } };
};

/**
 * What a person's change does to the look they were looking at (`found`, version `rev`), as { path, was, to }, without what
 * is so already. `values` goes by path, such as { 'captions.size': 64 }. A value that cannot be used is refused: in the
 * file it would become the default, which nobody chose.
 */
export function newLook(found, rev, { base, values }) {
  if (!found) throw new Error('This film has no look that can be read. Use a saved style on it once, and then it can be changed here.');
  if (!found.wired) throw new Error('This film keeps its look in its own code. Use a saved style on it once, and then it can be changed here.');
  if (!values || typeof values !== 'object' || Array.isArray(values) || !Object.keys(values).length) throw new Error('Say what to change in the look.');
  const set = Object.entries(values).map(([where, value]) => {
    // how it is cut is the person's own setting, kept beside the film
    if (!PATHS.includes(where) || where.startsWith('cutting.')) throw new Error('That is not a part of the look that can be changed here.');
    const to = valueAt(CHECKS, where)(value);
    if (to === undefined) throw new Error(`That value cannot be used for the ${nameOf(where)}.`);
    return { path: where, was: valueAt(found.look, where), to };
  });
  if (base !== rev) throw new Error('The look was changed by something else just now. This is how it is; do it again if you still want it.');
  return set.filter((s) => s.to !== s.was);
}

/**
 * Changes values of the film's look by hand, all in one step or none, and says whether that changed anything. A `theme` is
 * one choice, not a liking for each value in it: nothing is learned from those.
 */
export function setLook(root, history, change) {
  const found = readLook(root);
  const fresh = newLook(found, history.rev('look.ts'), change);
  if (!fresh.length) return false;
  history.add('look.ts', () => writeLook(root, fresh.reduce((look, s) => withValue(look, s.path, s.to), found.look)), change.theme === true ? undefined : fresh);
  return true;
}

/** Learns from what was chosen by hand and is still so. What an agent set since is left out: that is learned when it is kept. */
export function learnChosen(root, history, styles) {
  const after = readLook(root)?.look;
  if (!after) return;
  const still = Object.entries(history.chosen()).filter(([where, { to }]) => PATHS.includes(where) && valueAt(after, where) === to);
  if (!still.length) return;
  const before = still.reduce((look, [where, { first, was, to }]) => (first === to || was === to ? look : withValue(look, where, was)), after);
  styles.learn({ film: root, before, after, kept: true });
  history.learned(still.map(([where]) => where)); // only now: with a broken styles file they wait for the next export
}
const hash = (text) => createHash('sha256').update(String(text)).digest('hex').slice(0, 16);

const percent = (v) => `${Math.round(v * 100)}%`;
const seconds = (v) => `${v} ${v === 1 ? 'second' : 'seconds'}`;
const NAMES = {
  'colors.brand': ['brand colour'],
  'colors.accent': ['accent colour'],
  'grade.brightness': ['brightness', percent],
  'grade.contrast': ['contrast', percent],
  'grade.saturation': ['saturation', percent],
  'grade.warmth': ['warmth', percent],
  'captions.font': ['caption font'],
  'captions.size': ['caption size'],
  'captions.weight': ['caption weight'],
  'captions.color': ['caption colour'],
  'captions.highlight': ['colour of the word being said'],
  'captions.y': ['height of the captions', (v) => `${percent(v)} of the way down`],
  'titles.font': ['title font'],
  'titles.size': ['title size'],
  'titles.weight': ['title weight'],
  'titles.color': ['title colour'],
  'titles.place': ['place of titles', (v) => v.replace('-', ' ')],
  'zoom.scale': ['zoom strength', (v) => `${v}x`],
  'zoom.into': ['time a zoom takes to go in', seconds],
  'zoom.out': ['time a zoom takes to go out', seconds],
  'music.volume': ['music level', percent],
  'cutting.pause': ['shortest pause to cut', seconds],
  'cutting.breath': ['breath left beside a cut', seconds],
};
/** What a value is called. Showing the captions at all has no name of its own. */
export const nameOf = (where) => NAMES[where]?.[0] ?? 'captions';
function did(where, v) {
  if (where === 'captions.show') return `turned captions ${v ? 'on' : 'off'}`;
  if (where === 'cutting.fillers') return v.length ? `chose these filler words to cut: ${v.slice(0, 8).join(', ')}${v.length > 8 ? ` and ${v.length - 8} more` : ''},` : 'chose to cut no filler words';
  if (where === 'captions.highlight' && v === null) return 'gave the word being said no colour of its own';
  if (where === 'captions.y' && v === null) return 'left the captions at their usual height';
  const [name, show = String] = NAMES[where];
  return `set the ${name} to ${show(v)}`;
}

const cleanName = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
const MOST = 300; // values remembered at once: the ones longest untouched go first

export function createStyles(home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd')) {
  const file = path.join(home, 'styles.json');
  const read = () => {
    let data = {};
    if (fs.existsSync(file)) {
      try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        // never overwrite a file the person may have edited by hand
        throw new Error(`${file} is not valid JSON. Fix or remove it, then try again.`);
      }
    }
    const list = (key, good) => (Array.isArray(data?.[key]) ? data[key].filter(good) : []);
    const known = (e) => PATHS.includes(e?.path) && valueAt(CHECKS, e.path)(e.value) !== undefined;
    return {
      styles: list('styles', (s) => typeof s?.id === 'string' && cleanName(s.name)).map((s) => ({ id: s.id, name: cleanName(s.name), look: cleanLook(s.look), savedAt: s.savedAt ?? null })),
      evidence: list('evidence', (e) => known(e) && e.films && typeof e.films === 'object'),
      dismissed: list('dismissed', known),
    };
  };
  const write = ({ styles, evidence, dismissed }) => writeJson(file, { version: 1, styles, evidence: evidence.slice(-MOST), dismissed: dismissed.slice(-MOST) });
  const need = (data, id) => {
    const style = data.styles.find((s) => s.id === id);
    if (!style) throw new Error('That style no longer exists.');
    return style;
  };
  const named = (text) => {
    const name = cleanName(text);
    if (!name) throw new Error('A style needs a name.');
    return name;
  };
  /** The style of that name with this look, new or saved over. */
  const put = (data, text, look) => {
    const name = named(text);
    const old = data.styles.find((s) => sameName(s.name, name));
    const style = { id: old?.id ?? randomUUID(), name, look: cleanLook(look), savedAt: new Date().toISOString() };
    data.styles = old ? data.styles.map((s) => (s === old ? style : s)) : [...data.styles, style];
    return style;
  };

  const offers = ({ styles, evidence, dismissed }) => {
    // with nothing saved yet, what every film starts with is no news either
    const looks = styles.length ? styles.map((s) => s.look) : [DEFAULT_LOOK];
    return evidence.flatMap(({ path: where, value, films: counts }) => {
      const each = Object.values(counts);
      const [films, times] = [each.length, each.reduce((a, b) => a + b, 0)];
      if (films < 2 && times < 3) return [];
      if (looks.every((l) => same(valueAt(l, where), value)) || dismissed.some((d) => d.path === where && same(d.value, value))) return [];
      return [{ id: hash(`${where} ${JSON.stringify(value)}`), path: where, value, films, times, say: `You ${did(where, value)} ${films > 1 ? `in ${films} films` : `${times} times in one film`}.` }];
    });
  };
  const offered = (data, id) => {
    const s = offers(data).find((x) => x.id === id);
    if (!s) throw new Error('That suggestion no longer exists.');
    return s;
  };

  const api = {
    state() {
      const data = read();
      return { styles: data.styles, suggestions: offers(data) };
    },
    get: (id) => read().styles.find((s) => s.id === id) ?? null,
    /** Saving under a name that is taken saves over that style. */
    save({ name, look }) {
      const data = read();
      const style = put(data, name, look);
      write(data);
      return style;
    },
    rename(id, text) {
      const data = read();
      const style = need(data, id);
      const name = named(text);
      if (data.styles.some((s) => s !== style && sameName(s.name, name))) throw new Error('Another style has that name.');
      style.name = name;
      write(data);
      return style;
    },
    remove(id) {
      const data = read();
      const left = data.styles.filter((s) => s.id !== id);
      if (left.length < data.styles.length) write({ ...data, styles: left });
    },
    /** Counts each value that changed between two looks of a film; `kept: false` (an undo) takes one count away. */
    learn({ film, before, after, kept }) {
      if (!before || !after) return;
      const [was, now] = [cleanLook(before), cleanLook(after)];
      const changed = PATHS.filter((p) => JSON.stringify(valueAt(was, p)) !== JSON.stringify(valueAt(now, p)));
      if (!changed.length) return;
      const data = read();
      const id = hash(film);
      for (const where of changed) {
        const value = valueAt(now, where);
        // the nearest, when a number is close to two that were counted apart
        const far = (e) => (typeof value === 'number' ? Math.abs(e.value - value) : 0);
        const old = data.evidence.filter((e) => e.path === where && same(e.value, value) && (kept || e.films[id])).sort((a, b) => far(a) - far(b))[0];
        if (!old && !kept) continue;
        const { [id]: times = 0, ...films } = old?.films ?? {};
        const count = times + (kept ? 1 : -1);
        if (count > 0) films[id] = count;
        data.evidence = data.evidence.filter((e) => e !== old);
        if (Object.keys(films).length) data.evidence.push({ path: where, value: old ? old.value : value, films });
      }
      write(data);
    },
    suggestions: () => offers(read()),
    /** `style` is the id or name of a saved style, or the name of a new one. Gives back the style. */
    approve(id, { style: to } = {}) {
      const data = read();
      const s = offered(data, id);
      const old = data.styles.find((x) => x.id === to || sameName(x.name, cleanName(to)));
      // an id that is gone must not become the name of a new style
      if (!old && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(to)) need(data, to);
      const style = put(data, old?.name ?? to, withValue(old?.look ?? DEFAULT_LOOK, s.path, s.value));
      // answered: it is offered again only when the person does it again
      data.evidence = data.evidence.filter((e) => !(e.path === s.path && e.value === s.value));
      write(data);
      return style;
    },
    dismiss(id) {
      const data = read();
      const s = offers(data).find((x) => x.id === id);
      if (s) write({ ...data, dismissed: [...data.dismissed, { path: s.path, value: s.value }] });
    },
  };
  return api;
}
