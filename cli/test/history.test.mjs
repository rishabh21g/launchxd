// Changing the look by hand, and the one way back it shares with cutting by hand: through the editor's real routes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { readCut } from '../editor/cuts.mjs';
import { createHistory } from '../editor/history.mjs';
import { startEditor } from '../editor/server.mjs';
import { readLook } from '../editor/styles.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const MAIN = 'src/films/main';
const [CUT, LOOK, FILM] = ['cut.ts', 'look.ts', 'Film.tsx'].map((f) => `${MAIN}/${f}`);
const STEPS = '.launchxd/cuts.json';
const cutFile = (list) => `export const SOURCE = { src: 'footage/clip.mp4', seconds: 20, fps: 30, width: 1920, height: 1080, sound: true } as const;\nexport const CUT: Segment[] = ${list};\n// the end\n`;
const lookFile = (size) => `// mine\nexport const LOOK: Look = {\n  // big enough for a phone\n  captions: { show: true, size: ${size} },\n} satisfies Look;\n// the end\n`;
const WIRED = "import { LOOK } from './look';\nexport const duration = cutFrames(CUT, FPS);\n";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let root, home, ed, prompts, step, render;
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const has = (f) => fs.existsSync(path.join(root, f));
const put = (f, text) => {
  fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
  fs.writeFileSync(path.join(root, f), text);
};
const agent = { name: 'Fake', run: async (o) => (prompts.push(o.prompt), { ok: true, text: 'Done.', sessionId: 's', touched: [], error: null, ...(await step?.(o)) }) };
const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
const run = async (cmd, args) => {
  await render?.();
  fs.mkdirSync(path.join(root, 'out'), { recursive: true });
  fs.writeFileSync(path.join(root, args.at(-1)), 'video');
  return { ok: true, out: '' };
};
const open = async () => (ed = await startEditor({ root, tools, agent, home, check: async () => [], exporting: { run, ffmpeg: async () => {} } }));
const post = async (p, body = {}) => {
  const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
/** What the page is sent while `fn` runs and shortly after, as [name, data]; the first is the whole state. */
const heard = async (fn) => {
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
    await wait(400); // longer than the watcher waits
  }
  stop.abort();
  await all;
  return [...s.matchAll(/event: (\w+)\ndata: (.*)\n\n/g)].map((m) => [m[1], JSON.parse(m[2])]);
};
const state = async () => (await heard())[0][1];
const until = async (id, want) => {
  for (let i = 0; i < 200; i++) {
    const e = (await state()).edits.find((x) => x.id === id);
    if (e?.status === want) return e;
    await wait(10);
  }
  assert.fail(`never became ${want}`);
};
const cutTo = async (to) => assert.equal((await post('cut/save', { base: (await state()).cut.rev, segments: [{ from: 0, to }] })).status, 200);
const set = async (values) => post('look/set', { base: (await state()).styles.rev, values });
const did = async (values) => assert.equal((await set(values)).status, 200);
const size = (value) => did({ 'captions.size': value });
const ask = async (request = 'Make it calmer') => (await post('edits', { request, film: 'main', frame: 0, fps: 30, selection: null })).id;
const edit = async (f, text) => {
  step = () => (put(f, text), { touched: [path.join(root, f)] });
  const id = await ask();
  await until(id, 'ready');
  await wait(5); // what is done by hand next is later
  return id;
};
const now = () => [readCut(root).segments[0].to, readLook(root).look.captions.size];
const counts = async () => (({ undo, redo }) => [undo, redo])((await state()).cut);

beforeEach(async () => {
  [root, home, prompts, step, render] = [temp(), temp(), [], null, null];
  put('package.json', '{}');
  put('src/films.ts', 'export const FILMS = {};\n');
  put('src/kit/look.ts', 'export type Look = object;\n');
  put(FILM, WIRED);
  put(CUT, cutFile('[{ from: 0, to: 20 }]'));
  put(LOOK, lookFile(58));
  await open();
});
afterEach(() => ed.close());

describe('the look, by hand', () => {
  test('a value is saved, and what is round the values stays', async () => {
    const { rev } = (await state()).styles;
    const r = await set({ 'captions.size': 80 });
    assert.equal(r.status, 200);
    assert.notEqual(r.rev, rev);
    assert.equal((await state()).styles.rev, r.rev);
    assert.match(read(LOOK), /^\/\/ mine\n[\s\S]*size: 80,[\s\S]*\} satisfies Look;\n\/\/ the end\n$/);
    for (const [where, value, want] of [['colors.accent', '#ABC', '#aabbcc'], ['captions.y', 0.5, 0.5], ['captions.y', null, null], ['captions.show', false, false], ['captions.size', 9999, 200]]) {
      await did({ [where]: value });
      const [group, key] = where.split('.');
      assert.equal(readLook(root).look[group][key], want, where);
    }
  });
  test('several values are one step', async () => {
    const was = read(LOOK);
    await did({ 'captions.size': 64, 'captions.font': 'geist', 'titles.size': 140 });
    const { captions, titles } = readLook(root).look;
    assert.deepEqual([captions.size, captions.font, titles.size, await counts()], [64, 'geist', 140, [1, 0]]);
    await post('undo');
    assert.equal(read(LOOK), was);
  });
  test('what cannot be used is refused in words, and nothing is written, also when the rest is good', async () => {
    const was = read(LOOK);
    const bad = [
      ['colors.accent', 'red; }'], ['colors.accent', null], ['captions.size', '80'], ['captions.size', null], ['captions.font', 'Comic Sans'], ['captions.show', 1],
      ['captions.other', 1], ['captions', {}], ['constructor.name', 1], ['cutting.pause', 1], ['cutting.fillers', ['like']],
    ].map(([where, value]) => ({ [where]: value }));
    for (const values of [...bad, ...bad.flatMap((b) => [{ 'titles.size': 140, ...b }, { ...b, 'titles.size': 140 }]), {}, [], [1], null, 'x', undefined]) {
      const r = await set(values);
      assert.equal(r.status, 400, JSON.stringify(values));
      assert.match(r.error, /^[A-Z][^{}[\]]{5,120}\.$/);
    }
    for (const base of ['old', undefined]) assert.match((await post('look/set', { base, values: { 'captions.size': 80 } })).error, /changed by something else/);
    assert.deepEqual([read(LOOK), has(STEPS)], [was, false]);
  });
  test('is refused in a film that does not read it, has none, or has no video', async () => {
    const refused = async (re) => {
      const was = has(LOOK) && read(LOOK);
      const r = await post('look/set', { base: createHistory(root).rev('look.ts'), values: { 'captions.size': 80 } });
      assert.match(r.error, re);
      assert.deepEqual([r.status, has(LOOK) && read(LOOK)], [400, was]);
    };
    put(FILM, WIRED.replace(/^import.*\n/, ''));
    await refused(/in its own code/);
    put(FILM, WIRED);
    put(LOOK, 'export const LOOK = make();\n');
    await refused(/no look/);
    assert.equal((await state()).styles.rev, null);
    fs.rmSync(path.join(root, LOOK));
    await refused(/no look/);
    assert.equal((await state()).styles.rev, null);
    put(LOOK, lookFile(58));
    put(FILM, "import { LOOK } from './look';\nexport const duration = 900;\n");
    await refused(/no video/);
  });
  test('waits for an edit and for an export', async () => {
    const [was, { rev }] = [read(LOOK), (await state()).styles];
    const refused = async (re) => {
      assert.match((await post('look/set', { base: rev, values: { 'captions.size': 80 } })).error, re);
      assert.equal(read(LOOK), was);
    };
    let go;
    step = () => new Promise((r) => (go = () => r({})));
    const id = await ask('Why?');
    while (!go) await wait(5);
    await refused(/An edit is running/);
    go();
    await until(id, 'answered');
    let finish;
    render = () => new Promise((r) => (finish = r));
    assert.equal((await post('export/start', { film: 'main', folder: temp(), name: 'x' })).status, 200);
    while (!finish) await wait(5);
    await refused(/being exported/);
    finish();
  });
  test('the same value again is no step and writes nothing', async () => {
    const was = read(LOOK);
    const { rev } = (await state()).styles;
    assert.equal((await set({ 'captions.size': 58, 'captions.show': true })).rev, rev);
    assert.equal((await set({ 'captions.size': 58.0001 })).rev, rev);
    assert.deepEqual([read(LOOK), await counts()], [was, [0, 0]]);
  });
  test('the page hears of it at once, and the film loads once', async () => {
    await wait(400); // the watcher can still be hearing of the files as they were set up
    for (const [fn, want] of [[() => size(80), [80, 1, 0]], [() => post('undo'), [58, 0, 1]], [() => post('cut/redo'), [80, 1, 0]]]) {
      const [[, hello], ...events] = await heard(fn);
      const before = events.slice(0, events.findIndex(([e]) => e === 'build'));
      const sent = (name) => before.findLast(([e]) => e === name)?.[1];
      assert.deepEqual([sent('styles')?.look.captions.size, sent('cut')?.undo, sent('cut')?.redo], want);
      assert.deepEqual(events.filter(([e]) => e === 'build').map(([, b]) => b.id), [hello.build.id + 1]);
    }
  });
  test('another program’s look, and another file of that name, still load the film', async () => {
    for (const [f, text] of [[LOOK, lookFile(90)], ['src/kit/look.ts', 'export type Look = {};\n']]) {
      await heard(() => size(70)); // the look is as it was written here
      const events = await heard(() => put(f, text));
      assert.ok(events.some(([e]) => e === 'build'), f);
    }
  });
});

describe('one way back for the cut and the look', () => {
  test('takes the newest first and puts it back in the same order, word for word', async () => {
    const files = () => [read(CUT), read(LOOK)];
    const seen = [files()];
    for (const change of [() => cutTo(15), () => size(80), () => cutTo(10)]) {
      await change();
      seen.push(files());
    }
    assert.deepEqual(await counts(), [3, 0]);
    for (const [i, what] of [[2, 'cut'], [1, 'look'], [0, 'cut']]) {
      const r = await post('undo');
      const s = await state();
      assert.deepEqual([r.what, r.rev, files()], [what, what === 'cut' ? s.cut.rev : s.styles.rev, seen[i]]);
      assert.deepEqual([s.cut.undo, s.cut.redo], [i, 3 - i]);
    }
    assert.equal((await post('undo')).status, 400);
    for (const [i, what] of [[1, 'cut'], [2, 'look'], [3, 'cut']]) assert.deepEqual([(await post('cut/redo')).what, files()], [what, seen[i]]);
    assert.equal((await post('cut/redo')).status, 400);
  });
  test('a new change by hand of either ends the way forward for both', async () => {
    await cutTo(15);
    await size(80);
    await post('undo');
    await post('undo');
    await size(70);
    assert.deepEqual(await counts(), [1, 0]);
    assert.equal((await post('cut/redo')).status, 400);
    assert.deepEqual(now(), [20, 70]);
  });
  test('a look the agent changed does not stand in the way of the cut, and its own steps wait', async () => {
    await cutTo(15);
    await size(80);
    const id = await edit(LOOK, lookFile(90));
    await post('edits/keep', { id });
    assert.deepEqual(await counts(), [1, 0]);
    assert.equal((await post('undo')).what, 'cut');
    assert.deepEqual([now(), await counts()], [[20, 90], [0, 1]]);
    assert.equal((await post('cut/redo')).what, 'cut');
    await post('edits/undo', { id });
    assert.deepEqual([now(), await counts()], [[15, 80], [2, 0]]);
    await post('undo');
    await post('undo');
    assert.deepEqual(now(), [20, 58]);
  });
  test('an agent’s edit in between goes in its turn', async () => {
    await size(80);
    await edit(FILM, `// new\n${WIRED}`);
    await size(70);
    assert.equal((await post('undo')).what, 'look');
    assert.equal((await post('undo')).what, 'edit');
    assert.equal(read(FILM), WIRED);
    assert.equal((await post('undo')).what, 'look');
    assert.deepEqual(now(), [20, 58]);
  });
  test('steps kept by an older editor are still good, and a broken file stops nothing', async () => {
    await cutTo(15);
    const [{ at, from, to }] = JSON.parse(read(STEPS)).past;
    await ed.close();
    put(STEPS, JSON.stringify({ version: 2, past: [{ at, list: '[{ from: 0, to: 20 }]', from, to }], future: [], told: true }));
    await open();
    assert.deepEqual(await counts(), [1, 0]);
    await size(80);
    assert.equal(JSON.parse(read(STEPS)).version, 3);
    await ed.close();
    await open();
    assert.deepEqual([(await post('undo')).what, (await post('undo')).what, now()], ['look', 'cut', [20, 58]]);
    for (const text of ['{ broken', 'null', '{ "version": 3, "past": [null, 4, { "file": "../x", "text": "", "from": "", "to": "" }], "future": [{}] }', '{ "version": 9 }']) {
      await ed.close();
      put(STEPS, text);
      await open();
      assert.deepEqual(await counts(), [0, 0], text);
    }
  });
  test('the agent is told of a cut by hand, not of a look', async () => {
    const hears = async () => until(await ask('Why?'), 'answered');
    await size(80);
    await hears();
    await cutTo(15);
    await size(70);
    await post('undo');
    await hears();
    assert.deepEqual(prompts.map((p) => /cut the video by hand/.test(p)), [false, true]);
  });
});

describe('what is learned from it', () => {
  const evidence = () => {
    const file = path.join(home, 'styles.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).evidence.map((e) => [e.path, e.value, ...Object.values(e.films)]) : [];
  };
  const exported = async () => {
    assert.equal((await post('export/start', { film: 'main', folder: temp(), name: 'x' })).status, 200);
    for (let i = 0; i < 200; i++) {
      const { job } = (await state()).export;
      if (job.status !== 'running') return assert.equal(job.status, 'done');
      await wait(10);
    }
    assert.fail('the export never ended');
  };
  test('is each value once, at an export, and also after the editor was closed', async () => {
    for (const v of [60, 70]) await size(v);
    await did({ 'captions.size': 80, 'titles.size': 140 });
    await did({ 'titles.size': 112 }); // back to how it was
    await did({ 'colors.accent': '#112233' });
    await did({ 'music.volume': 0.5 });
    await post('undo');
    assert.deepEqual(evidence(), []);
    await ed.close();
    await open();
    assert.equal((await post('export/start', { film: 'main', folder: 'nowhere', name: 'x' })).status, 400);
    assert.deepEqual(evidence(), [], 'an export that is refused is none');
    await exported();
    const want = [['colors.accent', '#112233', 1], ['captions.size', 80, 1]];
    assert.deepEqual(evidence(), want);
    await exported();
    assert.deepEqual(evidence(), want);
    await post('undo'); // the colour goes back: that is no choice of the old one
    await exported();
    await post('cut/redo');
    await exported();
    assert.deepEqual(evidence(), want);
    await size(90);
    await exported();
    assert.deepEqual(evidence(), [...want, ['captions.size', 90, 1]]);
  });
  test('is only what the person did, not what the agent did after it', async () => {
    await size(80);
    await post('edits/keep', { id: await edit(LOOK, lookFile(90)) });
    assert.deepEqual(evidence(), [['captions.size', 90, 1]]);
    await exported();
    await size(120);
    await size(90);
    await exported();
    assert.deepEqual(evidence(), [['captions.size', 90, 1]]);
  });
  test('is not lost under a long row of cuts', async () => {
    await size(80);
    for (let i = 0; i < 101; i++) await cutTo(19 - i / 10);
    await exported();
    assert.deepEqual(evidence(), [['captions.size', 80, 1]]);
  });
  test('waits while the styles file is broken, and stops no export', async () => {
    fs.writeFileSync(path.join(home, 'styles.json'), '{ broken');
    await size(80);
    await exported();
    fs.rmSync(path.join(home, 'styles.json'));
    await exported();
    assert.deepEqual(evidence(), [['captions.size', 80, 1]]);
  });
  test('is nothing in a film without a look of its own', async () => {
    fs.rmSync(path.join(root, LOOK));
    await exported();
    assert.deepEqual([evidence(), has(LOOK), has(STEPS)], [[], false, false]);
  });
});
