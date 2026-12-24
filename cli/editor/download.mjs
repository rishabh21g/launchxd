// Downloads the video of a link the person gave, to be the film's own footage. A post to take the feel of goes through
// reference.mjs instead, and never ends up in the film.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { needFfmpeg } from './ffmpeg.mjs';
import { isVideo, readFootage } from './footage.mjs';
import { SAFE } from './pages.mjs';
import { findPython } from './python.mjs';

const VIDEO = /\.(mp4|mov|m4v|webm|mkv)$/i;

/**
 * Puts the video of `url` in the film. The first one becomes its footage, read like a video handed over on the start
 * screen: { file, footage: true, problem }. In a film that has footage already it is only a file to use: { file, footage: false }.
 * `tools` ({ python, ffmpeg, read, safe, transcriber }) replaces what it works with, in tests.
 */
export async function fetchVideo({ root, home, url, run, say, signal, tools = {} }) {
  await (tools.safe ?? (await import(SAFE)).mustBePublic)(url);
  await (tools.ffmpeg ?? needFfmpeg)(run);
  const python = await (tools.python ?? findPython)(home, run, say);
  signal?.throwIfAborted();
  const footage = !isVideo(root) && fs.existsSync(path.join(root, 'src', 'kit', 'footage.tsx'));
  const name = `video-${createHash('sha256').update(url).digest('hex').slice(0, 8)}`;
  const shown = path.join(root, 'public', 'footage', `${name}.mp4`);
  if (!footage && fs.existsSync(shown)) return { file: `public/footage/${name}.mp4`, footage };

  const half = path.join(root, 'footage', '.download');
  fs.rmSync(half, { recursive: true, force: true });
  fs.mkdirSync(half, { recursive: true });
  try {
    say('Downloading the video');
    // the person's own yt-dlp settings could send it elsewhere; a post with several videos gives its first
    const got = await run(python, ['-m', 'yt_dlp', '--ignore-config', '--no-playlist', '--playlist-items', '1', '--no-progress', '--max-filesize', '4G', '-S', 'res:1080,vcodec:h264,acodec:aac', '--merge-output-format', 'mp4', '-o', path.join(half, 'video.%(ext)s'), '--', url]);
    signal?.throwIfAborted();
    const file = fs.readdirSync(half).find((n) => VIDEO.test(n));
    if (!got.ok || !file) throw new Error(`The video could not be downloaded. ${got.out || 'There may be no video at this link.'}`);
    if (!footage) {
      fs.mkdirSync(path.dirname(shown), { recursive: true });
      fs.renameSync(path.join(half, file), shown);
      return { file: `public/footage/${name}.mp4`, footage };
    }
    const dir = path.join(root, 'footage');
    // left by a download whose edit was undone: without a cut.ts nothing plays it
    for (const n of fs.readdirSync(dir)) if (n.startsWith('original.')) fs.rmSync(path.join(dir, n));
    const original = path.join(dir, `original${path.extname(file).toLowerCase()}`);
    fs.renameSync(path.join(half, file), original);
    const { problem } = await (tools.read ?? readFootage)({ root, original, home, run, say, signal, transcriber: tools.transcriber, reshape: false });
    return { file: 'public/footage/clip.mp4', footage, problem };
  } finally {
    fs.rmSync(half, { recursive: true, force: true });
  }
}
