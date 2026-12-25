// The films on the start screen: what they are called, which video stands for each, and its picture.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { createPictures, titleOf, videoOf } from '../editor/films.mjs';
import { readBrief } from '../editor/make.mjs';
import { runner } from '../editor/proc.mjs';
import { startEditor } from '../editor/server.mjs';

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(base, { recursive: true, force: true }));
let n = 0;
const temp = () => fs.mkdirSync(path.join(base, String(++n)), { recursive: true }) ?? path.join(base, String(n));
const put = (file, text = 'x', at) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  if (at) fs.utimesSync(file, at, at);
};
const film = (cwd, name) => {
  const dir = path.join(cwd, name);
  put(path.join(dir, 'src/films.ts'));
  put(path.join(dir, 'package.json'), '{}');
  return dir;
};
const none = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'FFmpeg is not installed';

describe('films on the start screen', () => {
  test('a folder named after a link is shown as that link, any other by its name', () => {
    const dir = film(temp(), 'https-youtu-be-abc-here-is-film');
    assert.equal(titleOf(dir, path.basename(dir)), path.basename(dir));
    put(path.join(dir, '.launchxd/make.json'), JSON.stringify({ status: 'done', name: 'x', prompt: 'see https://www.youtu.be/fRt?si=secret here' }));
    assert.equal(titleOf(dir, path.basename(dir)), 'youtu.be/fRt');
    assert.equal(titleOf(dir, 'traxy-film'), 'traxy-film');
  });
  test('a new film is not named after a link', () => {
    const name = (prompt) => readBrief({ prompt }, temp()).name;
    assert.equal(name('https://x.com/a/status/1?M=2 make this for traders'), 'make-this-for-traders-film');
    assert.equal(name('https://x.com/a/status/1'), 'film');
  });
  test('its newest whole render stands for it, never a part, and else the clip', () => {
    const dir = film(temp(), 'a');
    assert.equal(videoOf(dir), null);
    put(path.join(dir, 'public/footage/clip.mp4'));
    assert.equal(videoOf(dir), path.join(dir, 'public/footage/clip.mp4'));
    put(path.join(dir, 'out/main.mp4'), 'x', 1000);
    put(path.join(dir, 'out/main-preview.mp4'), 'x', 2000);
    put(path.join(dir, 'out/p1.mp4'), 'x', 3000);
    assert.equal(videoOf(dir), path.join(dir, 'out/main-preview.mp4'));
  });
  test('a render that is a link out of the film is not followed', { skip: process.platform === 'win32' }, () => {
    const dir = film(temp(), 'a');
    const secret = path.join(temp(), 'secret.mp4');
    put(secret);
    fs.mkdirSync(path.join(dir, 'out'));
    fs.symlinkSync(secret, path.join(dir, 'out/main.mp4'));
    assert.equal(videoOf(dir), null);
  });
  test('a picture is drawn once, and again when the video is another', { skip: none }, async () => {
    const home = temp();
    const dir = film(temp(), 'a');
    fs.mkdirSync(path.join(dir, 'out'));
    const render = (color) => spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${color}:s=320x180:d=2`, '-pix_fmt', 'yuv420p', path.join(dir, 'out/main.mp4')]);
    let runs = 0;
    const run = runner(new AbortController().signal, dir);
    const picture = createPictures({ home, run: (...a) => (a[0] === 'ffmpeg' && runs++, run(...a)) });
    render('red');
    const [one, same] = await Promise.all([picture(dir), picture(dir)]);
    assert.ok(fs.statSync(one).size > 0);
    assert.deepEqual([same, await picture(dir), runs], [one, one, 1]);
    render('blue');
    const two = await picture(dir);
    assert.notEqual(two, one);
    assert.deepEqual(fs.readdirSync(path.join(home, 'pictures')), [path.basename(two)]);
  });
  test('only films of this folder can be asked for', async () => {
    const cwd = temp();
    const dir = film(cwd, 'a');
    const other = film(temp(), 'b');
    for (const d of [dir, other]) put(path.join(d, 'out/main.mp4'), 'video');
    const ed = await startEditor({ cwd, home: temp(), agent: { name: 'Claude Code', problem: async () => null } });
    try {
      const get = (p, cookie = ed.cookie) => fetch(`${ed.origin}/api/film/video?path=${encodeURIComponent(p)}`, { headers: { cookie } });
      assert.equal(await (await get(dir)).text(), 'video');
      assert.equal((await get(other)).status, 404);
      assert.equal((await get(path.join(dir, '..', 'a'), '')).status, 403);
    } finally {
      await ed.close();
    }
  });
});
