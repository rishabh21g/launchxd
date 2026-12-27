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
// nothing may outlive the editor, however it ends. A `tidy` program ends what it started when it is asked to, and could not if it were killed
process.on('exit', () => live.forEach((c) => signal(c, c.tidy ? 'SIGTERM' : 'SIGKILL')));

export function launch(cmd, args, { tidy = false, ...options } = {}) {
  const child = spawn(cmd, args, { ...options, detached: !WIN, windowsHide: true });
  child.tidy = tidy;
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

/**
 * Runs programs to their end in `cwd`: { ok, out, all }, where `out` is the last few lines of what was printed.
 * `line` gets each whole line of stdout. One it answers true to is taken: it is not in `out` or `all`.
 */
export function runner(stop, cwd) {
  return (cmd, args, { shell = false, line, tidy } = {}) =>
    new Promise((resolve) => {
      if (stop?.aborted) return resolve({ ok: false, out: 'Stopped.', all: '' });
      let out = '';
      let rest = ''; // the start of a line that is still being written
      let failed = null;
      const keep = (d) => (out = (out + d).slice(-20_000));
      const read = (l, end = '') => line(l.replace(/\r$/, '')) === true || keep(l + end);
      const child = launch(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell, tidy });
      const halt = () => end(child);
      stop?.addEventListener('abort', halt, { once: true });
      child.stderr.setEncoding('utf8').on('data', keep);
      child.stdout.setEncoding('utf8').on('data', (d) => {
        if (!line) return keep(d);
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        lines.forEach((l) => read(l, '\n'));
      });
      child.on('error', (e) => (failed = e.code === 'ENOENT' ? `${cmd} is not installed.` : e.message));
      // `close` comes after an error too, and only once nothing is still writing
      child.on('close', (code) => {
        stop?.removeEventListener('abort', halt);
        if (rest) read(rest);
        resolve({ ok: code === 0 && !failed, all: out, out: failed ?? out.trim().split('\n').slice(-6).join('\n').slice(-700) });
      });
    });
}

/**
 * How to start an agent without a shell: a shell would read characters in paths and links as commands. On Windows
 * the npm install is a .cmd, which only a shell can start, so its script is run with Node instead.
 */
function agentCommand(name, npm, env, win) {
  if (!win) return [name];
  for (const dir of (env.PATH ?? env.Path ?? '').split(';').filter(Boolean)) {
    if (fs.existsSync(path.join(dir, `${name}.exe`))) return [path.join(dir, `${name}.exe`)];
    const pkg = path.join(dir, 'node_modules', ...npm.split('/'));
    if (!fs.existsSync(path.join(dir, `${name}.cmd`)) || !fs.existsSync(path.join(pkg, 'package.json'))) continue;
    const { bin } = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8'));
    const file = path.join(pkg, typeof bin === 'string' ? bin : bin[name]);
    return file.endsWith('.exe') ? [file] : [process.execPath, file];
  }
  return [name];
}
export const claudeCommand = (env = process.env, win = WIN) => agentCommand('claude', '@anthropic-ai/claude-code', env, win);
export const codexCommand = (env = process.env, win = WIN) => agentCommand('codex', '@openai/codex', env, win);

/**
 * Starts an agent on a prompt and hands `line` each line it prints. Ends with { code, err, missing } once it and all it started have.
 * With `open` its input stays open after the prompt: `line` also gets { write, end } to answer it with.
 */
export function converse([cmd, ...before], args, { cwd, prompt, env, signal, line, open = false }) {
  return new Promise((resolve) => {
    const child = launch(cmd, [...before, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    let rest = '';
    let err = '';
    let missing = null;
    const input = { write: (text) => child.stdin.writable && child.stdin.write(text), end: () => child.stdin.end() };
    const stop = () => end(child);
    if (signal?.aborted) stop();
    signal?.addEventListener('abort', stop, { once: true });
    child.stdout.setEncoding('utf8').on('data', (d) => {
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      lines.forEach((l) => line(l, input));
    });
    child.stderr.setEncoding('utf8').on('data', (d) => (err = (err + d).slice(-2000)));
    child.stdin.on('error', () => {}); // the process may end before it has read the prompt
    if (open) child.stdin.write(prompt);
    else child.stdin.end(prompt);
    child.on('error', (e) => (missing = e));
    child.on('close', (code) => {
      if (rest) line(rest, input);
      signal?.removeEventListener('abort', stop);
      resolve({ code, err: err.trim(), missing });
    });
  });
}

/** A command to paste in a terminal, for the account whose folder this variable names. */
export function withFolder(name, env, command, win = WIN) {
  const dir = env[name];
  if (!dir) return command;
  return win ? `$env:${name}='${dir.replaceAll("'", "''")}'; ${command}` : `${name}='${dir.replaceAll("'", "'\\''")}' ${command}`;
}
