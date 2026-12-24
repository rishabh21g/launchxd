// Reads a reference, a post's link or a clip, with the Inspire agent's scripts: its pace, colours, layout and motion.
import fs from 'node:fs';
import path from 'node:path';
import { skillDir } from './library.mjs';
import { findPython } from './python.mjs';

const POST = /^https?:\/\/(www\.|m\.|mobile\.)?((youtube\.com\/(watch|shorts)|youtu\.be\/|vimeo\.com\/\d|tiktok\.com\/.+\/video\/|instagram\.com\/(reel|p)\/)|((x|twitter)\.com\/[^/]+\/status\/|linkedin\.com\/(posts|feed\/update)\/))/i;
const ALIKE = /\b(like|same as|similar|style|feel|vibe|pace|pacing|inspired|reference|ref|copy|match)\b/i;

const FOOTAGE = /\b(re-?edit|edit|cut|trim|shorten|caption|subtitle|video|clip|footage|download)/i;

/** Does a brief ask for the video of this post itself? Then it is downloaded for the film. */
export const wantsVideo = (url, brief) => POST.test(url) && FOOTAGE.test(brief.replaceAll(/https?:\/\/\S+/g, ''));

/** Is this link in a request a post to take the feel of? A video always is; a post may also be something to show. */
export function isReference(url, request) {
  const m = POST.exec(url);
  return Boolean(m && (m[3] || ALIKE.test(request.replaceAll(/https?:\/\/\S+/g, ''))));
}

/** Leaves its measurements in study/<post>/ and returns { study, python, inspire }. `python` replaces the search for one, in tests. */
export async function readReference({ root, home, run, clip, link, say, python: find }) {
  const inspire = skillDir(root, 'launchxd-inspire');
  if (!inspire) throw new Error('The Inspire agent is not installed. Install the LaunchXd agents, then continue.');
  const s = (n) => path.join(inspire, 'scripts', n);
  const must = async (args) => {
    const r = await run(python, args);
    if (!r.ok) throw new Error(r.out || 'It stopped without saying why.');
  };
  const python = await (find ?? findPython)(home, run, say);
  say(clip ? 'Reading your clip' : 'Downloading the post');
  const got = await run(python, [s('grab.py'), clip ?? link, '--out', 'refs', ...(clip && link ? ['--link', link] : [])]);
  const posts = path.join(root, 'refs');
  const when = (d) => fs.statSync(path.join(posts, d, 'source.json')).mtimeMs;
  const post = got.ok && fs.readdirSync(posts).filter((d) => fs.existsSync(path.join(posts, d, 'source.json'))).sort((a, b) => when(b) - when(a))[0];
  if (!post) throw new Error(`The reference could not be downloaded. Save the video yourself and choose the file, or continue without it.\n\n${got.out}`);
  say('Measuring its pace, colours and layout');
  await must([s('dna.py'), path.join('refs', post), '--out', path.join('study', post)]);
  return { study: `study/${post}`, python, inspire, must };
}
