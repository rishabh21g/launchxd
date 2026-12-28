// What LaunchXd brings to an edit: the film's motion library, and the skills on this machine.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { plain } from './plain.mjs';

/** The library's categories (its catalogue files) and the folder each keeps its pieces in. */
const CATEGORIES = { type: 'type', turn: 'turns', fx: 'fx', camera: 'camera', ui: 'ui', host: 'hosts', object: 'objects', ground: 'grounds', design: 'designs' };

/**
 * The film's own catalogue, so a film sees the pieces its kit has. It is read as data and the film's scripts are not
 * used for it: an agent can write in src/, and nothing it writes may run in this process.
 */
export function loadPieces(root) {
  const out = [];
  for (const [category, folder] of Object.entries(CATEGORIES)) {
    const file = path.join(root, 'src', 'kit', 'library', 'catalog', `${category}.ts`);
    if (!fs.existsSync(file)) continue;
    const src = fs.readFileSync(file, 'utf8');
    const from = src.indexOf('= [', Math.max(0, src.search(/^export const /m)));
    let entries = [];
    try {
      entries = plain(src.slice(from + 2, src.lastIndexOf('];') + 1));
    } catch {
      continue; // a catalogue someone broke hides its pieces, not the editor
    }
    for (const p of entries) {
      if (typeof p?.name !== 'string' || !/^\w+$/.test(p.name)) continue;
      out.push({ name: p.name, category, looks: p.summary ?? '', use: p.use ?? '', caution: p.caution ?? '', tags: [...(p.purpose ?? []), ...(p.subject ?? []), ...(p.mood ?? [])], film: p.reel?.film ?? null, from: p.reel?.from ?? null, to: p.reel?.to ?? null, source: `src/kit/library/${folder}/${p.name}.tsx` });
    }
  }
  return out;
}

/**
 * The bundle as people meet it: one agent per job. Each is a skill the person's own coding agent runs. The editor works
 * without an `optional` one, so a machine that lacks it is not sent through the installer at every start.
 */
const SKILLS = [
  { name: 'launchxd', title: 'Director', about: 'Directs and animates your film with the motion library and its rules.', builtIn: true },
  { name: 'launchxd-inspire', title: 'Inspire', about: 'Studies a post you like and carries over its pace and look.', ask: 'Use $launchxd-inspire on this link and restyle the film in this folder to follow its pace and look: <paste link>' },
  { name: 'launchxd-assets', title: 'Scout', about: 'Finds open-licence music, sounds, fonts, icons and photos.', ask: 'Use $launchxd-assets to find open-licence assets for the film in this folder: <what it needs>' },
  { name: 'launchxd-studio', title: 'Studio', about: 'Makes effects-heavy launch films in Python.', ask: 'Use $launchxd-studio to make a launch film for <product or link>.' },
  { name: 'launchxd-talking-head', title: 'Talking head', about: 'Cuts and animates a video of someone speaking.', ask: 'Use $launchxd-talking-head to make a video from <footage or script>.' },
  { name: 'launchxd-sound', title: 'Sound', about: 'Places, mixes and checks the sound of a film.', ask: 'Use $launchxd-sound to work out what the film in this folder should sound like, mix it and check the levels.', optional: true },
  { name: 'launchxd-color', title: 'Colour', about: 'Corrects and grades a video, and leaves good footage alone.', ask: 'Use $launchxd-color to look at the colour of the video in this folder, and grade it only if it needs it.' },
  { name: 'launchxd-thumbnail', title: 'Thumbnail', about: 'Designs thumbnails for a finished video, in every size.', ask: 'Use $launchxd-thumbnail to make three thumbnails for the film in this folder.' },
  { name: 'launchxd-posts', title: 'Posts', about: 'Designs carousels and images for X and LinkedIn in your brand’s style.', ask: 'Use $launchxd-posts to make a LinkedIn carousel about: <subject>.' },
];

/** Where skills can be, nearest first: this folder, those above it, then the person's own. */
const folders = (root) => {
  const spots = [];
  for (let d = root; ; d = path.dirname(d)) {
    spots.push(path.join(d, '.claude', 'skills'), path.join(d, '.agents', 'skills'), path.join(d, 'skills'));
    if (d === path.dirname(d)) break;
  }
  return [...spots, path.join(os.homedir(), '.claude', 'skills'), path.join(os.homedir(), '.agents', 'skills')];
};
const findSkill = (spots, name) => spots.map((s) => path.join(s, name)).find((p) => fs.existsSync(path.join(p, 'SKILL.md')));

/** A skill's folder, or null when it is not on this machine. */
export const skillDir = (root, name) => {
  const dir = findSkill(folders(root), name);
  return dir ? fs.realpathSync(dir) : null;
};

/** Every agent of the bundle that is on this machine, with the folder it is read from. */
export const agentDirs = (root) => SKILLS.map(({ name, about }) => ({ name, about, dir: skillDir(root, name) })).filter((s) => s.dir);

/** The agents the editor needs that are not on this machine. */
export const missingAgents = (root) => SKILLS.filter((s) => !s.optional).map((s) => s.name).filter((name) => !skillDir(root, name));

export function loadSkills(root) {
  const spots = folders(root);
  return SKILLS.map((s) => ({ ...s, installed: Boolean(findSkill(spots, s.name)) }));
}

/** The motion library's written rules, when the skill is on this machine. */
export function referencesDir(root) {
  const dir = skillDir(root, 'launchxd');
  const refs = dir && path.join(dir, 'references');
  return refs && fs.existsSync(path.join(refs, 'library.md')) ? refs : null;
}
