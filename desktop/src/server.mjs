// The editor's server as a child process: started with the app's own Node, ended with everything it started.
import { execFile, spawn } from 'node:child_process';

const LINK = /LaunchXd editor: (http:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+)/;

/** Every process below `pid` in `ps` output (pid ppid lines), itself not included. */
export function below(pid, table) {
  const kids = new Map();
  for (const l of table.trim().split('\n')) {
    const [p, parent] = l.trim().split(/\s+/).map(Number);
    kids.set(parent, [...(kids.get(parent) ?? []), p]);
  }
  const out = [];
  const walk = (p) => (kids.get(p) ?? []).forEach((k) => (out.push(k), walk(k)));
  walk(pid);
  return out;
}
const processes = () => new Promise((r) => execFile('/bin/ps', ['-axo', 'pid=,ppid='], (e, out) => r(e ? '' : out)));

/**
 * Starts the server in `cwd`: { ready, stop, pid }. `ready` gives its link once it listens, and rejects with what it
 * printed when it does not. It can be stopped before that: installing the agents may take a minute. `grace` is how long
 * it may take to close. `onExit` hears of an end nobody asked for.
 */
export function startServer({ node, serve, cli, args = [], cwd, env, grace = 8000, onLine, onExit }) {
  const child = spawn(node, [serve, cli, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let said = '';
  let url = null;
  let stopping = null;
  let ended = false;
  child.stdin.on('error', () => {});
  const stop = () =>
    (stopping ??= new Promise((done) => {
      if (ended || !child.pid) return done();
      child.once('close', done);
      child.kill('SIGTERM');
      // one that hangs is ended by force, and what it started with it: they are in groups of their own
      setTimeout(async () => {
        if (ended) return;
        const rest = below(child.pid, await processes());
        for (const p of [child.pid, ...rest]) {
          try {
            process.kill(p, 'SIGKILL');
          } catch {
            // it has ended
          }
        }
        setTimeout(done, 500); // a stray holder of the pipe must not keep the app open
      }, grace).unref();
    }));
  const ready = new Promise((resolve, reject) => {
    const hear = (d) => {
      said = (said + d).slice(-8000);
      const hit = !url && LINK.exec(said);
      if (hit) {
        url = hit[1];
        said = '';
        resolve(url);
      } else if (!url) onLine?.(String(d).trim().split('\n').at(-1));
    };
    child.stdout.setEncoding('utf8').on('data', hear);
    child.stderr.setEncoding('utf8').on('data', hear);
    child.on('error', reject);
    child.on('exit', () => (ended = true));
    child.on('close', (code) => {
      if (!url) reject(new Error(said.trim() || `The editor ended with code ${code}.`));
      else if (!stopping) onExit?.(said.trim());
    });
  });
  return { ready, stop, pid: child.pid };
}
