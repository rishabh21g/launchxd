// Codex beside Claude Code: its limits, its events (recorded from codex-cli 0.160.1) and the choice between the two.
// No live calls: where a run is needed, a small script stands in for the codex program.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { listAccounts } from '../editor/accounts.mjs';
import { chooseAgent } from '../editor/agent.mjs';
import { codex, codexArgs, codexError, codexLogin, codexReader } from '../editor/codex.mjs';
import { codexCommand } from '../editor/proc.mjs';
import { startEditor } from '../editor/server.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const film = () => {
  const root = temp();
  fs.mkdirSync(path.join(root, 'src/films/main'), { recursive: true });
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'src/films.ts'), 'export const FILMS = {};\n');
  fs.writeFileSync(path.join(root, 'src/films/main/Film.tsx'), 'one\n');
  return root;
};

const ID = '01a2a662-30ae-7f02-812d-96aec2b123f4';
const LINES = [
  `{"type":"thread.started","thread_id":"${ID}"}`,
  '{"type":"turn.started"}',
  '{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"I’ll look first."}}',
  `{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"/bin/zsh -c 'cat films/main/Film.tsx'","aggregated_output":"","exit_code":null,"status":"in_progress"}}`,
  `{"type":"item.started","item":{"id":"item_2","type":"command_execution","command":"/bin/zsh -c 'rg -n Title films'","aggregated_output":"","exit_code":null,"status":"in_progress"}}`,
  '{"type":"item.started","item":{"id":"item_3","type":"file_change","changes":[{"path":"/f/src/films/main/Film.tsx","kind":"update"}],"status":"in_progress"}}',
  '{"type":"item.completed","item":{"id":"item_3","type":"file_change","changes":[{"path":"/f/src/films/main/Film.tsx","kind":"update"}],"status":"completed"}}',
  '{"type":"item.completed","item":{"id":"item_4","type":"agent_message","text":"The title is calmer."}}',
  '{"type":"turn.completed","usage":{"input_tokens":1,"cached_input_tokens":0,"output_tokens":1}}',
];
const readAll = (lines, o = {}) => {
  const r = codexReader({ cwd: '/f/src', ...o });
  lines.forEach(r.line);
  return r.out;
};

describe('what Codex may do', () => {
  const ROOT = path.resolve('/films/one');
  const files = (args) => {
    const set = args.find((a) => a.startsWith('permissions.film.filesystem='));
    return Object.fromEntries([...set.matchAll(/("(?:[^"\\]|\\.)*")="(\w+)"/g)].map((m) => [JSON.parse(m[1]), m[2]]));
  };
  const has = (args, key, value) => assert.ok(args.some((a, i) => a === '-c' && args[i + 1] === `${key}=${value}`), `${key}=${value} is missing`);
  test('a new run and a resumed one carry the same limits, and nothing lifts them', () => {
    for (const args of [codexArgs({ root: ROOT, readDirs: ['/guides'] }), codexArgs({ root: ROOT, readDirs: ['/guides'], sessionId: ID })]) {
      has(args, 'default_permissions', '"film"');
      // everything it may touch, in full: a path that is not here can be neither read nor written
      const temps = process.platform === 'win32' ? {} : { '/tmp': 'deny', '/private/tmp': 'deny', '/var/tmp': 'deny', '/private/var/tmp': 'deny' };
      assert.deepEqual(files(args), { ':minimal': 'read', ...temps, [ROOT]: 'read', '/guides': 'read', [path.join(ROOT, 'src')]: 'write' });
      has(args, 'approval_policy', '"never"');
      has(args, 'permissions.film.network.enabled', 'false');
      has(args, 'web_search', '"disabled"');
      for (const f of ['--ignore-user-config', '--ignore-rules', '--strict-config', '--skip-git-repo-check', '--json']) assert.ok(args.includes(f), f);
      assert.ok(args.some((a, i) => a === '--disable' && args[i + 1] === 'hooks'));
      assert.ok(!args.some((a) => /bypass|danger|--add-dir|approve-for-me/.test(a)));
      assert.equal(args.at(-1), '-');
    }
    assert.deepEqual(codexArgs({ root: ROOT, sessionId: ID }).slice(0, 2), ['exec', 'resume']);
    assert.equal(codexArgs({ root: ROOT, sessionId: ID }).at(-2), ID);
  });
  test('words only means read only, with no shell and no session kept', () => {
    const args = codexArgs({ root: ROOT, tools: false });
    assert.ok(!Object.values(files(args)).includes('write'));
    assert.ok(args.includes('--ephemeral'));
    assert.ok(args.some((a, i) => a === '--disable' && args[i + 1] === 'shell_tool'));
  });
  test('making a whole film is refused before anything starts', async () => {
    const r = await codex.run({ prompt: 'x', cwd: '/nowhere', access: { run: [] } });
    assert.equal(r.ok, false);
    assert.match(r.error, /not make one yet/);
  });
});

describe('what Codex says', () => {
  test('events become steps in plain words, the files it wrote and its last words', () => {
    const steps = [];
    const sessions = [];
    const out = readAll(LINES, { onStep: (s) => steps.push(s), onSession: (s) => sessions.push(s) });
    assert.deepEqual(steps, ['Reading Film.tsx', 'Searching the film', 'Editing Film.tsx']);
    assert.deepEqual(sessions, [ID]);
    assert.deepEqual([...out.touched], [path.resolve('/f/src/films/main/Film.tsx')]);
    assert.deepEqual([out.ok, out.text, out.error], [true, 'The title is calmer.', null]);
  });
  test('a lost connection it recovers from is not a failure; a failed turn is', () => {
    const lost = '{"type":"error","message":"Reconnecting... 2/5 (stream disconnected)"}';
    assert.deepEqual([readAll([lost, ...LINES]).ok, readAll([lost, ...LINES]).error], [true, null]);
    const out = readAll([LINES[0], '{"type":"turn.failed","error":{"message":"unexpected status 401 Unauthorized: Missing bearer or basic authentication in header"}}']);
    assert.equal(out.ok, false);
    assert.match(out.error, /signed out/);
  });
  test('failures are told in plain words', () => {
    assert.equal(codexError('401 Unauthorized', { CODEX_HOME: '/a b' }), "Codex is signed out. Run CODEX_HOME='/a b' codex login in a terminal, then try again.");
    assert.equal(codexError("You've hit your usage limit. Upgrade to Pro, or try again at 3:45 PM."), 'Codex has reached its usage limit. Try again at 3:45 PM.');
    // edits.mjs starts a new session when it reads this word
    assert.match(codexError(`Error: thread/resume: thread/resume failed: no rollout found for thread id ${ID} (code -32600)`), /session/);
    assert.equal(codexError(JSON.stringify({ type: 'error', status: 400, error: { message: 'That model is not supported.' } })), 'That model is not supported.');
    assert.match(codexError('Error: Unknown feature flag: hooks'), /Update Codex/);
    assert.equal(codexLogin({}, false), 'codex login');
    assert.equal(codexLogin({ CODEX_HOME: 'C:\\w' }, true), "$env:CODEX_HOME='C:\\w'; codex login");
  });
});

describe('starting Codex', () => {
  test('on Windows it starts without a shell', () => {
    const dir = temp();
    const pkg = path.join(dir, 'node_modules/@openai/codex');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(dir, 'codex.cmd'), '');
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ bin: { codex: 'bin/codex.js' } }));
    assert.deepEqual(codexCommand({ Path: dir }, true), [process.execPath, path.join(pkg, 'bin/codex.js')]);
    assert.deepEqual(codexCommand({}, false), ['codex']);
  });

  // a stand-in on PATH, found the way each system finds the real one
  const PATH = process.env.PATH;
  afterEach(() => (process.env.PATH = PATH));
  const standIn = (body) => {
    const dir = temp();
    const script = process.platform === 'win32' ? path.join(dir, 'node_modules/@openai/codex/codex.js') : path.join(dir, 'codex');
    fs.mkdirSync(path.dirname(script), { recursive: true });
    fs.writeFileSync(script, `#!${process.execPath}\n${body}`, { mode: 0o755 });
    if (process.platform === 'win32') {
      fs.writeFileSync(path.join(dir, 'codex.cmd'), '');
      fs.writeFileSync(path.join(path.dirname(script), 'package.json'), JSON.stringify({ bin: { codex: 'codex.js' } }));
    }
    process.env.PATH = dir + path.delimiter + PATH;
  };

  test('it works from the film’s folder, is told what it may write, and files written by a command are found', async () => {
    standIn(`const fs = require('fs'); const prompt = fs.readFileSync(0, 'utf8');
      fs.writeFileSync('src/films/main/New.tsx', 'x'); fs.writeFileSync('src/films/main/Film.tsx', 'two\\n');
      console.log(JSON.stringify({ type: 'thread.started', thread_id: 't' }));
      console.log(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: process.cwd() + '\\n' + prompt } }));
      console.log(JSON.stringify({ type: 'turn.completed' }));`);
    const root = film();
    const guides = temp();
    const r = await codex.run({ prompt: 'Make it calmer', cwd: root, readDirs: [guides] });
    assert.equal(r.error, null);
    assert.equal(r.text.split('\n')[0], root);
    assert.ok(r.text.includes('You can write in its src/ and nowhere else.') && r.text.includes(guides) && r.text.endsWith('Make it calmer'));
    assert.deepEqual(r.touched.sort(), ['Film.tsx', 'New.tsx'].map((f) => path.join(root, 'src/films/main', f)));
  });
  test('log lines are left out of what went wrong', async () => {
    standIn(`console.error('2026-12-24T04:49:44.586918Z ERROR codex_core: noise'); console.error('Something broke.'); process.exit(1);`);
    assert.equal((await codex.run({ prompt: 'x', cwd: film() })).error, 'Something broke.');
  });
  test('a src folder that leads out of the film is refused', { skip: process.platform === 'win32' }, async () => {
    const root = film();
    fs.renameSync(path.join(root, 'src'), path.join(root, 'other'));
    fs.symlinkSync(path.join(root, 'other'), path.join(root, 'src'));
    assert.match((await codex.run({ prompt: 'x', cwd: root })).error, /link to another place/);
  });
});

const fakes = (seen = []) =>
  ['claude', 'codex'].map((id) => ({
    id,
    name: id === 'claude' ? 'Claude Code' : 'Codex',
    makes: id === 'claude',
    problem: async () => (id === 'codex' ? { say: 'Codex is signed out.' } : null),
    run: async (o) => {
      seen.push([id, o.sessionId]);
      await o.wait;
      return { ok: true, text: 'Done.', sessionId: `${id}-${seen.length}`, touched: [], error: null };
    },
  }));

describe('choosing the agent', () => {
  test('the first one installed, then the one picked last', async () => {
    const home = temp();
    const o = { home, adapters: fakes() };
    assert.equal((await chooseAgent({ ...o, has: async () => true })).id, 'claude');
    assert.equal((await chooseAgent({ ...o, has: async (a) => a.id === 'codex' })).id, 'codex');
    assert.equal((await chooseAgent({ ...o, has: async () => false })).id, 'claude');
    assert.ok(!fs.existsSync(path.join(home, 'agent.json')), 'only a pick is remembered');
    await chooseAgent({ ...o, pick: 'codex' });
    assert.equal((await chooseAgent({ ...o, has: async () => true })).id, 'codex');
    await assert.rejects(chooseAgent({ ...o, pick: 'cursor' }), /claude, codex/);
    fs.writeFileSync(path.join(home, 'agent.json'), '{');
    assert.equal((await chooseAgent({ ...o, has: async () => true })).id, 'claude');
  });
  test('Claude accounts are found by their aliases and folders, and plain claude is one of them', () => {
    const home = temp();
    for (const d of ['.claude', '.claude-b', '.claude-c', '.claude-empty', 'my dir']) fs.mkdirSync(path.join(home, d));
    for (const d of ['.claude-b', '.claude-c']) fs.writeFileSync(path.join(home, d, '.claude.json'), '{}');
    fs.writeFileSync(path.join(home, '.zshrc'), ['alias ll="ls -l"', 'alias claude-personal="CLAUDE_CONFIG_DIR=$HOME/.claude claude"', `alias cb='CLAUDE_CONFIG_DIR="$HOME/.claude-b" claude --model opus'`, `alias spaced='CLAUDE_CONFIG_DIR="$HOME/my dir" claude'`, '# alias off="CLAUDE_CONFIG_DIR=$HOME/.claude-c claude"', 'alias gone="CLAUDE_CONFIG_DIR=$HOME/.gone claude"', 'alias npx-it="CLAUDE_CONFIG_DIR=$HOME/.claude-c npx launchxd"'].join('\n'));
    const at = (d) => path.join(home, d);
    assert.deepEqual(listAccounts({ home, env: {} }), [
      { dir: '', name: 'Claude Code' },
      { dir: at('.claude'), name: 'claude-personal' },
      { dir: at('.claude-b'), name: 'cb' },
      { dir: at('my dir'), name: 'spaced' },
      { dir: at('.claude-c'), name: '~/.claude-c' },
    ]);
    // with a name of their own for the usual folder, plain Claude is listed only while it is in use
    assert.ok(!listAccounts({ home, env: { CLAUDE_CONFIG_DIR: at('.claude-b') } }).some((a) => a.dir === ''));
    assert.ok(listAccounts({ home: temp(), env: { CLAUDE_CONFIG_DIR: '/else' } }).some((a) => a.dir === ''));
    assert.deepEqual(listAccounts({ home: temp(), env: { CLAUDE_CONFIG_DIR: '/else' } }).at(-1), { dir: '/else', name: '/else' });
  });
  test('a picked account is used and remembered; the one said at the start comes first', async () => {
    const home = temp();
    const seen = [];
    const adapters = fakes(seen);
    adapters[0].accounts = () => [{ dir: '', name: 'Claude Code' }, { dir: '/a', name: 'a' }];
    const start = (env) => chooseAgent({ home, adapters, has: async () => true, env });
    const env = {};
    const agent = await start(env);
    const { sessionId } = await agent.run({ prompt: 'x' });
    agent.useAccount('/a');
    assert.deepEqual([agent.account, env.CLAUDE_CONFIG_DIR], ['/a', '/a']);
    await agent.run({ prompt: 'y', sessionId });
    assert.equal(seen.at(-1)[1], null, 'a conversation stays in its account');
    assert.throws(() => agent.useAccount('/etc'), /not one of the choices/);
    assert.equal((await start({})).account, '/a');
    assert.equal((await start({ CLAUDE_CONFIG_DIR: '/b' })).account, '/b');
    assert.equal((await start({ LAUNCHXD_ACCOUNT: 'plain' })).account, '');
    agent.useAccount('');
    assert.equal('CLAUDE_CONFIG_DIR' in env, false);
  });
  test('a session never crosses to another agent, nor back', async () => {
    const seen = [];
    const agent = await chooseAgent({ home: temp(), adapters: fakes(seen), pick: 'claude' });
    const first = (await agent.run({})).sessionId;
    await agent.run({ sessionId: first });
    agent.use('codex');
    await agent.run({ sessionId: first });
    agent.use('claude');
    await agent.run({ sessionId: first });
    assert.deepEqual(seen, [['claude', null], ['claude', first], ['codex', null], ['claude', null]]);
    // the making of a film keeps its own session on disk
    await agent.run({ sessionId: 'saved', access: {} });
    assert.deepEqual(seen.at(-1), ['claude', 'saved']);
  });
  test('an answer that comes after a switch does not bring its session back', async () => {
    const seen = [];
    const agent = await chooseAgent({ home: temp(), adapters: fakes(seen), pick: 'claude' });
    let go;
    const late = agent.run({ wait: new Promise((r) => (go = r)) });
    agent.use('codex');
    agent.use('claude');
    go();
    await agent.run({ sessionId: (await late).sessionId });
    assert.deepEqual(seen.at(-1), ['claude', null]);
  });
});

describe('the choice in the editor', () => {
  let ed;
  let home;
  let agent;
  let hold;
  let go;
  const call = (p, body) =>
    new Promise((resolve, reject) => {
      const u = new URL(p, ed.origin);
      const req = http.request({ host: u.hostname, port: u.port, path: p, method: body ? 'POST' : 'GET', headers: { cookie: ed.cookie, ...(body ? { origin: ed.origin, 'content-type': 'application/json' } : {}) } }, (res) => {
        let s = '';
        res.on('data', (d) => {
          s += d;
          const m = !body && /event: hello\ndata: (.*)\n\n/.exec(s);
          if (m) {
            resolve(JSON.parse(m[1]));
            req.destroy();
          }
        }).on('end', () => resolve({ status: res.statusCode, ...JSON.parse(s || '{}') }));
      });
      req.on('error', (e) => e.code !== 'ECONNRESET' && reject(e));
      req.end(body && JSON.stringify(body));
    });
  const state = () => call('/api/events');
  const use = (id) => call('/api/agent/use', { id });

  beforeEach(async () => {
    home = temp();
    const adapters = fakes();
    hold = null;
    go = null;
    for (const a of adapters) a.run = async () => (await hold, { ok: true, text: 'Done.', sessionId: 's', touched: [], error: null });
    agent = await chooseAgent({ home, adapters, pick: 'claude' });
  });
  afterEach(() => {
    go?.(); // closing waits for the edit, also when the test failed before it let go
    return ed.close();
  });

  test('the page has both, a pick is kept, and Codex does not make films', async () => {
    ed = await startEditor({ cwd: temp(), agent, home });
    const at = await state();
    assert.deepEqual([at.agent, at.agentId], ['Claude Code', 'claude']);
    assert.deepEqual(at.agents, [{ id: 'claude', name: 'Claude Code', makes: true }, { id: 'codex', name: 'Codex', makes: false }]);
    assert.equal((await use('codex')).problem.say, 'Codex is signed out.');
    const now = await state();
    assert.deepEqual([now.agent, now.agentId, now.problem.say], ['Codex', 'codex', 'Codex is signed out.']);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'agent.json'), 'utf8')).agent, 'codex');
    assert.match((await call('/api/start/create', { prompt: 'A film' })).error, /Pick Claude Code/);
    assert.equal((await use('cursor')).status, 400);
    assert.equal((await use('claude')).problem, null);
  });
  test('it cannot be changed under a running edit', async () => {
    const root = film();
    const esbuild = { context: async () => ({ rebuild: async () => ({ outputFiles: [] }), dispose: async () => {} }) };
    hold = new Promise((r) => (go = r));
    ed = await startEditor({ root, agent, home, tools: { resolve: () => null, tsc: null, esbuild }, check: async () => [] });
    await call('/api/edits', { request: 'Calmer', film: 'main', frame: 0, fps: 30, selection: null });
    assert.match((await use('codex')).error, /An edit is running/);
    const busy = async (cookie = ed.cookie) => (await fetch(`${ed.origin}/api/busy`, { headers: { cookie } })).json();
    assert.match((await busy()).busy, /An edit is running/);
    assert.equal((await busy('')).busy, undefined, 'only the page and the app may ask');
    assert.equal((await state()).agentId, 'claude');
    go();
    for (let i = 0; i < 100 && (await use('codex')).status !== 200; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal((await state()).agentId, 'codex');
    assert.equal((await busy()).busy, null);
  });
});
