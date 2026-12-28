// Reads public pages as text, without a browser: enough for a feed, a blog's list of posts and a site's stylesheets.
import { SAFE } from './pages.mjs';

const MOST = 3e6;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '-', ndash: '-', hellip: '...', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"' };
const point = (n) => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '');
export const decode = (t) => t.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (all, hex, dec, name) => (hex ? point(parseInt(hex, 16)) : dec ? point(Number(dec)) : (ENTITIES[name.toLowerCase()] ?? all)));
export const words = (html) => decode(html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** The attributes of each tag of a kind. */
export const tags = (html, name) => [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map((m) => Object.fromEntries([...m[1].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map((a) => [a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? '')])));
/** An address on a page as a whole one, or null. */
export const whole = (href, base) => {
  try {
    const u = new URL(href, base);
    return /^https?:$/.test(u.protocol) ? u.href : null;
  } catch {
    return null;
  }
};

/** What is at a public address: { url, type, bytes }. Throws words for the person. */
export async function getPublic(url, { signal, most = MOST } = {}) {
  const { fetchPublic } = await import(SAFE);
  const late = AbortSignal.timeout(15_000);
  const { hostname: host } = new URL(url);
  let r;
  try {
    r = await fetchPublic(url, { signal: signal ? AbortSignal.any([signal, late]) : late, headers: { 'user-agent': 'Mozilla/5.0 (compatible; LaunchXd)', accept: '*/*' } });
  } catch (e) {
    throw new Error(late.aborted ? `${host} took too long to answer.` : /public internet/.test(e.message) ? e.message : `${host} could not be reached.`);
  }
  if ([401, 403, 407, 429, 451, 999].includes(r.status)) throw new Error(`${host} does not let programs read it.`);
  if (!r.ok) throw new Error(`${host} answered ${r.status}.`);
  const parts = [];
  let size = 0;
  for await (const d of r.body ?? []) {
    size += d.length;
    if (size > most) {
      if (most < MOST) throw new Error('That file is too large.');
      break; // the start of a page is enough
    }
    parts.push(d);
  }
  return { url: r.url || url, type: (r.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), bytes: Buffer.concat(parts) };
}
