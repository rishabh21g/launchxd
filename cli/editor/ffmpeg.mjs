// Every film needs FFmpeg: LaunchXd's scripts look at frames, mix sound and join the final with it.
const GET = {
  darwin: 'brew install ffmpeg',
  win32: 'winget install Gyan.FFmpeg',
  linux: 'sudo apt-get install ffmpeg',
};

/** Throws what to do when FFmpeg is missing. It is the person's system, so nothing is installed for them. */
export async function needFfmpeg(run, platform = process.platform) {
  const found = await Promise.all(['ffmpeg', 'ffprobe'].map((n) => run(n, ['-version'])));
  if (found.every((r) => r.ok)) return;
  // a running program keeps the PATH it started with, and installers on Windows change it
  const then = platform === 'win32' ? 'close the editor and run npx launchxd again in a new terminal' : 'continue';
  throw new Error(`Making a film needs FFmpeg (ffmpeg and ffprobe). Install it, then ${then}:\n${GET[platform] ?? GET.linux}\n\nOther ways to get it: https://ffmpeg.org/download.html`);
}
