// Reads a company's own site in a hidden browser, signed out: what its pages really look like once drawn, and what they
// say. Everything here is measured in the page; no agent takes part. brand-design.mjs makes a brand's design of it.
import fs from 'node:fs';
import path from 'node:path';
import { takeScreens, turnedAway, withBrowser } from './browser.mjs';
import { SAFE } from './pages.mjs';
import { getPublic, tags, whole } from './web.mjs';

const MOST_PAGES = 8;
const AT_ONCE = 2;
const LIMIT = 120_000;
const [ROUND, ONE] = [45_000, 18_000]; // for all the pages after the first, and for one of them
const [MOST_LOGOS, MOST_PICTURES] = [8, 12];
const within = (ms, work) => Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('It took too long.')), ms).unref())]);
const TYPES = { 'image/avif': 'avif', 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/x-icon': null };
/** The pages worth a look beside the first, most telling first. */
const WORTH = [/\b(pricing|plans)\b/i, /\b(features?|product|platform|solutions?)\b/i, /\b(about|company|story|mission)\b/i, /\b(customers?|case-stud|stories|testimonials)\b/i, /\b(use-cases?|for-[a-z]+)\b/i, /\b(compare|vs|alternatives?)\b/i, /\b(blog|changelog|news)\b/i, /\b(docs|documentation|help)\b/i];

/** Runs in the page, so it is written as text there and holds nothing from outside. */
function collect() {
  const box = document.createElement('canvas');
  box.width = box.height = 1;
  const pen = box.getContext('2d', { willReadFrequently: true });
  const known = new Map();
  /** Any CSS colour as #rrggbb, null for one that is mostly see-through. */
  const hex = (c) => {
    if (!c || c === 'none') return null;
    if (!known.has(c)) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = '#000';
      pen.fillStyle = c;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      known.set(c, a < 128 ? null : `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`);
    }
    return known.get(c);
  };
  const words = (t, most) => (t ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
  const sizeOf = (el) => el.getBoundingClientRect();
  const seen = (el, s = getComputedStyle(el), r = sizeOf(el)) => r.width > 4 && r.height > 4 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  const behind = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const c = hex(getComputedStyle(e).backgroundColor);
      if (c) return c;
    }
    // a browser paints the whole page in the colour of its body, also where that ends
    return hex(getComputedStyle(document.body).backgroundColor) ?? '#ffffff';
  };
  const uses = {};
  const use = (what, c, n) => c && n > 0 && ((uses[c] ??= {})[what] = (uses[c][what] ?? 0) + n);

  // what lies behind the page, by looking at many points of it
  scrollTo(0, 0);
  for (let i = 0; i < 24; i++)
    for (let k = 0; k < 24; k++) {
      const el = document.elementFromPoint(((i + 0.5) * innerWidth) / 24, ((k + 0.5) * innerHeight) / 24);
      if (el) use('background', behind(el), 1);
    }

  const all = [...document.body.querySelectorAll('*')].slice(0, 6000);
  const styles = { button: {}, card: {}, input: {}, heading: {}, text: {}, link: {} };
  const px = (v) => Math.round(parseFloat(v) * 100) / 100 || 0;
  const face = (s) => ({ font: s.fontFamily.split(',')[0].replace(/["']/g, '').trim(), size: px(s.fontSize), weight: Number(s.fontWeight) || 400, spacing: s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing), line: s.lineHeight === 'normal' ? null : px(s.lineHeight) });
  const shape = (s) => ({
    background: hex(s.backgroundColor),
    gradient: /gradient\(/.test(s.backgroundImage) ? s.backgroundImage.slice(0, 300) : null,
    border: px(s.borderTopWidth) && s.borderTopStyle !== 'none' ? { width: px(s.borderTopWidth), style: s.borderTopStyle, color: hex(s.borderTopColor) ?? s.borderTopColor.slice(0, 60) } : null,
    radius: s.borderTopLeftRadius.endsWith('%') ? 999 : Math.min(999, px(s.borderTopLeftRadius)),
    shadow: s.boxShadow === 'none' ? null : s.boxShadow.slice(0, 240),
  });
  const keep = (role, style, n) => {
    const k = JSON.stringify(style);
    (styles[role][k] ??= { ...style, count: 0 }).count += n;
  };
  const gradients = {};
  for (const el of all) {
    const s = getComputedStyle(el);
    const r = sizeOf(el);
    if (el.closest('svg') || !seen(el, s, r)) continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join('').length;
    if (own) use('text', hex(s.color), own);
    const looks = shape(s);
    if (looks.border?.color) use('border', hex(s.borderTopColor), 1);
    if (looks.gradient && r.width > 60 && !/^repeating/.test(looks.gradient)) gradients[looks.gradient] = (gradients[looks.gradient] ?? 0) + 1;
    const tag = el.tagName;
    const pressed = tag === 'BUTTON' || el.getAttribute('role') === 'button' || (tag === 'A' && (looks.background || looks.gradient || looks.border) && r.height < 90 && r.width < 420 && el.innerText?.trim());
    if (pressed && r.height >= 24 && r.height < 90 && r.width > 40) {
      const filled = looks.background && looks.background !== behind(el.parentElement ?? el);
      if (filled) use('button', looks.background, 1);
      if (filled || looks.gradient || looks.border) keep('button', { ...looks, color: hex(s.color), ...face(s), height: Math.round(r.height), text: undefined }, 1);
    } else if (/^H[1-3]$/.test(tag) && own + (el.innerText?.trim().length ?? 0)) keep('heading', { tag, color: hex(s.color), ...face(s) }, 1);
    else if (tag === 'P' || tag === 'LI') own > 20 && keep('text', { color: hex(s.color), ...face(s) }, own);
    else if (tag === 'A' && own) use('link', hex(s.color), 1);
    else if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) && !/^(hidden|checkbox|radio|submit)$/.test(el.type)) keep('input', { ...looks, color: hex(s.color) }, 1);
    else if (/^(DIV|ARTICLE|SECTION|LI|FIGURE|A)$/.test(tag) && r.width >= 140 && r.width <= 900 && r.height >= 80 && r.height <= 900 && looks.radius < 80 && (looks.border || looks.shadow || (looks.radius && looks.background && looks.background !== behind(el.parentElement ?? el)))) {
      if (looks.background) use('card', looks.background, 1);
      keep('card', looks, 1);
    }
  }
  const top = (o, most) => Object.values(o).sort((a, b) => b.count - a.count).slice(0, most);

  // colours the site has names for
  const names = new Set();
  const read = (rules, deep = 0) => {
    for (const rule of rules) {
      if (rule.cssRules && deep < 3 && !rule.selectorText) read(rule.cssRules, deep + 1);
      if (rule.style && /:root|html|body|:host|\.(dark|light)/.test(rule.selectorText ?? '')) for (const p of rule.style) if (p.startsWith('--') && !p.startsWith('--tw-') && names.size < 600) names.add(p);
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      read(sheet.cssRules);
    } catch {
      // a sheet of another site cannot be read here
    }
  }
  const root = getComputedStyle(document.documentElement);
  const named = [...names].flatMap((n) => {
    const v = root.getPropertyValue(n).trim();
    return v && CSS.supports('color', v) && hex(v) ? [{ name: n, color: hex(v) }] : [];
  }).slice(0, 80);

  /** A drawing in the page as a file of its own, with the colours it is shown in. */
  const drawing = (svg) => {
    const r = sizeOf(svg);
    const copy = svg.cloneNode(true);
    const from = [svg, ...svg.querySelectorAll('*')];
    [copy, ...copy.querySelectorAll('*')].forEach((el, i) => {
      const s = getComputedStyle(from[i]);
      for (const p of ['fill', 'stroke']) if (s[p] && !s[p].startsWith('url(')) el.setAttribute(p, s[p] === 'none' ? 'none' : (hex(s[p]) ?? 'none'));
      for (const a of [...el.attributes]) if (/^on/i.test(a.name) || a.name === 'class' || a.name === 'style') el.removeAttribute(a.name);
    });
    for (const u of copy.querySelectorAll('use')) {
      const to = document.querySelector((u.getAttribute('href') ?? u.getAttribute('xlink:href') ?? '').match(/^#[\w-]+$/)?.[0] ?? 'nothing-here');
      if (!to) return null;
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = to.innerHTML;
      if (to.getAttribute('viewBox') && !copy.getAttribute('viewBox')) copy.setAttribute('viewBox', to.getAttribute('viewBox'));
      u.replaceWith(g);
    }
    copy.querySelectorAll('script, foreignObject, animate, set, a, image, style').forEach((e) => e.remove());
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    if (!copy.getAttribute('viewBox')) copy.setAttribute('viewBox', `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
    copy.setAttribute('width', String(Math.round(r.width * 4)));
    copy.setAttribute('height', String(Math.round(r.height * 4)));
    const text = new XMLSerializer().serializeToString(copy);
    return text.length < 200_000 ? text : null;
  };
  const home = (a) => {
    try {
      return a && new URL(a.href).origin === location.origin && /^\/([a-z]{2}(-[a-z]{2})?\/?)?$/i.test(new URL(a.href).pathname);
    } catch {
      return false;
    }
  };
  const called = (el) => /logo|brand|wordmark/i.test([el.getAttribute('class'), el.id, el.getAttribute('alt'), el.getAttribute('aria-label'), el.getAttribute('src'), el.closest('a')?.getAttribute('aria-label'), el.closest('a')?.getAttribute('class')].join(' '));
  const logos = [...document.querySelectorAll('svg, img')]
    .filter((el) => seen(el) && sizeOf(el).top < 200 && sizeOf(el).width < 500 && sizeOf(el).height < 160 && sizeOf(el).height >= 12)
    .map((el) => ({ el, rank: (home(el.closest('a')) ? 3 : 0) + (called(el) ? 2 : 0) + (el.closest('header, nav') ? 1 : 0) }))
    .filter((x) => x.rank >= 3)
    .sort((a, b) => b.rank - a.rank)
    // an arrow in the same menu is not a logo when something there is called one
    .filter((x, _, all) => x.rank === all[0].rank)
    .slice(0, 3)
    .flatMap(({ el }) => (el.tagName === 'IMG' ? [{ url: el.currentSrc || el.src, where: 'header', on: behind(el) }] : [{ svg: drawing(el), where: 'header', on: behind(el) }].filter((x) => x.svg)));

  const got = new Set();
  const pictures = [...document.images, ...document.querySelectorAll('video[poster]')]
    .map((el) => ({ url: el.poster || el.currentSrc || el.src, w: el.naturalWidth || Math.round(sizeOf(el).width), h: el.naturalHeight || Math.round(sizeOf(el).height), shown: Math.round(sizeOf(el).width * sizeOf(el).height), what: words(el.alt || el.getAttribute('aria-label') || el.closest('figure')?.querySelector('figcaption')?.textContent || el.closest('section, article')?.querySelector('h1, h2, h3')?.textContent, 120) }))
    .filter((p) => /^https?:/.test(p.url) && p.w >= 300 && p.h >= 180 && p.shown > 20_000 && !got.has(p.url) && got.add(p.url))
    .sort((a, b) => b.shown - a.shown)
    .slice(0, 12);

  const metas = [...document.querySelectorAll('meta[name], meta[property]')].map((m) => [m.getAttribute('property') ?? m.getAttribute('name'), m.content]);
  const share = Object.fromEntries(metas.filter(([n, v]) => /^(og:|twitter:|description$|theme-color$|keywords$|application-name$|article:)/i.test(n) && v).map(([n, v]) => [n.toLowerCase(), words(v, 500)]).slice(0, 40));
  const links = [...document.querySelectorAll('a[href]')].map((a) => ({ url: a.href.split('#')[0], text: words(a.innerText || a.getAttribute('aria-label'), 80), menu: Boolean(a.closest('header, nav, footer')) }));
  return {
    title: words(document.title, 200),
    lang: document.documentElement.lang || null,
    text: (document.body.innerText || '').slice(0, 12_000),
    images: pictures,
    share,
    data: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent.trim().slice(0, 3000)).slice(0, 4),
    headings: [...document.querySelectorAll('h1, h2, h3')].filter((h) => seen(h)).map((h) => words(h.innerText, 160)).filter(Boolean).slice(0, 40),
    actions: [...new Set([...document.querySelectorAll('button, a')].filter((b) => seen(b) && hex(getComputedStyle(b).backgroundColor)).map((b) => words(b.innerText, 50)).filter((t) => t.length > 2))].slice(0, 12),
    links,
    uses,
    styles: { button: top(styles.button, 4), card: top(styles.card, 4), input: top(styles.input, 2), heading: top(styles.heading, 6), text: top(styles.text, 3) },
    gradients: Object.entries(gradients).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([g]) => g),
    named,
    logos,
  };
}
const COLLECT = `(${collect})()`;
const GROUND = `(() => { const box = document.createElement('canvas').getContext('2d'); const hex = (c) => { box.clearRect(0, 0, 1, 1); box.fillStyle = c; box.fillRect(0, 0, 1, 1); const d = box.getImageData(0, 0, 1, 1).data; return d[3] < 128 ? null : '#' + [d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, '0')).join(''); }; let e = document.elementFromPoint(6, innerHeight / 2) || document.body; while (e && !hex(getComputedStyle(e).backgroundColor)) e = e.parentElement; const h = document.querySelector('h1, h2, p'); return { ground: e ? hex(getComputedStyle(e).backgroundColor) : '#ffffff', ink: h ? hex(getComputedStyle(h).color) : null }; })()`;

const plain = (u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase();
/** The pages of the same site worth a look, from the links of its first one. Exported for the tests. */
export function pagesWorth(links, from, most = MOST_PAGES - 1) {
  const host = new URL(from).hostname.replace(/^www\./, '');
  const own = links.filter((l) => {
    try {
      const u = new URL(l.url);
      // a part of the site can live on a name of its own, such as docs.
      return /^https?:$/.test(u.protocol) && (u.hostname.replace(/^www\./, '') === host || u.hostname.endsWith(`.${host}`)) && !/\.(pdf|zip|png|jpe?g|svg|xml|dmg|exe)$/i.test(u.pathname) && !/\b(login|signin|sign-in|signup|sign-up|register|auth|account|terms|privacy|legal|cookie)/i.test(u.pathname) && plain(l.url) !== plain(from);
    } catch {
      return false;
    }
  });
  const seen = new Set();
  const picked = [];
  for (const like of WORTH) {
    const hit = own.filter((l) => !seen.has(plain(l.url)) && like.test(`${new URL(l.url).hostname.split('.')[0]} ${new URL(l.url).pathname}`)).sort((a, b) => new URL(a.url).pathname.length - new URL(b.url).pathname.length)[0];
    if (hit) seen.add(plain(hit.url)) && picked.push(hit.url);
  }
  return picked.slice(0, most);
}

const CHANNEL = { youtube: /^(www\.)?youtube\.com\/(@|c\/|channel\/|user\/)[\w.%-]+/i, x: /^(www\.)?(x|twitter)\.com\/(?!intent|share|home|search|hashtag)[\w]+/i, linkedin: /^(www\.|[a-z]{2}\.)?linkedin\.com\/(company|showcase|school|in)\/[^/?#]+/i, instagram: /^(www\.)?instagram\.com\/(?!p\/|reel\/)[\w.]+/i };
/**
 * The accounts a site links to: { youtube, x, linkedin, instagram }, null for one it does not. A site also links to posts
 * and accounts of others, so one has to carry the name of the site (`from`), or be the only one there is.
 */
export function channelsIn(urls, from) {
  const word = new URL(from).hostname.replace(/^www\./, '').split('.').slice(0, -1).pop()?.toLowerCase() ?? '';
  const bare = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.fromEntries(
    Object.entries(CHANNEL).map(([k, like]) => {
      const all = [...new Set(urls.filter((u) => !/\/status\//.test(u)).map((u) => like.exec(u.replace(/^https?:\/\//i, ''))?.[0]).filter(Boolean))];
      // a company's own page before a person's
      const named = all.filter((u) => bare(u.split('/').pop()).includes(bare(word))).sort((a, b) => Number(/\/in\//.test(a)) - Number(/\/in\//.test(b)));
      const one = named[0] ?? (all.length === 1 ? all[0] : null);
      return [k, one && `https://${one}`];
    }),
  );
}

/** Fetches pictures into `dir`: each of `list` as it was, with the `file` it is kept in. One that cannot be had is left out. */
async function fetchPictures(list, dir, name, { get, signal }) {
  const got = await Promise.all(
    list.map(async (p, i) => {
      let [ext, bytes] = ['svg', p.svg && Buffer.from(p.svg)];
      if (!bytes) {
        const r = await get(p.url, { signal, most: 2.9e6 }).catch(() => null);
        ext = r && TYPES[r.type];
        bytes = r?.bytes;
        if (!ext || !(bytes?.length > 100)) return null;
      }
      const file = `${name}-${i + 1}.${ext}`;
      fs.writeFileSync(path.join(dir, file), bytes);
      const { svg: _, ...rest } = p;
      return { ...rest, file };
    }),
  );
  return got.filter(Boolean);
}

/**
 * Looks round a site: { url, title, lang, share, data, pages, channels, logos, pictures, screens, scheme }, with every
 * file in `dir`. `check`, `get` and `blocked` replace what goes out to the web, in tests.
 */
export async function crawlSite({ url, browser, dir, signal, say, get = getPublic, check, blocked }) {
  const mustBePublic = check ?? (await import(SAFE)).mustBePublic;
  await mustBePublic(url);
  fs.mkdirSync(dir, { recursive: true });
  const late = AbortSignal.timeout(LIMIT);
  const stop = signal ? AbortSignal.any([signal, late]) : late;
  const host = new URL(url).hostname;
  const found = await withBrowser({ browser, signal: stop, blocked }, async (open) => {
    const tab = await open();
    if (!(await tab.go(url))) throw new Error(`${host} does not let programs read it. Fill in your brand by hand.`);
    const screens = await takeScreens(tab, dir, 3, 'found-screen'); // going down the page also brings in what loads late
    const first = await tab.read(COLLECT);
    if (turnedAway(first)) throw new Error(`${host} does not let programs read it. Fill in your brand by hand.`);
    const at = await tab.read('location.href');
    // the same page for someone who likes the other kind of screen
    const now = await tab.read(GROUND);
    let other = null;
    for (const value of ['dark', 'light']) {
      await tab.page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
      await new Promise((r) => setTimeout(r, 400));
      const is = await tab.read(GROUND);
      if (is?.ground && now?.ground && is.ground !== now.ground) other = is;
    }
    await tab.close();
    const pages = [{ url: at, ...first }];
    const left = pagesWorth(first.links, at);
    const until = Date.now() + ROUND;
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        while (left.length && !stop.aborted && Date.now() < until) {
          const next = left.shift();
          say?.(`Reading ${plain(next).slice(0, 60)}`);
          let more = null;
          try {
            await mustBePublic(next);
            await within(ONE, (async () => {
              more = await open();
              if (!(await more.go(next, 8000))) return;
              const got = await more.read(COLLECT);
              if (!turnedAway(got)) pages.push({ url: next, ...got });
            })());
          } catch {
            // one page less: the first one is what matters
          } finally {
            void more?.close(); // one that is stuck holds nobody up
          }
        }
      }),
    );
    return { at, first, pages, screens, other };
  });
  if (signal?.aborted) throw new Error('Stopped.');
  const { at, first, pages, screens, other } = found;

  say?.('Collecting its logos and pictures');
  // the icons are in the page as it is sent, and what the browser made of the rest is known already
  const html = await get(at, { signal }).then((r) => r.bytes.toString('utf8'), () => '');
  const rels = tags(html, 'link').filter((l) => l.href);
  const icons = rels.filter((l) => /\b(icon|apple-touch-icon|mask-icon)\b/i.test(l.rel ?? '')).map((l) => ({ url: whole(l.href, at), where: 'icon', rank: /svg/i.test(`${l.type ?? ''} ${l.href}`) ? 1e4 : /apple/i.test(l.rel) ? 180 : parseInt(l.sizes ?? '0', 10) || 0 }));
  const manifest = rels.find((l) => /\bmanifest\b/i.test(l.rel ?? ''));
  const listed = manifest ? await get(whole(manifest.href, at), { signal }).then((r) => JSON.parse(r.bytes.toString('utf8')).icons ?? [], () => []) : [];
  for (const i of Array.isArray(listed) ? listed : []) icons.push({ url: whole(String(i?.src ?? ''), whole(manifest.href, at)), where: 'icon', rank: parseInt(i?.sizes ?? '0', 10) || 0 });
  const written = pages.flatMap((p) => p.data).flatMap((d) => /"logo"\s*:\s*(?:\{[^}]*"url"\s*:\s*)?"([^"]+)"/.exec(d)?.[1] ?? []).map((u) => ({ url: whole(u, at), where: 'search results' }));
  const once = new Set();
  const fresh = (p) => (p.svg ? !once.has(p.svg) && once.add(p.svg) : p.url && !once.has(p.url) && once.add(p.url));
  // an icon comes in many sizes under one name: the best of them is enough, and not the one made to be cut round
  const named = new Set();
  const sameName = (u) => u.split(/[?#]/)[0].split('/').pop().replace(/\.\w+$/, '').replace(/maskable|apple|touch|precomposed|[^a-z]/gi, '').replace(/x$/i, '').toLowerCase();
  const best = [...written, ...icons.sort((a, b) => /maskable/i.test(a.url) - /maskable/i.test(b.url) || b.rank - a.rank).map(({ rank: _, ...i }) => i)].filter((i) => i.url && !named.has(sameName(i.url)) && named.add(sameName(i.url)));
  const wanted = [...first.logos, ...best].filter(fresh).slice(0, MOST_LOGOS);
  const shown = pages.flatMap((p) => p.images.map((i) => ({ ...i, page: p.url }))).filter(fresh).sort((a, b) => b.shown - a.shown).slice(0, MOST_PICTURES);
  const card = whole(first.share['og:image'] ?? first.share['twitter:image'] ?? '', at);
  const [logos, pictures, [share]] = await Promise.all([fetchPictures(wanted, dir, 'found-logo', { get, signal }), fetchPictures(shown, dir, 'found-picture', { get, signal }), fetchPictures((first.share['og:image'] ?? first.share['twitter:image']) && card ? [{ url: card }] : [], dir, 'found-share', { get, signal })]);
  return {
    url: at,
    title: first.title,
    lang: first.lang,
    share: { ...first.share, file: share?.file ?? null },
    data: pages.flatMap((p) => p.data).slice(0, 4),
    channels: channelsIn(pages.flatMap((p) => p.links.map((l) => l.url)), at),
    blog: pages.flatMap((p) => p.links).find((l) => /\/(blog|changelog|news)\/?$/i.test(l.url.split(/[?#]/)[0]))?.url ?? null,
    other,
    pages: pages.map(({ links: _, images: __, logos: ___, data: ____, ...p }) => p),
    logos,
    pictures: pictures.map(({ url, file, w, h, what, page }) => ({ url, file, w, h, what, page })),
    screens: screens.map((s) => path.basename(s)),
  };
}
