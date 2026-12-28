// The brands a person saved: what each is, how it looks and whom it competes with. ~/.launchxd/brands.json holds the
// words, ~/.launchxd/brands/<id>/ the files. A film gets a copy, so a later change to the brand leaves it as it is.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanDesign, designLines, filesOfDesign } from './brand-design.mjs';
import { cleanProfile, profileLines } from './brand-profile.mjs';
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
  /** what the research measured on their site and found out, null until there was one */
  design: cleanDesign(b.design),
  profile: b.profile ? cleanProfile(b.profile) : null,
  /** what the person set by hand, which no research changes: a field of the kit, 'colors.brand', 'profile.problem' */
  edited: [...new Set((Array.isArray(b.edited) ? b.edited : []).filter((e) => typeof e === 'string' && /^[\w.]{1,40}$/.test(e)))],
});
/** The fields of a kit one by one, to tell which of them were changed. */
const fieldsOf = (b) => ({ name: b.name, website: b.website, about: b.about, audience: b.audience, notes: b.notes, pace: b.pace, visuals: b.visuals, logo: b.logo, 'fonts.heading': b.fonts.heading, 'fonts.body': b.fonts.body, ...Object.fromEntries(Object.entries(b.colors).map(([k, v]) => [`colors.${k}`, v])) });
const EMPTY = { name: '', website: null, about: '', audience: '', notes: '', pace: null, visuals: [], logo: null, 'fonts.heading': { kit: 'inter', file: null }, 'fonts.body': { kit: 'inter', file: null } };
const changedIn = (was, now) => Object.entries(fieldsOf(now)).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify((was ? fieldsOf(was) : EMPTY)[k] ?? null)).map(([k]) => k);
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

  /** A copy of a found file under a name of its own. */
  const own = (id, name) => {
    const { ext } = path.parse(name);
    let to = `logo${ext}`;
    for (let i = 2; fs.existsSync(path.join(folder(id), to)); i++) to = `logo-${i}${ext}`;
    fs.copyFileSync(path.join(folder(id), name), path.join(folder(id), to));
    return to;
  };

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
      const found = new Set(old ? filesOfDesign(old.design) : []);
      const mood = [...new Set(Array.isArray(b.mood) ? b.mood : [])];
      if (mood.length > MOST_MOOD) throw new Error(`Add up to ${MOST_MOOD} pictures.`);
      const wanted = [[b.logo, 'image'], [b.fonts?.heading?.file, 'font'], [b.fonts?.body?.file, 'font'], ...mood.map((m) => [m, 'image'])];
      // all of them are looked for before the first is taken: an upload can be used once
      for (const [f, kind] of wanted) if (f && !mine.has(f) && !found.has(f) && !has(f, kind)) throw new Error('A file is no longer here. Add it again.');
      const taken = new Map();
      const keep = (f, kind) => {
        if (!f || mine.has(f)) return f || null;
        // one the research found stays among those: the next research replaces them all
        if (!taken.has(f)) taken.set(f, found.has(f) ? own(id, f) : path.basename(keepFile(take(f, kind), folder(id))));
        return taken.get(f);
      };
      const face = (f) => ({ kit: f?.kit, file: keep(f?.file, 'font') });
      const brand = clean({ ...old, ...kit, id, logo: keep(b.logo, 'image'), fonts: { heading: face(b.fonts?.heading), body: face(b.fonts?.body) }, mood: mood.map((m) => keep(m, 'image')) });
      brand.edited = [...new Set([...brand.edited, ...changedIn(old, brand)])];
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
    /** A brand of a website nobody has said anything of yet, for the research to fill in. */
    begin(website) {
      const url = webLink(website);
      if (!url) throw new Error('Add the website first.');
      const data = read();
      if (data.brands.length >= MOST_BRANDS) throw new Error(`You can save up to ${MOST_BRANDS} brands.`);
      const word = new URL(url).hostname.replace(/^www\./, '').split('.').slice(0, -1).pop() || new URL(url).hostname;
      const base = line(word[0].toUpperCase() + word.slice(1), 50);
      let name = base;
      for (let i = 2; data.brands.some((b) => b.name.toLowerCase() === name.toLowerCase()); i++) name = `${base} ${i}`;
      const brand = clean({ id: randomUUID(), name, website: url, edited: ['website'] });
      put({ ...data, active: brand.id }, brand);
      return brand;
    },
    /**
     * What the research found, without what the person set themselves. `found` is a part of a brand: words, `colors`,
     * `fonts` as { heading, body } of the kit's names, `logo` as the name of a found file, `design` and `profile`.
     * Gives the brand back, or null when it was deleted meanwhile.
     */
    learned(id, found) {
      const data = read();
      const b = data.brands.find((x) => x.id === id);
      if (!b) return null;
      const free = (k) => !b.edited.includes(k);
      const next = { ...b };
      for (const k of ['name', 'about', 'audience', 'notes', 'pace', 'visuals']) if (free(k) && (Array.isArray(found[k]) ? found[k].length : found[k])) next[k] = found[k];
      if (data.brands.some((x) => x !== b && x.name.toLowerCase() === String(next.name).toLowerCase())) next.name = b.name;
      next.colors = Object.fromEntries(Object.entries(b.colors).map(([k, v]) => [k, (free(`colors.${k}`) && found.colors && color(found.colors[k])) || v]));
      next.fonts = Object.fromEntries(Object.entries(b.fonts).map(([k, v]) => [k, free(`fonts.${k}`) && !v.file && font(found.fonts?.[k]) ? { kit: found.fonts[k], file: null } : v]));
      if (found.design) {
        // a picture they turned down is still turned down when it is found again
        const out = new Set((b.design?.pictures ?? []).filter((p) => !p.keep).map((p) => p.url));
        next.design = { ...found.design, pictures: found.design.pictures.map((p) => (out.has(p.url) ? { ...p, keep: false } : p)) };
      }
      if (found.logo && free('logo') && !b.logo && fs.existsSync(path.join(folder(id), found.logo))) next.logo = own(id, found.logo);
      if (found.profile) next.profile = { ...(b.profile ?? {}), ...Object.fromEntries(Object.entries(found.profile).filter(([k, v]) => free(`profile.${k}`) && (Array.isArray(v) ? v.length : v))) };
      const brand = clean(next);
      put(data, brand);
      return brand;
    },
    /** A part of the profile as the person wants it. */
    profile(id, part, value) {
      const data = read();
      const b = need(data, id);
      const empty = cleanProfile(null);
      if (!Object.hasOwn(empty, part)) throw new Error('That is not a part of the profile.');
      put(data, clean({ ...b, profile: { ...empty, ...b.profile, [part]: value }, edited: [...b.edited, `profile.${part}`] }));
    },
    /** Whether a picture of the site may be used in films. */
    picture(id, name, keep) {
      const data = read();
      const b = need(data, id);
      if (!b.design?.pictures.some((p) => p.file === name)) throw new Error('That picture is no longer here.');
      put(data, { ...b, design: { ...b.design, pictures: b.design.pictures.map((p) => (p.file === name ? { ...p, keep: keep === true } : p)) } });
    },
    /** Puts back the kit a brand had, as `kitOf` gave it. */
    restore(id, kit) {
      const data = read();
      const b = need(data, id);
      put(data, clean({ ...b, ...kit }));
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
      const full = b && [...filesOf(b), ...filesOfDesign(b.design)].includes(name) ? path.join(folder(id), name) : null;
      return full && fs.existsSync(full) && fs.lstatSync(full).isFile() ? full : null;
    },
    /** The brand as a film takes it along. */
    snapshot(id) {
      const { competitors: _, daily: __, social: ___, edited: ____, ...b } = need(read(), id);
      return { ...b, from: folder(id) };
    },
  };
}

/** The kit of a brand, to put back later. */
export const kitOf = ({ name, about, audience, colors, fonts, visuals, pace, notes, logo, design, profile, edited }) => ({ name, about, audience, colors, fonts, visuals, pace, notes, logo, design, profile, edited });

/** A look with the brand's own colours in it, and its fonts unless a style says those. Captions and titles know the kit's fonts only. */
export function brandLook(look, brand, { type = true } = {}) {
  if (!brand) return look;
  const { colors, fonts } = brand;
  const set = { 'colors.brand': colors.brand, 'colors.accent': colors.accent, ...(type ? { 'titles.font': fonts.heading.kit, 'captions.font': fonts.body.kit } : {}) };
  return Object.entries(set).reduce((l, [where, v]) => (v ? withValue(l, where, v) : l), look);
}

const FACE = { heading: 'Brand Heading', body: 'Brand Body' };
function brandCode({ name, colors, fonts, design }, logo, faces) {
  const shapes = Object.entries(design?.shapes ?? {}).filter(([, s]) => s);
  const css = ({ radius, border, shadow }) => ({ borderRadius: radius, ...(border?.color && { border: `${border.width}px solid ${border.color}` }), ...(shadow && { boxShadow: shadow }) });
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
    ...(shapes.length ? ['  /** corners, borders and shadows as on their site, ready for style */', `  shapes: { ${shapes.map(([k, s]) => `${k}: ${source(css(s))}`).join(', ')} },`] : []),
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
  // a picture that was fetched is not always one a film can show
  const site = (brand.design?.pictures ?? []).filter((p) => p.keep).slice(0, 8).map((p) => ({ ...p, at: copy(p.file, 'public', 'brand', 'site') })).filter((p) => p.at);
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
      ...part('Whom it is for, and how it speaks', profileLines(brand.profile)),
      ...part('Its design, as measured on its site', designLines(brand.design)),
      ...part('Pictures from its site', site.length ? ["Shown with staticFile('brand/site/...'). Look at one before using it: the words beside it are the site's own and may be wrong.", '', ...site.map((p) => `- ${p.at}, ${p.w} x ${p.h}${p.what ? `: ${p.what}` : ''}`)] : []),
      ...part('How it shows things', [...(brand.visuals.length ? [`- **Made of:** ${brand.visuals.map((v) => VISUALS[v]).join(', ')}`] : []), ...(brand.pace ? [`- **Pace:** ${PACES[brand.pace]}`] : []), ...(mood.length ? [`- **Pictures with the feel they like:** ${mood.join(', ')}`] : []), ...(brand.notes ? ['', brand.notes] : [])]),
      '',
    ].join('\n'),
  );
  return true;
}
