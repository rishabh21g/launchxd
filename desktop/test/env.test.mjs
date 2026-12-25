import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildEnv, joinPaths, parseEnv, readShell } from '../src/env.mjs';

const tmp = (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-desktop-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const script = (dir, name, body) => {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
};

test('what start-up files print is not taken for the environment', () => {
  const m = '__launchxd_env__';
  assert.deepEqual(parseEnv(`Welcome\nFOO=no\n${m}PATH=/a:/b\0TWO=line 1\nline 2=x\0SHLVL=3\0${m}bye`), { PATH: '/a:/b', TWO: 'line 1\nline 2=x' });
  assert.equal(parseEnv('Welcome'), null);
  assert.equal(parseEnv(`${m}PATH=/a\0`), null, 'half an answer is none');
});

test('the shell is asked as a login shell that is interactive', async (t) => {
  const dir = tmp(t);
  const shell = script(dir, 'sh', `[ "$1" = -ilc ] || exit 1\necho noise\nFROM_RC=yes; export FROM_RC\neval "$2"`);
  assert.equal((await readShell({ shell })).FROM_RC, 'yes');
});

test('a shell that hangs is given up on, and ended with what it started', async (t) => {
  const dir = tmp(t);
  const shell = script(dir, 'sh', `sleep 60 & echo $! > ${dir}/pid; wait`);
  const from = Date.now();
  assert.equal(await readShell({ shell, wait: 1500 }), null);
  assert.ok(Date.now() - from < 10_000);
  const pid = Number(fs.readFileSync(`${dir}/pid`, 'utf8'));
  const alive = () => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  // a killed process is still listed until the system has collected it
  for (let i = 0; i < 60 && alive(); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(!alive());
});

test('something a start-up file leaves running does not hold up the answer', async (t) => {
  const dir = tmp(t);
  const shell = script(dir, 'sh', `sleep 5 &\neval "$2"`);
  const from = Date.now();
  assert.ok((await readShell({ shell })).PATH);
  assert.ok(Date.now() - from < 3000);
});

test('a missing shell is no answer, and the usual places are still searched', async () => {
  assert.equal(await readShell({ shell: '/no/such/shell' }), null);
  assert.ok(buildEnv({ shell: null, own: { PATH: '/usr/bin' } }).PATH.split(':').includes('/bin'));
});

test('folders keep their order, count once, and links to them are followed', (t) => {
  const dir = tmp(t);
  fs.mkdirSync(`${dir}/real`);
  fs.symlinkSync(`${dir}/real`, `${dir}/link`);
  assert.equal(joinPaths(`${dir}/link:/usr/bin`, `relative:${dir}/gone:/usr/bin:${dir}/real:/bin`), `${dir}/real:/usr/bin:/bin`);
});

test('what the app was started with wins, except for the PATH, which is joined', () => {
  const env = buildEnv({ shell: { PATH: '/usr/bin', KEY: 'shell', ONLY: 'shell' }, own: { PATH: '/bin', KEY: 'own' } });
  assert.equal(env.KEY, 'own');
  assert.equal(env.ONLY, 'shell');
  assert.ok(env.PATH.startsWith('/usr/bin:/bin'));
});
