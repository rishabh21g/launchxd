// Editing styles: the look a film keeps in look.ts, the styles saved from it, and what is learned from keeping a change.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { editPrompt } from '../editor/prompt.mjs';
import { cleanLook, createStyles, DEFAULT_LOOK, readLook, writeLook } from '../editor/styles.mjs';

const made = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
/** The default look with some values changed: look({ 'captions.size': 64 }). */
const look = (changes = {}) => {
  const l = structuredClone(DEFAULT_LOOK);
  for (const [p, v] of Object.entries(changes)) l[p.split('.')[0]][p.split('.')[1]] = v;
  return l;
};

let root, home, styles;
const put = (name, text) => fs.writeFileSync(path.join(root, 'src/films/main', name), text);
const text = () => fs.readFileSync(path.join(root, 'src/films/main/look.ts'), 'utf8');
beforeEach(() => {
  root = temp();
  home = temp();
  styles = createStyles(home);
  fs.mkdirSync(path.join(root, 'src/films/main'), { recursive: true });
});
const keep = (film, changes, kept = true) => styles.learn({ film, before: look(), after: look(changes), kept });

test('any value becomes a whole look, and nothing odd gets through', () => {
  for (const v of [undefined, null, 'x', 7, [], {}, { captions: null, cutting: { fillers: 'um' } }]) assert.deepEqual(cleanLook(v), DEFAULT_LOOK);
  const l = cleanLook({
    extra: 1,
    colors: { brand: '#FA0', accent: 'red; }', other: '#000000' },
    grade: { brightness: 99, contrast: '1.2', saturation: NaN, warmth: -4 },
    captions: { show: true, font: 'Comic Sans', size: 64.00001, highlight: '#FFD84D', y: 2 },
    titles: { place: 'constructor', font: 'serif' },
    cutting: { fillers: [' Um ', 'um', 'you  know', 3, '', 'x'.repeat(30), ...Array.from({ length: 60 }, (_, i) => `w${i}`)] },
  });
  assert.deepEqual(Object.keys(l), Object.keys(DEFAULT_LOOK));
  assert.deepEqual(l.colors, { brand: '#ffaa00', accent: '#ff5b2e' });
  assert.deepEqual(l.grade, { brightness: 2, contrast: 1, saturation: 1, warmth: -1 });
  assert.deepEqual(l.captions, { ...DEFAULT_LOOK.captions, show: true, size: 64, highlight: '#ffd84d', y: 0.95 });
  assert.deepEqual([l.titles.place, l.titles.font], ['center', 'serif']);
  assert.deepEqual([l.cutting.fillers.length, ...l.cutting.fillers.slice(0, 3)], [40, 'um', 'you know', 'w0']);
  cleanLook({}).cutting.fillers.push('changed');
  assert.equal(DEFAULT_LOOK.cutting.fillers.length, 5, 'the default is never handed out itself');
});

test('a look is written and read back, and what is written round it stays', () => {
  assert.equal(readLook(root), null);
  const l = look({ 'captions.size': 70, 'cutting.fillers': ["y'know", 'back\\slash', '}$&'] });
  writeLook(root, l);
  assert.deepEqual(readLook(root), { look: l, wired: false });
  // a word that looks like a comment must not hide the brace after it
  writeLook(root, look({ 'cutting.fillers': ['//'] }));
  assert.deepEqual(readLook(root)?.look.cutting.fillers, ['//']);
  assert.doesNotMatch(text(), /import/, 'a kit without looks has no type to import');
  put('look.ts', `// mine {\nimport type { Look } from '../../kit';\nconst X = 1;\nexport const LOOK: Look = {\n  // a } in a comment\n  colors: { brand: '#123456', accent: "#654321" }, // }\n} satisfies Look;\nexport const AFTER = { a: 1 };\n`);
  assert.equal(readLook(root).look.colors.brand, '#123456');
  writeLook(root, l);
  assert.deepEqual(readLook(root).look, l);
  assert.ok(text().startsWith("// mine {\nimport type { Look } from '../../kit';\nconst X = 1;\nexport const LOOK: Look = {\n  colors: { brand: '#ffffff', accent: '#ff5b2e' },\n  grade: "), text());
  assert.ok(text().endsWith("},\n} satisfies Look;\nexport const AFTER = { a: 1 };\n"), text());
});
test('a look that is not plain values is not read, and never run', () => {
  for (const t of ['', 'export const LOOK = make();', 'export const LOOK = { colors: { brand: BRAND } };', 'export const LOOK = { colors: {', 'export const LOOK = { zoom: process.exit(1) };']) {
    put('look.ts', t);
    assert.equal(readLook(root), null, t);
  }
});
test('a film is wired when Film.tsx imports its look', () => {
  writeLook(root, DEFAULT_LOOK);
  for (const [film, wired] of [["import { LOOK } from './look';", true], ['import {\n  LOOK,\n} from "./look"', true], ["// import { LOOK } from './look';", false], ["import { x } from './lookout';", false]]) {
    put('Film.tsx', film);
    assert.equal(readLook(root).wired, wired, film);
  }
});

test('styles are saved, renamed, saved over and removed', () => {
  const a = styles.save({ name: '  My  talks ', look: { captions: { size: 64 } } });
  assert.deepEqual([a.name, a.look], ['My talks', look({ 'captions.size': 64 })]);
  assert.equal(styles.save({ name: 'my talks', look: {} }).id, a.id);
  const b = styles.save({ name: 'Other', look: {} });
  assert.throws(() => styles.rename(b.id, 'MY TALKS'), /has that name/);
  assert.throws(() => styles.rename('gone', 'x'), /no longer exists/);
  assert.throws(() => styles.save({ name: ' ', look: {} }), /needs a name/);
  styles.rename(b.id, 'Shorts');
  assert.equal(createStyles(home).get(b.id).name, 'Shorts');
  styles.remove(a.id);
  assert.deepEqual([styles.get(a.id), styles.state().styles.map((s) => s.name)], [null, ['Shorts']]);
});
test('a styles file that cannot be read is never overwritten, and odd entries in one do no harm', () => {
  const file = path.join(home, 'styles.json');
  fs.writeFileSync(file, '{oops');
  for (const f of [() => styles.save({ name: 'a', look: {} }), () => keep('f', { 'captions.size': 64 }), () => styles.state()]) assert.throws(f, /not valid JSON/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{oops');
  fs.writeFileSync(file, JSON.stringify({ styles: [null, { id: 'a', name: 'A', look: 3 }], evidence: [{ path: '__proto__.x', value: 1, films: {} }, 4], dismissed: 'x' }));
  assert.deepEqual(styles.state(), { styles: [{ id: 'a', name: 'A', look: DEFAULT_LOOK, savedAt: null }], suggestions: [] });
});

test('a value is offered once it is kept in two films, or three times in one', () => {
  keep('one', { 'captions.size': 64, 'captions.show': true });
  keep('one', { 'captions.size': 64 });
  assert.deepEqual(styles.suggestions(), []);
  keep('one', { 'captions.size': 65 }); // within 3%: the same choice
  const [s, ...more] = styles.suggestions();
  assert.equal(more.length, 0);
  assert.deepEqual({ ...s, id: '' }, { id: '', path: 'captions.size', value: 64, films: 1, times: 3, say: 'You set the caption size to 64 3 times in one film.' });
  keep('two', { 'captions.show': true, 'titles.size': 140 });
  keep('one', { 'titles.size': 150 }); // over 3%: another choice
  assert.deepEqual(styles.suggestions().map((x) => [x.path, x.films, x.times, x.say]).at(-1), ['captions.show', 2, 2, 'You turned captions on in 2 films.']);
  assert.equal(styles.suggestions().length, 2);
  assert.equal(styles.suggestions().find((x) => x.path === s.path).id, s.id, 'its id stays');
});
test('an undo takes one away, and only from its own film', () => {
  keep('one', { 'zoom.scale': 1.6 });
  keep('two', { 'zoom.scale': 1.6 });
  keep('three', { 'zoom.scale': 1.6 }, false);
  assert.equal(styles.suggestions().length, 1);
  keep('two', { 'zoom.scale': 1.6 }, false);
  keep('two', { 'zoom.scale': 1.6 }, false);
  assert.equal(styles.suggestions().length, 0);
  keep('two', { 'zoom.scale': 1.6 });
  assert.equal(styles.suggestions().length, 1);
  // 64 and 67 are counted apart, and 65.4 is near both: the undo finds the one this film kept
  for (const f of ['one', 'two']) keep(f, { 'titles.size': 64 });
  for (const f of ['three', 'four']) keep(f, { 'titles.size': 67 });
  keep('four', { 'titles.size': 65.4 }, false);
  assert.deepEqual(styles.suggestions().filter((s) => s.path === 'titles.size').map((s) => s.value), [64]);
});
test('nothing is offered that every style has, or that was turned down', () => {
  const twice = (changes) => ['one', 'two'].forEach((f) => keep(f, changes));
  styles.learn({ film: 'one', before: look({ 'music.volume': 0.3 }), after: look(), kept: true });
  styles.learn({ film: 'two', before: look({ 'music.volume': 0.3 }), after: look(), kept: true });
  assert.deepEqual(styles.suggestions(), [], 'what every film starts with is no news');
  for (const film of ['one', 'two']) styles.learn({ film, before: null, after: look({ 'music.volume': 0.3 }), kept: true });
  assert.deepEqual(styles.suggestions(), [], 'a look that could not be read says nothing');
  styles.save({ name: 'A', look: look({ 'captions.size': 64, 'cutting.fillers': ['so', 'um'] }) });
  twice({ 'captions.size': 65, 'cutting.fillers': ['um', 'so'] });
  assert.deepEqual(styles.suggestions(), []);
  const b = styles.save({ name: 'B', look: {} });
  assert.equal(styles.suggestions().length, 2);
  styles.remove(b.id);
  twice({ 'captions.color': '#ffee00' });
  styles.dismiss(styles.suggestions()[0].id);
  twice({ 'captions.color': '#ffee00' });
  assert.deepEqual(styles.suggestions(), []);
  styles.dismiss('gone');
});
test('an approved value goes into the style that is named, and only there', () => {
  const a = styles.save({ name: 'A', look: look({ 'titles.size': 90 }) });
  const b = styles.save({ name: 'B', look: {} });
  const offer = (changes) => (['one', 'two'].forEach((f) => keep(f, changes)), styles.suggestions()[0]);
  const s = offer({ 'captions.size': 64 });
  assert.throws(() => styles.approve(s.id, { style: '00000000-0000-4000-8000-000000000000' }), /no longer exists/);
  assert.throws(() => styles.approve(s.id), /needs a name/);
  assert.deepEqual(styles.approve(s.id, { style: a.id }).look, look({ 'titles.size': 90, 'captions.size': 64 }));
  assert.deepEqual([styles.get(b.id).look, styles.suggestions()], [DEFAULT_LOOK, []]);
  assert.throws(() => styles.approve(s.id, { style: a.id }), /suggestion no longer exists/);
  const c = styles.approve(offer({ 'grade.warmth': 0.4 }).id, { style: 'Warm' });
  assert.deepEqual([c.name, c.look, styles.state().styles.length], ['Warm', look({ 'grade.warmth': 0.4 }), 3]);
});
test('no path of a film is stored, and every value can be said in words', () => {
  const l = cleanLook({ colors: { brand: '#111111', accent: '#222222' }, grade: { brightness: 1.2, contrast: 1.2, saturation: 1.2, warmth: 0.5 }, captions: { show: true, font: 'geist', size: 80, weight: 800, color: '#333333', highlight: '#444444', y: 0.5 }, titles: { font: 'serif', size: 200, weight: 700, color: '#555555', place: 'top-left' }, zoom: { scale: 2, into: 1, out: 2 }, music: { volume: 0.3 }, cutting: { pause: 1, breath: 0.3, fillers: [] } });
  for (const film of ['/Users/me/secret-talk', '/Users/me/other']) {
    styles.learn({ film, before: look(), after: l, kept: true });
    styles.learn({ film, before: l, after: look(), kept: true });
  }
  styles.save({ name: 'A', look: l });
  styles.save({ name: 'B', look: look({ 'captions.highlight': '#123456', 'captions.y': 0.3 }) });
  const all = styles.suggestions();
  assert.equal(new Set(all.map((s) => s.path)).size, 25);
  for (const s of all) assert.match(s.say, /^You [a-z].* in 2 films\.$/);
  assert.doesNotMatch(all.map((s) => s.say).join(), /undefined|null|\[object/);
  assert.doesNotMatch(fs.readFileSync(path.join(home, 'styles.json'), 'utf8'), /Users|secret|other/);
});

test('the agent hears of look.ts only in a film that has one', () => {
  const e = { request: 'x', film: 'main', frame: 0, fps: 30, taste: [], footage: true };
  assert.match(editPrompt({ ...e, look: true }), /src\/films\/main\/look\.ts/);
  assert.doesNotMatch(editPrompt(e), /look\.ts/);
  assert.doesNotMatch(editPrompt({ ...e, footage: false, look: true }), /look\.ts/);
});
