// Filling in a brand from its site: what is read there, what the agent may do for it, and what becomes of what it says. The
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
import { createBrands, putBrand } from '../editor/brands.mjs';
import { anyBrowser, withBrowser } from '../editor/browser.mjs';
import { findPython } from '../editor/python.mjs';
import { createResearch } from '../editor/research.mjs';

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
  test('looking at pictures has one tool, and words only has none', () => {
    const args = claudeArgs({ tools: false, only: 'pictures', schema: { type: 'object' } });
    assert.equal(args[args.indexOf('--tools') + 1], 'Read');
    for (const a of ['--restricted', '--strict-mcp-config', '--json-schema']) assert.ok(args.includes(a), a);
    assert.equal(args[args.indexOf('--permission-mode') + 1], 'dontAsk');
    const plain = claudeArgs({ tools: false });
    assert.equal(plain[plain.indexOf('--tools') + 1], '');
    assert.ok(!plain.includes('--allowedTools') && !plain.includes('--settings'));
  });
  test('an answer in the shape that was asked for is read', () => {
    const r = claudeReader({ cwd: '/' });
    r.line(JSON.stringify({ type: 'result', subtype: 'success', result: '{}', structured_output: { ok: 1 } }));
    assert.deepEqual([r.out.ok, r.out.answer], [true, { ok: 1 }]);
  });
});

describe('reading a brand’s site', () => {
  const site = { url: 'https://acme.com/', title: 'Acme', share: {}, data: [], channels: { youtube: null, x: 'https://x.com/acme', linkedin: null, instagram: null }, blog: 'https://acme.com/blog', other: null, screens: ['found-screen-1.jpg'], logos: [{ file: 'found-logo-1.svg', where: 'header', on: '#ffffff' }], pictures: [{ file: 'found-picture-1.png', url: 'https://acme.com/a.png', what: '', w: 800, h: 600 }], pages: [{ url: 'https://acme.com/', title: 'Acme', text: 'Rockets', headings: [], named: [{ name: '--x', color: '#00aa00' }], gradients: [], styles: {}, uses: { '#ffffff': { background: 100 }, '#111111': { text: 900 }, '#ff0000': { button: 9 } } }] };
  const LOOKS = { name: 'Acme', about: 'Makes rockets', audience: 'pilots', colors: { brand: '#00aa00', accent: '#123456', ground: '#ffffff', ink: '#111111' }, heading: 'serif', body: 'geist', visuals: ['type'], pace: 'fast', notes: 'Calm.', pictures: [{ file: 'found-picture-1.png', what: 'A rocket', use: true }] };
  let home, brands, asked, fails, research, agent;
  const open = () => {
    const crawl = async ({ dir }) => {
      if (fails.has('site')) throw new Error('It is down.');
      fs.mkdirSync(dir, { recursive: true });
      for (const f of ['found-screen-1.jpg', 'found-logo-1.svg', 'found-picture-1.png']) fs.writeFileSync(path.join(dir, f), f);
      return structuredClone(site);
    };
    agent = {
      sees: true,
      run: async (o) => {
        asked.push(o);
        return fails.has('design') ? { ok: false, error: 'No design.' } : { ok: true, text: '', answer: structuredClone(LOOKS) };
      },
    };
    research = createResearch({ brands, agent, emit: () => {}, browser: () => null, signal: new AbortController().signal, tools: { crawl } });
  };
  const go = async (o) => {
    const { id } = await research.start(o);
    await research.settled();
    return brands.get(id);
  };
  beforeEach(() => {
    [home, asked, fails] = [temp(), [], new Set()];
    brands = createBrands(home);
    open();
  });
  const file = () => path.join(home, 'brands.json');
  const change = (f) => {
    const d = JSON.parse(fs.readFileSync(file(), 'utf8'));
    f(d.brands[0]);
    fs.writeFileSync(file(), JSON.stringify(d));
  };

  test('begins from a website alone and fills in the brand, with only what was really there', async () => {
    const b = await go({ website: 'acme.com' });
    assert.deepEqual([b.name, b.about, b.audience, b.colors, b.fonts.heading.kit, b.pace, b.logo], ['Acme', 'Makes rockets', 'pilots', { brand: '#00aa00', accent: null, ground: '#ffffff', ink: '#111111' }, 'serif', 'fast', 'logo.svg']);
    assert.deepEqual(research.view().steps.map((s) => [s.id, s.state]), [['site', 'done'], ['design', 'done']]);
    assert.deepEqual(asked.map((o) => [o.only, o.tools]), [['pictures', false]]); // it never gets to the web
    assert.ok(brands.file(b.id, 'found-picture-1.png'));
    assert.equal(brands.file(b.id, 'research.json'), null);
  });

  test('what the person set stays through another reading, a turned down picture too', async () => {
    let b = await go({ website: 'acme.com' });
    b = brands.save({ ...b, colors: { ...b.colors, brand: '#abcdef' }, notes: 'Mine' }, none);
    brands.picture(b.id, 'found-picture-1.png', false);
    brands.save({ ...brands.get(b.id), logo: null }, none);
    b = await go({ id: b.id });
    assert.deepEqual([b.colors.brand, b.colors.ink, b.notes, b.design.pictures[0].keep, b.logo], ['#abcdef', '#111111', 'Mine', false, null]);
    assert.equal(asked.length, 2);
  });

  test('a step that fails keeps the other, and only it is done again', async () => {
    fails.add('design');
    let b = await go({ website: 'acme.com' });
    assert.deepEqual(research.view().steps.map((s) => s.state), ['done', 'failed']);
    assert.match(research.view().steps[1].note, /No design/);
    fails.clear();
    fails.add('site'); // it is not read again
    b = await go({ id: b.id });
    assert.deepEqual([b.about, research.view().steps.map((s) => s.state)], ['Makes rockets', ['done', 'done']]);
  });

  test('without the site nothing else is asked', async () => {
    fails.add('site');
    await go({ website: 'acme.com' });
    assert.deepEqual([asked.length, research.view().steps[0].state], [0, 'failed']);
  });

  test('stopped, it goes on later; and a brand can be put back as it was', async () => {
    const b = brands.save({ name: 'Old', website: 'acme.com', about: 'Before' }, none);
    change((d) => delete d.edited); // a brand from before this was kept has no word of what they set
    const run = agent.run;
    agent.run = async (o) => (research.stop(), run(o));
    await go({ id: b.id });
    assert.equal(research.view().steps[1].state, 'next');
    agent.run = run;
    assert.equal((await go({ id: b.id })).about, 'Makes rockets');
    research.undo(b.id);
    const back = brands.get(b.id);
    assert.deepEqual([back.name, back.about, back.design], ['Old', 'Before', null]);
    assert.equal(research.view().undo, false);
  });

  test('what LaunchXd Pro and earlier versions keep outlasts all that is done here', async () => {
    const { id } = brands.save({ name: 'Mine', website: 'acme.com' }, none);
    const pro = { competitors: [{ id: 'c', name: 'Bolt', links: { site: 'https://bolt.com/', tiktok: 'https://tiktok.com/@bolt' } }], profile: { problem: { text: 'Falling', sources: [] } }, daily: false, social: true, niche: ['rockets'], channels: { x: 'https://x.com/acme' } };
    change((d) => (Object.assign(d, pro), (d.fonts.body = { kit: 'grotesk', name: 'Sohne', file: null }), d.edited.push('profile.problem', 'fonts.body')));
    const found = { suggested: [{ name: 'Other' }], dismissed: ['https://no.com/'], posting: { gaps: ['Stories'] } };
    fs.mkdirSync(brands.folder(id), { recursive: true });
    fs.writeFileSync(path.join(brands.folder(id), 'research.json'), JSON.stringify({ version: 1, at: 'then', steps: { site: { state: 'done' }, design: { state: 'done' }, customers: { state: 'done' }, ideas: { state: 'done' } }, ...found }));
    fs.writeFileSync(path.join(brands.folder(id), 'watch.json'), '{"ideas":[1]}');

    brands.save({ ...brands.get(id), notes: 'New' }, none);
    brands.use(id);
    await go({ id });
    brands.picture(id, 'found-picture-1.png', false);
    research.undo(id);
    await go({ id });

    const b = JSON.parse(fs.readFileSync(file(), 'utf8')).brands[0];
    assert.deepEqual(Object.fromEntries(Object.keys(pro).map((k) => [k, b[k]])), pro);
    assert.deepEqual([b.notes, b.about, b.fonts.body, b.edited.includes('profile.problem')], ['New', 'Makes rockets', { kit: 'grotesk', name: 'Sohne', file: null }, true]);
    const r = JSON.parse(fs.readFileSync(path.join(brands.folder(id), 'research.json'), 'utf8'));
    assert.deepEqual([r.suggested, r.dismissed, r.posting, r.steps.customers, r.steps.ideas], [found.suggested, found.dismissed, found.posting, { state: 'done' }, { state: 'done' }]);
    assert.equal(fs.readFileSync(path.join(brands.folder(id), 'watch.json'), 'utf8'), '{"ideas":[1]}');
    assert.equal(brands.more(id), true); // so the page can say what a delete takes along
  });

  test('two are never at work on one brand', async () => {
    const b = brands.save({ name: 'A', website: 'acme.com' }, none);
    fs.mkdirSync(brands.folder(b.id), { recursive: true });
    fs.writeFileSync(path.join(brands.folder(b.id), 'watch.lock'), 'other');
    await assert.rejects(research.start({ id: b.id }), /Try again when it is done/);
    assert.equal(research.view().busy, false);
  });

  test('a found logo is copied when it is chosen, and a film gets the design and the pictures', async () => {
    let b = await go({ website: 'acme.com' });
    b = brands.save({ ...b, logo: 'found-logo-1.svg' }, none);
    assert.match(b.logo, /^logo/);
    assert.ok(brands.file(b.id, 'found-logo-1.svg'));
    const root = temp();
    putBrand(root, brands.snapshot(b.id));
    const words = fs.readFileSync(path.join(root, 'brand/BRAND.md'), 'utf8');
    for (const has of ['Makes rockets', 'All its colours', 'public/brand/site/found-picture-1.png, 800 x 600: A rocket']) assert.ok(words.includes(has), has);
    assert.ok(fs.existsSync(path.join(root, 'public/brand/site/found-picture-1.png')));
  });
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
