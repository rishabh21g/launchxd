// What there is to see while a film is being made: the reference, the notes, the music, the frames the agents are
// checking, and each scene as it is drawn. Everything here is read from files the agents leave anyway.
import fs from 'node:fs';
import path from 'node:path';
import { EDIT_NOTES } from './prompt.mjs';

const PICTURE = /\.(png|jpe?g|webp|gif|avif)$/i;
const SCENES = 'src/films/main/scenes.json';
/** The folders the page may show files from. */
const SHOWN = ['study/', 'out/', 'public/brand/', 'public/music/'];
const FOOTAGE = /^footage\/((sheet|strip)-\d+\.jpg|wave\.bin)$/; // of that folder only these: the video as it was given is never served
const SHOWN_TYPES = /\.(png|jpe?g|webp|gif|avif|mp3|wav|m4a|ogg)$/i;
export const mayShow = (rel) => FOOTAGE.test(rel) || (SHOWN.some((d) => rel.startsWith(d)) && SHOWN_TYPES.test(rel));

const at = (file) => {
  try {
    return Math.round(fs.statSync(file).mtimeMs);
  } catch {
    return 0;
  }
};
const read = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};
const inFolder = (root, dir, types) => {
  try {
    return fs.readdirSync(path.join(root, dir)).filter((n) => types.test(n)).map((n) => ({ file: `${dir}/${n}`, at: at(path.join(root, dir, n)) })).sort((a, b) => b.at - a.at);
  } catch {
    return []; // not made yet
  }
};

/** The film's scenes from the list its director keeps. One is drawn once its file is no longer the stub it began as. */
export function readScenes(root) {
  let list;
  try {
    list = JSON.parse(read(path.join(root, SCENES)));
  } catch {
    return []; // none yet, or caught halfway through a save
  }
  if (!Array.isArray(list)) return [];
  return list
    .filter((s) => typeof s?.name === 'string' && Number.isFinite(s.from) && Number.isFinite(s.to) && s.to > s.from && /^scenes\/[\w-]+\.tsx$/.test(s.file ?? ''))
    .slice(0, 40)
    .map((s) => {
      const file = path.join(root, 'src/films/main', s.file);
      const src = read(file);
      return { name: s.name.slice(0, 60), from: Math.round(s.from), to: Math.round(s.to), drawn: Boolean(src) && !/^\s*\/\/ stub\b/.test(src), at: at(file) };
    });
}

const textOf = (root, file, most) => read(path.join(root, file)).replace(/^---[\s\S]*?---\n/, '').trim().slice(0, most);
/** What the agent wrote down about the film: what it is, for whom, and why its edits are as they are. Null when there is none. */
export const readPlan = (root) => textOf(root, EDIT_NOTES, 20_000) || null;

export function readBoard(root, study = null) {
  const picture = (file, label) => (at(path.join(root, file)) ? [{ file, label, at: at(path.join(root, file)) }] : []);
  const note = (file, label) => {
    const text = textOf(root, file, 4000);
    return text ? [{ label, text }] : [];
  };
  return {
    pictures: [
      ...picture('footage/sheet-1.jpg', 'Your video, moment by moment'),
      ...inFolder(root, 'out', PICTURE).slice(0, 3).map((p) => ({ ...p, label: 'Frames being checked' })),
      ...(study ? [...picture(`${study}/sheet.jpg`, 'The reference, shot by shot'), ...picture(`${study}/palette.png`, 'Its colours')] : []),
      ...inFolder(root, 'public/brand', PICTURE).slice(0, 4).map((p) => ({ ...p, label: 'From your product' })),
    ],
    notes: [...note('BEATS.md', 'Beats'), ...note(EDIT_NOTES, 'How it is edited'), ...note('BRIEF.md', 'Brief')],
    music: inFolder(root, 'public/music', /\.(mp3|wav|m4a|ogg)$/i)[0] ?? null,
    scenes: readScenes(root),
  };
}
