// Python for reading a reference: the person's own when it has what is needed, else a private one in ~/.launchxd.
import fs from 'node:fs';
import path from 'node:path';

const WEEK = 7 * 864e5;
const READY = 'import sys, numpy, yt_dlp; assert sys.version_info >= (3, 10)';

/** A Python with NumPy and yt-dlp. `run(cmd, args)` resolves to { ok, out }. Nothing is installed into the system. */
export async function findPython(home, run, onStep) {
  const names = process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python'];
  for (const n of names) if ((await run(n, ['-c', READY])).ok) return n;
  const dir = path.join(home, 'python');
  const own = path.join(dir, ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  const stamp = path.join(dir, 'updated');
  // sites change often and an old yt-dlp stops working, so ours is refreshed weekly
  if (fs.existsSync(stamp) && Date.now() - fs.statSync(stamp).mtimeMs < WEEK && (await run(own, ['-c', READY])).ok) return own;
  onStep?.('Setting up the tools that read a reference');
  if (!(await run(own, ['-c', 'import sys'])).ok) {
    let base = null;
    for (const n of names) if ((await run(n, ['-c', 'import sys; assert sys.version_info >= (3, 10)'])).ok) base ??= n;
    if (!base) throw new Error('Reading a reference needs Python 3.10 or newer. Install it from python.org, then continue.');
    fs.mkdirSync(home, { recursive: true });
    const made = await run(base, ['-m', 'venv', dir]);
    if (!made.ok) throw new Error(`Python could not be set up: ${made.out}`);
  }
  const got = await run(own, ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', '--upgrade', 'numpy', 'yt-dlp']);
  if (!got.ok) throw new Error(`The reference tools could not be installed: ${got.out}`);
  fs.writeFileSync(stamp, '');
  return own;
}
