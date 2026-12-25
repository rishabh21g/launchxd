// What a finished edit is reported with: what was checked, what somebody has to listen to, and, when the person asks,
// how close the film came to its reference. Only what was measured: no score is made up from it.
import fs from 'node:fs';
import path from 'node:path';
import { skillDir } from './library.mjs';
import { runner } from './proc.mjs';
import { findPython } from './python.mjs';

const lines = (text) => new Set((text ?? '').split('\n').map((l) => l.trim()).filter(Boolean));
/** The lines only one of two texts has. */
const changed = (before, after) => {
  const [a, b] = [lines(before), lines(after)];
  return [...[...a].filter((l) => !b.has(l)), ...[...b].filter((l) => !a.has(l))].filter((l) => !/^(\/\/|\/?\*)/.test(l));
};
const SOUNDS = /<Audio\b|<Sfx\b|<Music\b|\bsfx\b|\bmusic\b|\bvolume\b|\.(mp3|wav|m4a|ogg)\b/i;

/** What in these files can be heard, for a person to listen to. `read(side, path)` gives a file `before` or `after` the edit. */
export function toHear(files, read) {
  const found = new Set();
  for (const { path: file } of files) {
    if (!/\.(ts|tsx)$/.test(file)) continue;
    const diff = changed(read('before', file), read('after', file));
    if (/\/films\/[^/]+\/cut\.ts$/.test(file) && diff.length) found.add('The joins where it was cut');
    else if (diff.some((l) => SOUNDS.test(l))) found.add('The sounds and music it changed');
  }
  return [...found];
}

/** The rows of match.json as the page shows them. A plain render is not made as loud as an export is, so loudness says nothing. */
export function readMatch(file) {
  const { rows, copied_frames: copies = [] } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const text = (v) => (Array.isArray(v) ? v.join(' × ') : String(v ?? ''));
  return {
    copied: copies.length,
    rows: rows.filter((r) => r.what !== 'loudness' && ['close', 'near', 'off'].includes(r.verdict)).map((r) => ({ what: String(r.what), ref: text(r.ref), film: text(r.new), verdict: r.verdict })),
  };
}

const BLANK = { step: null, error: null, rows: [], copied: 0 };
/** Compares the film with its reference, one at a time. The film may go on changing meanwhile: it is drawn from a bundle. */
export function createCompare({ root, home, python, run: make = runner }) {
  let running = null;
  return {
    /** Tells `show` each state it goes through, the last of which is how it ended. */
    async start({ id, film, study, show }) {
      if (running) throw new Error('A comparison is running already. Wait for it, or stop it first.');
      const inspire = skillDir(root, 'launchxd-inspire');
      if (!inspire) throw new Error('The Inspire agent is not installed. Install the LaunchXd agents, then compare again.');
      const ctl = new AbortController();
      const run = make(ctl.signal, root);
      let over;
      running = { id, ctl, over: new Promise((r) => (over = r)) };
      const work = path.join('.launchxd', 'compare');
      const at = (f) => path.join(work, f);
      const say = (step) => !ctl.signal.aborted && show({ ...BLANK, status: 'running', step });
      const must = async (cmd, args) => {
        const r = await run(cmd, args);
        if (!r.ok) throw new Error(r.out || 'It stopped without saying why.');
      };
      try {
        const remotion = path.join('node_modules', '@remotion', 'cli', 'remotion-cli.js');
        say('Drawing a small copy of the film');
        fs.rmSync(path.join(root, work), { recursive: true, force: true });
        fs.mkdirSync(path.join(root, work), { recursive: true });
        await must(process.execPath, [remotion, 'bundle', 'src/index.ts', `--out-dir=${at('bundle')}`, '--log=error']);
        await must(process.execPath, [remotion, 'render', at('bundle'), film, at('film.mp4'), '--scale=0.5', '--codec=h264', '--log=error']);
        say('Measuring it against the reference');
        const py = await (python ?? findPython)(home, run, say);
        await must(py, [path.join(inspire, 'scripts', 'match.py'), path.join(study, 'dna.json'), at('film.mp4'), '--out', at('match')]);
        show({ ...BLANK, status: 'done', ...readMatch(path.join(root, at('match'), 'match.json')) });
      } catch (e) {
        show(ctl.signal.aborted ? { ...BLANK, status: 'stopped' } : { ...BLANK, status: 'failed', error: e.message });
      } finally {
        fs.rmSync(path.join(root, work), { recursive: true, force: true });
        running = null;
        over();
      }
    },
    stop: (id) => running?.id === id && running.ctl.abort(),
    async close() {
      running?.ctl.abort();
      await running?.over;
    },
  };
}
