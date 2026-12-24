// How the page reads a transcript. Its own file, run as it is: it only imports types.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.copyFileSync(fileURLToPath(new URL('../../editor/src/editor/transcript-ops.ts', import.meta.url)), path.join(dir, 'ops.mts'));
const { cutRange, sentences, stamp, wordAt } = await import(pathToFileURL(path.join(dir, 'ops.mts')));

/** Words of 0.4 s, one every half second; a number is a longer wait. */
const say = (...items) => {
  let at = 0;
  return items.flatMap((x) => {
    if (typeof x === 'number') return void (at += x) ?? [];
    at += 0.5;
    return [{ text: x, from: at - 0.5, to: at - 0.1 }];
  });
};

test('a sentence ends at its mark, also inside a quote, and not at a comma or a number', () => {
  assert.deepEqual(sentences(say('Well,', 'it', 'costs', '3.5', 'now.', 'Really?', 'He', 'said', '“go!”', 'So…', 'yes')), [{ from: 0, to: 4 }, { from: 5, to: 5 }, { from: 6, to: 8 }, { from: 9, to: 9 }, { from: 10, to: 10 }]);
  assert.deepEqual(sentences([]), []);
});

test('a sentence without a mark ends at a gap over a second, or at 40 words', () => {
  assert.deepEqual(sentences(say('one', 'two', 1, 'three', 0.8, 'four')), [{ from: 0, to: 1 }, { from: 2, to: 3 }]);
  assert.deepEqual(sentences(say(...Array(95).fill('la'))), [{ from: 0, to: 39 }, { from: 40, to: 79 }, { from: 80, to: 94 }]);
});

test('the word at a second is found, and none in a pause', () => {
  const words = say('one', 'two', 3, 'three');
  assert.deepEqual([0, 0.45, 0.5, 0.95, 2, 4, 9].map((s) => wordAt(words, s)), [0, 0, 1, 1, -1, 2, -1]);
  assert.equal(wordAt([], 1), -1);
  assert.equal(wordAt([{ text: 'late', from: 2, to: 3 }], 1), -1);
});

test('a cut goes from the first word to the last, and takes the pause beside a word that is cut already', () => {
  const words = say('one', 2, 'two', 'three', 3, 'four');
  const gone = (...cut) => (i) => cut.includes(i);
  assert.deepEqual(cutRange(words, { from: 1, to: 2 }, gone()), { from: 2.5, to: 3.4 });
  assert.deepEqual(cutRange(words, { from: 1, to: 2 }, gone(0, 3)), { from: 0.4, to: 6.5 });
  assert.deepEqual(cutRange(words, { from: 0, to: 3 }, gone(0, 1, 2, 3)), { from: 0, to: 6.9 });
});

test('a time has hours only when it needs them', () => {
  assert.deepEqual([0, 65.9, 3725].map(stamp), ['0:00', '1:05', '1:02:05']);
});
