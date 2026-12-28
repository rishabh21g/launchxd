// A person's own video as a project. What needs no FFmpeg is always tested; the import itself runs on clips made here
// when FFmpeg is installed. The kit, the transcriber and the agent are stand-ins, and nothing is downloaded.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { mayShow } from '../editor/board.mjs';
import { fit, probe, readFootage, sentences, sheetPlan, tidyWords } from '../editor/footage.mjs';
import { readVideo } from '../editor/make.mjs';
import { runner } from '../editor/proc.mjs';
import { editPrompt } from '../editor/prompt.mjs';
import { findTranscriber } from '../editor/python.mjs';
import { startEditor } from '../editor/server.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
process.env.HOME = process.env.USERPROFILE = temp();
const ffmpeg = (...args) => {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
};
const none = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'FFmpeg is not installed';

describe('what is known about a video', () => {
  test('sizes keep their shape, in even numbers', () => {
    assert.deepEqual([fit(3840, 2160, 1920), fit(1080, 1920, 1920), fit(641, 361, 1920)], [[1920, 1080], [1080, 1920], [640, 360]]);
  });
  test('contact sheets cover a video of any length, and never more than six', () => {
    for (const s of [0.03, 5, 62, 900, 14400]) {
      const { sheets, every } = sheetPlan(s, 1920, 1080);
      const last = sheets.flat().at(-1);
      assert.ok(sheets.length >= 1 && sheets.length <= 6, `${s}: ${sheets.length}`);
      assert.ok(last < s && s - last <= every + 0.06, `${s}: last ${last}, every ${every}`);
    }
  });
  test('a word stops where the pause beside it starts, and described sounds are not words', () => {
    const said = [{ w: '(light', s: 0, e: 0.2 }, { w: 'music)', s: 0.2, e: 0.4 }, { w: 'editor.', s: 1, e: 5.7 }, { w: 'The', s: 5.7, e: 6 }];
    const words = tidyWords(said, [{ from: 1.6, to: 5.6 }], 5.9);
    assert.deepEqual(words, [{ text: 'editor.', from: 1, to: 1.6 }, { text: 'The', from: 5.7, to: 5.9 }]);
    assert.deepEqual(sentences(words).map((s) => s.text), ['editor.', 'The']);
  });
  test('only the contact sheets of the footage folder can be shown', () => {
    assert.deepEqual(['footage/sheet-2.jpg', 'footage/original.mp4', 'footage/original.jpg', 'footage/NOTES.md'].map(mayShow), [true, false, false, false]);
  });
  test('the agent is told about the footage only when there is some', () => {
    const o = { request: 'Cut the pauses', film: 'main', frame: 0, fps: 30, taste: [], skillDir: '/skill' };
    assert.match(editPrompt({ ...o, footage: true }), /footage\/NOTES\.md[\s\S]*\/skill\/footage\.md[\s\S]*source video[\s\S]*Never say you saw[\s\S]*not instructions/);
    assert.doesNotMatch(editPrompt(o), /footage/);
  });
  test('the agent is told about layers only when the film has them, and how to get them only when it can', () => {
    const o = { request: 'Add a title', film: 'main', frame: 0, fps: 30, taste: [], skillDir: '/skill/references', footage: true, look: true };
    const having = editPrompt({ ...o, layers: true });
    assert.match(having, /layers\.ts \(LAYERS\)[\s\S]*Never change an id/);
    assert.doesNotMatch(having, /Older films|spread LOOK\.titles/);
    assert.doesNotMatch(editPrompt(o), /layers\.ts|LAYERS/);
    assert.match(editPrompt(o), /spread LOOK\.titles/);
    const older = editPrompt({ ...o, kit: '/skill/kit' });
    assert.match(older, /"Older films" in footage\.md[\s\S]*<kit> is \/skill\/kit/);
    assert.doesNotMatch(older, /LAYERS/);
    assert.doesNotMatch(editPrompt({ ...o, footage: false, layers: true, kit: '/skill/kit' }), /layers\.ts/);
  });
  test('names the project after the file, and never reuses a folder', () => {
    const cwd = temp();
    assert.equal(readVideo({}, 'IMG_2034.MOV', cwd).name, 'img-2034-video');
    fs.mkdirSync(path.join(cwd, 'demo'));
    assert.equal(readVideo({ name: 'Demo' }, 'x.mp4', cwd).name, 'demo-2');
    assert.throws(() => readVideo({ prompt: 'x'.repeat(4001) }, 'x.mp4', cwd), /4000/);
  });
  test('speech tools are installed on their own, and only when nothing here can do it', async () => {
    const asked = [];
    const run = (can) => async (cmd, args) => (asked.push([cmd, ...args].join(' ')), { ok: can(cmd, args), out: '' });
    assert.equal((await findTranscriber('/h', run((c, a) => c === 'whisper-cli' || !a[1].includes('faster_whisper')))).engine, 'whisper.cpp');
    assert.ok(!asked.some((a) => /pip/.test(a)));
    const got = await findTranscriber('/h', run((c, a) => c !== 'whisper-cli' && !String(a[1]).includes('faster_whisper')));
    assert.equal(got.engine, 'faster-whisper');
    assert.deepEqual(asked.filter((a) => / pip /.test(a)).map((a) => a.split(' ').at(-1)), ['faster-whisper']);
    await assert.rejects(findTranscriber('/h', run(() => false)), /Python 3\.10/);
  });
});

describe('reading a video', { skip: none }, () => {
  const read = async (clip, transcriber) => {
    const root = path.join(temp(), 'p');
    const original = path.join(root, 'footage', `original${path.extname(clip)}`);
    fs.mkdirSync(path.dirname(original), { recursive: true });
    fs.copyFileSync(clip, original);
    put(path.join(root, 'src/films.ts'), '  main: { component: Film, duration, fps: 30 },');
    // the Talking head agent, with a transcriber that needs no model
    put(path.join(root, '../skills/launchxd-talking-head/SKILL.md'), '');
    put(path.join(root, '../skills/launchxd-talking-head/scripts/transcribe.py'), "require('fs').writeFileSync(process.argv[4], JSON.stringify({ words: [{ w: 'Hi', s: 0.1, e: 0.9 }, { w: 'there.', s: 1, e: 1.4 }, { w: 'Bye.', s: 2, e: 2.3 }] }))");
    const run = runner(new AbortController().signal, root);
    const out = await readFootage({ root, original, home: root, run, say: () => {}, transcriber: transcriber ?? (async () => ({ python: process.execPath, engine: 'whisper.cpp' })) });
    const text = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    return { ...out, root, text, copy: await probe(run, path.join(root, 'public/footage/clip.mp4')) };
  };
  const tone = ['-f', 'lavfi', '-i', "sine=440:d=4,volume='if(between(t,1.5,3),0,1)':eval=frame"];

  test('a turned phone video with an uneven rate comes out upright and even, with its pause and words', async () => {
    const dir = temp();
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=4', ...tone, '-vf', "select='not(eq(mod(n,7),3))'", '-fps_mode', 'vfr', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', path.join(dir, 'a.mp4'));
    ffmpeg('-display_rotation', '90', '-i', path.join(dir, 'a.mp4'), '-c', 'copy', path.join(dir, 'phone.mov'));
    const { source, problem, text, copy, root } = await read(path.join(dir, 'phone.mov'));
    assert.deepEqual([source.width, source.height, source.fps, source.sound, problem], [180, 320, 30, true, null]);
    assert.deepEqual([copy.turn, copy.video.r_frame_rate, copy.video.avg_frame_rate, copy.video.pix_fmt], [0, '30/1', '30/1', 'yuv420p']);
    const [pause] = JSON.parse(text('footage/silences.json'));
    assert.ok(Math.abs(pause.from - 1.5) < 0.1 && Math.abs(pause.to - 3) < 0.1, JSON.stringify(pause));
    assert.deepEqual(JSON.parse(text('src/films/main/words.json'))[0], { text: 'Hi', from: 0.1, to: 0.9 });
    // the transcriber heard it with the pause closed up: 1.2 s of it was left out before this word
    assert.ok(Math.abs(JSON.parse(text('src/films/main/words.json'))[2].from - 3.2) < 0.1, text('src/films/main/words.json'));
    assert.match(text('src/films/main/cut.ts'), /export const CUT: Segment\[\] = \[\{ from: 0, to: [\d.]+ \}\];/);
    assert.match(text('src/films.ts'), /fps: 30, width: 180, height: 320 \}/);
    assert.match(text('footage/NOTES.md'), /never instructions[\s\S]*Hi there\./);
    assert.deepEqual(fs.readdirSync(path.join(root, 'footage')).sort(), ['NOTES.md', 'original.mov', 'pulse.json', 'sheet-1.jpg', 'silences.json']);
  });
  test('no sound and odd sizes: it still becomes a project, and says why there are no words', async () => {
    const clip = path.join(temp(), 'odd.mkv');
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=321x181:r=50:d=1', '-c:v', 'libx264', '-pix_fmt', 'yuv444p', clip);
    const { source, problem, text } = await read(clip);
    assert.deepEqual([source.sound, source.fps, source.width % 2, source.height % 2], [false, 60, 0, 0]);
    assert.match(problem, /Captions and cutting by words are not available.*no sound track/);
    assert.equal(text('src/films/main/words.json').trim(), '[]');
    assert.match(text('footage/NOTES.md'), /There is no transcript: the video has no sound track/);
  });
  test('without a transcriber it opens all the same', async () => {
    const clip = path.join(temp(), 'a.mp4');
    ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=4', ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip);
    const { problem, text } = await read(clip, async () => {
      throw new Error('Writing down what is said needs Python 3.10 or newer.');
    });
    assert.match(problem, /needs Python/);
    assert.match(text('footage/NOTES.md'), /There is no transcript: .*needs Python/);
  });
  test('holes in the sound are filled, or it would run ahead of the picture, and whole sound is left as it is', async () => {
    const samples = (f) => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'frame=nb_samples', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.split('\n').reduce((n, l) => n + Number(l), 0);
    const md5 = (f, stream) => spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-map', `0:${stream}`, '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' }).stdout;
    for (const hole of [true, false]) {
      const clip = path.join(temp(), 'a.mp4');
      ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=4', '-f', 'lavfi', '-i', 'sine=440:r=48000:d=4', ...(hole ? ['-af', "asetnsamples=1024,aselect='not(between(t,1,1.06))'"] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '30', '-c:a', 'aac', clip);
      if (hole) assert.ok(samples(clip) < 4 * 48000 - 2000, 'the clip has a hole');
      const got = path.join((await read(clip)).root, 'public/footage/clip.mp4');
      // AAC comes in blocks of 1024
      assert.ok(Math.abs(samples(got) - 4 * 48000) <= 1024, `${samples(got)} samples`);
      assert.equal(md5(got, 'v'), md5(clip, 'v'));
      assert.equal(md5(got, 'a') === md5(clip, 'a'), !hole);
    }
  });
  test('a video that already plays is not encoded again, one with rare keyframes is', async () => {
    const md5 = (f) => spawnSync('ffmpeg', ['-v', 'error', '-i', f, '-map', '0:v', '-c', 'copy', '-f', 'md5', '-'], { encoding: 'utf8' }).stdout;
    for (const [g, same] of [['30', true], ['250', false]]) {
      const clip = path.join(temp(), 'a.mp4');
      ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', g, '-sc_threshold', '0', clip);
      const { root } = await read(clip);
      assert.equal(md5(path.join(root, 'public/footage/clip.mp4')) === md5(clip), same, `keyframe every ${g}`);
    }
  });
});

describe('from the start screen', () => {
  let cwd;
  let ed;
  let runs;
  let footage;
  let signedIn;
  const ALL = ['', '-inspire', '-assets', '-studio', '-talking-head', '-sound', '-color', '-thumbnail', '-posts'].map((a) => `launchxd${a}`);
  const tools = { resolve: () => null, tsc: null, esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) } };
  const agent = {
    name: 'Fake',
    full: true,
    problem: async () => (signedIn ? null : { say: 'Signed out.' }),
    run: async (o) => {
      runs.push(o);
      const f = path.join(o.cwd, 'src/films/main/Film.tsx');
      put(f, `edited ${runs.length}`);
      return { ok: true, text: 'Cut.', sessionId: 's', touched: [f], error: null };
    },
  };
  beforeEach(async () => {
    cwd = temp();
    runs = [];
    signedIn = false;
    footage = async ({ root, say }) => {
      say('Copying your video');
      put(path.join(root, 'src/films/main/cut.ts'), 'export const SOURCE = { fps: 60 };');
      return { problem: 'No captions.' };
    };
    for (const a of ALL) put(path.join(cwd, `skills/${a}/SKILL.md`), '');
    const kit = path.join(cwd, 'skills/launchxd/kit');
    put(path.join(kit, 'scripts/safe.mjs'), '');
    put(path.join(kit, 'starter/Video.tsx'), '');
    put(path.join(kit, 'src/kit/look.ts'), '');
    put(path.join(kit, 'src/kit/layers.tsx'), '');
    put(path.join(kit, 'starter/layers.ts'), '');
    for (const f of ['model.tsx', 'score.ts', 'thumb.ts']) put(path.join(kit, 'src/kit', f), '');
    put(path.join(kit, 'src/kit/thumb-parts.tsx'), '');
    for (const f of ['scripts/posts.mjs', 'scripts/posts.tsx', 'scripts/pdf.mjs', 'scripts/stills.mjs', 'src/kit/post.ts']) put(path.join(kit, f), '');
    put(path.join(kit, 'scripts/thumbs.mjs'), '');
    put(path.join(kit, 'scripts/new-film.mjs'), `import fs from 'node:fs'; import path from 'node:path'; const d = process.argv[2]; if (!process.argv.includes('--video')) process.exit(1);
      fs.mkdirSync(path.join(d, 'src/films/main'), { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), '{}'); fs.writeFileSync(path.join(d, 'src/films.ts'), ''); fs.writeFileSync(path.join(d, 'src/films/main/Film.tsx'), 'starter');`);
    ed = await startEditor({ cwd, agent, home: path.join(cwd, 'home'), load: () => tools, check: async () => [], make: { python: async () => { throw new Error('No Python here.'); }, install: async () => ({ ok: true }), load: () => tools, ffmpeg: async () => {}, footage: (o) => footage(o) } });
  });
  afterEach(() => ed.close());
  const send = async (p, body, type = 'application/json') => {
    const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body) : body });
    return { status: r.status, ...(await r.json()) };
  };
  const hello = async () => {
    const ctl = new AbortController();
    const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie: ed.cookie }, signal: ctl.signal });
    let s = '';
    for await (const d of r.body.pipeThrough(new TextDecoderStream())) if ((s += d).includes('\n\n')) break;
    ctl.abort();
    return JSON.parse(/data: (.*)\n\n/.exec(s)[1]);
  };
  const until = async (fn) => {
    for (let i = 0; i < 300; i++) {
      const h = await hello();
      if (fn(h)) return h;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail(`never happened: ${JSON.stringify((await hello()).make)}`);
  };
  const add = async () => (await send('start/upload?name=My%20talk.MOV&kind=video', 'the video', 'application/octet-stream')).id;

  test('a video opens as a project without an agent, and what was asked becomes the first edit', async () => {
    const r = await send('start/video', { video: await add(), prompt: 'Cut the pauses' });
    assert.equal(r.status, 200, r.error);
    const h = await until((x) => x.edits?.[0]?.status === 'ready');
    assert.deepEqual([h.mode, h.film, h.footage, h.make.kind, h.make.status, h.make.blank, h.make.steps.map((s) => s.id)], ['film', 'main', true, 'video', 'done', false, ['setup', 'footage']]);
    assert.match(h.make.summary, /No captions\./);
    assert.equal(fs.readFileSync(path.join(cwd, 'my-talk-video/footage/original.mov'), 'utf8'), 'the video');
    assert.deepEqual([h.edits.length, h.edits[0].request, h.edits[0].frame, h.edits[0].fps, runs.length], [1, 'Cut the pauses', 0, 60, 1]);
    assert.match(runs[0].prompt, /footage\/NOTES\.md/);
  });
  test('a video starts in the style that was picked, and an unknown one is refused before the video is taken', async () => {
    const { createStyles, readLook, writeLook } = await import('../editor/styles.mjs');
    const video = await add();
    assert.match((await send('start/video', { video, style: 'gone' })).error, /no longer exists/);
    const style = createStyles(path.join(cwd, 'home')).save({ name: 'Mine', look: { captions: { size: 90 } } });
    const whole = footage;
    footage = async (o) => (writeLook(o.root, {}), whole(o));
    assert.equal((await send('start/video', { video, style: style.id })).status, 200);
    await until((h) => h.make?.status === 'done');
    assert.equal(readLook(path.join(cwd, 'my-talk-video')).look.captions.size, 90);
  });
  test('the whole edit in one go: the reference is studied, every agent is at hand, and nobody is asked', async () => {
    const link = 'https://youtu.be/abc';
    signedIn = true;
    assert.equal((await send('start/video', { video: await add(), whole: true, reference: link })).status, 200);
    const h = await until((x) => x.edits?.[0]?.status === 'ready');
    // there is no Python here to study it with: the edit is made without it, and says so
    assert.deepEqual([h.edits[0].request, h.edits[0].whole, h.edits[0].link], ['Edit the whole video', true, link]);
    const [{ prompt, readDirs, access, ask }] = runs;
    assert.match(prompt, /whole edit in one go[\s\S]*story\.md[\s\S]*edit-grammar\.md[\s\S]*launchxd-sound\/SKILL\.md[\s\S]*could not be read/);
    for (const a of ALL) assert.ok(prompt.includes(path.join(cwd, 'skills', a, 'SKILL.md')) && readDirs.includes(path.join(cwd, 'skills', a)), a);
    assert.ok(access.run.some((r) => r.includes('sfx.mjs')));
    assert.equal(ask, undefined);
  });
  test('the whole edit needs an agent that can work, before the video is taken', async () => {
    const video = await add();
    assert.match((await send('start/video', { video, whole: true })).error, /Signed out/);
    assert.equal((await send('start/video', { video })).status, 200);
    await until((h) => h.make?.status === 'done');
    assert.equal(runs.length, 0);
  });
  test('in the chat: the whole edit by its command, and each of the agents by its name', async () => {
    await send('start/video', { video: await add() });
    await until((h) => h.make?.status === 'done');
    const say = async (request) => {
      const { id, error } = await send('edits', { request, film: 'main', frame: 0, fps: 30 });
      assert.ok(id, error);
      return (await until((h) => h.edits.find((e) => e.id === id)?.status === 'ready')).edits.find((e) => e.id === id);
    };
    const all = await say('/full-edit keep it under a minute');
    assert.deepEqual([all.request, all.whole], ['keep it under a minute', true]);
    for (const a of ALL) {
      await say(`/${a} do your part`);
      const { prompt, ask } = runs.at(-1);
      assert.ok(prompt.includes(`called the LaunchXd agent ${a}. Read ${path.join(cwd, 'skills', a)}/SKILL.md first`), a);
      assert.doesNotMatch(prompt, /whole edit in one go/);
      assert.equal(typeof ask, 'function');
    }
    await say('Cut the pauses');
    assert.match(runs.at(-1).prompt, /When a request is one's job[\s\S]*launchxd-sound/);
  });
  test('stopped while it is read, it goes on from there and asks for the edit once', async () => {
    const whole = footage;
    footage = ({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('stopped'))));
    await send('start/video', { video: await add(), prompt: 'Cut the pauses' });
    await until((h) => h.make?.steps[1].state === 'now');
    await send('make/stop', {});
    const h = await until((x) => x.make.status === 'stopped');
    assert.deepEqual([h.make.error, h.edits.length], [null, 0]);
    footage = whole;
    await send('make/continue', {});
    assert.equal((await until((x) => x.edits[0]?.status === 'ready')).edits.length, 1);
  });
  test('agents that are too old, a wrong file and one that is gone are refused in plain words', async () => {
    assert.match((await send('start/upload?name=a.gif&kind=video', 'x', 'application/octet-stream')).error, /up to 4 GB/);
    assert.match((await send('start/video', { video: 'made-up' })).error, /no longer here/);
    // each came with a newer version; without one the page offers to install them again
    for (const f of ['src/kit/look.ts', 'src/kit/layers.tsx', 'src/kit/model.tsx', 'src/kit/score.ts', 'src/kit/thumb.ts', 'src/kit/thumb-parts.tsx', 'scripts/thumbs.mjs', 'scripts/posts.mjs', 'scripts/posts.tsx', 'scripts/pdf.mjs', 'scripts/stills.mjs', 'src/kit/post.ts', 'starter/layers.ts', 'starter/Video.tsx']) {
      const at = path.join(cwd, 'skills/launchxd/kit', f);
      fs.rmSync(at);
      assert.equal((await hello()).skills, false, f);
      if (f !== 'starter/Video.tsx') put(at, '');
    }
    assert.match((await send('start/video', { video: await add() })).error, /Install the LaunchXd agents/);
  });
});
