// Opens a public page in the headless Chrome the film is rendered with: signed out, in an empty profile that is thrown
// away. It says plainly what it is; a site that turns it down is reported as `refused`, never worked around.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { end, launch } from './proc.mjs';

const WIDTH = 1400;
const HEIGHT = 1600;
const START = 15_000;
const SETTLE = 20_000;
const ANSWER = 15_000;
/** A page may not reach into this machine or the network it is on. */
const PRIVATE = ['localhost', '*.localhost', '*.local', '127.*', '0.0.0.0', '10.*', '192.168.*', '169.254.*', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*`), '[*]'].map((h) => `MAP ${h} ~NOTFOUND`).join(', ');

const find = (root) => {
  try {
    const hit = fs.readdirSync(path.join(root, 'node_modules', '.remotion'), { recursive: true }).find((f) => /(^|[\\/])(chrome-headless-shell|headless_shell)(\.exe)?$/.test(f) && fs.statSync(path.join(root, 'node_modules', '.remotion', f)).isFile());
    return hit ? path.join(root, 'node_modules', '.remotion', hit) : null;
  } catch {
    return null; // nothing has been rendered yet
  }
};

/** The film's own browser, fetched by Remotion when it is not there yet, as the first render would. */
export async function findBrowser(root, run) {
  const have = () => process.env.LAUNCHXD_BROWSER || find(root);
  if (have()) return have();
  const cli = createRequire(path.join(root, 'package.json')).resolve('@remotion/cli/package.json');
  const got = await run(process.execPath, [path.join(path.dirname(cli), 'remotion-cli.js'), 'browser', 'ensure']);
  if (!have()) throw new Error(`The browser that opens pages could not be set up. ${got.out}`);
  return have();
}

/** Talks to the browser over its DevTools socket. */
function connect(address) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(address);
    const waiting = new Map();
    const heard = [];
    let id = 0;
    const lost = () => {
      waiting.forEach((w) => w.reject(new Error('The browser closed.')));
      waiting.clear();
    };
    ws.onerror = () => reject(new Error('The browser did not answer.'));
    ws.onclose = lost;
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (!m.id) return heard.forEach((fn) => fn(m));
      const w = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) w?.reject(new Error(m.error.message));
      else w?.resolve(m.result);
    };
    const send = (method, params = {}, sessionId) =>
      new Promise((ok, no) => {
        const n = ++id;
        const late = setTimeout(() => waiting.delete(n) && no(new Error('The page stopped answering.')), ANSWER);
        const done = (fn) => (v) => (clearTimeout(late), fn(v));
        waiting.set(n, { resolve: done(ok), reject: done(no) });
        ws.send(JSON.stringify({ id: n, method, params, sessionId }));
      });
    ws.onopen = () => resolve({ send, on: (fn) => heard.push(fn), close: () => ws.close() });
  });
}

const READ = `(() => {
  const seen = new Set();
  const images = [...document.images].filter((i) => i.naturalWidth >= 96 && i.naturalHeight >= 48 && /^https?:/.test(i.currentSrc || i.src)).map((i) => ({ url: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight, what: (i.alt || '').slice(0, 120) })).filter((i) => !seen.has(i.url) && seen.add(i.url)).slice(0, 10);
  return { title: document.title.slice(0, 200), text: (document.body?.innerText || '').slice(0, 12000), images };
})()`;
const CHECK = /just a moment|verify (that )?you are (a )?human|are you a robot|unusual traffic|enable javascript and cookies|attention required|access denied/i;

const INSTALLED = {
  darwin: ['Google Chrome', 'Brave Browser', 'Microsoft Edge', 'Chromium'].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`),
  win32: [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).flatMap((d) => ['Google\\Chrome\\Application\\chrome.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'Microsoft\\Edge\\Application\\msedge.exe'].map((f) => path.join(d, f))),
};
const LINUX = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'brave-browser', 'microsoft-edge'];

/**
 * A browser for when no film is open: one a film here was rendered with, else one that is installed. That one runs hidden
 * and in an empty profile too, never the person's own. Null when there is none.
 */
export function anyBrowser(films = []) {
  if (process.env.LAUNCHXD_BROWSER) return process.env.LAUNCHXD_BROWSER;
  for (const root of films) {
    const own = find(root);
    if (own) return own;
  }
  const there = INSTALLED[process.platform] ?? (process.env.PATH ?? '').split(path.delimiter).filter(Boolean).flatMap((d) => LINUX.map((n) => path.join(d, n)));
  return there.find((f) => fs.existsSync(f)) ?? null;
}

const HIDDEN = ['--headless=new', '--no-default-browser-check', '--use-mock-keychain', '--password-store=basic', '--disable-sync', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-breakpad', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-background-timer-throttling'];

/**
 * Starts the browser and does `work` with it, then ends it and throws its profile away. `work` gets a function that opens
 * a page of its own: { page(method, params), read(expression), go(url), close() }. `blocked` is replaced in tests.
 */
export async function withBrowser({ browser, signal, blocked = PRIVATE }, work) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-page-'));
  const child = launch(browser, ['--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${WIDTH},${HEIGHT}`, '--hide-scrollbars', '--mute-audio', '--no-first-run', ...(/headless[-_]shell/.test(browser) ? [] : HIDDEN), ...(blocked ? [`--host-resolver-rules=${blocked}`] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const stop = () => end(child);
  signal?.addEventListener('abort', stop, { once: true });
  // helpers of a browser (its crash reporter, its updater) can outlive it and hold on to what it writes to: it is over when
  // the browser is
  child.on('exit', () => child.stderr.destroy());
  const closed = new Promise((r) => child.on('close', r).on('error', r));
  let link = null;
  try {
    const address = await new Promise((resolve, reject) => {
      let said = '';
      const late = setTimeout(() => reject(new Error('The browser did not start.')), START);
      child.stderr.setEncoding('utf8').on('data', (d) => {
        const m = /DevTools listening on (ws:\/\/\S+)/.exec((said += d));
        if (m) resolve(m[1]);
      });
      closed.then(() => (clearTimeout(late), reject(new Error('The browser did not start.'))));
    });
    link = await connect(address);
    return await work(async () => {
      const { targetId } = await link.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await link.send('Target.attachToTarget', { targetId, flatten: true });
      const page = (method, params) => link.send(method, params, sessionId);
      const read = async (expression) => (await page('Runtime.evaluate', { expression, returnByValue: true })).result.value;
      let status = 0;
      const { frameTree } = await page('Page.getFrameTree');
      link.on((m) => m.sessionId === sessionId && m.method === 'Network.responseReceived' && m.params.type === 'Document' && m.params.frameId === frameTree.frame.id && (status = m.params.response.status));
      await page('Page.enable');
      await page('Network.enable');
      /** Goes there and waits until it is ready. False when the site turns it away. */
      const go = async (url, settle = SETTLE) => {
        const went = await page('Page.navigate', { url });
        if (went.errorText) throw new Error(`The page did not open (${went.errorText.replace(/^net::/, '')}).`);
        // it is ready once its words and pictures have stopped arriving
        let last = '';
        let same = 0;
        for (const until = Date.now() + settle; Date.now() < until && same < 4; ) {
          if ([401, 403, 407, 429, 451, 999].includes(status)) return false;
          await new Promise((r) => setTimeout(r, 400));
          const now = await read('document.readyState + (document.body?.innerText.length ?? 0) + "/" + [...document.images].filter((i) => i.complete && i.naturalWidth).length');
          same = now === last && !now.startsWith('loading') ? same + 1 : 0;
          last = now;
        }
        if (status >= 400) throw new Error(`The page is not there (it answered ${status}).`);
        return true;
      };
      return { page, read, go, close: () => link.send('Target.closeTarget', { targetId }).catch(() => {}) };
    });
  } finally {
    signal?.removeEventListener('abort', stop);
    link?.close();
    end(child);
    await closed;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** Pictures of an open page from its top down, at most `most`, as files in `dir`. */
export async function takeScreens({ page, read }, dir, most = 3, name = 'screen') {
  fs.mkdirSync(dir, { recursive: true });
  const screens = [];
  for (let n = 0; n < most; n++) {
    const more = await read(`(() => { const y = ${n * (HEIGHT - 100)}; if (y && document.documentElement.scrollHeight < y + 300) return false; scrollTo(0, y); return true; })()`);
    if (!more) break;
    if (n) await new Promise((r) => setTimeout(r, 700));
    const { data } = await page('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    screens.push(path.join(dir, `${name}-${n + 1}.jpg`));
    fs.writeFileSync(screens.at(-1), Buffer.from(data, 'base64'));
  }
  return screens;
}

/** Whether what a page shows is a check for people instead of the page. */
export const turnedAway = ({ title, text, images }) => (text.trim().length < 40 && !images.length) || CHECK.test(title) || (text.length < 1500 && CHECK.test(text));

/** What a page shows: { title, text, images, screens } with the pictures of it in `dir`, or { refused: true }. */
export const openPage = ({ browser, url, dir, signal }) =>
  withBrowser({ browser, signal }, async (open) => {
    const tab = await open();
    if (!(await tab.go(url))) return { refused: true };
    const got = await tab.read(READ);
    if (turnedAway(got)) return { refused: true };
    return { ...got, screens: await takeScreens(tab, dir) };
  });
