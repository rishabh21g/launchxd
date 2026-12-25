// The Mac app: one window on the local editor. It starts the server, shows its page, and ends it.
import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, screen, session, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect } from './editor.mjs';
import { buildEnv, readShell } from './env.mjs';
import { applyLimits, createLimits, HOME } from './limits.mjs';
import { menuTemplate } from './menu.mjs';
import { SCHEME, serveScreens } from './screens.mjs';
import { startServer } from './server.mjs';
import { checkTools, listAccounts, withAccount } from './setup.mjs';
import { createStore } from './store.mjs';

const own = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'stage', process.arch);
const at = (p) => path.join(own, p);
// a scratch LaunchXd folder keeps the app's memory too, so that trying things out leaves the person's alone
if (process.env.LAUNCHXD_HOME) app.setPath('userData', path.join(process.env.LAUNCHXD_HOME, 'mac-app'));
const store = createStore(path.join(app.getPath('userData'), 'app.json'));

let win = null;
let shellEnv = null; // a promise, asked once
let server = null; // the child process, from the moment it starts
let editor = null; // the connection to it, once it listens
let hello = null; // what it has open
let place = null; // the film or folder that is open, or being opened
let turn = 0; // the newest opening: an older one that is still on its way gives up
let view = { screen: 'starting', name: 'LaunchXd', line: '' };
let tools = { checking: false, problem: null, list: null };
let asking = false;
let leaving = false;

const limits = createLimits(() => ({ editor: editor?.origin ?? null, stage: hello?.stage ?? null }));
const isFilm = (dir) => fs.existsSync(path.join(dir, 'src', 'films.ts'));
const isFolder = (dir) => fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory() ?? false;
const filmsFolder = () => store.folder ?? path.join(os.homedir(), 'Movies', 'LaunchXd');
const environment = async () => withAccount(buildEnv({ shell: await (shellEnv ??= readShell()) }), store.account);

/** One of the app's own screens. */
async function show(next) {
  view = next;
  if (!win) return;
  if (win.webContents.getURL().startsWith(HOME)) win.webContents.send('screen', view);
  else await win.loadURL(`${HOME}/`).catch(() => {}); // another page took over while it loaded
}

function refreshMenu() {
  const film = hello?.mode === 'film';
  const recent = store.recent();
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({ film, editor: Boolean(editor), recent, dev: !app.isPackaged, go })));
  app.dock?.setMenu(Menu.buildFromTemplate([{ label: 'New Film', click: go.fresh }, { label: 'Open…', click: go.open }, { type: 'separator' }, ...recent.map((f) => ({ label: path.basename(f), click: () => go.film(f) }))]));
  win?.setTitle(film ? path.basename(hello.root) : 'LaunchXd');
  win?.setRepresentedFilename(film ? hello.root : '');
}

/** Says yes at once when nothing runs. Otherwise the person decides whether it is cut off. */
async function mayStop(yes) {
  if (asking) return false;
  asking = true;
  try {
    const busy = await editor?.busy();
    if (!busy) return true;
    const { response } = await dialog.showMessageBox(win, { type: 'warning', message: busy, detail: `${yes} stops it. What it has not finished is lost.`, buttons: ['Keep It Running', yes], defaultId: 0, cancelId: 0 });
    return response === 1;
  } finally {
    asking = false;
  }
}

async function stopServer() {
  const old = server;
  editor?.close();
  server = editor = hello = null;
  await old?.stop();
}

/** Opens a film, or the start screen of a folder. The server is started for it, and the one before is ended. */
async function open(dir) {
  const mine = ++turn;
  const name = path.basename(dir);
  const say = (line) => mine === turn && void show({ screen: 'starting', name, line });
  place = dir;
  say('');
  try {
    await stopServer();
    refreshMenu();
    const env = await environment();
    if (mine !== turn || leaving) return;
    if (!isFolder(dir)) {
      if (dir !== filmsFolder()) throw new Error(`There is no folder at ${dir}.`);
      fs.mkdirSync(dir, { recursive: true });
    }
    const started = startServer({ node: at('node/bin/node'), serve: at('serve.mjs'), cli: at('cli'), args: [dir], cwd: dir, env, onLine: say, onExit: (said) => started === server && lost(said) });
    server = started;
    const link = await started.ready;
    if (server !== started) return;
    const page = connect(link, (h) => {
      if (editor !== page) return;
      hello = h;
      // picked in the editor's own menu: the next film opens with it too
      if (typeof h.account === 'string' && h.account !== (env.CLAUDE_CONFIG_DIR ?? '')) {
        env.CLAUDE_CONFIG_DIR = h.account;
        store.set({ account: h.account });
      }
      if (h.mode === 'film') store.opened(h.root);
      store.set({ last: h.mode === 'film' ? h.root : h.cwd });
      refreshMenu();
    });
    editor = page;
    await page.first;
    if (server !== started) return;
    await win.loadURL(link);
    refreshMenu();
  } catch (e) {
    if (mine !== turn || leaving) return;
    await stopServer();
    refreshMenu();
    await show({ screen: 'problem', title: `${name} could not be opened`, text: e.message.replace(/^launchxd: /gm, '') });
  }
}

/** The server ended and nobody asked it to. */
function lost(said) {
  turn++;
  editor?.close();
  server = editor = hello = null;
  refreshMenu();
  void show({ screen: 'problem', title: 'The editor stopped', text: said || 'It gave no reason. Your films are as they were saved.' });
}

async function change(dir, yes = 'Open Anyway') {
  if (!(await mayStop(yes))) return;
  await open(dir);
}

const setupView = () => {
  const said = store.account;
  const listed = listAccounts();
  const names = [...new Set([...listed, ...(said ? [said] : [])])];
  return {
    screen: 'setup',
    checking: tools.checking,
    problem: tools.problem,
    tools: tools.list,
    accounts: [{ value: 'shell', name: 'As in Terminal' }, { value: 'usual', name: 'Plain claude' }, ...names.map((d) => ({ value: d, name: d.replace(os.homedir(), '~') }))],
    account: said === null ? 'shell' : said || 'usual',
    folder: filmsFolder().replace(os.homedir(), '~'),
    first: !store.ready,
  };
};
const showSetup = () => show(setupView());
let checks = 0;
async function check() {
  const mine = ++checks;
  tools = { checking: true, problem: null, list: tools.list };
  await showSetup();
  let next;
  try {
    shellEnv = null; // something may have been installed since
    next = { checking: false, problem: null, list: await checkTools({ node: at('node/bin/node'), check: at('check.mjs'), cli: at('cli'), env: await environment(), cwd: os.homedir() }) };
  } catch (e) {
    next = { checking: false, problem: e.message, list: null };
  }
  if (mine !== checks) return; // the account was changed while this one was asked
  tools = next;
  if (view.screen === 'setup') await showSetup();
}

const pickFolder = async (message, defaultPath) => {
  const r = await dialog.showOpenDialog(win, { message, defaultPath, properties: ['openDirectory', 'createDirectory', 'showHiddenFiles'].slice(0, defaultPath === os.homedir() ? 3 : 2) });
  return r.canceled ? null : r.filePaths[0];
};

/** What the menus do. */
const go = {
  setup: async () => {
    if (view.screen === 'setup' || !(await mayStop('Open Setup'))) return;
    turn++;
    view = { screen: 'setup' };
    await stopServer();
    refreshMenu();
    await check();
  },
  fresh: () => change(filmsFolder(), 'New Film'),
  open: async () => {
    const dir = await pickFolder('Open a film, or a folder with films in it', place && isFolder(place) ? path.dirname(place) : filmsFolder());
    if (dir) await change(dir);
  },
  film: (dir) => change(dir),
  forget: () => (store.forget(), refreshMenu()),
  reveal: () => hello?.root && shell.showItemInFolder(hello.root),
  reload: () => editor && win.webContents.reload(),
  run: (code) => editor && void win.webContents.executeJavaScript(code, true),
  site: (url) => void shell.openExternal(url),
};

/** What the app's own screens may ask. */
const acts = {
  check,
  done: () => (store.set({ ready: true }), open(place && isFolder(place) ? place : filmsFolder())),
  account: async (v) => {
    const known = setupView().accounts.some((a) => a.value === v);
    if (!known) return;
    store.set({ account: v === 'shell' ? null : v === 'usual' ? '' : v });
    await check();
  },
  chooseAccount: async () => {
    const dir = await pickFolder('Choose the folder of a Claude account', os.homedir());
    if (dir) store.set({ account: dir === path.join(os.homedir(), '.claude') ? '' : dir });
    await check();
  },
  chooseFolder: async () => {
    const dir = await pickFolder('New films go in this folder', filmsFolder());
    if (dir) store.set({ folder: dir });
    await showSetup();
  },
  retry: () => open(place ?? filmsFolder()),
  open: go.open,
  setup: go.setup,
  link: (id) => {
    const url = tools.list?.find((t) => t.id === id)?.link;
    if (url && limits.outside(url)) void shell.openExternal(url);
  },
};

function createWindow() {
  const b = store.bounds;
  const seen = b && screen.getAllDisplays().some(({ workArea: w }) => b.x < w.x + w.width - 80 && b.x + b.width > w.x + 80 && b.y >= w.y - 1 && b.y < w.y + w.height - 80);
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    ...(seen ? b : {}),
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#07080A', // --stage, so that nothing flashes white
    webPreferences: { preload: path.join(app.getAppPath(), 'src/preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: true },
  });
  win.once('ready-to-show', () => win.show());
  win.on('page-title-updated', (e) => e.preventDefault());
  // one window on one server: closing it is quitting, with the same question
  win.on('close', (e) => {
    store.set({ bounds: win.getNormalBounds() });
    if (leaving) return;
    e.preventDefault();
    app.quit();
  });
  win.webContents.on('render-process-gone', () => !leaving && (editor ? win.webContents.reload() : void show(view)));
}

let wanted = null;
app.on('open-file', (e, file) => {
  e.preventDefault();
  if (win) void change(file);
  else wanted = file; // it was started by this
});
app.on('second-instance', () => win?.show());
app.on('activate', () => win?.show());
app.on('before-quit', async (e) => {
  if (leaving && !server) return;
  e.preventDefault();
  if (leaving || !(await mayStop('Quit Anyway'))) return;
  leaving = true;
  await stopServer();
  app.quit();
});
app.on('window-all-closed', () => app.quit());

protocol.registerSchemesAsPrivileged([SCHEME]);
if (!app.requestSingleInstanceLock()) app.exit();
// not awaited at the top level: Electron is ready only once this module has loaded
app.whenReady().then(async () => {
  protocol.handle('launchxd', serveScreens(path.join(app.getAppPath(), 'ui/dist')));
  applyLimits({ app, session: session.defaultSession, shell }, limits);
  ipcMain.handle('screen', (e) => (limits.speaker(e.senderFrame) ? view : null));
  ipcMain.handle('act', async (e, name, value) => {
    if (!limits.speaker(e.senderFrame) || !Object.hasOwn(acts, name)) return;
    await acts[name](typeof value === 'string' ? value : undefined);
  });
  createWindow();
  refreshMenu();
  place = wanted ?? (store.last && isFolder(store.last) ? store.last : filmsFolder());
  if (store.ready) await open(place);
  else await check();
});
