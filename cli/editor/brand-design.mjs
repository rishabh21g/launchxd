// A brand's design, from what was measured on its site (brand-crawl.mjs): which colours it uses for what, how its corners,
// borders and shadows are, how it sets type. It is counted here, not guessed, and cleaned here whenever it is read.
import { color } from './styles.mjs';

const USES = { background: 'Background', card: 'Cards', button: 'Buttons', text: 'Text', link: 'Links', border: 'Borders' };
const SHAPES = ['button', 'card', 'input'];
const line = (t, most) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const list = (v) => (Array.isArray(v) ? v : []);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const apart = (a, b) => Math.hypot(...rgb(a).map((n, i) => n - rgb(b)[i]));
const vivid = (c) => Math.max(...rgb(c)) - Math.min(...rgb(c));
const number = (v, most) => (Number.isFinite(v) ? Math.round(Math.min(most, Math.max(-most, v)) * 100) / 100 : null);
/** CSS that is only colours and lengths: a value of a stranger's page must not carry anything else into a film. */
const css = (v, most = 240) => (typeof v === 'string' && v.length <= most && /^[\w\s.,#%()/+-]+$/.test(v) && !/url|image\(|expression/i.test(v) ? v : null);
/** A shadow without the parts of it that nobody can see. */
export const realShadow = (v) => {
  const parts = String(v ?? '').split(/,(?![^(]*\))/).map((p) => p.trim()).filter((p) => p && !/(?:,\s*|\/\s*)0(?:\.0+)?%?\)/.test(p) && !/^transparent/.test(p));
  return css(parts.join(', '));
};

/** Colours that look the same become the one used most. Each with what it is for, most used first. */
function paletteOf(pages) {
  const all = new Map();
  pages.forEach((p, i) => {
    for (const [hex, uses] of Object.entries(p.uses ?? {})) {
      const c = color(hex);
      if (!c) continue;
      const e = all.get(c) ?? {};
      // the first page is the one a brand puts its look into
      for (const [k, n] of Object.entries(uses)) if (USES[k]) e[k] = (e[k] ?? 0) + n * (i ? 0.5 : 1);
      all.set(c, e);
    }
  });
  const weight = (u) => (u.background ?? 0) / 4 + (u.card ?? 0) * 2 + (u.button ?? 0) * 6 + (u.text ?? 0) / 60 + (u.link ?? 0) + (u.border ?? 0) / 4;
  const merged = [];
  for (const [hex, uses] of [...all].sort((a, b) => weight(b[1]) - weight(a[1]))) {
    const same = merged.find((m) => apart(m.hex, hex) < 12);
    if (same) for (const [k, n] of Object.entries(uses)) same.uses[k] = (same.uses[k] ?? 0) + n;
    else merged.push({ hex, uses: { ...uses } });
  }
  return merged.map((m) => ({ ...m, weight: weight(m.uses) })).filter((m) => m.weight >= 1);
}
const most = (palette, use) => palette.filter((p) => p.uses[use]).sort((a, b) => b.uses[use] - a.uses[use])[0]?.hex ?? null;

/** The design of a site that was looked round, and the four colours its measures point to. */
export function designOf(site) {
  const palette = paletteOf(site.pages);
  // the page a brand puts its look into says what it stands on, however many plain ones follow
  const ground = most(paletteOf(site.pages.slice(0, 1)), 'background') ?? most(palette, 'background');
  // a tint somewhere on a page is not the brand's colour: one it fills buttons with, or much else, is
  const bright = palette.filter((p) => vivid(p.hex) >= 40 && (p.uses.button || p.weight >= 4)).sort((a, b) => (b.uses.button ?? 0) * 6 + b.weight - ((a.uses.button ?? 0) * 6 + a.weight));
  const brand = bright[0]?.hex ?? most(palette, 'button');
  const accent = bright.find((p) => apart(p.hex, brand) > 90)?.hex ?? null;
  const top = (role) => {
    const by = new Map();
    for (const s of site.pages.flatMap((p) => list(p.styles?.[role]))) {
      const { count, height: _, color: __, ...look } = s;
      const k = JSON.stringify(role === 'button' || role === 'card' || role === 'input' ? [look.radius, look.border, look.shadow, look.background] : [look.font, look.size, look.weight]);
      by.set(k, { ...s, count: (by.get(k)?.count ?? 0) + count });
    }
    return [...by.values()].sort((a, b) => b.count - a.count);
  };
  // the largest heading is the one that says how the brand speaks
  const heading = [...top('heading')].sort((a, b) => b.size - a.size)[0];
  const ink = color(heading?.color) && ground && apart(heading.color, ground) > 200 ? heading.color : most(palette, 'text');
  return cleanDesign({
    colors: { brand: brand ?? ink, accent, ground, ink },
    palette: palette.slice(0, 12).map((p) => ({ hex: p.hex, uses: Object.keys(USES).filter((k) => p.uses[k] >= (k === 'text' ? 20 : 1)) })),
    dark: ground ? rgb(ground).reduce((s, n) => s + n, 0) < 300 : false,
    other: site.other,
    shapes: Object.fromEntries(SHAPES.map((k) => [k, top(k)[0] ?? null])),
    gradients: [...new Set(site.pages.flatMap((p) => list(p.gradients)))].filter((g) => !/rgba\([^)]*, 0\)|\/ 0\)|transparent|none/.test(g)).slice(0, 3), // a fade into nothing is no look of its own
    type: { heading, text: top('text')[0] },
    logos: site.logos,
    pictures: site.pictures.map((p) => ({ ...p, keep: true })),
    share: { title: site.share['og:title'], about: site.share['og:description'] ?? site.share.description, site: site.share['og:site_name'], card: site.share['twitter:card'], file: site.share.file },
  });
}

const FILE = /^found-[a-z]+-\d{1,2}\.(svg|png|jpg|webp|avif)$/;
const file = (n) => (typeof n === 'string' && FILE.test(n) ? n : null);
const face = (f) => (f && line(f.font, 60) ? { font: line(f.font, 60).replace(/[^\w .-]/g, ''), size: number(f.size, 400), weight: number(f.weight, 1000), spacing: number(f.spacing, 40) } : null);
const shape = (s) => (s ? { background: color(s.background) ?? null, radius: number(s.radius, 999) ?? 0, border: s.border && number(s.border.width, 40) ? { width: number(s.border.width, 40), color: color(s.border.color) ?? css(s.border.color, 60) } : null, shadow: s.shadow ? realShadow(s.shadow) || null : null } : null);

/** A design from any value, or null when there is none. */
export function cleanDesign(d) {
  if (!d || typeof d !== 'object') return null;
  return {
    colors: Object.fromEntries(['brand', 'accent', 'ground', 'ink'].map((k) => [k, color(d.colors?.[k]) ?? null])),
    palette: list(d.palette).filter((p) => color(p?.hex)).slice(0, 12).map((p) => ({ hex: color(p.hex), uses: list(p.uses).filter((u) => USES[u]) })),
    dark: d.dark === true,
    other: color(d.other?.ground) ? { ground: color(d.other.ground), ink: color(d.other.ink) ?? null } : null,
    shapes: Object.fromEntries(SHAPES.map((k) => [k, shape(d.shapes?.[k])])),
    gradients: list(d.gradients).map((g) => css(g, 300)).filter(Boolean).slice(0, 3),
    type: { heading: face(d.type?.heading), text: face(d.type?.text) },
    logos: list(d.logos).filter((l) => file(l?.file)).slice(0, 8).map((l) => ({ file: l.file, where: line(l.where, 30), on: color(l.on) ?? null })),
    pictures: list(d.pictures).filter((p) => file(p?.file)).slice(0, 12).map((p) => ({ file: p.file, url: line(p.url, 1000), what: line(p.what, 160), w: number(p.w, 20000), h: number(p.h, 20000), keep: p.keep !== false })),
    share: d.share ? { title: line(d.share.title, 200), about: line(d.share.about, 400), site: line(d.share.site, 80), card: line(d.share.card, 40), file: file(d.share.file) } : null,
  };
}
export const filesOfDesign = (d) => (d ? [...d.logos.map((l) => l.file), ...d.pictures.map((p) => p.file), d.share?.file].filter(Boolean) : []);

const px = (n) => (n >= 999 ? 'fully round' : `${n}px`);
/** The design in lines for whoever makes a film of it. */
export function designLines(d) {
  if (!d) return [];
  const say = (name, s) => s && `- **${name}:** ${[`corners ${px(s.radius)}`, s.border && `border ${s.border.width}px ${s.border.color}`, s.shadow && `shadow \`${s.shadow}\``, s.background && `on ${s.background}`].filter(Boolean).join(', ')}`;
  const type = (name, f) => f && `- **${name} on the site:** ${f.font}, ${f.size}px, weight ${f.weight}${f.spacing ? `, spacing ${f.spacing}px` : ''}`;
  return [
    ...(d.palette.length ? [`- **All its colours:** ${d.palette.map((p) => `${p.hex}${p.uses.length ? ` (${p.uses.map((u) => USES[u].toLowerCase()).join(', ')})` : ''}`).join(', ')}`] : []),
    say('Buttons', d.shapes.button),
    say('Cards', d.shapes.card),
    say('Fields', d.shapes.input),
    ...(d.gradients.length ? [`- **Gradients:** ${d.gradients.map((g) => `\`${g}\``).join(', ')}`] : []),
    type('Headings', d.type.heading),
    type('Text', d.type.text),
  ].filter(Boolean);
}
