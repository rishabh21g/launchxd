// A person's own video in the kit: the clock that maps source seconds to film frames, the captions, the starter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { joinSeconds, smoothJoins } from '../../skills/launchxd/kit/scripts/master.mjs';
import { cleanLook, DEFAULT_LOOK, readLook, writeLook } from '../editor/styles.mjs';
import { plain } from '../../skills/launchxd/kit/scripts/plain.mjs';

const kit = fileURLToPath(new URL('../../skills/launchxd/kit/', import.meta.url));
const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
// as a module of its own: the kit's package.json does not say its .ts files are modules, and Node would warn
fs.copyFileSync(path.join(kit, 'src/kit/footage-time.ts'), path.join(dir, 'time.mts'));
const { captionLines, cutFrames, filmFps, filmFrame, filmSpans, placeCut, sourceSecond } = await import(pathToFileURL(path.join(dir, 'time.mts')));

// odd lengths, a repeat, an earlier part played later and two speeds
const CUT = [{ from: 0, to: 2.517 }, { from: 10.283, to: 13.4 }, { from: 5, to: 9, speed: 2 }, { from: 3.611, to: 4.75 }, { from: 5, to: 6.01, speed: 1.25 }];
const near = (a, b, by, text) => assert.ok(Math.abs(a - b) <= by, `${text ?? ''} ${a} is not within ${by} of ${b}`);

test('segments meet with no gap and no overlap, and many of them do not drift', () => {
  for (const fps of [30, 60]) {
    const placed = placeCut(CUT, fps);
    assert.equal(placed[0].start, 0);
    placed.forEach((p, i) => {
      assert.ok(Number.isInteger(p.start) && p.end > p.start);
      if (i) assert.equal(p.start, placed[i - 1].end);
    });
    assert.equal(cutFrames(CUT, fps), placed.at(-1).end);
  }
  // 300 pieces of 10.4 frames: rounding each on its own would lose four seconds
  assert.equal(cutFrames(Array.from({ length: 300 }, (_, i) => ({ from: i, to: i + 10.4 / 30 })), 30), 3120);
  assert.equal(cutFrames([], 30), 1);
  assert.equal(placeCut([{ from: 1, to: 1 }, { from: 3, to: 2 }, { from: 0, to: 1, speed: 0 }, { from: 0, to: 1 }], 30).length, 1);
});
test('a source second and its film frame are each other, between whole frames too', () => {
  for (const p of placeCut(CUT, 30)) {
    for (let f = p.start; f < p.end; f += 0.5) near(sourceSecond(CUT, f, 30), p.from + ((f - p.start) / 30) * p.speed, 1e-9);
  }
  near(filmFrame(CUT, 11.283, 30), 76 + 30, 1e-6);
  near(filmFrame(CUT, 7, 30), 169 + 30, 1e-6, 'at double speed two seconds take one');
  near(filmFrame(CUT, 5.5, 30), 169 + 7.5, 1e-6, 'what plays twice gives its first place');
  assert.equal(filmFrame(CUT, 3, 30), null);
  assert.equal(filmFrame(CUT, 14, 30), null);
  assert.equal(filmFrame([{ from: 0, to: 5 }], 5, 30), 150);
  assert.equal(sourceSecond(CUT, -5, 30), 0);
  near(sourceSecond(CUT, 9999, 30), 6.01, 1e-9);
});
test('a stretch closes over what is cut from its middle, and splits where its parts are moved', () => {
  assert.deepEqual(filmSpans([{ from: 0, to: 1 }, { from: 2, to: 4 }], 0, 3, 30), [{ start: 0, end: 60 }]);
  assert.deepEqual(filmSpans([{ from: 5, to: 10 }, { from: 0, to: 5 }], 4, 6, 30), [{ start: 0, end: 30 }, { start: 270, end: 300 }]);
  assert.deepEqual(filmSpans([{ from: 0, to: 1 }], 2, 3, 30), []);
});
test('captions follow the cut: a word that is cut is gone, and the rest stay on their moment', () => {
  const say = (text, from = 0, step = 0.4) => text.split(' ').map((t, i) => ({ text: t, from: from + i * step, to: from + (i + 1) * step }));
  const words = say('We um ship on Friday. Then we rest.');
  const text = (l) => l.words.map((w) => w.text).join(' ');
  const lines = captionLines(words, [{ from: 0, to: 0.4 }, { from: 0.8, to: 10 }], 30);
  assert.deepEqual(lines.map(text), ['We ship on Friday.', 'Then we rest.']);
  assert.equal(lines[0].words[1].start, 12);
  assert.equal(lines[1].start, 12 + 1.2 * 30);
  assert.equal(lines[0].end, lines[1].start);
  const long = captionLines(say('one two three four five six seven eight nine ten eleven twelve'), [{ from: 0, to: 10 }], 30, { maxChars: 20 });
  assert.ok(long.length > 2 && long.every((l) => text(l).length <= 20 && l.words.length > 1), JSON.stringify(long.map(text)));
  for (let i = 1; i < long.length; i++) assert.ok(long[i].start >= long[i - 1].end);
  // the later sentence played first
  assert.deepEqual(captionLines(words, [{ from: 2, to: 4 }, { from: 0, to: 2 }], 30).map(text), ['Then we rest.', 'We um ship on Friday.']);
});

const scaffold = (name, ...flags) => {
  const out = path.join(dir, name);
  const r = spawnSync(process.execPath, [path.join(kit, 'scripts/new-film.mjs'), out, '--no-install', ...flags], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return out;
};
const main = (root, f) => path.join(root, 'src/films/main', f);

test('only a --video project gets the video starter, and its joins can be read from the source', () => {
  const blank = scaffold('blank');
  assert.deepEqual(fs.readdirSync(main(blank, '')), ['Film.tsx']);
  assert.equal(fs.readFileSync(main(blank, 'Film.tsx'), 'utf8'), fs.readFileSync(path.join(kit, 'starter/Film.tsx'), 'utf8'));
  const video = scaffold('video', '--video');
  assert.deepEqual(fs.readdirSync(main(video, '')).sort(), ['Film.tsx', 'cut.ts', 'layers.ts', 'look.ts', 'words.json']);
  assert.deepEqual(JSON.parse(fs.readFileSync(main(video, 'words.json'), 'utf8')), []);
  for (const root of [blank, video]) assert.equal(fs.existsSync(path.join(root, 'starter')), false);
  const film = fs.readFileSync(main(video, 'Film.tsx'), 'utf8');
  assert.equal(film, fs.readFileSync(path.join(kit, 'starter/Video.tsx'), 'utf8'));
  // frames.mjs reads JOINS without running it: the sum written there has to agree with the kit's clock
  for (const fps of [30, 60]) assert.deepEqual(plain(/JOINS: number\[\] = (.+);/.exec(film)[1], (n) => ({ CUT, SOURCE: { fps } })[n]), placeCut(CUT, filmFps(fps)).slice(1).map((p) => p.start));
});
test('a cut in the middle of a wave leaves no jump in the sound', () => {
  const rate = 48000, wav = path.join(dir, 'a.wav');
  const pcm = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) pcm.writeInt16LE(Math.round(12000 * Math.sin((2 * Math.PI * 200 * i) / rate + (i < rate / 2 ? Math.PI / 2 : -Math.PI / 2))), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(wav, Buffer.concat([head, pcm]));
  smoothJoins(wav, [0.5, 0.00001, 99]); // the last two are too near an edge to touch
  const out = fs.readFileSync(wav).subarray(44);
  let jump = 0, moved = 0;
  for (let i = 1; i < rate; i++) {
    jump = Math.max(jump, Math.abs(out.readInt16LE(i * 2) - out.readInt16LE(i * 2 - 2)));
    if (out.readInt16LE(i * 2) !== pcm.readInt16LE(i * 2)) moved = Math.max(moved, Math.abs(i - rate / 2));
  }
  assert.ok(jump < 700, `a jump of ${jump} is left`); // the wave itself moves 314 a sample, the cut 24000
  assert.ok(moved > 0 && moved < 0.005 * rate, 'only a few milliseconds change');
});
test('the final finds its joins in the cut, from the first frame it renders', { skip: !fs.existsSync(path.join(kit, 'node_modules/esbuild')) && 'the kit is not installed' }, async () => {
  const root = scaffold('joins', '--video');
  const file = main(root, 'cut.ts');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('[{ from: 0, to: 10 }]', '[{ from: 0, to: 2 }, { from: 5, to: 9, speed: 2 }, { from: 3, to: 4 }]'));
  const before = process.cwd();
  process.chdir(root);
  try {
    const require = createRequire(path.join(kit, 'package.json'));
    assert.deepEqual(await joinSeconds(path.join('src', 'films', 'main', 'cut.ts'), require), [2, 4]);
    assert.deepEqual(await joinSeconds(path.join('src', 'films', 'main', 'cut.ts'), require, 30), [1, 3]);
  } finally {
    process.chdir(before);
  }
});

test('a new video film has the look the editor knows, in the words the editor would write', () => {
  const root = scaffold('look', '--video');
  assert.deepEqual(readLook(root), { look: DEFAULT_LOOK, wired: true });
  const written = fs.readFileSync(main(root, 'look.ts'), 'utf8');
  writeLook(root, DEFAULT_LOOK);
  assert.equal(fs.readFileSync(main(root, 'look.ts'), 'utf8'), written);
  fs.rmSync(main(root, 'look.ts'));
  writeLook(root, DEFAULT_LOOK);
  assert.equal(fs.readFileSync(main(root, 'look.ts'), 'utf8'), written);
});
test('a neutral grade adds no filter, and every font a look may name is in the kit', async () => {
  // without the font packages, which only a bundler can import
  fs.writeFileSync(path.join(dir, 'fonts.mts'), fs.readFileSync(path.join(kit, 'src/kit/fonts.ts'), 'utf8').replace(/^import .*$/gm, ''));
  fs.writeFileSync(path.join(dir, 'look.mts'), fs.readFileSync(path.join(kit, 'src/kit/look.ts'), 'utf8').replace("'./fonts'", "'./fonts.mts'"));
  const { fontOf, gradeFilter } = await import(pathToFileURL(path.join(dir, 'look.mts')));
  const { fonts } = await import(pathToFileURL(path.join(dir, 'fonts.mts')));
  const grade = (g) => gradeFilter({ ...DEFAULT_LOOK.grade, ...g });
  assert.equal(grade({}), '');
  assert.equal(grade({ brightness: 1.1, contrast: 0.9, saturation: 0 }), 'brightness(1.1) contrast(0.9) saturate(0)');
  assert.equal(grade({ warmth: 1 }), 'saturate(1.429) sepia(0.3)');
  assert.equal(grade({ warmth: -1 }), 'saturate(1.429) invert(1) sepia(0.3) invert(1)');
  for (const name of Object.keys(fonts)) {
    assert.equal(fontOf(name), fonts[name]);
    assert.equal(cleanLook({ titles: { font: name } }).titles.font, name);
  }
});
test('a new video film type-checks, with everything in its look in use', { skip: !fs.existsSync(path.join(kit, 'node_modules/typescript')) && 'the kit is not installed', timeout: 120000 }, () => {
  const root = scaffold('types', '--video');
  fs.symlinkSync(fs.realpathSync(path.join(kit, 'node_modules')), path.join(root, 'node_modules'), 'junction');
  const film = main(root, 'Film.tsx');
  fs.writeFileSync(film, fs.readFileSync(film, 'utf8') + `
import { Music, Title, Zoom } from '../../kit';
export const More = () => <Zoom cut={CUT} from={1} to={2} {...LOOK.zoom}><Title cut={CUT} from={1} to={2} text="a" {...LOOK.titles} font={fontOf(LOOK.titles.font)} /><Music src="a" {...LOOK.music} /></Zoom>;
`);
  const r = spawnSync(process.execPath, [path.join(kit, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', root], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
});
