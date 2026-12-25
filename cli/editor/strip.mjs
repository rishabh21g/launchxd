// What the cutting timeline draws of a person's video: how loud each moment is, and a small picture every second or few.
// Made once from the copy the film plays, in one pass over it, because that copy can be over an hour long.
import fs from 'node:fs';
import path from 'node:path';
import { CLIP, probe } from './footage.mjs';

const RATE = 50; // loudness values for each second
const HZ = 8000; // enough to see speech, and small: an hour is under 60 MB while it is read
const MOST = 600; // pictures in all
const [COLS, ROWS, HIGH] = [10, 10, 96];
const VERSION = 2; // 1 had pictures half as high
const PICTURES = /^strip-\d+\.jpg$/;
const [SAVED, WAVE] = ['strip.json', 'wave.bin'];

/** Tells one copy of the video from another, so what was drawn from an older one is not used. */
const stampOf = (root) => {
  const s = fs.statSync(path.join(root, CLIP), { throwIfNoEntry: false });
  return s ? `${s.mtimeMs}-${s.size}` : null;
};

/** What was made before, when it is whole and still of this video; else null. */
export function savedStrip(root) {
  const dir = path.join(root, 'footage');
  try {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, SAVED), 'utf8'));
    const whole = saved.version === VERSION && saved.clip === stampOf(root) && saved.files.length > 0 && saved.files.every((n) => PICTURES.test(n));
    return whole && [...saved.files, ...(saved.sound ? [WAVE] : [])].every((n) => fs.existsSync(path.join(dir, n))) ? saved : null;
  } catch {
    return null; // not made yet, or not readable
  }
}

/** The loudest sample of each fiftieth of a second, 0 to 255. It is as long as the picture, with zeros where the sound is not. */
function readPeaks(pcm, seconds) {
  const peaks = new Uint16Array(Math.max(1, Math.ceil(seconds * RATE - 0.001)));
  const each = HZ / RATE;
  const input = fs.openSync(pcm, 'r');
  try {
    const buf = Buffer.alloc(1 << 20);
    for (let first = 0; first < peaks.length * each; ) {
      const n = fs.readSync(input, buf, 0, buf.length, first * 2) >> 1;
      if (!n) break;
      for (let i = 0; i < n; i++) {
        const b = Math.floor((first + i) / each);
        const v = Math.abs(buf.readInt16LE(i * 2));
        if (v > peaks[b]) peaks[b] = v; // past the end of the picture there is no bucket, and nothing is kept
      }
      first += n;
    }
  } finally {
    fs.closeSync(input);
  }
  // measured from this clip's own loud moments, so a soft recording can be read and one knock does not flatten the rest
  const heard = peaks.filter((v) => v > 0).sort();
  const loud = Math.max(64, heard[Math.floor(heard.length * 0.995)] ?? 0); // under 64 it is only hiss
  return Uint8Array.from(peaks, (v) => Math.min(255, Math.round((255 * v) / loud)));
}

/**
 * Makes footage/wave.bin, footage/strip-<n>.jpg and footage/strip.json, or gives back the ones there are.
 * `run` starts programs in the project's folder. Call it once at a time for a project: it works in one temporary folder.
 */
export async function readStrip({ root, run, signal }) {
  const saved = savedStrip(root);
  if (saved) return saved;
  signal?.throwIfAborted();
  const clip = stampOf(root); // taken first: a video replaced while it is read is then read again
  const p = clip && (await probe(run, path.join(root, CLIP)));
  signal?.throwIfAborted();
  if (!p?.seconds) throw new Error('The timeline could not be drawn: there is no video in this project that can be read.');

  const dir = path.join(root, 'footage');
  const temp = path.join(dir, '.strip');
  const every = Math.max(1, Math.ceil(p.seconds / MOST));
  const count = Math.max(1, Math.ceil((p.seconds - 0.05) / every));
  const cell = [Math.max(2, 2 * Math.round((HIGH * p.width) / p.height / 2)), HIGH];
  try {
    fs.rmSync(temp, { recursive: true, force: true });
    fs.mkdirSync(temp, { recursive: true });
    // Only keyframes are decoded; there is one at least about every second. They are put on whole seconds first and thinned
    // after: asked for one every few seconds, the fps filter would give the last keyframe of that time, seconds late.
    // The last picture is repeated up to the count, as the last keyframe can be before the last whole second.
    const look = `fps=1:start_time=0:round=near:eof_action=pass,framestep=${every},scale=${cell.join(':')},setsar=1,tpad=stop=-1:stop_mode=clone,trim=end_frame=${count},tile=${COLS}x${ROWS},scale=out_range=pc,format=yuvj420p`;
    // names relative to the project: a % in its path would be read as part of the pattern
    const pictures = ['-map', `0:${p.video.index}`, '-vf', look, '-q:v', '4', 'footage/.strip/strip-%d.jpg'];
    // silence is put in where the sound starts late, so a place in the file is always a time in the video
    const sound = p.audio ? ['-map', `0:${p.audio.index}`, '-af', 'aresample=async=1:first_pts=0', '-ac', '1', '-ar', String(HZ), '-f', 's16le', 'footage/.strip/voice.pcm'] : [];
    const r = await run('ffmpeg', ['-v', 'error', '-nostdin', '-y', '-skip_frame:v', 'nokey', '-i', path.join(root, CLIP), ...pictures, ...sound]);
    signal?.throwIfAborted();
    const files = Array.from({ length: Math.ceil(count / (COLS * ROWS)) }, (_, i) => `strip-${i + 1}.jpg`);
    if (!r.ok || !files.every((n) => fs.existsSync(path.join(temp, n)))) throw new Error(`The timeline of your video could not be drawn.\n\n${r.out}`);
    if (p.audio) fs.writeFileSync(path.join(temp, WAVE), readPeaks(path.join(temp, 'voice.pcm'), p.seconds));

    const strip = { version: VERSION, rate: RATE, sound: Boolean(p.audio), every, cols: COLS, rows: ROWS, cell, count, files, clip };
    fs.writeFileSync(path.join(temp, SAVED), JSON.stringify(strip));
    // the old list goes first and the new one comes last: while there is a list, all it names is there
    fs.rmSync(path.join(dir, SAVED), { force: true });
    for (const n of fs.readdirSync(dir)) if (PICTURES.test(n) || n === WAVE) fs.rmSync(path.join(dir, n));
    for (const n of [...files, ...(p.audio ? [WAVE] : []), SAVED]) fs.renameSync(path.join(temp, n), path.join(dir, n));
    return strip;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
