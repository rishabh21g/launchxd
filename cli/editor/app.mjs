// `npx launchxd app`: puts the Mac app in Applications, or brings the one there up to date.
// app.json, made with the app by desktop/scripts/sums.mjs, says which version there is and what each download must be.
// Nothing here changes how the Mac checks apps: a mark macOS puts on a file is left on it.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const LAUNCHXD = { name: 'LaunchXd', id: 'io.github.rishabh21g.launchxd' };
const RELEASES = 'https://github.com/rishabh21g/launchxd/releases/download';

const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, { maxBuffer: 1e8 }, (err, out) => resolve({ ok: !err, out: String(out).trim() })));
const plist = async (app, key) => (await run('/usr/bin/plutil', ['-extract', key, 'raw', '-o', '-', path.join(app, 'Contents', 'Info.plist')])).out;

/** Whether version `a` is older than `b`. */
export function older(a, b) {
  const [x, y] = [a, b].map((v) => v.split('.').map((n) => parseInt(n, 10) || 0));
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
}

/** What this Mac is. A Node made for Intel says x64 on Apple silicon too, so the Mac itself is asked. */
export async function thisMac() {
  const arm = process.arch === 'arm64' || (await run('/usr/sbin/sysctl', ['-n', 'hw.optional.arm64'])).out === '1';
  return { platform: process.platform, arch: arm ? 'arm64' : 'x64', macos: (await run('/usr/bin/sw_vers', ['-productVersion'])).out };
}

/** The app where it is already, or else the first folder this person may put apps in. */
function place(folders, file) {
  const there = folders.find((d) => fs.existsSync(path.join(d, file)));
  if (there) return there;
  for (const d of folders) {
    try {
      fs.accessSync(d, fs.constants.W_OK);
      return d;
    } catch {
      // not this one: a Mac someone else looks after
    }
  }
  fs.mkdirSync(folders.at(-1), { recursive: true });
  return folders.at(-1);
}

const isRunning = async (app) => (await run('/bin/ps', ['-axo', 'comm='])).out.split('\n').some((c) => c.startsWith(`${app}/Contents/`));

async function download(url, file, { sha256, size }, say) {
  let r;
  try {
    r = await fetch(url);
  } catch (e) {
    throw new Error(`The app could not be downloaded (${e.cause?.code ?? e.message}). Check your connection and try again.`);
  }
  if (!r.ok) throw new Error(`The app could not be downloaded: GitHub answered ${r.status}. Try again in a few minutes.`);
  const hash = createHash('sha256');
  let got = 0;
  let told = 0;
  const count = new Transform({
    transform(chunk, _, next) {
      hash.update(chunk);
      got += chunk.length;
      if (got > size) return next(new Error('too long'));
      const tenth = Math.floor((got / size) * 10);
      if (tenth > told) say(`  ${(told = tenth) * 10}%`);
      next(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(r.body), count, fs.createWriteStream(file));
  } catch (e) {
    if (e.message !== 'too long') throw new Error(`The download stopped (${e.cause?.code ?? e.code ?? e.message}). Try again.`);
  }
  if (got !== size || hash.digest('hex') !== sha256) throw new Error('The download is not the app that was published, so it was not installed. Try again.');
}

/**
 * Installs the app `release` describes: { version, macos, arm64: { sha256, size }, x64 }. Gives back { app, did }, where `did`
 * is installed, updated or kept. The one that is there is only replaced once the new one is checked, and comes back if that fails.
 * `product` and `link` are for LaunchXd Pro (pro-install.mjs): another app, from an address of its own.
 * `mac`, `folders`, `from` and `running` replace this Mac and GitHub, in tests.
 */
export async function installApp({ product = LAUNCHXD, link, release, say = () => {}, mac, folders = ['/Applications', path.join(os.homedir(), 'Applications')], from = RELEASES, running = isRunning }) {
  const { platform, arch, macos } = mac ?? (await thisMac());
  const { name, id } = product;
  // the free editor also runs in a browser
  const instead = product === LAUNCHXD ? ' Run npx launchxd to use the editor in your browser.' : '';
  if (platform !== 'darwin') throw new Error(`The app is for Macs.${instead}`);
  const file = release?.[arch];
  if (!file) throw new Error(`This version has no Mac app.${instead}`);
  if (older(macos, release.macos)) throw new Error(`The app needs macOS ${release.macos} or newer (this is ${macos}).${instead}`);

  const folder = place(folders, `${name}.app`);
  const app = path.join(folder, `${name}.app`);
  const had = fs.existsSync(app);
  if (had) {
    if ((await plist(app, 'CFBundleIdentifier')) !== id) throw new Error(`${app} is another app. Move it away first.`);
    if (!older(await plist(app, 'CFBundleShortVersionString'), release.version)) return { app, did: 'kept' };
    if (await running(app)) throw new Error(`${name} is open. Quit it, then run this again.`);
  }

  let work;
  try {
    // beside the app, so that putting it in place is one move on one disk
    work = fs.mkdtempSync(path.join(folder, '.launchxd-'));
  } catch {
    throw new Error(`${folder} cannot be written to. Ask whoever looks after this Mac.`);
  }
  const clean = () => fs.rmSync(work, { recursive: true, force: true });
  const stopped = () => process.exit(130); // which cleans up too
  process.once('exit', clean);
  process.once('SIGINT', stopped);
  try {
    const zip = path.join(work, 'app.zip');
    say(`Downloading ${name} ${release.version} (${Math.round(file.size / 1e6)} MB)`);
    await download(link ?? `${from}/v${release.version}/LaunchXd-${release.version}-${arch}.zip`, zip, file, say);

    say('Checking it');
    const fresh = path.join(work, 'new', `${name}.app`);
    const opened = await run('/usr/bin/ditto', ['-x', '-k', zip, path.dirname(fresh)]);
    const whole = opened.ok && (await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', fresh])).ok;
    if (!whole || (await plist(fresh, 'CFBundleIdentifier')) !== id || (await plist(fresh, 'CFBundleShortVersionString')) !== release.version) {
      throw new Error('The app did not unpack whole, so it was not installed. Check that there is room on the disk, then try again.');
    }

    if (had && (await running(app))) throw new Error(`${name} was opened meanwhile. Quit it, then run this again.`);
    const old = path.join(work, 'old.app');
    try {
      if (had) fs.renameSync(app, old);
      fs.renameSync(fresh, app);
    } catch (e) {
      if (fs.existsSync(old) && !fs.existsSync(app)) fs.renameSync(old, app);
      throw new Error(`macOS did not let ${app} be changed (${e.code}). In System Settings > Privacy & Security > App Management, allow your terminal, then try again.`);
    }
    return { app, did: had ? 'updated' : 'installed' };
  } finally {
    clean();
    process.off('exit', clean);
    process.off('SIGINT', stopped);
  }
}

export async function main(args) {
  try {
    const other = args.find((a) => a !== '--no-open');
    if (other) throw new Error(`${other} is not an option of launchxd app. The only one is --no-open.`);
    const about = new URL('./app.json', import.meta.url);
    const release = fs.existsSync(about) ? JSON.parse(fs.readFileSync(about, 'utf8')) : null;
    const { app, did } = await installApp({ release, say: console.log });
    console.log(did === 'kept' ? `LaunchXd is up to date: ${app}` : `LaunchXd ${release.version} is ${did}: ${app}`);
    if (!args.includes('--no-open') && !(await run('/usr/bin/open', [app])).ok) console.log('Open it from Applications.');
  } catch (e) {
    console.error(`launchxd: ${e.message}`);
    process.exitCode = 1;
  }
}
