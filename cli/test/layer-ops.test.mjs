// What the timeline does to layers. The page's own file, run as it is: it is plain arithmetic with types.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.copyFileSync(path.join(repo, 'skills/launchxd/kit/src/kit/footage-time.ts'), path.join(dir, 'time.mts'));
fs.writeFileSync(path.join(dir, 'ops.mts'), fs.readFileSync(path.join(repo, 'editor/src/editor/layer-ops.ts'), 'utf8').replace(/'[^']*footage-time'/, "'./time.mts'"));
const { applyChanges, clipsHeight, moveLayer, nudgeLayer, packRows, places, ROW, rowsIn, snapPoints, trimLayer } = await import(pathToFileURL(path.join(dir, 'ops.mts')));

const clock = { fps: 30, seconds: 20 };
// film: 0..120 is 0 to 4 s, 120..180 is 6 to 10 s at double speed, 180..420 is 12 to 20 s
const CUT = [{ from: 0, to: 4 }, { from: 6, to: 10, speed: 2 }, { from: 12, to: 20 }];
const whole = [{ from: 0, to: 20 }];
const place = (layer, cut = CUT, i = 0) => places(cut, layer, 30)[i];

test('a layer shows where its moment plays, and only its own ends can be pulled', () => {
  assert.deepEqual(places(CUT, { from: 1, to: 2 }, 30), [{ start: 30, end: 60, from: 1, to: 2, starts: true, ends: true }]);
  assert.deepEqual(places(CUT, { from: 4.5, to: 5.5 }, 30), [], 'all of it is cut out');
  assert.deepEqual(places(CUT, { from: 5, to: 8 }, 30), [{ start: 120, end: 150, from: 6, to: 8, starts: true, ends: true }], 'it comes in where the part does');
  const moved = [{ from: 0, to: 5 }, { from: 10, to: 12 }, { from: 5, to: 8 }];
  assert.deepEqual(places(moved, { from: 4, to: 7 }, 30).map(({ start, end, starts, ends }) => [start, end, starts, ends]), [[120, 150, true, false], [210, 270, false, true]]);
});

test('a moved layer keeps its length and the moment that is held stays under the pointer', () => {
  assert.deepEqual(moveLayer({ from: 1, to: 2 }, CUT, 45, 75, clock), { from: 2, to: 3 });
  // 30 frames of a part at double speed are two seconds of the video
  assert.deepEqual(moveLayer({ from: 6, to: 7 }, CUT, 120, 150, clock), { from: 8, to: 9 });
  // over a cut: held half a second in, it is still held half a second in
  assert.deepEqual(moveLayer({ from: 1, to: 2 }, CUT, 45, 210, clock), { from: 12.5, to: 13.5 });
  // it begins in a part that was cut out: a frame's move is a frame's move, with no jump to where it shows first
  assert.deepEqual(moveLayer({ from: 11, to: 14 }, CUT, 195, 225, clock), { from: 12, to: 15 });
  assert.deepEqual(moveLayer({ from: 1, to: 3 }, CUT, 60, -90, clock), { from: 0, to: 2 });
  assert.deepEqual(moveLayer({ from: 15, to: 18 }, CUT, 270, 9999, clock), { from: 17, to: 20 });
});

test('an edge is trimmed through the cut, inside the video and never to nothing', () => {
  const layer = { from: 1, to: 3 };
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'to', -30, clock), { from: 1, to: 2 });
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'from', -999, clock), { from: 0, to: 3 });
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'to', 45, clock), { from: 1, to: 7 }, 'over the cut, into the faster part');
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'to', 9999, clock), { from: 1, to: 20 });
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'to', -999, clock), { from: 1, to: 1.1 });
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'from', 999, clock), { from: 2.9, to: 3 });
  const late = { from: 3, to: 4 };
  assert.deepEqual(trimLayer(late, CUT, place(late), 'to', 0, clock), late, 'an end at a cut is the end of the part before it');
});

test('an edge that was cut out is pulled from where it shows, and the layer never leaves the film', () => {
  const layer = { from: 5, to: 8 };
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'from', 15, clock), { from: 7, to: 8 });
  assert.deepEqual(trimLayer(layer, CUT, place(layer), 'from', -30, clock), { from: 3, to: 8 });
  const short = trimLayer(layer, CUT, place(layer), 'to', -999, clock);
  assert.ok(places(CUT, short, 30).length, `${JSON.stringify(short)} still plays`);
  const join = { points: [6], near: 0.5 };
  assert.equal(trimLayer(layer, CUT, place(layer), 'to', -999, clock, join).to, 6.067, 'nor is it drawn out of it');
  assert.deepEqual(moveLayer({ from: 7, to: 7.1 }, CUT, 136.35, 120.3, clock, { points: [6], near: 0.2 }), { from: 5.93, to: 6.03 }, 'its end is nearer, but then nothing of it would play');
});

test('an edge stops where the film goes back in the video', () => {
  const moved = [{ from: 10, to: 14 }, { from: 2, to: 6 }];
  const layer = { from: 11, to: 13 };
  assert.deepEqual(trimLayer(layer, moved, place(layer, moved), 'to', 90, clock), { from: 11, to: 14 });
  const second = { from: 3, to: 5 };
  assert.deepEqual(trimLayer(second, moved, place(second, moved), 'from', -120, clock), { from: 2, to: 5 });
});

test('edges are drawn to what is near and still plays, by either end, and not past the video', () => {
  const points = snapPoints(CUT, 30, 60, [{ from: 3.2, to: 4.7 }], [{ from: 13, to: 14 }]);
  assert.equal(points[0], 2, 'the playhead');
  for (const t of [4, 6, 10, 12, 3.2, 13, 14]) assert.ok(points.includes(t), `${t}`);
  assert.ok(!points.includes(4.7), 'a word that was cut out is nowhere to be seen');
  const pull = { points: [3.2], near: 0.1 };
  assert.deepEqual(moveLayer({ from: 1, to: 2 }, CUT, 45, 79, clock, pull), { from: 2.2, to: 3.2 }, 'its end');
  assert.deepEqual(moveLayer({ from: 1, to: 2 }, CUT, 45, 109, clock, pull), { from: 3.2, to: 4.2 }, 'its beginning');
  assert.deepEqual(moveLayer({ from: 1, to: 2 }, CUT, 45, 90, clock, pull), { from: 2.5, to: 3.5 }, 'too far');
  assert.equal(trimLayer({ from: 1, to: 2 }, CUT, place({ from: 1, to: 2 }), 'to', 34, clock, pull).to, 3.2);
  // near is what it looks like on the timeline: twice as many seconds where it plays twice as fast
  assert.equal(trimLayer({ from: 6, to: 7 }, CUT, place({ from: 6, to: 7 }), 'to', 13, clock, { points: [8], near: 0.08 }).to, 8);
});

test('a nudge is a frame, and goes on over what was cut out', () => {
  assert.deepEqual(nudgeLayer({ from: 1, to: 2 }, CUT, 3, clock), { from: 1.1, to: 2.1 });
  assert.deepEqual(nudgeLayer({ from: 6, to: 7 }, CUT, 3, clock), { from: 6.2, to: 7.2 });
  assert.deepEqual(nudgeLayer({ from: 0, to: 2 }, CUT, -10, clock), { from: 0, to: 2 });
  const gone = nudgeLayer({ from: 3.98, to: 4.48 }, CUT, 1, clock);
  assert.deepEqual(gone, { from: 5.567, to: 6.067 });
  const back = nudgeLayer({ from: 5.52, to: 6.02 }, CUT, -1, clock);
  assert.deepEqual(back, { from: 3.967, to: 4.467 });
  const end = [{ from: 0, to: 4 }];
  assert.deepEqual(nudgeLayer({ from: 3.98, to: 5 }, end, 1, clock), { from: 3.98, to: 5 }, 'nothing plays after it');
});

const block = (id, ...spans) => ({ id, spans: spans.map(([start, end]) => ({ start, end })) });
const rows = (packed) => Object.fromEntries([...packed].map(([id, r]) => [id, r.row]));

test('layers take as few rows as they can, and one that is in two places keeps both free', () => {
  assert.deepEqual(rows(packRows([block('c', [20, 30]), block('a', [0, 10]), block('b', [5, 20])])), { a: 0, b: 1, c: 0 });
  assert.deepEqual(rows(packRows([block('a', [0, 10], [40, 50]), block('b', [42, 60]), block('c', [10, 40])])), { a: 0, b: 1, c: 0 });
  assert.deepEqual(rows(packRows([block('gone')])), {});
});

test('moving one layer leaves the rows of the others alone', () => {
  const was = packRows([block('a', [0, 10]), block('b', [20, 30]), block('c', [22, 40])]);
  assert.deepEqual(rows(was), { a: 0, b: 0, c: 1 });
  // laid out anew, a would come first and push b down
  const next = packRows([block('a', [18, 28]), block('b', [20, 30]), block('c', [32, 40])], was);
  assert.equal(next.get('b').row, 0);
  assert.equal(next.get('a').row, 1);
  assert.equal(rowsIn(next), 2);
  // what is left when one goes closes up
  assert.deepEqual(rows(packRows([block('c', [22, 40])], was)), { c: 0 });
});

test('the clips stay usable whatever the number of rows', () => {
  assert.equal(clipsHeight(89, 0), 89, 'no layers: all of it');
  assert.equal(clipsHeight(89, 1), 89 - ROW);
  assert.equal(clipsHeight(89, 40), 56);
  assert.ok(89 - clipsHeight(89, 40) >= ROW, 'and a row can be seen');
  assert.equal(clipsHeight(400, 40), 160);
  assert.equal(places(whole, { from: 1, to: 2 }, 30).length, 1);
});

test('a layer the server has already is not added a second time', () => {
  const layer = { id: 'a', kind: 'title', name: 'A', text: 'A', from: 0, to: 1 };
  assert.deepEqual(applyChanges([layer], [{ do: 'add', layer }]), [layer]);
});
