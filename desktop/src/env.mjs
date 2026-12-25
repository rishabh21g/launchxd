// The environment the server gets. An app opened from the Dock has almost none: no Homebrew, no fnm, no exported keys.
// So the person's login shell is asked once, and what it says is what `npx launchxd` would have seen in a terminal.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MARK = '__launchxd_env__';
const OWN_TO_THE_SHELL = ['_', 'PWD', 'OLDPWD', 'SHLVL', 'TERM', 'DISABLE_AUTO_UPDATE'];

/** What a shell printed between the marks, as an object; null when it printed nothing usable. Start-up files print too. */
export function parseEnv(out) {
  const [, body] = out.split(MARK);
  if (body === undefined || out.split(MARK).length < 3) return null;
  const env = {};
  for (const pair of body.split('\0')) {
    const at = pair.indexOf('=');
    if (at > 0) env[pair.slice(0, at)] = pair.slice(at + 1);
  }
  for (const k of OWN_TO_THE_SHELL) delete env[k];
  return env.PATH ? env : null;
}

/** Asks the login shell for its environment. Interactive, because fnm, nvm and most PATH lines live in .zshrc. */
export function readShell({ shell = os.userInfo().shell || '/bin/zsh', wait = 10_000 } = {}) {
  return new Promise((resolve) => {
    let out = '';
    // its own group, so that a start-up file that hangs is ended with all it started
    const child = spawn(shell, ['-ilc', `printf %s ${MARK}; /usr/bin/env -0; printf %s ${MARK}`], { cwd: os.homedir(), detached: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, DISABLE_AUTO_UPDATE: 'true' } });
    const kill = () => {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // it has ended
      }
    };
    const done = (env) => {
      clearTimeout(timer);
      resolve(env);
    };
    const timer = setTimeout(() => (kill(), done(null)), wait);
    child.on('error', () => done(null));
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      // something started in the background may hold the pipe open: the second mark is the end
      const env = parseEnv(out);
      if (env) done(env);
    });
    child.on('close', () => done(parseEnv(out)));
  });
}

/** Where tools usually are, for when the shell gave no answer. */
export const usualPlaces = (home = os.homedir()) => ['/opt/homebrew/bin', '/usr/local/bin', `${home}/.local/bin`, `${home}/.bun/bin`, '/usr/bin', '/bin', '/usr/sbin', '/sbin'];

/** Joins PATHs in order, each folder once. Links are followed: fnm's point to a folder made for one shell. */
export function joinPaths(...paths) {
  const seen = new Set();
  for (const dir of paths.flatMap((p) => (p ?? '').split(':'))) {
    if (!path.isAbsolute(dir)) continue;
    try {
      seen.add(fs.realpathSync(dir));
    } catch {
      // not there
    }
  }
  return [...seen].join(':');
}

/** The full environment: the shell's, then what the app itself was started with, which is nothing from the Dock. */
export function buildEnv({ shell, own = process.env, home }) {
  return { ...shell, ...own, PATH: joinPaths(shell?.PATH, own.PATH, usualPlaces(home).join(':')) };
}
