// What the export's window says about time, from the page's own file.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
fs.copyFileSync(fileURLToPath(new URL('../../editor/src/editor/export-words.ts', import.meta.url)), path.join(dir, 'export-words.mts'));
const { longer, since, timeLeft } = await import(pathToFileURL(path.join(dir, 'export-words.mts')));

test('the time left is never more exact than it is known', () => {
  const said = (left, rough = false) => timeLeft({ left, rough });
  assert.equal(timeLeft(null), 'Working out the time left');
  assert.equal(said(null, true), 'Working out the time left');
  assert.equal(said(0), 'Less than a minute left');
  assert.equal(said(59, true), 'Less than a minute left');
  assert.equal(said(60), 'About 1 min left');
  assert.equal(said(185), 'About 3 min left');
  assert.equal(said(480, true), 'Roughly 8 min left');
  assert.equal(said(3590), 'About 1 h left');
  assert.equal(said(4900), 'About 1 h 20 min left');
});
test('the time so far', () => {
  assert.equal(since(1000, 66_500), '1:05');
  assert.equal(since(2000, 1000), '0:00'); // the two clocks are not always the same
});
test('how much longer a higher frame rate takes', () => {
  assert.equal(longer(120, 60), 'about twice as long as 60');
  assert.equal(longer(100, 50), 'about twice as long as 50');
  assert.equal(longer(120, 48), 'about 2.5 times as long as 48');
});
