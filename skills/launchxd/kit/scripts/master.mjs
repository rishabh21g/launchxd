#!/usr/bin/env node
// master.mjs: the finished video. `frames.mjs final` and the editor's Export both run this, so both give the same file.
//
//   node scripts/master.mjs [--film main] [--out out/main.mp4] [--range 0-199] [--muted] [--fast]
//                          [--scale 2] [--fps 120 | --own-fps] [--quality small|high|best]
//                          [--speed auto|fastest|cool] [--progress]
//                          [--also 1080x1920:out/tall.mp4 ...] [--frame 1080x1920 [--focus 0.5]]
//
// Smooth motion: 60 pictures a second from a 30 fps film, drawn and not guessed (see master.tsx), and a camera's shutter
// blur on every picture where something moves: 8 moments of it averaged. --fast leaves the blur out. So does a film that
// edits a person's own video (it has a cut.ts): a camera blurred that already.
// --scale 2 draws a 1080p film in 4K: type and shapes stay sharp. --own-fps keeps the film's own frame rate.
// --fps 120 aims higher than 60. The film's frames are divided evenly, so the rate is the largest whole multiple of its own
// that is not over the aim: 24 and 30 give 120, 25 gives 100 (and 50 for 60). It is never under the film's own.
// --speed says how much of the computer to use, never how good the video is: auto draws in two browsers at once where there
// is room, fastest in up to four, cool in one. --progress prints how far the export is, for a program to read.
// --also makes one more video in another shape from the same pictures: the whole film over a blurred copy of itself. It can
// be given several times; without --out only those are made. --frame lays the film out in another frame instead, which only
// a person's own video is made for: it fills the frame, and --focus (0 to 1) says which part of it stays in.
// Uses only Node and FFmpeg beside the film's own Remotion, so the editor can run its copy on a film with an older kit.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SAMPLES = 8;
/**
 * Grey levels (0-255) one part of the picture (120 px wide) has to change by before it is worth blurring: what one strong
 * edge gives when it travels 2 px. Slower than that, the blur is under a pixel and cannot be seen. It holds at any frame
 * rate: the shutter is open for half a picture's time, so the blur is half of what moves between two pictures at 120 too.
 */
const MOVES = 3;
/** How closely the file keeps to the picture (lower is closer, and larger), and the pictures it is made from. */
const QUALITY = { small: { crf: 21, jpeg: 90 }, high: { crf: 14, jpeg: 95 }, best: { crf: 8, jpeg: 100 } };

const fail = (text) => {
  throw new Error(text);
};

/** Every program that is running now, and the promise that ends this one once it was told to stop. */
const live = new Set();
let stopping = null;
/** How long a program may take to end by itself. Less than the editor gives this one, 5 seconds. */
const GRACE = 3500;

function start(bin, a, stdio) {
  if (stopping) fail('stopped');
  // in a group of its own, so that what stops this program reaches it only through signal()
  const child = spawn(bin, a, { stdio, windowsHide: true, detached: process.platform !== 'win32' });
  live.add(child);
  child.on('close', () => live.delete(child));
  child.ended = new Promise((resolve, reject) => child.on('error', reject).on('close', resolve));
  child.ended.catch(() => {}); // whoever waits for it is told
  return child;
}
/** SIGINT asks Remotion to end. At a SIGTERM it opens a new browser for the one it closed, and leaves that one running. */
function signal(child, name) {
  if (!child.pid) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-child.pid, name);
  } catch {
    // it has ended already
  }
}
/** Ends programs and waits until they have: Remotion closes its browser first. */
async function end(children) {
  const running = [...children].filter((c) => live.has(c));
  running.forEach((c) => signal(c, 'SIGINT'));
  const last = setTimeout(() => running.forEach((c) => live.has(c) && signal(c, 'SIGKILL')), GRACE);
  await Promise.allSettled(running.map((c) => c.ended));
  clearTimeout(last);
}
/** Runs a program to its end and gives what it printed. `line` takes the lines of its output it wants by returning true. */
async function run(bin, a, { line, group } = {}) {
  const child = start(bin, a, ['ignore', 'pipe', 'pipe']);
  group?.push(child);
  let out = '', err = '', rest = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
  child.stdout.setEncoding('utf8').on('data', (d) => {
    if (!line) return (out += d);
    const lines = (rest + d).split('\n');
    rest = lines.pop();
    for (const l of lines) if (!line(l)) out += `${l}\n`;
  });
  const code = await child.ended;
  if (code !== 0) fail(err.trim() || (out + rest).trim() || `${path.basename(bin)} ended with ${code ?? child.signalCode}`);
  return { out: out + rest, err };
}
const probe = (file, entries) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', `stream=${entries}`, '-of', 'json', file], { encoding: 'utf8' });
const streamOf = (file) => JSON.parse(probe(file, 'width,height,r_frame_rate,start_time,duration').stdout || '{}').streams?.[0] ?? fail(`cannot read ${file}`);

const cores = () => os.availableParallelism?.() ?? os.cpus().length;
const SPEEDS = ['auto', 'fastest', 'cool'];
/**
 * How many browsers draw at once. More tabs in one browser hardly help: they share one graphics process. A browser of two
 * tabs keeps about four cores busy and takes 2 to 3 GB at the film's own size.
 */
export function browsersFor(speed, { cores: c = cores(), memory = os.totalmem(), scale = 1 } = {}) {
  if (speed === 'cool') return 1;
  const room = Math.min(Math.floor(c / 4), Math.floor(memory / 2 ** 30 / 3 / (2 * scale)));
  return Math.max(1, Math.min(room, speed === 'auto' ? 2 : 4));
}

/** Fewer pictures than this are drawn before a second browser has paid for its start. */
const LEAST = 60;
/** Pictures 0 to total-1 as up to `browsers` runs [first, last], one after another, each starting on a multiple of `each`. */
export function partsOf(total, browsers, each = 1) {
  const n = Math.max(1, Math.min(browsers, Math.floor(total / LEAST)));
  const edge = (i) => (i === n ? total : Math.round((i * total) / n / each) * each);
  return Array.from({ length: n }, (_, i) => [edge(i), edge(i + 1) - 1]);
}

/** Whether pictures shown at these times are `count` in number and follow each other at one pace. */
export function evenlySpaced(times, count) {
  if (times.length !== count) return false;
  const t = [...times].sort((a, b) => a - b);
  const step = (t.at(-1) - t[0]) / (count - 1);
  return t.every((v, i) => i === 0 || Math.abs(v - t[i - 1] - step) < step / 10);
}

/** What each piece of work takes, in the time of drawing one picture (measured on a 14 s film at 1080p). */
const COST = { prepare: 100, blend: 0.4, sound: 0.4, join: 0.05, shape: 0.6 };
/**
 * How far an export is. `at` counts what is known and done: `pictures` in the video, `moving` of them (null until that is
 * known: three quarters are assumed, as a wait that turns out shorter is the better surprise), `blur` and `sound` wanted or not, and the work so far: `prepared`, `drawn`, `moments`, `blended`,
 * `heard` (0 to 1), `shaped` of the `shapes` that are encoded once more. `seconds` is how long the work after the preparation has taken. `before` is the last answer: only what is
 * left of the percent is shared out over what is left of the work, so new knowledge or a second try never takes it back.
 */
export function estimate(at, seconds = 0, before = { percent: 0, done: 0 }) {
  const rough = at.blur && at.moving === null;
  const { pictures } = at;
  if (!pictures) return { ...before, left: null, rough };
  const moving = at.blur ? (at.moving ?? pictures * 0.75) : 0;
  const all = pictures + moving * SAMPLES + (moving ? pictures * COST.blend : 0) + (at.sound ? pictures * COST.sound : 0) + pictures * COST.join + (at.shapes ?? 0) * pictures * COST.shape;
  const made = at.drawn + at.moments + at.blended * COST.blend + at.heard * pictures * COST.sound + (at.shaped ?? 0) * COST.shape;
  const total = all + COST.prepare;
  const done = Math.min(total, made + (at.prepared ? COST.prepare : 0));
  const step = Math.max(0, done - before.done);
  const percent = total > before.done ? before.percent + ((100 - before.percent) * step) / (total - before.done) : before.percent;
  // the first pictures are slow, and say nothing about the rest
  const left = made >= 10 && seconds >= 1 ? Math.round((Math.max(0, all - made) * seconds) / made) : null;
  return { percent, done, left, rough };
}

/** Tells `tell` how far the export is: at every new step, and about once a second between them. */
function reporter(tell, at) {
  let state, step, told = 0, begun = 0;
  const show = (next = step) => {
    const now = Date.now();
    if (!begun && at.drawn) begun = now;
    if (!tell || (next === step && now - told < 1000)) return;
    step = next;
    told = now;
    state = estimate(at, begun ? (now - begun) / 1000 : 0, state);
    tell({ step, percent: Math.min(99, Math.floor(state.percent)), left: state.left, rough: state.rough });
  };
  return { show, finish: () => tell?.({ step: 'join', percent: 100, left: 0, rough: false }) };
}

/** Remotion's own flags, from the same settings frames.mjs reads. */
export function remotionFlags(env = process.env) {
  return [
    ...(env.LAUNCHXD_GL ? [`--gl=${env.LAUNCHXD_GL}`] : []),
    `--concurrency=${env.LAUNCHXD_CONCURRENCY || Math.min(2, cores())}`,
    ...(env.LAUNCHXD_BROWSER ? [`--browser-executable=${env.LAUNCHXD_BROWSER}`] : []),
    ...(/^\d+$/.test(env.LAUNCHXD_TIMEOUT ?? '') ? [`--timeout=${env.LAUNCHXD_TIMEOUT}`] : []),
    '--log=info', // it counts its pictures there
  ];
}

/** Which pictures move, as runs [first, last]. `changes[i]` is how much picture i differs from the one before it. */
export function movingRuns(changes, limit = MOVES) {
  const runs = [];
  for (let i = 0; i < changes.length; i++) {
    // the shutter opens on this picture and closes before the next: movement on either side shows in it
    if (!(changes[i] > limit || changes[i + 1] > limit)) continue;
    const run = runs.at(-1);
    if (run && run[1] === i - 1) run[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}

/** Every picture of a video as raw bytes. */
async function* pictures(file, filter, format, size) {
  const child = start('ffmpeg', ['-v', 'error', '-i', file, '-an', '-vf', filter, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', format, '-'], ['ignore', 'pipe', 'inherit']);
  let picture = Buffer.allocUnsafe(size);
  let filled = 0;
  for await (const chunk of child.stdout) {
    for (let i = 0; i < chunk.length; ) {
      const n = chunk.copy(picture, filled, i);
      i += n;
      filled += n;
      if (filled < size) continue;
      yield picture;
      picture = Buffer.allocUnsafe(size);
      filled = 0;
    }
  }
  if ((await child.ended) !== 0 || filled) fail(`cannot decode ${file}`);
}

/** The largest change of any of 16x9 parts of the picture, picture by picture. */
export async function changesIn(file) {
  const W = 160, H = 90, cells = 16 * 9, inCell = (W * H) / cells;
  const out = [];
  let before = null;
  for await (const p of pictures(file, `scale=${W}:${H}:flags=area,format=gray`, 'gray', W * H)) {
    const sums = new Float64Array(cells);
    if (before) for (let i = 0; i < p.length; i++) sums[Math.floor(i / W / 10) * 16 + Math.floor((i % W) / 10)] += Math.abs(p[i] - before[i]);
    out.push(Math.max(...sums) / inCell);
    before = p;
  }
  return out;
}

/** `plain` with the pictures in `runs` replaced by the averages of the moments in `moments`. */
async function blend(plain, moments, runs, out, crf, count) {
  const { width, height, r_frame_rate: rate } = streamOf(plain);
  const size = (width * height * 3) / 2;
  const enc = start('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${width}x${height}`, '-r', rate, ...COLOUR, '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', ...COLOUR, out], ['pipe', 'ignore', 'inherit']);
  enc.stdin.on('error', () => {}); // its exit code says why
  const blurred = pictures(moments, `tmix=frames=${SAMPLES},select='eq(mod(n,${SAMPLES}),${SAMPLES - 1})'`, 'yuv420p', size);
  let i = 0, r = 0;
  for await (const p of pictures(plain, 'null', 'yuv420p', size)) {
    while (runs[r] && i > runs[r][1]) r++;
    const moving = runs[r] && i >= runs[r][0];
    const picture = moving ? ((await blurred.next()).value ?? fail('the blurred pictures ended early')) : p;
    if (!enc.stdin.write(picture)) await Promise.race([new Promise((ok) => enc.stdin.once('drain', ok)), enc.ended]);
    if (enc.exitCode !== null) break;
    count(++i);
  }
  enc.stdin.end();
  if ((await enc.ended) !== 0) fail('the video could not be encoded');
}

const COLOUR = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
/**
 * `video` encoded once more. With a `size` of another shape the whole picture is kept, in the middle of a soft and slightly
 * darker copy of itself that fills the frame. The copy is blurred small: it is quicker, and cannot be told apart.
 */
export async function reshape(video, out, { size, crf = 14, count = () => {} } = {}) {
  let filter = 'null';
  if (size) {
    const { width: W, height: H } = size;
    const [w, h] = [W, H].map((n) => Math.max(2, Math.round(n / 16) * 2));
    const back = `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=area,crop=${w}:${h},gblur=sigma=${(Math.min(w, h) * 0.05).toFixed(2)}:steps=3,lutyuv=y='16+(val-16)*0.82',scale=${W}:${H}:flags=bicubic,setsar=1`;
    filter = `split[a][b];[b]${back}[back];[a]scale=${W}:${H}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,setsar=1[film];[back][film]overlay=(W-w)/2:(H-h)/2`;
  }
  const line = (l) => {
    const n = /^frame=\s*(\d+)/.exec(l);
    if (n) count(Number(n[1]));
    return /^\w+=/.test(l);
  };
  await run('ffmpeg', ['-v', 'error', '-y', '-progress', 'pipe:1', '-i', video, '-an', '-filter_complex', `[0:v]${filter},format=yuv420p[v]`, '-map', '[v]', '-fps_mode', 'passthrough', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), ...COLOUR, '-video_track_timescale', '90000', out], { line });
  return out;
}

/** Picture from `video`, sound from `audioSrc` laid on the picture's own start time, loudness -16 LUFS / -1.5 dBTP. */
export async function loudMux(video, audioSrc, out) {
  const s = streamOf(video);
  // an encoder delay or edit list shifts the first picture from 0
  const off = parseFloat(s.start_time) || 0;
  const a = off > 0.0005 ? ['-itsoffset', off.toFixed(4), '-i', audioSrc] : ['-i', audioSrc];
  // Pass 1: measure the mix. Pass 2: ONE static gain to -16 LUFS (the quiet opener stays quiet, the dynamics stay), then
  // an oversampled true-peak limiter with headroom for the AAC encode (which overshoots sharp transients).
  const m = await run('ffmpeg', ['-hide_banner', '-nostats', '-i', audioSrc, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const I = parseFloat((m.err.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0] ?? '-16');
  const gain = Number.isFinite(I) ? Math.max(-20, Math.min(20, -16 - I)) : 0;
  const af = `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.74:attack=1:release=60:level=false,aresample=48000,apad`;
  // sound that ends early is filled up with silence, or -shortest would drop the pictures after it
  // the sound is cut to the picture's length: joining parts with sound never lengthens the film (AAC priming and
  // -shortest alone leave up to a tenth of a second of sound past the last frame)
  const vd = parseFloat(s.duration);
  const len = Number.isFinite(vd) && vd > 0 ? ['-t', vd.toFixed(4)] : [];
  await run('ffmpeg', ['-v', 'error', '-y', '-i', video, ...a, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '256k', '-shortest', ...len, '-movflags', '+faststart', out]);
}

/** The cut of a film that edits a person's own video, or null for any other film. */
const cutFile = (film) => {
  const file = path.join('src', 'films', film, 'cut.ts');
  return fs.existsSync(file) ? file : null;
};

/** Where the cut's segments meet, in seconds from the film's frame `first`. */
export async function joinSeconds(file, require, first = 0) {
  const { outputFiles } = require('esbuild').buildSync({
    stdin: { contents: `export { CUT, SOURCE } from './${file.split(path.sep).join('/')}'; export * from './src/kit/footage-time';`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, format: 'esm', write: false, logLevel: 'silent',
  });
  const { CUT, SOURCE, filmFps, placeCut } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
  const fps = filmFps(SOURCE.fps);
  return placeCut(CUT, fps).slice(1).map((s) => (s.start - first) / fps);
}

/**
 * Takes the clicks out of 16-bit sound at its joins. A cut lands anywhere in a wave, and the jump is heard as a click. The
 * jump is shared out over `ms` on both sides instead, so the wave runs through it; music under the join is not dipped.
 * (Remotion sets a volume once a picture, which is too coarse for a fade this short.) Changes the file in place.
 */
export function smoothJoins(wav, seconds, ms = 4) {
  const fd = fs.openSync(wav, 'r+');
  try {
    const head = Buffer.alloc(4096);
    fs.readSync(fd, head, 0, head.length, 0);
    const chunk = (id) => {
      for (let i = 12; i + 8 <= head.length; i += 8 + head.readUInt32LE(i + 4) + (head.readUInt32LE(i + 4) % 2)) if (head.toString('latin1', i, i + 4) === id) return i + 8;
      return fail(`cannot read ${wav}`);
    };
    const fmt = chunk('fmt '), data = chunk('data');
    const channels = head.readUInt16LE(fmt + 2), rate = head.readUInt32LE(fmt + 4);
    if (head.readUInt16LE(fmt + 14) !== 16) fail(`${wav} is not 16-bit`);
    const reach = Math.round((ms / 1000) * rate);
    const EDGE = 2; // samples round the join that belong to neither side: the parts are placed to the nearest one
    const frame = channels * 2, total = Math.floor((fs.fstatSync(fd).size - data) / frame);
    for (const s of seconds) {
      const join = Math.round(s * rate);
      const first = join - EDGE - reach, count = 2 * (EDGE + reach);
      if (first < 0 || first + count > total) continue;
      const buf = Buffer.alloc(count * frame);
      fs.readSync(fd, buf, 0, buf.length, data + first * frame);
      for (let c = 0; c < channels; c++) {
        const at = (i) => (i * channels + c) * 2;
        const a = buf.readInt16LE(at(reach - 1)), b = buf.readInt16LE(at(reach + 2 * EDGE));
        const put = (i, v) => buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v))), at(i));
        const half = (b - a) / 2;
        for (let k = 0; k < reach; k++) {
          const w = (1 + Math.cos((Math.PI * k) / reach)) / 2;
          put(reach - 1 - k, buf.readInt16LE(at(reach - 1 - k)) + half * w);
          put(reach + 2 * EDGE + k, buf.readInt16LE(at(reach + 2 * EDGE + k)) - half * w);
        }
        for (let k = 0; k < 2 * EDGE; k++) put(reach + k, a + half);
      }
      fs.writeSync(fd, buf, 0, buf.length, data + first * frame);
    }
  } finally {
    fs.closeSync(fd);
  }
}

/** Renders a film of the project in this folder to `out`. `range` is in the film's own frames, "0-199". */
export async function renderMaster({ film = 'main', also = [], frame, focus = 0.5, out = also.length ? null : `out/${film}.mp4`, range, muted = false, fast = false, scale = 1, fps = 60, ownFps = false, quality = 'high', speed = 'auto', progress }) {
  if (!(scale >= 1 && scale <= 4)) fail('--scale needs a number from 1 to 4');
  if (!(fps >= 1 && fps <= 120)) fail('--fps needs a number from 1 to 120');
  if (!(focus >= 0 && focus <= 1)) fail('--focus needs a number from 0 to 1');
  const { crf, jpeg } = QUALITY[quality] ?? fail(`--quality is one of ${Object.keys(QUALITY).join(', ')}`);
  if (!SPEEDS.includes(speed)) fail(`--speed is one of ${SPEEDS.join(', ')}`);
  const m = range === undefined ? null : (/^(\d+)-(\d+)$/.exec(range) ?? fail('--range needs the first and last frame, such as 0-199'));
  const cut = cutFile(film);
  if (cut) fast = true; // the shutter pass would blur a real picture twice, and every picture of it moves
  const require = createRequire(path.join(process.cwd(), 'package.json'));
  let cli;
  try {
    cli = path.join(path.dirname(require.resolve('@remotion/cli/package.json')), 'remotion-cli.js');
  } catch {
    fail('Remotion is not installed here: run npm install in the film project first.');
  }
  fs.mkdirSync('out', { recursive: true });
  for (const o of [...(out ? [out] : []), ...also.map((a) => a.out)]) fs.mkdirSync(path.dirname(path.resolve(o)), { recursive: true });
  const work = path.join('out', `.master-${process.pid}`);
  const entry = `${work}.tsx`; // beside src/, as scripts/ is: its import of ../src/films holds
  const tidy = () => {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(entry, { force: true });
  };
  process.once('exit', () => {
    live.forEach((c) => signal(c, 'SIGINT'));
    tidy();
  });
  // stopped from outside, alone or with its group: what it started ends first, so nothing is written after the cleaning
  for (const [name, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) process.on(name, () => (stopping ??= end(live).then(() => process.exit(code))));
  fs.mkdirSync(work);
  fs.copyFileSync(fileURLToPath(new URL('./master.tsx', import.meta.url)), entry);
  const file = (name) => path.join(work, name);
  const remotion = (a, options) => run(process.execPath, [cli, ...a], options);
  const flags = remotionFlags();
  // tabs asked for by number are tabs of one browser, whatever the speed
  const browsers = process.env.LAUNCHXD_CONCURRENCY ? 1 : browsersFor(speed, { scale });
  const at = { pictures: 0, moving: null, blur: !fast, sound: !muted, prepared: false, drawn: 0, moments: 0, blended: 0, heard: 0, shapes: also.length && also.length + (out ? 1 : 0), shaped: 0 };
  const { show, finish } = reporter(progress, at);
  /** Reads Remotion's count of the pictures it has drawn. */
  const counting = (each) => (l) => {
    const c = /^Rendered (\d+)\/(\d+)/.exec(l);
    if (c) each(Number(c[1]), Number(c[2]));
    return Boolean(c);
  };
  const base = { film, own: ownFps, aim: fps, ...(frame ? { frame, focus } : {}), ...(m ? { range: [Number(m[1]), Number(m[2])] } : {}) };
  const props = (name, extra) => {
    fs.writeFileSync(file(name), JSON.stringify({ ...base, ...extra }));
    return `--props=${file(name)}`;
  };
  try {
    show('prepare');
    const bundle = file('bundle');
    await remotion(['bundle', entry, `--out-dir=${bundle}`, '--log=error']);
    /** Draws `total` pictures (null: as many as there are) into work/name.mp4, in several browsers where there is room. */
    const picture = async (name, q, p, total, each, tell) => {
      const draw = (to, options, more = []) => remotion(['render', bundle, 'Master', to, '--muted', `--scale=${scale}`, '--codec=h264', `--crf=${q}`, `--jpeg-quality=${jpeg}`, p, ...more, ...flags], options);
      const to = file(`${name}.mp4`);
      const parts = total ? partsOf(total, browsers, each) : [];
      if (parts.length > 1) {
        const group = [];
        const drawn = parts.map(() => 0);
        const names = parts.map((_, i) => `${name}-${i}.mp4`);
        // alone, Remotion keeps up to half of the free memory for the frames of a person's video: here they share it
        const cache = `--offthreadvideo-cache-size-in-bytes=${Math.floor(os.totalmem() / 8 / parts.length)}`;
        try {
          await Promise.all(parts.map(([a, b], i) => draw(file(names[i]), { group, line: counting((n) => tell((drawn[i] = n) && drawn.reduce((x, y) => x + y), total)) }, [`--frames=${a}-${b}`, cache])));
          fs.writeFileSync(file(`${name}.txt`), names.map((n) => `file '${n}'\n`).join(''));
          // every part starts on a whole picture and is made with the same settings, so they join as they are
          await run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-i', file(`${name}.txt`), '-c', 'copy', '-video_track_timescale', '90000', to]);
          const { out: times } = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', to]);
          if (!evenlySpaced(times.split('\n').map(parseFloat).filter(Number.isFinite), total)) fail('the parts did not join into one video');
          return to;
        } catch (e) {
          await end(group);
          if (stopping) throw e;
          console.error('Drawing in several browsers at once did not work here. Trying again in one.');
        } finally {
          for (const n of names) fs.rmSync(file(n), { force: true });
        }
      }
      await draw(to, { line: counting(tell) });
      return to;
    };
    const plain = props('plain.json');
    if (browsers > 1) {
      // how many pictures there are to share out; not found, one browser draws them all
      const { out: list } = await remotion(['compositions', bundle, plain, ...flags]).catch(() => ({ out: '' }));
      at.pictures = Number(/^Master\s+[\d.]+\s+\d+x\d+\s+(\d+)\b/m.exec(list)?.[1] ?? 0);
    }
    at.prepared = true;
    show('draw');
    // what is encoded again starts from a cleaner copy
    const clean = Math.min(8, crf);
    let silent = await picture('plain', fast && !also.length ? crf : clean, plain, at.pictures, 1, (n, total) => {
      Object.assign(at, { drawn: n, pictures: total });
      show();
    });
    const runs = fast ? [] : movingRuns(await changesIn(silent));
    at.moving = runs.reduce((n, [a, b]) => n + b - a + 1, 0);
    if (runs.length) {
      show('blur');
      const moments = await picture('moments', 8, props('moments.json', { runs, samples: SAMPLES }), at.moving * SAMPLES, SAMPLES, (n) => {
        at.moments = n;
        show();
      });
      await blend(silent, moments, runs, file('blended.mp4'), also.length ? clean : crf, (n) => {
        at.blended = n;
        show();
      });
      silent = file('blended.mp4');
    }
    let outs = [{ video: silent, out }];
    if (also.length) {
      show('shape');
      const jobs = [...(out ? [{ out }] : []), ...also];
      outs = [];
      for (const [i, { out: to, size }] of jobs.entries()) {
        // a film drawn larger has larger shapes too
        const large = size && { width: Math.round((size.width * scale) / 2) * 2, height: Math.round((size.height * scale) / 2) * 2 };
        const video = await reshape(silent, file(`shape-${i}.mp4`), { size: large, crf, count: (n) => ((at.shaped = i * at.pictures + Math.min(n, at.pictures)), show()) });
        outs.push({ video, out: to });
      }
    }
    if (muted) {
      show('join');
      for (const o of outs) await run('ffmpeg', ['-v', 'error', '-y', '-i', o.video, '-c', 'copy', '-movflags', '+faststart', o.out]);
    } else {
      show('sound');
      const line = counting((n, total) => {
        at.heard = n / total;
        show();
      });
      await remotion(['render', bundle, 'Sound', file('sound.wav'), '--codec=wav', '--scale=0.1', ...(range ? [`--frames=${range}`] : []), props('sound.json'), ...flags], { line });
      if (cut) {
        const from = m ? Number(m[1]) : 0;
        try {
          smoothJoins(file('sound.wav'), await joinSeconds(cut, require, from));
        } catch (e) {
          console.error(`the joins of the sound are left as they are: ${e.message.split('\n')[0]}`);
        }
      }
      show('join');
      for (const o of outs) await loudMux(o.video, file('sound.wav'), o.out);
    }
  } finally {
    await stopping; // it ends this program, with the right code and no error to read
    tidy();
  }
  finish();
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  const size = (text) => {
    const [, width, height] = /^(\d+)x(\d+)$/.exec(text ?? '') ?? fail('a size is written as 1080x1920');
    return { width: Number(width), height: Number(height) };
  };
  try {
    const also = args.flatMap((a, i) => {
      if (a !== '--also') return [];
      const [, wanted, to] = /^(\d+x\d+):(.+)$/.exec(args[i + 1] ?? '') ?? fail('--also needs a size and a file, such as 1080x1920:out/tall.mp4');
      return [{ size: size(wanted), out: to }];
    });
    await renderMaster({ also, frame: args.includes('--frame') ? size(opt('frame')) : undefined, focus: Number(opt('focus') ?? 0.5), film: opt('film'), out: opt('out'), range: opt('range'), muted: args.includes('--muted'), fast: args.includes('--fast'), scale: Number(opt('scale') ?? 1), fps: Number(opt('fps') ?? 60), ownFps: args.includes('--own-fps'), quality: opt('quality'), speed: opt('speed'), progress: args.includes('--progress') ? (p) => console.log(`@progress ${JSON.stringify(p)}`) : undefined });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
