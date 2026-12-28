// Exports the finished film: renders it as `frames.mjs final` does, then puts it where the person asked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { needFfmpeg } from './ffmpeg.mjs';
import { runner } from './proc.mjs';
import { OWN, saidShapes, shapeOfFilm, SHAPES, sizeOf } from './shapes.mjs';
import { writeJson } from './taste.mjs';

/**
 * The kit's master render, the one `frames.mjs final` runs. The editor uses its own copy, so a film made with an older
 * kit gets the same quality. In this repository it is the kit's file; the npm package carries a copy (copy-render.mjs).
 */
const MASTER = ['../../skills/launchxd/kit/scripts/master.mjs', './dist/render/master.mjs'].map((p) => fileURLToPath(new URL(p, import.meta.url))).find((p) => fs.existsSync(p));

/** How many browsers draw at once for each speed on this computer, or null when this master cannot say. */
export async function speedsOf(master) {
  try {
    const { browsersFor } = await import(pathToFileURL(master).href);
    const all = Object.fromEntries(CHOICES.speed.map((s) => [s, browsersFor(s, { scale: 1 })]));
    return Object.values(all).every((n) => Number.isFinite(n) && n > 0) ? all : null;
  } catch {
    return null; // it is missing, or older than this choice
  }
}

const isFolder = (dir) => fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false;

/** The folder a person typed, checked before minutes of rendering. */
export function readFolder(text) {
  const t = String(text ?? '').trim();
  if (!t) throw new Error('Say which folder to save the video in.');
  const dir = /^~(?=$|[\\/])/.test(t) ? path.join(os.homedir(), t.slice(1)) : t;
  if (!path.isAbsolute(dir)) throw new Error('Give the whole path of the folder, such as ~/Movies.');
  if (!isFolder(dir)) throw new Error(`There is no folder at ${dir}.`);
  try {
    fs.accessSync(dir, fs.constants.W_OK);
  } catch {
    throw new Error(`Files cannot be saved in ${dir}. Pick another folder.`);
  }
  return path.resolve(dir);
}
export function readName(text) {
  const name = String(text ?? '').trim().replace(/\.mp4$/i, '').trim();
  if (!name) throw new Error('Give the video a name.');
  if (name.length > 120 || name.startsWith('.') || /[<>:"/\\|?*\u0000-\u001f]/.test(name)) throw new Error('That name cannot be used for a file.');
  return name;
}

/** What can be chosen for the file. The first of each is what is used until the person picks another. */
const CHOICES = { size: ['film', '1440p', '4k'], fps: ['60', '120', 'film'], quality: ['high', 'best', 'small'], blur: [true, false], speed: ['auto', 'fastest', 'cool'] };
const SHORT = { '1440p': 1440, '4k': 2160 };
/** Every choice, from any value: one that is not known is the first. */
export const readChoices = (b) => Object.fromEntries(Object.entries(CHOICES).map(([key, all]) => [key, all.includes(b?.[key]) ? b[key] : all[0]]));
/** The master's flags for them. `short` is the film's shorter side: a film is drawn larger, never smaller. */
export function choiceFlags({ size, fps, quality, blur, speed }, short) {
  const scale = SHORT[size] && short > 0 ? Math.min(4, Math.max(1, SHORT[size] / short)) : 1;
  return ['--quality', quality, ...(scale > 1 ? ['--scale', String(scale)] : []), ...(fps === 'film' ? ['--own-fps'] : fps === '120' ? ['--fps', '120'] : []), ...(blur ? [] : ['--fast']), ...(!speed || speed === 'auto' ? [] : ['--speed', speed])];
}

const SPEEDS = await speedsOf(MASTER);

const MARK = '@progress ';
const STEPS = ['prepare', 'draw', 'blur', 'shape', 'sound', 'join'];
/** What a line of the master's says about how far it is, or null when the line is broken. */
export function readProgress(text) {
  try {
    const { step, percent, left, rough } = JSON.parse(text.slice(MARK.length));
    const good = STEPS.includes(step) && Number.isFinite(percent) && percent >= 0 && percent <= 100 && (left === null || (Number.isFinite(left) && left >= 0));
    return good ? { step, percent, left, rough: rough === true } : null;
  } catch {
    return null;
  }
}

/** Takes what is said about the file out of a request: "in 4K", "at 30 fps", "in the best quality", "without motion blur". */
function saidChoices(text) {
  const found = {};
  const take = (re, read) => (text = text.replace(re, (...m) => (Object.assign(found, read(m[1]?.toLowerCase())), '')));
  take(/,? (?:in|at|and) (4k|2160p|1440p|2k)(?: resolution)?(?=[\s,.!?]|$)/i, (v) => ({ size: /^(4k|2160p)$/.test(v) ? '4k' : '1440p' }));
  take(/,? (?:in|at|with|and) (30|60|120) ?fps(?=[\s,.!?]|$)/i, (v) => ({ fps: v === '30' ? 'film' : v }));
  take(/,? (?:in|at|with|and) (?:the )?(best|highest|max(?:imum)?|high) quality(?=[\s,.!?]|$)/i, (v) => ({ quality: v === 'high' ? 'high' : 'best' }));
  take(/,? (?:without|with no) (motion blur|blur)(?=[\s,.!?]|$)/i, () => ({ blur: false }));
  const said = saidShapes(text);
  return { text: said.text, found: said.shapes ? { ...found, shapes: said.shapes } : found };
}

const PLACES = /^(?:my |the )?(desktop|downloads|documents|movies|videos)(?: folder)?$/i;
/**
 * A message that only asks for the video: "export the video", "render to ~/Desktop as launch". Gives { folder, name },
 * each null when it was not said, with any choices for the file that were, or null for anything else ("render the logo bigger" is a change to the film).
 */
export function exportRequest(said) {
  const { text, found } = saidChoices(String(said ?? '').trim());
  const m = /^(?:(?:please|now|ok|can you|could you)[, ]+)*(export|render|download|save)(?: me)?(?: it| (?:(?:the|this|my) )?(?:(?:final|finished|full|whole) )?(?:video|film|movie|mp4))?(?: (?:to|in|into|on) (?<where>.+?))?(?: (?:as|named|called) (?<name>.+?))?(?:,? please)?[.!?]*$/i.exec(text.trim());
  if (!m) return null;
  const bare = (s) => s?.trim().replace(/^(["'“‘])(.*)["'”’]$/, '$2') ?? null;
  const where = bare(m.groups.where);
  const place = where && PLACES.exec(where)?.[1];
  const folder = place ? `~/${place[0].toUpperCase()}${place.slice(1).toLowerCase()}` : where;
  // "render in slow motion" says how, not where
  if (folder && !/^(?:~|[\\/]|[a-z]:[\\/])/i.test(folder)) return null;
  return { folder, name: bare(m.groups.name), ...found };
}

/** Copies `from` into `folder` under the first free name: a video already there is never replaced. */
export function place(from, folder, name, ext = '.mp4') {
  for (let i = 1; ; i++) {
    const to = path.join(folder, `${name}${i > 1 ? `-${i}` : ''}${ext}`);
    try {
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
      return to;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

const isSize = (n) => Number.isInteger(n) && n >= 16 && n <= 8192;
/**
 * What was asked for as a list of { id, how, focus, size, tag }: each shape once, the film's own first. `kept` is how each was
 * done the last time, and `video` whether the film is the person's own video: only that can fill a frame of another shape.
 */
export function readShapes(b, { kept = {}, video = false } = {}) {
  const film = { width: Number(b.width), height: Number(b.height) };
  const known = isSize(film.width) && isSize(film.height);
  const own = known ? shapeOfFilm(film) : null;
  const asked = b.shapes === undefined ? [{ id: OWN }] : b.shapes;
  if (!Array.isArray(asked) || !asked.length) throw new Error('Pick at least one shape.');
  const list = new Map();
  for (const a of asked) {
    const said = typeof a === 'string' ? { id: a } : a;
    const id = said?.id === own ? OWN : said?.id;
    if (list.has(id)) continue;
    if (id === OWN) {
      list.set(id, { id, how: 'own', tag: own });
      continue;
    }
    if (!SHAPES.some((s) => s.id === id)) throw new Error('That shape is not known.');
    if (!known) throw new Error('The size of the film is not known yet. Wait until it has loaded.');
    const how = said.how ?? (video ? kept[id]?.how : null) ?? (video ? 'fill' : 'backdrop');
    if (how !== 'fill' && how !== 'backdrop') throw new Error('A shape is filled, or has a backdrop.');
    if (how === 'fill' && !video) throw new Error('Only a video of your own can fill another shape.');
    const focus = Number(said.focus ?? kept[id]?.focus ?? 0.5);
    list.set(id, { id, how, focus: Number.isFinite(focus) ? Math.max(0, Math.min(1, focus)) : 0.5, size: sizeOf(id, film), tag: id });
  }
  return [...list.values()].sort((x, y) => (y.id === OWN) - (x.id === OWN));
}

const px = ({ width, height }) => `${width}x${height}`;
/** The fewest renders for these shapes: the film's own picture once, for itself and every backdrop, then one for each that is filled. */
export function rendersFor(shapes, raw, film) {
  const drawn = shapes.filter((s) => s.how !== 'fill');
  const behind = drawn.filter((s) => s.how === 'backdrop');
  const renders = [];
  if (drawn.length) {
    const own = drawn.find((s) => s.how === 'own');
    renders.push({ shapes: drawn, weight: 1 + behind.length * 0.15, flags: behind.flatMap((s) => ['--also', `${px(s.size)}:${raw(s)}`]), out: own ? ['--out', raw(own)] : [] });
  }
  for (const s of shapes.filter((x) => x.how === 'fill')) renders.push({ shapes: [s], weight: (s.size.width * s.size.height) / (film.width * film.height), flags: ['--frame', px(s.size), '--focus', String(s.focus)], out: ['--out', raw(s)] });
  return renders;
}
/** How far all renders are, from how far render `i` is after `seconds` of it. */
export function overall(renders, i, progress, seconds) {
  if (renders.length === 1) return progress;
  const sum = (list) => list.reduce((n, r) => n + r.weight, 0);
  const after = sum(renders.slice(i + 1)) / renders[i].weight;
  const percent = (100 * sum(renders.slice(0, i)) + renders[i].weight * progress.percent) / sum(renders);
  return { step: progress.step, percent: Math.floor(percent), left: progress.left === null ? null : Math.round(progress.left + (seconds + progress.left) * after), rough: progress.rough || after > 0 };
}

/** @param hooks { emit, video(film): it is the person's own video, busy(): throws when the film is being changed, ended() } */
export function createExporter({ root, home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd'), hooks, tools = {}, platform = process.platform }) {
  const saved = path.join(home, 'export.json');
  let job = null;
  let ctl = null;
  let going = null;

  const kept = () => {
    try {
      return JSON.parse(fs.readFileSync(saved, 'utf8'));
    } catch {
      return {}; // nothing was exported yet
    }
  };
  const folder = () => {
    const last = kept()?.folder;
    const usual = path.join(os.homedir(), platform === 'darwin' ? 'Movies' : 'Videos');
    return [last, usual].find((d) => typeof d === 'string' && isFolder(d)) ?? os.homedir();
  };
  // how each shape was done for this film: a crop fits one video only
  const own = path.join(root, '.launchxd', 'export.json');
  const fits = () => {
    try {
      const read = JSON.parse(fs.readFileSync(own, 'utf8'))?.fits ?? {};
      return Object.fromEntries(SHAPES.flatMap(({ id }) => (/^(fill|backdrop)$/.test(read[id]?.how) && Number.isFinite(read[id].focus) ? [[id, { how: read[id].how, focus: read[id].focus }]] : [])));
    } catch {
      return {}; // no other shape was made of this film
    }
  };
  const lastShapes = () => {
    const last = kept()?.shapes;
    const good = Array.isArray(last) ? last.filter((id) => id === OWN || SHAPES.some((s) => s.id === id)) : [];
    return good.length ? good : [OWN];
  };
  const state = () => ({ job, folder: folder(), choices: readChoices(kept()), shapes: { all: SHAPES, last: lastShapes(), fits: fits() }, speeds: SPEEDS, browse: platform === 'darwin' });
  const put = (next) => {
    job = next;
    hooks.emit('export', state());
  };
  /** Changes the rows of these shapes; the first finished video is the one that is shown. */
  const mark = (shapes, change) => {
    const files = job.files.map((f) => (shapes.some((s) => s.id === f.id) ? { ...f, ...change(f) } : f));
    put({ ...job, files, file: files.find((f) => f.file)?.file ?? null });
  };

  const render = async (film, size, shapes, to, name, flags) => {
    const { signal } = ctl;
    const run = tools.run ?? runner(signal, root);
    // not out/<film>.mp4, which may be a video the person or an agent made
    const raw = (s) => path.join('out', `.export-${film}${s.id === OWN ? '' : `-${s.id}`}.mp4`);
    const full = (s) => path.join(root, raw(s));
    // one video of the film's own shape is called what the person typed; of several, each says its shape
    const called = (s) => (s.tag && (shapes.length > 1 || s.id !== OWN) ? `${name}-${s.tag}` : name);
    const renders = rendersFor(shapes, raw, size);
    const one = async (r, i) => {
      let over = false;
      const begun = Date.now();
      const line = (text) => {
        if (!text.startsWith(MARK)) return false;
        // a line can still come after the end or a stop: it must not change what the job is by then
        const progress = over || signal.aborted ? null : readProgress(text);
        if (progress) put({ ...job, progress: overall(renders, i, progress, (Date.now() - begun) / 1000) });
        return true;
      };
      mark(r.shapes, () => ({ status: 'running' }));
      try {
        const made = await run(process.execPath, [MASTER, '--film', film, ...flags, ...r.flags, '--progress', ...r.out], { line, tidy: true }); // its browsers are in groups of their own, which only it can end
        over = true;
        if (signal.aborted) return;
        if (!made.ok || !r.shapes.some((s) => fs.existsSync(full(s)))) throw new Error(made.out || 'The film could not be rendered.');
        for (const s of r.shapes) {
          try {
            if (!fs.existsSync(full(s))) throw new Error('The film could not be rendered.');
            const file = place(full(s), to, called(s));
            mark([s], () => ({ status: 'done', file }));
          } catch (e) {
            mark([s], () => ({ status: 'failed', error: e.message }));
          }
        }
      } catch (e) {
        if (!signal.aborted) mark(r.shapes, () => ({ status: 'failed', error: e.message }));
      } finally {
        over = true;
        for (const s of r.shapes) fs.rmSync(full(s), { force: true });
      }
    };
    try {
      await (tools.ffmpeg ?? needFfmpeg)(run);
      for (const [i, r] of renders.entries()) if (!signal.aborted) await one(r, i);
      if (signal.aborted) {
        mark(shapes, (f) => (f.status === 'done' || f.status === 'failed' ? {} : { status: 'stopped' }));
        return put({ ...job, status: 'stopped' });
      }
      put({ ...job, status: job.file ? 'done' : 'failed', error: job.files.find((f) => f.error)?.error ?? null });
    } catch (e) {
      const status = signal.aborted ? 'stopped' : 'failed';
      mark(shapes, () => ({ status }));
      put({ ...job, status, error: signal.aborted ? null : e.message });
    }
  };

  return {
    state,
    busy: () => Boolean(going),
    start(b, films) {
      if (going) throw new Error('A video is being exported. Wait for it, or stop it first.');
      hooks.busy();
      const film = String(b.film ?? '');
      if (!films(film)) throw new Error('That film is not here.');
      const to = readFolder(b.folder);
      const name = readName(b.name);
      const choices = readChoices({ ...kept(), ...b });
      const last = fits();
      const shapes = readShapes(b, { kept: last, video: hooks.video?.(film) ?? false });
      writeJson(saved, { folder: to, ...choices, shapes: b.shapes === undefined ? lastShapes() : shapes.map((s) => s.id) });
      const chosen = shapes.filter((s) => s.id !== OWN);
      if (chosen.length) {
        fs.mkdirSync(path.dirname(own), { recursive: true });
        writeJson(own, { fits: { ...last, ...Object.fromEntries(chosen.map(({ id, how, focus }) => [id, { how, focus }])) } });
      }
      const size = { width: Number(b.width), height: Number(b.height) };
      const short = Number(b.short ?? Math.min(size.width, size.height));
      ctl = new AbortController();
      going = Promise.resolve().then(() => render(film, size, shapes, to, name, choiceFlags(choices, short))).finally(() => {
        going = null;
        hooks.ended();
      });
      put({ status: 'running', film, file: null, files: shapes.map((s) => ({ id: s.id, shape: s.tag, status: 'waiting', file: null, error: null })), error: null, at: Date.now(), progress: null });
    },
    stop: () => ctl?.abort(),
    /** The Mac's own folder window. The browser cannot tell a page where a folder is. */
    async browse(from) {
      if (platform !== 'darwin') throw new Error('Type the folder’s path.');
      const start = isFolder(String(from ?? '')) ? String(from) : folder();
      const script = ['on run argv', 'activate', 'POSIX path of (choose folder with prompt "Save the video in" default location (POSIX file (item 1 of argv)))', 'end run'];
      const r = await (tools.run ?? runner(null, root))('osascript', [...script.flatMap((l) => ['-e', l]), start]);
      if (r.ok) return { folder: r.out.trim().replace(/(.)\/$/, '$1') };
      if (/-128/.test(r.out)) return { folder: null }; // cancelled
      throw new Error('The folder window could not be opened. Type the path.');
    },
    /** Shows the exported video in the computer's file window. The page cannot name another file. */
    async reveal() {
      if (!job?.file || !fs.existsSync(job.file)) throw new Error('The video is no longer there.');
      const [cmd, args] = platform === 'darwin' ? ['open', ['-R', job.file]] : platform === 'win32' ? ['explorer', [path.dirname(job.file)]] : ['xdg-open', [path.dirname(job.file)]];
      await (tools.run ?? runner(null, root))(cmd, args);
    },
    async close() {
      ctl?.abort();
      await going;
    },
  };
}
