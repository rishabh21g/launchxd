// Cutting a person's video by hand: what is read, what is written, and the way back when an agent changes it too.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { createCuts, readCut, readWords } from '../editor/cuts.mjs';
import { startEditor } from '../editor/server.mjs';
import { cleanLook, readLook, writeLook } from '../editor/styles.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const MAIN = 'src/films/main';
const CUT = `${MAIN}/cut.ts`;
const SOURCE = "export const SOURCE = { src: 'footage/clip.mp4', seconds: 20, fps: 30, width: 1920, height: 1080, sound: true } as const;";
const file = (list) => `import type { Segment } from '../../kit';\n\n// const CUT = [] is what plays; don't read this one\n${SOURCE}\n\n// what plays\nexport const CUT: Segment[] = ${list};\n// the end\n`;
function film(list = '[{ from: 0, to: 20 }]') {
  const root = temp();
  fs.mkdirSync(path.join(root, MAIN), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'src/films.ts'), 'export const FILMS = {};\n');
  fs.writeFileSync(path.join(root, MAIN, 'Film.tsx'), 'one\ntwo\nexport const duration = cutFrames(CUT, FPS);\n');
  fs.writeFileSync(path.join(root, CUT), file(list));
  return root;
}
const read = (root, f = CUT) => fs.readFileSync(path.join(root, f), 'utf8');
const segments = (root) => readCut(root).segments;

describe('the cut in the file', () => {
  test('is read as an agent may write it, and never run', () => {
    for (const [list, want] of [
      ['[{ from: 0, to: 3.35 }, { from: 4.75, to: 20, speed: 2 }]', [{ from: 0, to: 3.35 }, { from: 4.75, to: 20, speed: 2 }]],
      ["[\n  // it's the opening; really\n  { from: 0, to: 2 }, /* ; */\n  { from: 5, to: SOURCE.seconds },\n] as const satisfies readonly Segment[]", [{ from: 0, to: 2 }, { from: 5, to: 20 }]],
      ['[[0, 1], [2, 3]]\n  .map(([a]) => a)', null],
      ['[0, 2]\n  .map((a) => ({ from: a, to: a + 1, speed: 1 }))', [{ from: 0, to: 1 }, { from: 2, to: 3 }]],
      ['process.exit(1)', null],
      ['[{ from: 5, to: 2 }]', null],
      ['[{ from: 0, to: 99 }]', null],
      ['CUT', null],
    ]) {
      const c = readCut(film(list));
      if (want) assert.deepEqual([c.segments, c.why], [want, null], list);
      else assert.ok(c.why && !c.segments.length, list);
    }
  });
  test('is there only when the film is the video itself', () => {
    const root = film();
    fs.writeFileSync(path.join(root, MAIN, 'Film.tsx'), 'export const duration = 900;\n');
    assert.equal(readCut(root), null);
    assert.equal(createCuts(root).state(), null);
  });
  test('is written back alone: everything round it stays', () => {
    for (const list of ['[{ from: 0, to: 20 }]', '[{ from: 0, to: 20 }] as const']) {
      const root = film(list);
      const cuts = createCuts(root);
      cuts.save({ base: cuts.state().rev, segments: [{ from: 0, to: 2, evil: 1 }, { from: 3, to: 9, speed: 1.5 }] });
      assert.equal(read(root), file(`[\n  { from: 0, to: 2 },\n  { from: 3, to: 9, speed: 1.5 },\n]${list.slice(21)}`));
    }
  });
  test('a list from another version, or one that cannot play, is refused', () => {
    const root = film();
    const cuts = createCuts(root);
    const { rev } = cuts.state();
    for (const bad of [[], [{ from: 0, to: 21 }], [{ from: -1, to: 2 }], [{ from: 0, to: '2' }], [{ from: 0, to: 1, speed: 0 }], 'x']) assert.throws(() => cuts.save({ base: rev, segments: bad }));
    fs.appendFileSync(path.join(root, CUT), '// changed\n');
    assert.throws(() => cuts.save({ base: rev, segments: [{ from: 0, to: 2 }] }), /changed by something else/);
    assert.match(read(root), /\/\/ changed/);
  });
  test('words and pauses come with a reason when there are none', () => {
    const root = film();
    assert.deepEqual(readWords(root), { words: [], silences: [], why: null });
    fs.mkdirSync(path.join(root, 'footage'));
    fs.writeFileSync(path.join(root, 'footage/NOTES.md'), '\nThere is no transcript: no speech was found in it. Captions and cutting by words are not available.\n');
    fs.writeFileSync(path.join(root, 'footage/silences.json'), '[{ "from": 1, "to": 2 }, { "from": 4 }]');
    assert.deepEqual(readWords(root), { words: [], silences: [{ from: 1, to: 2 }], why: 'no speech was found in it' });
  });
});

describe('the way back', () => {
  test('goes step by step, forward too, and outlives the editor', () => {
    const root = film();
    let cuts = createCuts(root);
    const save = (to) => cuts.save({ base: cuts.state().rev, segments: [{ from: 0, to }] });
    save(10);
    save(5);
    save(5); // nothing new is no step
    cuts = createCuts(root);
    assert.equal(cuts.state().undo, 2);
    cuts.undo();
    assert.equal(segments(root)[0].to, 10);
    cuts.undo();
    assert.deepEqual([segments(root)[0].to, cuts.state().undo, cuts.state().redo], [20, 0, 2]);
    cuts.redo();
    cuts.redo();
    assert.equal(segments(root)[0].to, 5);
    cuts.undo();
    save(7);
    assert.deepEqual([cuts.state().undo, cuts.state().redo], [2, 0], 'a new cut ends the way forward');
  });
  test('the note for the agent outlives the editor', () => {
    const root = film();
    const cuts = createCuts(root);
    assert.equal(cuts.told(), false);
    cuts.save({ base: cuts.state().rev, segments: [{ from: 0, to: 10 }] });
    assert.deepEqual([createCuts(root).told(), createCuts(root).told()], [true, false]);
  });
  test('a film with something after its cut says so', () => {
    const root = film();
    const is = (code) => (fs.writeFileSync(path.join(root, MAIN, 'Film.tsx'), code), createCuts(root).state().whole);
    assert.deepEqual([is('export const duration = cutFrames(CUT, FPS);\n'), is('export const duration: number = cutFrames(CUT, 30)'), is('export const duration = cutFrames(CUT, FPS) + 90;\n')], [true, true, false]);
  });
  test('waits while the list is not as it was left, and goes on once it is again', () => {
    const root = film();
    const cuts = createCuts(root);
    cuts.save({ base: cuts.state().rev, segments: [{ from: 0, to: 10 }] });
    const left = read(root);
    fs.writeFileSync(path.join(root, CUT), file('[{ from: 1, to: 9 }]'));
    assert.deepEqual([cuts.state().undo, cuts.last()], [0, 0]);
    assert.throws(() => cuts.undo());
    fs.writeFileSync(path.join(root, CUT), left);
    assert.equal(cuts.state().undo, 1);
  });
});

describe('cutting in the editor', () => {
  let root, home, ed, prompts, step;
  const agent = { name: 'Fake', async run(o) {
    prompts.push(o.prompt);
    return { ok: true, text: 'Done.', sessionId: 's', touched: [], error: null, ...(await step?.(o)) };
  } };
  const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
  const post = async (p, body = {}) => {
    const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  const state = async () => {
    const stop = new AbortController();
    const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie: ed.cookie }, signal: stop.signal });
    let s = '';
    for await (const d of r.body.pipeThrough(new TextDecoderStream())) if (/event: hello\ndata: .*\n\n/.test((s += d))) break;
    stop.abort();
    return JSON.parse(/event: hello\ndata: (.*)\n\n/.exec(s)[1]);
  };
  const until = async (id, want) => {
    for (let i = 0; i < 200; i++) {
      const e = (await state()).edits.find((x) => x.id === id);
      if (e?.status === want) return e;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(`never became ${want}`);
  };
  const save = async (to) => post('cut/save', { base: (await state()).cut.rev, segments: [{ from: 0, to }] });
  const ask = (request = 'Make it calmer') => post('edits', { request, film: 'main', frame: 0, fps: 30, selection: null });
  const write = (f, text) => () => {
    fs.writeFileSync(path.join(root, f), text);
    return { touched: [path.join(root, f)] };
  };
  beforeEach(async () => {
    root = film();
    prompts = [];
    step = null;
    home = temp();
    ed = await startEditor({ root, tools, agent, home, check: async () => [] });
  });
  afterEach(() => ed.close());

  test('a cut is saved, and one from an old page is refused', async () => {
    const { cut } = await state();
    assert.equal((await post('cut/save', { base: cut.rev, segments: [{ from: 0, to: 9 }] })).status, 200);
    assert.equal(segments(root)[0].to, 9);
    assert.equal((await post('cut/save', { base: cut.rev, segments: [{ from: 0, to: 3 }] })).status, 400);
    assert.equal(segments(root)[0].to, 9);
  });

  test('a split does not load the film again: it plays as before', async () => {
    const { cut, build } = await state();
    await post('cut/save', { base: cut.rev, segments: [{ from: 0, to: 7 }, { from: 7, to: 20 }] });
    await new Promise((r) => setTimeout(r, 400)); // longer than the watcher waits
    assert.equal((await state()).build.id, build.id);
    await save(7);
    await new Promise((r) => setTimeout(r, 400));
    assert.equal((await state()).build.id, build.id + 1, 'and a cut loads it once');
  });

  test('a cut waits while an agent writes, so its undo takes back only its own', async () => {
    let go;
    step = () => new Promise((r) => (go = () => r(write(`${MAIN}/Film.tsx`, 'new\nexport const duration = cutFrames(CUT, FPS);\n')())));
    const { id } = await ask();
    while (!go) await new Promise((r) => setTimeout(r, 5));
    assert.equal((await save(4)).held, true);
    assert.equal(segments(root)[0].to, 20);
    go();
    await until(id, 'ready');
    while ((await state()).held.count) await new Promise((r) => setTimeout(r, 5));
    assert.equal(segments(root)[0].to, 4);
    assert.equal((await post('edits/undo', { id })).status, 200);
    assert.equal(segments(root)[0].to, 4);
  });

  test('undo takes the newest change first, whoever made it', async () => {
    await save(15);
    step = write(`${MAIN}/Film.tsx`, 'new\nexport const duration = cutFrames(CUT, FPS);\n');
    await until((await ask()).id, 'ready');
    await new Promise((r) => setTimeout(r, 5));
    await save(12);
    assert.equal((await post('undo')).what, 'cut');
    assert.equal(segments(root)[0].to, 15);
    assert.equal((await post('undo')).what, 'edit');
    assert.match(read(root, `${MAIN}/Film.tsx`), /^one/);
    assert.equal((await post('undo')).what, 'cut');
    assert.equal(segments(root)[0].to, 20);
    assert.equal((await post('undo')).status, 400);
    await post('cut/redo');
    assert.equal(segments(root)[0].to, 15);
  });

  test('a change of the cut by the agent goes back, and the steps before it with it', async () => {
    await save(15);
    step = write(CUT, file('[{ from: 2, to: 6 }]'));
    await until((await ask()).id, 'ready');
    assert.equal((await state()).cut.undo, 0);
    assert.equal((await post('undo')).what, 'edit');
    assert.equal((await post('undo')).what, 'cut');
    assert.equal(segments(root)[0].to, 20);
  });

  test('a cut by hand on top of the agent’s does not stand in the way of undoing that, nor of the steps before it', async () => {
    await save(15);
    const agents = file('[{ from: 2, to: 6 }, /* the good part */ { from: 8, to: 9 }]');
    step = write(CUT, agents);
    await until((await ask()).id, 'ready');
    await new Promise((r) => setTimeout(r, 5));
    await save(5);
    assert.equal((await state()).cut.undo, 1);
    assert.equal((await post('undo')).what, 'cut');
    assert.equal(read(root), agents, 'word for word as the agent wrote it');
    assert.equal((await post('undo')).what, 'edit');
    assert.equal(segments(root)[0].to, 15);
    assert.equal((await post('undo')).what, 'cut');
    assert.equal(segments(root)[0].to, 20);
  });
  test('a change from outside that is put back is seen both times', async () => {
    await save(9);
    const mine = read(root);
    const { build } = await state();
    const builds = async (n) => {
      for (let i = 0; i < 200 && (await state()).build.id < build.id + n; i++) await new Promise((r) => setTimeout(r, 10));
      assert.equal((await state()).build.id, build.id + n);
    };
    await new Promise((r) => setTimeout(r, 400)); // the watcher has seen the cut
    fs.writeFileSync(path.join(root, CUT), file('[{ from: 1, to: 9 }]'));
    await builds(1);
    fs.writeFileSync(path.join(root, CUT), mine);
    await builds(2);
  });

  test('the agent hears once that the video was cut by hand', async () => {
    await save(15);
    await until((await ask()).id, 'answered');
    await until((await ask()).id, 'answered');
    assert.deepEqual(prompts.map((p) => /cut the video by hand/.test(p)), [true, false]);
  });

  const FILMTSX = `${MAIN}/Film.tsx`;
  const wire = () => {
    fs.writeFileSync(path.join(root, FILMTSX), `import { LOOK } from './look';\n${read(root, FILMTSX)}`);
    writeLook(root, {});
  };
  test('a style is saved from one film and used at once, without an agent, and goes back', async () => {
    assert.match((await post('style/save', { name: 'Mine' })).error, /in its own code/);
    wire();
    writeLook(root, { captions: { show: true, size: 80 } });
    await post('cut/habits', { habits: { pause: 1.2, breath: 0.2, fillers: ['like'] } });
    assert.equal((await post('style/save', { name: 'Mine' })).status, 200);
    const [style] = (await state()).styles.styles;
    assert.deepEqual([style.look.captions.size, style.look.cutting.pause], [80, 1.2]);
    writeLook(root, {});
    await post('cut/habits', { habits: {} });
    await post('style/use', { id: style.id });
    const id = (await state()).edits.at(-1).id;
    await until(id, 'ready');
    assert.deepEqual([readLook(root).look.captions.size, (await state()).styles.habits.pause, prompts.length], [80, 1.2, 0]);
    assert.equal((await post('undo')).what, 'edit');
    assert.equal(readLook(root).look.captions.size, 58);
  });
  test('how this film was cut steps aside for a style, and comes back with its undo', async () => {
    wire();
    await post('style/save', { name: 'Mine' });
    writeLook(root, { captions: { size: 90 } });
    await post('cut/habits', { habits: { pause: 2.5 } });
    const pause = async () => (await state()).styles.habits.pause;
    await post('style/use', { id: (await state()).styles.styles[0].id });
    await until((await state()).edits.at(-1).id, 'ready');
    assert.equal(await pause(), 0.6);
    await post('undo');
    assert.equal(await pause(), 2.5);
  });
  test('a film that does not read its look yet is connected by the agent', async () => {
    wire();
    await post('style/save', { name: 'Mine' });
    const [style] = (await state()).styles.styles;
    fs.writeFileSync(path.join(root, FILMTSX), 'one\nexport const duration = cutFrames(CUT, FPS);\n');
    fs.rmSync(path.join(root, MAIN, 'look.ts'));
    step = write(FILMTSX, "import { LOOK } from './look';\nexport const duration = cutFrames(CUT, FPS);\n");
    await post('style/use', { id: style.id });
    const e = await until((await state()).edits.at(-1).id, 'ready');
    assert.match(prompts[0], /does not read that file yet/);
    assert.deepEqual(e.files.map((f) => f.path).sort(), [FILMTSX, `${MAIN}/look.ts`]);
    await post('undo');
    assert.equal(fs.existsSync(path.join(root, MAIN, 'look.ts')), false);
  });
  test('what is kept three times is offered, a style that is used is not, and nothing is saved by itself', async () => {
    wire();
    for (const size of [80, 60, 80, 60, 80]) {
      step = () => (writeLook(root, { captions: { size } }), { touched: [path.join(root, MAIN, 'look.ts')] });
      const { id } = await ask();
      await until(id, 'ready');
      await post('edits/keep', { id });
    }
    const { styles } = await state();
    assert.deepEqual([styles.suggestions.length, styles.styles.length], [1, 0]);
    assert.match(styles.suggestions[0].say, /caption size to 80/);
    await post('style/approve', { id: styles.suggestions[0].id, style: 'Mine' });
    const now = (await state()).styles;
    assert.deepEqual([now.suggestions.length, now.styles[0].look], [0, cleanLook({ captions: { size: 80 } })]);
  });
  test('cutting pauses the same way three times is a habit', async () => {
    await post('cut/habits', { habits: { pause: 1, breath: 0.15, fillers: ['um', 'uh', 'er', 'erm', 'hmm'] } });
    for (let i = 0; i < 3; i++) await post('cut/used', { kinds: ['pause'] });
    assert.deepEqual((await state()).styles.suggestions.map((s) => s.say), ['You set the shortest pause to cut to 1 second 3 times in one film.']);
  });
  test('what was not used for a cut is no habit', async () => {
    await post('cut/habits', { habits: { pause: 1, breath: 0.15, fillers: ['like'] } });
    for (let i = 0; i < 3; i++) await post('cut/used', { kinds: ['filler'] });
    assert.deepEqual((await state()).styles.suggestions.map((s) => s.say), ['You chose these filler words to cut: like, 3 times in one film.']);
  });
  test('a styles file that cannot be read stops nothing else', async () => {
    fs.writeFileSync(path.join(home, 'styles.json'), '{ broken');
    const { styles } = await state();
    assert.match(styles.problem, /not valid JSON/);
    assert.equal((await save(9)).status, 200);
    assert.equal(fs.readFileSync(path.join(home, 'styles.json'), 'utf8'), '{ broken');
  });
});
