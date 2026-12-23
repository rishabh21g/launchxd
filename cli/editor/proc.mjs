// Starts and stops other programs with everything they start: npm, yt-dlp and Claude Code all have children of their own.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const WIN = process.platform === 'win32';
const live = new Set();
const GRACE = 5000;

function signal(child, name) {
  try {
    if (WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-child.pid, name); // its own group: see `detached`
  } catch {
    // it has ended already
  }
}
// nothing may outlive the editor, however it ends
process.on('exit', () => live.forEach((c) => signal(c, 'SIGKILL')));

export function launch(cmd, args, options = {}) {
  const child = spawn(cmd, args, { ...options, detached: !WIN, windowsHide: true });
  if (child.pid) {
    live.add(child);
    child.on('close', () => live.delete(child));
  }
  return child;
}

/** Ends a program and all it started; what ignores a polite request is ended after a few seconds. */
export function end(child) {
  if (!live.has(child)) return;
  signal(child, 'SIGTERM');
  const last = setTimeout(() => live.has(child) && signal(child, 'SIGKILL'), GRACE);
  child.on('close', () => clearTimeout(last));
}

/** Runs programs to their end in `cwd`: { ok, out, all }, where `out` is the last few lines of what was printed. */
export function runner(stop, cwd) {
  return (cmd, args, { shell = false } = {}) =>
    new Promise((resolve) => {
      if (stop?.aborted) return resolve({ ok: false, out: 'Stopped.', all: '' });
      let out = '';
      let failed = null;
      const child = launch(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell });
      const halt = () => end(child);
      stop?.addEventListener('abort', halt, { once: true });
      for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d) => (out = (out + d).slice(-20_000)));
      child.on('error', (e) => (failed = e.code === 'ENOENT' ? `${cmd} is not installed.` : e.message));
      // `close` comes after an error too, and only once nothing is still writing
      child.on('close', (code) => {
        stop?.removeEventListener('abort', halt);
        resolve({ ok: code === 0 && !failed, all: out, out: failed ?? out.trim().split('\n').slice(-6).join('\n').slice(-700) });
      });
    });
}

/**
 * How to start Claude Code without a shell: a shell would read characters in paths and links as commands. On Windows
 * the npm install is a .cmd, which only a shell can start, so its script is run with Node instead.
 */
export function claudeCommand(env = process.env, win = WIN) {
  if (!win) return ['claude'];
  for (const dir of (env.PATH ?? env.Path ?? '').split(';').filter(Boolean)) {
    if (fs.existsSync(path.join(dir, 'claude.exe'))) return [path.join(dir, 'claude.exe')];
    const pkg = path.join(dir, 'node_modules', '@anthropic-ai', 'claude-code');
    if (!fs.existsSync(path.join(dir, 'claude.cmd')) || !fs.existsSync(path.join(pkg, 'package.json'))) continue;
    const { bin } = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
    const file = path.join(pkg, typeof bin === 'string' ? bin : bin.claude);
    return file.endsWith('.exe') ? [file] : [process.execPath, file];
  }
  return ['claude'];
}
