// One open film: its builds, edits, taste and library. The server has one at a time, or none on the start screen.
import fs from 'node:fs';
import path from 'node:path';
import { createBuilder } from './build.mjs';
import { createExporter, exportRequest } from './export.mjs';
import { createEdits, typeCheck } from './edits.mjs';
import { isVideo } from './footage.mjs';
import { loadPieces, loadSkills, referencesDir } from './library.mjs';
import { loadMake } from './make.mjs';
import { createPages } from './pages.mjs';
import { createTaste } from './taste.mjs';

const SUGGEST_AFTER = 3;

export async function openSession({ root, tools, agent, home, film = null, emit, held: making, exporting, opening, check = () => typeCheck(root, tools.tsc) }) {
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
    if (!closed) emit('build', buildState());
    return last;
  };
  const build = () => {
    if (closed) return Promise.resolve(last);
    if (!building) return (building = once().finally(() => (building = null)));
    return (queued ??= building.then(() => ((queued = null), build())));
  };
  const buildState = () => ({ id: buildNo, ok: last.ok, errors: last.errors ?? [] });

  const taste = createTaste(root, home);
  const pieces = loadPieces(root);
  const exporter = createExporter({
    root,
    home,
    tools: exporting,
    hooks: {
      emit,
      busy: () => {
        if (making()) throw new Error('The film is still being made. Export it when it is done.');
        if (edits.busy()) throw new Error('An edit is running. Wait for it, or stop it first.');
        if (!last.ok) throw new Error('The film does not build. Fix that first.');
      },
      ended: () => !closed && edits.release(),
    },
  });
  // a film that changes halfway through a render comes out as two films: edits wait for the export too
  const held = () => making() || exporter.busy();
  const made = loadMake(root);
  const edits = createEdits({ pages: createPages({ root, home, tools: opening }), brief: `${made?.product ?? ''} ${made?.prompt ?? ''}`, root, pieces, agent, taste, build, check, held, skillDir: referencesDir(root), emit });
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
  const afterDecision = () => {
    emit('taste', tasteState());
    if (taste.unseen(edits.decided()).length >= SUGGEST_AFTER) suggest().catch((e) => emit('notice', { message: `No suggestions this time. ${e.message}` }));
  };

  await build();
  // edits made anywhere show up: this editor's agent, another terminal, the person's own code editor
  let timer;
  const watcher = fs.watch(path.join(root, 'src'), { recursive: true }, () => {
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
    state: () => ({ project: path.basename(root), root, film, footage: isVideo(root), build: buildState(), edits: edits.state(), taste: tasteState(), pieces, skills: loadSkills(root), export: exporter.state() }),
    routes: {
      'export/start': (b) => exporter.start(b, (name) => /^\w[\w-]{0,79}$/.test(name)),
      'export/stop': () => exporter.stop(),
      'export/browse': (b) => exporter.browse(b.folder),
      'export/reveal': () => exporter.reveal(),
      edits: (b) => {
        const wanted = b.selection || b.piece ? null : exportRequest(b.request);
        return wanted ? { export: wanted } : edits.add(b);
      },
      'edits/stop': (b) => edits.stop(b.id),
      'edits/chrome': (b) => edits.openInChrome(b.id),
      'edits/keep': (b) => (edits.keep(b.id), afterDecision()),
      'edits/undo': async (b) => (await edits.undo(b.id), afterDecision()),
      'taste/suggest': async () => ({ found: await suggest() }),
      'taste/approve': told((b) => taste.approve(b.id, b)),
      'taste/dismiss': told((b) => taste.dismiss(b.id)),
      'taste/add': told((b) => taste.add(b.text, b.scope)),
      'taste/update': told((b) => taste.update(b.id, b)),
      'taste/remove': told((b) => taste.remove(b.id)),
    },
    async close() {
      closed = true;
      clearTimeout(timer);
      watcher.close();
      await exporter.close();
      await edits.shutdown();
      await building;
      await builder.dispose();
    },
  };
}
