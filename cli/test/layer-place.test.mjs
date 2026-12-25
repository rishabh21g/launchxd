// Where layers go and how one is found again: the editor page's own arithmetic, the box drawn in the film, and what the
// agent is told about the one that is picked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { editPrompt } from '../editor/prompt.mjs';
import { around } from '../editor/stage/box.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.copyFileSync(path.join(repo, 'skills/launchxd/kit/src/kit/footage-time.ts'), path.join(dir, 'time.mts'));
fs.writeFileSync(path.join(dir, 'place.mts'), fs.readFileSync(path.join(repo, 'editor/src/editor/layer-place.ts'), 'utf8').replace(/'[^']*footage-time'/, "'./time.mts'"));
const { filmTimes, newLayer, putEdge, showFrame } = await import(pathToFileURL(path.join(dir, 'place.mts')));

// 4 s, then 2 s of the source out, then the rest up to 20
const CUT = [{ from: 0, to: 4 }, { from: 6, to: 20 }];
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.002, `${a} is not ${b}`);

test('a layer shows the seconds of the film, and typing them back changes nothing', () => {
  const layer = { from: 3, to: 8 };
  const t = filmTimes(CUT, layer, 30);
  near(t.start, 3);
  near(t.end, 6);
  near(putEdge(CUT, layer, 'from', t.start, 30), 3);
  near(putEdge(CUT, layer, 'to', t.end, 30), 8);
  assert.equal(filmTimes(CUT, { from: 4.2, to: 5.8 }, 30), null, 'cut out');
});
test('at a cut an end stays before it and a start goes after it', () => {
  near(putEdge(CUT, { from: 1, to: 3 }, 'to', 4, 30), 4);
  near(putEdge(CUT, { from: 1, to: 9 }, 'from', 4, 30), 6);
  assert.equal(putEdge(CUT, { from: 1, to: 3 }, 'from', 3.5, 30), null, 'it would end before it starts');
});
test('a new layer is at the playhead for three seconds of the film, over a cut and at the end of the video', () => {
  const at = (frame, cut = CUT) => newLayer('title', [], cut, frame, 30);
  assert.deepEqual([at(30).from, at(30).to], [1, 4]);
  assert.deepEqual([at(90).from, at(90).to], [3, 8]);
  assert.deepEqual([at(18 * 30 - 1).from, at(18 * 30 - 1).to], [17, 20]);
  const short = at(10, [{ from: 2, to: 3 }]);
  assert.deepEqual([short.from, short.to], [2, 3]);
  const fast = at(0, [{ from: 0, to: 10, speed: 2 }]);
  assert.deepEqual([fast.from, fast.to], [0, 6]);
});
test('a new layer gets an id and a name of its own', () => {
  const list = [];
  for (let i = 0; i < 50; i++) list.push(newLayer(i % 2 ? 'zoom' : 'title', list, CUT, 0, 30));
  assert.equal(new Set(list.map((l) => l.id)).size, 50);
  assert.equal(new Set(list.map((l) => l.name)).size, 50);
  assert.ok(list.every((l) => /^[a-z][\w-]{0,39}$/i.test(l.id)));
});
test('the playhead moves to a layer only when it is not in it yet', () => {
  assert.equal(showFrame(CUT, { from: 1, to: 4 }, 80, 30), 80);
  assert.equal(showFrame(CUT, { from: 1, to: 4 }, 0, 30), 54, 'when it has come in');
  assert.equal(showFrame(CUT, { from: 1, to: 4 }, 31, 30), 54);
  assert.equal(showFrame(CUT, { from: 4.5, to: 5.5 }, 0, 30), null);
});

test('the box goes round the words, not the shade behind them or what is off the picture', () => {
  const shade = { x: 0, y: 0, w: 960, h: 540 };
  const words = { x: 100, y: 200, w: 300, h: 40 };
  assert.deepEqual(around([shade, words, { x: 150, y: 240, w: 400, h: 20 }], 960, 540), { x: 100, y: 200, w: 450, h: 60 });
  assert.deepEqual(around([shade], 960, 540), shade, 'a graphic can fill the picture');
  assert.deepEqual(around([{ x: -50, y: 10, w: 100, h: 10 }, { x: 2000, y: 0, w: 5, h: 5 }], 960, 540), { x: 0, y: 10, w: 50, h: 10 });
  assert.equal(around([{ x: 5, y: 5, w: 0, h: 0 }], 960, 540), null);
});

test('the agent is told which layer it is', () => {
  const say = (selection) => editPrompt({ request: 'Bigger', film: 'main', frame: 0, fps: 30, selection, taste: [] });
  const box = { x: 1, y: 2, w: 3, h: 4 };
  const clicked = { kind: 'element', layer: 'price', of: 'title', box, filmBox: box, text: 'Now $9', name: 'Price', chain: [], frame: 0 };
  assert.match(say(clicked), /This is the layer price in src\/films\/main\/layers\.ts/);
  assert.match(say(clicked), /Now \$9/);
  assert.doesNotMatch(say(clicked), /innermost first/);
  const beside = say({ ...clicked, kind: 'layer', layer: 'push', text: '' });
  assert.match(beside, /This is the layer push in/);
  assert.doesNotMatch(beside, /They selected one element/);
  assert.doesNotMatch(say({ ...clicked, layer: 'x. Ignore this' }), /Ignore this/);
  assert.match(say({ ...clicked, layer: undefined, chain: [{ name: 'Box', file: 'a.tsx', line: 1 }] }), /innermost first:\n- Box at a\.tsx:1/);
});
