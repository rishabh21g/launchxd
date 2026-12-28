// stills.mjs: draws single pictures written in React. thumbs.mjs and posts.mjs use it; it is not run by itself.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

/**
 * Opens an entry file that registers a composition "facts" (its props say what there is) beside the pictures, and hands
 * `work` the facts and a `shoot(id, options)` that gives the path of a finished picture in a temporary folder. The browser
 * and the folder are gone afterwards, whatever happens. LAUNCHXD_GL, LAUNCHXD_BROWSER: as in frames.mjs.
 */
export async function withStills(entry, work) {
  let bundler, renderer;
  try {
    const cli = createRequire(createRequire(path.join(process.cwd(), 'package.json')).resolve('@remotion/cli/package.json'));
    [bundler, renderer] = [cli('@remotion/bundler'), cli('@remotion/renderer')];
  } catch {
    throw new Error('Remotion is not installed here: run npm install in the film project first.');
  }
  const { env } = process;
  const shared = { logLevel: 'error', chromiumOptions: { gl: env.LAUNCHXD_GL || null }, browserExecutable: env.LAUNCHXD_BROWSER || null };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-stills-'));
  let browser;
  let count = 0;
  try {
    const serveUrl = await bundler.bundle({ entryPoint: path.resolve(entry), outDir: path.join(tmp, 'bundle') });
    browser = await renderer.openBrowser('chrome', shared);
    const all = await renderer.getCompositions(serveUrl, { ...shared, puppeteerInstance: browser });
    const shoot = async (id, options) => {
      const output = path.join(tmp, `${++count}.${options.imageFormat === 'png' ? 'png' : 'jpg'}`);
      await renderer.renderStill({ ...shared, puppeteerInstance: browser, serveUrl, composition: all.find((c) => c.id === id), output, overwrite: true, ...options });
      return output;
    };
    return await work(all.find((c) => c.id === 'facts').defaultProps, shoot);
  } finally {
    await browser?.close({ silent: true });
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Writes JSON so that whoever reads it at the same moment never sees half of it. */
export function writeWhole(file, value) {
  fs.writeFileSync(`${file}.part`, `${JSON.stringify(value, null, 1)}\n`);
  fs.renameSync(`${file}.part`, file);
}
