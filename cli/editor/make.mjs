// Makes a film from the start screen. The mechanical parts (folder, packages, fetching and measuring the reference) are
// done here; the agent only gets the creative part, and only LaunchXd's own scripts to do it with.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readBoard } from './board.mjs';
import { brandLook, putBrand } from './brands.mjs';
import { fetchVideo } from './download.mjs';
import { needFfmpeg } from './ffmpeg.mjs';
import { keepFile } from './files.mjs';
import { WHOLE_EDIT } from './edits.mjs';
import { originalOf, readFootage } from './footage.mjs';
import { skillDir } from './library.mjs';
import { createPages, linksIn, NeedsChrome, webLink } from './pages.mjs';
import { makePrompt, repairPrompt } from './prompt.mjs';
import { runner } from './proc.mjs';
import { loadTools } from './project.mjs';
import { readReference, wantsVideo } from './reference.mjs';
import { readLook, withValue, writeLook } from './styles.mjs';
import { themesOf } from './themes.mjs';
import { writeJson } from './taste.mjs';

export const SHAPES = { wide: [1920, 1080], vertical: [1080, 1920], square: [1080, 1080] };
export const LENGTHS = ['auto', '15', '30', '45', '60'];
const LABELS = { setup: 'Set up the film', footage: 'Read your video', pages: 'Open your links', reference: 'Study the reference', build: 'Direct and build', check: 'Check the film' };
const FILM = path.join('src', 'films', 'main', 'Film.tsx');

const slug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-$/, '');
/** A folder name nothing has yet. */
const freeName = (base, cwd) => {
  let name = base;
  for (let i = 2; fs.existsSync(path.join(cwd, name)); i++) name = `${base}-${i}`;
  return name;
};

/** Checks what came with the person's own video. `file` is its name; what they want done to it can wait. */
export function readVideo(b, file, cwd) {
  const prompt = String(b.prompt ?? '').trim();
  if (prompt.length > 4000) throw new Error('Keep what should change under 4000 characters.');
  const want = slug(String(b.name ?? '')) || slug(path.parse(file).name);
  return { kind: 'video', prompt, whole: b.whole === true, reference: webLink(b.reference), shape: 'wide', name: freeName(b.name && want ? want : want && want !== 'video' ? `${want.replace(/-video$/, '')}-video` : 'my-video', cwd) };
}

/** Checks what the start screen sent. Throws words the person can act on. */
export function readBrief(b, cwd) {
  const prompt = String(b.prompt ?? '').trim();
  const product = webLink(b.product);
  if (!prompt && !product) throw new Error('Say what the film is about, or give the product’s link.');
  if (prompt.length > 8000) throw new Error('Keep the brief under 8000 characters.');
  if (!SHAPES[b.shape ?? 'wide']) throw new Error('Pick a shape.');
  if (!LENGTHS.includes(b.length ?? 'auto')) throw new Error('Pick a length.');
  const want = slug(String(b.name ?? '')) || (product ? slug(new URL(product).hostname.replace(/^www\./, '').split('.')[0]) : slug(prompt.replace(/https?:\/\/\S+/g, ' ').trim().split(/\s+/).slice(0, 4).join(' '))) || 'film';
  const base = b.name || want.endsWith('film') ? want : `${want}-film`;
  return { prompt, product, reference: webLink(b.reference), shape: b.shape ?? 'wide', length: b.length ?? 'auto', name: freeName(base, cwd) };
}

const referenceScript = (python, dir) => `// Runs the Inspire agent's scripts for this film: node scripts/reference.mjs <style|match> ...  (written by the editor)
import { spawnSync } from 'node:child_process';
import { guardArgs } from './safe.mjs';
guardArgs();
const [name, ...args] = process.argv.slice(2);
const scripts = ${JSON.stringify({ style: path.join(dir, 'style.py'), match: path.join(dir, 'match.py') }, null, 2)};
if (!Object.hasOwn(scripts, name)) {
  console.error('usage: node scripts/reference.mjs <style|match> ...');
  process.exit(64);
}
process.exit(spawnSync(${JSON.stringify(python)}, [scripts[name], ...args], { stdio: 'inherit' }).status ?? 1);
`;

/** The rate the film plays at: the video's own, as its cut.ts has it. */
const filmFps = (root) => Number(/\bfps: (\d+)/.exec(fs.readFileSync(path.join(root, 'src', 'films', 'main', 'cut.ts'), 'utf8'))?.[1] ?? 30);

const file = (root) => path.join(root, '.launchxd', 'make.json');
/** The making of a film opened again later; one cut off by closing the editor can be continued. */
export function loadMake(root) {
  try {
    const m = JSON.parse(fs.readFileSync(file(root), 'utf8'));
    return m.status === 'running' ? { ...m, status: 'stopped', activity: null } : m;
  } catch {
    return null;
  }
}

/**
 * @param state a new brief from readBrief with { root, images, models, clip }, one from readVideo with { root, video }, or what loadMake gave back
 * @param hooks { emit, opened(root), session() -> { build, check, taste }, ended() }
 */
export function createMaker({ state, agent, home = path.join(os.homedir(), '.launchxd'), hooks, tools = {} }) {
  const m = { status: 'stopped', activity: null, error: null, summary: '', sessionId: null, done: [], log: [], ...state };
  const { root } = m;
  let ctl = null;
  let going = null;
  const has = (step) => m.done.includes(step);
  const video = m.kind === 'video';
  const pages = createPages({ root, home, tools: tools.pages });
  const links = () => (video ? [] : linksIn(`${m.product ?? ''} ${m.prompt}`).slice(0, 4));
  const steps = () => (video ? ['setup', 'footage'] : ['setup', ...(links().length ? ['pages'] : []), ...(m.reference || m.clip ? ['reference'] : []), 'build', 'check']);
  const view = () => ({ kind: m.kind ?? 'film', status: m.status, activity: m.activity, error: m.error, summary: m.summary, name: m.name, failedAt: m.failedAt ?? null, chrome: (m.status === 'failed' && m.chrome) || null, blank: blank(), log: m.log.slice(-12), board: readBoard(root, m.study), steps: steps().map((s) => ({ id: s, label: LABELS[s], state: has(s) ? 'done' : m.at === s && m.status === 'running' ? 'now' : 'next' })) });
  const starter = () => (fs.existsSync(path.join(root, FILM)) ? createHash('sha256').update(fs.readFileSync(path.join(root, FILM))).digest('hex') : null);
  // until the agent writes the film there is only the kit's placeholder, which nobody should mistake for theirs
  const blank = () => m.status !== 'done' && (!has('setup') || starter() === m.starter);
  let shown = '';
  /** `same` says the activity is the last one, further along: it takes that line's place. */
  const put = (patch, same = false) => {
    Object.assign(m, patch);
    if (patch.activity) m.log = [...(same ? m.log.slice(0, -1) : m.log), { at: Date.now(), text: patch.activity }].slice(-60);
    if (fs.existsSync(path.join(root, 'src'))) writeJson(file(root), m);
    hooks.emit('make', view());
  };
  /** Files appear between the agent's words: the page hears of them too, but only when something is new. */
  const watch = () => {
    const now = JSON.stringify([blank(), readBoard(root, m.study)]);
    if (now === shown) return;
    shown = now;
    hooks.emit('make', view());
  };
  const must = async (p) => {
    const r = await p;
    if (!r.ok) throw new Error(r.out || 'It stopped without saying why.');
    return r;
  };

  /** Moves the video in under its own kind of name. Written beside its place first: half a video must not pass for it. */
  const keepOriginal = async (from) => {
    if (!from || !fs.existsSync(from)) throw new Error('Your video is no longer here. Start again and add it once more.');
    const to = path.join(root, 'footage', `original${path.extname(from).toLowerCase()}`);
    const half = path.join(root, 'footage', '.original');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    // the same disk only renames it; another has to copy, which for gigabytes must not hold up the server
    await fs.promises.rename(from, half).catch(() => fs.promises.copyFile(from, half));
    fs.renameSync(half, to);
    fs.rmSync(path.dirname(from), { recursive: true, force: true });
    return to;
  };

  const work = {
    async setup(run, signal) {
      const skill = skillDir(path.dirname(root), 'launchxd');
      const make = skill && path.join(skill, 'kit', 'scripts', 'new-film.mjs');
      if (!make || !fs.existsSync(make)) throw new Error('The LaunchXd agents are not installed. Install them, then continue.');
      // an older kit's scripts trust the film's source and whatever path they are given; an agent supplies both
      if (!fs.existsSync(path.join(path.dirname(make), 'safe.mjs'))) throw new Error('The LaunchXd agents here are an older version. Close the editor and run npx launchxd again to update them, then continue.');
      if (video && !fs.existsSync(path.join(skill, 'kit', 'starter', 'Video.tsx'))) throw new Error('The LaunchXd agents here cannot edit your own video yet. Close the editor and run npx launchxd again to update them, then continue.');
      // before anything is downloaded or an agent is paid for
      await (tools.ffmpeg ?? needFfmpeg)(run);
      const [w, h] = SHAPES[m.shape];
      if (!fs.existsSync(root)) {
        // copied beside its place and moved there whole, so stopping halfway leaves no half film
        const half = path.join(path.dirname(root), `.${path.basename(root)}.making`);
        fs.rmSync(half, { recursive: true, force: true });
        await must(run(process.execPath, [make, half, '--name', m.name, '--no-install', ...(video ? ['--video'] : [])]));
        fs.renameSync(half, root);
        put({});
      }
      if (video && !originalOf(root)) {
        put({ activity: 'Putting your video in the project' });
        put({ video: await keepOriginal(m.video) });
        if (signal.aborted) return;
      }
      if (m.shape !== 'wide') {
        const films = path.join(root, 'src', 'films.ts');
        fs.writeFileSync(films, fs.readFileSync(films, 'utf8').replace('main: { component: Film, duration, fps: 30 }', `main: { component: Film, duration, fps: 30, width: ${w}, height: ${h} }`));
      }
      const move = (f, dir) => (!f || f.startsWith(root + path.sep) ? f : keepFile(f, path.join(root, dir)));
      put({ images: (m.images ?? []).map((f) => move(f, path.join('public', 'brand'))), models: (m.models ?? []).map((f) => move(f, path.join('public', 'models'))), clip: move(m.clip, path.join('refs', 'upload')) });
      // once: what an agent or the person changed in it since stays
      if (m.brand && !m.branded) put({ branded: putBrand(root, m.brand) });
      put({ activity: 'Installing packages' });
      const installed = () => {
        try {
          return Boolean((tools.load ?? loadTools)(root));
        } catch {
          return false;
        }
      };
      if (!fs.existsSync(path.join(root, 'node_modules', '.package-lock.json')) || !installed()) await must((tools.install ?? ((r) => r(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['install', '--no-audit', '--no-fund'], { shell: process.platform === 'win32' })))(run));
      m.starter = starter();
      await hooks.opened(root);
    },

    async footage(run, signal) {
      const original = originalOf(root);
      if (!original) throw new Error('The video is no longer in the project. Start again with it.');
      const say = (activity, same) => !signal.aborted && put({ activity }, same);
      const { problem } = await (tools.footage ?? readFootage)({ root, original, home, run, say, signal, transcriber: tools.transcriber });
      // an older kit's film has no look.ts: a style can still be used on it once it is open
      const own = (m.look || m.brand) && readLook(root);
      // a saved style says how it all looks, so a theme is for a video without one
      const themed = m.look ? null : themesOf(m.brand ?? { colors: {} }).find((t) => t.id === m.theme);
      if (own) writeLook(root, themed ? Object.entries(themed.values).reduce((l, [where, v]) => withValue(l, where, v), own.look) : brandLook(m.look ?? own.look, m.brand, { type: !m.look }));
      put({ activity: 'Opening your video' });
      const b = await hooks.session().build();
      if (!b.ok) throw new Error(b.errors.map((e) => `${e.file ?? ''}${e.line ? `:${e.line}` : ''} ${e.text}`.trim()).join('\n'));
      put({ summary: ['Your video is ready. Say what should change.', problem].filter(Boolean).join(' ') });
      if (problem) hooks.emit('notice', { message: problem });
    },

    async pages(run, signal) {
      const seen = [];
      for (const url of links()) {
        const page = await pages.look(url, { signal, say: (activity) => !signal.aborted && put({ activity }) }).catch((e) => {
          // a page the film may be all about: they decide whether it is made without it
          if (e instanceof NeedsChrome) m.chrome = e.host;
          if ((e instanceof NeedsChrome || pages.allowed()) && !m.withoutPages) throw e;
          return { url, problem: e.message };
        });
        if (signal.aborted) return;
        seen.push(page);
      }
      put({ pages: seen });
      const url = linksIn(m.prompt).find((u) => wantsVideo(u, m.prompt));
      if (!url || m.footage) return;
      const say = (activity, same) => !signal.aborted && put({ activity }, same);
      const got = await fetchVideo({ root, home, url, run, say, signal, tools: { python: tools.python, ffmpeg: tools.ffmpeg, transcriber: tools.transcriber, ...tools.video } }).catch((e) => ({ problem: e.message }));
      if (signal.aborted) return;
      put({ footage: { url, ...got } });
      if (!got.file) hooks.emit('notice', { message: got.problem });
    },

    async reference(run) {
      const { study, python, inspire, must } = await readReference({ root, home, run, clip: m.clip, link: m.reference, say: (activity) => put({ activity }), python: tools.python });
      await must([path.join(inspire, 'scripts', 'style.py'), 'init', path.join(study, 'dna.json')]);
      put({ study, python });
    },

    async build(_, signal) {
      const skill = skillDir(root, 'launchxd');
      const inspire = m.study ? skillDir(root, 'launchxd-inspire') : null;
      // one short name for the reference scripts: their real paths can hold spaces, which no permission rule survives
      if (inspire) fs.writeFileSync(path.join(root, 'scripts', 'reference.mjs'), referenceScript(m.python, path.join(inspire, 'scripts')));
      const hosts = [m.product, ...(m.prompt.match(/https?:\/\/[^\s<>"')]+/g) ?? [])].flatMap((u) => {
        try {
          return u ? [new URL(webLink(u)).hostname] : [];
        } catch {
          return []; // words that only look like a link
        }
      });
      const access = {
        // what runs without a check: LaunchXd's own scripts, which the agent may not change
        run: [...['frames', 'sfx', 'logos', 'assets'].map((n) => `Bash(node scripts/${n}.mjs *)`), 'Bash(npx tsc --noEmit)', ...(inspire ? ['Bash(node scripts/reference.mjs *)'] : [])],
        helpers: true, // they get exactly these same permissions
        write: ['src/**', 'public/**', '*.md', 'style.json', 'theme/**'],
        web: [...new Set(hosts.flatMap((h) => [h, h.startsWith('www.') ? h.slice(4) : `www.${h}`]))],
      };
      const again = Boolean(m.sessionId);
      const go = (prompt) =>
        agent.run({ prompt, cwd: root, sessionId: m.sessionId, readDirs: [skill, inspire].filter(Boolean), access, signal, onStep: (activity) => activity !== m.activity && put({ activity }), onSession: (sessionId) => m.sessionId !== sessionId && put({ sessionId }) });
      const full = makePrompt({ ...m, skill, inspire, size: SHAPES[m.shape], taste: hooks.session().taste.rules() });
      let r = await go(again ? 'You were stopped before the film was finished. Look at the files as they are now and carry on to the end.' : full);
      if (!r.ok && again && !signal.aborted && /no conversation|session/i.test(r.error ?? '')) {
        m.sessionId = null;
        r = await go(`${full}\n\nAn earlier run started this film. Read BRIEF.md, BEATS.md and src/films/main/ first and carry on from there.`);
      }
      if (signal.aborted) return;
      if (!r.ok) throw new Error(r.error ?? 'The agent stopped.');
      if (starter() === m.starter) throw new Error(r.text || 'The agent finished without making the film.');
      put({ summary: r.text.trim().slice(0, 1200) });
      m.go = go;
    },

    async check(_, signal) {
      const look = async () => {
        const [b, types] = await Promise.all([hooks.session().build(), hooks.session().check()]);
        return [...(b.ok ? [] : b.errors.map((e) => `${e.file ?? ''}${e.line ? `:${e.line}` : ''} ${e.text}`.trim())), ...types].slice(0, 12);
      };
      let errors = await look();
      if (errors.length && m.go) {
        put({ activity: 'Fixing the build' });
        await m.go(repairPrompt(errors));
        if (signal.aborted) return;
        errors = await look();
      }
      if (errors.length) throw new Error(errors.join('\n'));
    },
  };

  const api = {
    root,
    view,
    running: () => m.status === 'running',
    /** False while there is only a half-made folder: it cannot be opened as a film yet. */
    openable: () => has('setup'),
    /** Ends once everything it started has. */
    settled: () => going,
    start() {
      return (going ??= api.go().finally(() => (going = null)));
    },
    async go() {
      if (ctl) return;
      ctl = new AbortController();
      const { signal } = ctl;
      const run = (cmd, args, o) => runner(signal, fs.existsSync(root) ? root : path.dirname(root))(cmd, args, o);
      put({ status: 'running', error: null, failedAt: null, chrome: null });
      const eye = setInterval(watch, 1500);
      try {
        for (const step of steps()) {
          if (has(step)) continue;
          put({ at: step, activity: null });
          await work[step](run, signal);
          if (signal.aborted) break;
          m.done.push(step);
        }
        put(signal.aborted ? { status: 'stopped', activity: null } : { status: 'done', activity: null });
      } catch (e) {
        put(signal.aborted ? { status: 'stopped', activity: null } : { status: 'failed', activity: null, error: e.message, failedAt: m.at });
        // the last step sends the work back to the agent, not to a check that would only fail again
        if (m.at === 'check') m.done = m.done.filter((s) => s !== 'build');
      }
      clearInterval(eye);
      ctl = null;
      hooks.ended?.();
      // what they asked for along with the video is their first edit, as if typed once it was open
      const first = m.prompt || (m.whole ? WHOLE_EDIT : m.reference || m.clip ? 'Make this video feel like the reference' : '');
      if (video && m.status === 'done' && first) hooks.session().edits.add({ request: first, film: 'main', frame: 0, fps: filmFps(root), whole: m.whole, link: m.reference, clip: m.clip });
    },
    stop: () => ctl?.abort(),
    /** Goes on from the step that did not finish; `without` leaves out what that step was after, `clip` replaces the reference, `chrome` lets links open in their Chrome. */
    resume({ without, clip, chrome } = {}) {
      if (m.status === 'running' || m.status === 'done') throw new Error('There is nothing to continue.');
      if (chrome) pages.allow();
      if (without && m.failedAt === 'pages') m.withoutPages = true;
      else if (without) Object.assign(m, { reference: null, clip: null, study: null });
      if (clip) {
        const dir = path.join(root, 'refs', 'upload');
        fs.mkdirSync(dir, { recursive: true });
        const to = path.join(dir, path.basename(clip));
        fs.copyFileSync(clip, to);
        fs.rmSync(path.dirname(clip), { recursive: true, force: true });
        m.clip = to;
      }
      void api.start();
    },
  };
  return api;
}
