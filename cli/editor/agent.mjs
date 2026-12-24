// The agents that make the edits, and which of them is in use. An adapter has a name, says whether it `makes` films as
// well as editing them, what the `problem()` is when it cannot work, and one function that does the work:
//   run({ prompt, cwd, sessionId, readDirs, tools, access, onStep, onSession, signal }) -> { ok, text, sessionId, touched, error }
// `tools: false` asks for words only. `access` ({ run, write, web, helpers }) is what making a film needs beyond editing src/. `touched` lists the absolute paths the agent wrote.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { codex } from './codex.mjs';
import { claudeCommand, converse, runner, withFolder } from './proc.mjs';
import { ProjectError } from './project.mjs';
import { writeJson } from './taste.mjs';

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
export const loginCommand = (env = process.env, win) => withFolder('CLAUDE_CONFIG_DIR', env, 'claude auth login', win);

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
  id: 'claude',
  name: 'Claude Code',
  makes: true,
  command: claudeCommand,
  /** null when it can work; otherwise what the person has to do first. */
  async problem() {
    const run = runner(AbortSignal.timeout(15_000), process.cwd());
    const [cmd, ...before] = claudeCommand();
    if (!(await run(cmd, [...before, '--version'])).ok) return { say: 'Claude Code is not installed. It makes the films.', link: 'https://claude.com/claude-code', command: null };
    const { ok, all } = await run(cmd, [...before, 'auth', 'status']);
    // only a clear "no" counts: an older version may not know the question
    return !ok && /"loggedIn":\s*false/.test(all) ? { say: 'Claude Code is signed out. Sign in, then come back here.', link: null, command: loginCommand() } : null;
  },
  async run({ prompt, cwd, sessionId, readDirs = [], tools = true, access, onStep, onSession, signal }) {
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
    const reader = claudeReader({ cwd, onStep, onSession });
    // the film's scripts read LAUNCHXD_FILM and refuse paths outside it (scripts/safe.mjs)
    const { code, err, missing } = await converse(claudeCommand(), args, { cwd, prompt, signal, line: reader.line, env: { LAUNCHXD_FILM: cwd } });
    const { out } = reader;
    let error = null;
    if (missing) error = missing.code === 'ENOENT' ? 'Claude Code is not installed. Get it at https://claude.com/claude-code, then try again.' : missing.message;
    else if (code !== 0 && !out.ok && !out.error) error = err || `Claude Code ended with code ${code}.`;
    return { ...out, touched: [...out.touched], ok: out.ok && !error, error: error ?? out.error };
  },
};

export const ADAPTERS = [claude, codex];

const installed = async (a) => {
  const [cmd, ...before] = a.command();
  return (await runner(AbortSignal.timeout(15_000), process.cwd())(cmd, [...before, '--version'])).ok;
};

/**
 * The agent in use, as one object that stays the same when the person picks another: whatever holds it needs no word of
 * the change. Picked with `pick` or remembered from last time; else the first one installed, Claude Code before Codex.
 */
export async function chooseAgent({ pick, home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd'), adapters = ADAPTERS, has = installed } = {}) {
  const file = path.join(home, 'agent.json');
  const find = (id) => adapters.find((a) => a.id === id);
  let now = null;
  // Sessions the agent in use has started since it was picked. Any other is another agent's, or older than another
  // agent's work on the same files: it is dropped, and the edit starts a new one.
  let own = new Set();
  const use = (id) => {
    const next = find(id);
    if (!next) throw new ProjectError(`Pick one of these agents: ${adapters.map((a) => a.id).join(', ')}.`);
    if (next !== now) own = new Set();
    now = next;
    writeJson(file, { version: 1, agent: id });
  };
  if (pick !== undefined) use(pick);
  else {
    try {
      now = find(JSON.parse(fs.readFileSync(file, 'utf8')).agent);
    } catch {
      // never picked, or the file was damaged
    }
    for (const a of adapters) if (!now && (await has(a))) now = a;
    now ??= adapters[0]; // none is there: its problem() says how to get it
  }
  return {
    get id() {
      return now.id;
    },
    get name() {
      return now.name;
    },
    get makes() {
      return now.makes;
    },
    agents: () => adapters.map(({ id, name, makes }) => ({ id, name, makes })),
    use,
    problem: () => now.problem(),
    async run(o) {
      const mine = own; // an answer that comes after a switch must not bring its session back
      // a film being made keeps its session on disk, so it is known there and not here
      const sessionId = o.sessionId && (mine.has(o.sessionId) || o.access) ? o.sessionId : null;
      const r = await now.run({ ...o, sessionId });
      if (r.sessionId) mine.add(r.sessionId);
      return r;
    },
  };
}
