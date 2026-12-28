// One open film: its builds, edits, taste and library. The server has one at a time, or none on the start screen.
import fs from 'node:fs';
import path from 'node:path';
import { createBuilder } from './build.mjs';
import { createCuts, readCut, readWords, wordsAt } from './cuts.mjs';
import { createExporter, exportRequest } from './export.mjs';
import { createEdits, MAX_IMAGES, MAX_MODELS, typeCheck, WHOLE_EDIT } from './edits.mjs';
import { CLIP, isVideo } from './footage.mjs';
import { createHeld } from './held.mjs';
import { createHistory } from './history.mjs';
import { changeLayers } from './layers.mjs';
import { agentDirs, loadPieces, loadSkills, referencesDir } from './library.mjs';
import { fetchVideo } from './download.mjs';
import { loadMake } from './make.mjs';
import { createPages } from './pages.mjs';
import { runner } from './proc.mjs';
import { readReference } from './reference.mjs';
import { createCompare } from './report.mjs';
import { createBrands } from './brands.mjs';
import { cleanLook, createStyles, DEFAULT_LOOK, learnChosen, readLook, setLook } from './styles.mjs';
import { themesOf } from './themes.mjs';
import { readStrip, savedStrip } from './strip.mjs';
import { readPlan } from './board.mjs';
import { createTaste, writeJson } from './taste.mjs';
import { createThumbs } from './thumbs.mjs';

const SUGGEST_AFTER = 3;

export async function openSession({ root, tools, agent, home, film = null, emit, held: making, choose = () => {}, exporting, opening, downloading, python, take, check = () => typeCheck(root, tools.tsc) }) {
  const builder = await createBuilder(root, tools);
  let buildNo = 0;
  let last = { ok: false, errors: [] };
  let suggesting = false;
  let closed = false;

  // builds never overlap; one asked for during a build runs once after it
  let building = null;
  let queued = null;
  const once = async () => {
    last = await builder.build();
    if (last.ok) buildNo++;
    if (!closed) {
      emit('build', buildState());
      emit('plan', readPlan(root)); // it lies in src/, so a change of it comes by here
      showCut();
      showLayers();
      showStyles();
    }
    return last;
  };
  const build = () => {
    if (closed) return Promise.resolve(last);
    if (!building) return (building = once().finally(() => (building = null)));
    return (queued ??= building.then(() => ((queued = null), build())));
  };
  const buildState = () => ({ id: buildNo, ok: last.ok, errors: last.errors ?? [] });

  const history = createHistory(root);
  const cuts = createCuts(root, history);
  const waiting = createHeld(root, history); // what is changed by hand while an edit runs
  const cutState = () => {
    const c = waiting.view().cut;
    return c && { ...c, ...(waiting.count() ? { undo: waiting.count(), redo: 0 } : history.counts()), strip: savedStrip(root), words: wordsAt(root) };
  };
  const seconds = () => readCut(root)?.source?.seconds ?? 0;
  const showLayers = () => !closed && emit('layers', waiting.view().layers);
  const leaving = new AbortController();
  let drawing = null;
  const drawn = new Set(); // the clips it was tried for: one that cannot be drawn is not tried at every build
  const showCut = () => {
    const c = cutState();
    emit('cut', c);
    if (!c || c.strip || drawing) return;
    const clip = fs.statSync(path.join(root, CLIP), { throwIfNoEntry: false });
    if (!clip || drawn.has(clip.mtimeMs)) return;
    drawn.add(clip.mtimeMs);
    // it can be cut without its pictures, so they come when they come
    drawing = readStrip({ root, run: runner(leaving.signal, root), signal: leaving.signal })
      .then(() => !closed && emit('cut', cutState()), () => {})
      .finally(() => (drawing = null));
  };
  const showHand = () => {
    if (closed) return;
    emit('cut', cutState());
    showLayers();
    showStyles();
    emit('held', { count: waiting.count() });
  };
  /** Nothing may write a film while it is made or exported. */
  const free = () => {
    if (making()) throw new Error('The film is still being made. Change it when it is done.');
    if (exporter.busy()) throw new Error('A video is being exported. Change the film when it is done, or stop it first.');
  };
  /**
   * A change by hand, of the cut, the look or the layers: `change` says which file it is in, and whether the film plays differently for it.
   * What is written while an agent writes would count as the agent's: a change of `file` is held until its edit has ended.
   */
  const byHand = (change, file = null) => async (b) => {
    let did;
    try {
      free();
      if (edits.busy()) {
        if (!file) throw new Error('An edit is running. Change the film when it is done, or stop it first.');
        return { rev: waiting.add(file, b), what: path.basename(file, '.ts'), held: true };
      }
      did = change(b);
    } finally {
      showHand(); // also when it is refused: the page then has an old one
    }
    // a split plays as before: loading the film again would only stop it
    if (did.plays) void build(); // the page does not wait for it: the next change can be on its way
    return { rev: history.rev(did.file), what: path.basename(did.file, '.ts') };
  };

  /** Writes what was held for an edit that ended at `since`: a build for all of it, and the watcher has none to add. */
  const land = async (since) => {
    if (!waiting.count()) return null;
    try {
      const done = await waiting.land(since);
      if (done?.plays) {
        clearTimeout(timer);
        void build();
      }
      return done && { kept: done.kept, notes: done.notes };
    } finally {
      showHand();
    }
  };

  // Styles: the film's look is in its look.ts, but how it is cut is the person's own setting, kept beside the film.
  const styles = createStyles(home);
  const habitsFile = path.join(root, '.launchxd', 'habits.json');
  const lookNow = () => waiting.view().look?.look ?? structuredClone(DEFAULT_LOOK);
  const habits = () => {
    try {
      return cleanLook({ cutting: JSON.parse(fs.readFileSync(habitsFile, 'utf8')) }).cutting;
    } catch {
      return lookNow().cutting; // not changed for this film
    }
  };
  /** A style brings its own way of cutting. What was set by hand steps aside for it, and comes back when it is undone. */
  const ownHabits = {
    aside() {
      const text = fs.existsSync(habitsFile) ? fs.readFileSync(habitsFile, 'utf8') : null;
      fs.rmSync(habitsFile, { force: true });
      return text;
    },
    back: (text) => !fs.existsSync(habitsFile) && fs.writeFileSync(habitsFile, text),
  };
  const brands = createBrands(home);
  /** The saved brands with their themes, the one this film is for first. */
  const themed = () => {
    try {
      const { brands: all, active } = brands.state();
      const own = [made?.brand?.id, active].find((id) => all.some((b) => b.id === id));
      return all.map((b) => ({ id: b.id, name: b.name, themes: themesOf(b) })).filter((b) => b.themes.length).sort((a, b) => Number(b.id === own) - Number(a.id === own));
    } catch {
      return []; // a broken file is told where brands are shown
    }
  };
  const styleState = () => {
    if (!cuts.state()) return null;
    const { look } = waiting.view();
    const mine = { brands: themed(), habits: habits(), look: lookNow(), rev: look && look.rev, wired: Boolean(look?.wired) };
    try {
      return { ...mine, ...styles.state(), problem: null };
    } catch (e) {
      return { ...mine, styles: [], suggestions: [], problem: e.message };
    }
  };
  const showStyles = () => !closed && emit('styles', styleState());
  const styled = (fn) => (b) => {
    fn(b);
    showStyles();
  };
  /** What was kept or taken back says what they like. A broken styles file must not stop the decision itself. */
  const learn = (change) => {
    try {
      if (change) styles.learn({ film: root, ...change });
    } catch {
      // the Styles section says what is wrong with it
    }
    showStyles();
  };

  /** An export is when they are happy with it: what they set by hand counts then, once, and not at every step of a slider. */
  const learnByHand = () => {
    try {
      learnChosen(root, history, styles);
    } catch {
      // the Styles section says what is wrong with it; the video matters more
    }
    showStyles();
  };

  const taste = createTaste(root, home);
  const pieces = loadPieces(root);
  const exporter = createExporter({
    root,
    home,
    tools: exporting,
    hooks: {
      emit,
      video: (id) => id === 'main' && isVideo(root),
      busy: () => {
        if (making()) throw new Error('The film is still being made. Export it when it is done.');
        if (edits.busy()) throw new Error('An edit is running. Wait for it, or stop it first.');
        if (!last.ok) throw new Error('The film does not build. Fix that first.');
      },
      ended: () => !closed && edits.release(),
    },
  });
  const thumbs = createThumbs(root);
  // a film that changes halfway through a render comes out as two films: edits wait for the export too
  const held = () => making() || exporter.busy();
  const made = loadMake(root);
  const study = async ({ clip, link, signal, say }) => (await readReference({ root, home, run: runner(signal, root), clip, link, say, python })).study;
  const video = ({ url, signal, say }) => fetchVideo({ root, home, url, run: runner(signal, root), say, signal, tools: { python, ...downloading } });
  const compare = createCompare({ root, home, python });
  const edits = createEdits({ setMode: (mode) => choose({ mode }, { told: true }), agents: () => agentDirs(root), compare, reference: made?.study ?? null, habits: ownHabits, recut: cuts.told, land, study, fetchVideo: video, pages: createPages({ root, home, tools: opening }), brief: `${made?.product ?? ''} ${made?.prompt ?? ''}`, root, pieces, agent, taste, build, check, held, skillDir: referencesDir(root), emit });
  const tasteState = () => ({ ...taste.state(), suggesting, decided: edits.decided().length });
  const told = (fn) => (b) => {
    fn(b);
    emit('taste', tasteState());
  };
  const suggest = async () => {
    if (suggesting) return;
    suggesting = true;
    emit('taste', tasteState());
    try {
      return await taste.suggest(agent, edits.decided());
    } finally {
      suggesting = false;
      emit('taste', tasteState());
    }
  };
  const takeBack = async (id) => {
    const change = edits.looks(id);
    await edits.undo(id);
    learn({ ...change, kept: false });
    afterDecision();
  };
  const afterDecision = () => {
    emit('taste', tasteState());
    if (taste.unseen(edits.decided()).length >= SUGGEST_AFTER) suggest().catch((e) => emit('notice', { message: `No suggestions this time. ${e.message}` }));
  };

  await build();
  // edits made anywhere show up: this editor's agent, another terminal, the person's own code editor
  let timer;
  const watcher = fs.watch(path.join(root, 'src'), { recursive: true }, (_, name) => {
    // built already. The kit has a look.ts too, and that one is not written here
    if (name && path.dirname(name) === path.join('films', 'main') && history.mine(path.basename(name))) return;
    clearTimeout(timer);
    timer = setTimeout(build, 150);
  });

  return {
    root,
    build,
    check,
    taste,
    edits,
    exporter,
    last: () => last,
    file: builder.file,
    state: () => ({ project: path.basename(root), root, film, footage: isVideo(root), cut: cutState(), layers: waiting.view().layers, held: { count: waiting.count() }, plan: readPlan(root), styles: styleState(), build: buildState(), edits: edits.state(), taste: tasteState(), pieces, skills: loadSkills(root), export: exporter.state() }),
    routes: {
      'export/start': (b) => {
        exporter.start(b, (name) => /^\w[\w-]{0,79}$/.test(name));
        learnByHand();
      },
      'export/stop': () => exporter.stop(),
      'export/browse': (b) => exporter.browse(b.folder),
      'export/reveal': () => exporter.reveal(),
      'thumbs/list': () => thumbs.read(),
      'thumbs/choose': (b) => thumbs.choose(b.id),
      'thumbs/save': (b) => thumbs.save(b),
      edits: (b) => {
        const typed = String(b.request ?? '').trim();
        // settings of the chat itself, typed as in a terminal
        const setting = agent.full && /^\/(clear|new|model|effort)(?:\s+(\S+))?\s*$/i.exec(String(b.request ?? '').trim());
        if (setting) {
          const [, what, value] = setting;
          if (/clear|new/i.test(what)) edits.clear();
          else if (!value) throw new Error(`Say which, such as “/${what} ${what === 'model' ? 'sonnet' : 'high'}”, or pick it under the box.`);
          else choose({ [what.toLowerCase()]: value });
          return { said: /clear|new/i.test(what) ? 'New conversation. The film stays as it is.' : `The ${what.toLowerCase()} is now ${value}.` };
        }
        // a plan first, for this and what comes after it, until one is accepted
        const plan = agent.full && /^\/plan(?:\s+([\s\S]*))?$/i.exec(String(b.request ?? '').trim());
        if (plan) {
          if (!plan[1]?.trim()) {
            choose({ mode: 'plan' });
            return { said: 'Plan mode. Say what should change, and the plan comes first.' };
          }
          b = { ...b, request: plan[1].trim() };
        }
        // the editor's own command: the whole edit of their video, with whatever they add to it
        const all = /^\/full-edit(?:\s+([\s\S]*))?$/i.exec(String(b.request ?? '').trim());
        if (all && !isVideo(root)) throw new Error('A full edit is for a video of your own. Say what should change in this film.');
        if (all) b = { ...b, request: all[1]?.trim() || WHOLE_EDIT, selection: null };
        const ids = Array.isArray(b.images) ? b.images : [];
        if (ids.length > MAX_IMAGES) throw new Error(`Add up to ${MAX_IMAGES} pictures to one change.`);
        const models = Array.isArray(b.models) ? b.models : [];
        if (models.length > MAX_MODELS) throw new Error(`Add up to ${MAX_MODELS} 3D models to one change.`);
        const wanted = b.selection || b.piece || ids.length || models.length || b.clip || all || plan ? null : exportRequest(b.request);
        if (wanted) return { export: wanted };
        edits.ready(b); // a file handed over can be used once: not for a request that is refused
        return edits.add({ ...b, typed, link: null, whole: Boolean(all), planFirst: Boolean(plan), images: ids.map((id) => take(id, 'image')), models: models.map((id) => take(id, 'model')), clip: b.clip ? take(b.clip, 'clip') : null });
      },
      'edits/answer': (b) => edits.answer(b.id, b.ask, b),
      'edits/stop': (b) => edits.stop(b.id),
      'edits/chrome': (b) => edits.openInChrome(b.id),
      'edits/keep': (b) => {
        edits.keep(b.id);
        learn({ ...edits.looks(b.id), kept: true });
        afterDecision();
      },
      // it takes a minute: how it goes is told as it goes
      'edits/compare': (b) => void edits.compare(b.id, b.stop === true)?.catch?.((e) => emit('notice', { message: e.message })),
      'edits/undo': (b) => takeBack(b.id),
      'cut/save': byHand((b) => cuts.save(b), 'cut.ts'),
      'cut/redo': byHand(() => cuts.redo()), // of the look too: it is one way back
      'look/set': byHand((b) => {
        if (!cuts.state()) throw new Error('This film has no video of yours to change the look of.');
        return { file: 'look.ts', plays: setLook(root, history, b) };
      }, 'look.ts'),
      'layers/change': byHand((b) => changeLayers(root, history, seconds(), b), 'layers.ts'),
      'cut/words': () => readWords(root),
      'cut/habits': styled((b) => writeJson(habitsFile, cleanLook({ cutting: b.habits }).cutting)),
      // pauses or fillers were cut with these settings: that is a choice, and moving a slider is not
      'cut/used': (b) => {
        const kinds = Array.isArray(b.kinds) ? b.kinds : [];
        const [before, { pause, breath, fillers }] = [lookNow(), habits()];
        learn({ before, after: { ...before, cutting: { ...before.cutting, ...(kinds.includes('pause') && { pause, breath }), ...(kinds.includes('filler') && { fillers }) } }, kept: true });
      },
      'style/use': (b) => {
        const style = styles.get(b.id);
        if (!style) throw new Error('That style no longer exists.');
        edits.add({ request: `Use my style “${style.name}”`, film: 'main', frame: 0, fps: cuts.state()?.source?.fps ?? 30 }, style.look);
      },
      'style/save': styled((b) => {
        if (!readLook(root)?.wired) throw new Error('This film keeps its look in its own code. Use a saved style on it once, and then its look can be saved.');
        styles.save({ name: b.name, look: { ...lookNow(), cutting: habits() } });
      }),
      'style/rename': styled((b) => styles.rename(b.id, b.name)),
      'style/remove': styled((b) => styles.remove(b.id)),
      'style/approve': styled((b) => styles.approve(b.id, { style: b.style })),
      'style/dismiss': styled((b) => styles.dismiss(b.id)),
      // one way back for both: the newest change goes, whether a person or an agent made it
      undo: async () => {
        if (waiting.count()) {
          const what = path.basename(waiting.undo(), '.ts');
          showHand();
          return { what, held: true };
        }
        const e = edits.newest();
        if (cuts.last() > (e?.done ?? 0)) return byHand(() => cuts.undo())();
        if (!e) throw new Error('There is nothing to undo.');
        await takeBack(e.id);
        return { what: 'edit' };
      },
      'taste/suggest': async () => ({ found: await suggest() }),
      'taste/approve': told((b) => taste.approve(b.id, b)),
      'taste/dismiss': told((b) => taste.dismiss(b.id)),
      'taste/add': told((b) => taste.add(b.text, b.scope)),
      'taste/update': told((b) => taste.update(b.id, b)),
      'taste/remove': told((b) => taste.remove(b.id)),
    },
    async close() {
      closed = true;
      leaving.abort();
      await drawing;
      clearTimeout(timer);
      watcher.close();
      await exporter.close();
      await compare.close();
      await edits.shutdown();
      await building;
      await builder.dispose();
    },
  };
}
