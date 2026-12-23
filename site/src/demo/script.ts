import type { Edit, FilmServer, Make, Scene, Selection, StartServer } from '@/live/editor/types';
import { still, wait } from './clock';
import { EDITED, FINISHED, FPS, ORDER, SCENES } from './film';
import { click, find, hand, moveTo, press, type } from './hand';
import { on, patch, show } from './store';

export type Show = 'describe' | 'make' | 'edit' | 'scenes' | 'library' | 'taste';
export const SHOWS: Show[] = ['describe', 'make', 'edit', 'scenes', 'library', 'taste'];

const start: StartServer = { mode: 'start', online: true, agent: 'Claude Code', problem: null, make: null, cwd: '~/fernway', name: '', films: [], skills: true, installing: false };
const film = (): FilmServer => ({
  mode: 'film', online: true, agent: 'Claude Code', problem: null, make: null, stage: location.origin, project: 'fernway-film', root: '~/fernway/fernway-film', film: 'main',
  build: { id: 0, ok: true, errors: [] }, edits: [], taste: { rules: [], suggestions: [], suggesting: false, decided: 0 }, pieces: [], skills: [],
});

async function describe() {
  show(start);
  on('start/create', () => wait(1200));
  await wait(700);
  await type(await find<HTMLTextAreaElement>('textarea[aria-label="Brief"]'), 'A launch film for Fernway, which sends every invoice on the right day.');
  await wait(300);
  await type(await find<HTMLInputElement>('input[placeholder="yourproduct.com"]'), 'fernway.example');
  await wait(300);
  await click(await find<HTMLElement>('button', 'Create film'));
  await wait(1200);
}

const BRIEF = '# Fernway\nEvery invoice goes out on the right day.\nFor people who run a small studio.\nThe one thing to remember: you never chase a date again.';
const BEATS = '# Beats\n0:00 Late again: the work is done, the invoice is not\n0:03 The calendar: due days find their place\n0:07 Sent on time: every invoice, on its day\n0:11 Fernway: the name, and one line';

/** Makes the film again and again, or once: notes first, then the scenes as each agent finishes one. */
async function making(pace = 1) {
  const log: Make['log'] = [];
  let make: Make = {
    status: 'running', activity: null, error: null, summary: '', name: 'fernway-film', failedAt: null, blank: true, log,
    board: { pictures: [], notes: [], music: null, scenes: [] },
    steps: [{ id: 'setup', label: 'Set up the film', state: 'done' }, { id: 'build', label: 'Direct and build', state: 'now' }, { id: 'check', label: 'Check the film', state: 'next' }],
  };
  const now = (activity: string, part: Partial<Make> = {}) => {
    make = { ...make, ...part, activity, log: [...make.log, { at: Date.now() + make.log.length, text: activity }] };
    patch({ make });
  };
  const board = (part: Partial<Make['board']>) => ({ board: { ...make.board, ...part } });
  const at = Date.now();

  show({ ...film(), make });
  now('Reading the product’s site');
  await wait(1100 * pace);
  now('Writing BRIEF.md', board({ notes: [{ label: 'Brief', text: BRIEF }], pictures: [{ file: 'public/brand/fernway.svg', label: 'From your product', at }] }));
  await wait(2200 * pace);
  now('Writing BEATS.md', board({ notes: [{ label: 'Beats', text: BEATS }] }));
  await wait(2200 * pace);

  let scenes: Scene[] = SCENES.map((s) => ({ ...s, drawn: false, at: 0 }));
  now('Starting an agent: The calendar', { ...board({ scenes }), blank: false });
  patch({ build: { id: 1, ok: true, errors: [] } });
  await wait(1700 * pace);
  for (const [i, n] of ORDER.entries()) {
    scenes = scenes.map((s, k) => (k === n ? { ...s, drawn: true, at: Date.now() } : s));
    now(i === ORDER.length - 1 ? 'Looking at the frames' : `Writing ${SCENES[ORDER[i + 1]].name.replace(/\W/g, '')}.tsx`, board({ scenes }));
    patch({ build: { id: i + 2, ok: true, errors: [] } });
    await wait(3300 * pace);
  }
  const step = (id: string, state: 'done' | 'now') => make.steps.map((s) => (s.id === id ? { ...s, state } : s.id === 'build' ? { ...s, state: 'done' as const } : s));
  now('Checking the code', { steps: step('check', 'now') });
  await wait(1500 * pace);
  make = { ...make, status: 'done', activity: null, summary: 'Four scenes, 15 seconds. Every invoice finds its day.', steps: step('check', 'done') };
  patch({ make });
  // nothing plays with reduced motion, so rest on a finished scene
  if (still() && pace === 1) tell(await filmFrame(), 'seek', { frame: 330 });
  await wait(1800 * pace);
}

const filmFrame = async () => {
  for (;;) {
    const f = [...document.querySelectorAll<HTMLIFrameElement>('iframe[title="Film"]')].find((n) => n.style.visibility === 'visible');
    if (f) return f;
    await new Promise((r) => setTimeout(r, 60));
  }
};
const tell = (f: HTMLIFrameElement, order: string, data: object = {}) => f.contentWindow?.postMessage({ to: 'launchxd-stage', type: order, ...data }, location.origin);

async function edit() {
  const old = (id: string, request: string, frame: number, name: string): Edit => ({ id, at: '', request, film: 'main', frame, fps: FPS, selection: { kind: 'element', name, text: '', box: { x: 0, y: 0, w: 0, h: 0 }, filmBox: { x: 0, y: 0, w: 0, h: 0 }, chain: [], frame }, status: 'kept', step: null, files: [{ path: 'src/films/main/scenes/Calendar.tsx', added: 4, removed: 3, created: false }], summary: '', error: null });
  const kept = [old('1', 'Make the calendar larger', 160, 'CalendarCard')];
  show({ ...film(), build: { id: FINISHED, ok: true, errors: [] }, edits: kept });

  let settled = () => {};
  const ready = new Promise<void>((r) => (settled = r));
  let e: Edit = { id: '2', at: '', request: '', film: 'main', frame: 0, fps: FPS, selection: null, status: 'working', step: 'Reading Sent.tsx', files: [], summary: '', error: null };
  const put = (part: Partial<Edit>) => patch({ edits: [...kept, (e = { ...e, ...part })] });
  on('edits', (b) => {
    put({ request: String(b.request), frame: Number(b.frame), selection: b.selection as Selection });
    void (async () => {
      await wait(1100);
      put({ step: 'Editing Sent.tsx' });
      await wait(1300);
      put({ status: 'checking', step: 'Checking the code' });
      await wait(800);
      patch({ build: { id: EDITED, ok: true, errors: [] } });
      put({ status: 'ready', step: null, files: [{ path: 'src/films/main/scenes/Sent.tsx', added: 9, removed: 2, created: false }], summary: 'The headline now arrives one word at a time.' });
      settled();
    })();
  });
  on('edits/keep', () => put({ status: 'kept' }));

  const f = await filmFrame();
  await wait(900);
  const r = f.getBoundingClientRect();
  await moveTo(r.left + r.width * 0.42, r.top + r.height * 0.26);
  await press();
  tell(f, 'pick', { x: 0.42, y: 0.26 });
  await wait(700);
  hand.hide();
  const box = await find<HTMLTextAreaElement>('textarea[aria-label="What should change?"]');
  await type(box, 'Bring this in word by word');
  await wait(350);
  await click(box.closest('[data-surface="field"]')!.querySelector<HTMLElement>('button[aria-label="Send"]')!);
  hand.hide();
  await ready;
  await wait(900);
  const g = await filmFrame();
  tell(g, 'seek', { frame: SCENES[2].from });
  tell(g, 'play');
  await wait(3300);
  tell(g, 'pause');
  await click(await find<HTMLElement>('aside button', 'Keep'));
  await wait(1600);
  hand.hide();
}

/** The library's pieces are the kit's own list; the ones named here also have their reel on this site. */
export const PLAYED = ['CalendarWave', 'WeightLine', 'DotRing', 'StepList', 'RollType', 'PushApart'];
async function library() {
  const pieces = (await import('./pieces.json')).default as FilmServer['pieces'];
  const first = PLAYED.map((n) => pieces.find((p) => p.name === n)!);
  show({ ...film(), pieces: [...first, ...pieces.filter((p) => !PLAYED.includes(p.name))], build: { id: 1, ok: true, errors: [] } });
  await wait(2600);
  const rows = () => [...document.querySelectorAll<HTMLElement>('ul button[aria-pressed]')];
  for (let i = 1; !still(); i = (i + 1) % PLAYED.length) {
    await find('ul button[aria-pressed]');
    await click(rows()[i]);
    await wait(2700);
  }
}

async function taste() {
  const edits: Edit[] = ['Slow this down', 'Let the logo land softer', 'Hold the last frame'].map((request, i) => ({ id: String(i), at: '', request, film: 'main', frame: 0, fps: FPS, selection: null, status: 'kept', step: null, files: [], summary: '', error: null }));
  const rule = { id: 'r0', text: 'No bouncy motion', scope: 'all' as const };
  do {
    show({ ...film(), edits, taste: { rules: [rule], suggestions: [], suggesting: false, decided: 3 } });
    on('taste/suggest', async () => {
      patch({ taste: { rules: [rule], suggestions: [], suggesting: true, decided: 3 } });
      await wait(1300);
      patch({ taste: { rules: [rule], suggestions: [{ id: 's', text: 'Slower entrances', because: ['0', '1'] }], suggesting: false, decided: 3 } });
    });
    on('taste/approve', () => patch({ taste: { rules: [{ id: 'r1', text: 'Slower entrances', scope: 'all' }, rule], suggestions: [], suggesting: false, decided: 3 } }));
    await wait(1400);
    await click(await find<HTMLElement>('button', 'Suggest rules'));
    await wait(1800);
    await click(await find<HTMLElement>('button', 'Use this'));
    hand.hide();
    await wait(3200);
  } while (!still());
}

/** Plays one show. The three steps play once; the small windows go round for as long as they are looked at. */
export async function play(name: Show) {
  if (name === 'describe') await describe();
  if (name === 'make') await making();
  if (name === 'edit') await edit();
  if (name === 'library') await library();
  if (name === 'taste') await taste();
  if (name === 'scenes') {
    do await making(0.6);
    while (!still());
  }
  if (window.parent !== window) window.parent.postMessage({ demo: 'done', show: name }, location.origin);
}
