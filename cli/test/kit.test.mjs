// The kit's guard: what its download and write scripts may touch.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { movingRuns } from '../../skills/launchxd/kit/scripts/master.mjs';
import { fetchPublic, isInside, isPublic, plainName } from '../../skills/launchxd/kit/scripts/safe.mjs';

const kit = fileURLToPath(new URL('../../skills/launchxd/kit/scripts/', import.meta.url));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('only addresses on the public internet are fetched', async () => {
  for (const a of ['8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8', '64:ff9b::a29f:8ce5', '64:ff9b::8.8.8.8']) assert.equal(isPublic(a), true, a);
  for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', '64:ff9b::a9fe:a9fe', '64:ff9b::1', '64:ff9b::192.168.1.1', 'nonsense']) assert.equal(isPublic(a), false, a);
  let hits = 0;
  const server = http.createServer((_, res) => (hits++, res.end('secret')));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  for (const u of [`http://127.0.0.1:${port}/`, `http://localhost:${port}/`, `http://2130706433:${port}/`, `http://[::ffff:127.0.0.1]:${port}/`]) await assert.rejects(fetchPublic(u), /public internet/, u);
  await assert.rejects(fetchPublic('file:///etc/passwd'), /web links/);
  assert.equal(hits, 0);
  server.close();
});
test('a redirect to a private address is refused', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } });
  try {
    await assert.rejects(fetchPublic('http://8.8.8.8/'), /public internet/);
  } finally {
    globalThis.fetch = real;
  }
});
test('a name names a file in its folder and nothing else', () => {
  assert.equal(plainName('your-breath_2'), 'your-breath_2');
  for (const n of ['../x', 'a/b', '', '.env', 'a b', '-x', 'a\\b']) assert.throws(() => plainName(n), /letters/, n);
});
test('inside means inside, links followed', () => {
  const film = path.join(dir, 'film');
  fs.mkdirSync(film);
  fs.symlinkSync(dir, path.join(film, 'up'));
  assert.equal(isInside(film, path.join(film, 'out/new/x.png')), true);
  for (const p of ['../x', path.join(dir, 'film-2/x'), path.join(film, 'up/x')]) assert.equal(isInside(film, path.resolve(film, p)), false, p);
});
test('in the editor, every script refuses paths outside the film', () => {
  const film = path.join(dir, 'film2');
  fs.mkdirSync(film);
  const run = (script, args, env = {}) => spawnSync(process.execPath, [path.join(kit, script), ...args], { cwd: film, encoding: 'utf8', env: { ...process.env, ...env } });
  for (const script of ['sfx.mjs', 'assets.mjs', 'logos.mjs', 'frames.mjs']) {
    for (const p of ['../../x.png', '--out=../x.png', path.join(dir, 'x.png'), '~/.zshrc']) assert.match(run(script, ['sheet', '--out', p], { LAUNCHXD_FILM: film }).stderr, /outside this film/, `${script} ${p}`);
  }
  assert.doesNotMatch(run('sfx.mjs', ['roles'], { LAUNCHXD_FILM: film }).stderr, /outside/);
  assert.match(run('sfx.mjs', ['music', 'https://example.com/a.mp3', '--as', '../../../x', '--page', 'p', '--licence', 'cc0']).stderr, /letters/);
});
test('the master blurs every picture that moves, and only those', () => {
  // picture 3 differs from 2, so the shutter sees movement on both; a still stretch is left alone
  assert.deepEqual(movingRuns([0, 0, 0, 9, 0, 0, 0, 5, 5, 0]), [[2, 3], [6, 8]]);
  assert.deepEqual(movingRuns([0, 0.5, 0.2]), []);
});
test('the master takes a frame rate it can aim for, and refuses any other', () => {
  // there is no film here: a rate that is taken gets as far as looking for Remotion
  const master = (...a) => spawnSync(process.execPath, [path.join(kit, 'master.mjs'), ...a], { cwd: dir, encoding: 'utf8' }).stderr;
  for (const a of [[], ['--fps', '120'], ['--fps', '60']]) assert.match(master(...a), /Remotion is not installed/, a.join(' '));
  for (const v of ['0', '-60', '240', 'fast', '--muted']) assert.match(master('--fps', v), /--fps needs a number from 1 to 120/, v);
});
test('a master that is stopped leaves nothing of its work behind', { skip: process.platform === 'win32' }, async () => {
  const film = path.join(dir, 'stopped');
  const cli = path.join(film, 'node_modules', '@remotion', 'cli');
  fs.mkdirSync(cli, { recursive: true });
  fs.writeFileSync(path.join(cli, 'package.json'), '{}');
  fs.writeFileSync(path.join(cli, 'remotion-cli.js'), "require('node:fs').writeFileSync('rendering', ''); setTimeout(() => {}, 60_000);");
  // in a group of its own and stopped as one, as the editor does it (proc.mjs)
  const child = spawn(process.execPath, [path.join(kit, 'master.mjs')], { cwd: film, detached: true, stdio: 'ignore' });
  const ended = new Promise((r) => child.on('exit', r));
  while (!fs.existsSync(path.join(film, 'rendering'))) await new Promise((r) => setTimeout(r, 20));
  assert.equal(fs.readdirSync(path.join(film, 'out')).length, 2);
  process.kill(-child.pid, 'SIGTERM');
  await ended;
  assert.deepEqual(fs.readdirSync(path.join(film, 'out')), []);
});
