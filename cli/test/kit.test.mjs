// The kit's guard: what its download and write scripts may touch.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browsersFor, estimate, evenlySpaced, movingRuns, partsOf } from '../../skills/launchxd/kit/scripts/master.mjs';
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
test('as many browsers draw as the computer has room for', () => {
  const GB = 2 ** 30;
  const at = (speed, cores, gb, scale) => browsersFor(speed, { cores, memory: gb * GB, scale });
  assert.equal(at('fastest', 8, 8), 1);
  assert.equal(at('auto', 8, 16), 2);
  assert.equal(at('auto', 8, 16, 2), 1); // a 4K picture takes more memory
  assert.deepEqual([at('auto', 10, 24), at('fastest', 10, 24)], [2, 2]);
  assert.deepEqual([at('auto', 16, 64), at('fastest', 16, 64)], [2, 4]);
  assert.equal(at('fastest', 64, 512), 4);
  assert.equal(at('auto', 1, 64), 1);
  assert.equal(at('cool', 16, 64), 1);
});
test('the parts hold every picture once, and a picture is never cut in two', () => {
  for (const [total, browsers, each] of [[840, 2, 1], [841, 4, 1], [1000, 3, 8], [8 * 77, 4, 8], [59, 4, 1], [1, 2, 1]]) {
    const parts = partsOf(total, browsers, each);
    assert.deepEqual(parts.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)), Array.from({ length: total }, (_, i) => i), `${total} in ${browsers}`);
    for (const [a] of parts) assert.equal(a % each, 0, `${a} starts inside a picture`);
  }
  assert.equal(partsOf(840, 4).length, 4);
  assert.equal(partsOf(80, 4).length, 1, 'too short to share');
});
test('a joined video that lost a picture, or has a gap at the join, is not taken', () => {
  const times = Array.from({ length: 120 }, (_, i) => Number((i / 60).toFixed(6)));
  assert.equal(evenlySpaced([...times].reverse(), 120), true); // they are stored out of order
  assert.equal(evenlySpaced(times.slice(1), 120), false);
  assert.equal(evenlySpaced(times.map((t, i) => (i < 60 ? t : t + 1 / 60)), 120), false);
  assert.equal(evenlySpaced(times.map((t, i) => (i === 60 ? times[59] : t)), 120), false);
});
test('the progress of an export never goes back, whatever turns out', () => {
  const PICTURES = 400;
  // nothing moves, three quarters do as assumed, everything does; and a pass that is drawn a second time
  for (const [moving, again] of [[0, false], [300, false], [400, false], [400, true]]) {
    const at = { pictures: 0, moving: null, blur: true, sound: true, prepared: false, drawn: 0, moments: 0, blended: 0, heard: 0 };
    let seconds = 0, was, last;
    const step = (now) => {
      Object.assign(at, now);
      last = estimate(at, (seconds += 0.5), was);
      assert.ok(last.percent >= (was?.percent ?? 0) && last.percent <= 100 + 1e-9, `${was?.percent} to ${last.percent}`);
      was = last;
    };
    step({});
    step({ pictures: PICTURES, prepared: true });
    assert.equal(last.left, null, 'nothing is measured yet');
    assert.equal(last.rough, true);
    if (again) for (let i = 0; i < 300; i += 20) step({ drawn: i });
    for (let i = 0; i <= PICTURES; i += 20) step({ drawn: i });
    assert.ok(last.percent < 60, 'the blur is most of the work');
    step({ moving });
    assert.equal(last.rough, false);
    for (let i = 0; i <= moving * 8; i += 100) step({ moments: i });
    if (moving) for (let i = 0; i <= PICTURES; i += 50) step({ blended: i });
    step({ heard: 1 });
    assert.ok(last.percent > 90 && last.left <= seconds / 10, `${last.percent} %, ${last.left} s left`);
  }
});
/** A film project whose Remotion is this script. It is told which command it runs, and what it runs in counts the calls. */
function fakeFilm(name, script) {
  const film = path.join(dir, name);
  const cli = path.join(film, 'node_modules', '@remotion', 'cli');
  fs.mkdirSync(cli, { recursive: true });
  fs.writeFileSync(path.join(cli, 'package.json'), '{}');
  fs.writeFileSync(path.join(cli, 'remotion-cli.js'), `const fs = require('node:fs'); const [cmd, ...args] = process.argv.slice(2); const frames = args.find((a) => a.startsWith('--frames='))?.slice(9);\n${script}`);
  return film;
}
/** Says the computer is a large one, so that several browsers are used on any. */
const large = pathToFileURL(path.join(dir, 'large.mjs')).href;
fs.writeFileSync(path.join(dir, 'large.mjs'), "import os from 'node:os'; import { syncBuiltinESMExports } from 'node:module'; os.availableParallelism = () => 16; os.totalmem = () => 64 * 2 ** 30; syncBuiltinESMExports();");
const onLarge = (...a) => ['--import', large, path.join(kit, 'master.mjs'), ...a];
const plainEnv = { ...process.env };
delete plainEnv.LAUNCHXD_CONCURRENCY;
const COMPOSITIONS = "if (cmd === 'compositions') return console.log('Master    60      1920x1080      480 (8.00 sec)');";

test('the master refuses a speed it does not know', () => {
  const master = (...a) => spawnSync(process.execPath, [path.join(kit, 'master.mjs'), ...a], { cwd: dir, encoding: 'utf8' }).stderr;
  for (const v of ['slow', '4', 'constructor']) assert.match(master('--speed', v), /--speed is one of auto, fastest, cool/, v);
  for (const v of ['auto', 'fastest', 'cool']) assert.match(master('--speed', v), /Remotion is not installed/, v);
});
test('a part that fails ends the others, the pass is drawn once more in one browser, and its error is told', () => {
  const film = fakeFilm('failing', `${COMPOSITIONS}
    if (cmd === 'bundle') return;
    fs.appendFileSync('calls', (frames ?? 'all') + ' ' + args.find((a) => a.startsWith('--concurrency=')) + '\\n');
    if (frames && !frames.startsWith('0-')) return fs.writeFileSync('pid-' + process.pid, ''), setTimeout(() => {}, 60_000);
    const running = fs.readdirSync('.').filter((f) => { try { return f.startsWith('pid-') && process.kill(Number(f.slice(4)), 0); } catch { return false; } });
    if (!frames) fs.writeFileSync('beside', String(running.length));
    // the first part fails once the others have begun
    const wait = setInterval(() => {
      if (fs.readFileSync('calls', 'utf8').trim().split('\\n').length < 4) return;
      clearInterval(wait);
      console.log('Rendered 3/480, time remaining: 9s');
      console.error(frames ? 'the first try' : 'the film is broken');
      process.exit(1);
    }, 20);`);
  const calls = () => fs.readFileSync(path.join(film, 'calls'), 'utf8').trim().split('\n').sort();
  const r = spawnSync(process.execPath, onLarge('--speed', 'fastest', '--progress'), { cwd: film, encoding: 'utf8', env: plainEnv, timeout: 30_000 });
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stderr, /the film is broken/);
  assert.deepEqual(calls(), ['0-119', '120-239', '240-359', '360-479', 'all'].map((f) => `${f} --concurrency=2`));
  assert.equal(fs.readFileSync(path.join(film, 'beside'), 'utf8'), '0', 'parts still ran beside the second try');
  const lines = r.stdout.trim().split('\n');
  for (const l of lines) assert.match(l, /^@progress \{"step":"(prepare|draw)","percent":\d+,"left":(\d+|null),"rough":true\}$/);
  assert.deepEqual(fs.readdirSync(path.join(film, 'out')), []);
  // tabs asked for by number are tabs of one browser; and without --progress nothing is printed
  fs.writeFileSync(path.join(film, 'calls'), '-\n-\n-\n');
  const one = spawnSync(process.execPath, onLarge('--speed', 'fastest'), { cwd: film, encoding: 'utf8', env: { ...plainEnv, LAUNCHXD_CONCURRENCY: '5' }, timeout: 30_000 });
  assert.deepEqual([one.status, one.stdout], [1, '']);
  assert.deepEqual(calls(), ['-', '-', '-', 'all --concurrency=5']);
});
test('a master stopped with several browsers drawing ends them all and leaves nothing', { skip: process.platform === 'win32' }, async () => {
  // as Remotion does, each part takes a moment to end, and could still write then. A SIGTERM must not reach it: Remotion
  // answers that one with a new browser, which nothing ends
  const film = fakeFilm('parts', `${COMPOSITIONS}
    if (cmd === 'bundle') return;
    process.on('SIGTERM', () => fs.writeFileSync('sigterm', ''));
    process.on('SIGINT', () => setTimeout(() => { try { fs.writeFileSync(args[2], ''); } catch {} process.exit(0); }, 200));
    fs.writeFileSync('part-' + process.pid, '');
    setTimeout(() => {}, 60_000);`);
  const begun = () => fs.readdirSync(film).filter((f) => f.startsWith('part-'));
  const runs = (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  for (const group of [false, true]) {
    const child = spawn(process.execPath, onLarge('--speed', 'fastest'), { cwd: film, detached: true, stdio: 'ignore', env: plainEnv });
    const ended = new Promise((r) => child.on('exit', r));
    while (begun().length < 4) await new Promise((r) => setTimeout(r, 20));
    process.kill(group ? -child.pid : child.pid, 'SIGTERM');
    assert.equal(await ended, 143);
    assert.equal(fs.existsSync(path.join(film, 'sigterm')), false, 'a part was sent SIGTERM');
    for (const f of begun()) {
      assert.equal(runs(Number(f.slice(5))), false, `${f} still runs`);
      fs.rmSync(path.join(film, f));
    }
    assert.deepEqual(fs.readdirSync(path.join(film, 'out')), []);
  }
});
