// What the cutting timeline draws of a video: its loudness and its small pictures, on clips made here with FFmpeg.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { mayShow } from '../editor/board.mjs';
import { runner } from '../editor/proc.mjs';
import { readStrip, savedStrip } from '../editor/strip.mjs';

const made = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const ffmpeg = (...args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 26 });
  assert.equal(r.status, 0, String(r.stderr));
  return r.stdout;
};
const none = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'FFmpeg is not installed';

test('the page may read the pictures and the loudness, and nothing else new in the footage folder', () => {
  const yes = ['footage/strip-1.jpg', 'footage/strip-12.jpg', 'footage/wave.bin', 'footage/sheet-1.jpg'];
  const no = ['footage/strip.json', 'footage/strip-1.png', 'footage/strip-.jpg', 'footage/.strip/strip-1.jpg', 'footage/wave.bin.mp4', 'footage/voice.bin', 'footage/original.mp4', 'x/footage/wave.bin', 'out/wave.bin'];
  assert.deepEqual([yes.filter((f) => !mayShow(f)), no.filter(mayShow)], [[], []]);
});

describe('the timeline of a video', { skip: none }, () => {
  /** A project with this clip in it; the % is there because FFmpeg reads one in a file name as a pattern. */
  const project = (...args) => {
    const root = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-'))), '100%d');
    made.push(path.dirname(root));
    fs.mkdirSync(path.join(root, 'public/footage'), { recursive: true });
    fs.mkdirSync(path.join(root, 'footage'));
    const clip = path.join(root, 'public/footage/clip.mp4');
    ffmpeg(...args, '-pix_fmt', 'yuv420p', clip);
    return { root, clip };
  };
  const read = (root, signal = new AbortController().signal) => readStrip({ root, signal, run: runner(signal, root) });
  const left = (root) => fs.readdirSync(path.join(root, 'footage')).sort();
  const wave = (root) => fs.readFileSync(path.join(root, 'footage/wave.bin'));
  const picture = (seconds, more = '') => ['-f', 'lavfi', '-i', `color=gray:s=128x72:r=30:d=${seconds}${more}`];
  const h264 = ['-c:v', 'libx264', '-g', '30', '-sc_threshold', '0'];
  /** Each second has its own grey, 20 of them and then again; gives back which one each picture shows. */
  const GREYS = "geq=lum='16+10*mod(floor(T+0.001),20)':cb=128:cr=128";
  const shown = (root, strip) =>
    strip.files.flatMap((n) => {
      const [w, h] = strip.cell;
      const px = ffmpeg('-i', path.join(root, 'footage', n), '-f', 'rawvideo', '-pix_fmt', 'gray', '-');
      assert.equal(px.length, w * strip.cols * h * strip.rows);
      return Array.from({ length: strip.cols * strip.rows }, (_, i) => px[(Math.floor(i / strip.cols) * h + h / 2) * w * strip.cols + (i % strip.cols) * w + w / 2] / (2550 / 219));
    }).slice(0, strip.count);
  const apart = (a, b) => Math.min((((a - b) % 20) + 20) % 20, (((b - a) % 20) + 20) % 20);

  test('a soft tone and then silence are in the right places, and it is as long as the picture', async () => {
    const { root } = project(...picture(5), '-f', 'lavfi', '-i', "sine=440:d=4,volume='if(lt(t,1.5),0.05,0)':eval=frame", ...h264, '-c:a', 'aac');
    const strip = await read(root);
    const w = wave(root);
    assert.deepEqual([strip.sound, strip.rate, w.length], [true, 50, 250]);
    assert.ok(w.subarray(3, 72).every((v) => v > 180), `tone: ${w.subarray(0, 80).join()}`);
    assert.ok(w.subarray(80).every((v) => v < 5), `silence: ${w.subarray(70).join()}`);
    assert.deepEqual(left(root), ['strip-1.jpg', 'strip.json', 'wave.bin']);
  });
  test('sound that starts after the picture keeps its time', async () => {
    const { root } = project(...picture(3), '-itsoffset', '1', '-f', 'lavfi', '-i', 'sine=440:d=1', ...h264, '-c:a', 'aac');
    await read(root);
    const w = wave(root);
    const loud = [...w.keys()].filter((i) => w[i] > 100);
    assert.ok(Math.abs(loud[0] - 50) <= 2 && Math.abs(loud.at(-1) - 100) <= 3 && w.length === 150, `${loud[0]} to ${loud.at(-1)} of ${w.length}`);
  });
  test('without sound there are only pictures, and the last seconds have theirs', async () => {
    // keyframes at 0, 1.03, 2.07 and so on: they are never quite on the second
    const { root } = project(...picture(6.9, `,${GREYS}`), ...h264, '-g', '31');
    const strip = await read(root);
    assert.deepEqual({ ...strip, clip: '' }, { version: 2, rate: 50, sound: false, every: 1, cols: 10, rows: 10, cell: [170, 96], count: 7, files: ['strip-1.jpg'], clip: '' });
    const at = shown(root, strip);
    assert.ok(at.every((g, i) => apart(g, i) < 0.5), at.join());
    assert.deepEqual(left(root), ['strip-1.jpg', 'strip.json']);
  });
  test('a long video has a picture every few seconds, each of its own second', async () => {
    const { root } = project('-f', 'lavfi', '-i', `color=gray:s=64x36:r=5:d=1300,${GREYS}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-g', '5');
    const strip = await read(root);
    assert.deepEqual([strip.every, strip.count, strip.files.length], [3, 434, 5]);
    const at = shown(root, strip);
    const wrong = at.map((g, i) => [i * 3, g]).filter(([t, g]) => apart(g, t) > 0.5);
    assert.deepEqual(wrong, []);
  });
  test('it is made once, and again when the video is another one or a file is gone', async () => {
    const { root, clip } = project(...picture(2), ...h264);
    assert.equal(savedStrip(root), null);
    const first = await read(root);
    const never = () => assert.fail('it was read again');
    assert.deepEqual(await readStrip({ root, run: never }), first);
    ffmpeg(...picture(4), ...h264, '-pix_fmt', 'yuv420p', clip);
    fs.writeFileSync(path.join(root, 'footage/strip-9.jpg'), 'of the old one');
    assert.equal(savedStrip(root), null);
    assert.equal((await read(root)).count, 4);
    assert.deepEqual(left(root), ['strip-1.jpg', 'strip.json']);
    fs.rmSync(path.join(root, 'footage/strip-1.jpg'));
    assert.equal(savedStrip(root), null);
  });
  test('stopped or not readable, it says so and leaves nothing behind', async () => {
    const { root, clip } = project(...picture(2), ...h264);
    const ctl = new AbortController();
    const run = runner(ctl.signal, root);
    const stopping = (cmd, args) => {
      const r = run(cmd, args);
      if (cmd === 'ffmpeg') {
        assert.deepEqual(left(root), ['.strip']);
        ctl.abort();
      }
      return r;
    };
    await assert.rejects(readStrip({ root, signal: ctl.signal, run: stopping }), { name: 'AbortError' });
    assert.deepEqual(left(root), []);
    const real = runner(null, root);
    await assert.rejects(readStrip({ root, run: (cmd, args) => (cmd === 'ffmpeg' ? { ok: false, out: 'broken' } : real(cmd, args)) }), /could not be drawn[\s\S]*broken/);
    assert.deepEqual(left(root), []);
    fs.writeFileSync(clip, 'not a video');
    await assert.rejects(read(root), /no video in this project that can be read/);
    fs.rmSync(clip);
    await assert.rejects(read(root), /no video in this project that can be read/);
  });
});
