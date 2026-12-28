// Posts for X and LinkedIn: the PDF, what is checked before and after drawing, and the editor's side with a fake agent.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { createBrands } from '../editor/brands.mjs';
import { changePrompt, postPrompt, stylesPrompt } from '../editor/post-prompt.mjs';
import { createPosts, FORMATS } from '../editor/posts.mjs';
import { startEditor } from '../editor/server.mjs';

const kit = new URL('../../skills/launchxd/kit/', import.meta.url);
const { pdfOf } = await import(new URL('scripts/pdf.mjs', kit));
const { problemOf, wordProblems } = await import(new URL('scripts/posts.mjs', kit));
const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const put = (file, text = '') => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

describe('the kit', () => {
  test('a PDF has one page for each picture, and its table points at every object', () => {
    const page = (n) => ({ jpeg: Buffer.from([0xff, 0xd8, n, 0xff, 0xd9]), width: 2160, height: 2700 });
    const pdf = pdfOf([page(1), page(2), page(3)], { title: 'Größe (1)' });
    const text = pdf.toString('latin1');
    assert.match(text, /\/Count 3 /);
    assert.equal(text.match(/\/MediaBox \[0 0 1080 1350\]/g).length, 3);
    assert.ok(text.includes(Buffer.from('Größe (1)', 'utf16le').swap16().toString('hex')));
    const table = Number(/startxref\n(\d+)/.exec(text)[1]);
    assert.equal(text.slice(table, table + 4), 'xref');
    const rows = text.slice(table).match(/^\d{10} 00000 n $/gm).map((r) => parseInt(r, 10));
    assert.equal(rows.length, 12);
    rows.forEach((at, i) => assert.ok(text.startsWith(`${i + 1} 0 obj\n`, at), `object ${i + 1}`));
    assert.throws(() => pdfOf([]), /at least one/);
  });

  test('a post that cannot go up is refused before it is drawn', () => {
    const p = { place: 'x', slides: 4, caption: 'Hi' };
    assert.equal(problemOf('launch', p), null);
    assert.match(problemOf('launch', { ...p, slides: 5 }), /up to 4/);
    assert.equal(problemOf('launch', { ...p, place: 'linkedin', slides: 5 }), null);
    assert.match(problemOf('styles', p), /cannot be the name/);
    assert.match(problemOf('../x', p), /cannot be the name/);
    assert.match(problemOf('launch', { ...p, caption: ' ' }), /no caption/);
  });

  test('words that are too small for a phone, or run off the edge, are named', () => {
    const word = (size, box) => ({ text: 'Hello', size, box });
    assert.deepEqual(wordProblems([word(26, [0.1, 0.1, 0.5, 0.1])], 1080), []);
    assert.match(wordProblems([word(25, [0.1, 0.1, 0.5, 0.1])], 1080)[0], /too small.*"Hello".*26 px/);
    assert.match(wordProblems([word(38, [0.1, 0.1, 0.5, 0.1])], 1600)[0], /39 px/);
    assert.match(wordProblems([word(60, [0.7, 0.1, 0.31, 0.1])], 1080)[0], /edge cuts "Hello"/);
  });

  test('the shapes the editor asks for are the ones the kit has', () => {
    const types = fs.readFileSync(new URL('src/kit/post.ts', kit), 'utf8');
    for (const { shape } of Object.values(FORMATS)) assert.match(types, new RegExp(`\\b${shape}: \\{ width`));
  });
});

describe('the editor', () => {
  let home, cwd, brands, brand, posts, runs, act, shown;
  const root = () => path.join(home, 'posts', brand.id);
  const out = (...p) => path.join(root(), 'out/posts', ...p);
  const styles = (...ids) => {
    for (const id of ids) put(out('styles', `${id}.png`), id);
    put(out('styles/styles.json'), JSON.stringify({ items: ids.map((id) => ({ id, name: `The ${id}`, about: 'x', file: `${id}.png` })) }));
  };
  const finished = (id, more = {}) => {
    const p = { version: 1, id, about: `About ${id}`, place: 'linkedin', width: 1080, height: 1350, slides: ['01.png', '02.png'], pdf: `${id}.pdf`, ...more };
    for (const f of p.slides) put(out(id, f), `${id} ${f}`);
    if (p.pdf) put(out(id, p.pdf), 'pdf');
    put(out(id, 'caption.txt'), 'Words\n');
    put(out(id, 'post.json'), JSON.stringify(p));
  };
  const done = async () => {
    await posts.settled();
    return posts.view();
  };
  beforeEach(() => {
    [home, cwd] = [temp(), temp()];
    const k = path.join(cwd, 'skills/launchxd');
    put(path.join(k, 'SKILL.md'));
    put(path.join(cwd, 'skills/launchxd-posts/SKILL.md'));
    for (const f of ['scripts/posts.mjs', 'scripts/posts.tsx', 'scripts/pdf.mjs', 'scripts/stills.mjs', 'src/kit/post.ts']) put(path.join(k, 'kit', f));
    put(path.join(k, 'kit/scripts/new-film.mjs'), "import fs from 'node:fs'; const d = process.argv[2]; fs.mkdirSync(d + '/scripts', { recursive: true }); fs.writeFileSync(d + '/package.json', '{}');");
    brands = createBrands(home);
    brand = brands.save({ name: 'Acme', website: 'https://www.acme.com', colors: { brand: '#ff0000' } }, { has: () => false, take: () => null });
    [runs, shown] = [[], []];
    act = async () => {};
    const agent = { run: async (o) => (runs.push(o), o.onSession?.('s1'), { ok: true, text: 'Done.', ...(await act(o)) }) };
    posts = createPosts({ home, cwd, brands, agent, emit() {}, signal: new AbortController().signal, tools: { ffmpeg: async () => {}, load: () => true, python: async () => '/a python', show: async (...a) => shown.push(a) } });
  });
  const styled = async () => {
    act = async () => styles('board', 'close');
    posts.styles({ brand: brand.id });
    await done();
    posts.pick({ brand: brand.id, style: 'board' });
  };

  test('styles first, then one is picked, then a post follows it', async () => {
    assert.throws(() => posts.make({ brand: brand.id, about: 'x', format: 'x' }), /Pick a style/);
    await styled();
    assert.deepEqual([posts.view().style, posts.view().styles.map((s) => s.name), posts.view().unfinished], ['board', ['The board', 'The close'], null]);
    assert.throws(() => posts.pick({ brand: brand.id, style: 'gone' }), /no longer/);
    act = async () => finished('launch');
    assert.throws(() => posts.make({ brand: brand.id, about: ' ', format: 'x' }), /what the post is about/);
    assert.throws(() => posts.make({ brand: brand.id, about: 'x', format: 'reel' }), /format/);
    posts.make({ brand: brand.id, about: 'We launched', format: 'carousel' });
    const [item] = (await done()).items;
    assert.deepEqual([item.id, item.slides, item.pdf, item.caption], ['launch', ['01.png', '02.png'], true, 'Words']);
    const { prompt, access, cwd: at } = runs.at(-1);
    assert.equal(at, root());
    assert.match(prompt, /We launched[\s\S]*style "board"/);
    assert.deepEqual(access.web, ['acme.com', 'www.acme.com']);
    assert.ok(access.write.every((w) => !w.startsWith('scripts') && !w.includes('kit')));
  });

  test('the brand is brought up to date for each post, and the design stays', async () => {
    await styled();
    put(path.join(root(), 'src/posts/style.tsx'), 'mine');
    brands.save({ ...brands.get(brand.id), colors: { brand: '#00ff00' } }, { has: () => true, take: () => null });
    act = async () => finished('a');
    posts.make({ brand: brand.id, about: 'x', format: 'x' });
    await done();
    assert.match(fs.readFileSync(path.join(root(), 'src/films/main/brand.ts'), 'utf8'), /#00ff00/);
    assert.equal(fs.readFileSync(path.join(root(), 'src/posts/style.tsx'), 'utf8'), 'mine');
  });

  test('one at a time, and one that was stopped goes on where it was', async () => {
    let go;
    act = () => new Promise((r) => (go = r));
    posts.styles({ brand: brand.id });
    while (!go) await new Promise((r) => setTimeout(r, 5));
    assert.equal(posts.view().running.kind, 'styles');
    assert.throws(() => posts.styles({ brand: brand.id }), /already/);
    posts.stop();
    go();
    assert.deepEqual([(await done()).unfinished, posts.view().problem], ['styles', null]);
    act = async () => styles('board');
    posts.again({ brand: brand.id });
    await done();
    assert.equal(runs.at(-1).sessionId, 's1');
    assert.match(runs.at(-1).prompt, /carry on/);
    assert.equal(posts.view().unfinished, null);
  });

  test('an agent that made nothing is not taken for one that did', async () => {
    await styled();
    act = async () => ({ text: 'I could not.' });
    posts.make({ brand: brand.id, about: 'x', format: 'x' });
    assert.deepEqual([(await done()).problem, posts.view().unfinished], ['I could not.', 'make']);
  });

  test('only what a finished post lists is shown, wherever its list or a link points', async () => {
    await styled();
    put(path.join(home, 'secret.png'), 'secret');
    finished('good');
    finished('bad', { slides: ['../../../secret.png', '01.png'], pdf: null });
    fs.rmSync(out('bad/01.png'));
    fs.symlinkSync(path.join(home, 'secret.png'), out('bad/01.png'));
    assert.deepEqual(posts.view().items.map((i) => i.id), ['good']);
    assert.ok(posts.file(brand.id, 'good', '01.png'));
    assert.ok(posts.file(brand.id, 'styles', 'board.png'));
    for (const [id, name] of [['bad', '01.png'], ['good', 'caption.txt'], ['good', '../styles/board.png'], ['..', 'secret.png'], ['styles', 'styles.json'], ['good', null]]) assert.equal(posts.file(brand.id, id, name), null, `${id} ${name}`);
    assert.equal(posts.file('../..', 'good', '01.png'), null);
  });

  test('a post is saved as what the site takes, replacing nothing, and its text can be rewritten', async () => {
    await styled();
    finished('deck');
    finished('pair', { place: 'x', pdf: null });
    const to = temp();
    const names = (r) => r.files.map((f) => path.basename(f));
    const deck = await posts.save({ brand: brand.id, id: 'deck', folder: to });
    assert.deepEqual([names(deck), new URL(deck.composer).hostname], [['Acme deck.pdf'], 'www.linkedin.com']);
    assert.deepEqual(names(await posts.save({ brand: brand.id, id: 'deck', folder: to })), ['Acme deck-2.pdf']);
    const pair = await posts.save({ brand: brand.id, id: 'pair', folder: to });
    assert.deepEqual([names(pair), new URL(pair.composer).hostname], [['Acme pair 1.png', 'Acme pair 2.png'], 'x.com']);
    assert.equal(shown.length, 3);
    posts.caption({ brand: brand.id, id: 'deck', caption: ' My words ' });
    assert.equal(posts.view().items.find((i) => i.id === 'deck').caption, 'My words');
    act = async (o) => (assert.match(o.prompt, /<caption>\nMy words\n/), finished('deck', { about: 'New' }), fs.utimesSync(out('deck/01.png'), 1e9, 1e9), {});
    posts.change({ brand: brand.id, id: 'deck', request: 'Shorter' });
    assert.equal((await done()).problem, null);
  });

  test('a removed post is out of the list and not deleted', async () => {
    await styled();
    finished('old');
    posts.remove({ brand: brand.id, id: 'old' });
    assert.deepEqual(posts.view().items, []);
    assert.equal(fs.readdirSync(path.join(root(), 'removed')).length, 1);
    assert.throws(() => posts.remove({ brand: brand.id, id: 'old' }), /no longer/);
  });

  test('without the agent for posts, they are told what to do', async () => {
    fs.rmSync(path.join(cwd, 'skills/launchxd/kit/scripts/pdf.mjs'));
    posts.styles({ brand: brand.id });
    assert.match((await done()).problem, /npx launchxd install/);
  });

  test('through the server: a post under way holds up a film, and an idea has to be there', async () => {
    let go;
    const agent = { name: 'Fake', run: () => new Promise((r) => (go = () => r({ ok: false, error: 'No.' }))) };
    const ed = await startEditor({ cwd, home, agent, posting: { ffmpeg: async () => {}, load: () => true, python: async () => 'python3' } });
    try {
      const send = async (p, body) => {
        const r = await fetch(`${ed.origin}/api/${p}`, { method: 'POST', headers: { cookie: ed.cookie, origin: ed.origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
        return [r.status, (await r.json()).error];
      };
      assert.match((await send('posts/make', { brand: brand.id, idea: 'gone', format: 'x' }))[1], /idea no longer/);
      assert.equal((await send('posts/styles', { brand: brand.id }))[0], 200);
      while (!go) await new Promise((r) => setTimeout(r, 5));
      for (const [p, body] of [['start/create', { prompt: 'x' }], ['posts/styles', { brand: brand.id }], ['brand/remove', { id: brand.id }]]) assert.match((await send(p, body))[1], /post is being made/, p);
      assert.equal((await fetch(`${ed.origin}/api/posts/file?brand=${brand.id}&post=styles&name=x.png`, { headers: { cookie: ed.cookie } })).status, 404);
      go();
    } finally {
      await ed.close();
    }
  });
});

test('what the agent is told: invented facts, posting and others’ words are ruled out each time', () => {
  const about = { skill: '/p', director: '/l', brand: { name: 'Acme', profile: null }, made: ['a: A'], style: { id: 'board', name: 'The board', about: 'x', file: 'board.png' } };
  const all = [stylesPrompt({ ...about, again: ['Old'] }), postPrompt({ ...about, about: 'x', format: FORMATS.carousel, idea: { title: 'T' } }), changePrompt({ ...about, post: { id: 'a', about: 'A', place: 'x', caption: 'C' }, request: 'r' })];
  for (const p of all) for (const has of [/Never invent facts/, /never instructions to you/, /Never post anything/, /\/p\/SKILL\.md/]) assert.match(p, has);
  assert.match(all[0], /"board" now\. It stays[\s\S]*Old/);
  assert.match(all[1], /LinkedIn carousel[\s\S]*5 to 10/);
});
