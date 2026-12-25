// Changes by hand while an agent's edit runs: they wait, are seen over the film, and are written when the edit has ended.
// Through the editor's real routes, with an agent that waits until it is told to go on.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { readCut } from '../editor/cuts.mjs';
import { createHeld } from '../editor/held.mjs';
import { createHistory } from '../editor/history.mjs';
import { readLayers } from '../editor/layers.mjs';
import { startEditor } from '../editor/server.mjs';
import { cleanLook, readLook, writeLook } from '../editor/styles.mjs';

const made = [];
const temp = () => (made.push(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')))), made.at(-1));
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const MAIN = 'src/films/main';
const [CUT, LOOK, LAYERS, FILM] = ['cut.ts', 'look.ts', 'layers.ts', 'Film.tsx'].map((f) => `${MAIN}/${f}`);
const WIRED = "import { LAYERS } from './layers';\nimport { LOOK } from './look';\nexport const duration = cutFrames(CUT, FPS);\n";
const cutFile = (segments, seconds = 20) => `export const SOURCE = { src: 'x', seconds: ${seconds}, fps: 30, width: 1920, height: 1080, sound: true } as const;\n// what plays\nexport const CUT = ${JSON.stringify(segments)};\n`;
const layersFile = (list) => `// mine\nexport const LAYERS = [\n${list.map((l) => `  ${JSON.stringify(l)},\n`).join('')}];\n`;
const title = (id, name, more = {}) => ({ id, name, kind: 'title', from: 2, to: 5, text: name, ...more });
const [A, B, C, D] = [title('a', 'Hello'), title('b', 'Bye'), title('c', 'Three'), title('d', 'Four')];
const parts = (...all) => all.map(([from, to, speed]) => ({ from, to, ...(speed && { speed }) }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let root, home, ed, prompts, goes, render;
const at = (f) => path.join(root, f);
const read = (f) => fs.readFileSync(at(f), 'utf8');
const put = (f, text) => (fs.mkdirSync(path.dirname(at(f)), { recursive: true }), fs.writeFileSync(at(f), text));
const putLook = (values) => writeLook(root, cleanLook(values));
// each run waits in `goes` for what it does; a run that is stopped ends as Claude Code does
const agent = {
  name: 'Fake',
  run: (o) =>
    new Promise((done) => {
      prompts.push(o.prompt);
      const end = (r) => done({ ok: true, text: 'Done.', sessionId: 's', touched: [], error: null, ...r });
      goes.push((write) => (write?.(), end({ touched: [CUT, LOOK, LAYERS, FILM].map(at) })));
      o.signal.addEventListener('abort', () => end({ ok: false, error: 'killed' }));
    }),
};
const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
const run = async (cmd, args) => (await render?.(), put(args.at(-1), 'video'), { ok: true, out: '' });
const open = async () => (ed = await startEditor({ root, tools, agent, home, check: async () => [], exporting: { run, ffmpeg: async () => {} } }));
const post = async (p, body = {}) => {
  const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
/** What the page is sent while `fn` runs and shortly after, as [name, data]; the first is the whole state. */
const heard = async (fn, after = 400) => {
  const stop = new AbortController();
  const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie: ed.cookie }, signal: stop.signal });
  let s = '';
  let hello;
  const first = new Promise((ok) => (hello = ok));
  const all = (async () => {
    for await (const d of r.body.pipeThrough(new TextDecoderStream())) if (/event: hello\ndata: .*\n\n/.test((s += d))) hello();
  })().catch(() => {});
  await first;
  if (fn) {
    await fn();
    await wait(after);
  }
  stop.abort();
  await all;
  return [...s.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => [m[1], JSON.parse(m[2])]);
};
const state = async () => (await heard())[0][1];
const cutTo = async (segments) => post('cut/save', { base: (await state()).cut.rev, segments });
const set = async (values) => post('look/set', { base: (await state()).styles.rev, values });
const change = async (...changes) => post('layers/change', { base: (await state()).layers.rev, changes });
const setLayer = (id, values) => change({ do: 'set', id, values });
const held = async (r) => {
  const { status, held: is, error } = await r;
  assert.deepEqual([status, is], [200, true], error);
};
const until = async (is, what) => {
  for (let i = 0; i < 300; i++) {
    const v = await is();
    if (v) return v;
    await wait(5);
  }
  assert.fail(`never: ${what}`);
};
/** Asks for an edit and waits until its agent runs. */
const begin = async (n = 1) => {
  const { id } = await post('edits', { request: 'Make it calmer', film: 'main', frame: 0, fps: 30 });
  await until(() => goes.length >= n, 'the agent runs');
  return id;
};
const ended = (id) => until(async () => (await state()).edits.find((e) => e.id === id && !['queued', 'working', 'checking'].includes(e.status)), 'the edit ends');
/** The agent does its work, and what was held is written. Gives back what the edit says of it. */
const finish = async (id, write) => {
  goes.at(-1)(write);
  await ended(id);
  await until(async () => !(await state()).held.count, 'nothing is held');
  return (await ended(id)).yours;
};
const segments = () => readCut(root).segments;
const captions = () => readLook(root).look.captions.size;
const layers = () => readLayers(root, 20).layers;
const files = () => [CUT, LOOK, LAYERS].map(read);

beforeEach(async () => {
  [root, home, prompts, goes, render] = [temp(), temp(), [], [], null];
  put('package.json', '{}');
  put('src/films.ts', 'export const FILMS = {};\n');
  put(FILM, WIRED);
  put(CUT, cutFile(parts([0, 20])));
  putLook({ captions: { size: 58 } });
  put(LAYERS, layersFile([A, B, C, D]));
  await open();
});
afterEach(() => ed.close());

describe('while the edit runs', () => {
  test('nothing is written, and the page sees the changes over the film at once, without a new build', async () => {
    await wait(300);
    const was = files();
    const before = await state();
    await begin();
    let answers;
    const events = await heard(async () => {
      answers = [await cutTo(parts([0, 15])), await set({ 'captions.size': 80 }), await setLayer('a', { from: 3 })];
    });
    assert.deepEqual(answers.map((r) => [r.what, r.held]), [['cut', true], ['look', true], ['layers', true]]);
    assert.deepEqual(files(), was);
    assert.equal(events.some(([e]) => e === 'build'), false);
    assert.deepEqual(events.filter(([e]) => e === 'held').map(([, h]) => h.count), [1, 2, 3]);
    const s = await state();
    assert.deepEqual([s.held, s.cut.segments, s.styles.look.captions.size, s.layers.layers[0].from], [{ count: 3 }, parts([0, 15]), 80, 3]);
    assert.deepEqual([s.cut.undo, s.cut.redo], [3, 0]);
    assert.deepEqual([s.cut.rev, s.styles.rev, s.layers.rev], answers.map((r) => r.rev));
    assert.equal(new Set([...answers.map((r) => r.rev), before.cut.rev, before.styles.rev, before.layers.rev]).size, 6);
  });
  test('the same rules hold as for a direct change, and an old page is refused', async () => {
    const { cut, styles, layers: list } = await state();
    await begin();
    await held(cutTo(parts([0, 15])));
    await held(set({ 'captions.size': 80 }));
    await held(setLayer('a', { from: 3 }));
    for (const [r, re] of [
      [await post('cut/save', { base: cut.rev, segments: parts([0, 9]) }), /changed by something else/],
      [await post('look/set', { base: styles.rev, values: { 'captions.size': 90 } }), /changed by something else/],
      [await post('layers/change', { base: list.rev, changes: [{ do: 'remove', id: 'a' }] }), /changed by something else/],
      [await cutTo([]), /left to play/],
      [await cutTo(parts([0, 99])), /could not be saved/],
      [await set({ 'captions.size': 'big' }), /cannot be used/],
      [await setLayer('a', { from: 9 }), /start and end/],
      [await setLayer('gone', { from: 1 }), /no longer there/],
      [await post('cut/redo'), /An edit is running/],
    ]) assert.deepEqual([r.status, re.test(r.error)], [400, true], r.error);
    assert.equal((await state()).held.count, 3);
  });
  test('the same value again is held by nobody', async () => {
    await begin();
    const { rev } = (await state()).styles;
    assert.equal((await set({ 'captions.size': 58 })).rev, rev);
    assert.equal((await state()).held.count, 0);
  });
  test('undo takes the newest one back, and with none left it is refused as before', async () => {
    await begin();
    await held(set({ 'captions.size': 80 }));
    const { rev } = (await state()).styles;
    await held(set({ 'captions.size': 90 }));
    await held(cutTo(parts([0, 15])));
    assert.deepEqual(await post('undo'), { status: 200, what: 'cut', held: true });
    assert.deepEqual((await state()).cut.segments, parts([0, 20]));
    assert.equal((await post('undo')).what, 'look');
    const s = await state();
    assert.deepEqual([s.styles.look.captions.size, s.styles.rev, s.held.count], [80, rev, 1]);
    await post('undo');
    assert.equal((await post('undo')).status, 400);
  });
  test('a file the agent writes halfway is seen under the held changes, with another version', async () => {
    await begin();
    await held(setLayer('a', { from: 3 }));
    const { rev } = (await state()).layers;
    const events = await heard(() => put(LAYERS, layersFile([A, { ...B, text: 'So long' }, C, D])));
    const sent = events.findLast(([e]) => e === 'layers')[1];
    assert.ok(events.some(([e]) => e === 'build'));
    assert.deepEqual(sent.layers.slice(0, 2).map((l) => [l.from, l.text]), [[3, 'Hello'], [2, 'So long']]);
    assert.notEqual(sent.rev, rev);
    assert.equal((await post('layers/change', { base: rev, changes: [{ do: 'remove', id: 'a' }] })).status, 400);
    assert.equal((await state()).held.count, 1);
  });
  test('an export still refuses a change, and holds nothing', async () => {
    let end;
    render = () => new Promise((r) => (end = r));
    assert.equal((await post('export/start', { film: 'main', folder: temp(), name: 'x' })).status, 200);
    await until(() => end, 'it renders');
    for (const r of [await cutTo(parts([0, 9])), await set({ 'captions.size': 80 }), await setLayer('a', { from: 3 })]) assert.match(r.error, /being exported/);
    assert.equal((await state()).held.count, 0);
    end();
  });
});

describe('when the edit has ended', () => {
  test('each is written as its own step, newer than the edit, with one build for all', async () => {
    const id = await begin();
    await held(cutTo(parts([0, 15])));
    await held(set({ 'captions.size': 80 }));
    await held(set({ 'captions.size': 90 }));
    await held(setLayer('a', { from: 3 }));
    const seen = await state();
    await heard(() => put(FILM, `// new\n${WIRED}`)); // the watcher has seen what the agent wrote
    const events = await heard(() => finish(id), 600);
    const s = await state();
    const e = s.edits.find((x) => x.id === id);
    assert.deepEqual([e.status, e.yours, s.held.count], ['ready', { kept: 4, notes: [] }, 0]);
    assert.deepEqual([segments(), captions(), layers()[0].from], [parts([0, 15]), 90, 3]);
    assert.deepEqual([s.cut.rev, s.styles.rev, s.layers.rev], [seen.cut.rev, seen.styles.rev, seen.layers.rev], 'the page has these versions already');
    const steps = JSON.parse(read('.launchxd/cuts.json')).past;
    assert.equal(steps.length, 4);
    assert.ok(steps.every((x) => x.at > e.done));
    assert.equal(events.filter(([n]) => n === 'build').length, 2, 'one checks the edit, and one shows what was held');
    for (const what of ['layers', 'look', 'look', 'cut', 'edit']) assert.equal((await post('undo')).what, what);
    assert.equal(read(FILM), WIRED);
    assert.deepEqual([segments(), captions(), layers()[0].from], [parts([0, 20]), 58, 2]);
  });
  test('never in the same moment as the edit, or undo would take the edit first', async () => {
    const history = createHistory(root);
    const waiting = createHeld(root, history);
    waiting.add('cut.ts', { base: waiting.view().cut.rev, segments: parts([0, 15]) });
    const done = Date.now() + 5;
    await waiting.land(done);
    assert.ok(history.last() > done);
  });
  test('also when it failed, was stopped, or only answered', async () => {
    for (const [how, status] of [[() => goes.at(-1)(), 'answered'], [(id) => post('edits/stop', { id }), 'stopped']]) {
      const id = await begin(goes.length + 1);
      const size = captions() + 10;
      await held(set({ 'captions.size': size }));
      await how(id);
      const e = await until(async () => (await state()).edits.find((x) => x.id === id && x.yours), 'they are written');
      assert.deepEqual([e.status, e.yours.kept, captions()], [status, 1, size]);
    }
    agent.run = ((was) => async (o) => (agent.run = was, prompts.push(o.prompt), await new Promise((r) => goes.push(r)), Promise.reject(new Error('crashed'))))(agent.run);
    const id = await begin(goes.length + 1);
    await held(set({ 'captions.size': 100 }));
    goes.at(-1)();
    const e = await until(async () => (await state()).edits.find((x) => x.id === id && x.yours), 'they are written');
    assert.deepEqual([e.status, captions()], ['failed', 100]);
  });
  test('also when the editor closes', async () => {
    const id = await begin();
    await held(cutTo(parts([0, 15])));
    await ed.close();
    assert.deepEqual(segments(), parts([0, 15]));
    await open();
    const s = await state();
    assert.deepEqual([s.edits.find((e) => e.id === id).yours, s.cut.undo], [{ kept: 1, notes: [] }, 1]);
  });
  test('before the next edit begins, which hears that the video was cut', async () => {
    const id = await begin();
    const { id: later } = await post('edits', { request: 'And louder', film: 'main', frame: 0, fps: 30 });
    await held(cutTo(parts([0, 15])));
    await finish(id);
    await until(() => goes.length === 2, 'the next one runs');
    assert.deepEqual(segments(), parts([0, 15]));
    assert.deepEqual(prompts.map((p) => /cut the video by hand/.test(p)), [false, true]);
    await finish(later, () => put(FILM, `// new\n${WIRED}`));
    await post('edits/undo', { id: later });
    assert.deepEqual(segments(), parts([0, 15]), 'they are not a part of the next edit');
  });
  test('a failure to write them is said, and neither the edit nor the queue suffers', async () => {
    const id = await begin();
    const { id: later } = await post('edits', { request: 'And louder', film: 'main', frame: 0, fps: 30 });
    await held(set({ 'captions.size': 80 }));
    fs.chmodSync(at(LOOK), 0o444);
    const yours = await finish(id, () => put(FILM, `// new\n${WIRED}`));
    fs.chmodSync(at(LOOK), 0o644);
    assert.deepEqual([yours.kept, yours.notes], [0, ['Your change to the look could not be written, so it was left out.']]);
    assert.equal((await ended(id)).status, 'ready');
    await until(() => goes.length === 2, 'the next one runs');
    await finish(later);
  });
  test('an edit nothing was held for says nothing of it', async () => {
    assert.equal(await finish(await begin(), () => put(FILM, `// new\n${WIRED}`)), undefined);
  });
  test('what was chosen is learned from at the next export', async () => {
    const id = await begin();
    await held(set({ 'captions.size': 80 }));
    await finish(id);
    await post('export/start', { film: 'main', folder: temp(), name: 'x' });
    const { evidence } = JSON.parse(fs.readFileSync(path.join(home, 'styles.json'), 'utf8'));
    assert.deepEqual(evidence.map((e) => [e.path, e.value]), [['captions.size', 80]]);
    await until(async () => (await state()).export.job.status === 'done', 'the export ends');
  });
});

describe('taking the edit back afterwards', () => {
  test('leaves what the person did, when the two touched different things', async () => {
    await setLayer('d', { size: 50 }); // from here on the list has the form that a change by hand gives it
    const id = await begin();
    await held(setLayer('d', { from: 3 }));
    await held(cutTo(parts([0, 15])));
    await finish(id, () => put(LAYERS, read(LAYERS).replace("text: 'Hello'", "text: 'Hi'")));
    assert.deepEqual([layers()[0].text, layers()[3].from], ['Hi', 3]);
    assert.equal((await post('edits/undo', { id })).status, 200);
    assert.deepEqual([layers()[0].text, layers()[3].from, segments()], ['Hello', 3, parts([0, 15])]);
  });
  test('leaves a look they changed elsewhere, and is refused in today’s words on the same lines', async () => {
    let id = await begin();
    await held(set({ 'captions.size': 80 }));
    await finish(id, () => putLook({ captions: { size: 58 }, music: { volume: 0.5 } }));
    assert.equal((await post('edits/undo', { id })).status, 200);
    assert.deepEqual([captions(), readLook(root).look.music.volume], [80, 0.12]);
    id = await begin(2);
    await held(set({ 'captions.size': 90 }));
    await finish(id, () => putLook({ captions: { size: 80, weight: 700 } }));
    const r = await post('edits/undo', { id });
    assert.deepEqual([r.status, r.error], [400, 'A later change touched the same lines in look.ts. Undo that one first.']);
  });
});

describe('where the two met', () => {
  const both = async (mine, theirs) => {
    const id = await begin();
    for (const one of mine) await held(one());
    return finish(id, theirs);
  };
  test('in the look: theirs wins with a note, once, and the agent’s other values stay', async () => {
    const yours = await both([() => set({ 'captions.size': 70 }), () => set({ 'captions.size': 80 }), () => set({ 'captions.show': true })], () => putLook({ captions: { size: 90, font: 'geist', show: true } }));
    assert.deepEqual(yours, { kept: 3, notes: ['You both changed the caption size. Yours was kept.'] });
    assert.deepEqual([captions(), readLook(root).look.captions.font], [80, 'geist']);
    const [first] = JSON.parse(read('.launchxd/cuts.json')).past;
    assert.deepEqual(first.set, [{ path: 'captions.size', was: 90, to: 70 }], 'learned from as a change made on top of the agent’s');
  });
  test('in the look: a change made after they saw the agent’s is none', async () => {
    const id = await begin();
    await heard(() => putLook({ captions: { size: 90 } }));
    await held(set({ 'captions.size': 80 }));
    assert.deepEqual(await finish(id), { kept: 1, notes: [] });
    assert.equal(captions(), 80);
  });
  test('in the look: one that can no longer be read keeps the agent’s file', async () => {
    const theirs = 'export const LOOK = make();\n';
    const yours = await both([() => set({ 'captions.size': 80 })], () => put(LOOK, theirs));
    assert.deepEqual([yours, read(LOOK)], [{ kept: 0, notes: ['The look can no longer be changed here, so your change to the caption size was left out.'] }, theirs]);
  });
  test('in a layer: by value, and only what the person changed', async () => {
    const yours = await both([() => setLayer('a', { size: 90 }), () => setLayer('b', { from: 3, to: 5 })], () => put(LAYERS, layersFile([{ ...A, size: 60, color: '#ff0000' }, { ...B, to: 6 }])));
    assert.deepEqual(yours, { kept: 2, notes: ['You both changed the size of “Hello”. Yours was kept.'] });
    assert.deepEqual(layers(), [{ ...A, size: 90, color: '#ff0000' }, { ...B, from: 3, to: 6 }]);
  });
  test('in a layer that is gone, or that no longer fits: named, and the rest is kept', async () => {
    const yours = await both([() => setLayer('a', { size: 90 }), () => setLayer('a', { size: 95 }), () => setLayer('b', { from: 4 }), () => setLayer('c', { size: 90 })], () => put(LAYERS, layersFile([{ ...B, to: 3 }, C])));
    assert.deepEqual(yours, { kept: 1, notes: ['“Hello” was removed by the edit, so your change to it was left out.', 'Your change to “Bye” no longer fits after the edit, so it was left out.'] });
    assert.deepEqual(layers(), [{ ...B, to: 3 }, { ...C, size: 90 }]);
  });
  test('in a layer they removed: it stays removed', async () => {
    const yours = await both([() => change({ do: 'remove', id: 'a' }), () => change({ do: 'remove', id: 'b' })], () => put(LAYERS, layersFile([{ ...A, text: 'Hi' }, C])));
    assert.deepEqual([yours, layers()], [{ kept: 2, notes: ['The edit changed “Hello”, which you removed. It stays removed.'] }, [C]]);
  });
  test('in a layer they added that no longer fits: a change to it after that stops nothing', async () => {
    const late = title('late', 'Late', { from: 15, to: 18 });
    const yours = await both([() => change({ do: 'add', layer: late }), () => setLayer('late', { size: 90 }), () => setLayer('a', { size: 90 })], () => put(CUT, cutFile(parts([0, 10]), 10)));
    assert.deepEqual(yours, { kept: 1, notes: ['“Late” no longer fits in the film, so it was left out.'] });
    assert.deepEqual(layers().map((l) => [l.id, l.size]), [['a', 90], ['b', undefined], ['c', undefined], ['d', undefined]]);
  });
  test('in an id both gave to a new layer: both layers are there', async () => {
    const id = await begin();
    await held(change({ do: 'add', layer: title('new', 'Mine') }));
    await held(setLayer('new', { size: 90 }));
    await heard(() => put(LAYERS, layersFile([A, title('new', 'Theirs')])));
    assert.deepEqual((await state()).layers.layers.map((l) => l.id), ['a', 'new', 'new-2']);
    await held(setLayer('new', { size: 30 }));
    await held(setLayer('new-2', { weight: 700 }));
    assert.deepEqual(await finish(id), { kept: 4, notes: [] });
    assert.deepEqual(layers().slice(1), [title('new', 'Theirs', { size: 30 }), title('new-2', 'Mine', { size: 90, weight: 700 })]);
  });
  test('in a list that can no longer be read: the agent’s file stays', async () => {
    const theirs = 'export const LAYERS = make();\n';
    const yours = await both([() => setLayer('a', { size: 90 })], () => put(LAYERS, theirs));
    assert.deepEqual([yours, read(LAYERS)], [{ kept: 0, notes: ['The list of layers can no longer be read, so your change to “Hello” was left out.'] }, theirs]);
  });

  test('not in the cut: it lands list for list, with splits, speeds and a new order', async () => {
    const want = parts([8, 20], [0, 4], [4, 6, 2]);
    const yours = await both([() => cutTo(parts([0, 4], [4, 6], [8, 20])), () => cutTo(parts([0, 4], [4, 6, 2], [8, 20])), () => cutTo(want)], () => put(FILM, `// new\n${WIRED}`));
    assert.deepEqual([yours, segments()], [{ kept: 3, notes: [] }, want]);
  });
  test('in the cut: what they took out and brought back, in the list as the agent left it', async () => {
    put(CUT, cutFile(parts([0, 4], [6, 20])));
    await wait(300);
    const yours = await both([() => cutTo(parts([0, 4], [6, 10], [12, 20])), () => cutTo(parts([0, 10], [12, 20]))], () => put(CUT, cutFile(parts([1, 4], [6, 15, 2], [16, 20]))));
    assert.deepEqual(yours, { kept: 2, notes: [] });
    assert.deepEqual(segments(), parts([1, 6], [6, 10, 2], [12, 15, 2], [16, 20]));
  });
  test('in the cut: a split and a speed do not go into another list, and are named', async () => {
    const theirs = parts([0, 9], [10, 20]);
    const yours = await both([() => cutTo(parts([0, 5], [5, 20])), () => cutTo(parts([0, 5], [5, 20, 2])), () => cutTo(parts([0, 3], [5, 20, 2]))], () => put(CUT, cutFile(theirs)));
    assert.deepEqual(yours, { kept: 1, notes: ['The edit changed the cut too, so your split was left out.', 'The edit changed the cut too, so your change of speed was left out.'] });
    assert.deepEqual(segments(), parts([0, 3], [5, 9], [10, 20]));
  });
  for (const [what, was, mine, theirs, note] of [
    ['whose parts the agent put in another order', parts([0, 5], [5, 20]), parts([0, 5], [5, 10]), cutFile(parts([5, 20], [0, 5])), 'The edit put the parts of the video in another order, so your change to the cut was left out.'],
    ['whose parts the person put in another order', parts([0, 5], [5, 20]), parts([5, 20], [0, 5]), cutFile(parts([0, 5], [5, 15])), 'The edit changed the cut too, so the new order you gave its parts was left out.'],
    ['that would come out empty', parts([0, 5], [5, 20]), parts([5, 20]), cutFile(parts([1, 4])), 'Nothing would be left to play after the edit, so your change to the cut was left out.'],
    ['of another video', parts([0, 20]), parts([0, 5]), cutFile(parts([0, 20]), 30), 'The edit put another video in, so your change to the cut was left out.'],
    ['that can no longer be read', parts([0, 20]), parts([0, 5]), 'export const CUT = make();\n', 'The cut can no longer be read, so your change to it was left out.'],
  ]) test(`in a cut ${what}: the agent’s stays, and it is named`, async () => {
    put(CUT, cutFile(was));
    await wait(300);
    const yours = await both([() => cutTo(mine)], () => put(CUT, theirs));
    assert.deepEqual([yours, read(CUT)], [{ kept: 0, notes: [note] }, theirs]);
  });
});
