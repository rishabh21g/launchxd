// npx launchxd [folder] [--agent claude|codex] [--film id] [--port n] [--no-open]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chooseAgent } from './agent.mjs';
import { loadMake } from './make.mjs';
import { findProject, isFilm, loadTools, ProjectError } from './project.mjs';
import { startEditor } from './server.mjs';
import { agentsReady } from './start.mjs';

const CLI = fileURLToPath(new URL('../bin/launchxd.js', import.meta.url));

function open(url) {
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : ['xdg-open', [url]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

/** What to open: a film, or the start screen of a folder. A folder that does not exist yet names the new film. */
export function whereTo(given, cwd = process.cwd()) {
  if (given) {
    const dir = path.resolve(cwd, given);
    if (isFilm(dir)) return { root: fs.realpathSync(dir) };
    if (!fs.existsSync(dir) && fs.existsSync(path.dirname(dir))) return { cwd: fs.realpathSync(path.dirname(dir)), name: path.basename(dir) };
    if (!fs.existsSync(dir)) throw new ProjectError(`There is no folder at ${path.dirname(dir)}.`);
    if (!fs.statSync(dir).isDirectory()) throw new ProjectError(`${dir} is a file. Give a film’s folder.`);
    return { cwd: fs.realpathSync(dir) };
  }
  try {
    return { root: findProject(undefined, cwd) };
  } catch (e) {
    if (!(e instanceof ProjectError)) throw e;
    return { cwd: fs.realpathSync(cwd) };
  }
}

/** Installs the agents in `cwd` when any is missing. A failure is told and is not the end: the start screen offers it too. */
export async function ensureAgents(cwd, install = () => new Promise((r) => spawn(process.execPath, [CLI, 'install'], { cwd, stdio: 'inherit' }).on('error', () => r(1)).on('close', r))) {
  if (agentsReady(cwd)) return true;
  console.log('Installing LaunchXd’s agents (once per folder)');
  await install();
  if (agentsReady(cwd)) return true;
  console.log('\nThe agents are not installed; the reason is above. The editor opens anyway: films you have can be edited.');
  return false;
}

export async function main(argv) {
  if (argv[0] === '-h' || argv[0] === '--help') return void spawn(process.execPath, [CLI, '--help'], { stdio: 'inherit' });
  try {
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { agent: { type: 'string' }, film: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' } } });
    const port = values.port === undefined ? 4117 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ProjectError('--port needs a number from 0 to 65535.');
    const at = whereTo(positionals[0]);
    const agent = await chooseAgent({ pick: values.agent });
    await ensureAgents(at.root ?? at.cwd);
    const opts = { ...at, agent, film: values.film ?? null };
    if (at.root) {
      // say what is missing before anything starts; a film cut off while it was set up is finished in the editor
      if (loadMake(at.root)?.done?.includes('setup') !== false) loadTools(at.root);
      console.log(`Building ${at.root}`);
    }
    let editor;
    try {
      editor = await startEditor({ ...opts, port });
    } catch (e) {
      if (e.code !== 'EADDRINUSE' || values.port !== undefined) throw e;
      editor = await startEditor({ ...opts, port: 0 });
    }
    if (editor.build()?.ok === false) console.log('The film does not build yet. The editor shows why, and updates when it is fixed.');
    console.log(`\nLaunchXd editor: ${editor.url}\nPress Ctrl+C to stop.`);
    if (!values['no-open']) open(editor.url);
    let closing = false;
    const stop = () => {
      if (closing) process.exit(1);
      closing = true;
      editor.close().then(() => process.exit(0));
    };
    process.on('SIGINT', stop).on('SIGTERM', stop);
  } catch (e) {
    if (e.code === 'EADDRINUSE') console.error('launchxd: that port is in use. Pick another with --port.');
    else console.error(`launchxd: ${e instanceof ProjectError || e.code?.startsWith('ERR_PARSE') ? e.message : e.stack}`);
    process.exit(1);
  }
}
