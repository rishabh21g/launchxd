// Says which tools are there, as JSON: node check.mjs <cli folder>. It uses the editor's own checks, so both agree.
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const load = (f) => import(pathToFileURL(path.join(process.argv[2], 'editor', f)).href);
const [{ ADAPTERS }, { runner }, { needFfmpeg }] = await Promise.all([load('agent.mjs'), load('proc.mjs'), load('ffmpeg.mjs')]);
const run = runner(AbortSignal.timeout(20_000), process.cwd());
const version = async (cmd, args) => /\d+(\.\d+)+/.exec((await run(cmd, args)).out)?.[0] ?? null;

const ffmpeg = async () => {
  try {
    await needFfmpeg(run);
    // the first line names it; the last ones are its libraries
    return { id: 'ffmpeg', name: 'FFmpeg', ok: true, version: /ffmpeg version (\S+)/.exec((await run('ffmpeg', ['-version'])).all)?.[1] ?? null };
  } catch (e) {
    return { id: 'ffmpeg', name: 'FFmpeg', ok: false, say: 'Not installed. Making a film needs it.', command: e.message.split('\n')[1] ?? null, link: 'https://ffmpeg.org/download.html' };
  }
};
const agent = async (a) => {
  const [cmd, ...before] = a.command();
  const [problem, v] = await Promise.all([a.problem(), version(cmd, [...before, '--version'])]);
  return { id: a.id, name: a.name, ok: !problem, version: v, ...(problem ?? {}) };
};
console.log(JSON.stringify(await Promise.all([ffmpeg(), ...ADAPTERS.map(agent)])));
