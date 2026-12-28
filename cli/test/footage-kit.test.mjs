// A person's own video in the kit: the clock that maps source seconds to film frames, the captions, the starter.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hasLayers, readLayers } from '../editor/layers.mjs';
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
  assert.deepEqual(fs.readdirSync(main(video, '')).sort(), ['Film.tsx', 'cut.ts', 'graphics.tsx', 'layers.ts', 'look.ts', 'words.json']);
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

// the guide's own examples are what the agent copies: they are used here as they are written there
const guide = fs.readFileSync(path.join(kit, '../references/footage.md'), 'utf8');
const block = (has) => [...guide.matchAll(/^```\w+\n([\s\S]*?)^```$/gm)].map((m) => m[1]).find((b) => b.includes(has));
const noTsc = !fs.existsSync(path.join(kit, 'node_modules/typescript')) && 'the kit is not installed';
const link = (root) => fs.symlinkSync(fs.realpathSync(path.join(kit, 'node_modules')), path.join(root, 'node_modules'), 'junction');
const tsc = (root) => spawnSync(process.execPath, [path.join(kit, 'node_modules/typescript/bin/tsc'), '--noEmit', '-p', root], { encoding: 'utf8' });
const edit = (file, ...pairs) => fs.writeFileSync(file, pairs.reduce((s, [a, b]) => (assert.ok(s.includes(a), `${path.basename(file)} has no ${a}`), s.replace(a, () => b)), fs.readFileSync(file, 'utf8')));
const withExamples = (root) => {
  edit(main(root, 'layers.ts'), ['export const LAYERS: Layer<keyof typeof GRAPHICS>[] = [];\n', block('const LAYERS')]);
  fs.writeFileSync(main(root, 'graphics.tsx'), block('const GRAPHICS'));
};

test("the guide's layers type-check in a new film, and a graphic with no component does not", { skip: noTsc, timeout: 120000 }, () => {
  const root = scaffold('layers', '--video');
  link(root);
  withExamples(root);
  assert.deepEqual(readLayers(root, 62).layers.map((l) => l.kind), ['zoom', 'title', 'graphic']);
  const good = tsc(root);
  assert.equal(good.status, 0, good.stdout);
  edit(main(root, 'layers.ts'), ["use: 'Bars'", "use: 'Barz'"]);
  assert.match(tsc(root).stdout, /layers\.ts.*"Barz".*"Bars"/);
});
test("an older film takes the missing files as the guide says, and keeps what the person changed", { skip: noTsc || (process.platform === 'win32' && 'the commands are for a Unix shell'), timeout: 120000 }, () => {
  for (const withLook of [false, true]) {
    const root = scaffold(`older-${withLook}`, '--video');
    link(root);
    const index = path.join(root, 'src/kit/index.ts');
    const drop = [main(root, 'layers.ts'), main(root, 'graphics.tsx'), path.join(root, 'src/kit/layers.tsx'), ...(withLook ? [] : [main(root, 'look.ts'), path.join(root, 'src/kit/look.ts')])];
    drop.forEach((f) => fs.rmSync(f));
    const lines = block("export * from './layers'").trim().split('\n');
    const missing = withLook ? lines.slice(2) : lines;
    fs.writeFileSync(index, fs.readFileSync(index, 'utf8').split('\n').filter((l) => !missing.includes(l)).join('\n'));
    const mine = withLook ? path.join(root, 'src/kit/look.ts') : path.join(root, 'src/kit/footage.tsx');
    fs.appendFileSync(mine, '// mine\n');
    fs.copyFileSync(path.join(kit, 'starter/Film.tsx'), main(root, 'Film.tsx'));
    assert.equal(hasLayers(root), false);

    const r = spawnSync('sh', ['-c', block('cp -n').replaceAll('<kit>', kit.replace(/\/$/, ''))], { cwd: root, encoding: 'utf8' });
    // newer GNU cp warns about -n itself, which is the one way that works on a Mac too
    assert.equal(r.stderr.replace(/^cp: warning: behavior of -n is non-portable.*\n/gm, ''), '');
    fs.appendFileSync(index, `${missing.join('\n')}\n`);
    fs.copyFileSync(path.join(kit, 'starter/Video.tsx'), main(root, 'Film.tsx'));
    withExamples(root);
    assert.ok(fs.readFileSync(mine, 'utf8').endsWith('// mine\n'));
    assert.equal(readLayers(root, 62).layers.length, 3);
    const t = tsc(root);
    assert.equal(t.status, 0, t.stdout);
  }
});

/** The film as markup at a frame, drawn by Remotion's own Player with no browser. */
const drawer = async () => {
  const require = createRequire(path.join(fs.realpathSync(path.join(kit, 'node_modules')), '../package.json'));
  const out = path.join(dir, 'draw.cjs');
  const code = `
    import React from 'react';
    import { AbsoluteFill, useCurrentFrame } from 'remotion';
    import { Player } from '@remotion/player';
    import { renderToPipeableStream, renderToStaticMarkup } from 'react-dom/server';
    import { Layers } from './src/kit/layers';
    import { Title } from './src/kit/footage';
    import { LOOK } from './starter/look';
    const Clock = ({ frame, length, say }) => <i>{say} {useCurrentFrame()} {frame} {length}</i>;
    const Own = ({ length }) => <Title cut={[{ from: 0, to: length / 30 }]} from={0} to={length / 30} text="own" style={{ letterSpacing: 9 }} />;
    const film = (layers, cut, frame) => <Player component={() => <Layers layers={layers} cut={cut} look={LOOK} graphics={{ Clock, Own }}><b>video</b></Layers>} durationInFrames={3000} fps={30} compositionWidth={1920} compositionHeight={1080} initialFrame={frame} />;
    export const draw = (...a) => renderToStaticMarkup(film(...a));
    export const problem = (...a) => new Promise((said) => renderToPipeableStream(film(...a), { onError: (e) => said(e.message), onAllReady: () => said(null) }));
  `;
  const alias = { name: 'kit', setup: (b) => b.onResolve({ filter: /^\.\.\/\.\.\/kit$/ }, () => ({ path: path.join(kit, 'src/kit/look.ts') })) };
  await require('esbuild').build({ stdin: { contents: code, loader: 'tsx', resolveDir: kit }, bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', outfile: out, loader: { '.css': 'empty' }, plugins: [alias], logLevel: 'silent' });
  return require(out);
};
test('layers are drawn over joins, not when hidden or cut out, and zooms that meet leave no edge', { skip: !fs.existsSync(path.join(kit, 'node_modules/esbuild')) && 'the kit is not installed', timeout: 60000 }, async () => {
  const { draw: film, problem } = await drawer();
  const all = [{ from: 0, to: 60 }];
  const title = { id: 't', name: 'T', kind: 'title', from: 2, to: 6, text: 'Hello' };
  const zoom = (id, from, to, more) => ({ id, name: id, kind: 'zoom', from, to, scale: 2, into: 0, out: 0, ...more });
  const scales = (html) => [...html.matchAll(/scale\(([\d.]+)\)/g)].map((m) => Number(m[1])).filter((n) => n !== 1);

  assert.match(film([title], all, 100), /data-layer="t".*Hello/);
  assert.doesNotMatch(film([{ ...title, hidden: true }], all, 100), /Hello|data-layer/);
  assert.match(film([{ ...title, hidden: true }], all, 100), /video/);
  // the middle is cut: it stays up through the join, at full strength
  const joined = [{ from: 0, to: 3 }, { from: 5, to: 60 }];
  for (const f of [89, 90, 91]) assert.match(film([title], joined, f), /opacity:1[;"].*Hello/);
  assert.doesNotMatch(film([title], joined, 120), /Hello/);
  const without = [{ from: 0, to: 1 }, { from: 7, to: 60 }];
  const clock = { id: 'g', name: 'G', kind: 'graphic', from: 2, to: 6, use: 'Clock', values: { say: 'at' } };
  for (const f of [0, 29, 30, 31, 100]) {
    const html = film([title, clock, zoom('z', 2, 6)], without, f);
    assert.doesNotMatch(html, /Hello|<i>/);
    assert.deepEqual(scales(html), []);
  }
  // two at once multiply: never smaller than the frame, and gone when both are over
  const two = [zoom('a', 1, 4), zoom('b', 3, 6, { x: 0.1 })];
  assert.deepEqual([45, 105, 150, 180].map((f) => scales(film(two, all, f))), [[2], [2, 2], [2], []]);
  // it goes to its own point; in a frame that cuts the sides off, to where that point is now, and never outside it
  const goesTo = (x, vars = {}) => {
    const [, origin] = /transform-origin:(clamp\(.*?100%\) clamp\(.*?100%\))/.exec(film([zoom('a', 1, 4, { x, y: 0.5 })], all, 45));
    return origin.split(/(?<=100%\)) /).map((side) => {
      const [, point, size, plain, off, none] = /^clamp\(0%, ([\d.]+)% \* var\((--[\w-]+), ([\d.]+)\) - var\((--[\w-]+), ([\d.]+)%\), 100%\)$/.exec(side);
      return Math.round(Math.max(0, Math.min(100, point * (vars[size] ?? plain) - (vars[off] ?? none))));
    });
  };
  assert.deepEqual(goesTo(0.3), [30, 50]);
  const middle = { '--film-wide': 2, '--film-left': 50 };
  assert.deepEqual([0.5, 0.6, 0.1].map((x) => goesTo(x, middle)), [[50, 50], [70, 50], [0, 50]]);
  // the part that is moved in front plays its layer again from its start
  const moved = [{ from: 4, to: 6 }, { from: 0, to: 4 }];
  assert.match(film([clock], moved, 10), /<i>at 10 10 60<\/i>/);
  assert.match(film([clock], moved, 130), /<i>at 10 10 60<\/i>/);
  // a layer that starts between two frames has a clock that does too
  assert.match(film([{ ...clock, from: 2.01 }], all, 61), /<i>at 0\.7\d* 0\.7\d* 119\.7\d*<\/i>/);
  assert.match(film([{ ...clock, use: 'Own' }], all, 100), /letter-spacing:9px.*own/);
  assert.equal(await problem([clock], all, 0), null);
  assert.match(await problem([{ ...clock, use: 'Gone' }], all, 0), /"G" is not in the film: graphics\.tsx has no Gone/);
});
