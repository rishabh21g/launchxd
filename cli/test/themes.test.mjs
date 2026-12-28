// Themes worked out from a brand, for a person's own video.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { createHeld } from '../editor/held.mjs';
import { createHistory } from '../editor/history.mjs';
import { cleanLook, createStyles, learnChosen, readLook, setLook, withValue, writeLook } from '../editor/styles.mjs';
import { contrast, themesOf } from '../editor/themes.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const fonts = { heading: { kit: 'serif', file: null }, body: { kit: 'geist', file: null } };
const brand = { colors: { brand: '#5522aa', accent: '#ff5b2e', ground: '#f4f4f2', ink: '#111111' }, fonts };
const film = () => {
  const root = temp();
  const main = path.join(root, 'src/films/main');
  fs.mkdirSync(main, { recursive: true });
  fs.writeFileSync(path.join(main, 'Film.tsx'), "import { LOOK } from './look';\nexport const duration = cutFrames(CUT, FPS);\n");
  fs.writeFileSync(path.join(main, 'cut.ts'), "export const SOURCE = { src: 'footage/clip.mp4', seconds: 20, fps: 30, width: 1920, height: 1080, sound: true } as const;\nexport const CUT: Segment[] = [\n  { from: 0, to: 20 },\n];\n");
  writeLook(root, {});
  return root;
};
const SET = ['colors.brand', 'colors.accent', 'captions.font', 'captions.size', 'captions.weight', 'captions.color', 'captions.highlight', 'titles.font', 'titles.size', 'titles.weight', 'titles.color', 'grade.brightness', 'grade.contrast', 'grade.saturation', 'grade.warmth'];

test('a theme sets the look and nothing else, with words that can be read, whatever the colours', () => {
  for (const c of ['#000000', '#ffffff', '#00004d', '#f7dc6f', '#ff0000', '#0b3d2e'])
    for (const colors of [{ brand: c, accent: null, ground: null, ink: null }, { brand: null, accent: c, ground: '#ffffff', ink: '#000000' }])
      for (const t of themesOf({ colors, fonts })) {
        assert.deepEqual(Object.keys(t.values).sort(), [...SET].sort());
        for (const k of ['captions.color', 'captions.highlight', 'titles.color']) if (t.values[k]) assert.ok(contrast(t.values[k], '#1c1c1c') >= 7, `${c} ${t.id} ${k} ${t.values[k]}`);
        for (const k of ['brightness', 'contrast', 'saturation']) assert.ok(Math.abs(t.values[`grade.${k}`] - 1) <= 0.1);
      }
  assert.deepEqual(themesOf({ colors: { brand: null, accent: null, ground: '#ffffff', ink: null }, fonts }), []);
  assert.equal(new Set(themesOf(brand).map((t) => JSON.stringify(t.values))).size, 4);
});

test('a theme is one step back, and no liking is learned from it', () => {
  const root = film();
  const history = createHistory(root);
  const styles = createStyles(temp());
  const learned = [];
  const spy = { ...styles, learn: (c) => learned.push(c) };
  const before = fs.readFileSync(path.join(root, 'src/films/main/look.ts'), 'utf8');
  const { values } = themesOf(brand)[3];
  assert.equal(setLook(root, history, { base: history.rev('look.ts'), values, theme: true }), true);
  assert.equal(readLook(root).look.captions.size, values['captions.size']);
  assert.equal(readLook(root).look.captions.show, false);
  learnChosen(root, history, spy);
  assert.equal(learned.length, 0);
  // what they change after it is their own choice again
  setLook(root, history, { base: history.rev('look.ts'), values: { 'captions.size': 90 } });
  learnChosen(root, history, spy);
  assert.equal(learned.length, 1);
  assert.equal(learned[0].before.captions.size, values['captions.size']);
  assert.equal(learned[0].before.titles.size, learned[0].after.titles.size);
  history.undo();
  history.undo();
  assert.equal(fs.readFileSync(path.join(root, 'src/films/main/look.ts'), 'utf8'), before);
});

test('a theme picked while an edit runs lands after it, and is not learned either', async () => {
  const root = film();
  const history = createHistory(root);
  const held = createHeld(root, history);
  const { values } = themesOf(brand)[0];
  held.add('look.ts', { base: history.rev('look.ts'), values, theme: true });
  await held.land();
  assert.equal(readLook(root).look.colors.brand, '#5522aa');
  assert.deepEqual(history.chosen(), {});
});

test('the values of a theme are whole and usable as a look', () => {
  for (const t of themesOf(brand)) {
    const look = Object.entries(t.values).reduce((l, [where, v]) => withValue(l, where, v), cleanLook({}));
    assert.deepEqual(cleanLook(look), look);
  }
});
