// Finds a LaunchXd film project and the packages the stage is built with. They come from the film's own
// node_modules, so the editor plays the film with the versions it will be rendered with.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

export class ProjectError extends Error {}

export const isFilm = (dir) => fs.existsSync(path.join(dir, 'src', 'films.ts')) && fs.existsSync(path.join(dir, 'package.json'));

/** The film folder: the one given, or the nearest one at or above the current folder. */
export function findProject(given, cwd = process.cwd()) {
  if (given) {
    const dir = path.resolve(cwd, given);
    if (isFilm(dir)) return fs.realpathSync(dir);
    throw new ProjectError(`${dir} is not a LaunchXd film: it has no src/films.ts.`);
  }
  for (let dir = path.resolve(cwd); ; dir = path.dirname(dir)) {
    if (isFilm(dir)) return fs.realpathSync(dir);
    if (dir === path.dirname(dir)) break;
  }
  throw new ProjectError('No LaunchXd film here. Run this inside a film folder, or name one: npx launchxd edit <folder>');
}

/** Resolves the build tools from the film. A film made before 0.5.0 gets them through @remotion/cli. */
export function loadTools(root) {
  const own = createRequire(path.join(root, 'package.json'));
  const from = [own];
  for (const via of ['@remotion/cli/package.json', '@remotion/bundler/package.json']) {
    try {
      from.push(createRequire(own.resolve(via)));
    } catch {
      // not installed, or it hides its package.json: the film's own packages still count
    }
  }
  const find = (name) => {
    for (const req of from) {
      try {
        return req.resolve(name);
      } catch {
        // try the next place
      }
    }
    return null;
  };
  const missing = ['react', 'react-dom', 'remotion', 'esbuild', '@remotion/player'].filter((n) => !find(n));
  if (missing.length) {
    if (!fs.existsSync(path.join(root, 'node_modules'))) throw new ProjectError(`The film's packages are not installed. Run:\n  cd "${root}" && npm install`);
    const remotion = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).dependencies?.remotion ?? 'latest';
    const names = missing.map((n) => (n === '@remotion/player' ? `${n}@${remotion}` : n)).join(' ');
    throw new ProjectError(`The editor needs ${missing.join(', ')}. Run:\n  cd "${root}" && npm install --save-exact ${names}`);
  }
  return { esbuild: own(find('esbuild')), resolve: find, tsc: find('typescript/bin/tsc') };
}

/** An absolute path for `rel` inside `base`, or null when it would leave it (symlinks included). */
export function inside(base, rel) {
  const root = fs.realpathSync(base);
  const full = path.resolve(root, rel);
  const within = (p) => p === root || p.startsWith(root + path.sep);
  if (!within(full) || !fs.existsSync(full)) return null;
  const real = fs.realpathSync(full);
  return within(real) ? real : null;
}
