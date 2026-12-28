// The editor's server with a fake agent: a tiny film folder, real HTTP, no Claude Code and no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, afterEach, describe, test } from 'node:test';
import { chooseAgent, claudeAnswers, claudeArgs, claudeReader, createModes, loginCommand } from '../editor/agent.mjs';
import { choiceFlags, exportRequest, overall, place, readChoices, readFolder, readName, speedsOf } from '../editor/export.mjs';
import { countLines } from '../editor/files.mjs';
import { plain } from '../editor/plain.mjs';
import { claudeCommand, runner } from '../editor/proc.mjs';
import { findProject, inside, ProjectError } from '../editor/project.mjs';
import { editPrompt } from '../editor/prompt.mjs';
import { startEditor } from '../editor/server.mjs';
import { createTaste } from '../editor/taste.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const FILM = 'src/films/main/Film.tsx';
function film() {
  const root = temp();
  fs.mkdirSync(path.join(root, 'src/films/main'), { recursive: true });
  fs.mkdirSync(path.join(root, 'public'));
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'secret.txt'), 'secret');
  fs.writeFileSync(path.join(root, 'public/a.txt'), '0123456789');
  fs.writeFileSync(path.join(root, 'src/films.ts'), 'export const FILMS = {};\n');
  fs.writeFileSync(path.join(root, FILM), 'one\ntwo\nthree\n');
  return root;
}
// a builder that only fails when the film says BROKEN
const toolsFor = (root) => ({
  resolve: () => null,
  tsc: null,
  esbuild: {
    context: async () => ({
      rebuild: async () => {
        if (fs.readFileSync(path.join(root, FILM), 'utf8').includes('BROKEN')) throw Object.assign(new Error('x'), { errors: [{ text: 'Unexpected BROKEN', location: { file: FILM, line: 1 } }] });
        return { outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] };
      },
      dispose: async () => {},
    }),
  },
});

let root;
let home;
let ed;
let steps;
let prompts;
const agent = {
  name: 'Fake',
  async run(o) {
    prompts.push(o);
    const step = steps.shift();
    const r = await step?.(o);
    return { ok: true, text: 'Done.', sessionId: 's1', touched: [], error: null, ...r };
  },
};
const write = (text, file = FILM) => () => {
  fs.writeFileSync(path.join(root, file), text);
  return { touched: [path.join(root, file)] };
};
const read = (file = FILM) => fs.readFileSync(path.join(root, file), 'utf8');

const call = (p, { method = 'GET', body, headers = {}, cookie = ed.cookie, at = p.startsWith('/stage') || p.startsWith('/public') ? ed.stage : ed.origin } = {}) =>
  new Promise((resolve, reject) => {
    const u = new URL(p, at);
    const req = http.request({ host: u.hostname, port: u.port, path: p, method, headers: { cookie, ...(method === 'POST' ? { origin: ed.origin, 'content-type': 'application/json' } : {}), ...headers } }, (res) => {
      let s = '';
      res.on('data', (d) => (s += d)).on('end', () => resolve({ status: res.statusCode, text: s, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
const post = (p, body = {}) => call(`/api/${p}`, { method: 'POST', body });
const hello = () =>
  new Promise((resolve, reject) => {
    const u = new URL(ed.origin);
    const req = http.get({ host: u.hostname, port: u.port, path: '/api/events', headers: { cookie: ed.cookie } }, (res) => {
      let s = '';
      res.on('data', (d) => {
        s += d;
        const m = /event: hello\ndata: (.*)\n\n/.exec(s);
        if (m) {
          resolve(JSON.parse(m[1]));
          req.destroy();
        }
      });
    });
    req.on('error', (e) => e.code !== 'ECONNRESET' && reject(e));
  });
const ask = async (request = 'Make it calmer') => JSON.parse((await post('edits', { request, film: 'main', frame: 30, fps: 30, selection: null })).text).id;
const until = async (id, ...want) => {
  for (let i = 0; i < 200; i++) {
    const e = (await hello()).edits.find((x) => x.id === id);
    if (want.includes(e?.status)) return e;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`never became ${want}`);
};

beforeEach(async () => {
  root = film();
  home = temp();
  steps = [];
  prompts = [];
  ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
});
afterEach(() => ed.close());

describe('who may use the server', () => {
  test('the token opens it once, then a cookie does', async () => {
    const r = await call(`/?token=${ed.token}`, { cookie: '' });
    assert.equal(r.status, 302);
    assert.match(r.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
    assert.equal((await call('/?token=wrong', { cookie: '' })).status, 403);
    assert.equal((await call('/stage/stage.js', { cookie: '' })).status, 403);
    assert.equal((await call('/stage/stage.js')).status, 200);
  });
  test('another origin, host or content type is refused', async () => {
    const body = { request: 'x', film: 'main', frame: 0, fps: 30 };
    assert.equal((await call('/api/edits', { method: 'POST', body, headers: { origin: 'https://evil.example' } })).status, 403);
    assert.equal((await call('/api/edits', { method: 'POST', body, headers: { host: 'evil.example' } })).status, 403);
    assert.equal((await call('/api/edits', { method: 'POST', body, headers: { 'content-type': 'text/plain' } })).status, 403);
    assert.equal(prompts.length, 0);
  });
  test('a film’s own code cannot use the editor', async () => {
    const body = { request: 'x', film: 'main', frame: 0, fps: 30 };
    assert.notEqual(new URL(ed.stage).port, new URL(ed.origin).port);
    // what a film's fetch would send: the person's cookie, and the stage's origin
    assert.equal((await call('/api/edits', { method: 'POST', body, headers: { origin: ed.stage } })).status, 403);
    assert.equal((await call('/api/events', { headers: { origin: ed.stage } })).status, 403);
    assert.equal((await call('/api/edits', { method: 'POST', body, at: ed.stage, headers: { origin: ed.stage } })).status, 405);
    assert.equal((await call('/stage/stage.js', { at: ed.origin })).status, 404);
    assert.match((await call('/stage/')).headers['content-security-policy'], new RegExp(`frame-ancestors ${ed.origin}$`));
    // in one process a heavy film takes the panels round it down too
    for (const p of ['/', '/stage/']) assert.equal((await call(p)).headers['origin-agent-cluster'], '?1', p);
  });
  test('files outside public/ stay private', async () => {
    fs.symlinkSync(path.join(root, 'secret.txt'), path.join(root, 'public/link.txt'));
    for (const p of ['/public/../secret.txt', '/public/%2e%2e/secret.txt', '/public/..%2fsecret.txt', '/public/link.txt']) assert.equal((await call(p)).status, 404, p);
    assert.equal((await call('/public/a.txt')).text, '0123456789');
    assert.equal(inside(root, '../x'), null);
  });
  test('media can be read in ranges', async () => {
    const r = await call('/public/a.txt', { headers: { range: 'bytes=2-4' } });
    assert.deepEqual([r.status, r.text, r.headers['content-range']], [206, '234', 'bytes 2-4/10']);
    assert.equal((await call('/public/a.txt', { headers: { range: 'bytes=-3' } })).text, '789');
    assert.equal((await call('/public/a.txt', { headers: { range: 'bytes=50-' } })).status, 416);
  });
});

describe('edits', () => {
  test('an edit is made, kept and remembered after a restart', async () => {
    steps = [write('one\nTWO\nthree\n')];
    const id = await ask();
    const e = await until(id, 'ready');
    assert.deepEqual([e.files[0].path, e.files[0].added, e.files[0].removed], [FILM, 1, 1]);
    assert.equal((await post('edits/keep', { id })).status, 200);
    await ed.close();
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    assert.equal((await hello()).edits[0].status, 'kept');
  });
  test('edits run one at a time, in order, in one session', async () => {
    let open;
    steps = [() => new Promise((r) => (open = () => r(write('A\n')()))), write('B\n')];
    const a = await ask('first');
    const b = await ask('second');
    await until(a, 'working');
    assert.equal((await hello()).edits[1].status, 'queued');
    while (!open) await new Promise((r) => setTimeout(r, 5));
    open();
    await until(b, 'ready');
    assert.deepEqual(prompts.map((p) => p.sessionId), [null, 's1']);
  });
  test('stop ends the running edit and drops a waiting one', async () => {
    steps = [(o) => new Promise((r) => o.signal.addEventListener('abort', () => r({ ok: false, error: 'killed' })))];
    const a = await ask();
    const b = await ask();
    await until(a, 'working');
    while (!prompts.length) await new Promise((r) => setTimeout(r, 5));
    await post('edits/stop', { id: b });
    await post('edits/stop', { id: a });
    await until(a, 'stopped');
    await until(b, 'stopped');
    assert.equal(prompts.length, 1);
  });
  test('a broken build gets one repair, then fails and can be undone', async () => {
    steps = [write('BROKEN\n'), write('BROKEN again\n')];
    const id = await ask();
    const e = await until(id, 'failed');
    assert.match(prompts[1].prompt, /Unexpected BROKEN/);
    assert.equal(prompts.length, 2);
    assert.match(e.error, /Unexpected BROKEN/);
    assert.equal((await post('edits/undo', { id })).status, 200);
    assert.equal(read(), 'one\ntwo\nthree\n');
  });
  test('a repair that works leaves the edit ready', async () => {
    steps = [write('BROKEN\n'), write('fixed\n')];
    assert.equal((await until(await ask(), 'ready')).error, null);
  });
  test('a finished edit says what was checked, and has nothing to compare without a reference', async () => {
    steps.push(write('one\nplay("pop.wav")\nthree\n'));
    const id = await ask();
    const e = await until(id, 'ready');
    assert.deepEqual(e.report, { built: true, types: { fresh: 0, old: 0 }, hear: ['The sounds and music it changed'], reference: false });
    const r = await post('edits/compare', { id });
    assert.equal(r.status, 400);
    assert.match(r.text, /no reference/);
  });
  test('type errors the film already had are not the edit’s fault', async () => {
    await ed.close();
    const old = `${FILM}(3,1): error TS1: old`;
    let extra = [];
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [old, ...extra] });
    steps = [write('x\n')];
    await until(await ask(), 'ready');
    steps = [() => ((extra = [`${FILM}(9,1): error TS2: new`]), write('y\n')())];
    const e = await until(await ask(), 'failed');
    assert.match(e.error, /TS2/);
    assert.doesNotMatch(e.error, /TS1/);
  });
  test('undo takes back this edit’s files only, and new files go', async () => {
    fs.writeFileSync(path.join(root, 'src/mine.ts'), 'before');
    steps = [
      () => {
        fs.writeFileSync(path.join(root, 'src/mine.ts'), 'the person typed this meanwhile');
        write('changed\n')();
        write('new', 'src/new.ts')();
        return { touched: [path.join(root, FILM), path.join(root, 'src/new.ts')] };
      },
    ];
    const id = await ask();
    assert.equal((await until(id, 'ready')).files.length, 2);
    await post('edits/undo', { id });
    assert.equal(read(), 'one\ntwo\nthree\n');
    assert.equal(fs.existsSync(path.join(root, 'src/new.ts')), false);
    assert.equal(read('src/mine.ts'), 'the person typed this meanwhile');
  });
  test('undo works round a later edit, and refuses on the same lines', async () => {
    fs.writeFileSync(path.join(root, FILM), '1\n2\n3\n4\n5\n6\n');
    steps = [write('1\nTWO\n3\n4\n5\n6\n'), write('0\n1\nTWO\n3\n4\nFIVE\n6\n'), write('0\n1\nTWO\n3\n4\nfive!\n6\n')];
    const ids = [];
    for (let i = 0; i < 3; i++) {
      ids.push(await ask());
      await until(ids[i], 'ready');
    }
    const r = await post('edits/undo', { id: ids[1] });
    assert.equal(r.status, 400);
    assert.match(r.text, /same lines/);
    assert.equal(read(), '0\n1\nTWO\n3\n4\nfive!\n6\n');
    assert.equal((await post('edits/undo', { id: ids[0] })).status, 200);
    assert.equal(read(), '0\n1\n2\n3\n4\nfive!\n6\n');
    for (const i of [2, 1]) assert.equal((await post('edits/undo', { id: ids[i] })).status, 200);
    assert.equal(read(), '1\n2\n3\n4\n5\n6\n');
  });
  test('closing the editor during an edit keeps what is needed to undo it', async () => {
    steps = [(o) => (write('half\n')(), new Promise((r) => o.signal.addEventListener('abort', () => setTimeout(() => r({ ok: false, error: 'killed', touched: [path.join(root, FILM)] }), 30))))];
    const id = await ask();
    while (read() !== 'half\n') await new Promise((r) => setTimeout(r, 5));
    await ed.close();
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    assert.equal((await hello()).edits[0].status, 'stopped');
    assert.equal((await post('edits/undo', { id })).status, 200);
    assert.equal(read(), 'one\ntwo\nthree\n');
  });
  test('an edit cut off by a crash can be undone too', async () => {
    await ed.close();
    const dir = path.join(root, '.launchxd/edits/e1/aside/src/films/main');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'Film.tsx'), read());
    fs.writeFileSync(path.join(root, '.launchxd/edits/e1/aside/src/films.ts'), read('src/films.ts'));
    fs.writeFileSync(path.join(root, '.launchxd/edits.jsonl'), JSON.stringify({ id: 'e1', request: 'x', status: 'working', files: [] }) + '\n');
    write('half\n')();
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    const [e] = (await hello()).edits;
    assert.deepEqual([e.status, e.files.map((f) => f.path)], ['stopped', [FILM]]);
    await post('edits/undo', { id: 'e1' });
    assert.equal(read(), 'one\ntwo\nthree\n');
  });
  test('words without a change are an answer; silence is a failure', async () => {
    steps = [() => ({ text: 'I need to know which card.' }), () => ({ text: '' })];
    const e = await until(await ask(), 'answered');
    assert.deepEqual([e.summary, e.error], ['I need to know which card.', null]);
    assert.equal((await until(await ask(), 'failed')).error, 'The agent changed nothing.');
  });
  test('a lost session is started again', async () => {
    steps = [write('A\n'), () => ({ ok: false, sessionId: null, error: 'No conversation found with session ID' }), write('B\n')];
    await until(await ask(), 'ready');
    await until(await ask(), 'ready');
    assert.deepEqual(prompts.map((p) => p.sessionId), [null, 's1', null]);
  });
});

describe('a chat as in a terminal', () => {
  const real = { ...agent };
  beforeEach(() => Object.assign(agent, { id: 'fake', full: true }));
  afterEach(() => {
    delete agent.id;
    delete agent.full;
    Object.assign(agent, real);
  });
  test('a slash command or skill goes as it is typed; a path does not count as one', async () => {
    steps = [write('A\n'), write('B\n')];
    await until(await ask('/my-skill find a font'), 'ready');
    await until(await ask('/Users/me/logo.png is the logo'), 'ready');
    assert.equal(prompts[0].prompt, '/my-skill find a font');
    assert.match(prompts[0].system, /LaunchXd film editor/);
    assert.match(prompts[1].prompt, /<request>/);
  });
  test('its question waits for an answer, and the answer reaches it', async () => {
    let got;
    const question = { question: 'Red or blue?', options: [{ label: 'Red' }, { label: 'Blue' }] };
    steps = [async (o) => ((got = await o.ask({ tool: 'AskUserQuestion', input: { questions: [question] } })), { text: 'Blue then.' })];
    const id = await ask();
    let e;
    for (let i = 0; i < 200 && !e?.ask; i++) e = await until(id, 'working');
    assert.equal((await post('edits/answer', { id, ask: e.ask.id, answers: {} })).status, 400);
    assert.equal((await post('edits/answer', { id, ask: 'other', answers: {} })).status, 400);
    await post('edits/answer', { id, ask: e.ask.id, answers: { 'Red or blue?': 'Blue' } });
    assert.equal((await until(id, 'answered')).summary, 'Blue then.');
    assert.deepEqual(got, { allow: true, answers: { 'Red or blue?': 'Blue' } });
  });
  const waiting = async (id) => {
    for (let i = 0; i < 200; i++) {
      const e = await until(id, 'working');
      if (e.ask) return e;
    }
    assert.fail('it never asked');
  };
  test('a plan that is accepted goes on without asking at each step, and the chat leaves Plan with it', async () => {
    const chosen = [];
    let options = { mode: 'plan' };
    Object.assign(agent, { choose: (next, how) => (chosen.push([next, how]), (options = { ...options, ...next })) });
    Object.defineProperty(agent, 'options', { get: () => options, configurable: true });
    const got = [];
    const plan = async (o) => (got.push(await o.ask({ tool: 'ExitPlanMode', input: { plan: '# Plan\nDo it' } })), {});
    try {
      for (const [body, back, mode] of [
        [{ allow: true }, { allow: true, mode: 'auto' }, 'auto'],
        [{ allow: true, mode: 'manual' }, { allow: true, mode: 'manual' }, 'manual'],
        [{ allow: true, mode: 'bypassPermissions' }, { allow: true, mode: 'auto' }, 'auto'],
        [{ allow: false, why: ' Use blue ' }, { allow: false, why: 'Use blue' }, 'plan'],
      ]) {
        options = { mode: 'plan' };
        steps = [plan];
        const id = await ask();
        const e = await waiting(id);
        await post('edits/answer', { id, ask: e.ask.id, ...body });
        assert.equal((await until(id, 'answered')).plan, '# Plan\nDo it');
        assert.deepEqual([got.at(-1), (await hello()).options.mode], [back, mode]);
      }
      assert.deepEqual(chosen[0], [{ mode: 'auto' }, { told: true }]);
      // typed, as in a terminal: the mode, and what is to be planned
      assert.match((await post('edits', { request: '/plan' })).text, /Plan mode/);
      await until(await ask('/plan make it calmer'), 'answered');
      assert.deepEqual([options.mode, prompts.at(-1).prompt.includes('make it calmer'), prompts.at(-1).prompt.includes('/plan')], ['plan', true, false]);
      // sent while another change runs: that one keeps its mode, and this one still gets its plan
      options = { mode: 'auto' };
      let go;
      const modes = [];
      steps = [async () => (await new Promise((r) => (go = r)), modes.push(options.mode), (options = { mode: 'manual' }), {}), () => (modes.push(options.mode), {})];
      const [first, second] = [await ask('one'), await ask('/plan two')];
      await until(first, 'working');
      go();
      assert.equal((await until(second, 'answered')).typed, '/plan two');
      assert.deepEqual(modes, ['auto', 'plan']);
    } finally {
      delete agent.options;
      delete agent.choose;
    }
  });
  test('Claude Code is told how to go on after a plan, what not to ask again, and why it was a no', async () => {
    const answer = async (tool, a, suggestions) => {
      let sent, asked;
      const raw = JSON.stringify({ type: 'control_request', request_id: 'r', request: { subtype: 'can_use_tool', tool_name: tool, input: {}, permission_suggestions: suggestions } });
      await claudeAnswers({ ask: async (x) => ((asked = x), a) })(raw, { write: (t) => (sent = JSON.parse(t).response.response) });
      return { sent, asked };
    };
    const modeOf = ({ sent }) => sent.updatedPermissions.find((u) => u.type === 'setMode');
    assert.deepEqual(modeOf(await answer('ExitPlanMode', { allow: true })), { type: 'setMode', mode: 'auto', destination: 'session' });
    const manual = await answer('ExitPlanMode', { allow: true, mode: 'manual' });
    assert.deepEqual(manual.sent.updatedPermissions, [{ type: 'setMode', mode: 'default', destination: 'session' }]);
    const rule = { type: 'addRules', behavior: 'allow', destination: 'localSettings', rules: [{ toolName: 'Bash', ruleContent: 'npm test *' }] };
    const edits = { type: 'setMode', mode: 'acceptEdits', destination: 'session' };
    const once = await answer('Bash', { allow: true }, [rule, edits]);
    assert.deepEqual([once.asked.always, once.sent.updatedPermissions], [{ edits: false, rules: ['Bash(npm test *)'] }, undefined]);
    assert.deepEqual((await answer('Bash', { allow: true, always: true }, [rule, edits])).sent.updatedPermissions, [rule]);
    assert.deepEqual((await answer('Write', { allow: true, always: true }, [edits])).sent.updatedPermissions, [edits]);
    // a suggestion that would let everything through is not offered
    assert.equal((await answer('Bash', { allow: true, always: true }, [{ ...edits, mode: 'bypassPermissions' }])).sent.updatedPermissions, undefined);
    const no = await answer('Bash', { allow: false, why: 'Use bun' });
    assert.deepEqual([no.sent.behavior, /Use bun/.test(no.sent.message)], ['deny', true]);
    assert.match((await answer('ExitPlanMode', { allow: false, why: '' })).sent.message, /Change nothing/);
  });
  test('a mode picked while it works counts at once, unless the agent knows of it already', async () => {
    const heard = [];
    let finish;
    const o = { home: temp(), adapters: [{ id: 'claude', name: 'C', run: async ({ live }) => ((live.mode = (m) => heard.push(m)), new Promise((r) => (finish = () => r({})))) }], pick: 'claude' };
    const a = await chooseAgent(o);
    const run = a.run({});
    a.choose({ mode: 'plan' });
    a.choose({ effort: 'high' });
    a.choose({ mode: 'auto' }, { told: true });
    finish();
    await run;
    a.choose({ mode: 'manual' });
    assert.deepEqual(heard, ['plan']);
  });
  test('the mode of a run: kept until it can be heard, held while a plan waits, and put back when it is refused', async () => {
    const [wrote, steps, live] = [[], [], {}];
    const to = { write: (t) => wrote.push(JSON.parse(t)) };
    const asked = () => wrote.map((w) => w.request.mode);
    let answer;
    const m = createModes({ cwd: root, start: 'auto', live, onStep: (s) => steps.push(s), ask: () => new Promise((r) => (answer = r)) });
    live.mode('plan'); // before it has started
    assert.deepEqual(asked(), []);
    m.line('{}', to);
    assert.deepEqual(asked(), ['plan']);
    // picked while a plan waits, and the plan is turned down: it counts after the answer
    const plan = m.ask({ tool: 'ExitPlanMode', input: {} });
    live.mode('acceptEdits');
    assert.deepEqual(asked(), ['plan']);
    answer({ allow: false, why: 'no' });
    await plan;
    m.answered();
    assert.deepEqual(asked(), ['plan', 'acceptEdits']);
    // accepted: the answer itself says the mode, so nothing more is sent
    const again = m.ask({ tool: 'ExitPlanMode', input: {} });
    answer({ allow: true, mode: 'manual' });
    await again;
    m.answered();
    assert.equal(wrote.length, 2);
    live.mode('auto');
    m.line(JSON.stringify({ type: 'control_response', response: { subtype: 'error', request_id: wrote.at(-1).request_id, error: 'gate' } }), to);
    assert.equal(steps.length, 1);
    live.mode('auto'); // it is known not to be in it, so it is asked for again
    assert.deepEqual(asked(), ['plan', 'acceptEdits', 'auto', 'auto']);
  });
  test('the film\'s code is changed unasked in Auto, asked about from the moment Ask first is picked, and nothing else slips in', async () => {
    const [live, asked] = [{}, []];
    const m = createModes({ cwd: root, start: 'auto', live, ask: async (r) => (asked.push(r.input.file_path), { allow: false }) });
    const outside = temp();
    fs.symlinkSync(outside, path.join(root, 'src/out'));
    const edit = async (file, tool = 'Write') => (await m.ask({ tool, input: { file_path: file } })).allow;
    assert.equal(await edit(path.join(root, FILM)), true);
    assert.equal(await edit(path.join(root, 'src/new/deep/a.ts')), true);
    for (const f of [path.join(root, 'secret.txt'), path.join(root, 'src/../secret.txt'), path.join(root, 'src/out/a.ts'), path.join(root, 'src-other/a.ts')]) assert.equal(await edit(f), false, f);
    assert.equal(await edit(path.join(root, FILM), 'Bash'), false);
    live.mode('manual');
    assert.equal(await edit(path.join(root, FILM)), false);
    // no rule allows them by name in a chat, as it would go on after the change; a film being made has one
    assert.ok(!claudeArgs({ options: { mode: 'auto' } }).slice(0, -3).some((a) => /^(Edit|Write)\(src/.test(a)));
    assert.ok(claudeArgs({ access: { write: ['src/**'] } }).includes('Edit(src/**)'));
  });
  test('what it says between its steps is shown while it works, and not what its helpers say', async () => {
    const said = [];
    const r = claudeReader({ cwd: '/f', onSay: (t) => said.push(t) });
    const say = (text, more) => r.line(JSON.stringify({ type: 'assistant', message: { model: 'claude', content: [{ type: 'text', text }] }, ...more }));
    say('Looking at the opening.');
    say('A helper', { parent_tool_use_id: 't' });
    assert.deepEqual(said, ['Looking at the opening.']);
    let go;
    steps = [async (o) => (o.onSay('Looking.'), await new Promise((done) => (go = done)), {})];
    const id = await ask();
    let e;
    for (let i = 0; i < 200 && !e?.said; i++) e = await until(id, 'working');
    assert.equal(e.said, 'Looking.');
    go();
    assert.equal((await until(id, 'answered')).said, undefined);
  });
  test('stopping an edit that waits for a yes is a no', async () => {
    let got = 'nothing yet';
    steps = [async (o) => ((got = await o.ask({ tool: 'Bash', input: { command: 'rm x' } })), {})];
    const id = await ask();
    for (let i = 0; i < 200 && !(await until(id, 'working')).ask; i++);
    await post('edits/stop', { id });
    await until(id, 'stopped');
    assert.equal(got, null);
  });
  test('a new conversation is told what was said before, and one that broke off goes on in a new one', async () => {
    steps = [write('A\n'), write('B\n'), () => ({ ok: false, lost: true, error: 'dropped' }), write('C\n'), write('D\n')];
    await until(await ask('Bigger'), 'ready');
    agent.holds = () => false; // another account or agent has no such conversation
    await until(await ask('Bluer'), 'ready');
    assert.doesNotMatch(prompts[0].prompt, /new conversation/);
    assert.match(prompts[1].prompt, /new conversation, but not a new film[\s\S]*"Bigger"[^\n]*done, not decided on yet\. You said: "Done\."/);
    agent.holds = () => true;
    await until(await ask('Slower'), 'ready');
    assert.doesNotMatch(prompts[2].prompt, /new conversation/);
    assert.equal(prompts[3].sessionId, null);
    assert.match(prompts[3].prompt, /Slower[\s\S]*"Bigger"[\s\S]*"Bluer"[\s\S]*the connection broke/);
    // cleared by the person: nothing from before comes back, also after a restart
    await post('edits', { request: '/clear' });
    await ed.close();
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    await until(await ask('Redder'), 'ready');
    assert.equal(prompts[4].sessionId, null);
    assert.doesNotMatch(prompts[4].prompt, /new conversation|"Bigger"/);
    delete agent.holds;
  });
  test('lost connections are said, counted, and forgotten once it gets through', () => {
    const [seen, drops] = [[], []];
    const r = claudeReader({ cwd: '/f', onStep: (s) => seen.push(s), onDrop: (n) => drops.push(n) });
    const retry = (attempt, error_status = null) => r.line(JSON.stringify({ type: 'system', subtype: 'api_retry', attempt, max_retries: 10, error_status }));
    retry(1);
    retry(2);
    r.line(JSON.stringify({ type: 'assistant', message: { model: 'claude', content: [] } }));
    retry(1);
    retry(1, 529);
    assert.deepEqual(drops, [1, 2, 1]);
    assert.deepEqual([seen[1], seen[3]], ['The connection to Claude dropped. Trying again (2 of 10)', 'Claude is busy. Trying again (1 of 10)']);
  });
  test('the conversation outlives the editor and an undo, until it is cleared', async () => {
    steps = [write('A\n'), write('B\n'), write('C\n')];
    const first = await ask('Bigger');
    await until(first, 'ready');
    await post('edits/undo', { id: first });
    await until(await ask(), 'ready');
    assert.equal(prompts[1].sessionId, 's1');
    assert.match(prompts[1].prompt, /took back: "Bigger"/);
    await ed.close();
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    await until(await ask(), 'ready');
    assert.deepEqual([prompts[2].sessionId, prompts[2].saved], ['s1', 'fake']);
    assert.match(JSON.parse((await post('edits', { request: '/clear' })).text).said, /New conversation/);
    await until(await ask(), 'failed', 'answered');
    assert.equal(prompts[3].sessionId, null);
  });
  test('model, effort and mode are kept, checked and passed on', async () => {
    const seen = [];
    const o = { home: temp(), adapters: [{ id: 'claude', name: 'C', run: async (x) => (seen.push(x.options), {}) }], pick: 'claude' };
    (await chooseAgent(o)).choose({ model: 'sonnet', mode: 'plan' });
    const again = await chooseAgent({ ...o, pick: undefined });
    await again.run({});
    assert.deepEqual(seen, [{ model: 'sonnet', effort: 'default', mode: 'plan', chrome: 'off' }]);
    for (const bad of [{ model: '--dangerously-skip-permissions' }, { mode: 'bypassPermissions' }, { effort: 'x' }, { chrome: 'yes' }]) assert.throws(() => again.choose(bad));
    const args = claudeArgs({ options: again.options });
    assert.deepEqual([args[args.indexOf('--model') + 1], args[args.indexOf('--permission-mode') + 1]], ['sonnet', 'plan']);
    assert.ok(!args.some((a) => a.startsWith('Edit(src')), 'planning may not edit');
    // their Chrome only when they turned it on, and never where nobody is there to see it
    const on = { system: 'S', options: { chrome: 'on' } };
    assert.deepEqual([claudeArgs({ system: 'S' }), claudeArgs(on), claudeArgs({ ...on, access: {} }), claudeArgs({ ...on, tools: false })].map((a) => a.includes('--chrome')), [false, true, false, false]);
    assert.match(claudeArgs(on).join(' '), /S The person turned on Chrome[\s\S]*Never send/);
  });
  test('Claude Code’s questions get its own kind of answer, and nobody there is a no', async () => {
    const sent = [];
    const input = { write: (t) => sent.push(JSON.parse(t).response.response), end: () => sent.push('end') };
    const raw = JSON.stringify({ type: 'control_request', request_id: 'r', request: { subtype: 'can_use_tool', tool_name: 'Bash', input: { command: 'ls' } } });
    await claudeAnswers({ ask: async () => ({ allow: true }) })(raw, input);
    await claudeAnswers({})(raw, input);
    await claudeAnswers({})('{"type":"result"}', input);
    assert.deepEqual([sent[0], sent[1].behavior, sent[2]], [{ behavior: 'allow', updatedInput: { command: 'ls' } }, 'deny', 'end']);
  });
});

describe('exporting', () => {
  let ran;
  let render;
  const begin = async () => {
    await ed.close();
    ran = [];
    render = async (args) => fs.writeFileSync(path.join(root, args.at(-1)), 'video');
    fs.mkdirSync(path.join(root, 'out'));
    const run = async (cmd, args, o) => (ran.push([cmd, ...args]), { ok: true, out: '', ...(await render(args, o)) });
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [], exporting: { run, ffmpeg: async () => {} } });
  };
  const ended = async () => {
    for (let i = 0; i < 200; i++) {
      const { job } = (await hello()).export;
      if (job && job.status !== 'running') return job;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.fail('the export never ended');
  };
  test('renders the film and puts it where the person said, without replacing anything', async () => {
    await begin();
    const to = temp();
    fs.writeFileSync(path.join(to, 'Launch.mp4'), 'mine');
    assert.equal((await post('export/start', { film: 'main', folder: to, name: 'Launch.mp4' })).status, 200);
    const job = await ended();
    assert.deepEqual([job.status, job.file], ['done', path.join(to, 'Launch-2.mp4')]);
    assert.equal(fs.readFileSync(path.join(to, 'Launch.mp4'), 'utf8'), 'mine');
    assert.equal(fs.readFileSync(job.file, 'utf8'), 'video');
    assert.match(ran[0][1], /master\.mjs$/);
    assert.ok(fs.existsSync(ran[0][1]));
    assert.deepEqual(ran[0].slice(2, 4), ['--film', 'main']);
    assert.deepEqual(fs.readdirSync(path.join(root, 'out')), []);
    assert.equal((await hello()).export.folder, to); // asked again next time, starting from here
  });
  test('edits wait for it, and a second one is refused', async () => {
    await begin();
    let finish;
    render = () => new Promise((r) => (finish = () => r({ ok: false, out: 'Out of memory' })));
    const b = { film: 'main', folder: temp(), name: 'x' };
    await post('export/start', b);
    assert.match((await post('export/start', b)).text, /being exported/);
    steps = [write('changed')];
    const id = await ask();
    assert.equal((await hello()).edits.find((e) => e.id === id).status, 'queued');
    assert.equal(prompts.length, 0);
    finish();
    assert.deepEqual([(await ended()).error], ['Out of memory']);
    await until(id, 'ready');
  });
  test('says what is wrong before it renders', async () => {
    await begin();
    const good = { film: 'main', folder: temp(), name: 'x' };
    for (const [b, re] of [[{ folder: '' }, /which folder/], [{ folder: 'Movies' }, /whole path/], [{ folder: path.join(root, 'none') }, /no folder/], [{ name: '../x' }, /cannot be used/], [{ name: ' .mp4' }, /a name/], [{ film: '--props' }, /not here/]]) {
      const r = await post('export/start', { ...good, ...b });
      assert.equal(r.status, 400);
      assert.match(r.text, re);
    }
    assert.equal(ran.length, 0);
  });
  test('asked for in the chat, it is an export and not an edit', async () => {
    await begin();
    assert.deepEqual(JSON.parse((await post('edits', { request: 'Render the video to ~/Desktop as launch', film: 'main', frame: 0, fps: 30, selection: null })).text), { export: { folder: '~/Desktop', name: 'launch' } });
    assert.equal(prompts.length, 0);
    const none = { folder: null, name: null };
    for (const t of ['export', 'Export the video', 'render it', 'please render the final film.', 'Can you export my video?', 'save the video please']) assert.deepEqual(exportRequest(t), none, t);
    assert.deepEqual(exportRequest('export to my desktop'), { folder: '~/Desktop', name: null });
    assert.deepEqual(exportRequest('save it in "/tmp/My films" as "Big day"'), { folder: '/tmp/My films', name: 'Big day' });
    for (const t of ['render the logo bigger', 'export button should glow', 'make the video slower', 'render it in slow motion', 'save the last scene for the logo', 'render the film in black and white']) assert.equal(exportRequest(t), null, t);
  });
  test('is as large, smooth and close as was chosen, and the choice is kept', async () => {
    await begin();
    const usual = { size: 'film', fps: '60', quality: 'high', blur: true, speed: 'auto' };
    assert.deepEqual((await hello()).export.choices, usual);
    const b = { film: 'main', folder: temp(), name: 'x', short: 1080 };
    await post('export/start', { ...b, size: '4k', fps: 'film', quality: 'best', blur: false });
    await ended();
    assert.deepEqual(ran[0].slice(4, -2), ['--quality', 'best', '--scale', '2', '--own-fps', '--fast', '--progress']);
    assert.deepEqual((await hello()).export.choices, { size: '4k', fps: 'film', quality: 'best', blur: false, speed: 'auto' });
    // what is not said is as it was the last time, and nothing but a known choice reaches the command
    await post('export/start', { ...b, fps: '60', quality: '--props=x' });
    await ended();
    assert.deepEqual(ran[1].slice(4, -2), ['--quality', 'high', '--scale', '2', '--fast', '--progress']);
    // a film is never made smaller, or scaled by a size that is not one
    for (const short of [2160, 4000, 0, NaN, undefined]) assert.deepEqual(choiceFlags({ ...usual, size: '4k' }, short), ['--quality', 'high'], String(short));
    assert.deepEqual(readChoices(null), usual);
  });
  test('at 120 fps only when it is asked for, and then kept', async () => {
    assert.deepEqual(choiceFlags(readChoices({}), 1080), ['--quality', 'high']);
    await begin();
    await post('export/start', { film: 'main', folder: temp(), name: 'x', short: 1080, fps: '120' });
    await ended();
    assert.deepEqual(ran[0].slice(4, -2), ['--quality', 'high', '--fps', '120', '--progress']);
    assert.equal((await hello()).export.choices.fps, '120');
  });
  test('as fast as was chosen, and the speed is kept', async () => {
    await begin();
    const b = { film: 'main', folder: temp(), name: 'x' };
    await post('export/start', { ...b, speed: 'cool' });
    await ended();
    assert.deepEqual(ran[0].slice(4, -2), ['--quality', 'high', '--speed', 'cool', '--progress']);
    assert.equal((await hello()).export.choices.speed, 'cool');
    await post('export/start', b);
    await ended();
    assert.deepEqual(ran[1].slice(4, -2), ['--quality', 'high', '--speed', 'cool', '--progress']);
    await post('export/start', { ...b, speed: '--props=x' });
    await ended();
    assert.deepEqual(ran[2].slice(4, -2), ['--quality', 'high', '--progress']);
    assert.equal((await hello()).export.choices.speed, 'auto');
  });
  test('tells how far it is, and a late or broken line changes nothing', async () => {
    await begin();
    let say;
    let finish;
    render = (args, { line }) => new Promise((r) => ((say = line), (finish = () => (fs.writeFileSync(path.join(root, args.at(-1)), 'video'), r()))));
    const job = async () => (await hello()).export.job;
    await post('export/start', { film: 'main', folder: temp(), name: 'x' });
    assert.equal((await job()).progress, null);
    while (!say) await new Promise((r) => setTimeout(r, 5));
    const now = { step: 'draw', percent: 42, left: 200, rough: true };
    assert.equal(say(`@progress ${JSON.stringify(now)}`), true);
    assert.deepEqual((await job()).progress, now);
    for (const bad of ['{"step":"dr', 'null', ...[{ step: 'dance' }, { percent: 101 }, { percent: '50' }, { left: -1 }, { left: undefined }].map((b) => JSON.stringify({ ...now, ...b }))]) assert.equal(say(`@progress ${bad}`), true, bad);
    assert.deepEqual((await job()).progress, now);
    assert.equal(say('Rendered 3 frames'), false);
    finish();
    await ended();
    const first = say;
    say = null;
    first('@progress {"step":"join","percent":99,"left":1,"rough":false}');
    assert.deepEqual([(await job()).status, (await job()).progress], ['done', now]);
    // nor does it change the export after it
    await post('export/start', { film: 'main', folder: temp(), name: 'y' });
    while (!say) await new Promise((r) => setTimeout(r, 5));
    first('@progress {"step":"join","percent":99,"left":1,"rough":false}');
    assert.equal((await job()).progress, null);
    // or one that is being stopped
    await post('export/stop');
    say(`@progress ${JSON.stringify(now)}`);
    assert.equal((await job()).progress, null);
    finish();
    assert.equal((await ended()).status, 'stopped');
  });
  test('when it fails, the reason is not hidden by the progress', async () => {
    await begin();
    const script = `console.error('Out of memory'); for (let i = 0; i < 20; i++) console.log('@progress ' + JSON.stringify({ step: 'draw', percent: i, left: null, rough: false })); process.exitCode = 1`;
    render = (args, o) => runner(null, root)(process.execPath, ['-e', script], o);
    await post('export/start', { film: 'main', folder: temp(), name: 'x' });
    const job = await ended();
    assert.deepEqual([job.status, job.error, job.progress.percent], ['failed', 'Out of memory', 19]);
  });
  test('knows what each speed is here, if the master can say', async () => {
    const d = temp();
    const master = (name, text) => (fs.writeFileSync(path.join(d, name), text), path.join(d, name));
    assert.deepEqual(await speedsOf(master('a b.mjs', 'export const browsersFor = (speed, { scale }) => ({ auto: 2, fastest: 4, cool: 1 })[speed] * scale;')), { auto: 2, fastest: 4, cool: 1 });
    for (const m of [undefined, path.join(d, 'none.mjs'), master('old.mjs', ''), master('odd.mjs', 'export const browsersFor = () => NaN;')]) assert.equal(await speedsOf(m), null, m);
    await begin();
    assert.ok('speeds' in (await hello()).export);
  });
  test('the choices can be said in the chat', () => {
    const none = { folder: null, name: null };
    assert.deepEqual(exportRequest('Export in 4K'), { ...none, size: '4k' });
    assert.deepEqual(exportRequest('export the video in 4k at 30 fps to ~/Desktop as launch'), { folder: '~/Desktop', name: 'launch', size: '4k', fps: 'film' });
    assert.deepEqual(exportRequest('Render it at 60fps in the best quality, please'), { ...none, fps: '60', quality: 'best' });
    assert.deepEqual(exportRequest('export the video at 120 fps'), { ...none, fps: '120' });
    assert.deepEqual(exportRequest('export the video without motion blur.'), { ...none, blur: false });
    for (const t of ['make the title 4k', 'show the logo in 4k', 'render the logo without blur']) assert.equal(exportRequest(t), null, t);
  });
  const outsOf = (args) => args.flatMap((a, i) => (a === '--out' ? [args[i + 1]] : a === '--also' ? [args[i + 1].replace(/^\d+x\d+:/, '')] : []));
  const makeAll = async (args) => outsOf(args).forEach((f) => fs.writeFileSync(path.join(root, f), 'video'));
  const wide = { film: 'main', name: 'x', width: 1920, height: 1080 };
  test('several shapes: the film is drawn once for itself and every backdrop, and each file says its shape', async () => {
    await begin();
    render = makeAll;
    const to = temp();
    fs.writeFileSync(path.join(to, 'x-9x16.mp4'), 'mine');
    assert.equal((await post('export/start', { ...wide, folder: to, size: '4k', shapes: ['9x16', '16x9', { id: '4x5' }, '9x16'] })).status, 200);
    const job = await ended();
    assert.equal(ran.length, 1);
    assert.deepEqual(ran[0].slice(4), ['--quality', 'high', '--scale', '2', '--also', '1080x1920:out/.export-main-9x16.mp4', '--also', '1080x1350:out/.export-main-4x5.mp4', '--progress', '--out', 'out/.export-main.mp4']);
    assert.deepEqual(job.files.map((f) => [f.shape, f.status, path.basename(f.file)]), [['16x9', 'done', 'x-16x9.mp4'], ['9x16', 'done', 'x-9x16-2.mp4'], ['4x5', 'done', 'x-4x5.mp4']]);
    assert.equal(fs.readFileSync(path.join(to, 'x-9x16.mp4'), 'utf8'), 'mine');
    assert.deepEqual(fs.readdirSync(path.join(root, 'out')), []);
    assert.deepEqual((await hello()).export.shapes.last, ['film', '9x16', '4x5']);
    // without its own shape, only the others are made
    await post('export/start', { ...wide, folder: temp(), shapes: ['1x1'] });
    assert.deepEqual((await ended()).files.map((f) => path.basename(f.file)), ['x-1x1.mp4']);
    assert.ok(!ran[1].includes('--out'));
  });
  test('only a video of the person’s own can fill a shape: each is drawn by itself, and its crop is kept', async () => {
    await begin();
    render = makeAll;
    const fill = { ...wide, folder: temp(), shapes: ['film', { id: '9x16', how: 'fill', focus: 0.25 }, { id: '1x1', how: 'backdrop' }] };
    assert.match((await post('export/start', fill)).text, /Only a video of your own/);
    const cut = path.join(root, 'src', 'films', 'main', 'cut.ts');
    fs.mkdirSync(path.dirname(cut), { recursive: true });
    fs.writeFileSync(cut, '');
    try {
      await post('export/start', fill);
      assert.equal((await ended()).status, 'done');
      assert.equal(ran.length, 2);
      assert.deepEqual(ran[1].slice(-7), ['--frame', '1080x1920', '--focus', '0.25', '--progress', '--out', 'out/.export-main-9x16.mp4']);
      assert.deepEqual((await hello()).export.shapes.fits['9x16'], { how: 'fill', focus: 0.25 });
      // asked for by name alone, as in the chat, it is as it was
      await post('export/start', { ...wide, folder: temp(), shapes: ['9x16'] });
      await ended();
      assert.equal(ran[2][ran[2].indexOf('--focus') + 1], '0.25');
      // one that fails leaves the others
      render = async (args) => (args.includes('--frame') ? { ok: false, out: 'Out of memory' } : makeAll(args));
      await post('export/start', fill);
      const job = await ended();
      assert.deepEqual([job.status, job.error, job.files.map((f) => f.status)], ['done', 'Out of memory', ['done', 'failed', 'done']]);
      // stopped halfway, what is finished stays and nothing more is drawn
      const before = ran.length;
      render = async (args) => (args.includes('--frame') ? void (await post('export/stop')) : makeAll(args));
      await post('export/start', { ...fill, shapes: [...fill.shapes, { id: '4x5', how: 'fill' }] });
      const half = await ended();
      assert.equal(half.status, 'stopped');
      assert.deepEqual(Object.fromEntries(half.files.map((f) => [f.id, f.status])), { film: 'done', '9x16': 'stopped', '1x1': 'done', '4x5': 'stopped' });
      assert.ok(fs.existsSync(half.file));
      assert.equal(ran.length, before + 2);
    } finally {
      fs.rmSync(cut, { force: true });
    }
  });
  test('refuses shapes it cannot make', async () => {
    await begin();
    const b = { ...wide, folder: temp() };
    for (const [bad, re] of [[{ shapes: [] }, /at least one/], [{ shapes: ['3x2'] }, /not known/], [{ shapes: ['--props'] }, /not known/], [{ shapes: ['1x1'], width: '9;x' }, /size of the film/], [{ shapes: [{ id: '1x1', how: 'stretch' }] }, /filled, or/]]) {
      const r = await post('export/start', { ...b, ...bad });
      assert.equal(r.status, 400);
      assert.match(r.text, re);
    }
    assert.equal(ran.length, 0);
  });
  test('one percent and one time for all renders, never going back', () => {
    const renders = [{ weight: 1 }, { weight: 1 }, { weight: 2 }];
    const at = (i, percent, left) => overall(renders, i, { step: 'draw', percent, left, rough: false }, 10);
    assert.deepEqual([at(0, 0, null), at(0, 100, 0), at(1, 0, 10), at(2, 100, 0)].map((p) => p.percent), [0, 25, 25, 100]);
    assert.deepEqual([at(0, 50, 10).left, at(0, 50, 10).rough, at(2, 50, 10).left, at(2, 50, 10).rough], [70, true, 10, false]);
  });
  test('shapes can be said in the chat, by name or by site', () => {
    const none = { folder: null, name: null };
    assert.deepEqual(exportRequest('export in 9:16 and 1:1'), { ...none, shapes: ['9x16', '1x1'] });
    assert.deepEqual(exportRequest('Export the video for YouTube and Instagram to ~/Desktop as launch'), { folder: '~/Desktop', name: 'launch', shapes: ['16x9', '9x16'] });
    assert.deepEqual(exportRequest('export it for Instagram feed, X and TikTok in 4K'), { ...none, size: '4k', shapes: ['16x9', '9x16', '4x5'] });
    assert.deepEqual(exportRequest('export the video in all shapes, please'), { ...none, shapes: ['16x9', '9x16', '1x1', '4x5'] });
    assert.deepEqual(exportRequest('export in the 4:5 aspect ratio'), { ...none, shapes: ['4x5'] });
    assert.deepEqual(exportRequest('export to ~/clips/reels as Launch'), { folder: '~/clips/reels', name: 'Launch' });
    for (const t of ['make the title square', 'render the logo in 1:1', 'render the logo bigger for instagram', 'export the video for my boss', 'render it in square brackets']) assert.equal(exportRequest(t), null, t);
  });
  test('names and folders', () => {
    const d = temp();
    assert.equal(readName(' My film.MP4 '), 'My film');
    assert.equal(readFolder(`${d}/`), d);
    fs.writeFileSync(path.join(d, 'a'), '1');
    assert.equal(place(path.join(d, 'a'), d, 'v'), path.join(d, 'v.mp4'));
  });
});

describe('taste', () => {
  const answer = (rules) => () => ({ text: '```json\n' + JSON.stringify({ rules }) + '\n```' });
  test('three decisions bring suggestions; only approved ones reach the agent', async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) {
      steps = [write(`v${i}\n`), ...(i === 2 ? [answer([{ text: 'Prefers slower entrances', because: [ids[0], 'made-up'] }, { text: 'Avoids blue' }])] : [])];
      ids.push(await ask());
      await until(ids[i], 'ready');
      await post('edits/keep', { id: ids[i] });
    }
    let t;
    do t = (await hello()).taste;
    while (!t.suggestions.length);
    assert.equal(prompts.at(-1).tools, false);
    assert.deepEqual(t.suggestions[0].because, [ids[0]]);
    steps = [write('w\n')];
    await until(await ask(), 'ready');
    assert.doesNotMatch(prompts.at(-1).prompt, /slower entrances/);
    await post('taste/approve', { id: t.suggestions[0].id, text: 'Slower entrances', scope: 'all' });
    await post('taste/dismiss', { id: t.suggestions[1].id });
    steps = [write('z\n')];
    await until(await ask(), 'ready');
    assert.match(prompts.at(-1).prompt, /- Slower entrances/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'taste.json'))).rules.length, 1);
    steps = [answer([{ text: 'avoids blue' }])];
    assert.equal(JSON.parse((await post('taste/suggest')).text).found, 0);
  });
  test('this film’s rules come before general ones, and a rule can move', () => {
    const t = createTaste(root, home);
    t.add('Calm', 'all');
    t.add('Loud', 'film');
    assert.deepEqual(t.rules().map((r) => r.text), ['Loud', 'Calm']);
    const p = editPrompt({ request: 'x', film: 'main', frame: 0, fps: 30, selection: null, taste: t.rules() });
    assert.ok(p.indexOf('(this film) Loud') > 0 && p.indexOf('(this film) Loud') < p.indexOf('- Calm'));
    t.update(t.rules()[1].id, { scope: 'film' });
    assert.deepEqual(t.rules().map((r) => r.scope), ['film', 'film']);
  });
  test('a taste file that cannot be read is never overwritten', () => {
    fs.writeFileSync(path.join(home, 'taste.json'), '{oops');
    assert.throws(() => createTaste(root, home).add('Calm', 'all'), /not valid JSON/);
    assert.equal(fs.readFileSync(path.join(home, 'taste.json'), 'utf8'), '{oops');
  });
});

describe('library', () => {
  test('a chosen piece reaches the agent; an unknown one is refused', async () => {
    await ed.close();
    const catalog = path.join(root, 'src/kit/library/catalog');
    fs.mkdirSync(catalog, { recursive: true });
    fs.writeFileSync(path.join(catalog, 'ui.ts'), "export const UI: LibraryEntry[] = [\n  { name: 'Pointer', summary: 'arcs', use: 'a press', reel: { film: 'library-ui', from: 3, to: 9 } },\n];\n");
    // an agent can write this file: it must stay data
    fs.writeFileSync(path.join(catalog, 'type.ts'), "export const TYPE: LibraryEntry[] = [\n  { name: process.getBuiltinModule('fs').writeFileSync('" + path.join(root, 'ran').replaceAll('\\', '/') + "', 'x') },\n];\n");
    ed = await startEditor({ root, tools: toolsFor(root), agent, home, check: async () => [] });
    const h = await hello();
    assert.deepEqual([h.pieces[0].film, h.pieces[0].from, h.pieces[0].source], ['library-ui', 3, 'src/kit/library/ui/Pointer.tsx']);
    assert.equal(h.pieces.length, 1);
    assert.equal(fs.existsSync(path.join(root, 'ran')), false);
    assert.equal(h.skills.length, 9);
    const send = (piece) => post('edits', { request: '', piece, film: 'main', frame: 0, fps: 30 });
    assert.equal((await send('Nope')).status, 400);
    steps = [write('x\n')];
    const e = await until(JSON.parse((await send('Pointer')).text).id, 'ready');
    assert.equal(e.request, 'Use Pointer here');
    assert.match(prompts[0].prompt, /Pointer \(src\/kit\/library\/ui\/Pointer\.tsx\)/);
  });
});

describe('other programs', () => {
  test('stopping one stops what it started', { skip: process.platform === 'win32' }, async () => {
    const pid = path.join(root, 'pid');
    const ctl = new AbortController();
    const run = runner(ctl.signal, root)(process.execPath, ['-e', `const c = require('child_process').spawn('sleep', ['60']); require('fs').writeFileSync(${JSON.stringify(pid)}, String(c.pid)); setInterval(() => {}, 1e3)`]);
    while (!fs.existsSync(pid) || !fs.readFileSync(pid, 'utf8')) await new Promise((r) => setTimeout(r, 10));
    ctl.abort();
    assert.equal((await run).ok, false);
    await new Promise((r) => setTimeout(r, 50));
    assert.throws(() => process.kill(Number(fs.readFileSync(pid, 'utf8')), 0), /ESRCH/);
  });
  test('when the editor ends at once, a tidy program is asked to end and can end its own', { skip: process.platform === 'win32' }, async () => {
    const dir = temp();
    const at = (n) => JSON.stringify(path.join(dir, n));
    const child = `process.on('SIGTERM', () => { require('fs').writeFileSync(${at('ended')}, ''); process.exit(); }); require('fs').writeFileSync(${at('begun')}, ''); setInterval(() => {}, 1e3)`;
    const editor = `import fs from 'node:fs'; const { runner } = await import(${JSON.stringify(new URL('../editor/proc.mjs', import.meta.url).href)}); runner(null, '.')(process.execPath, ['-e', ${JSON.stringify(child)}], { tidy: true }); setInterval(() => fs.existsSync(${at('begun')}) && process.exit(1), 10);`;
    spawnSync(process.execPath, ['--input-type=module', '-e', editor], { cwd: dir, timeout: 20_000 });
    for (let i = 0; i < 200 && !fs.existsSync(path.join(dir, 'ended')); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(fs.existsSync(path.join(dir, 'ended')));
  });
  test('each whole line is handed over, and a taken one is not in what was printed', async () => {
    const lines = [];
    const line = (l) => (lines.push(l), l.startsWith('@'));
    // in pieces, with time between them, so that they come as pieces
    const script = `const parts = ['one\\n@ta', 'ken\\r\\ntw', 'o\\r\\n@la', 'st']; const next = () => { if (parts.length) { process.stdout.write(parts.shift()); setTimeout(next, 60); } }; next();`;
    const run = (o) => runner(null, root)(process.execPath, ['-e', script], o);
    const r = await run({ line });
    assert.deepEqual(lines, ['one', '@taken', 'two', '@last']);
    assert.deepEqual([r.ok, r.all], [true, 'one\ntwo\r\n']);
    assert.equal((await run()).all, 'one\n@taken\r\ntwo\r\n@last');
  });
  test('on Windows, Claude Code starts without a shell', () => {
    const dir = path.join(root, 'npm');
    const pkg = path.join(dir, 'node_modules/@anthropic-ai/claude-code');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(dir, 'claude.cmd'), '');
    fs.writeFileSync(path.join(pkg, 'package.json'), JSON.stringify({ bin: { claude: 'cli.js' } }));
    assert.deepEqual(claudeCommand({ Path: `C:\\none;${dir}` }, true), [process.execPath, path.join(pkg, 'cli.js')]);
    fs.writeFileSync(path.join(dir, 'claude.exe'), '');
    assert.deepEqual(claudeCommand({ Path: dir }, true), [path.join(dir, 'claude.exe')]);
  });
});

describe('small parts', () => {
  test('signing in is for the account the editor uses', () => {
    assert.equal(loginCommand({}, false), 'claude auth login');
    assert.equal(loginCommand({ CLAUDE_CONFIG_DIR: "/Users/a/it's work" }, false), "CLAUDE_CONFIG_DIR='/Users/a/it'\\''s work' claude auth login");
    assert.equal(loginCommand({ CLAUDE_CONFIG_DIR: 'C:\\work' }, true), "$env:CLAUDE_CONFIG_DIR='C:\\work'; claude auth login");
  });
  test('film source is read as data, never run', () => {
    const T = { cuts: [10, 20], end: 90 };
    const names = (n) => ({ T })[n];
    assert.deepEqual(plain('[{ at: T.cuts[0] - 2, len: 14 }, ...T.cuts.map((c) => c * 2), Math.round(T.end / 7)] // joins', names), [{ at: 8, len: 14 }, 20, 40, 13]);
    for (const x of ['process.exit(1)', "[].map.constructor('return 1')()", "''.constructor", '({}).__proto__', "import('fs')", '`${1}`', '(() => 1).constructor', "[1].map([].constructor.constructor('return process'))", 'a = 1', 'new Date()']) {
      let v;
      try {
        v = plain(x);
      } catch {
        continue;
      }
      assert.equal(v, undefined, x);
    }
    assert.throws(() => plain('['.repeat(5000)), /deep|end/);
    const kit = new URL('../../skills/launchxd/kit/scripts/plain.mjs', import.meta.url);
    assert.equal(fs.readFileSync(kit, 'utf8'), fs.readFileSync(new URL('../editor/plain.mjs', import.meta.url), 'utf8'));
  });
  test('the prompt names the element and its source', () => {
    const chain = [{ name: 'span', file: 'src/kit/type.tsx', line: 178 }, { name: 'Words', file: FILM, line: 282 }];
    const p = editPrompt({ request: 'Say less', film: 'main', frame: 75, fps: 30, taste: [], selection: { kind: 'element', filmBox: { x: 1, y: 2, w: 3, h: 4 }, text: 'Too much', chain } });
    assert.match(p, /frame 75 \(2\.50 s/);
    assert.match(p, /Words at src\/films\/main\/Film\.tsx:282/);
  });
  test('Claude Code has its tools as in a terminal, under its safety check; words only has none', () => {
    const args = claudeArgs({ sessionId: 's' });
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'auto');
    assert.ok(!args.some((a) => /^--(restricted|tools|strict-mcp-config)$|bypass|dangerous/.test(a)));
    assert.ok(args.slice(args.indexOf('--disallowedTools')).includes('Edit(scripts/**)'));
    const shut = claudeArgs({ tools: false });
    assert.ok(shut.includes('--restricted') && shut[shut.indexOf('--tools') + 1] === '');
  });
  test('only an agent with a terminal is told it has one', () => {
    const e = { request: 'x', film: 'main', frame: 0, fps: 30, taste: [] };
    assert.match(editPrompt({ ...e, full: true }), /run commands/);
    assert.match(editPrompt(e), /You cannot run commands/);
  });
  test('Claude Code’s stream is read', () => {
    const seen = [];
    const r = claudeReader({ cwd: '/f', onStep: (s) => seen.push(s) });
    r.line('not json');
    r.line(JSON.stringify({ type: 'assistant', session_id: 'a', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/f/src/b.ts' } }, { type: 'tool_use', name: 'Edit', input: { file_path: 'src/a.ts' } }] } }));
    r.line(JSON.stringify({ type: 'result', subtype: 'success', result: 'Slower now.' }));
    assert.deepEqual([r.out.ok, r.out.text, r.out.sessionId, [...r.out.touched], seen], [true, 'Slower now.', 'a', [path.resolve('/f', 'src/a.ts')], ['Reading b.ts', 'Editing a.ts']]);
  });
  test('changed lines are counted', () => {
    assert.deepEqual(countLines(Buffer.from('a\nb\nc\n'), Buffer.from('a\nx\ny\nc\n')), { added: 2, removed: 1 });
    assert.deepEqual(countLines(null, Buffer.from('a\n')), { added: 1, removed: 0 });
  });
  test('the film is found from inside it', () => {
    assert.equal(findProject(undefined, path.join(root, 'src/films')), root);
    assert.throws(() => findProject('nowhere', root), ProjectError);
  });
});
