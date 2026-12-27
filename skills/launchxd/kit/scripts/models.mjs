// The `model` command of assets.mjs: 3D models for a film (kit: useModel), from Poly Haven, whose models are all CC0.
// The product's own file comes first: nothing here stands in for a real product.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { queryWords, recordPath, UA, writeRecord } from './assets.mjs';
import { fetchPublic, isInside, plainName } from './safe.mjs';

const API = 'https://api.polyhaven.com';
const LICENCE = { name: 'CC0', url: 'https://polyhaven.com/license', seen: { quote: 'Our assets are all licensed as CC0', url: 'https://polyhaven.com/license' } };
const SIZES = ['1k', '2k', '4k', '8k'];
const page = (id) => `https://polyhaven.com/a/${id}`;

async function get(url, ms) {
  for (let tries = 1; ; tries++) {
    try {
      const r = await fetchPublic(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(ms) });
      if (r.status === 404) throw Object.assign(new Error(`nothing at ${url}`), { gone: true });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) {
      if (e.gone || tries === 3) throw e.name === 'TimeoutError' ? new Error(`no answer from ${new URL(url).host} within ${ms / 1000} s: try again later`) : e;
    }
  }
}
const json = async (url) => JSON.parse(await get(url, 40000));

/** Whole words, or a search for a car finds cardboard. A plural finds its singular. */
const holds = (hay, w) => hay.has(w) || (w.length > 3 && hay.has(w.replace(/(es|s)$/, ''))) || hay.has(`${w}s`);

/** The models whose name, tags or categories hold the words, those with most of them first. */
export function findModels(list, query, limit = 8) {
  const words = queryWords(query);
  return Object.entries(list)
    .map(([id, a]) => ({ id, name: a.name ?? id, by: Object.keys(a.authors ?? {}).join(', '), about: (a.categories ?? []).slice(0, 3).join(', '), faces: a.polycount ?? null, uses: a.download_count ?? 0, hits: ((hay) => words.filter((w) => holds(hay, w)).length)(new Set([id, a.name, ...(a.tags ?? []), ...(a.categories ?? [])].join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u))) }))
    .filter((m) => m.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.uses - a.uses)
    .slice(0, limit);
}

/** Every file of a model at one texture size: [{ url, md5, size, to }], `to` inside the model's own folder. */
export function modelFiles(answer, id, res) {
  const has = SIZES.filter((s) => answer?.gltf?.[s]?.gltf);
  const main = answer?.gltf?.[res]?.gltf;
  if (!main) throw new Error(has.length ? `${id} has no ${res} files. Sizes: ${has.join(', ')}` : `${id} has no glTF files`);
  const out = [{ url: main.url, md5: main.md5, size: main.size, to: `${id}.gltf` }, ...Object.entries(main.include ?? {}).map(([to, f]) => ({ url: f.url, md5: f.md5, size: f.size, to }))];
  for (const f of out) {
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(f.to) || f.to.split('/').some((p) => /^\.+$/.test(p))) throw new Error(`refused: a file of ${id} would be saved as ${String(f.to).slice(0, 80)}`);
    if (new URL(f.url).protocol !== 'https:') throw new Error(`refused: ${f.url} is not https`);
  }
  return out;
}

export async function cmdModel(args, { fetchJson = json, fetchFile = (url) => get(url, 180000) } = {}) {
  const [what, ...rest] = args._;
  if (what !== 'get') {
    const query = args._.join(' ');
    if (!query) throw new Error('say what to look for: assets.mjs model "camera", then assets.mjs model get <id>');
    const found = findModels(await fetchJson(`${API}/assets?type=models`), query, Number(args.limit) || 8);
    if (!found.length) {
      console.log(`No open model for "${query}". Try one plain noun, use the person's own GLB file, or build the shape in code (glRoundedBox).`);
      return 1;
    }
    for (const m of found) console.log(`${m.id.padEnd(28)} ${m.name}${m.about ? ` (${m.about})` : ''}${m.faces ? ` · ${m.faces.toLocaleString('en')} faces` : ''}\n${' '.repeat(29)}${page(m.id)}`);
    console.log('\nAll CC0, no credit needed. Look at its page first, then: node scripts/assets.mjs model get <id> [--res 1k]');
    return 0;
  }
  const ids = rest.flatMap((x) => String(x).split(',')).filter(Boolean).map((x) => plainName(x, 'a model id'));
  if (!ids.length) throw new Error('say which: assets.mjs model get <id>');
  const res = String(args.res ?? '1k').replace(/^(\d)$/, '$1k');
  if (!SIZES.includes(res)) throw new Error(`--res is ${SIZES.join(', ')}`);
  const cap = (Number(args['max-mb']) || 150) * 1e6;
  const base = path.resolve(String(args.to ?? path.join('public', 'models')));
  for (const id of ids) {
    const files = modelFiles(await fetchJson(`${API}/files/${id}`), id, res);
    const total = files.reduce((n, f) => n + (f.size ?? 0), 0);
    if (total > cap) throw new Error(`${id} is ${Math.round(total / 1e6)} MB at ${res}: choose a smaller --res, or a larger --max-mb`);
    const dir = path.join(base, id);
    if (fs.existsSync(dir)) throw new Error(`${dir} is there already: use it, or save this one with another --to`);
    // all of it or nothing: half a model would be drawn grey
    const half = `${dir}.part`;
    fs.rmSync(half, { recursive: true, force: true });
    fs.mkdirSync(half, { recursive: true });
    try {
      const got = await Promise.all(files.map(async (f) => {
        const body = await fetchFile(f.url);
        if (f.md5 && crypto.createHash('md5').update(body).digest('hex') !== f.md5) throw new Error(`${f.to} did not arrive whole: run it again`);
        const file = path.join(half, f.to);
        if (!isInside(half, file)) throw new Error(`refused: ${f.to}`);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, body);
        return { file: `models/${id}/${f.to}`, bytes: body.length, sha256: crypto.createHash('sha256').update(body).digest('hex'), url: f.url };
      }));
      fs.renameSync(half, dir);
      const [main] = got;
      writeRecord(recordPath(dir, args.record), {
        file: main.file, sha256: main.sha256, bytes: got.reduce((n, f) => n + f.bytes, 0), kind: 'model', files: got,
        title: id.replace(/_/g, ' '), author: null, source: 'Poly Haven', provider: 'Poly Haven', ref: `polyhaven:${id}`, page: page(id), file_url: main.url,
        licence: LICENCE.name, licence_id: 'cc0', licence_url: LICENCE.url, credit_required: false, credit: null, licence_seen: { ...LICENCE.seen, date: '2026-12-27' },
        limits: null, notes: [], checked: new Date().toISOString().slice(0, 10), modifications: null, shown_on_screen: false,
      });
      console.log(`saved ${path.join(dir, `${id}.gltf`)} (${(got.reduce((n, f) => n + f.bytes, 0) / 1e6).toFixed(1)} MB, CC0)\n  const model = useModel('models/${id}/${id}.gltf');`);
    } catch (e) {
      fs.rmSync(half, { recursive: true, force: true });
      throw e;
    }
  }
  return 0;
}
