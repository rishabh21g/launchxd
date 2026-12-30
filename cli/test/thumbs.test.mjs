// The thumbnails of a film: which are shown, choosing one, and saving it. And the grades the look starts from.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { loadSkills, missingAgents } from '../editor/library.mjs';
import { editPrompt } from '../editor/prompt.mjs';
import { CHECKS } from '../editor/styles.mjs';
import { createThumbs } from '../editor/thumbs.mjs';

const kit = new URL('../../skills/launchxd/kit/', import.meta.url);
const { listed, SHAPES, shapeOf } = await import(new URL('scripts/thumbs.mjs', kit));
const made = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
let root, thumbs;
const put = (file, text = file) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), text);
};
const list = (files, chosen = null) => put('out/thumbnails/thumbnails.json', JSON.stringify({ version: 1, chosen, items: files.map((file) => ({ file, idea: 'An idea' })) }));
beforeEach(() => {
  root = temp();
  thumbs = createThumbs(root);
});

test('a film without thumbnails, or with a broken list, has none', () => {
  assert.deepEqual(thumbs.read(), { items: [], chosen: null });
  put('out/thumbnails/thumbnails.json', '{ "items": 7');
  assert.deepEqual(thumbs.read(), { items: [], chosen: null });
});

test('only pictures in the folder are shown, wherever the list or a link points', () => {
  put('secret.jpg');
  put('out/other-16x9.jpg');
  put('out/thumbnails/good-16x9.jpg');
  fs.symlinkSync(path.join(root, 'secret.jpg'), path.join(root, 'out/thumbnails/link-16x9.jpg'));
  list(['out/thumbnails/good-16x9.jpg', 'out/thumbnails/link-16x9.jpg', 'out/thumbnails/gone-16x9.jpg', 'out/thumbnails/../other-16x9.jpg', '../secret.jpg', path.join(root, 'secret.jpg'), 'out/thumbnails/good-3x3.jpg', null], 'link');
  const { items, chosen } = thumbs.read();
  assert.deepEqual([items.map((i) => [i.id, i.shape]), chosen], [[['good', '16x9']], null]);
});

test('one is chosen, and every size of it is saved without replacing anything', () => {
  for (const f of ['a-16x9', 'a-1x1', 'b-16x9']) put(`out/thumbnails/${f}.jpg`);
  list(['a-16x9', 'a-1x1', 'b-16x9'].map((f) => `out/thumbnails/${f}.jpg`));
  assert.throws(() => thumbs.choose('c'), /no longer there/);
  assert.equal(thumbs.choose('a').chosen, 'a');
  assert.equal(createThumbs(root).read().chosen, 'a');
  const to = temp();
  assert.deepEqual(thumbs.save({ id: 'a', folder: to, name: 'film' }).files, ['film-16x9.jpg', 'film-1x1.jpg'].map((f) => path.join(to, f)));
  fs.writeFileSync(path.join(to, 'film-16x9.jpg'), 'mine');
  thumbs.save({ id: 'a', folder: to, name: 'film' });
  assert.equal(fs.readFileSync(path.join(to, 'film-16x9.jpg'), 'utf8'), 'mine');
  assert.deepEqual(fs.readdirSync(to).sort(), ['film-16x9-2.jpg', 'film-16x9.jpg', 'film-1x1-2.jpg', 'film-1x1.jpg']);
  assert.throws(() => thumbs.save({ id: 'a', folder: to, name: '../x' }), /cannot be used/);
  assert.throws(() => thumbs.save({ id: 'a', folder: path.join(to, 'none'), name: 'x' }), /no folder/);
});

test('the kit: the shape of the film, and a list that keeps what was there', () => {
  assert.deepEqual([[1920, 1080], [1080, 1920], [1080, 1080], [1080, 1350], [2560, 1080]].map((s) => shapeOf(...s)), ['16x9', '9x16', '1x1', '4x5', '16x9']);
  const item = (id, shape) => ({ id, shape, file: `${id}-${shape}`, idea: id });
  const was = { chosen: 'a', items: [item('a', '16x9'), item('b', '16x9')] };
  const next = listed(was, [{ ...item('a', '16x9'), idea: 'new' }, item('a', '1x1')], (f) => !f.startsWith('b'));
  assert.deepEqual([next.chosen, next.items.map((i) => i.idea)], ['a', ['new', 'a']]);
  assert.equal(listed({ ...was, chosen: 'b' }, [], (f) => !f.startsWith('b')).chosen, null);
  const types = fs.readFileSync(new URL('src/kit/thumb.ts', kit), 'utf8');
  for (const [name, ratio] of Object.entries(SHAPES)) {
    const [, w, h] = new RegExp(`'${name}': \\{ width: (\\d+), height: (\\d+) \\}`).exec(types);
    assert.equal(w / h, ratio, name);
  }
});

test('every grade can be set as it is, and none is taken for another', async () => {
  const { GRADES, gradeOf } = await import(pathToFileURL(new URL('../../editor/src/editor/grades.ts', import.meta.url).pathname));
  for (const { value, grade } of GRADES) {
    assert.deepEqual(Object.keys(grade), Object.keys(CHECKS.grade), value);
    for (const [k, v] of Object.entries(grade)) assert.equal(CHECKS.grade[k](v), v, `${value} ${k}`);
    assert.equal(gradeOf(grade), value);
  }
  assert.equal(gradeOf({ brightness: 1.5, contrast: 1, saturation: 1, warmth: 0 }), null);
});

test('the new agents are offered, and a computer without them gets them installed', (t) => {
  t.mock.method(os, 'homedir', temp); // this computer may have them
  for (const name of ['launchxd-color', 'launchxd-thumbnail']) {
    assert.ok(loadSkills(root).some((s) => s.name === name), name);
    assert.ok(missingAgents(root).includes(name), name);
  }
});

test('a whole edit grades only when the picture needs it, and makes no thumbnail', () => {
  const agents = ['launchxd', 'launchxd-color', 'launchxd-thumbnail'].map((name) => ({ name, about: '', dir: `/skills/${name}` }));
  const whole = editPrompt({ request: 'Edit it', film: 'main', frame: 0, fps: 30, taste: { all: [], film: [] }, footage: true, full: true, whole: true, look: true, layers: true, agents }).split('whole edit in one go')[1];
  assert.match(whole, /grade only when the picture needs one[^\n]*launchxd-color\/SKILL\.md/);
  assert.doesNotMatch(whole, /launchxd-thumbnail/);
});
