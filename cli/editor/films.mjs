// The films the start screen offers: what each is called, a picture of it, and the video that picture is from.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CLIP, probe } from './footage.mjs';
import { loadMake } from './make.mjs';
import { inside } from './project.mjs';

const WIDE = 640; // pixels: a card is about 280 wide, on a screen of twice the density
const AT_ONCE = 2;

/** A folder made from nothing but a link is named after all of it, so the link says more. */
export function titleOf(dir, name) {
  if (!/(^|[\\/])https?-/.test(name)) return name;
  let link = null;
  try {
    link = /https?:\/\/[^\s?#]+/.exec(loadMake(dir)?.prompt ?? '')?.[0] ?? null;
  } catch {
    // a film without a readable record keeps its folder's name
  }
  return link ? link.replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '') : name;
}

/** The newest whole video of a film: its preview or final, else the person's own clip. Null when it has none yet. */
export function videoOf(dir) {
  const found = [];
  const add = (rel) => {
    const file = inside(dir, rel); // a link out of the film's folder is not followed
    if (file && fs.statSync(file).isFile() && fs.statSync(file).size) found.push({ file, at: fs.statSync(file).mtimeMs });
  };
  try {
    // agents leave parts and tries in out/ too: p1.mp4, fix.mp4
    for (const n of fs.readdirSync(path.join(dir, 'out'))) if (/^main\.mp4$|^[\w-]+-preview\.mp4$/.test(n)) add(path.join('out', n));
  } catch {
    // nothing was rendered yet
  }
  if (!found.length && fs.existsSync(path.join(dir, CLIP))) add(CLIP);
  return found.sort((a, b) => b.at - a.at)[0]?.file ?? null;
}

/** Pictures of films, drawn once for each version of a film's video and kept in the person's own folder. */
export function createPictures({ home, run }) {
  const folder = path.join(home, 'pictures');
  const drawing = new Map();
  const queue = [];
  let busy = 0;
  const turn = async (work) => {
    if (busy >= AT_ONCE) await new Promise((go) => queue.push(go));
    else busy++;
    try {
      return await work();
    } finally {
      if (queue.length) queue.shift()();
      else busy--;
    }
  };
  const draw = async (video, own, to) => {
    const p = await probe(run, video);
    if (!p) return null;
    fs.mkdirSync(folder, { recursive: true });
    const half = path.join(folder, `.${path.basename(to)}`);
    // films open on an empty ground: a third in there is something to see, and of a second there the most usual picture is taken
    const r = await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-ss', (p.seconds * 0.35).toFixed(2), '-i', video, '-map', `0:${p.video.index}`, '-vf', `thumbnail=24,scale=${WIDE}:-2`, '-frames:v', '1', '-q:v', '3', half]);
    if (!r.ok || !fs.existsSync(half)) return fs.rmSync(half, { force: true }), null;
    for (const n of fs.readdirSync(folder)) if (n.startsWith(own)) fs.rmSync(path.join(folder, n));
    fs.renameSync(half, to);
    return to;
  };
  /** The picture of a film as a file, or null when it has none. */
  return async (dir) => {
    const video = videoOf(dir);
    if (!video) return null;
    const { mtimeMs, size } = fs.statSync(video);
    const own = createHash('sha1').update(dir).digest('hex').slice(0, 16);
    const to = path.join(folder, `${own}-${createHash('sha1').update(`${video} ${mtimeMs} ${size}`).digest('hex').slice(0, 12)}.jpg`);
    if (fs.existsSync(to)) return to;
    if (!drawing.has(to)) drawing.set(to, turn(() => draw(video, own, to)).finally(() => drawing.delete(to)));
    return drawing.get(to);
  };
}
