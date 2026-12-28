// The Claude accounts on this computer. Claude keeps each in a folder that CLAUDE_CONFIG_DIR names, and most people pick
// one with an alias; the editor starts `claude` itself and sees no alias, so it offers the same ones by the same names.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const FILES = ['.zshrc', '.zprofile', '.zshenv', '.bashrc', '.bash_profile', '.bash_aliases', '.aliases', '.profile'];
const ALIAS = /^[ \t]*alias[ \t]+([\w.-]+)=(.*)$/gm;
const FOLDER = /\bCLAUDE_CONFIG_DIR=(?:"([^"]+)"|\\?'([^']+?)\\?'|([^\s"']+))\s+(?:command\s+)?claude\b/;

/** The aliases that start Claude in a folder. Only those lines are used of what a start-up file holds. */
export function aliasesIn(text, home) {
  return [...text.matchAll(ALIAS)].flatMap(([, name, value]) => {
    const m = FOLDER.exec(value.replaceAll('\\"', '"'));
    const dir = m && (m[1] ?? m[2] ?? m[3]).replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, home);
    return dir && path.isAbsolute(dir) && !dir.includes('$') ? [{ dir: path.normalize(dir).replace(/(?<=.)[\\/]+$/, ''), name }] : [];
  });
}

/**
 * Every account there is to pick: { dir, name }. '' is plain `claude`: the variable left out is not the same as set to
 * ~/.claude, since Claude keeps its sign-in under another name then.
 */
export function listAccounts({ home = os.homedir(), env = process.env } = {}) {
  const found = [{ dir: '', name: 'Claude Code' }];
  const add = (a) => !found.some((f) => f.dir === a.dir) && found.push(a);
  const short = (dir) => (dir.startsWith(home + path.sep) ? `~${dir.slice(home.length)}` : dir);
  for (const f of FILES) {
    try {
      aliasesIn(fs.readFileSync(path.join(home, f), 'utf8'), home).filter((a) => fs.existsSync(a.dir)).forEach(add);
    } catch {
      // not there
    }
  }
  try {
    // a folder Claude has been used in, by its name only
    for (const n of fs.readdirSync(home).sort()) if (/^\.claude-[\w.-]+$/.test(n) && fs.existsSync(path.join(home, n, '.claude.json'))) add({ dir: path.join(home, n), name: `~/${n}` });
  } catch {
    // a home that cannot be listed
  }
  if (env.CLAUDE_CONFIG_DIR) add({ dir: env.CLAUDE_CONFIG_DIR, name: short(env.CLAUDE_CONFIG_DIR) });
  // someone who gave Claude's usual folder a name of their own picks it by that; plain `claude` stays only while it is in use
  const named = found.some((f) => f.dir === path.join(home, '.claude'));
  return named && env.CLAUDE_CONFIG_DIR ? found.filter((f) => f.dir) : found;
}
