// 3D in the kit (its timeline, screens on four corners, the search for open models) and a model handed over in the chat.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { editPrompt, makePrompt } from '../editor/prompt.mjs';
import { startEditor } from '../editor/server.mjs';
import { cmdModel, findModels, modelFiles } from '../../skills/launchxd/kit/scripts/models.mjs';

const kit = fileURLToPath(new URL('../../skills/launchxd/kit/', import.meta.url));
const temp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
const dir = temp();
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const put = (file, text) => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, text));
// the kit's pure parts, as modules of their own
const load = async (name, change = (s) => s) => {
  const to = path.join(dir, `${name}.mts`);
  fs.writeFileSync(to, change(fs.readFileSync(path.join(kit, 'src/kit', `${name}.ts`), 'utf8')));
  return import(pathToFileURL(to));
};
// the curves come from Remotion, which is not installed here: a straight line is enough to see when things move
put(path.join(dir, 'motion.mts'), 'export type Ease = (t: number) => number;\nexport const ease = { linear: (t: number) => t, out: (t: number) => t };\nexport const at = (f: number, s: number, d: number, c: Ease) => c(Math.min(1, Math.max(0, d ? (f - s) / d : f >= s ? 1 : 0)));\nexport const stagger = (i: number, base: number) => base * i;\n');
const { score } = await load('score', (s) => s.replace("'./motion'", "'./motion.mts'"));
const { quadMatrix } = await load('quad');

test('steps are placed after, over and beside each other', () => {
  const s = score().step('a', { dur: 24 }).step('b', { dur: 18, at: '-6' }).step('c', { dur: 10, at: 'a+4' }).step('d', { dur: 5, at: 'b>' }).step('e', { dur: 5, at: '<+2' }).label('hold', '+12').step('f', { dur: 3 });
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'hold', 'f'].map((n) => s.start(n)), [0, 18, 4, 36, 38, 55, 43]);
  assert.equal(s.length, 55);
  assert.deepEqual([s.p('b', 18), s.p('b', 27), s.p('b', 90)], [0, 0.5, 1]);
});
test('a row moves one after the other, and what follows waits for the last of it', () => {
  const s = score(10).step('row', { dur: 10, count: 4, each: 3 }).step('next', { dur: 5 });
  assert.deepEqual([0, 1, 2, 3].map((i) => s.start('row', i)), [10, 13, 16, 19]);
  assert.equal(s.start('next'), 29);
  assert.equal(s.p('row', 18, 1), 0.5);
});
test('a wrong name or time in a timeline says so', () => {
  assert.throws(() => score().step('a', { dur: 4 }).p('b', 0), /no step "b".*a/);
  assert.throws(() => score().step('a', { dur: 4 }).step('a', { dur: 4 }), /already/);
  assert.throws(() => score().step('a', { dur: 4, at: 'soon after' }), /does not say when/);
  assert.throws(() => score().step('a', { dur: Number.NaN }), /no usable length/);
});
test('an element lands on the four corners it is given, and is gone from behind', () => {
  const corners = [{ x: 100, y: 80 }, { x: 420, y: 120 }, { x: 400, y: 510 }, { x: 130, y: 460 }];
  const m = quadMatrix(300, 600, corners).slice(9, -1).split(',').map(Number);
  [[0, 0], [300, 0], [300, 600], [0, 600]].forEach(([x, y], i) => {
    const w = m[3] * x + m[7] * y + m[15];
    assert.ok(Math.hypot((m[0] * x + m[4] * y + m[12]) / w - corners[i].x, (m[1] * x + m[5] * y + m[13]) / w - corners[i].y) < 0.01, `corner ${i}`);
  });
  assert.equal(quadMatrix(300, 600, [corners[1], corners[0], corners[3], corners[2]]), null);
});

const LIST = { car_01: { name: 'Old Car', tags: ['vehicle'], download_count: 5 }, box: { name: 'Cardboard Box', tags: ['carton'], download_count: 900 }, lamps: { name: 'Desk Lamp', categories: ['lighting'], download_count: 2 } };
test('a model is found by whole words', () => {
  assert.deepEqual(findModels(LIST, 'a car').map((m) => m.id), ['car_01']);
  assert.deepEqual(findModels(LIST, 'desk lamps').map((m) => m.id), ['lamps']);
});
const md5 = (b) => createHash('md5').update(b).digest('hex');
const answer = (include, sum = md5('gltf')) => ({ gltf: { '1k': { gltf: { url: 'https://dl.example/lamp.gltf', size: 4, md5: sum, include } } } });
test('a model comes whole, with its licence written down, or not at all', async () => {
  const film = path.join(dir, 'film');
  const to = path.join(film, 'public', 'models');
  const parts = { 'textures/a.jpg': { url: 'https://dl.example/a.jpg', size: 3, md5: md5('jpg') } };
  const fetchFile = async (u) => Buffer.from(u.endsWith('gltf') ? 'gltf' : 'jpg');
  const run = (a) => cmdModel({ _: ['get', 'lamp'], to }, { fetchJson: async () => a, fetchFile });
  await assert.rejects(run(answer(parts, md5('other'))), /did not arrive whole/);
  await assert.rejects(run(answer({ '../../x.jpg': parts['textures/a.jpg'] })), /refused/);
  assert.deepEqual(fs.existsSync(to) ? fs.readdirSync(to) : [], []);
  assert.equal(await run(answer(parts)), 0);
  assert.equal(fs.readFileSync(path.join(to, 'lamp/textures/a.jpg'), 'utf8'), 'jpg');
  const [item] = JSON.parse(fs.readFileSync(path.join(film, 'assets/licences.json'), 'utf8')).items;
  assert.deepEqual([item.file, item.licence_id, item.credit_required, item.files.length], ['models/lamp/lamp.gltf', 'cc0', false, 2]);
  await assert.rejects(run(answer(parts)), /there already/);
  assert.throws(() => modelFiles(answer({}), 'lamp', '8k'), /Sizes: 1k/);
});

test('a model added in the chat is in the film, an older film can show it, and the notes reach the page', async () => {
  const cwd = temp();
  const home = temp();
  const root = path.join(cwd, 'film');
  const FILM = path.join(root, 'src/films/main/Film.tsx');
  put(path.join(root, 'package.json'), '{}');
  put(path.join(root, 'src/films.ts'), 'export const FILMS = {};\n');
  put(path.join(root, 'src/kit/gl.tsx'), '');
  put(FILM, 'one\n');
  const refs = path.join(cwd, 'skills/launchxd');
  put(path.join(refs, 'SKILL.md'), '');
  put(path.join(refs, 'references/library.md'), '');
  put(path.join(refs, 'kit/src/kit/model.tsx'), '// models\n');
  const prompts = [];
  const agent = { name: 'Fake', run: async ({ prompt }) => {
    prompts.push(prompt);
    put(path.join(root, 'src/films/main/EDIT.md'), '# For people who fix pianos\n');
    fs.appendFileSync(FILM, 'two\n');
    return { ok: true, text: 'Done.', sessionId: 's', touched: [FILM, path.join(root, 'src/films/main/EDIT.md')], error: null };
  } };
  const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
  const ed = await startEditor({ root, tools, agent, home, check: async () => [] });
  try {
    const first = await fetch(`${ed.origin}/?token=${ed.token}`, { redirect: 'manual' });
    const cookie = first.headers.get('set-cookie').split(';')[0];
    const send = async (p, body, type = 'application/json') => {
      const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie, origin: ed.origin, 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body) : body });
      return { status: r.status, ...(await r.json()) };
    };
    const give = (name) => send(`start/upload?${new URLSearchParams({ name, kind: 'model' })}`, 'glTF', 'application/octet-stream');
    assert.match((await give('chair.fbx')).error, /GLB/);
    const { id } = await give('My chair.glb');
    assert.match((await send('edits', { request: 'x', film: 'main', frame: 0, fps: 30, models: Array(4).fill('x') })).error, /up to 3/);
    // words alone would open the export: with a model they are about the film
    const edit = await send('edits', { request: 'export the video', film: 'main', frame: 0, fps: 30, models: [id] });
    const hello = async () => {
      const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie } });
      const reader = r.body.getReader();
      let text = '';
      while (!text.includes('\n\n')) text += Buffer.from((await reader.read()).value).toString();
      await reader.cancel();
      return JSON.parse(/data: (.*)/.exec(text)[1]);
    };
    let state = await hello();
    for (let i = 0; i < 200 && !['ready', 'failed'].includes(state.edits.at(-1).status); i++) {
      await new Promise((r) => setTimeout(r, 15));
      state = await hello();
    }
    const done = state.edits.find((e) => e.id === edit.id);
    assert.deepEqual([done.status, done.models], ['ready', ['public/models/My-chair.glb']]);
    assert.equal(fs.readFileSync(path.join(root, done.models[0]), 'utf8'), 'glTF');
    assert.equal(fs.readFileSync(path.join(root, 'src/kit/model.tsx'), 'utf8'), '// models\n');
    assert.match(prompts[0], /public\/models\/My-chair\.glb/);
    assert.equal(state.plan, '# For people who fix pianos');
  } finally {
    await ed.close();
    fs.rmSync(cwd, { recursive: true, force: true });
    fs.rmSync(home, { recursive: true, force: true });
  }
});
test('both kinds of work hear of a model only when there is one', () => {
  const edit = (models) => editPrompt({ request: 'x', film: 'main', frame: 0, fps: 30, selection: null, taste: [], models });
  assert.match(edit(['public/models/a.glb']), /never put another in its place/);
  assert.doesNotMatch(edit([]), /3D model/);
  const make = (models) => makePrompt({ prompt: 'x', shape: 'wide', size: [1920, 1080], length: 'auto', skill: '/s', taste: [], root: '/f', models });
  assert.match(make(['/f/public/models/a.glb']), /3D model: public\/models\/a\.glb/);
  assert.doesNotMatch(make([]), /They added/);
});
