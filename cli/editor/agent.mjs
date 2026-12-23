// The agents that make the edits. An adapter is one function:
//   run({ prompt, cwd, sessionId, readDirs, tools, access, onStep, onSession, signal }) -> { ok, text, sessionId, touched, error }
// `tools: false` asks for words only. `access` ({ run, write, web, helpers }) is what making a film needs beyond editing src/. `touched` lists the absolute paths the agent wrote.
import path from 'node:path';
import { claudeCommand, end, launch, runner } from './proc.mjs';

const STEP = { Read: 'Reading', Edit: 'Editing', MultiEdit: 'Editing', Write: 'Writing', Grep: 'Searching', Glob: 'Searching' };

/** What a command is for, in the person's words. */
function doing(command) {
  const c = String(command ?? '');
  if (/frames\.mjs (sheet|still|strip|joins)/.test(c)) return 'Looking at the frames';
  if (/frames\.mjs (render|final|mux)/.test(c)) return 'Rendering a preview';
  if (/frames\.mjs (motion|check)|match\.py/.test(c)) return 'Measuring the motion';
  if (/frames\.mjs library/.test(c)) return 'Choosing moves from the library';
  if (/sfx\.mjs/.test(c)) return 'Choosing sound';
  if (/logos\.mjs|assets\.mjs/.test(c)) return 'Finding logos and assets';
  if (/tsc/.test(c)) return 'Checking the code';
  return 'Working';
}

/** The sign-in command for the account in use: CLAUDE_CONFIG_DIR picks one, and an alias that sets it is not seen here. */
export function loginCommand(env = process.env, win = process.platform === 'win32') {
  const dir = env.CLAUDE_CONFIG_DIR;
  if (!dir) return 'claude auth login';
  return win ? `$env:CLAUDE_CONFIG_DIR='${dir.replaceAll("'", "''")}'; claude auth login` : `CLAUDE_CONFIG_DIR='${dir.replaceAll("'", "'\\''")}' claude auth login`;
}

/** Reads Claude Code's stream-json lines into one result. Exported for the tests. */
export function claudeReader({ cwd, onStep, onSession }) {
  const out = { ok: false, text: '', sessionId: null, touched: new Set(), error: null };
  return {
    out,
    line(raw) {
      let m;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m.session_id && m.session_id !== out.sessionId) {
        out.sessionId = m.session_id;
        onSession?.(m.session_id);
      }
      if (m.type === 'assistant') {
        for (const c of m.message?.content ?? []) {
          if (c.type !== 'tool_use') continue;
          const file = c.input?.file_path ? path.resolve(cwd, c.input.file_path) : null;
          if (file && ['Edit', 'MultiEdit', 'Write'].includes(c.name)) out.touched.add(file);
          if (c.name === 'Bash') onStep?.(doing(c.input?.command));
          if (c.name === 'Agent') onStep?.(`Starting an agent: ${String(c.input?.description ?? 'one scene').slice(0, 60)}`);
          if (c.name === 'WebFetch') onStep?.('Reading the product’s site');
          if (STEP[c.name]) onStep?.(file ? `${STEP[c.name]} ${path.basename(file)}` : `${STEP[c.name]} the film`);
        }
      }
      if (m.type === 'result') {
        out.ok = m.subtype === 'success' && !m.is_error;
        out.text = m.result ?? '';
        if (!out.ok) out.error = m.result || (m.errors ?? []).join('\n') || `Claude Code stopped (${m.subtype}).`;
      }
    },
  };
}

export const claude = {
  name: 'Claude Code',
  /** null when it can work; otherwise what the person has to do first. */
  async problem() {
    const run = runner(AbortSignal.timeout(15_000), process.cwd());
    const [cmd, ...before] = claudeCommand();
    if (!(await run(cmd, [...before, '--version'])).ok) return { say: 'Claude Code is not installed. It makes the films.', link: 'https://claude.com/claude-code', command: null };
    const { ok, all } = await run(cmd, [...before, 'auth', 'status']);
    // only a clear "no" counts: an older version may not know the question
    return !ok && /"loggedIn":\s*false/.test(all) ? { say: 'Claude Code is signed out. Sign in, then come back here.', link: null, command: loginCommand() } : null;
  },
  run({ prompt, cwd, sessionId, readDirs = [], tools = true, access, onStep, onSession, signal }) {
    // Restricted: whatever the person's own settings allow, the agent gets what is listed here and nothing else. An
    // edit writes in src/ with no shell and no web; making a film adds the named scripts and the product's own site.
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--restricted', '--strict-mcp-config', '--permission-mode', 'dontAsk'];
    if (tools) {
      const { run = [], write = ['src/**'], web = [], helpers = false } = access ?? {};
      args.push('--tools', ['Read', 'Edit', 'Write', 'Glob', 'Grep', ...(run.length ? ['Bash'] : []), ...(web.length ? ['WebFetch'] : []), ...(helpers ? ['Agent'] : [])].join(','));
      args.push('--allowedTools', 'Read', 'Glob', 'Grep', ...(helpers ? ['Agent'] : []), ...write.flatMap((w) => [`Edit(${w})`, `Write(${w})`]), ...run, ...web.map((h) => `WebFetch(domain:${h})`));
      if (readDirs.length) args.push('--add-dir', ...readDirs);
    } else args.push('--tools', '');
    if (sessionId) args.push('--resume', sessionId);
    return new Promise((resolve) => {
      const [cmd, ...before] = claudeCommand();
      // the film's scripts read this and refuse paths outside it (scripts/safe.mjs)
      const child = launch(cmd, [...before, ...args], { cwd, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, LAUNCHXD_FILM: cwd } });
      const reader = claudeReader({ cwd, onStep, onSession });
      let rest = '';
      let err = '';
      const stop = () => end(child);
      let missing = null;
      if (signal?.aborted) stop();
      signal?.addEventListener('abort', stop, { once: true });
      child.stdout.setEncoding('utf8').on('data', (d) => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        lines.forEach(reader.line);
      });
      child.stderr.setEncoding('utf8').on('data', (d) => (err = (err + d).slice(-2000)));
      child.stdin.on('error', () => {}); // the process may end before it has read the prompt
      child.stdin.end(prompt);
      const finish = (error) => {
        signal?.removeEventListener('abort', stop);
        const { out } = reader;
        resolve({ ...out, touched: [...out.touched], ok: out.ok && !error, error: error ?? out.error });
      };
      child.on('error', (e) => (missing = e.code === 'ENOENT' ? 'Claude Code is not installed. Get it at https://claude.com/claude-code, then try again.' : e.message));
      child.on('close', (code) => {
        if (rest) reader.line(rest);
        finish(missing ? missing : code === 0 || reader.out.ok || reader.out.error ? null : err.trim() || `Claude Code ended with code ${code}.`);
      });
    });
  },
};
