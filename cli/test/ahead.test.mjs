// Changes by hand while the server's news of them is on its way. The page's own file, run as it is, against a server
// that answers and tells its news when the test says so.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
for (const f of ['ahead', 'report-words']) fs.copyFileSync(fileURLToPath(new URL(`../../editor/src/editor/${f}.ts`, import.meta.url)), path.join(dir, `${f}.mts`));
const { createAhead } = await import(pathToFileURL(path.join(dir, 'ahead.mts')));
const { checks, copies, sorted, waits, written } = await import(pathToFileURL(path.join(dir, 'report-words.mts')));

const tick = () => new Promise((r) => setImmediate(r));
/** A film with one value. `seen` is every value the person was shown. */
function page(value, more = {}) {
  const p = { state: { rev: 'r0', value }, mine: [], seen: [], sent: [], refused: [] };
  const look = () => {
    const now = p.mine.at(-1) ?? p.state.value;
    if (now !== p.seen.at(-1)) p.seen.push(now);
  };
  const ahead = createAhead('r0', {
    send: (base, change) => new Promise((answer) => p.sent.push({ base, change, answer })),
    show: (all) => ((p.mine = all), look()),
    refuse: (e) => p.refused.push(e),
    patience: 40,
    ...more,
  });
  p.set = ahead.add;
  p.news = (rev, v) => {
    p.state = { rev, value: v };
    ahead.hear(rev); // before anything is painted, as in useAhead.ts
    look();
  };
  p.answer = async (a) => (p.sent.at(-1).answer(typeof a === 'string' ? { rev: a } : a), await tick());
  look();
  return p;
}

test('the value stays, whether the news comes before the answer or after it', async () => {
  for (const first of ['news', 'answer']) {
    const p = page(1);
    const done = p.set(2);
    if (first === 'news') p.news('r1', 2);
    await p.answer('r1');
    if (first === 'answer') p.news('r1', 2);
    assert.equal(await done, true);
    assert.deepEqual([p.seen, p.mine], [[1, 2], []]);
  }
});

test('late news of an older version does not bring the older value back', async () => {
  const p = page(1);
  void p.set(2);
  void p.set(3);
  await p.answer('r1');
  assert.equal(p.sent[1].base, 'r1');
  await p.answer('r2');
  p.news('r1', 2);
  assert.deepEqual(p.mine, [3]);
  p.news('r2', 3);
  assert.deepEqual([p.seen, p.mine], [[1, 2, 3], []]);
});

test('set back to what it was, it does not show the value in between again', async () => {
  const p = page(1);
  void p.set(2);
  void p.set(1);
  await p.answer('r1');
  await p.answer('r0');
  p.news('r1', 2);
  p.news('r0', 1);
  assert.deepEqual([p.seen, p.mine], [[1, 2, 1], []]);
});

test('the versions change again when the held changes are written', async () => {
  const p = page(1);
  void p.set(2);
  void p.set(3);
  await p.answer('held1');
  p.news('held1', 2);
  p.news('held2', 3);
  p.news('disk', 3); // the edit ended before the answer was here
  await p.answer('held2');
  assert.deepEqual([p.seen, p.mine], [[1, 2, 3], []]);
  void p.set(4);
  assert.equal(p.sent.at(-1).base, 'disk');
});

test('when an agent wrote the file in between, the change is made again on the new version', async () => {
  for (const first of ['news', 'refusal']) {
    const p = page(1);
    const done = p.set(2);
    if (first === 'news') p.news('agent', 1);
    await p.answer({ error: 'changed by something else' });
    if (first === 'refusal') (p.news('agent', 1), await tick());
    assert.deepEqual([p.sent.length, p.sent.at(-1).base], [2, 'agent']);
    await p.answer('r2');
    p.news('r2', 2);
    assert.equal(await done, true);
    assert.deepEqual([p.seen, p.refused], [[1, 2], []]);
  }
});

test('one that does not fit the new version is refused, and those made on top of it go too', async () => {
  const p = page(1, { fits: () => false });
  const done = p.set(2);
  void p.set(3);
  p.news('agent', 9);
  await p.answer({ error: 'no' });
  assert.equal(await done, false);
  assert.deepEqual([p.seen.at(-1), p.sent.length, p.refused, p.mine], [9, 1, ['no'], []]);
});

test('one that waited is not put on a version it was not made on', async () => {
  const p = page(1, { fits: () => false });
  void p.set(2);
  const done = p.set(3);
  p.news('r1', 2);
  p.news('agent', 9);
  await p.answer('r1');
  assert.equal(await done, false);
  assert.deepEqual([p.sent.length, p.seen.at(-1), p.refused.length], [1, 9, 1]);
});

test('a refusal takes back only what was refused, not what the server has and did not tell yet', async () => {
  const p = page(1);
  void p.set(2);
  const done = p.set(3);
  await p.answer('r1');
  await p.answer({ error: 'no' });
  assert.equal(await done, false);
  assert.deepEqual(p.seen, [1, 2, 3, 2]);
});

test('without a server nothing is tried again', async () => {
  const p = page(1);
  const done = p.set(2);
  p.news('agent', 1);
  await p.answer({ error: 'gone', lost: true });
  assert.equal(await done, false);
  assert.equal(p.sent.length, 1);
});

test('a change that changes nothing leaves nothing waiting', async () => {
  const p = page(1);
  void p.set(1);
  await p.answer('r0');
  assert.deepEqual(p.mine, []);
});

test('a newer value takes the place of one that has not gone yet', async () => {
  const p = page(1, { replaces: () => true });
  for (const v of [2, 3, 4]) void p.set(v);
  await p.answer('r1');
  assert.deepEqual(p.sent.map((s) => s.change), [2, 4]);
});

test('the report says what was checked, and which errors were there before', () => {
  const say = (built, fresh, old) => checks({ built, types: { fresh, old } }).map((c) => `${c.ok} ${c.say}`);
  assert.deepEqual(say(true, 0, 0), ['true The film builds', 'true No type errors']);
  assert.deepEqual(say(true, 0, 3), ['true The film builds', 'true No new type errors, 3 from before']);
  assert.deepEqual(say(false, 1, 2), ['false The film does not build', 'false 1 new type error, 2 from before']);
});

test('a comparison puts what is furthest off first, and counts read as sentences', () => {
  const row = (what, verdict) => ({ what, ref: '1', film: '2', verdict });
  const { close, apart, tally } = sorted([row('a', 'close'), row('b', 'near'), row('c', 'off')]);
  assert.deepEqual([close.map((r) => r.what), apart.map((r) => r.what), tally], [['a'], ['c', 'b'], '1 close, 1 near, 1 off']);
  assert.deepEqual([waits(1), waits(2)], ['1 change waits for this edit', '2 changes wait for this edit']);
  assert.deepEqual([written(0), written(1), written(2)], ['None of your changes were written after this edit', '1 of your changes was written after this edit', '2 of your changes were written after this edit']);
  assert.equal(copies(1), '1 frame looks the same as the reference. It has to go.');
});
