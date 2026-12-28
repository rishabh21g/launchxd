#!/usr/bin/env node
// posts.mjs: posts for X and LinkedIn, as pictures written in React. Run it inside a project.
//
//   node scripts/posts.mjs make [--only launch,schema]
//        renders the posts of src/posts/index.tsx to out/posts/<id>/: 01.png, 02.png ..., caption.txt, post.json, words.json (where
//        the words are, for the check), and for a LinkedIn post of two slides or more <id>.pdf, which LinkedIn shows as a carousel
//   node scripts/posts.mjs styles
//        renders the covers to choose a style from to out/posts/styles/<id>.png, and styles.json
//   node scripts/posts.mjs list
//
// src/posts/index.tsx:  export const POSTS = { launch: { about: 'The launch', place: 'linkedin', shape: 'portrait', slides: [Cover, One], caption: '...' } } satisfies Posts;
//                       export const STYLES = { board: { name: 'The board', about: '...', cover: Cover } } satisfies PostStyles;
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pdfOf } from './pdf.mjs';
import { guardArgs } from './safe.mjs';
import { withStills, writeWhole } from './stills.mjs';

const FOLDER = 'out/posts';
/** X takes pictures of up to 5 MB, and shows up to four. */
const [MOST, X_MOST, PAGES_MOST] = [4_800_000, 4, 20];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** What is wrong with a post before anything is drawn, or null. */
export function problemOf(id, p) {
  if (!ID.test(id) || id === 'styles') return `"${id}" cannot be the name of a post: small letters, numbers and hyphens, and not "styles".`;
  if (!p.slides) return `The post ${id} has no slides.`;
  if (p.place === 'x' && p.slides > X_MOST) return `The post ${id} has ${p.slides} pictures. X shows up to ${X_MOST}.`;
  if (p.slides > PAGES_MOST) return `The post ${id} has ${p.slides} slides. Nobody swipes that far: up to ${PAGES_MOST}.`;
  if (!p.caption?.trim()) return `The post ${id} has no caption.`;
  return null;
}

/** Words that cannot be read on a phone, or that the edge cuts, as sentences. `width`: the slide's. */
export function wordProblems(words, width) {
  const least = Math.ceil((9 * width) / 375); // 9 px on a phone 375 wide
  const said = (list) => {
    const all = [...new Set(list.map(({ text }) => `"${text.length > 40 ? `${text.slice(0, 39)}…` : text}"`))];
    return all.slice(0, 4).join(', ') + (all.length > 4 ? ` and ${all.length - 4} more` : '');
  };
  // a line's box is a little taller than its letters
  const cut = words.filter(({ box: [x, y, w, h] }) => x < -0.002 || x + w > 1.002 || y < -0.01 || y + h > 1.01);
  const small = words.filter(({ size }) => size < least);
  return [
    ...(cut.length ? [`the edge cuts ${said(cut)}`] : []),
    ...(small.length ? [`too small to read on a phone: ${said(small)}. Make every word ${least} px or more, the smallest is ${Math.min(...small.map((w) => w.size))}`] : []),
  ];
}

async function main() {
  guardArgs();
  const args = process.argv.slice(2);
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1]?.split(',') : null;
  if (args[0] === 'list') {
    for (const d of fs.existsSync(FOLDER) ? fs.readdirSync(FOLDER).sort() : []) {
      const file = path.join(FOLDER, d, 'post.json');
      if (fs.existsSync(file)) {
        const p = JSON.parse(fs.readFileSync(file, 'utf8'));
        console.log(`${p.id}  ${p.place}, ${p.slides.length === 1 ? '1 picture' : `${p.slides.length} slides`}  ${p.about}`);
      }
    }
    return;
  }
  if (!['make', 'styles'].includes(args[0])) throw new Error('usage: node scripts/posts.mjs make [--only a,b] | styles | list');
  if (!['index.tsx', 'index.ts'].some((f) => fs.existsSync(path.join('src/posts', f)))) throw new Error('There is no src/posts/index.tsx yet. Write the posts there first.');

  await withStills('scripts/posts.tsx', async (facts, shoot) => {
    /** Twice the size, so type stays sharp on every screen. A photograph can be too heavy as a PNG. */
    let words = [];
    const onBrowserLog = ({ text }) => {
      if (text.startsWith('LAUNCHXD_WORDS ')) words = JSON.parse(text.slice(15));
    };
    const picture = async (id, to) => {
      words = [];
      const png = await shoot(id, { imageFormat: 'png', scale: 2, onBrowserLog });
      const light = fs.statSync(png).size < MOST;
      const file = `${to}.${light ? 'png' : 'jpg'}`;
      fs.copyFileSync(light ? png : await shoot(id, { imageFormat: 'jpeg', jpegQuality: 92, scale: 2 }), file);
      return file;
    };
    if (args[0] === 'styles') {
      const styles = Object.entries(facts.styles);
      if (!styles.length) throw new Error('src/posts/index.tsx has no STYLES.');
      const dir = path.join(FOLDER, 'styles');
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const items = [];
      for (const [id, s] of styles) {
        items.push({ id, ...s, file: path.basename(await picture(`style-${id}`, path.join(dir, id))) });
        console.log(`style: ${dir}/${items.at(-1).file}`);
        for (const p of wordProblems(words, 1080)) console.log(`CHANGE  ${id}: ${p}`);
      }
      writeWhole(path.join(dir, 'styles.json'), { version: 1, items });
      return;
    }
    const ids = only ?? Object.keys(facts.posts);
    if (!ids.length) throw new Error('src/posts/index.tsx has no POSTS.');
    for (const id of ids) {
      if (!Object.hasOwn(facts.posts, id)) throw new Error(`There is no post ${id}. There are: ${Object.keys(facts.posts).join(', ')}.`);
      const wrong = problemOf(id, facts.posts[id]);
      if (wrong) throw new Error(wrong);
    }
    for (const id of ids) {
      const { slides: count, width, height, ...post } = facts.posts[id];
      const dir = path.join(FOLDER, id);
      // drawn beside the old one, which stays whole until all of this is there
      const part = `${dir}.part`;
      fs.rmSync(part, { recursive: true, force: true });
      fs.mkdirSync(part, { recursive: true });
      const slides = [];
      const pages = [];
      const text = [];
      const carousel = post.place === 'linkedin' && count > 1;
      for (let i = 1; i <= count; i++) {
        slides.push(path.basename(await picture(`post-${id}-${i}`, path.join(part, String(i).padStart(2, '0')))));
        text.push(words);
        for (const p of wordProblems(words, width)) console.log(`CHANGE  ${id}, slide ${i}: ${p}`);
        if (carousel) pages.push({ jpeg: fs.readFileSync(await shoot(`post-${id}-${i}`, { imageFormat: 'jpeg', jpegQuality: 94, scale: 2 })), width: width * 2, height: height * 2 });
      }
      if (carousel) fs.writeFileSync(path.join(part, `${id}.pdf`), pdfOf(pages, { title: post.about }));
      fs.writeFileSync(path.join(part, 'caption.txt'), `${post.caption.trim()}\n`);
      writeWhole(path.join(part, 'words.json'), text);
      writeWhole(path.join(part, 'post.json'), { version: 1, id, ...post, caption: post.caption.trim(), width, height, slides, pdf: carousel ? `${id}.pdf` : null, at: new Date().toISOString() });
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(part, dir);
      console.log(`post: ${dir}  ${count === 1 ? '1 picture' : `${count} slides`}${carousel ? ' and a PDF' : ''}`);
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) await main().catch((e) => (console.error(e.message), process.exit(1)));
