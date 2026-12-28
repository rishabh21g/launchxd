#!/usr/bin/env node
// thumbs.mjs: thumbnails of a film, as stills written in React. Run it inside a film project.
//
//   node scripts/thumbs.mjs make [--only price,face] [--shapes 16x9,9x16,1x1,4x5]
//        renders the thumbnails of src/thumbs/index.tsx to out/thumbnails/<id>-<shape>.jpg and lists them in
//        out/thumbnails/thumbnails.json, which the editor shows. Without --shapes: the film's own shape.
//   node scripts/thumbs.mjs list
//
// src/thumbs/index.tsx:  export const THUMBS = { price: { idea: 'The price, huge', component: Price } } satisfies Thumbs;
// Each file stays under 2 MB, which is what the strictest site takes. LAUNCHXD_GL, LAUNCHXD_BROWSER: as in frames.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { guardArgs } from './safe.mjs';
import { withStills, writeWhole } from './stills.mjs';

export const SHAPES = { '16x9': 16 / 9, '9x16': 9 / 16, '1x1': 1, '4x5': 4 / 5 };
export const FOLDER = 'out/thumbnails';
export const MOST = 2_000_000;

/** The shape nearest to a film's. */
export const shapeOf = (width, height) => Object.keys(SHAPES).sort((a, b) => Math.abs(Math.log(SHAPES[a] / (width / height))) - Math.abs(Math.log(SHAPES[b] / (width / height))))[0];

/** The list with what was just rendered in it. A file that is gone is dropped, and so is a choice of a thumbnail that is. */
export function listed(was, made, there) {
  const items = [...(was?.items ?? []).filter((i) => !made.some((m) => m.file === i.file)), ...made].filter((i) => there(i.file));
  return { version: 1, chosen: items.some((i) => i.id === was?.chosen) ? was.chosen : null, items };
}

const readList = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null; // none yet
  }
};

async function main() {
  guardArgs();
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : null;
  };
  const stop = (text) => {
    console.error(text);
    process.exit(1);
  };
  const list = path.join(FOLDER, 'thumbnails.json');
  if (args[0] === 'list') {
    const { chosen, items } = listed(readList(list), [], (f) => fs.existsSync(f));
    for (const i of items) console.log(`${i.id === chosen ? '*' : ' '} ${i.file}  ${i.idea}`);
    return;
  }
  if (args[0] !== 'make') stop('usage: node scripts/thumbs.mjs make [--only a,b] [--shapes 16x9,9x16,1x1,4x5] | list');
  if (!['index.tsx', 'index.ts'].some((f) => fs.existsSync(path.join('src/thumbs', f)))) stop('There is no src/thumbs/index.tsx yet. Write the thumbnails there first.');
  const shapes = opt('shapes')?.split(',') ?? null;
  const odd = shapes?.find((s) => !Object.hasOwn(SHAPES, s));
  if (odd) stop(`There is no shape ${odd}. There are: ${Object.keys(SHAPES).join(', ')}.`);

  await withStills('scripts/thumbs.tsx', async (facts, shoot) => {
    const only = opt('only')?.split(',') ?? Object.keys(facts.ideas);
    const lost = only.find((id) => !Object.hasOwn(facts.ideas, id));
    if (lost) throw new Error(`There is no thumbnail ${lost}. There are: ${Object.keys(facts.ideas).join(', ')}.`);
    fs.mkdirSync(FOLDER, { recursive: true });
    const made = [];
    for (const id of only) {
      for (const shape of shapes ?? [shapeOf(facts.width, facts.height)]) {
        const file = `${FOLDER}/${id}-${shape}.jpg`;
        let part;
        // as good as it can be under the limit
        for (const jpegQuality of [96, 90, 82, 72]) {
          part = await shoot(`${id}-${shape}`, { imageFormat: 'jpeg', jpegQuality });
          if (fs.statSync(part).size < MOST) break;
        }
        fs.copyFileSync(part, file);
        made.push({ id, idea: facts.ideas[id], shape, file });
        console.log(`thumbnail: ${file}  ${Math.round(fs.statSync(file).size / 1000)} kB`);
      }
    }
    writeWhole(list, listed(readList(list), made, (f) => fs.existsSync(f)));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main().catch((e) => (console.error(e.message), process.exit(1)));
