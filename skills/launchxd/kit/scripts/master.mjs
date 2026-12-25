#!/usr/bin/env node
// master.mjs: the finished video. `frames.mjs final` and the editor's Export both run this, so both give the same file.
//
//   node scripts/master.mjs [--film main] [--out out/main.mp4] [--range 0-199] [--muted] [--fast]
//                          [--scale 2] [--fps 120 | --own-fps] [--quality small|high|best]
//
// Smooth motion: 60 pictures a second from a 30 fps film, drawn and not guessed (see master.tsx), and a camera's shutter
// blur on every picture where something moves: 8 moments of it averaged. --fast leaves the blur out. So does a film that
// edits a person's own video (it has a cut.ts): a camera blurred that already.
// --scale 2 draws a 1080p film in 4K: type and shapes stay sharp. --own-fps keeps the film's own frame rate.
// --fps 120 aims higher than 60. The film's frames are divided evenly, so the rate is the largest whole multiple of its own
// that is not over the aim: 24 and 30 give 120, 25 gives 100 (and 50 for 60). It is never under the film's own.
// Uses only Node and FFmpeg beside the film's own Remotion, so the editor can run its copy on a film with an older kit.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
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
const run = (bin, a) => {
  const r = spawnSync(bin, a, { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
const probe = (file, entries) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', `stream=${entries}`, '-of', 'json', file], { encoding: 'utf8' });
const streamOf = (file) => JSON.parse(probe(file, 'width,height,r_frame_rate,start_time,duration').stdout || '{}').streams?.[0] ?? fail(`cannot read ${file}`);

/** Remotion's own flags, from the same settings frames.mjs reads. */
export function remotionFlags(env = process.env) {
  return [
    ...(env.LAUNCHXD_GL ? [`--gl=${env.LAUNCHXD_GL}`] : []),
    `--concurrency=${env.LAUNCHXD_CONCURRENCY || 2}`,
    ...(env.LAUNCHXD_BROWSER ? [`--browser-executable=${env.LAUNCHXD_BROWSER}`] : []),
    ...(/^\d+$/.test(env.LAUNCHXD_TIMEOUT ?? '') ? [`--timeout=${env.LAUNCHXD_TIMEOUT}`] : []),
    '--log=error',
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
  const child = spawn('ffmpeg', ['-v', 'error', '-i', file, '-an', '-vf', filter, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', format, '-'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const ended = new Promise((resolve, reject) => child.on('error', reject).on('close', resolve));
  ended.catch(() => {});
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
  if ((await ended) !== 0 || filled) fail(`cannot decode ${file}`);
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
async function blend(plain, moments, runs, out, crf) {
  const { width, height, r_frame_rate: rate } = streamOf(plain);
  const size = (width * height * 3) / 2;
  const colour = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
  const enc = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${width}x${height}`, '-r', rate, ...colour, '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p', ...colour, out], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const ended = new Promise((resolve, reject) => enc.on('error', reject).on('close', resolve));
  enc.stdin.on('error', () => {}); // its exit code says why
  const blurred = pictures(moments, `tmix=frames=${SAMPLES},select='eq(mod(n,${SAMPLES}),${SAMPLES - 1})'`, 'yuv420p', size);
  let i = 0, r = 0;
  for await (const p of pictures(plain, 'null', 'yuv420p', size)) {
    while (runs[r] && i > runs[r][1]) r++;
    const moving = runs[r] && i >= runs[r][0];
    const picture = moving ? ((await blurred.next()).value ?? fail('the blurred pictures ended early')) : p;
    if (!enc.stdin.write(picture)) await Promise.race([new Promise((ok) => enc.stdin.once('drain', ok)), ended]);
    if (enc.exitCode !== null) break;
    i++;
  }
  enc.stdin.end();
  if ((await ended) !== 0) fail('the video could not be encoded');
}

/** Picture from `video`, sound from `audioSrc` laid on the picture's own start time, loudness -16 LUFS / -1.5 dBTP. */
export function loudMux(video, audioSrc, out) {
  const s = streamOf(video);
  // an encoder delay or edit list shifts the first picture from 0
  const off = parseFloat(s.start_time) || 0;
  const a = off > 0.0005 ? ['-itsoffset', off.toFixed(4), '-i', audioSrc] : ['-i', audioSrc];
  // Pass 1: measure the mix. Pass 2: ONE static gain to -16 LUFS (the quiet opener stays quiet, the dynamics stay), then
  // an oversampled true-peak limiter with headroom for the AAC encode (which overshoots sharp transients).
  const m = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', audioSrc, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const I = parseFloat(((m.stderr || '').match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop()?.match(/-?[\d.]+/)?.[0] ?? '-16');
  const gain = Number.isFinite(I) ? Math.max(-20, Math.min(20, -16 - I)) : 0;
  const af = `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=0.74:attack=1:release=60:level=false,aresample=48000`;
  // the sound is cut to the picture's length: joining parts with sound never lengthens the film (AAC priming and
  // -shortest alone leave up to a tenth of a second of sound past the last frame)
  const vd = parseFloat(s.duration);
  const len = Number.isFinite(vd) && vd > 0 ? ['-t', vd.toFixed(4)] : [];
  run('ffmpeg', ['-v', 'error', '-y', '-i', video, ...a, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '256k', '-shortest', ...len, '-movflags', '+faststart', out]);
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
export async function renderMaster({ film = 'main', out = `out/${film}.mp4`, range, muted = false, fast = false, scale = 1, fps = 60, ownFps = false, quality = 'high' }) {
  if (!(scale >= 1 && scale <= 4)) fail('--scale needs a number from 1 to 4');
  if (!(fps >= 1 && fps <= 120)) fail('--fps needs a number from 1 to 120');
  const { crf, jpeg } = QUALITY[quality] ?? fail(`--quality is one of ${Object.keys(QUALITY).join(', ')}`);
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
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const work = path.join('out', `.master-${process.pid}`);
  const entry = `${work}.tsx`; // beside src/, as scripts/ is: its import of ../src/films holds
  const clean = () => {
    fs.rmSync(work, { recursive: true, force: true });
    fs.rmSync(entry, { force: true });
  };
  process.once('exit', clean);
  // stopped from outside, it ends without an 'exit' of its own
  for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) process.once(signal, () => process.exit(code));
  fs.mkdirSync(work);
  fs.copyFileSync(fileURLToPath(new URL('./master.tsx', import.meta.url)), entry);
  const file = (name) => path.join(work, name);
  const remotion = (a) => run(process.execPath, [cli, ...a]);
  const flags = remotionFlags();
  const base = { film, own: ownFps, aim: fps, ...(m ? { range: [Number(m[1]), Number(m[2])] } : {}) };
  const props = (name, extra) => {
    fs.writeFileSync(file(name), JSON.stringify({ ...base, ...extra }));
    return `--props=${file(name)}`;
  };
  try {
    const bundle = file('bundle');
    remotion(['bundle', entry, `--out-dir=${bundle}`, '--log=error']);
    const picture = (to, q, p) => remotion(['render', bundle, 'Master', to, '--muted', `--scale=${scale}`, '--codec=h264', `--crf=${q}`, `--jpeg-quality=${jpeg}`, p, ...flags]);
    let silent = file('plain.mp4');
    // what is encoded again starts from a cleaner copy
    picture(silent, fast ? crf : Math.min(8, crf), props('plain.json'));
    const runs = fast ? [] : movingRuns(await changesIn(silent));
    if (runs.length) {
      const moments = file('moments.mp4');
      picture(moments, 8, props('moments.json', { runs, samples: SAMPLES }));
      await blend(silent, moments, runs, file('blended.mp4'), crf);
      silent = file('blended.mp4');
    }
    if (muted) run('ffmpeg', ['-v', 'error', '-y', '-i', silent, '-c', 'copy', '-movflags', '+faststart', out]);
    else {
      remotion(['render', bundle, 'Sound', file('sound.wav'), '--codec=wav', '--scale=0.1', ...(range ? [`--frames=${range}`] : []), props('sound.json'), ...flags]);
      if (cut) {
        const from = m ? Number(m[1]) : 0;
        try {
          smoothJoins(file('sound.wav'), await joinSeconds(cut, require, from));
        } catch (e) {
          console.error(`the joins of the sound are left as they are: ${e.message.split('\n')[0]}`);
        }
      }
      loudMux(silent, file('sound.wav'), out);
    }
  } finally {
    clean();
  }
  return out;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : undefined);
  try {
    await renderMaster({ film: opt('film'), out: opt('out'), range: opt('range'), muted: args.includes('--muted'), fast: args.includes('--fast'), scale: Number(opt('scale') ?? 1), fps: Number(opt('fps') ?? 60), ownFps: args.includes('--own-fps'), quality: opt('quality') });
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
