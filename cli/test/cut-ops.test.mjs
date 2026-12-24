// What the timeline does to a cut. The page's own file, run as it is: it is plain arithmetic with types.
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
fs.writeFileSync(path.join(dir, 'ops.mts'), fs.readFileSync(path.join(repo, 'editor/src/editor/cut-ops.ts'), 'utf8').replace(/'[^']*footage-time'/, "'./time.mts'"));
const { cutFrames, placeCut, runOn } = await import(pathToFileURL(path.join(dir, 'time.mts')));
const { carry, edges, findCuts, move, partAt, plays, removeFrames, removeSource, restoreSource, split, tidy, trim, trimToFrame } = await import(pathToFileURL(path.join(dir, 'ops.mts')));

const clock = { fps: 30, seconds: 20 };
const CUT = [{ from: 0, to: 4 }, { from: 6, to: 10, speed: 2 }, { from: 12, to: 20 }];

test('a split changes nothing that plays, at any frame, also in a faster part', () => {
  for (const frame of [1, 60, 119, 121, 150, 179, 200, 419]) {
    const next = split(CUT, frame, 30);
    assert.equal(next.length, 4, `frame ${frame}`);
    assert.equal(cutFrames(next, 30), cutFrames(CUT, 30));
    assert.ok(placeCut(next, 30).some((p) => p.start === frame), `a part starts at frame ${frame}`);
  }
  for (const frame of [0, 120, 180, 420, 999]) assert.equal(split(CUT, frame, 30), CUT, 'there is a cut already');
  assert.deepEqual(runOn(split(CUT, 60, 30)), CUT, 'and it plays straight through');
});

test('an edge is pulled in and out, never past what is there and never over the part beside it', () => {
  assert.deepEqual(trim(CUT, 0, 'to', 3, clock)[0], { from: 0, to: 3 });
  assert.deepEqual(trim(CUT, 0, 'to', 9, clock)[0], { from: 0, to: 6 });
  assert.deepEqual(trim(CUT, 1, 'from', 1, clock)[1], { from: 4, to: 10, speed: 2 });
  assert.deepEqual(trim(CUT, 2, 'to', 99, clock)[2], { from: 12, to: 20 });
  assert.ok(trim(CUT, 0, 'to', -5, clock)[0].to > 0.03, 'a frame of it is left');
  const moved = [{ from: 10, to: 12 }, { from: 2, to: 4 }];
  assert.deepEqual(trim(moved, 1, 'from', 0, clock)[1], { from: 0, to: 4 }, 'the part before it is another stretch');
});

test('the beginning or the end of a part goes at the playhead', () => {
  assert.deepEqual(trimToFrame(CUT, 'from', 30, clock)[0], { from: 1, to: 4 });
  assert.deepEqual(trimToFrame(CUT, 'to', 150, clock)[1], { from: 6, to: 8, speed: 2 });
  assert.equal(trimToFrame(CUT, 'from', 120, clock), CUT);
});

test('a marked stretch goes, over several parts', () => {
  const next = removeFrames(CUT, 60, 150, 30);
  assert.deepEqual(next, [{ from: 0, to: 2 }, { from: 8, to: 10, speed: 2 }, { from: 12, to: 20 }]);
  assert.equal(cutFrames(next, 30), cutFrames(CUT, 30) - 90);
  assert.deepEqual(removeFrames(CUT, 0, 9999, 30), []);
});

test('words go wherever they play, and come back where they were', () => {
  const whole = [{ from: 0, to: 20 }];
  const cut = removeSource(whole, [{ from: 8, to: 9 }, { from: 3, to: 4 }, { from: 3.5, to: 4.2 }], 30);
  assert.deepEqual(cut, [{ from: 0, to: 3 }, { from: 4.2, to: 8 }, { from: 9, to: 20 }]);
  assert.deepEqual(restoreSource(restoreSource(cut, { from: 3, to: 4.2 }, 30), { from: 8, to: 9 }, 30), whole);
  assert.deepEqual(restoreSource(cut, { from: 3.4, to: 3.8 }, 30)[1], { from: 3.4, to: 3.8 });
  assert.deepEqual(restoreSource([{ from: 5, to: 9 }], { from: 1, to: 2 }, 30), [{ from: 1, to: 2 }, { from: 5, to: 9 }]);
  assert.deepEqual(restoreSource(cut, { from: 5, to: 6 }, 30), cut, 'what plays is not doubled');
  assert.deepEqual(removeSource([{ from: 5, to: 6 }, { from: 0, to: 6 }], [{ from: 5, to: 6 }], 30), [{ from: 0, to: 5 }]);
  const joined = [{ from: 0, to: 3 }, { from: 3.001, to: 6 }];
  assert.deepEqual(restoreSource(joined, { from: 1, to: 5 }, 30), joined, 'a millisecond between two parts is a split, not something cut');
  // a part played later keeps its place, and its speed
  assert.deepEqual(restoreSource([{ from: 10, to: 12, speed: 2 }, { from: 0, to: 3 }], { from: 12, to: 13 }, 30), [{ from: 10, to: 13, speed: 2 }, { from: 0, to: 3 }]);
});

test('a part moves to any gap', () => {
  const [a, b, c] = CUT;
  assert.deepEqual(move(CUT, 0, 3), [b, c, a]);
  assert.deepEqual(move(CUT, 2, 0), [c, a, b]);
  assert.deepEqual(move(CUT, 0, 2), [b, a, c]);
  for (const gap of [1, 2]) assert.equal(move(CUT, 1, gap), CUT);
});

test('parts and frames find each other', () => {
  assert.deepEqual(edges(CUT, 30), [0, 120, 180, 420]);
  assert.deepEqual([0, 119, 120, 419, 5000].map((f) => partAt(CUT, f, 30)), [0, 0, 1, 2, 2]);
  assert.deepEqual(tidy([{ from: 1, to: 1.01 }, { from: 2, to: 1 }, { from: 3, to: 4 }], 30), [{ from: 3, to: 4 }]);
});

test('the playhead stays on its moment when something else is cut', () => {
  const whole = [{ from: 0, to: 20 }];
  const cut = removeSource(whole, [{ from: 2, to: 5 }], 30);
  assert.equal(carry(whole, cut, 300, 30), 210);
  assert.equal(carry(cut, whole, 210, 30), 300);
  assert.equal(carry(whole, cut, 100, 30), 60, 'cut out: the first moment after it');
  assert.equal(carry(whole, [{ from: 0, to: 5 }], 500, 30), 149, 'nothing after it: the end');
  for (const f of [0, 45, 119, 130, 419]) assert.equal(carry(CUT, split(CUT, 45, 30), f, 30), f);
  assert.equal(carry(CUT, move(CUT, 0, 3), 30, 30), 330);
  assert.equal(carry(CUT, move(CUT, 0, 3).slice(0, 2), 30, 30), 0, 'its part is gone: the next part of the film');
});

test('pauses and fillers are found with a breath left, and only while they still play', () => {
  const words = [['So', 0.5, 0.9], ['Um,', 1, 1.3], ['we', 1.31, 1.5], ['uh', 1.5, 1.7], ['ship', 1.7, 2]].map(([text, from, to]) => ({ text, from, to }));
  const silences = [{ from: 0, to: 0.5 }, { from: 2, to: 3 }, { from: 5, to: 5.4 }, { from: 7, to: 9 }];
  const habits = { pause: 0.5, breath: 0.15, fillers: ['um', 'uh'] };
  const found = findCuts([{ from: 0, to: 6 }], words, silences, habits);
  assert.deepEqual(found.map((f) => [f.kind, f.from, f.to, f.tight]), [['pause', 0, 0.35, false], ['filler', 1, 1.3, false], ['filler', 1.5, 1.7, true], ['pause', 2.15, 2.85, false]]);
  const cut = removeSource([{ from: 0, to: 6 }], found, 30);
  assert.deepEqual(findCuts(cut, words, silences, habits), [], 'cut once, they are not offered again');
  assert.ok(!plays(cut, words[1]) && plays(cut, words[2]));
});

test('every part that is left has a frame of its own, wherever it lies, so its place in the list is its place in the film', () => {
  for (let n = 0; n < 3000; n++) {
    const cut = [{ from: 0, to: Math.round(1000 + n * 1.7) / 1000 }, { from: 10, to: 10.033 }, { from: 12, to: 14 }];
    const left = tidy(cut, 30);
    assert.equal(placeCut(left, 30).length, left.length, `${n}`);
    const pulled = trim(cut, 1, 'to', 10, clock);
    assert.equal(placeCut(pulled, 30).length, 3, `trimmed to the least, ${n}`);
  }
});
test('many parts shorter than a frame are dropped until each one left has its own', () => {
  const tiny = Array.from({ length: 60 }, (_, i) => ({ from: i, to: i + 0.012 + (i % 5) / 100 }));
  const left = tidy(tiny, 30);
  assert.ok(left.length > 0 && left.length < 60);
  assert.equal(placeCut(left, 30).length, left.length);
});
