import { app, BrowserWindow } from 'electron';
import path from 'node:path';
import { buildEnv, readShell } from './env.mjs';
import { startServer } from './server.mjs';

const res = app.isPackaged ? process.resourcesPath : path.join(app.getAppPath(), 'stage');
let server = null;
let quitting = false;

app.on('before-quit', (e) => {
  if (!server) return;
  e.preventDefault();
  if (quitting) return;
  quitting = true;
  server.stop().then(() => ((server = null), app.quit()));
});
app.on('window-all-closed', () => app.quit());

// not awaited at the top level: Electron is ready only once this module has loaded
app.whenReady().then(async () => {
const env = buildEnv({ shell: await readShell() });
const film = process.env.LAUNCHXD_OPEN || env.LAUNCHXD_OPEN;
const win = new BrowserWindow({ width: 1440, height: 900, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
try {
  server = await startServer({ node: path.join(res, 'node/bin/node'), serve: path.join(res, 'serve.mjs'), cli: path.join(res, 'cli'), args: film ? [film] : [], cwd: app.getPath('home'), env, onLine: (l) => console.log(l) });
  await win.loadURL(server.url);
  console.log('loaded', win.webContents.getTitle());
} catch (e) {
  console.error(e.message);
}
});
