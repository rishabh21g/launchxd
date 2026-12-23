// npx launchxd edit [folder] [--film id] [--port n] [--no-open]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { claude } from './agent.mjs';
import { loadMake } from './make.mjs';
import { findProject, isFilm, loadTools, ProjectError } from './project.mjs';
import { startEditor } from './server.mjs';

const HELP = `Usage: npx launchxd edit [film-folder] [options]

Makes and edits LaunchXd films in the browser. In a film's folder it opens that film. Anywhere else it opens the start
screen: say what the film is about, add a reference if you have one, and watch it being made.

  --film <id>   open this film (a key in src/films.ts)
  --port <n>    use this port (default 4117, or a free one)
  --no-open     print the link without opening the browser`;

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

export async function main(argv) {
  try {
    const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { film: { type: 'string' }, port: { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
    if (values.help) return console.log(HELP);
    const port = values.port === undefined ? 4117 : Number(values.port);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ProjectError('--port needs a number from 0 to 65535.');
    const at = whereTo(positionals[0]);
    const opts = { ...at, agent: claude, film: values.film ?? null };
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
