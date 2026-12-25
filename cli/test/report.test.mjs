// What a finished edit is reported with, and the comparison with a reference: no rendering and no Python.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { createCompare, toHear } from '../editor/report.mjs';

const made = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const MATCH = {
  rows: [
    { what: 'length', ref: 12.5, new: 13, gap: '×1.04', verdict: 'close' },
    { what: 'loudness', ref: -14, new: -30, gap: '16.0 LU', verdict: 'off' },
    { what: 'where the detail sits', ref: [0.5, 0.4], new: [0.7, 0.4], gap: '0.20', verdict: 'off' },
  ],
  copied_frames: [{ film: 1, reference: 2, correlation: 0.99 }],
};
/** A comparison with programs that do nothing, except for match.py, which leaves its findings. `fail` names one that ends badly. */
function setUp({ fail, wait } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-'));
  made.push(root);
  const inspire = path.join(root, '.claude', 'skills', 'launchxd-inspire');
  fs.mkdirSync(path.join(inspire, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(inspire, 'SKILL.md'), '');
  const ran = [];
  const run = (signal) => async (cmd, args) => {
    ran.push(args.join(' '));
    if (wait) await new Promise((r) => signal.addEventListener('abort', r));
    if (signal.aborted || (fail && args.join(' ').includes(fail))) return { ok: false, out: 'It broke.' };
    if (args[0].endsWith('match.py')) {
      const to = path.join(root, args[args.indexOf('--out') + 1]);
      fs.mkdirSync(to, { recursive: true });
      fs.writeFileSync(path.join(to, 'match.json'), JSON.stringify(MATCH));
    }
    return { ok: true, out: '' };
  };
  const seen = [];
  const compare = createCompare({ root, home: root, python: async () => 'python', run });
  return { root, ran, seen, compare, start: () => compare.start({ id: 'a', film: 'main', study: 'study/x', show: (s) => seen.push(s) }) };
}

test('what can be heard is said, and nothing else is', () => {
  const texts = {
    before: { 'src/films/main/cut.ts': 'a\nb', 'src/films/main/Film.tsx': '<Audio src="a.mp3" />\n<p>One</p>', 'src/films/main/look.ts': 'music: { volume: 0.1 },' },
    after: { 'src/films/main/cut.ts': 'a', 'src/films/main/Film.tsx': '<Audio src="a.mp3" />\n<p>Two</p>', 'src/films/main/look.ts': 'music: { volume: 0.3 },' },
  };
  const hear = (...files) => toHear(files.map((f) => ({ path: `src/films/main/${f}` })), (side, f) => texts[side][f]);
  assert.deepEqual(hear('Film.tsx'), []); // its sound is as it was
  assert.deepEqual(hear('cut.ts'), ['The joins where it was cut']);
  assert.deepEqual(hear('cut.ts', 'look.ts'), ['The joins where it was cut', 'The sounds and music it changed']);
  assert.deepEqual(toHear([{ path: 'src/films/main/new.tsx' }], (side) => (side === 'after' ? "play('pop.wav')" : undefined)), ['The sounds and music it changed']);
});
test('a comparison gives the rows that were measured, without the loudness of a plain render', async () => {
  const t = setUp();
  await t.start();
  assert.deepEqual(t.seen.map((s) => s.status), ['running', 'running', 'done']);
  const { rows, copied } = t.seen.at(-1);
  assert.equal(copied, 1);
  assert.deepEqual(rows, [
    { what: 'length', ref: '12.5', film: '13', verdict: 'close' },
    { what: 'where the detail sits', ref: '0.5 × 0.4', film: '0.7 × 0.4', verdict: 'off' },
  ]);
  assert.equal(fs.existsSync(path.join(t.root, '.launchxd', 'compare')), false);
});
test('a comparison that breaks says why, and another can be started', async () => {
  const t = setUp({ fail: 'match.py' });
  await t.start();
  assert.deepEqual([t.seen.at(-1).status, t.seen.at(-1).error], ['failed', 'It broke.']);
  await t.start();
  assert.equal(t.seen.length, 6);
});
test('one comparison runs at a time, and it can be stopped', async () => {
  const t = setUp({ wait: true });
  const going = t.start();
  await assert.rejects(t.start(), /running already/);
  t.compare.stop('another');
  t.compare.stop('a');
  await going;
  assert.equal(t.seen.at(-1).status, 'stopped');
  assert.equal(t.ran.length, 1);
});
