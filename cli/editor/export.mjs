// Exports the finished film: renders it as `frames.mjs final` does, then puts it where the person asked.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { needFfmpeg } from './ffmpeg.mjs';
import { runner } from './proc.mjs';
import { writeJson } from './taste.mjs';

/**
 * The kit's master render, the one `frames.mjs final` runs. The editor uses its own copy, so a film made with an older
 * kit gets the same quality. In this repository it is the kit's file; the npm package carries a copy (copy-render.mjs).
 */
const MASTER = ['../../skills/launchxd/kit/scripts/master.mjs', './dist/render/master.mjs'].map((p) => fileURLToPath(new URL(p, import.meta.url))).find((p) => fs.existsSync(p));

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

const PLACES = /^(?:my |the )?(desktop|downloads|documents|movies|videos)(?: folder)?$/i;
/**
 * A message that only asks for the video: "export the video", "render to ~/Desktop as launch". Gives { folder, name },
 * each null when it was not said, or null for anything else ("render the logo bigger" is a change to the film).
 */
export function exportRequest(text) {
  const m = /^(?:(?:please|now|ok|can you|could you)[, ]+)*(export|render|download|save)(?: me)?(?: it| (?:(?:the|this|my) )?(?:(?:final|finished|full|whole) )?(?:video|film|movie|mp4))?(?: (?:to|in|into|on) (?<where>.+?))?(?: (?:as|named|called) (?<name>.+?))?(?:,? please)?[.!?]*$/i.exec(String(text ?? '').trim());
  if (!m) return null;
  const bare = (s) => s?.trim().replace(/^(["'“‘])(.*)["'”’]$/, '$2') ?? null;
  const where = bare(m.groups.where);
  const place = where && PLACES.exec(where)?.[1];
  const folder = place ? `~/${place[0].toUpperCase()}${place.slice(1).toLowerCase()}` : where;
  // "render in slow motion" says how, not where
  if (folder && !/^(?:~|[\\/]|[a-z]:[\\/])/i.test(folder)) return null;
  return { folder, name: bare(m.groups.name) };
}

/** Copies `from` into `folder` under the first free name: a video already there is never replaced. */
export function place(from, folder, name) {
  for (let i = 1; ; i++) {
    const to = path.join(folder, `${name}${i > 1 ? `-${i}` : ''}.mp4`);
    try {
      fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL);
      return to;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
  }
}

/** @param hooks { emit, busy(): throws when the film is being changed, ended() } */
export function createExporter({ root, home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd'), hooks, tools = {}, platform = process.platform }) {
  const saved = path.join(home, 'export.json');
  let job = null;
  let ctl = null;
  let going = null;

  const folder = () => {
    let last = null;
    try {
      last = JSON.parse(fs.readFileSync(saved, 'utf8')).folder;
    } catch {
      // nothing was exported yet
    }
    const usual = path.join(os.homedir(), platform === 'darwin' ? 'Movies' : 'Videos');
    return [last, usual].find((d) => typeof d === 'string' && isFolder(d)) ?? os.homedir();
  };
  const state = () => ({ job, folder: folder(), browse: platform === 'darwin' });
  const put = (next) => {
    job = next;
    hooks.emit('export', state());
  };

  const render = async (film, to, name) => {
    const { signal } = ctl;
    const run = tools.run ?? runner(signal, root);
    // not out/<film>.mp4, which may be a video the person or an agent made
    const raw = path.join('out', `.export-${film}.mp4`);
    const full = path.join(root, raw);
    try {
      await (tools.ffmpeg ?? needFfmpeg)(run);
      const r = await run(process.execPath, [MASTER, '--film', film, '--out', raw]);
      if (signal.aborted) return put({ ...job, status: 'stopped' });
      if (!r.ok || !fs.existsSync(full)) throw new Error(r.out || 'The film could not be rendered.');
      put({ ...job, status: 'done', file: place(full, to, name) });
    } catch (e) {
      put(signal.aborted ? { ...job, status: 'stopped' } : { ...job, status: 'failed', error: e.message });
    } finally {
      fs.rmSync(full, { force: true });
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
      writeJson(saved, { folder: to });
      ctl = new AbortController();
      going = Promise.resolve().then(() => render(film, to, name)).finally(() => {
        going = null;
        hooks.ended();
      });
      put({ status: 'running', film, file: null, error: null, at: Date.now() });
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
