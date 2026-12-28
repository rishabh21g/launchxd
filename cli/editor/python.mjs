// Python for reading a reference or writing down speech: the person's own when it has what is needed, else a private one
// in ~/.launchxd.
import fs from 'node:fs';
import path from 'node:path';

const WEEK = 7 * 864e5;
const READY = 'import sys, numpy, yt_dlp; assert sys.version_info >= (3, 10)';
const names = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
const ownPython = (home) => path.join(home, 'python', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));

/** Makes the private Python when it is not there yet. `what` is what needs it, for the person. */
async function makeOwn(home, run, what) {
  const own = ownPython(home);
  if ((await run(own, ['-c', 'import sys'])).ok) return own;
  let base = null;
  for (const n of names) if ((await run(n, ['-c', 'import sys; assert sys.version_info >= (3, 10)'])).ok) base ??= n;
  if (!base) throw new Error(`${what} needs Python 3.10 or newer. Install it from python.org, then continue.`);
  fs.mkdirSync(home, { recursive: true });
  const made = await run(base, ['-m', 'venv', path.join(home, 'python')]);
  if (!made.ok) throw new Error(`Python could not be set up: ${made.out}`);
  return own;
}

let before = Promise.resolve();
/**
 * A Python with NumPy and yt-dlp. `run(cmd, args)` resolves to { ok, out }. Nothing is installed into the system. Asked for
 * twice at once, the second waits: two that set up the same folder would break each other's.
 */
export function findPython(home, run, onStep) {
  const mine = before.then(() => lookFor(home, run, onStep));
  before = mine.catch(() => {});
  return mine;
}
async function lookFor(home, run, onStep) {
  for (const n of names) if ((await run(n, ['-c', READY])).ok) return n;
  const own = ownPython(home);
  const stamp = path.join(home, 'python', 'updated');
  // sites change often and an old yt-dlp stops working, so ours is refreshed weekly
  if (fs.existsSync(stamp) && Date.now() - fs.statSync(stamp).mtimeMs < WEEK && (await run(own, ['-c', READY])).ok) return own;
  onStep?.('Setting up the tools that read a reference');
  await makeOwn(home, run, 'Reading a reference');
  const got = await run(own, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--upgrade', 'numpy', 'yt-dlp']);
  if (!got.ok) throw new Error(`The reference tools could not be installed: ${got.out}`);
  fs.writeFileSync(stamp, '');
  return own;
}

/**
 * What the transcriber runs with: { python, engine }. whisper.cpp when the person has it (its script needs only plain
 * Python), else faster-whisper, installed into the private Python on its own so that reading a reference never waits for it.
 */
export async function findTranscriber(home, run, onStep) {
  const own = ownPython(home);
  if ((await run('whisper-cli', ['--help'])).ok) {
    for (const n of [...names, own]) if ((await run(n, ['-c', 'import sys; assert sys.version_info >= (3, 9)'])).ok) return { python: n, engine: 'whisper.cpp' };
  }
  for (const n of [...names, own]) if ((await run(n, ['-c', 'import sys, faster_whisper; assert sys.version_info >= (3, 9)'])).ok) return { python: n, engine: 'faster-whisper' };
  onStep?.('Setting up the tools that write down speech');
  await makeOwn(home, run, 'Writing down what is said');
  const got = await run(own, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', 'faster-whisper']);
  if (!got.ok) throw new Error(`the speech tools could not be installed: ${got.out.split('\n').at(-1)}`);
  return { python: own, engine: 'faster-whisper' };
}
