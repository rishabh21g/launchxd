// Runs the editor's server for the Mac app, with the app's own Node: node serve.mjs <cli folder> [arguments].
// The app holds the other end of standard input. When it goes, however it goes, the server ends too.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [cli, ...args] = process.argv.slice(2);
let ending = false;
const end = () => {
  if (ending) return;
  ending = true;
  // before the editor listens there is nothing to close, and no handler: the signal then just ends it
  process.kill(process.pid, 'SIGTERM');
};
process.stdin.on('end', end).on('close', end).on('error', end).resume();

const { main } = await import(pathToFileURL(path.join(cli, 'editor', 'main.mjs')).href);
await main([...args, '--no-open', '--port', '0']);
