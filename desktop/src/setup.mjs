// The setup screen's side of the app: which tools are there, and which Claude account the editor uses.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Account folders in the home folder, by name only: nothing in them is read. */
export function listAccounts(home = os.homedir()) {
  return fs
    .readdirSync(home, { withFileTypes: true })
    .filter((d) => /^\.claude-[\w.-]+$/.test(d.name) && fs.statSync(path.join(home, d.name), { throwIfNoEntry: false })?.isDirectory())
    .map((d) => path.join(home, d.name))
    .sort();
}

/**
 * The environment for an account: a folder, '' for Claude's usual one, null for what the shell says. The usual one is
 * chosen by leaving the variable out: Claude keeps its sign-in under another name when it is set, even to ~/.claude.
 */
export function withAccount(env, account) {
  const { CLAUDE_CONFIG_DIR: said, ...rest } = env;
  const dir = account ?? said;
  // the editor remembers a pick of its own: this says that the usual one was chosen here
  return dir ? { ...rest, CLAUDE_CONFIG_DIR: dir } : account === '' ? { ...rest, LAUNCHXD_ACCOUNT: 'plain' } : rest;
}

export const checkTools = ({ node, check, cli, env, cwd }) =>
  new Promise((resolve, reject) => execFile(node, [check, cli], { env, cwd, timeout: 40_000 }, (e, out) => {
    try {
      resolve(JSON.parse(out));
    } catch {
      reject(new Error(e?.message ?? 'The tools could not be checked.'));
    }
  }));
