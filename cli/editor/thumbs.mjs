// The film's thumbnails, as the kit's scripts/thumbs.mjs left them in out/thumbnails: which there are, which one was
// chosen, and copies of it where the person wants them. Only pictures in that folder are ever read.
import fs from 'node:fs';
import path from 'node:path';
import { place, readFolder, readName } from './export.mjs';
import { writeJson } from './taste.mjs';

const FOLDER = path.join('out', 'thumbnails');
const FILE = /^out\/thumbnails\/([\w-]{1,80})-(16x9|9x16|1x1|4x5)\.jpg$/;

export function createThumbs(root) {
  const list = path.join(root, FOLDER, 'thumbnails.json');
  /** The picture's own path, or null when it is not one: a link in the folder must not lead out of it. */
  const real = (file) => {
    try {
      const at = fs.realpathSync(path.join(root, file));
      return path.dirname(at) === path.join(fs.realpathSync(root), FOLDER) && fs.statSync(at).isFile() ? at : null;
    } catch {
      return null;
    }
  };
  const read = () => {
    let saved = null;
    try {
      saved = JSON.parse(fs.readFileSync(list, 'utf8'));
    } catch {
      // none were made, or the list is broken: then there is nothing to show
    }
    const items = (Array.isArray(saved?.items) ? saved.items : []).flatMap((i) => {
      const [, id, shape] = FILE.exec(i?.file) ?? [];
      const at = id && real(i.file);
      return at ? [{ id, shape, file: i.file, idea: String(i.idea ?? '').slice(0, 200), at: Math.round(fs.statSync(at).mtimeMs) }] : [];
    });
    return { items, chosen: items.some((i) => i.id === saved?.chosen) ? saved.chosen : null };
  };
  const one = (id) => {
    const found = read().items.filter((i) => i.id === id);
    if (!found.length) throw new Error('That thumbnail is no longer there.');
    return found;
  };
  return {
    read,
    choose(id) {
      one(id);
      writeJson(list, { version: 1, chosen: id, items: read().items.map(({ at, ...i }) => i) });
      return read();
    },
    /** Every size of one thumbnail, copied into a folder. Nothing there is replaced. */
    save({ id, folder, name }) {
      const [to, called] = [readFolder(folder), readName(name)];
      return { files: one(id).map((i) => place(real(i.file), to, `${called}-${i.shape}`, '.jpg')) };
    },
  };
}
