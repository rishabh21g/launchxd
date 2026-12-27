// What the agent is given to decide an edit from: how a video is said, measured against itself, and the notes on why the
// film is as it is.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { readBoard } from '../editor/board.mjs';
import { pulse, readFootage } from '../editor/footage.mjs';
import { runner } from '../editor/proc.mjs';
import { EDIT_NOTES, editPrompt, makePrompt, suggestPrompt } from '../editor/prompt.mjs';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const none = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'FFmpeg is not installed';

/** Sentences of `count` words, each word `len` seconds, `gap` seconds after the one before. */
const speak = (plan) => {
  const words = [];
  let t = 0;
  for (const { count = 8, len = 0.3, gap = 0.2 } of plan) {
    t += gap;
    for (let i = 0; i < count; i++) {
      words.push({ text: i === count - 1 ? 'end.' : 'word', from: t, to: t + len });
      t += len;
    }
  }
  return words;
};
const levels = (words, db) => Array.from({ length: Math.ceil(words.at(-1).to * 10) }, (_, i) => ({ at: i / 10, db: db(i / 10) }));

describe('how a video is said', () => {
  const even = Array.from({ length: 8 }, () => ({}));
  test('an even speaker has nothing that stands out, whether slow or fast', () => {
    for (const len of [0.2, 0.7]) {
      const words = speak(even.map(() => ({ len })));
      const p = pulse(words, levels(words, () => -20));
      assert.equal(p.usual.pace, Math.round(60 / len));
      assert.deepEqual(p.sentences.flatMap((s) => s.stands), []);
    }
  });
  test('a sentence is compared with this speaker, not with a fixed pace', () => {
    // the same sentence, said at the same speed, among slow ones and among fast ones
    const among = (len) => pulse(speak(even.map((s, i) => (i === 3 ? { len: 0.4 } : { len }))), []).sentences[3].stands;
    assert.deepEqual([among(0.7), among(0.2)], [['faster'], ['slower']]);
  });
  test('a loud sentence and a long wait are found', () => {
    const words = speak(even.map((s, i) => (i === 5 ? { gap: 3 } : {})));
    const loud = pulse(words, []).sentences[2];
    const p = pulse(words, levels(words, (t) => (t >= loud.from && t < loud.to ? -10 : -20)));
    assert.deepEqual(p.sentences[2].stands, ['louder']);
    assert.match(p.sentences[4].stands.join(), /^3 s of nothing said after it$/);
    assert.equal(p.sentences.filter((s) => s.stands.length).length, 2);
  });
  test('too little is not judged, and no speech is no pulse', () => {
    assert.deepEqual(pulse(speak([{}, { len: 1 }, {}]), []).sentences.flatMap((s) => s.stands), []);
    assert.equal(pulse([], []), null);
  });
  test('it is written beside the notes, for a video with speech, without, and without sound', { skip: none }, async () => {
    // six sentences of a second each; what is heard during the third is far louder than the rest
    const said = Array.from({ length: 24 }, (_, i) => ({ w: i % 4 === 3 ? 'end.' : 'word', s: i / 4, e: (i + 1) / 4 }));
    const script = path.join(dir, 'skills/launchxd-talking-head/scripts/transcribe.py');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(path.join(dir, 'skills/launchxd-talking-head/SKILL.md'), '');
    fs.writeFileSync(script, `require('fs').writeFileSync(process.argv[4], '${JSON.stringify({ words: said })}')`);
    for (const [name, sound, heard] of [['talk', true, true], ['hum', true, false], ['mute', false, false]]) {
      const root = path.join(dir, name);
      fs.mkdirSync(path.join(root, 'src/films/main'), { recursive: true });
      fs.writeFileSync(path.join(root, 'src/films.ts'), 'main: { component: Film, duration, fps: 30 }');
      const original = path.join(root, 'original.mp4');
      const tone = "sine=d=6,volume='if(between(t,2,3),1,0.2)':eval=frame";
      const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=30:d=6', ...(sound ? ['-f', 'lavfi', '-i', tone] : []), '-pix_fmt', 'yuv420p', original], { encoding: 'utf8' });
      assert.equal(made.status, 0, made.stderr);
      const transcriber = async () => {
        if (!heard) throw new Error('no transcriber here');
        return { python: process.execPath, engine: 'whisper.cpp' };
      };
      await readFootage({ root, original, home: dir, run: runner(new AbortController().signal, root), say: () => {}, transcriber });
      const p = JSON.parse(fs.readFileSync(path.join(root, 'footage/pulse.json'), 'utf8'));
      const notes = fs.readFileSync(path.join(root, 'footage/NOTES.md'), 'utf8');
      if (heard) {
        assert.deepEqual(p.sentences.map((s) => s.stands.join()), ['', '', 'louder', '', '', ''], JSON.stringify(p));
        assert.match(notes, /How it is said[\s\S]*usual pace is 240 words[\s\S]*- 2\.00 - 3\.00: louder/);
      } else {
        assert.deepEqual(p, { usual: null, sentences: [] }, name);
        assert.doesNotMatch(notes, /How it is said/);
      }
    }
  });
});

describe('why a film is edited as it is', () => {
  const e = { request: 'x', film: 'main', frame: 0, fps: 30, taste: [], skillDir: '/skill' };
  const agents = ['launchxd', 'launchxd-talking-head'].map((name) => ({ name, about: '', dir: `/a/${name}` }));
  const whole = editPrompt({ ...e, footage: true, full: true, whole: true, agents });
  test('a change is told of the notes only when there are some', () => {
    assert.match(editPrompt({ ...e, notes: true }), /src\/films\/main\/EDIT\.md holds/);
    assert.doesNotMatch(editPrompt(e), /EDIT\.md/);
  });
  test('a whole edit reads the video before it cuts, and what they wrote says who it is for', () => {
    assert.match(whole, /caption of the post[\s\S]*1\. Read it[\s\S]*\/a\/launchxd\/references\/editing\.md[\s\S]*EDIT\.md[\s\S]*2\. Story and cut/);
    assert.doesNotMatch(whole, /punch-ins on the lines that matter/);
    const steps = [...whole.matchAll(/^(\d)\. /gm)].map((m) => Number(m[1]));
    assert.deepEqual(steps, [1, 2, 3, 4, 5, 6]);
  });
  test('a new film is thought through first too', () => {
    const p = makePrompt({ prompt: 'A film', shape: 'wide', size: [1920, 1080], length: 'auto', skill: '/skill', taste: [], root: '/film' });
    assert.ok(p.includes(EDIT_NOTES));
  });
  test('the notes are in src, where an undo and every agent reach them, and the person can read them', () => {
    assert.match(EDIT_NOTES, /^src\//);
    const root = path.join(dir, 'board');
    fs.mkdirSync(path.join(root, 'src/films/main'), { recursive: true });
    fs.writeFileSync(path.join(root, EDIT_NOTES), '# Edit\nRead: a repair');
    assert.deepEqual(readBoard(root).notes, [{ label: 'How it is edited', text: '# Edit\nRead: a repair' }]);
  });
  test('a learned rule says which films it is for', () => {
    assert.match(suggestPrompt({ edits: [], rules: [], dismissed: [] }), /only show it for some films, say in the sentence for which/);
  });
});
