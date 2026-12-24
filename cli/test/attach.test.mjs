// Pictures and references handed over with a change, through the real server with a fake agent and fake Inspire scripts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, test } from 'node:test';
import { isReference } from '../editor/reference.mjs';
import { startEditor } from '../editor/server.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
// as the command starts it: the folder for settings is not given, so everything has to agree on the default
process.env.LAUNCHXD_HOME = temp();
const FILM = 'src/films/main/Film.tsx';
let root;
let ed;
let prompts;
let looked;

beforeEach(async () => {
  const cwd = temp();
  root = path.join(cwd, 'film');
  prompts = [];
  looked = [];
  put(path.join(root, 'package.json'), '{}');
  put(path.join(root, 'src/films.ts'), 'export const FILMS = {};\n');
  put(path.join(root, FILM), 'one\n');
  put(path.join(root, 'public/brand/logo.png'), 'the old one');
  const s = path.join(cwd, 'skills/launchxd-inspire');
  put(path.join(s, 'SKILL.md'), '');
  put(path.join(s, 'scripts/grab.py'), "const fs = require('fs'); if (process.argv[2].includes('novideo')) { console.log('no video'); process.exit(1); } fs.mkdirSync('refs/x-1', { recursive: true }); fs.writeFileSync('refs/x-1/source.json', JSON.stringify(process.argv[2]));");
  put(path.join(s, 'scripts/dna.py'), "const fs = require('fs'); fs.mkdirSync(process.argv[4], { recursive: true }); fs.writeFileSync(process.argv[4] + '/DNA.md', '');");
  const agent = {
    name: 'Fake',
    run: async ({ prompt }) => {
      prompts.push(prompt);
      fs.appendFileSync(path.join(root, FILM), `${prompts.length}\n`);
      return { ok: true, text: 'Done.', sessionId: 's', touched: [path.join(root, FILM)], error: null };
    },
  };
  const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
  const open = async (url) => (looked.push(url), { title: 'A post', text: 'Words', images: [], screens: [] });
  ed = await startEditor({ root, tools, agent, check: async () => [], make: { python: async (home) => (assert.equal(home, process.env.LAUNCHXD_HOME), process.execPath), pages: { open } } });
  const r = await fetch(`${ed.origin}/?token=${ed.token}`, { redirect: 'manual' });
  ed.cookie = r.headers.get('set-cookie').split(';')[0];
});
afterEach(() => ed.close());

const send = async (p, body, type = 'application/json') => {
  const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body) : body });
  return { status: r.status, ...(await r.json()) };
};
const give = async (name, kind) => (await send(`start/upload?${new URLSearchParams({ name, kind })}`, `new ${name}`, 'application/octet-stream')).id;
const ask = (request, more = {}) => send('edits', { request, film: 'main', frame: 0, fps: 30, ...more });
const ready = async (id) => {
  for (let i = 0; i < 300; i++) {
    const log = path.join(root, '.launchxd/edits.jsonl');
    const e = fs.existsSync(log) && fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).findLast((x) => x.id === id);
    if (e && ['ready', 'failed'].includes(e.status)) return e;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail('never ended');
};

test('a picture goes into the film beside what is there, and the agent is told to look at it', async () => {
  const { id } = await ask('Use this logo', { images: [await give('logo.png', 'image')] });
  const e = await ready(id);
  assert.deepEqual([e.status, e.images], ['ready', ['public/brand/logo-2.png']]);
  assert.equal(fs.readFileSync(path.join(root, 'public/brand/logo.png'), 'utf8'), 'the old one');
  assert.equal(fs.readFileSync(path.join(root, e.images[0]), 'utf8'), 'new logo.png');
  assert.match(prompts[0], /public\/brand\/logo-2\.png/);
});
test('a clip is measured, and never put where the film could show it', async () => {
  const e = await ready((await ask('Move like this', { clip: await give('ref.mp4', 'clip') })).id);
  assert.deepEqual([e.status, e.clip, e.study], ['ready', 'refs/upload/ref.mp4', 'study/x-1']);
  assert.match(prompts[0], /study\/x-1\/DNA\.md/);
});
test('a post to move like is measured; one to show is opened as a page; one without video falls back to that', async () => {
  const like = await ready((await ask('Same pace as https://x.com/a/status/1')).id);
  assert.deepEqual([like.study, looked], ['study/x-1', []]);
  const show = await ready((await ask('Show the post https://x.com/a/status/2')).id);
  assert.deepEqual([show.study, looked], [undefined, ['https://x.com/a/status/2']]);
  const none = await ready((await ask('Same style as https://x.com/novideo/status/3')).id);
  assert.deepEqual([none.study, looked.at(-1)], [undefined, 'https://x.com/novideo/status/3']);
});
test('a request that is refused does not use up its files, and export words with a picture are a change', async () => {
  const picture = await give('a.png', 'image');
  assert.equal((await ask('', { images: [picture] })).status, 400);
  const r = await ask('export the video', { images: [picture] });
  assert.ok(r.id && !r.export);
  await ready(r.id);
  assert.match((await ask('More', { images: Array(7).fill('x') })).error, /up to 6/);
  assert.match((await ask('Again', { images: [picture] })).error, /Add it again/);
});
test('which links are references', () => {
  for (const [u, r] of [['https://youtu.be/abc', 'use this'], ['https://www.youtube.com/watch?v=1', 'x'], ['https://x.com/a/status/1', 'feel like it'], ['https://www.linkedin.com/posts/a', 'match its pacing']]) assert.ok(isReference(u, `${r} ${u}`), u);
  for (const [u, r] of [['https://x.com/a/status/1', 'show'], ['https://x.com/style', 'like'], ['https://acme.com/', 'like'], ['https://x.com/a/status/1?ref=like', 'show']]) assert.ok(!isReference(u, `${r} ${u}`), u);
});
