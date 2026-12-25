// What the app remembers between starts, in one small file: films opened, folders chosen, where the window was.
import fs from 'node:fs';
import path from 'node:path';

const KEEP = 10;

export function createStore(file) {
  let state = {};
  try {
    const read = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (read && typeof read === 'object' && !Array.isArray(read)) state = read;
  } catch {
    // the first start, or a damaged file: nothing in it is worth stopping for
  }
  const set = (next) => {
    state = { ...state, ...next };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.new`, JSON.stringify({ version: 1, ...state }, null, 2));
    fs.renameSync(`${file}.new`, file);
  };
  const text = (k) => (typeof state[k] === 'string' ? state[k] : null);
  const films = () => (Array.isArray(state.recent) ? state.recent : []).filter((f) => typeof f === 'string');
  return {
    set,
    get ready() {
      return state.ready === true;
    },
    /** The Claude account folder: a path, '' for Claude's usual one, or null for what the shell says. */
    get account() {
      return text('account');
    },
    get folder() {
      return text('folder');
    },
    /** What was open last: a film or a folder. */
    get last() {
      return text('last');
    },
    get bounds() {
      const b = state.bounds;
      return b && ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(b[k])) ? b : null;
    },
    /** Films opened, newest first; one that was moved or deleted is left out, and comes back with its folder. */
    recent: () => films().filter((f) => fs.existsSync(f)),
    opened: (film) => set({ recent: [film, ...films().filter((f) => f !== film)].slice(0, KEEP) }),
    forget: () => set({ recent: [] }),
  };
}
