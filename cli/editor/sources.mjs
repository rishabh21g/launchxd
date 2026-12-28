// What a competitor posted lately, one reader for each channel. Each gives back posts as { url, title, text, at, views },
// newest first, or throws words for the person. A site that turns it away is reported, never worked around.
import { postsInChrome } from './chrome.mjs';
import { runner } from './proc.mjs';
import { findPython } from './python.mjs';
import { getPublic, tags, whole, words } from './web.mjs';

const MOST = 15;
const NEWS = /\/(blog|news|newsroom|changelog|posts?|updates?|releases?|articles?|stories|insights|whats-new)(\/|$)/i;
const LIST = /\/(blog|news|newsroom|changelog|updates?|releases?|articles|stories|insights|whats-new)\/?$/i;
const FEW = 3;
const FEED = /<(rss|feed|rdf:RDF)\b/i;

const cut = (t, n) => (t.length > n ? `${t.slice(0, n - 3).trimEnd()}...` : t);
const day = (t) => {
  const at = t ? new Date(t) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toISOString() : null;
};
const post = ({ url, title = '', text = '', at = null, views = null }) => ({ url, title: cut(title.replace(/\s+/g, ' ').trim(), 200), text: cut(text.replace(/\s+/g, ' ').trim(), 500), at: day(at), views: Number.isFinite(views) ? views : null });
const plain = (t) => words(words(t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'))); // a feed holds HTML written as text

/** Exported for the tests. */
export function readFeed(xml, base) {
  const parts = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  const one = (p, ...names) => names.map((n) => new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`, 'i').exec(p)?.[1]).find(Boolean) ?? '';
  return parts
    .map((p) => {
      const links = tags(p, 'link');
      const link = (links.find((l) => l.href && (!l.rel || l.rel === 'alternate')) ?? links.find((l) => l.href))?.href ?? plain(one(p, 'link', 'guid'));
      return post({ url: whole(link, base), title: plain(one(p, 'title')), text: plain(one(p, 'description', 'summary', 'content', 'content:encoded')), at: one(p, 'pubDate', 'published', 'dc:date', 'updated').trim() });
    })
    .filter((x) => x.url && x.title)
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''))
    .slice(0, MOST);
}

/** The posts a page links to: under a blog's kind of address, on the same site. Exported for the tests. */
export function readLinks(html, base) {
  const host = new URL(base).hostname.replace(/^www\./, '');
  const seen = new Map();
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const url = whole(tags(`<a${m[1]}>`, 'a')[0]?.href ?? '', base)?.split('#')[0];
    if (!url) continue;
    const u = new URL(url);
    const under = NEWS.exec(u.pathname);
    // the list itself is not a post, nor are its categories and pages
    if (!under || !u.hostname.endsWith(host) || u.pathname.slice(under.index + under[0].length).replace(/\/+$/, '') === '' || /\/(tags?|category|categories|authors?|page)\//i.test(u.pathname)) continue;
    const title = words(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/i.exec(m[2])?.[1] ?? m[2]);
    if (title.length >= 12 && (seen.get(url)?.length ?? 0) < title.length) seen.set(url, title);
  }
  return [...seen].slice(0, MOST).map(([url, title]) => post({ url, title }));
}

const text = (r) => r.bytes.toString('utf8');
async function site(url, { get, signal }) {
  const page = await get(url, { signal });
  const html = text(page);
  if (FEED.test(html.slice(0, 2000))) return readFeed(html, page.url);
  const feedOf = async (h, base) => {
    const link = tags(h, 'link').find((l) => /alternate/i.test(l.rel ?? '') && /application\/(rss|atom)\+xml/i.test(l.type ?? '') && l.href);
    const at = link && whole(link.href, base);
    return at ? readFeed(text(await get(at, { signal })), at) : [];
  };
  const posts = async (h, base) => {
    const fed = await feedOf(h, base).catch(() => []); // the page itself may still list them
    return fed.length ? fed : readLinks(h, base);
  };
  let found = await posts(html, page.url);
  if (found.length < FEW) {
    // a home page often only points to its blog, with a post or two
    const { hostname } = new URL(page.url);
    const list = tags(html, 'a').map((a) => whole(a.href ?? '', page.url)?.split('#')[0]).find((u) => u && new URL(u).hostname.endsWith(hostname.replace(/^www\./, '')) && LIST.test(new URL(u).pathname));
    const more = list && list !== page.url ? await get(list, { signal }).then((r) => posts(text(r), r.url), () => []) : [];
    if (more.length > found.length) found = more;
  }
  // what the page itself says: a new headline is news too, so its words are a part of its address here
  const title = words(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? '') || words(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
  const about = tags(html, 'meta').find((m) => /^(og:)?description$/i.test(m.name ?? m.property ?? ''))?.content ?? '';
  if (!found.length && !title) throw new Error('No posts could be found there. Its words may only show in a browser.');
  return [...(title ? [{ ...post({ url: page.url, title, text: about }), page: true }] : []), ...found];
}

/** Lines of yt-dlp as posts. Exported for the tests. */
export const readVideos = (rows) =>
  rows
    .flatMap((l) => {
      try {
        const v = JSON.parse(l);
        return v.id && v.title && /^[\w-]{6,20}$/.test(v.id) ? [post({ url: `https://www.youtube.com/watch?v=${v.id}`, title: v.title, text: v.description ?? '', at: v.timestamp ? v.timestamp * 1000 : null, views: v.view_count })] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => (b.at ?? '').localeCompare(a.at ?? ''));
async function youtube(url, { home, signal, say, python = findPython }) {
  const run = runner(signal, home);
  const py = await python(home, run, () => say?.('Setting up the tools that read YouTube'));
  const base = url.split(/[?#]/)[0].replace(/\/(videos|shorts|streams|featured|playlists|about)?\/*$/, '');
  const rows = [];
  // a channel without Shorts gives an error for that half only
  const r = await run(py, ['-m', 'yt_dlp', '--ignore-config', '--flat-playlist', '--dump-json', '--playlist-end', String(MOST), '--ignore-errors', '--no-warnings', '--extractor-args', 'youtubetab:approximate_date', '--', `${base}/videos`, `${base}/shorts`], { line: (l) => l.startsWith('{') && rows.push(l) > 0 });
  const found = readVideos(rows);
  if (!found.length && !signal?.aborted) throw new Error(r.ok ? 'The channel has no videos.' : /404|does not exist/i.test(r.all) ? 'There is no channel at this link.' : `The channel could not be read. ${r.out.split('\n').at(-1)}`);
  return found;
}

/** The page of a company or a person on LinkedIn that lists what they posted. */
const postsPage = (url) => {
  const u = new URL(url);
  const m = /^\/(company|showcase|school|in)\/[^/]+/.exec(u.pathname);
  return /linkedin\.com$/.test(u.hostname) && m ? `${u.origin}${m[0]}/${m[1] === 'in' ? 'recent-activity/all' : 'posts'}/` : `${u.origin}${u.pathname}`;
};
async function social(url, { home, signal, say, chrome = postsInChrome }) {
  const page = postsPage(url);
  const host = (u) => new URL(u).hostname.replace(/^www\./, '');
  const posts = await chrome({ url: page, cwd: home, signal, onStep: say });
  return (Array.isArray(posts) ? posts : [])
    .filter((p) => typeof p?.text === 'string' && p.text.trim())
    .slice(0, 10)
    .map((p) => {
      const own = p.url ? whole(p.url, page) : null;
      const linked = own && host(own) === host(page) && own !== page;
      return { ...post({ url: linked ? own.split(/[?#]/)[0] : page, title: cut(p.text, 100), text: p.text, at: p.date, views: p.views }), ...(linked ? {} : { page: true }) };
    });
}

export const SOCIAL = ['x', 'linkedin', 'instagram'];
/** The newest posts of one link. `tools` ({ get, python, chrome }) replaces what goes out to the web, in tests. */
export const readSource = (channel, url, { home, signal, say, tools = {} }) =>
  channel === 'site' ? site(url, { signal, get: tools.get ?? getPublic }) : channel === 'youtube' ? youtube(url, { home, signal, say, python: tools.python }) : social(url, { home, signal, say, chrome: tools.chrome });
