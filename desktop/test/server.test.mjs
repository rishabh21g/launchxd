import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { below, startServer } from '../src/server.mjs';

const serve = path.resolve(import.meta.dirname, '../resources/serve.mjs');
/** A stand-in for cli/ whose main() is `body`. */
const cli = (t, body) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-desktop-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(`${dir}/editor`);
  fs.writeFileSync(`${dir}/editor/main.mjs`, `export async function main(args) { ${body} }`);
  return dir;
};
const LISTEN = `const s = (await import('node:http')).createServer().listen(0, '127.0.0.1', () => console.log('LaunchXd editor: http://127.0.0.1:' + s.address().port + '/?token=a-b_1'));`;
const launch = (dir, more = {}) => startServer({ node: process.execPath, serve, cli: dir, cwd: dir, env: process.env, ...more });
const start = async (dir, more) => {
  const s = launch(dir, more);
  return { ...s, url: await s.ready };
};
const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
const gone = async (pid) => {
  for (let i = 0; i < 50 && alive(pid); i++) await new Promise((r) => setTimeout(r, 50));
  return !alive(pid);
};

test('the link is read, the server is told not to open a browser, and stop ends it', async (t) => {
  const dir = cli(t, `console.log('args ' + args.join(' ')); ${LISTEN}`);
  const lines = [];
  const s = await start(dir, { args: ['a film'], onLine: (l) => lines.push(l) });
  assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/\?token=a-b_1$/);
  assert.deepEqual(lines, ['args a film --no-open --port 0']);
  await s.stop();
  assert.ok(await gone(s.pid));
});

test('a server that cannot start says why', async (t) => {
  await assert.rejects(start(cli(t, `console.error('launchxd: no film here'); process.exit(1);`)), /no film here/);
});

test('it can be stopped before it listens', async (t) => {
  const s = launch(cli(t, `console.log('Installing'); setInterval(() => {}, 1000);`));
  const failed = assert.rejects(s.ready);
  await s.stop();
  await failed;
  assert.ok(await gone(s.pid));
});

test('an end nobody asked for is told, and one that was asked for is not', async (t) => {
  const dir = cli(t, `${LISTEN} setTimeout(() => process.exit(3), args[0] === 'die' ? 100 : 1e6);`);
  await new Promise((resolve, reject) => start(dir, { args: ['die'], onExit: resolve }).catch(reject));
  let told = false;
  const s = await start(dir, { onExit: () => (told = true) });
  await s.stop();
  assert.equal(told, false);
});

test('the server ends when the app is gone, even killed', async (t) => {
  const dir = cli(t, LISTEN);
  // a parent that starts the server and is then killed, as a crash would do
  const code = `import { startServer } from ${JSON.stringify(path.resolve(import.meta.dirname, '../src/server.mjs'))}; const s = startServer({ node: process.execPath, serve: ${JSON.stringify(serve)}, cli: ${JSON.stringify(dir)}, env: process.env }); await s.ready; console.log(s.pid);`;
  const parent = spawn(process.execPath, ['--input-type=module', '-e', code]);
  const pid = Number(await new Promise((r) => parent.stdout.once('data', (d) => r(String(d)))));
  assert.ok(alive(pid));
  parent.kill('SIGKILL');
  assert.ok(await gone(pid));
});

test('a server that ignores the request is ended by force, with what it started in a group of its own', async (t) => {
  const dir = cli(t, `const { spawn } = await import('node:child_process'); const c = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' }); (await import('node:fs')).writeFileSync('pid', String(c.pid)); process.on('SIGTERM', () => {}); ${LISTEN}`);
  const s = await start(dir, { grace: 300 });
  await s.stop();
  assert.ok(await gone(s.pid));
  assert.ok(await gone(Number(fs.readFileSync(`${dir}/pid`, 'utf8'))));
});

test('below finds children of children', () => {
  assert.deepEqual(below(1, ' 1 0\n 2 1\n 3 2\n 4 9\n').sort(), [2, 3]);
});
