// The queue: one edit at a time, checked, and possible to take back.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { changesSince, differing, keepFile, readOrNull, readSrc } from './files.mjs';
import { isVideo } from './footage.mjs';
import { hasLayers, layersKit } from './layers.mjs';
import { unpatch } from './merge.mjs';
import { givenLink, linksIn, NeedsChrome } from './pages.mjs';
import { commandPrompt, EDIT_NOTES, editPrompt, pagePrompt, recapLines, repairPrompt, systemPrompt, videoPrompt } from './prompt.mjs';
import { isReference } from './reference.mjs';
import { toHear } from './report.mjs';
import { readLook, writeLook } from './styles.mjs';
import { BRAND_FILE } from './brands.mjs';
import { writeJson } from './taste.mjs';

const LOOK = path.join('src', 'films', 'main', 'look.ts');
const OPEN = new Set(['queued', 'working', 'checking']);
const MAX_REQUEST = 4000;
const MAX_PAGES = 3;
const MAX_LOG = 60;
const MAX_PLAN = 30_000;
/** A film from before the kit could show 3D files gets the one file for it from the installed skill. Nothing that is there is changed. */
function giveModels(root, references) {
  const to = path.join(root, 'src', 'kit', 'model.tsx');
  const from = references && path.join(references, '..', 'kit', 'src', 'kit', 'model.tsx');
  if (from && !fs.existsSync(to) && fs.existsSync(from) && fs.existsSync(path.join(root, 'src', 'kit', 'gl.tsx'))) fs.copyFileSync(from, to);
}
/** What a plan can go on in once it is accepted; the first is what is meant when nothing is said. */
const AFTER_PLAN = ['auto', 'acceptEdits', 'manual'];
export const MAX_IMAGES = 6;
export const MAX_MODELS = 3;
/** What a whole edit may do without a yes: the film's own scripts, which it may not change. */
const WHOLE = { run: [...['frames', 'sfx', 'logos', 'assets'].map((n) => `Bash(node scripts/${n}.mjs *)`), 'Bash(npx tsc --noEmit)'], write: ['src/**', 'public/**'] };
export const WHOLE_EDIT = 'Edit the whole video';

/** Type errors as `file: message`, without line numbers, so ones that were there before an edit can be told apart. */
export function typeCheck(root, tsc) {
  if (!tsc) return Promise.resolve([]);
  return new Promise((resolve) => {
    execFile(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', root], { cwd: root, maxBuffer: 1 << 26 }, (err, stdout) => {
      const found = stdout.split('\n').filter((l) => /^\S.*error TS\d+/.test(l));
      resolve(err && !found.length ? [`The type check could not run: ${err.message.split('\n')[0]}`] : found);
    });
  });
}
const place = (l) => l.replace(/\(\d+,\d+\)/, '');

/**
 * `held` says whether something else is writing the film: edits wait for it. `pages` opens links (pages.mjs), and `brief`
 * is what the person wrote when the film was made: the links in it are theirs too. `study` measures a clip or a post to
 * take the feel of (reference.mjs), and `fetchVideo` downloads the video of a link to be in the film (download.mjs).
 * `habits` are the person's own settings for cutting this film, which step aside for a style's.
 * `compare` measures the film against a reference (report.mjs), and `reference` is the one the film was made from.
 * `land` writes what the person changed by hand while an edit ran, once it has ended (held.mjs).
 * `agents` lists the bundle's agents on this machine (library.mjs): what is typed as /<name> is done the way it says.
 * `setMode` moves the chat's mode when an answer changes it: a plan that is accepted goes on in Auto.
 * `recut` says whether the video was cut by hand since the agent last heard from the person (cuts.mjs).
 */
export function createEdits({ held = () => false, pages, brief = '', study, fetchVideo, compare, reference = null, agents = () => [], recut = () => false, land = async () => null, setMode = () => {}, habits, root, pieces = [], agent, taste, build, check, skillDir, emit }) {
  const work = path.join(root, '.launchxd');
  const log = path.join(work, 'edits.jsonl');
  const write = (e) => {
    fs.mkdirSync(work, { recursive: true });
    fs.appendFileSync(log, JSON.stringify(e) + '\n');
  };
  const list = [];
  const byId = new Map();
  if (fs.existsSync(log)) {
    for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
      try {
        const e = JSON.parse(line);
        if (byId.has(e.id)) Object.assign(byId.get(e.id), e);
        else {
          byId.set(e.id, e);
          list.push(e);
        }
      } catch {
        // a blank or half-written line
      }
    }
  }
  /** Where an edit's copies live: each changed file as it was `before` it and `after` it. */
  const copyOf = (e, side, file) => path.join(work, 'edits', e.id, side, file);
  /** Copies each changed file as it was before the edit and as it is now; a later undo works from these. */
  const keepCopies = (e, before, files) => {
    e.touchedLook = files.some((f) => f.path === LOOK.split(path.sep).join('/')); // an undo forgets its files
    for (const f of files) {
      for (const [side, bytes] of [['before', before.get(f.path)], ['after', readOrNull(path.join(root, f.path))]]) {
        if (!bytes) continue;
        const to = copyOf(e, side, f.path);
        fs.mkdirSync(path.dirname(to), { recursive: true });
        fs.writeFileSync(to, bytes);
      }
    }
  };
  // The whole of src/ is set aside while an edit runs. If the editor is cut off, that is what the edit is undone from.
  const aside = (e) => path.join(work, 'edits', e.id, 'aside');
  for (const e of list) {
    if (e.report?.compare?.status === 'running') e.report.compare = undefined; // the editor was closed during it
    if (!OPEN.has(e.status)) continue;
    const kept = path.join(aside(e), 'src');
    if (fs.existsSync(kept)) {
      const before = readSrc(aside(e));
      const all = [...new Set([...before.keys(), ...readSrc(root).keys()])];
      e.files = changesSince(root, before, all.map((p) => path.join(root, p)));
      keepCopies(e, before, e.files);
      fs.rmSync(aside(e), { recursive: true, force: true });
    }
    Object.assign(e, { status: 'stopped', step: null });
    write(e);
  }
  // the conversation goes on after the editor was closed, as long as the same agent has it
  const talk = path.join(work, 'session.json');
  let sessionId = null;
  let saved = null;
  let since = null; // when they last asked for a new conversation: nothing before it is brought up again
  try {
    ({ sessionId = null, agent: saved = null, since = null } = JSON.parse(fs.readFileSync(talk, 'utf8')));
  } catch {
    // none yet
  }
  const keepSession = (id, anew = false) => {
    if (id === sessionId && !saved && !anew) return;
    sessionId = id;
    saved = null;
    if (id || since) writeJson(talk, { version: 1, agent: agent.id ?? null, sessionId: id, ...(since ? { since } : {}) });
    else fs.rmSync(talk, { force: true });
  };
  let undone = []; // what was taken back since the agent last heard from the person
  let running = null;
  let asking = null;
  let closing = false;
  // errors the film already had are not an edit's fault
  let known = null;
  const baseline = () => (known ??= check().then((errors) => new Set(errors.map(place))));

  const set = (e, patch) => {
    Object.assign(e, patch);
    if (!OPEN.has(e.status)) {
      e.ask = null;
      delete e.said; // its last words are the answer
      write(e);
    }
    emit('edits', api.state());
  };
  const get = (id) => {
    const e = byId.get(id);
    if (!e) throw new Error('That edit no longer exists.');
    return e;
  };

  /** What a finished edit is shown with. The film is checked by now, and had no error that this edit brought. */
  const report = async (e, files) => ({
    built: true,
    types: { fresh: 0, old: (await baseline()).size },
    hear: toHear(files, (side, file) => readOrNull(copyOf(e, side, file))?.toString('utf8')),
    reference: Boolean(compare && (e.study ?? reference)),
  });

  async function verify() {
    const [b, errors] = await Promise.all([build(), check()]);
    const had = await baseline();
    const fresh = errors.filter((l) => !had.has(place(l)));
    return [...(b.ok ? [] : b.errors.map((x) => `${x.file ?? ''}${x.line ? `:${x.line}` : ''} ${x.text}`.trim())), ...fresh].slice(0, 12);
  }

  /** Puts what the agent asks to the person and waits for them. One at a time: helpers can ask at once. */
  let turn = Promise.resolve();
  const put = (e, { tool, input, description, always }, signal) => {
    const one = () =>
      new Promise((resolve) => {
        if (signal.aborted) return resolve(null);
        const done = (answer) => {
          signal.removeEventListener('abort', gone);
          asking = null;
          set(e, { ask: null });
          resolve(answer);
        };
        const gone = () => done(null);
        signal.addEventListener('abort', gone, { once: true });
        const questions = tool === 'AskUserQuestion' && Array.isArray(input.questions) ? input.questions : null;
        const ask = { id: randomUUID(), tool, questions, about: String(description ?? ''), detail: questions ? '' : String(input.command ?? input.plan ?? input.file_path ?? input.url ?? JSON.stringify(input, null, 1)).slice(0, tool === 'ExitPlanMode' ? MAX_PLAN : 6000), ...(always ? { always } : {}) };
        asking = { edit: e.id, ask, done };
        // the plan stays in the chat after it is answered
        set(e, { ask, ...(tool === 'ExitPlanMode' ? { plan: ask.detail } : {}) });
      });
    const mine = turn.then(one);
    turn = mine.catch(() => {});
    return mine;
  };

  /** The links this person gave for this film, the newest first. Only these are ever opened. */
  const given = () => [...new Set([...list.toReversed().map((x) => x.request), brief].flatMap(linksIn))];

  async function work1(e, signal) {
    // first the pages it is about: without them there may be nothing to do
    const opened = [];
    const lookAt = async (url) => {
      const page = await pages.look(url, { signal, say: (step) => set(e, { step }) }).catch((err) => {
        if (err instanceof NeedsChrome) throw err;
        return { url, problem: err.message };
      });
      opened.push(page);
      return page;
    };
    const say = (step) => !signal.aborted && set(e, { step });
    const piece = pieces.find((p) => p.name === e.piece);
    // a command goes as it is typed: what it does with a link or a clip is its own business
    const team = agents();
    const called = team.find((a) => a.name === /^\/([a-z][\w-]*)(?:\s|$)/i.exec(e.request)?.[1].toLowerCase()) ?? null;
    const command = agent.full && !called ? commandPrompt({ ...e, piece }) : null;
    let problem = null;
    if ((e.clip || e.link) && !e.study && !command) {
      try {
        set(e, { study: await study({ clip: e.clip && path.join(root, e.clip), link: e.link, signal, say }) });
      } catch (err) {
        if (!e.whole || signal.aborted) throw err;
        problem = err.message.split('\n')[0]; // a whole edit is worth having without it
      }
    }
    if (pages && !command) {
      for (const url of linksIn(e.request).slice(0, MAX_PAGES)) {
        if (signal.aborted) return;
        // one that cannot be measured, such as a post with no video, is still a page
        if (study && !e.study && !problem && isReference(url, e.whole ? 'like' : e.request)) {
          const found = await study({ link: url, signal, say }).catch(() => null);
          if (found) set(e, { study: found });
          if (found || signal.aborted) continue;
        }
        await lookAt(url);
      }
    }
    await baseline();
    if (signal.aborted) return;
    const before = readSrc(root);
    fs.cpSync(path.join(root, 'src'), path.join(aside(e), 'src'), { recursive: true });
    write(e);
    const touched = new Set();
    // a saved style is values the film reads: nobody has to write anything for a film that reads them
    const styled = e.look && writeLook(root, e.look) && readLook(root);
    if (styled) touched.add(path.join(root, LOOK));
    if (e.look) e.habits = habits?.aside() ?? null;
    const record = () => {
      const files = changesSince(root, before, [...touched]);
      keepCopies(e, before, files);
      return files;
    };
    if (styled?.wired) {
      const files = record();
      if (!files.length) return set(e, { status: 'answered', step: null, files, summary: 'The film has this style already.' });
      const errors = await verify();
      if (errors.length) return set(e, { status: 'failed', step: null, files, error: errors.join('\n') });
      const found = await report(e, files);
      known = null;
      return set(e, { status: 'ready', step: null, files, report: found, done: Date.now() });
    }
    // a video film from before layers.ts can take the kit files for it from the installed skill, so it may read them
    const layers = hasLayers(root);
    const kit = !layers && isVideo(root) ? layersKit(skillDir) : null;
    // a whole edit goes on to its end without questions, unless they chose to approve each step
    // here and not when it was sent: another change may have been running, in a mode of its own
    if (e.planFirst) setMode('plan');
    const unasked = e.whole && agent.full && !['manual', 'plan'].includes(agent.options?.mode);
    set(e, { unasked });
    const run = async (prompt, session) => {
      const r = await agent.run({ prompt, cwd: root, sessionId: session, saved, readDirs: [skillDir, kit, ...team.map((a) => a.dir)].filter(Boolean), ...(unasked ? { access: WHOLE } : {}), system: systemPrompt(e.film), ...(unasked ? {} : { ask: (request) => put(e, request, signal) }), signal, onStep: (step) => step !== e.step && set(e, { step, log: [...(e.log ?? []), step].slice(-MAX_LOG) }), onSay: (said) => !signal.aborted && set(e, { said: said.slice(0, 4000) }) });
      r.touched.forEach((f) => touched.add(f));
      if (r.sessionId) keepSession(r.sessionId);
      return r;
    };
    const earlier = () => list.slice(0, list.indexOf(e)).filter((x) => !OPEN.has(x.status) && x.status !== 'asking' && (!since || x.at > since));
    const recap = (lost) => recapLines(earlier(), { brief: fs.existsSync(path.join(root, 'BRIEF.md')), lost });
    const goesOn = Boolean(sessionId) && (agent.holds?.({ sessionId, saved }) ?? true);
    const took = undone;
    const promptWith = (recap) => command ?? editPrompt({ ...e, recap, undone: took, recut: recut(), style: Boolean(e.look), look: Boolean(readLook(root)), layers, kit, piece, taste: taste.rules(), skillDir, footage: isVideo(root), links: pages ? given() : [], opened, known: pages?.known() ?? [], images: e.images ?? [], models: e.models ?? [], study: e.study ?? null, full: Boolean(agent.full), agents: team, called, whole: Boolean(e.whole), problem, notes: fs.existsSync(path.join(root, EDIT_NOTES)), brand: fs.existsSync(path.join(root, BRAND_FILE)) });
    if (!command) undone = [];
    let r = await run(promptWith(goesOn ? [] : recap(false)), sessionId);
    // an old session can be gone; start a new one, but only if nothing was written yet. One too long to get through is
    // left for a new one too, which is told what was said and that this request was begun
    const gone = !r.ok && sessionId && /no conversation|session/i.test(r.error ?? '') && !touched.size;
    if ((gone || r.lost) && !signal.aborted) {
      keepSession(null);
      set(e, { step: 'Starting a new conversation' });
      r = await run(promptWith(recap(Boolean(r.lost))), null);
    }
    // what the editor does better than it can, it asks for by name: a page to be opened, a video to be downloaded
    const downloaded = new Set();
    for (let n = 0; pages && n < MAX_PAGES && r.ok && !touched.size && !signal.aborted; n++) {
      const [, what, asked] = /^\W*(LOOK|FETCH):\s*<?(\S+?)>?\W*$/m.exec(r.text) ?? [];
      if (!asked) break;
      const url = givenLink(given(), asked);
      if (!url) return set(e, { status: 'failed', step: null, error: 'It wants to open a link you have not given. Put the link in your request and send it again.' });
      if (what === 'LOOK') r = await run(pagePrompt(await lookAt(url)), sessionId);
      else {
        const video = fetchVideo ? await fetchVideo({ url, signal, say }).catch((err) => ({ problem: err.message })) : { problem: 'This editor cannot download videos.' };
        // its cut and its words are written in src/ by the editor: undone with the edit
        const now = readSrc(root);
        for (const f of differing(root, before, now)) if (/\/(cut\.ts|words\.json)$/.test(f.split(path.sep).join('/'))) downloaded.add(f);
        if (signal.aborted) break;
        say('Working');
        r = await run(videoPrompt({ url, ...video }, skillDir), sessionId);
      }
    }
    downloaded.forEach((f) => touched.add(f));
    let files = record();
    if (signal.aborted) return set(e, { status: 'stopped', step: null, files });
    if (!r.ok) return set(e, { status: 'failed', step: null, files, error: r.error });
    // nothing in the film changed: it was a question, or a reason why not
    if (!files.length) return set(e, r.text.trim() ? { status: 'answered', step: null, files, summary: r.text.trim().slice(0, 20_000) } : { status: 'failed', step: null, files, error: 'The agent changed nothing.' });
    set(e, { status: 'checking', step: 'Checking the film', files, summary: r.text.trim().slice(0, 2000) });
    let errors = await verify();
    if (errors.length && !signal.aborted) {
      set(e, { status: 'working', step: 'Fixing the build' });
      const fix = await run(repairPrompt(errors), sessionId);
      files = record();
      if (fix.ok) e.summary = fix.text.trim().slice(0, 400);
      errors = await verify();
    }
    if (signal.aborted) return set(e, { status: 'stopped', step: null, files });
    if (errors.length) return set(e, { status: 'failed', step: null, files, error: errors.join('\n') });
    const found = await report(e, files);
    known = null; // the film as it stands is the new baseline
    set(e, { status: 'ready', step: null, files, report: found, done: Date.now() });
  }

  async function next() {
    if (running || held()) return;
    const e = list.find((x) => x.status === 'queued');
    if (!e) return;
    const ctl = new AbortController();
    let ended;
    running = { id: e.id, ctl, ended: new Promise((r) => (ended = r)) };
    set(e, { status: 'working', step: 'Starting' });
    try {
      await work1(e, ctl.signal);
      if (ctl.signal.aborted && OPEN.has(e.status)) set(e, { status: 'stopped', step: null });
    } catch (err) {
      if (err instanceof NeedsChrome) set(e, { status: 'asking', step: null, host: err.host });
      else set(e, { status: 'failed', step: null, error: err.message });
    }
    fs.rmSync(aside(e), { recursive: true, force: true });
    try {
      const yours = await land(e.done);
      if (yours) set(e, { yours });
    } catch {
      // the edit is done, whatever became of these
    }
    running = null;
    ended();
    if (!closing) next();
  }

  const api = {
    state: () => list.slice(-60),
    decided: () => list.filter((e) => !e.look && (e.status === 'kept' || e.status === 'undone')),
    busy: () => Boolean(running),
    /** Checks a request before anything is done for it. */
    ready({ request, piece }) {
      const used = piece ? pieces.find((p) => p.name === piece) : null;
      if (piece && !used) throw new Error('This film’s kit does not have that piece.');
      const words = String(request ?? '').trim() || (used ? `Use ${used.name} here` : '');
      if (!words) throw new Error('Say what should change.');
      if (words.length > MAX_REQUEST) throw new Error(`Keep it under ${MAX_REQUEST} characters.`);
      return { used, words };
    },
    /**
     * `images`, `models` and `clip` are files handed over with it; they move into the film. `look` is a saved style to use.
     * `typed` is the message as it was sent, when a command was taken off it; `planFirst` when that was /plan.
     */
    add({ request, film, frame, fps, selection, piece, images = [], models = [], clip = null, link = null, whole = false, typed = '', planFirst = false }, look = null) {
      const { used, words } = api.ready({ request, piece });
      const into = (f, ...dir) => path.relative(root, f.startsWith(root + path.sep) ? f : keepFile(f, path.join(root, ...dir))).split(path.sep).join('/');
      const files = { images: images.map((f) => into(f, 'public', 'brand')), ...(models.length ? { models: models.map((f) => into(f, 'public', 'models')) } : {}), clip: clip && into(clip, 'refs', 'upload') };
      if (models.length) giveModels(root, skillDir);
      const e = { id: randomUUID(), at: new Date().toISOString(), request: words, film, frame, fps, selection: selection ?? null, piece: used?.name ?? null, ...(look ? { look } : {}), ...(whole ? { whole } : {}), ...(typed && typed !== words ? { typed } : {}), ...(planFirst ? { planFirst } : {}), ...(link ? { link } : {}), ...files, status: 'queued', step: null, files: [], summary: '', error: null };
      list.push(e);
      byId.set(e.id, e);
      emit('edits', api.state());
      next();
      return e;
    },
    stop(id) {
      const e = get(id);
      if (e.status === 'queued' || e.status === 'asking') set(e, { status: 'stopped' });
      else if (running?.id === id) running.ctl.abort();
    },
    /** The person's answer to what the agent asked: `answers` by question, or a yes or no with words. */
    answer(id, askId, { allow, answers, why, mode, always } = {}) {
      if (asking?.edit !== id || asking.ask.id !== askId) throw new Error('That question is no longer open.');
      const { ask, done } = asking;
      if (!ask.questions || allow === false) {
        if (allow !== true) return done({ allow: false, why: String(why ?? '').trim().slice(0, MAX_REQUEST) });
        // how it goes on is what the chat shows from now on
        const next = ask.tool === 'ExitPlanMode' ? (AFTER_PLAN.includes(mode) ? mode : 'auto') : always === true && ask.always?.edits ? 'acceptEdits' : null;
        done({ allow: true, ...(ask.tool === 'ExitPlanMode' ? { mode: next } : {}), ...(always === true && ask.always ? { always: true } : {}) });
        if (next) setMode(next);
        return;
      }
      const given = Object.fromEntries(ask.questions.map((q) => [q.question, String(answers?.[q.question] ?? '').trim().slice(0, MAX_REQUEST)]));
      if (Object.values(given).some((a) => !a)) throw new Error('Answer every question.');
      done({ allow: true, answers: given });
    },
    /** A new conversation, as /clear starts in a terminal. */
    clear() {
      if (running) throw new Error('Wait for the edit that is running, or stop it first.');
      since = new Date().toISOString();
      keepSession(null, true);
      undone = [];
    },
    /** Their Chrome may be used, now and from here on: the edit that asked goes on. */
    openInChrome(id) {
      const e = get(id);
      if (e.status !== 'asking') throw new Error('That edit is not waiting for a page.');
      pages.allow();
      set(e, { status: 'queued' });
      next();
    },
    keep(id) {
      const e = get(id);
      if (e.status !== 'ready') throw new Error('Only a finished edit can be kept.');
      set(e, { status: 'kept' });
    },
    async undo(id) {
      const e = get(id);
      if (OPEN.has(e.status) || e.status === 'undone' || !e.files.length) throw new Error('There is nothing to undo.');
      if (held()) throw new Error('Wait until the film is made or exported, or stop that first.');
      if (running) throw new Error('Wait for the edit that is running, or stop it first.');
      // work out every file first: an undo happens whole or not at all
      const next = e.files.map((f) => {
        const [before, after, now] = [copyOf(e, 'before', f.path), copyOf(e, 'after', f.path), path.join(root, f.path)].map((p) => readOrNull(p)?.toString('utf8') ?? null);
        if (now === after) return { path: f.path, text: before };
        const text = before === null || after === null || now === null ? null : unpatch(before, after, now);
        if (text === null) throw new Error(`A later change touched the same lines in ${path.basename(f.path)}. Undo that one first.`);
        return { path: f.path, text };
      });
      for (const f of next) {
        const to = path.join(root, f.path);
        if (f.text === null) fs.rmSync(to, { force: true });
        else fs.writeFileSync(to, f.text);
      }
      if (typeof e.habits === 'string') habits?.back(e.habits);
      known = null;
      // the agent's session still remembers the undone code as current: it goes on, and is told
      undone.push(e.request);
      const decision = e.status === 'ready' || e.status === 'kept';
      set(e, { status: decision ? 'undone' : e.status, files: decision ? e.files : [], reverted: true });
      await build();
    },
    /** Compares the film as it is now with the reference of an edit, or stops that. */
    compare(id, stop = false) {
      const e = get(id);
      if (stop) return compare?.stop(id);
      if (!e.report?.reference || !['ready', 'kept'].includes(e.status)) throw new Error('There is no reference to compare this with.');
      if (e !== list.findLast((x) => x.files.length)) throw new Error('The film was changed after this edit. Compare it from the newest one.');
      if (running || held()) throw new Error('Wait until the film is no longer being changed, made or exported.');
      return compare.start({ id, film: e.film, study: e.study ?? reference, show: (now) => set(e, { report: { ...e.report, compare: now } }) });
    },
    /** The film's look before and after an edit, for learning from the ones that were chosen. Null when it did not change it. */
    looks(id) {
      const e = get(id);
      if (e.look || !e.touchedLook) return null;
      const [before, after] = ['before', 'after'].map((side) => readLook(path.join(work, 'edits', e.id, side))?.look);
      return before && after ? { before, after } : null;
    },
    /** The finished change that waits for a decision, the newest one. */
    newest: () => list.findLast((e) => e.status === 'ready') ?? null,
    /** The film was made or changed by something else: start from how it is now. */
    release() {
      known = null;
      next();
    },
    /** Stops the running edit and waits until it is written down, so it can still be undone next time. */
    async shutdown() {
      closing = true;
      running?.ctl.abort();
      await running?.ended;
    },
  };
  if (!held()) baseline();
  return api;
}
