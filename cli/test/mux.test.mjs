import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loudMux } from '../../skills/launchxd/kit/scripts/master.mjs';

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
