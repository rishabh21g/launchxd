// One program at a time at the files of a brand, also when two editors are open.
import fs from 'node:fs';
import path from 'node:path';

const STALE = 15 * 60_000; // a lock is touched as the work goes on; one this old was left by an editor that ended

/** { touch, free } while it is held, or null when another has it. */
export function takeLock(at) {
  const mine = `${process.pid} ${Math.random()}`;
  fs.mkdirSync(path.dirname(at), { recursive: true });
  try {
    if (Date.now() - fs.statSync(at).mtimeMs > STALE) fs.rmSync(at, { force: true });
  } catch {
    // there is none
  }
  try {
    fs.writeFileSync(at, mine, { flag: 'wx' });
  } catch {
    return null;
  }
  const held = () => {
    try {
      return fs.readFileSync(at, 'utf8') === mine;
    } catch {
      return false;
    }
  };
  return { touch: () => held() && fs.utimesSync(at, new Date(), new Date()), free: () => held() && fs.rmSync(at, { force: true }) };
}

/** Does `work` on every one of `list`, at most `n` at once. */
export async function each(list, n, work) {
  const left = [...list];
  await Promise.all(Array.from({ length: Math.min(n, left.length) }, async () => {
    while (left.length) await work(left.shift());
  }));
}
