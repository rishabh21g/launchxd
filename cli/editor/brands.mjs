// The brands a person saved: what each is, how it looks and whom it competes with. ~/.launchxd/brands.json holds the
// words, ~/.launchxd/brands/<id>/ the files. A film gets a copy, so a later change to the brand leaves it as it is.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { keepFile } from './files.mjs';
import { webLink } from './pages.mjs';
import { color, font, oneOf, source, withValue } from './styles.mjs';
import { writeJson } from './taste.mjs';

export const VISUALS = { product: 'the real product on screen', type: 'moving type', three: '3D', footage: 'real footage', drawn: 'illustration' };
export const PACES = { calm: 'calm', steady: 'steady', fast: 'fast' };
/** Where a competitor posts, and the site each link has to be on. */
export const CHANNELS = { site: null, youtube: /(^|\.)youtube\.com$/, x: /(^|\.)(x|twitter)\.com$/, linkedin: /(^|\.)linkedin\.com$/, instagram: /(^|\.)instagram\.com$/ };
const SITES = { youtube: 'YouTube', x: 'X', linkedin: 'LinkedIn', instagram: 'Instagram' };
const COLORS = { brand: 'Brand', accent: 'Accent', ground: 'Background', ink: 'Text' };
const [MOST_BRANDS, MOST_COMPETITORS, MOST_MOOD] = [30, 12, 6];
export const BRAND_FILE = path.join('src', 'films', 'main', 'brand.ts');

const line = (t, most) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const lines = (t, most) => String(t ?? '').replace(/\r/g, '').trim().slice(0, most);
const fileName = (n) => (typeof n === 'string' && /^\w[\w.-]{0,99}$/.test(n) ? n : null);
const quiet = (link) => {
  try {
    return webLink(link);
  } catch {
    return null;
  }
};

const fontOf = (f) => ({ kit: font(f?.kit) ?? 'inter', file: fileName(f?.file) });
/** The parts of a brand that are words and colours, from any value. What cannot be used is left empty. */
export const cleanKit = (b) => ({
  name: line(b?.name, 60),
  website: quiet(b?.website),
  about: lines(b?.about, 600),
  audience: line(b?.audience, 240),
  colors: Object.fromEntries(Object.keys(COLORS).map((k) => [k, color(b?.colors?.[k]) ?? null])),
  visuals: Object.keys(VISUALS).filter((v) => Array.isArray(b?.visuals) && b.visuals.includes(v)),
  pace: oneOf(...Object.keys(PACES))(b?.pace) ?? null,
  notes: lines(b?.notes, 1200),
});
const cleanCompetitor = (c) => ({ id: c.id, name: line(c.name, 60), links: Object.fromEntries(Object.keys(CHANNELS).map((k) => [k, quiet(c.links?.[k])])) });
const clean = (b) => ({
  id: b.id,
  ...cleanKit(b),
  fonts: { heading: fontOf(b.fonts?.heading), body: fontOf(b.fonts?.body) },
  logo: fileName(b.logo),
  mood: (Array.isArray(b.mood) ? b.mood : []).filter(fileName).slice(0, MOST_MOOD),
  competitors: (Array.isArray(b.competitors) ? b.competitors : []).filter((c) => typeof c?.id === 'string' && line(c.name, 60)).slice(0, MOST_COMPETITORS).map(cleanCompetitor),
  /** looked at once a day by itself, and whether their own Chrome may be used for the sites that need it */
  daily: b.daily !== false,
  social: b.social === true,
});
const filesOf = (b) => [b.logo, b.fonts.heading.file, b.fonts.body.file, ...b.mood].filter(Boolean);
const ID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/;

export function createBrands(home = process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd')) {
  const file = path.join(home, 'brands.json');
  const folder = (id) => path.join(home, 'brands', id);
  const read = () => {
    let data = {};
    if (fs.existsSync(file)) {
      try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        // never overwrite a file the person may have edited by hand
        throw new Error(`${file} is not valid JSON. Fix or remove it, then try again.`);
      }
    }
    const brands = (Array.isArray(data?.brands) ? data.brands : []).filter((b) => ID.test(b?.id) && line(b.name, 60)).map(clean);
    return { brands, active: brands.some((b) => b.id === data.active) ? data.active : (brands[0]?.id ?? null) };
  };
  const write = ({ brands, active }) => writeJson(file, { version: 1, active, brands });
  const need = (data, id) => {
    const b = data.brands.find((x) => x.id === id);
    if (!b) throw new Error('That brand no longer exists.');
    return b;
  };
  const put = (data, brand) => write({ ...data, brands: data.brands.some((b) => b.id === brand.id) ? data.brands.map((b) => (b.id === brand.id ? brand : b)) : [...data.brands, brand] });

  return {
    folder,
    state: read,
    get: (id) => read().brands.find((b) => b.id === id) ?? null,
    active() {
      const { brands, active } = read();
      return brands.find((b) => b.id === active) ?? null;
    },
    /**
     * Saves the kit of a new or known brand and gives it back; its competitors stay. A file is the name of one it has, or
     * the id of an upload: `has(id, kind)` says whether that is there and `take(id, kind)` hands it over.
     */
    save(b, { has, take }) {
      const data = read();
      const old = b.id ? need(data, b.id) : null;
      if (!old && data.brands.length >= MOST_BRANDS) throw new Error(`You can save up to ${MOST_BRANDS} brands.`);
      const kit = cleanKit(b);
      if (!kit.name) throw new Error('A brand needs a name.');
      if (String(b.website ?? '').trim()) kit.website = webLink(b.website);
      if (data.brands.some((x) => x !== old && x.name.toLowerCase() === kit.name.toLowerCase())) throw new Error('Another brand has that name.');
      const id = old?.id ?? randomUUID();
      const mine = new Set(old ? filesOf(old) : []);
      const mood = [...new Set(Array.isArray(b.mood) ? b.mood : [])];
      if (mood.length > MOST_MOOD) throw new Error(`Add up to ${MOST_MOOD} pictures.`);
      const wanted = [[b.logo, 'image'], [b.fonts?.heading?.file, 'font'], [b.fonts?.body?.file, 'font'], ...mood.map((m) => [m, 'image'])];
      // all of them are looked for before the first is taken: an upload can be used once
      for (const [f, kind] of wanted) if (f && !mine.has(f) && !has(f, kind)) throw new Error('A file is no longer here. Add it again.');
      const taken = new Map();
      const keep = (f, kind) => {
        if (!f || mine.has(f)) return f || null;
        if (!taken.has(f)) taken.set(f, path.basename(keepFile(take(f, kind), folder(id))));
        return taken.get(f);
      };
      const face = (f) => ({ kit: f?.kit, file: keep(f?.file, 'font') });
      const brand = clean({ ...old, ...kit, id, logo: keep(b.logo, 'image'), fonts: { heading: face(b.fonts?.heading), body: face(b.fonts?.body) }, mood: mood.map((m) => keep(m, 'image')) });
      put({ ...data, active: id }, brand);
      const now = new Set(filesOf(brand));
      for (const f of mine) if (!now.has(f)) fs.rmSync(path.join(folder(id), f), { force: true });
      return brand;
    },
    use(id) {
      const data = read();
      need(data, id);
      write({ ...data, active: id });
    },
    remove(id) {
      const data = read();
      need(data, id);
      write({ active: data.active === id ? null : data.active, brands: data.brands.filter((b) => b.id !== id) });
      fs.rmSync(folder(id), { recursive: true, force: true });
    },
    /** How its competitors are watched. */
    watching(id, { daily, social }) {
      const data = read();
      const b = need(data, id);
      put(data, { ...b, daily: typeof daily === 'boolean' ? daily : b.daily, social: typeof social === 'boolean' ? social : b.social });
    },
    competitor(id, c) {
      const data = read();
      const b = need(data, id);
      const name = line(c.name, 60);
      if (!name) throw new Error('A competitor needs a name.');
      const links = {};
      for (const [k, on] of Object.entries(CHANNELS)) {
        links[k] = webLink(c.links?.[k]);
        if (links[k] && on && !on.test(new URL(links[k]).hostname)) throw new Error(`That is not a link to ${SITES[k]}.`);
      }
      if (!Object.values(links).some(Boolean)) throw new Error('Add at least one link.');
      const old = c.id ? b.competitors.find((x) => x.id === c.id) : null;
      if (c.id && !old) throw new Error('That competitor no longer exists.');
      if (!old && b.competitors.length >= MOST_COMPETITORS) throw new Error(`You can watch up to ${MOST_COMPETITORS} competitors.`);
      const next = { id: old?.id ?? randomUUID(), name, links };
      put(data, { ...b, competitors: old ? b.competitors.map((x) => (x === old ? next : x)) : [...b.competitors, next] });
    },
    dropCompetitor(id, competitor) {
      const data = read();
      const b = need(data, id);
      put(data, { ...b, competitors: b.competitors.filter((c) => c.id !== competitor) });
    },
    /** A file of a brand, only when the brand lists it. */
    file(id, name) {
      const b = read().brands.find((x) => x.id === id);
      const full = b && filesOf(b).includes(name) ? path.join(folder(id), name) : null;
      return full && fs.existsSync(full) && fs.lstatSync(full).isFile() ? full : null;
    },
    /** The brand as a film takes it along. */
    snapshot(id) {
      const { competitors: _, daily: __, social: ___, ...b } = need(read(), id);
      return { ...b, from: folder(id) };
    },
  };
}

/** A look with the brand's own colours in it, and its fonts unless a style says those. Captions and titles know the kit's fonts only. */
export function brandLook(look, brand, { type = true } = {}) {
  if (!brand) return look;
  const { colors, fonts } = brand;
  const set = { 'colors.brand': colors.brand, 'colors.accent': colors.accent, ...(type ? { 'titles.font': fonts.heading.kit, 'captions.font': fonts.body.kit } : {}) };
  return Object.entries(set).reduce((l, [where, v]) => (v ? withValue(l, where, v) : l), look);
}

const FACE = { heading: 'Brand Heading', body: 'Brand Body' };
function brandCode({ name, colors, fonts }, logo, faces) {
  const own = Object.entries(colors).filter(([, v]) => v);
  const family = (k) => (faces[k] ? `\`'${FACE[k]}', \${fonts.${fonts[k].kit}}\`` : `fonts.${fonts[k].kit}`);
  const loads = Object.entries(faces).filter(([, f]) => f);
  return [
    "// The brand this film is for. Written by the editor from the brand's kit: take colours, fonts and the logo from here.",
    ...(loads.length ? ["import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';"] : []),
    "import { fonts } from '../../kit';",
    '',
    'export const BRAND = {',
    `  name: ${source(name)},`,
    `  colors: ${own.length ? source(Object.fromEntries(own)) : '{}'},`,
    '  /** for fontFamily */',
    `  fonts: { heading: ${family('heading')}, body: ${family('body')} },`,
    ...(logo ? ['  /** for staticFile() */', `  logo: ${source(logo)},`] : []),
    '};',
    ...(loads.length
      ? [
          '',
          '// no frame is drawn before the fonts are there',
          `for (const [family, file] of [${loads.map(([k, f]) => `[${source(FACE[k])}, ${source(f)}]`).join(', ')}]) {`,
          '  const wait = delayRender(`Loading ${family}`);',
          "  new FontFace(family, `url('${staticFile(file)}')`, { weight: '100 900' })",
          '    .load()',
          '    .then((face) => ((document.fonts as unknown as { add: (face: FontFace) => void }).add(face), continueRender(wait)))',
          '    .catch((e) => cancelRender(e));',
          '}',
        ]
      : []),
    '',
  ].join('\n');
}

/** Puts a brand in a new film: its files, brand.ts for the code and BRAND.md for whoever reads. */
export function putBrand(root, brand) {
  const copy = (name, ...dir) => {
    const from = name && path.join(brand.from, name);
    if (!from || !fs.existsSync(from)) return null; // taken out of the brand since
    fs.mkdirSync(path.join(root, ...dir), { recursive: true });
    fs.copyFileSync(from, path.join(root, ...dir, name));
    return [...dir, name].join('/');
  };
  const shown = (f) => f && f.replace(/^public\//, '');
  const logo = shown(copy(brand.logo, 'public', 'brand'));
  const faces = { heading: shown(copy(brand.fonts.heading.file, 'public', 'brand', 'fonts')), body: shown(copy(brand.fonts.body.file, 'public', 'brand', 'fonts')) };
  const mood = brand.mood.map((m) => copy(m, 'refs', 'brand')).filter(Boolean);
  const said = (k) => `- **${k === 'heading' ? 'Headings' : 'Text'}:** ${faces[k] ? `their own font, public/${faces[k]}` : `the kit's ${brand.fonts[k].kit}`}`;
  const colors = Object.entries(COLORS).filter(([k]) => brand.colors[k]);
  const part = (title, rows) => (rows.length ? ['', `## ${title}`, '', ...rows] : []);
  fs.mkdirSync(path.join(root, path.dirname(BRAND_FILE)), { recursive: true });
  fs.writeFileSync(path.join(root, BRAND_FILE), brandCode(brand, logo, faces));
  fs.mkdirSync(path.join(root, 'brand'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'brand', 'BRAND.md'),
    [
      `# ${brand.name}`,
      ...(brand.website ? ['', brand.website] : []),
      ...part('What it is', [brand.about, brand.audience && `For: ${brand.audience}`].filter(Boolean)),
      ...part('Colours', colors.map(([k, label]) => `- **${label}:** \`${brand.colors[k]}\``)),
      ...part('Type', [said('heading'), said('body')]),
      ...part('Logo', logo ? [`public/${logo}`] : []),
      ...part('How it shows things', [...(brand.visuals.length ? [`- **Made of:** ${brand.visuals.map((v) => VISUALS[v]).join(', ')}`] : []), ...(brand.pace ? [`- **Pace:** ${PACES[brand.pace]}`] : []), ...(mood.length ? [`- **Pictures with the feel they like:** ${mood.join(', ')}`] : []), ...(brand.notes ? ['', brand.notes] : [])]),
      '',
    ].join('\n'),
  );
  return true;
}
