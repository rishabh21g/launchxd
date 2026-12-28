// Whom a brand is for and how it speaks: what the research found out, or the person wrote. A claim carries the pages it
// comes from; one without any is a guess, and is shown as one.
const line = (t, most) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const lines = (t, most) => String(t ?? '').replace(/\r/g, '').trim().slice(0, most);
const list = (v) => (Array.isArray(v) ? v : []);
const links = (v) => [...new Set(list(v).filter((u) => typeof u === 'string' && /^https?:\/\/[^\s"'<>]{3,900}$/.test(u)))].slice(0, 5);

export const CLAIMS = ['problem', 'solution', 'positioning', 'voice', 'posting'];
const claim = (c, most = 700) => (c && lines(c.text, most) ? { text: lines(c.text, most), sources: links(c.sources) } : null);
const some = (v, n, most) => list(v).map((t) => line(t, most)).filter(Boolean).slice(0, n);
const customer = (c) => (c && line(c.role, 120) ? { role: line(c.role, 120), company: line(c.company, 200), pains: some(c.pains, 4, 220), triggers: some(c.triggers, 3, 220), words: some(c.words, 6, 80), sources: links(c.sources) } : null);

/** A profile from any value: every part is there, null or empty when nothing is known. */
export const cleanProfile = (p) => ({
  ...Object.fromEntries(CLAIMS.map((k) => [k, claim(p?.[k])])),
  features: list(p?.features).map((f) => claim(f, 240)).filter(Boolean).slice(0, 8),
  customers: list(p?.customers).map(customer).filter(Boolean).slice(0, 4),
});
export const hasProfile = (p) => Boolean(p && (CLAIMS.some((k) => p[k]) || p.features.length || p.customers.length));

const plain = (u) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();
/** Leaves only the sources that were really read. `value` is anything that holds `sources` somewhere. */
export function onlySeen(value, seen) {
  const real = new Set(seen.map(plain));
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'sources' ? list(x).filter((u) => typeof u === 'string' && real.has(plain(u))) : walk(x)]));
  };
  return walk(value);
}

/** The profile in words, for the agents that make films and ideas. */
export function profileLines(p) {
  if (!hasProfile(p)) return [];
  const names = { problem: 'The problem', solution: 'How it solves it', positioning: 'Where it stands', voice: 'How it speaks', posting: 'How it posts now' };
  const say = (k) => p[k] && `- **${names[k]}:** ${line(p[k].text, 700)}`;
  return [
    say('problem'),
    say('solution'),
    ...(p.features.length ? [`- **What it does:** ${p.features.map((f) => line(f.text, 240)).join('; ')}`] : []),
    ...p.customers.map((c) => `- **Made for:** ${[c.role, c.company].filter(Boolean).join(', ')}${c.pains.length ? `. Struggles with: ${c.pains.join('; ')}` : ''}${c.words.length ? `. Says: ${c.words.map((w) => `"${w}"`).join(', ')}` : ''}`),
    say('positioning'),
    say('voice'),
  ].filter(Boolean);
}
