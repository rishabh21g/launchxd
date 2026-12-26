import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { connect, eventReader } from '../src/editor.mjs';
import { menuTemplate, press } from '../src/menu.mjs';
import { serveScreens } from '../src/screens.mjs';
import { listAccounts, withAccount } from '../src/setup.mjs';
import { createStore } from '../src/store.mjs';

const tmp = (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-desktop-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('films opened are kept newest first, once each, and only while they are there', (t) => {
  const dir = tmp(t);
  const file = `${dir}/a/app.json`;
  const store = createStore(file);
  for (let i = 0; i < 12; i++) fs.mkdirSync(`${dir}/f${i}`);
  for (let i = 0; i < 12; i++) store.opened(`${dir}/f${i}`);
  store.opened(`${dir}/f5`);
  fs.rmdirSync(`${dir}/f11`);
  const names = createStore(file).recent().map((f) => path.basename(f));
  assert.deepEqual(names, ['f5', 'f10', 'f9', 'f8', 'f7', 'f6', 'f4', 'f3', 'f2']);
});

test('a damaged file is a fresh start', (t) => {
  const dir = tmp(t);
  for (const bad of ['{', '[]', 'null', '{"recent":"x","bounds":{"x":"1"},"account":5}']) {
    fs.writeFileSync(`${dir}/app.json`, bad);
    const s = createStore(`${dir}/app.json`);
    assert.deepEqual([s.recent(), s.bounds, s.account, s.ready], [[], null, null, false]);
  }
});

test('the usual Claude account is chosen by leaving the variable out', () => {
  const env = { A: '1', CLAUDE_CONFIG_DIR: '/shell' };
  assert.deepEqual(withAccount(env, null), env);
  assert.deepEqual(withAccount(env, ''), { A: '1', LAUNCHXD_ACCOUNT: 'plain' });
  assert.deepEqual(withAccount(env, '/mine'), { A: '1', CLAUDE_CONFIG_DIR: '/mine' });
});

test('account folders are found by name, and files are not accounts', (t) => {
  const dir = tmp(t);
  for (const d of ['.claude', '.claude-work', '.claudex', 'claude-x']) fs.mkdirSync(`${dir}/${d}`);
  fs.writeFileSync(`${dir}/.claude-file`, '');
  fs.symlinkSync(`${dir}/gone`, `${dir}/.claude-gone`);
  assert.deepEqual(listAccounts(dir), [`${dir}/.claude-work`]);
});

test('events are read whole, however they are cut', () => {
  const got = [];
  const read = eventReader((n, d) => got.push([n, d]));
  for (const c of ': still here\n\nevent: hello\ndata: {"a":"é"}\n\nevent: x\ndata: 1\n\neven') read(c);
  assert.deepEqual(got, [['hello', { a: 'é' }], ['x', 1]]);
});

test('the editor is asked with its cookie; one that hangs does not hold up quitting', async (t) => {
  let answer = { busy: 'An edit is running. Wait for it, or stop it first.' };
  const s = http.createServer((q, r) => {
    if (q.headers.cookie !== `launchxd_${s.address().port}=abc`) return r.writeHead(403).end('{}');
    if (q.url === '/api/events') return r.write('event: hello\ndata: {"mode":"start"}\n\n');
    if (answer) r.end(JSON.stringify(answer));
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  t.after(() => (s.closeAllConnections(), s.close()));
  const e = connect(`http://127.0.0.1:${s.address().port}/?token=abc`, () => {});
  t.after(e.close);
  assert.deepEqual(await e.first, { mode: 'start' });
  assert.equal(await e.busy(), 'An edit is running.');
  answer = { busy: null };
  assert.equal(await e.busy(), null);
  answer = null;
  const from = Date.now();
  assert.equal(await e.busy(100), null);
  assert.ok(Date.now() - from < 1000);
});

test('the app’s screens come from their folder only', async (t) => {
  const dir = tmp(t);
  fs.mkdirSync(`${dir}/dist`);
  fs.writeFileSync(`${dir}/dist/index.html`, 'home');
  fs.writeFileSync(`${dir}/secret.js`, 'no');
  const get = serveScreens(`${dir}/dist`);
  const r = get({ url: 'launchxd://app/' });
  assert.equal(await r.text(), 'home');
  assert.match(r.headers.get('content-security-policy'), /default-src 'none'/);
  for (const u of ['launchxd://app/../secret.js', 'launchxd://app/%2e%2e%2fsecret.js', 'launchxd://other/', 'launchxd://app/none.js']) assert.equal(get({ url: u }).status, 404, u);
});

test('menu items for a film wait for one, and the editor’s keys stay the page’s', () => {
  const ran = [];
  const items = (on) => menuTemplate({ film: on, editor: on, recent: on ? ['/films/one'] : [], go: { run: (c) => ran.push(c), film: (f) => ran.push(f) } }).flatMap((m) => m.submenu ?? []);
  const by = (on, label) => items(on).find((i) => i.label === label);
  assert.equal(by(false, 'Export…').enabled, false);
  assert.equal(by(true, 'Export…').enabled, true);
  // a Mac takes a key that a menu shows from whoever is typing it
  for (const i of items(true)) if (i.accelerator) assert.match(i.accelerator, /Cmd\+/, i.label);
  by(true, 'Export…').click();
  by(true, 'Open Recent').submenu[0].click();
  assert.deepEqual(ran, [press('e'), '/films/one']);
});

test('undo goes to the text being typed, or to the film', async () => {
  const ran = [];
  const undo = (film) => menuTemplate({ film, editor: true, recent: [], go: { run: () => ran.push('film') } })[2].submenu[0].click;
  const win = (typing) => ({ webContents: { undo: () => ran.push('text'), executeJavaScript: async () => typing } });
  await undo(true)(null, win(false), {});
  await undo(true)(null, win(true), {});
  await undo(true)(null, win(false), { triggeredByAccelerator: true }); // the page had the key and left it
  await undo(false)(null, win(false), {});
  assert.deepEqual(ran, ['film', 'text', 'text', 'text']);
});
