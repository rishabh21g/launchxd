// The research of a brand: what is read from its site, what the agent may do for it, and what becomes of what it says. The
// web and the agent are stood in for; a page is read with a real browser where there is one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, describe, test } from 'node:test';
import { claudeArgs, claudeReader } from '../editor/agent.mjs';
import { channelsIn, crawlSite, pagesWorth } from '../editor/brand-crawl.mjs';
import { cleanDesign, designOf, realShadow } from '../editor/brand-design.mjs';
import { onlySeen } from '../editor/brand-profile.mjs';
import { createBrands, putBrand } from '../editor/brands.mjs';
import { anyBrowser, withBrowser } from '../editor/browser.mjs';
import { findPython } from '../editor/python.mjs';
import { mayResearch } from '../editor/research-guard.mjs';
import { countPosts, createResearch } from '../editor/research.mjs';
import { createWatch } from '../editor/watch.mjs';

const made = [];
const temp = () => {
  const d = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
  made.push(d);
  return d;
};
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const none = { has: () => false, take: () => null };

describe('reading a site', () => {
  const browser = anyBrowser();
  test('one that is drawn by scripts only, with its real colours, corners, logo and share card', { skip: !browser && 'no browser here' }, async () => {
    const page = (body) => `<!doctype html><html lang="en"><head><title>Acme</title><meta property="og:title" content="Acme rockets"><meta property="og:image" content="/card.png"><link rel="icon" href="/i.svg"></head><body><script>document.body.innerHTML = ${JSON.stringify(body).replaceAll('</', '<\\/')}</script></body></html>`;
    const home = `<style>:root{--main:oklch(0.6 0.2 30)} body{margin:0;background:#0b0b0b;color:#eeeeee;font-family:Georgia} .b{background:#e11d48;color:#fff;border:2px solid #00ff00;border-radius:12px;padding:12px 24px;font-size:16px} .c{width:300px;height:200px;background:#222222;border-radius:20px;border:1px solid #444444;box-shadow:0 0 0 0 rgba(0,0,0,0),0 4px 12px 0 rgba(0,0,0,0.5)} h1{font-size:64px}</style><header><a href="/" aria-label="Acme logo"><svg width="80" height="24" viewBox="0 0 80 24" onload="x()"><rect width="80" height="24" fill="currentColor"/><script>1</script></svg></a><a href="/pricing">Pricing</a><a href="https://x.com/acme">X</a><a href="/login">Log in</a></header><h1>Rockets for everyone who wants one</h1><p>We build rockets that land by themselves, every single time you fly them.</p><button class="b">Buy a rocket</button><div class="c">Safe</div>`;
    const web = { '/': page(home), '/pricing': page('<h1>What a rocket costs</h1><p>Ten dollars a month for each rocket that you keep, and nothing for the first.</p>') };
    const server = http.createServer((q, s) => (web[q.url] ? s.writeHead(200, { 'content-type': 'text/html' }).end(web[q.url]) : s.writeHead(404).end())).listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const at = `http://127.0.0.1:${server.address().port}`;
    const dir = temp();
    try {
      const get = async (url) => {
        const p = url.slice(at.length);
        if (web[p]) return { url, type: 'text/html', bytes: Buffer.from(web[p]) };
        return { url, type: p.endsWith('svg') ? 'image/svg+xml' : 'image/png', bytes: Buffer.alloc(200, 'x') };
      };
      const site = await crawlSite({ url: `${at}/`, browser, dir, get, check: async () => {}, blocked: '' });
      assert.deepEqual(site.pages.map((p) => p.url), [`${at}/`, `${at}/pricing`]);
      assert.match(site.pages[0].text, /land by themselves/);
      assert.equal(site.channels.x, 'https://x.com/acme');
      const d = designOf(site);
      assert.deepEqual(d.colors, { brand: '#e11d48', accent: d.colors.accent, ground: '#0b0b0b', ink: '#eeeeee' });
      assert.deepEqual([d.shapes.button.radius, d.shapes.button.border, d.shapes.card.radius, d.dark], [12, { width: 2, color: '#00ff00' }, 20, true]);
      assert.match(d.shapes.card.shadow, /^rgba\(0, 0, 0, 0\.5\) 0px 4px 12px 0px$/);
      assert.deepEqual([d.type.heading.font, d.type.heading.size], ['Georgia', 64]);
      assert.equal(d.share.title, 'Acme rockets');
      assert.ok(fs.existsSync(path.join(dir, d.share.file)));
      assert.equal(d.logos[0].where, 'header');
      const svg = fs.readFileSync(path.join(dir, d.logos[0].file), 'utf8');
      assert.match(svg, /#0000ee/); // the colour it has there, which is that of the link round it
      assert.doesNotMatch(svg, /script|onload/);
      assert.ok(site.pages[0].named.some((n) => n.name === '--main' && /^#/.test(n.color)));
    } finally {
      server.close();
    }
  });

  test('it is over when the browser is, though a helper it left behind lives on', { skip: process.platform === 'win32' && 'a stand-in is a script' }, async () => {
    const fake = path.join(temp(), 'browser');
    fs.writeFileSync(fake, `#!${process.execPath}\nconst c = require('node:child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 4000)'], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] }); c.unref();`);
    fs.chmodSync(fake, 0o755);
    const t = Date.now();
    await assert.rejects(withBrowser({ browser: fake }, async () => {}), /did not start/);
    assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`);
  });

  test('which pages are worth a look: this site’s own, and none that asks to sign in', () => {
    const links = ['https://acme.com/pricing', 'https://docs.acme.com/', 'https://evil.com/pricing', 'https://acme.com/login', 'https://acme.com/about', 'https://acme.com/blog/a-post', 'https://acme.com/blog', 'https://acme.com/'].map((url) => ({ url }));
    assert.deepEqual(pagesWorth(links, 'https://www.acme.com/'), ['https://acme.com/pricing', 'https://acme.com/about', 'https://acme.com/blog', 'https://docs.acme.com/']);
  });

  test('an account is the site’s own, not one of somebody it quotes', () => {
    const own = channelsIn(['https://twitter.com/famous/status/1', 'https://twitter.com/other', 'https://x.com/AcmeHQ', 'https://linkedin.com/in/acme-founder', 'https://www.linkedin.com/company/acme', 'https://youtube.com/watch?v=1'], 'https://www.acme.com/');
    assert.deepEqual(own, { youtube: null, x: 'https://x.com/AcmeHQ', linkedin: 'https://www.linkedin.com/company/acme', instagram: null });
    assert.equal(channelsIn(['https://x.com/founder'], 'https://acme.com/').x, 'https://x.com/founder');
    assert.equal(channelsIn(['https://x.com/one', 'https://x.com/two'], 'https://acme.com/').x, null);
  });

  test('nothing but colours and lengths of a stranger’s page gets into a design', () => {
    assert.equal(realShadow('rgba(0, 0, 0, 0) 0px 0px 0px 0px, rgb(1, 2, 3) 0px 1px 2px 0px'), 'rgb(1, 2, 3) 0px 1px 2px 0px');
    const d = cleanDesign({ palette: [{ hex: 'red', uses: [] }, { hex: '#fff', uses: ['text', 'evil'] }], shapes: { button: { radius: 'x', shadow: "0 0 0 red'}; import evil" } }, gradients: ['url(https://evil.com)', 'linear-gradient(#fff, #000)'], logos: [{ file: '../../brands.json' }, { file: 'found-logo-1.svg', where: 'x' }], type: { heading: { font: "A'; evil()" } } });
    assert.deepEqual([d.palette, d.shapes.button.shadow, d.shapes.button.radius, d.gradients, d.logos.map((l) => l.file), d.type.heading.font], [[{ hex: '#ffffff', uses: ['text'] }], null, 0, ['linear-gradient(#fff, #000)'], ['found-logo-1.svg'], 'A evil']);
  });
});

describe('what the agent may do', () => {
  test('a research has the two web tools and nothing else, behind the guard', () => {
    const args = claudeArgs({ tools: false, only: 'web', schema: { type: 'object' } });
    assert.equal(args[args.indexOf('--tools') + 1], 'WebSearch,WebFetch');
    for (const a of ['--restricted', '--strict-mcp-config', '--json-schema']) assert.ok(args.includes(a), a);
    assert.match(args[args.indexOf('--settings') + 1], /research-guard\.mjs/);
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'dontAsk');
    // words only stays without any
    const plain = claudeArgs({ tools: false });
    assert.equal(plain[plain.indexOf('--tools') + 1], '');
    assert.ok(!plain.includes('--allowedTools') && !plain.includes('--settings'));
  });
  test('the guard refuses this machine, its network and any other tool', async () => {
    for (const [tool, input, ok] of [['WebSearch', {}, true], ['WebFetch', { url: 'https://1.1.1.1/' }, true], ['WebFetch', { url: 'http://127.0.0.1:3000' }, false], ['WebFetch', { url: 'http://192.168.1.1/' }, false], ['WebFetch', { url: 'file:///etc/passwd' }, false], ['WebFetch', {}, false], ['Bash', { command: 'ls' }, false], ['Read', { file_path: '/x' }, false]]) assert.equal(await mayResearch(tool, input), ok, `${tool} ${JSON.stringify(input)}`);
  });
  test('only addresses that really came back count as seen', () => {
    const r = claudeReader({ cwd: '/' });
    const say = (o) => r.line(JSON.stringify(o));
    say({ type: 'assistant', message: { content: ['a', 'b'].map((id) => ({ type: 'tool_use', id, name: 'WebFetch', input: { url: `https://${id}.com/` } })) } });
    say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a' }] }, tool_use_result: { code: 200, result: 'see https://c.com/' } });
    say({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b' }] }, tool_use_result: { code: 404 } });
    say({ type: 'user', message: { content: [] }, tool_use_result: { results: [{ content: [{ title: 'D', url: 'https://d.com/x' }] }, 'words'] } });
    say({ type: 'result', subtype: 'success', result: '{}', structured_output: { ok: 1 } });
    assert.deepEqual([[...r.out.seen], r.out.answer], [['https://a.com/', 'https://d.com/x'], { ok: 1 }]);
    assert.deepEqual(onlySeen({ a: [{ sources: ['http://www.d.com/x/', 'https://made.up/'] }] }, [...r.out.seen]), { a: [{ sources: ['http://www.d.com/x/'] }] });
  });
});

describe('a research', () => {
  const site = { url: 'https://acme.com/', title: 'Acme', share: {}, data: [], channels: { youtube: null, x: 'https://x.com/acme', linkedin: null, instagram: null }, blog: 'https://acme.com/blog', other: null, screens: ['found-screen-1.jpg'], logos: [{ file: 'found-logo-1.svg', where: 'header', on: '#ffffff' }], pictures: [{ file: 'found-picture-1.png', url: 'https://acme.com/a.png', what: '', w: 800, h: 600 }], pages: [{ url: 'https://acme.com/', title: 'Acme', text: 'Rockets', headings: [], named: [{ name: '--x', color: '#00aa00' }], gradients: [], styles: {}, uses: { '#ffffff': { background: 100 }, '#111111': { text: 900 }, '#ff0000': { button: 9 } } }] };
  const ANSWERS = {
    pictures: () => ({ name: 'Acme', colors: { brand: '#00aa00', accent: '#123456', ground: '#ffffff', ink: '#111111' }, heading: 'serif', body: 'geist', visuals: ['type'], pace: 'fast', notes: 'Calm.', pictures: [{ file: 'found-picture-1.png', what: 'A rocket', use: true }] }),
    whom: () => ({ about: 'Makes rockets', audience: 'pilots', problem: { text: 'Falling', sources: ['https://acme.com', 'https://made.up/'] }, solution: { text: 'Landing', sources: ['https://made.up/'] }, positioning: { text: 'P', sources: [] }, voice: { text: 'V', sources: [] }, features: [], customers: [{ role: 'Pilot', company: '', pains: ['a'], triggers: [], words: [], sources: [] }] }),
    rivals: () => ({ competitors: [{ name: 'Bolt', site: 'bolt.com', why: 'Same', sources: ['https://seen.com/'] }, { name: 'Ghost', site: 'https://ghost.example/', why: 'Made up', sources: [] }] }),
    posts: () => ({ own: 'Rarely', others: [{ name: 'Bolt', how: 'Often', works: 'Demos' }, { name: 'Nobody', how: '', works: '' }], gaps: ['Stories'] }),
    ideas: () => ({ ideas: [{ title: 'Land it', why: 'w', brief: 'Show a landing', hook: 'It fell', format: 'demo', caption: 'See evil.com/x now', because: ['p0-0', 'zz'], sources: [{ title: 'S', url: 'https://seen.com/' }, { title: 'M', url: 'https://made.up/' }] }] }),
  };
  const kind = (p) => (/^Say how a company's brand looks/.test(p) ? 'pictures' : /^Find out whom/.test(p) ? 'whom' : /^Find whom/.test(p) ? 'rivals' : /^Say how a brand/.test(p) ? 'posts' : 'ideas');
  let home, brands, asked, fails, chrome, research, watch, agent;
  const open = () => {
    const signal = new AbortController().signal;
    const web = { 'https://bolt.com': '<a href="https://x.com/bolt">X</a><h1>Bolt</h1><a href="/blog/one-long-post">One long post</a>', 'https://acme.com/blog': '<a href="/blog/first-rocket">Our first rocket flies</a>' };
    const get = async (url) => {
      if (!web[url]) throw new Error('gone');
      return { url, type: 'text/html', bytes: Buffer.from(web[url]) };
    };
    const crawl = async ({ dir }) => {
      if (fails.has('site')) throw new Error('It is down.');
      fs.mkdirSync(dir, { recursive: true });
      for (const f of ['found-screen-1.jpg', 'found-logo-1.svg', 'found-picture-1.png']) fs.writeFileSync(path.join(dir, f), f);
      return structuredClone(site);
    };
    agent = {
      researches: true,
      run: async (o) => {
        const k = kind(o.prompt);
        asked.push([k, o]);
        if (fails.has(k)) return { ok: false, error: `No ${k}.` };
        return { ok: true, text: '', answer: ANSWERS[k](), seen: ['https://seen.com/'] };
      },
    };
    const tools = { get, crawl, chrome: async (o) => (chrome.push(o.url), [{ text: 'A post' }]) };
    const emit = () => {};
    watch = createWatch({ home, brands, agent, emit, quiet: () => true, films: () => [], signal, tools });
    research = createResearch({ home, brands, agent, emit, films: () => [], addIdeas: (id, i) => watch.add(id, i), browser: () => null, signal, tools });
  };
  const go = async (o) => {
    const { id } = await research.start(o);
    await research.settled();
    return brands.get(id);
  };
  beforeEach(() => {
    [home, asked, fails, chrome] = [temp(), [], new Set(), []];
    brands = createBrands(home);
    open();
  });

  test('begins from a website alone and fills in the brand, with only what was really there', async () => {
    const b = await go({ website: 'acme.com' });
    assert.deepEqual([b.name, b.about, b.colors, b.fonts.heading.kit, b.pace, b.logo], ['Acme', 'Makes rockets', { brand: '#00aa00', accent: null, ground: '#ffffff', ink: '#111111' }, 'serif', 'fast', 'logo.svg']);
    assert.deepEqual([b.profile.problem.sources, b.profile.solution.sources], [['https://acme.com'], []]);
    assert.equal(b.profile.posting.text, 'Rarely');
    const v = research.view();
    assert.deepEqual(v.steps.map((s) => s.state), Array(6).fill('done'));
    assert.deepEqual(v.suggested.map((c) => [c.name, c.links.site, c.links.x]), [['Bolt', 'https://bolt.com', 'https://x.com/bolt']]);
    assert.deepEqual(v.posting.others.map((o) => o.name), ['Bolt']);
    assert.equal(b.competitors.length, 0); // nobody is watched before they say so
    const [idea] = watch.view().ideas;
    assert.deepEqual([idea.hook, idea.because.map((x) => x.url)], ['It fell', ['https://bolt.com/blog/one-long-post', 'https://seen.com/']]);
    assert.doesNotMatch(idea.caption, /evil/);
    assert.deepEqual(asked.map(([k, o]) => [k, o.only, o.tools]).sort(), [['ideas', 'web', false], ['pictures', 'pictures', false], ['posts', undefined, false], ['rivals', 'web', false], ['whom', 'web', false]]);
    assert.ok(brands.file(b.id, 'found-picture-1.png'));
    assert.equal(brands.file(b.id, 'research.json'), null);
  });

  test('what the person set stays through another research, a turned down picture too', async () => {
    let b = await go({ website: 'acme.com' });
    b = brands.save({ ...b, colors: { ...b.colors, brand: '#abcdef' }, notes: 'Mine' }, none);
    brands.profile(b.id, 'problem', { text: 'My words' });
    brands.picture(b.id, 'found-picture-1.png', false);
    brands.save({ ...brands.get(b.id), logo: null }, none);
    b = await go({ id: b.id });
    assert.deepEqual([b.colors.brand, b.colors.ink, b.notes, b.profile.problem.text, b.profile.solution.text, b.design.pictures[0].keep, b.logo], ['#abcdef', '#111111', 'Mine', 'My words', 'Landing', false, null]);
    assert.equal(asked.length, 10);
  });

  test('a step that fails keeps the others, and only what is left is done again', async () => {
    fails.add('whom');
    let b = await go({ website: 'acme.com' });
    assert.deepEqual(research.view().steps.map((s) => s.state), ['done', 'done', 'failed', 'done', 'done', 'done']);
    assert.match(research.view().steps[2].note, /No whom/);
    assert.equal(b.colors.brand, '#00aa00');
    fails.clear();
    asked = [];
    b = await go({ id: b.id });
    assert.deepEqual(asked.map(([k]) => k), ['whom']);
    assert.equal(b.about, 'Makes rockets');
  });

  test('without the site nothing else is asked', async () => {
    fails.add('site');
    await go({ website: 'acme.com' });
    assert.deepEqual([asked.length, research.view().steps[0].state], [0, 'failed']);
  });

  test('stopped, it goes on later; and a brand can be put back as it was', async () => {
    const b = brands.save({ name: 'Old', website: 'acme.com', about: 'Before' }, none);
    // a brand from before this was kept has no word of what they set
    const file = path.join(home, 'brands.json');
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete d.brands[0].edited;
    fs.writeFileSync(file, JSON.stringify(d));
    const run = agent.run;
    agent.run = async (o) => (research.stop(), run(o));
    await go({ id: b.id });
    assert.equal(research.view().steps[1].state, 'next');
    agent.run = run;
    assert.equal((await go({ id: b.id })).about, 'Makes rockets');
    research.undo(b.id);
    const back = brands.get(b.id);
    assert.deepEqual([back.name, back.about, back.design, back.profile], ['Old', 'Before', null, null]);
    assert.equal(research.view().undo, false);
  });

  test('their Chrome is used for posts only once that is turned on', async () => {
    const b = await go({ website: 'acme.com' });
    assert.deepEqual(chrome, []);
    brands.watching(b.id, { social: true });
    await go({ id: b.id });
    assert.ok(chrome.includes('https://x.com/acme'));
  });

  test('never beside a look at the competitors', async () => {
    const b = brands.save({ name: 'A', website: 'acme.com' }, none);
    fs.mkdirSync(brands.folder(b.id), { recursive: true });
    fs.writeFileSync(path.join(brands.folder(b.id), 'watch.lock'), 'other');
    await assert.rejects(research.start({ id: b.id }), /Try again when it is done/);
    assert.equal(research.view().busy, false);
  });

  test('a found logo is copied when it is chosen, and a film gets the design, the pictures and whom it is for', async () => {
    let b = await go({ website: 'acme.com' });
    b = brands.save({ ...b, logo: 'found-logo-1.svg' }, none);
    assert.match(b.logo, /^logo/);
    assert.ok(brands.file(b.id, 'found-logo-1.svg'));
    const root = temp();
    putBrand(root, brands.snapshot(b.id));
    const words = fs.readFileSync(path.join(root, 'brand/BRAND.md'), 'utf8');
    for (const has of ['Falling', 'All its colours', 'public/brand/site/found-picture-1.png, 800 x 600: A rocket']) assert.ok(words.includes(has), has);
    assert.ok(fs.existsSync(path.join(root, 'public/brand/site/found-picture-1.png')));
  });
});

test('posts are counted: how often, how many views as a rule, and which did better', () => {
  const p = (day, views, title = 't') => ({ title, at: `2026-12-${day}T00:00:00.000Z`, views });
  const r = countPosts([p('01', 100), p('08', 120), p('15', 1000, 'hit'), { title: 'page', at: null, views: null, page: true }]);
  assert.deepEqual([r.posts, r.perWeek, r.usualViews, r.best.map((b) => b.title)], [3, 1, 120, ['hit']]);
  assert.deepEqual(countPosts([]), { posts: 0, perWeek: null, last: null, usualViews: null, best: [] });
});

test('two that need Python at once set it up one after the other', async () => {
  let [now, most] = [0, 0];
  const run = async (cmd, args) => {
    now++;
    most = Math.max(most, now);
    await new Promise((r) => setTimeout(r, 2));
    now--;
    if (args.includes('venv')) fs.mkdirSync(args.at(-1), { recursive: true });
    return { ok: args.includes('venv') || (args[1] ?? '').includes('assert') ? !(args[1] ?? '').includes('numpy') : fs.existsSync(path.join(home, 'python')), out: '' };
  };
  const home = temp();
  await Promise.all([findPython(home, run), findPython(home, run)]);
  assert.equal(most, 1);
});
