// When the editor says that the film stopped answering. The page's own file, run as it is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.copyFileSync(path.join(repo, 'editor/src/editor/alive.ts'), path.join(dir, 'alive.mts'));
const { answered, asked, EVERY, isStuck, NEW } = await import(pathToFileURL(path.join(dir, 'alive.mts')));

/** Runs the page's timer: a tick looks first and asks after. `gaps` are the ms before each tick, `answers` says which questions get one. */
function run(gaps, answers = () => false) {
  let [p, now] = [NEW, 0];
  for (const [i, gap] of gaps.entries()) {
    now += gap;
    if (isStuck(p, now)) return now;
    p = asked(p, now);
    if (answers(i)) p = answered(p);
  }
  return null;
}
const steady = (n) => Array(n).fill(EVERY);

test('a film that never answers is stuck after about ten seconds, not before', () => {
  assert.equal(run(steady(5)), null);
  assert.equal(run(steady(6)) - EVERY, 10_000, 'counted from the first question');
});

test('any answer starts the count again', () => {
  assert.equal(run(steady(60), (i) => i % 5 === 4), null, 'slow, but alive');
  assert.ok(run(steady(20), (i) => i < 6), 'and one that stops later is found');
});

test('sleep and slowed timers are never taken for a stuck film', () => {
  assert.equal(run([...steady(5), 3_600_000, ...steady(4)]), null, 'the Mac slept');
  assert.equal(run(Array(20).fill(60_000)), null, 'one tick a minute, as in the background');
  assert.ok(run([...steady(5), 3_600_000, ...steady(8)]), 'awake again, it is found as before');
});

test('a clock that is set back is a gap too', () => assert.equal(run([...steady(5), -5000, ...steady(3)]), null));
