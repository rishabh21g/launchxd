// The start screen's side of the server: films to open, files handed over, and installing the skills.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { titleOf, videoOf } from './films.mjs';
import { missingAgents, skillDir } from './library.mjs';
import { isFilm } from './project.mjs';

const KINDS = {
  image: { types: /\.(png|jpe?g|webp|svg|gif|avif)$/i, max: 25e6, say: 'Pictures can be PNG, JPG, WebP, SVG, GIF or AVIF, up to 25 MB.' },
  model: { types: /\.glb$/i, max: 200e6, say: 'A 3D model has to be one GLB file, up to 200 MB. Most 3D programs can export it.' },
  font: { types: /\.(woff2?|ttf|otf)$/i, max: 10e6, say: 'A font can be WOFF2, WOFF, TTF or OTF, up to 10 MB.' },
  clip: { types: /\.(mp4|mov|webm|m4v|mkv)$/i, max: 600e6, say: 'A clip can be MP4, MOV, WebM or MKV, up to 600 MB.' },
  video: { types: /\.(mp4|mov|webm|m4v|mkv)$/i, max: 4e9, say: 'A video can be MP4, MOV, WebM or MKV, up to 4 GB.' },
};

/** Films in this folder and the folders in it, newest first. */
export function listFilms(cwd) {
  const out = [];
  const look = (dir, deep) => {
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // a folder that cannot be read has no film to offer
    }
    for (const d of names) {
      if (!d.isDirectory() || d.name.startsWith('.') || d.name === 'node_modules') continue;
      const full = path.join(dir, d.name);
      if (isFilm(full)) out.push({ path: full, name: path.relative(cwd, full), at: fs.statSync(path.join(full, 'src')).mtimeMs });
      else if (deep > 0) look(full, deep - 1);
    }
  };
  look(cwd, 1);
  return out.sort((a, b) => b.at - a.at).slice(0, 24).map((f) => ({ ...f, title: titleOf(f.path, f.name), video: Boolean(videoOf(f.path)) }));
}

/** What a kit new enough for this editor has: scripts that keep to the film's folder, a start for the person's own video, its look and its layers, and 3D models. */
const NEEDS = ['scripts/safe.mjs', 'starter/Video.tsx', 'src/kit/look.ts', 'src/kit/layers.tsx', 'starter/layers.ts', 'src/kit/model.tsx', 'src/kit/score.ts'];
/** The agents the editor needs are here and new enough. Older ones count as missing, so they are installed again. */
export const agentsReady = (cwd) => !missingAgents(cwd).length && NEEDS.every((f) => fs.existsSync(path.join(skillDir(cwd, 'launchxd'), 'kit', f)));

/** Files dropped on the start screen wait in a temporary folder until there is a film to put them in. */
export function createUploads() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-files-'));
  const held = new Map();
  return {
    async take(req, { name, kind }) {
      const k = KINDS[kind];
      const safe = path.basename(String(name ?? '').replace(/\\/g, '/')).replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '').slice(-80);
      // the size it claims is checked before any of it is written
      if (!k || !k.types.test(safe) || Number(req.headers['content-length'] ?? 0) > k.max) throw new Error(k?.say ?? 'That file cannot be used here.');
      const id = randomUUID();
      const to = path.join(base, id, safe);
      fs.mkdirSync(path.dirname(to));
      let size = 0;
      const limit = new Transform({
        transform(chunk, _, done) {
          size += chunk.length;
          done(size > k.max ? new Error(k.say) : null, chunk);
        },
      });
      try {
        await pipeline(req, limit, fs.createWriteStream(to));
      } catch (e) {
        fs.rmSync(path.dirname(to), { recursive: true, force: true });
        throw e;
      }
      held.set(id, { file: to, kind });
      return { id, name: safe };
    },
    /** Holds a file the editor fetched itself, as if it was handed over. */
    hold(name, kind, bytes) {
      const id = randomUUID();
      const to = path.join(base, id, name);
      fs.mkdirSync(path.dirname(to));
      fs.writeFileSync(to, bytes);
      held.set(id, { file: to, kind });
      return { id, name };
    },
    /** Whether a file is still here to be used. */
    has: (id, kind) => held.get(id)?.kind === kind,
    /** The path of a file handed over earlier; each can be used once. */
    use(id, kind) {
      const f = held.get(id);
      if (!f || f.kind !== kind) throw new Error('A file is no longer here. Add it again.');
      held.delete(id);
      return f.file;
    },
    close: () => fs.rmSync(base, { recursive: true, force: true }),
  };
}
