// Titles, zooms and graphics by hand: the list in layers.ts, changed by id through the editor's real routes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, test } from 'node:test';
import { startEditor } from '../editor/server.mjs';

const made = [];
const temp = () => (made.push(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')))), made.at(-1));
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const FILE = 'src/films/main/layers.ts';
const FILM = 'src/films/main/Film.tsx';
const WIRED = "import { LAYERS } from './layers';\nimport { LOOK } from './look';\nexport const duration = cutFrames(CUT, FPS);\n";
const LIST = "// mine\nexport const LAYERS: Layer[] = [\n  { id: 'a', name: 'A', kind: 'title', from: 2, to: 5, text: 'Hello' }, // big\n];\n// the end\n";
const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };

let root, ed;
const read = (f = FILE) => fs.readFileSync(path.join(root, f), 'utf8');
const put = (f, text) => (fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }), fs.writeFileSync(path.join(root, f), text));
const post = async (p, body = {}) => {
  const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const state = async () => {
  const stop = new AbortController();
  const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie: ed.cookie }, signal: stop.signal });
  let s = '';
  for await (const d of r.body.pipeThrough(new TextDecoderStream())) if ((s += d).includes('\n\n')) break;
  stop.abort();
  return JSON.parse(/data: (.*)\n\n/.exec(s)[1]);
};
const layers = async () => (await state()).layers;
const change = async (...changes) => post('layers/change', { base: (await layers()).rev, changes });

beforeEach(async () => {
  root = temp();
  put('package.json', '{}');
  put('src/films.ts', 'export const FILMS = {};\n');
  put(FILM, WIRED);
  put('src/films/main/cut.ts', "export const SOURCE = { src: 'x', seconds: 20, fps: 30, width: 1920, height: 1080, sound: true } as const;\nexport const CUT = [{ from: 0, to: 20 }];\n");
  put('src/films/main/look.ts', 'export const LOOK = { captions: { size: 58 } };\n');
  put(FILE, LIST);
  const agent = { name: 'Fake', run: async () => ({ ok: true, text: 'Done.', sessionId: 's', touched: [], error: null }) };
  ed = await startEditor({ root, tools, agent, home: temp(), check: async () => [] });
});
afterEach(() => ed.close());

test('a layer is added, moved, given a value and removed, and what is round the list stays', async () => {
  assert.equal((await change({ do: 'add', layer: { id: 'z', name: 'Push', kind: 'zoom', from: 1, to: 3, x: 0.4 } })).status, 200);
  assert.equal((await change({ do: 'set', id: 'a', values: { from: 6, to: 9, size: 90, text: "It's\n“two” \\ lines" } })).status, 200);
  assert.deepEqual((await layers()).layers, [
    { id: 'a', name: 'A', kind: 'title', from: 6, to: 9, text: "It's\n“two” \\ lines", size: 90 },
    { id: 'z', name: 'Push', kind: 'zoom', from: 1, to: 3, x: 0.4 },
  ]);
  await change({ do: 'set', id: 'a', values: { size: null } });
  assert.equal('size' in (await layers()).layers[0], false);
  await change({ do: 'remove', id: 'a' }, { do: 'remove', id: 'z' });
  assert.equal(read(), '// mine\nexport const LAYERS: Layer[] = [];\n// the end\n');
});
test('it has one way back with the look', async () => {
  await change({ do: 'set', id: 'a', values: { from: 3 } });
  const moved = read();
  await post('look/set', { base: (await state()).styles.rev, values: { 'captions.size': 80 } });
  assert.equal((await post('undo')).what, 'look');
  assert.equal((await post('undo')).what, 'layers');
  assert.equal(read(), LIST);
  assert.equal((await post('cut/redo')).what, 'layers');
  assert.equal(read(), moved);
});
test('what cannot be used is refused in words, all of it, and nothing is written', async () => {
  const good = { do: 'set', id: 'a', values: { from: 3 } };
  const layer = { id: 'b', name: 'B', kind: 'title', from: 1, to: 2, text: 'B' };
  const set = (values) => ({ do: 'set', id: 'a', values });
  const bad = [
    set({ from: 5 }), set({ to: 21 }), set({ from: -1 }), set({ from: null }), set({ text: '' }), set({ text: null }), set({ color: 'red' }), set({ font: 'Comic Sans' }), set({ scale: 2 }), set({ id: 'b' }), set({ kind: 'zoom' }), set([]),
    { do: 'set', id: 'gone', values: { from: 1 } }, { do: 'remove', id: 'gone' }, { do: 'x', id: 'a' }, null,
    { do: 'add', layer: { ...layer, id: 'a' } }, { do: 'add', layer: { ...layer, id: "x'" } }, { do: 'add', layer: { ...layer, kind: 'constructor' } }, { do: 'add' },
    { do: 'add', layer: { id: 'g', name: 'G', kind: 'graphic', from: 1, to: 2, use: 'x()' } }, { do: 'add', layer: { id: 'g', name: 'G', kind: 'graphic', from: 1, to: 2, use: 'Chart', values: { 'a: 1, b': 2 } } },
  ];
  for (const c of bad) {
    const r = await change(good, c);
    assert.equal(r.status, 400, JSON.stringify(c));
    assert.match(r.error, /^[A-Z][^{}[\]]{5,140}\.$/);
  }
  assert.match((await post('layers/change', { base: 'old', changes: [good] })).error, /changed by something else/);
  assert.equal(read(), LIST);
});
test('a new name does not load the film again, a move does', async () => {
  const { id } = (await state()).build;
  await change({ do: 'set', id: 'a', values: { name: 'Greeting' } });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal((await state()).build.id, id);
  await change({ do: 'set', id: 'a', values: { from: 3 } });
  await new Promise((r) => setTimeout(r, 400));
  assert.equal((await state()).build.id, id + 1);
});
test('an older film has none, and a list that is not plain says why', async () => {
  put(FILE, "export const LAYERS = make();\n");
  assert.match((await layers()).why, /plain list/);
  assert.equal((await change({ do: 'remove', id: 'a' })).status, 400);
  put(FILE, LIST);
  put(FILM, WIRED.replace(/^.*\n/, ''));
  assert.equal(await layers(), null);
  assert.match((await post('layers/change', { changes: [] })).error, /no list of layers/);
});
test('the agent may read the skill\'s kit while a film has no layers, and only then', async () => {
  const kit = path.join(root, 'skills/launchxd/kit');
  put('skills/launchxd/SKILL.md', '');
  put('skills/launchxd/references/library.md', '');
  put('footage/NOTES.md', '');
  put('public/footage/clip.mp4', '');
  const asked = [];
  const agent = { name: 'Fake', run: async (o) => (asked.push(o), { ok: true, text: 'Done.', sessionId: 's', touched: [], error: null }) };
  const ask = async () => {
    await ed.close();
    ed = await startEditor({ root, tools, agent, home: temp(), check: async () => [] });
    const before = asked.length;
    assert.ok((await post('edits', { request: 'Move the titles to the timeline', film: 'main', frame: 0, fps: 30 })).id);
    while (asked.length === before) await new Promise((r) => setTimeout(r, 10));
    return asked.at(-1);
  };
  const first = (await ask()).readDirs;
  assert.deepEqual([first[0], first.includes(kit)], [path.join(root, 'skills/launchxd/references'), false]);
  put(FILM, WIRED.replace(/^.*\n/, ''));
  assert.equal((await ask()).readDirs.includes(kit), false, 'a skill from before layers has nothing to take');
  for (const f of ['src/kit/layers.tsx', 'starter/layers.ts']) put(`skills/launchxd/kit/${f}`, '');
  const older = await ask();
  assert.equal(older.readDirs[1], kit);
  assert.ok(older.prompt.includes(`<kit> is ${kit}.`));
  put(FILM, WIRED);
  assert.equal((await ask()).readDirs.includes(kit), false);
});
