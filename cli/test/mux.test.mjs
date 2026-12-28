import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loudMux, reshape } from '../../skills/launchxd/kit/scripts/master.mjs';

const none = (spawnSync('ffmpeg', ['-version']).error || spawnSync('ffprobe', ['-version']).error) && 'FFmpeg is not installed';
const ffmpeg = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]);
const read = (file, stream, entry) => Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', stream, '-show_entries', `stream=${entry}`, '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim());

for (const [name, seconds] of [['shorter', 2.5], ['longer', 5]]) {
  test(`sound ${name} than the picture leaves every picture in the export`, { skip: none }, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-mux-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const [video, sound, out] = ['v.mp4', 'a.wav', 'o.mp4'].map((f) => path.join(dir, f));
    ffmpeg('-f', 'lavfi', '-i', 'testsrc=s=160x90:r=30:d=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video);
    ffmpeg('-f', 'lavfi', '-i', `sine=440:d=${seconds}`, '-ar', '48000', sound);
    await loudMux(video, sound, out);
    assert.equal(read(out, 'v:0', 'nb_frames'), 120);
    assert.ok(Math.abs(read(out, 'a:0', 'duration') - 4) < 0.05);
  });
}

test('another shape keeps every picture, whole and in the middle, over a softer and darker copy', { skip: none }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-shape-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const [video, out] = ['v.mp4', 'o.mp4'].map((f) => path.join(dir, f));
  // the left and right edges are white, the rest is grey: a crop would lose them
  ffmpeg('-f', 'lavfi', '-i', 'color=gray:s=320x180:r=60:d=1,drawbox=w=16:h=180:c=white:t=fill,drawbox=x=304:w=16:h=180:c=white:t=fill', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video);
  let counted = 0;
  await reshape(video, out, { size: { width: 180, height: 320 }, count: (n) => (counted = n) });
  assert.deepEqual([read(out, 'v:0', 'width'), read(out, 'v:0', 'height'), read(out, 'v:0', 'nb_frames'), counted], [180, 320, 60, 60]);
  const p = execFileSync('ffmpeg', ['-v', 'error', '-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  const at = (x, y) => p[y * 180 + x];
  assert.ok(at(3, 160) > 230 && at(176, 160) > 230, 'the edges of the film are there');
  assert.ok(Math.abs(at(90, 160) - 126) < 8, `the film keeps its colour: ${at(90, 160)}`);
  assert.ok(at(90, 20) < at(90, 160) - 10 && at(90, 20) > 60, `the backdrop is a darker copy: ${at(90, 20)}`);
});
