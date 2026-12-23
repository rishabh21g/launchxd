// node smoke.mjs <launchxd.js> <film>: starts the real editor on a real film and checks that its page, the built film
// and the library arrive. No browser and no agent.
import { spawn } from 'node:child_process';

const [bin, film] = process.argv.slice(2);
const child = spawn(process.execPath, [bin, 'edit', film, '--no-open', '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
const give = setTimeout(() => done(new Error('the editor did not start in 60 s')), 60_000);
function done(e) {
  clearTimeout(give);
  child.kill('SIGTERM');
  if (e) {
    console.error(`smoke: ${e.message}`);
    process.exitCode = 1;
  } else console.log('smoke: the editor serves its page, the film and the library');
}
let out = '';
let begun = false;
child.on('exit', (code) => !begun && done(new Error(`the editor ended with code ${code}`)));
child.stdout.setEncoding('utf8').on('data', async (d) => {
  out += d;
  const url = /http:\/\/\S+token=\S+/.exec(out)?.[0];
  if (!url || begun) return;
  begun = true;
  try {
    const open = await fetch(url, { redirect: 'manual' });
    const cookie = open.headers.get('set-cookie').split(';')[0];
    const get = async (p, at = url) => {
      const r = await fetch(new URL(p, at), { headers: { cookie } });
      if (!r.ok) throw new Error(`${p}: ${r.status}`);
      return r;
    };
    if (!/<div id="root">/.test(await (await get('/')).text())) throw new Error('the page is missing');
    const reader = (await get('/api/events')).body.pipeThrough(new TextDecoderStream()).getReader();
    let s = '';
    while (!s.includes('\n\n')) s += (await reader.read()).value;
    await reader.cancel();
    const hello = JSON.parse(/data: (.*)\n\n/.exec(s)[1]);
    if (!hello.build.ok) throw new Error(`the film does not build: ${JSON.stringify(hello.build.errors)}`);
    if (!/src\/films\/main\/Film\.tsx/.test(await (await get('/stage/stage.js', hello.stage)).text())) throw new Error('the film was built without its source places');
    if (hello.pieces.length < 100) throw new Error(`the library has ${hello.pieces.length} pieces`);
    done();
  } catch (e) {
    done(e);
  }
});
