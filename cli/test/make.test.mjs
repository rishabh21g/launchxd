// Making a film from the start screen, with a fake bundle, a fake agent and no network. The bundle's Python scripts are
// stood in for by JavaScript under the same names, run with Node.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, afterEach, beforeEach, describe, test } from 'node:test';
import { needFfmpeg } from '../editor/ffmpeg.mjs';
import { readBrief } from '../editor/make.mjs';
import { loadSkills, missingAgents } from '../editor/library.mjs';
import { ensureAgents, whereTo } from '../editor/main.mjs';
import { startEditor } from '../editor/server.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};
// the agents on the computer the tests run on are not part of them
process.env.HOME = process.env.USERPROFILE = temp();
const FILM = 'src/films/main/Film.tsx';

let cwd;
let ed;
let runs;
let steps;
let looks;
// the web, as these tests see it: x.com turns a browser of its own away, gone.example is not there
const web = {
  open: async (url) => {
    looks.push(url);
    if (url.includes('x.com')) return { refused: true };
    if (url.includes('gone')) throw new Error('The page is not there (it answered 404).');
    return { title: 'Acme', text: 'Rockets for everyone', images: [], screens: [] };
  },
  chrome: async (o) => {
    looks.push(`chrome ${o.url}`);
    return { title: 'Ada on X', text: 'Ada Example, builds rockets', screens: [], pictures: [] };
  },
};
const agent = {
  name: 'Fake',
  async run(o) {
    runs.push(o);
    o.onSession?.('s1');
    const r = await steps.shift()?.(o);
    return { ok: true, text: 'It shows the product.', sessionId: 's1', touched: [], error: null, ...r };
  },
};
const film = (text = 'the film') => (o) => put(path.join(o.cwd, FILM), text);
const tools = {
  resolve: () => null,
  tsc: null,
  esbuild: { context: async () => ({ rebuild: async () => ({ outputFiles: [{ path: '/x/stage.js', contents: Buffer.from('ok') }] }), dispose: async () => {} }) },
};
const begin = async (o = {}) => (ed = await startEditor({ cwd, agent, home: path.join(cwd, 'home'), load: () => tools, check: async () => [], make: { install: async () => ({ ok: true }), load: () => tools, ffmpeg: async () => {}, python: async () => process.execPath, pages: web }, ...o }));

beforeEach(async () => {
  cwd = temp();
  runs = [];
  steps = [];
  looks = [];
  const kit = path.join(cwd, 'skills/launchxd');
  put(path.join(kit, 'SKILL.md'), '');
  put(path.join(kit, 'references/library.md'), '');
  put(
    path.join(kit, 'kit/scripts/new-film.mjs'),
    `import fs from 'node:fs'; import path from 'node:path'; const d = process.argv[2];
     fs.mkdirSync(path.join(d, 'src/films/main'), { recursive: true }); fs.mkdirSync(path.join(d, 'scripts')); fs.writeFileSync(path.join(d, 'package.json'), '{}');
     fs.writeFileSync(path.join(d, 'src/films.ts'), '  main: { component: Film, duration, fps: 30 },'); fs.writeFileSync(path.join(d, '${FILM}'), 'Replace me');`,
  );
  put(path.join(kit, 'kit/scripts/safe.mjs'), '');
  put(path.join(kit, 'kit/starter/Video.tsx'), '');
  put(path.join(kit, 'kit/src/kit/look.ts'), '');
  put(path.join(kit, 'kit/src/kit/layers.tsx'), '');
  put(path.join(kit, 'kit/starter/layers.ts'), '');
  for (const f of ['model.tsx', 'score.ts', 'thumb.ts']) put(path.join(kit, 'kit/src/kit', f), '');
  put(path.join(kit, 'kit/src/kit/thumb-parts.tsx'), '');
  for (const f of ['scripts/posts.mjs', 'scripts/posts.tsx', 'scripts/pdf.mjs', 'scripts/stills.mjs', 'src/kit/post.ts']) put(path.join(kit, 'kit', f), '');
  put(path.join(kit, 'kit/scripts/thumbs.mjs'), '');
  const s = path.join(cwd, 'skills/launchxd-inspire');
  put(path.join(s, 'SKILL.md'), '');
  for (const a of ['assets', 'studio', 'talking-head', 'color', 'thumbnail', 'posts']) put(path.join(cwd, `skills/launchxd-${a}/SKILL.md`), '');
  put(path.join(s, 'scripts/grab.py'), "const fs = require('fs'); if (process.argv[2].includes('locked')) { console.log('needs a login'); process.exit(1); } fs.mkdirSync('refs/x-1', { recursive: true }); fs.writeFileSync('refs/x-1/source.json', JSON.stringify(process.argv.slice(2)));");
  put(path.join(s, 'scripts/dna.py'), "const fs = require('fs'); fs.mkdirSync(process.argv[4], { recursive: true }); fs.writeFileSync(process.argv[4] + '/dna.json', '{}');");
  put(path.join(s, 'scripts/style.py'), "require('fs').writeFileSync('STYLE.md', process.argv.slice(2).join(' '));");
  await begin();
});
afterEach(() => ed.close());

const send = (p, body, headers = {}) => fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) });
const ok = async (p, body, headers) => {
  const r = await send(p, body, headers);
  const data = await r.json();
  assert.equal(r.status, 200, data.error);
  return data;
};
const no = async (re, p, body, headers) => {
  const r = await send(p, body, headers);
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, re);
};
const raw = { 'content-type': 'application/octet-stream' };
const hello = async () => {
  const ctl = new AbortController();
  const r = await fetch(`${ed.origin}/api/events`, { headers: { cookie: ed.cookie }, signal: ctl.signal });
  let s = '';
  for await (const d of r.body.pipeThrough(new TextDecoderStream())) if ((s += d).includes('\n\n')) break;
  ctl.abort();
  return JSON.parse(/data: (.*)\n\n/.exec(s)[1]);
};
const until = async (fn) => {
  for (let i = 0; i < 300; i++) {
    const h = await hello();
    if (fn(h)) return h;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`never happened: ${JSON.stringify((await hello()).make)}`);
};
const status = (s) => until((h) => h.make?.status === s);

describe('making a film', () => {
  test('from a brief, a link, a picture and a reference to a finished film', async () => {
    steps = [film()];
    const image = await ok('start/upload?name=../../My%20logo.png&kind=image', 'png', raw);
    await ok('start/create', { prompt: 'A film', product: 'www.acme.com/pricing', reference: 'x.com/a/status/1', shape: 'vertical', length: '15', images: [image.id] });
    const h = await status('done');
    const root = path.join(cwd, 'acme-film');
    assert.deepEqual([h.mode, h.root, h.film, h.make.summary], ['film', root, 'main', 'It shows the product.']);
    assert.match(fs.readFileSync(path.join(root, 'src/films.ts'), 'utf8'), /width: 1080, height: 1920/);
    assert.equal(fs.readFileSync(path.join(root, 'public/brand/My-logo.png'), 'utf8'), 'png');
    assert.match(fs.readFileSync(path.join(root, 'STYLE.md'), 'utf8'), /init study.x-1/);
    const { prompt, access } = runs[0];
    for (const re of [/public\/brand\/My-logo\.png/, /study\/x-1\/DNA\.md/, /about 15 seconds/, /acme\.com\/pricing/]) assert.match(prompt, re);
    assert.match(fs.readFileSync(path.join(root, 'scripts/reference.mjs'), 'utf8'), /match\.py/);
    assert.equal(access.helpers, true);
    assert.deepEqual(access.web, ['www.acme.com', 'acme.com']);
    assert.ok(access.write.every((w) => !w.startsWith('scripts') && w !== '**'));
    assert.ok(access.run.every((r) => /^Bash\((node scripts\/\w+\.mjs \*|npx tsc --noEmit)\)$/.test(r)), access.run.join());
  });
  test('a film for a saved brand has it before the agent starts, as it was then', async () => {
    const { id } = await (await fetch(`${ed.origin}/api/start/upload?kind=image&name=mark.png`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, ...raw }, body: 'png' })).json();
    const { brand } = await ok('brand/save', { name: 'Acme', website: 'acme.com', colors: { brand: '#123456' }, logo: id });
    steps = [
      async (o) => {
        assert.match(fs.readFileSync(path.join(o.cwd, 'src/films/main/brand.ts'), 'utf8'), /#123456/);
        assert.equal(fs.readFileSync(path.join(o.cwd, 'public/brand/mark.png'), 'utf8'), 'png');
        await ok('brand/save', { ...brand, colors: { brand: '#654321' } });
        film()(o);
      },
    ];
    await ok('start/create', { prompt: 'A film', brand: brand.id });
    const { make } = await status('done');
    assert.match(runs[0].prompt, /The product: https:\/\/acme\.com[\s\S]*brand\/BRAND\.md/);
    assert.match(fs.readFileSync(path.join(cwd, make.name, 'src/films/main/brand.ts'), 'utf8'), /#123456/);
  });

  test('the links in the brief are opened before the agent starts', async () => {
    steps = [film()];
    await ok('start/create', { prompt: 'A film about https://gone.example/a.', product: 'acme.com' });
    const h = await status('done');
    assert.deepEqual(looks, ['https://acme.com/', 'https://gone.example/a']);
    const notes = /read (pages\/\S+PAGE\.md)/.exec(runs[0].prompt)[1];
    assert.match(fs.readFileSync(path.join(h.root, notes), 'utf8'), /Rockets for everyone/);
    assert.match(runs[0].prompt, /gone\.example\/a: it could not be opened/);
  });
  test('the video of a post they want edited is downloaded before the agent starts, and only then', async () => {
    const got = [];
    const video = { safe: async () => {}, read: async ({ original, reshape }) => (got.push([path.basename(original), reshape]), { problem: null }) };
    const python = path.join(cwd, 'python.mjs');
    put(python, `#!${process.execPath}\nimport fs from 'node:fs'; const a = process.argv; fs.writeFileSync(a[a.indexOf('-o') + 1].replace('%(ext)s', 'mp4'), a.at(-1));`);
    fs.chmodSync(python, 0o755);
    put(path.join(cwd, 'skills/launchxd/kit/src/kit/footage.tsx'), '');
    const kit = path.join(cwd, 'skills/launchxd/kit/scripts/new-film.mjs');
    fs.appendFileSync(kit, "fs.mkdirSync(path.join(d, 'src/kit'), { recursive: true }); fs.writeFileSync(path.join(d, 'src/kit/footage.tsx'), '');");
    await ed.close();
    await begin({ make: { install: async () => ({ ok: true }), load: () => tools, ffmpeg: async () => {}, python: async () => python, pages: web, video } });
    steps = [film()];
    await ok('start/create', { prompt: 'edit the first 30 sec of this https://vimeo.com/123', name: 'cut-film' });
    await status('done');
    assert.deepEqual(got, [['original.mp4', false]]);
    assert.equal(fs.readFileSync(path.join(cwd, 'cut-film/footage/original.mp4'), 'utf8'), 'https://vimeo.com/123');
    assert.match(runs[0].prompt, /public\/footage\/clip\.mp4/);
  });
  test('a site that needs their Chrome asks once, then the film goes on', async () => {
    steps = [film()];
    await ok('start/create', { prompt: 'A film for x.com/ada' });
    const h = await status('failed');
    assert.deepEqual([h.make.failedAt, h.make.chrome, runs.length], ['pages', 'x.com', 0]);
    await ok('make/continue', { chrome: true });
    assert.equal((await status('done')).make.chrome, null);
    assert.equal(looks.at(-1), 'chrome https://x.com/ada');
  });
  test('or the film is made without that page, and their Chrome is left alone', async () => {
    steps = [film()];
    await ok('start/create', { prompt: 'A film for x.com/ada' });
    await status('failed');
    await ok('make/continue', { without: true });
    await status('done');
    assert.ok(looks.every((l) => !l.startsWith('chrome')));
    assert.match(runs[0].prompt, /x\.com\/ada: it could not be opened/);
  });
  test('a reference that cannot be fetched stops before the agent, and can be left out or replaced', async () => {
    await ok('start/create', { prompt: 'My film', reference: 'x.com/locked/1' });
    const h = await status('failed');
    assert.equal(h.make.failedAt, 'reference');
    assert.match(h.make.error, /needs a login/);
    assert.equal(runs.length, 0);
    steps = [film()];
    const clip = await ok('start/upload?name=saved.mp4&kind=clip', 'mp4', raw);
    await ok('make/continue', { clip: clip.id });
    await status('done');
    assert.match(fs.readFileSync(path.join(cwd, 'my-film/refs/x-1/source.json'), 'utf8'), /saved\.mp4.*--link.*locked/);
    await ok('start/new');
    await ok('start/create', { prompt: 'My film', reference: 'x.com/locked/1' });
    await status('failed');
    steps = [film()];
    await ok('make/continue', { without: true });
    const last = await status('done');
    assert.equal(last.root, path.join(cwd, 'my-film-2'));
    assert.doesNotMatch(runs.at(-1).prompt, /DNA\.md/);
  });
  test('stopped, closed and opened again, it carries on in the same session', async () => {
    steps = [(o) => new Promise((r) => o.signal.addEventListener('abort', () => r({ ok: false, error: 'killed' })))];
    await ok('start/create', { prompt: 'My film' });
    await until(() => runs.length === 1);
    await ed.close();
    await begin();
    const [mine] = (await hello()).films;
    assert.equal(mine.name, 'my-film');
    await ok('start/open', { path: mine.path });
    assert.equal((await hello()).make.status, 'stopped');
    steps = [film()];
    await ok('make/continue');
    await status('done');
    assert.equal(runs[1].sessionId, 's1');
    assert.match(runs[1].prompt, /carry on/);
  });
  test('while it is made, edits wait and nothing else can be opened', async () => {
    let finish;
    steps = [(o) => new Promise((r) => (finish = () => r(film()(o)))), (o) => (film('edited')(o), { touched: [path.join(o.cwd, FILM)] })];
    await ok('start/create', { prompt: 'My film' });
    await until(() => finish);
    assert.equal((await hello()).make.blank, true);
    await ok('edits', { request: 'Calmer', film: 'main', frame: 0, fps: 30 });
    assert.equal((await hello()).edits[0].status, 'queued');
    await no(/being made/, 'start/new');
    await no(/being made/, 'start/create', { prompt: 'Another' });
    finish();
    const h = await until((x) => x.edits[0]?.status === 'ready');
    assert.deepEqual([h.make.status, h.make.blank], ['done', false]);
  });
  test('an edit that is running is not joined by the agent making the film', async () => {
    steps = [(o) => new Promise((r) => o.signal.addEventListener('abort', () => r({ ok: false })))];
    await ok('start/create', { prompt: 'My film' });
    await until(() => runs.length === 1);
    await ok('make/stop');
    await status('stopped');
    let finish;
    steps = [(o) => new Promise((r) => (finish = () => (film('edited')(o), r({ touched: [path.join(o.cwd, FILM)] }))))];
    await ok('edits', { request: 'Calmer', film: 'main', frame: 0, fps: 30 });
    await until(() => finish);
    await no(/edit is running/, 'make/continue');
    finish();
    await until((h) => h.edits[0].status === 'ready');
  });
  test('cut off while packages install, it is finished from the start screen', async () => {
    const missing = () => {
      throw new Error('missing');
    };
    await ed.close();
    await begin({ make: { ffmpeg: async () => {}, load: missing, install: async () => ({ ok: false, out: 'no network' }) } });
    await ok('start/create', { prompt: 'My film' });
    assert.match((await status('failed')).make.error, /no network/);
    await ed.close();
    await begin({ root: path.join(cwd, 'my-film') });
    const h = await hello();
    assert.deepEqual([h.mode, h.make.status, h.films[0].name], ['start', 'failed', 'my-film']);
    steps = [film()];
    await ok('make/continue');
    assert.equal((await status('done')).mode, 'film');
  });
  test('pictures with the same name are all kept, and an old kit is refused', async () => {
    const images = [];
    for (const body of ['a', 'b']) images.push((await ok('start/upload?name=image.png&kind=image', body, raw)).id);
    steps = [film()];
    await ok('start/create', { prompt: 'My film', images });
    const { root } = await status('done');
    assert.deepEqual(['image.png', 'image-2.png'].map((n) => fs.readFileSync(path.join(root, 'public/brand', n), 'utf8')), ['a', 'b']);
    fs.rmSync(path.join(cwd, 'skills/launchxd/kit/scripts/safe.mjs'));
    await ok('start/new');
    assert.equal((await hello()).skills, false);
  });
  test('what is being made shows while it is made', async () => {
    let finish;
    const main = (o, f, text) => put(path.join(o.cwd, 'src/films/main', f), text);
    steps = [
      (o) => {
        put(path.join(o.cwd, 'BRIEF.md'), 'One idea.');
        put(path.join(o.cwd, 'out/sheet.png'), 'png');
        put(path.join(o.cwd, 'public/brand/evil.svg'), '<svg/>');
        put(path.join(o.cwd, 'out/secret.txt'), 'x');
        put(path.join(o.cwd, 'private.png'), 'x');
        film()(o);
        main(o, 'scenes.json', JSON.stringify([{ name: 'Open', file: 'scenes/Open.tsx', from: 0, to: 30 }, { name: 'End', file: 'scenes/End.tsx', from: 31, to: 60 }, { name: 'Bad', file: '../../../x.tsx', from: 0, to: 9 }]));
        main(o, 'scenes/Open.tsx', 'export const Open = 1;');
        main(o, 'scenes/End.tsx', '// stub\nexport const End = null;');
        o.onStep('Looking at the frames');
        return new Promise((r) => (finish = r));
      },
    ];
    await ok('start/create', { prompt: 'My film' });
    const { make } = await until((h) => h.make?.board.scenes.length);
    assert.deepEqual(make.board.scenes.map((s) => [s.name, s.drawn]), [['Open', true], ['End', false]]);
    assert.deepEqual([make.board.notes[0].text, make.board.pictures[0].file, make.log.at(-1).text], ['One idea.', 'out/sheet.png', 'Looking at the frames']);
    const get = async (p) => (await fetch(`${ed.origin}/work/${p}`, { headers: { cookie: ed.cookie } })).status;
    assert.deepEqual([await get('out/sheet.png'), await get('public/brand/evil.svg'), await get('out/secret.txt'), await get('src/films.ts'), await get('private.png'), await get('out/..%2f..%2fprivate.png')], [200, 404, 404, 404, 404, 404]);
    finish();
    await status('done');
  });
  test('without a working agent nothing is started', async () => {
    await ed.close();
    await begin({ agent: { ...agent, problem: async () => ({ say: 'Claude Code is signed out.' }) } });
    await no(/signed out/, 'start/create', { prompt: 'My film' });
    assert.equal((await hello()).problem.say, 'Claude Code is signed out.');
    assert.equal(fs.existsSync(path.join(cwd, 'my-film')), false);
  });
  test('without FFmpeg nothing is made, and it goes on once it is there', async () => {
    await ed.close();
    let there = false;
    const run = async (name) => ({ ok: there || name === 'ffmpeg' });
    const make = { install: async () => ({ ok: true }), load: () => tools, ffmpeg: () => needFfmpeg(run, 'darwin') };
    await begin({ make });
    await ok('start/create', { prompt: 'My film' });
    const h = await status('failed');
    assert.match(h.make.error, /brew install ffmpeg/);
    assert.equal(fs.existsSync(path.join(cwd, 'my-film')), false);
    assert.equal(runs.length, 0);
    there = true;
    steps = [film()];
    await ok('make/continue', {});
    await status('done');
  });
  test('an agent that makes nothing is a failure, not a film', async () => {
    steps = [() => ({ text: 'Which product?' })];
    await ok('start/create', { prompt: 'My film' });
    assert.equal((await status('failed')).make.error, 'Which product?');
  });
});

describe('the start screen', () => {
  test('refuses what it cannot use, before anything is made', async () => {
    await no(/what the film is about/, 'start/create', {});
    for (const reference of ['file:///etc/passwd', 'javascript:alert(1)', 'not a link', 'http://localhost/x', 'https://a:b@x.com/', 'https://*.com', 'https://a"&calc&".com']) await no(/not a web link/, 'start/create', { prompt: 'x', reference });
    await no(/PNG/, 'start/upload?name=run.sh&kind=image', 'x', raw);
    await no(/no longer here/, 'start/create', { prompt: 'x', images: ['made-up'] });
    await no(/no longer there/, 'start/open', { path: '/etc' });
    assert.equal((await send('start/upload?name=a.png&kind=image', 'x', { ...raw, origin: 'https://evil.example' })).status, 403);
    assert.deepEqual(fs.readdirSync(cwd), ['skills']);
  });
  test('names a film from its link or its words, and never reuses a folder', () => {
    const name = (b) => readBrief(b, cwd).name;
    assert.equal(name({ product: 'https://plus.godraw.online' }), 'plus-film');
    assert.equal(name({ prompt: 'Launch our new CLI today please' }), 'launch-our-new-cli-film');
    assert.equal(name({ prompt: 'x', name: '../../Oh No' }), 'oh-no');
    fs.mkdirSync(path.join(cwd, 'oh-no'));
    assert.equal(name({ prompt: 'x', name: 'oh-no' }), 'oh-no-2');
  });
  test('one command installs what is missing, and only then', async () => {
    let asked = 0;
    assert.equal(await ensureAgents(cwd, async () => asked++), true);
    assert.equal(asked, 0);
    const gone = path.join(cwd, 'skills/launchxd-assets');
    fs.rmSync(gone, { recursive: true });
    assert.equal(await ensureAgents(cwd, async () => put(path.join(gone, 'SKILL.md'), '')), true);
    fs.rmSync(gone, { recursive: true });
    assert.equal(await ensureAgents(cwd, async () => 1), false);
  });
  test('a machine without the sound agent is ready, and the agent is still offered', async () => {
    const installed = () => loadSkills(cwd).find((s) => s.name === 'launchxd-sound').installed;
    let asked = 0;
    assert.deepEqual([missingAgents(cwd), installed()], [[], false]);
    assert.equal(await ensureAgents(cwd, async () => asked++), true);
    assert.equal((await hello()).skills, true);
    assert.equal(asked, 0);
    put(path.join(cwd, 'skills/launchxd-sound/SKILL.md'), '');
    assert.equal(installed(), true);
  });
  test('agents refused over security findings are installed only by someone who was told', async () => {
    const gone = path.join(cwd, 'skills/launchxd-assets');
    fs.rmSync(gone, { recursive: true });
    const asked = [];
    const skills = async (args) => {
      asked.push(args.join(' '));
      if (args.includes('--bypass-audit')) put(path.join(gone, 'SKILL.md'), '');
      return { ok: false, out: 'Re-run', all: '[SKILLS_AUDIT_BLOCKED] Blocked\nRe-run' };
    };
    await ed.close();
    await begin({ make: { skills } });
    // asking to skip the check before the warning was shown does not skip it
    assert.deepEqual((await ok('start/install', { anyway: true })).ready, false);
    assert.equal((await hello()).blocked, true);
    assert.equal((await ok('start/install', {})).ready, false);
    assert.equal((await ok('start/install', { anyway: true })).ready, true);
    const h = await hello();
    assert.deepEqual([h.blocked, h.skills, asked], [false, true, ['', '', '--bypass-audit']]);
  });
  test('an install that fails for another reason says why', async () => {
    fs.rmSync(path.join(cwd, 'skills/launchxd-assets'), { recursive: true });
    await ed.close();
    await begin({ make: { skills: async () => ({ ok: false, out: 'no network', all: 'no network' }) } });
    await no(/no network/, 'start/install', {});
    assert.equal((await hello()).blocked, false);
  });
  test('opens for a folder without a film, and goes straight to a film', () => {
    assert.deepEqual(whereTo(undefined, cwd), { cwd });
    assert.deepEqual(whereTo('my-launch', cwd), { cwd, name: 'my-launch' });
    put(path.join(cwd, 'f/src/films.ts'), '');
    put(path.join(cwd, 'f/package.json'), '{}');
    assert.deepEqual(whereTo('f', cwd), { root: path.join(cwd, 'f') });
    assert.throws(() => whereTo('no/such', cwd), /no folder/);
    assert.throws(() => whereTo('f/package.json', cwd), /is a file/);
  });
});
