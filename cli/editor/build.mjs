// Builds the film for the stage, with a JSX runtime that remembers where every element was written.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'stage');
const JSX = 'launchxd-jsx';

export async function createBuilder(root, tools) {
  const work = path.join(root, '.launchxd');
  fs.mkdirSync(work, { recursive: true });
  fs.writeFileSync(path.join(work, '.gitignore'), '*\n');
  // esbuild lets a tsconfig win over its own JSX options, so the runtime is set in one that extends the film's
  const tsconfig = path.join(work, 'tsconfig.json');
  const parent = fs.existsSync(path.join(root, 'tsconfig.json')) ? { extends: '../tsconfig.json' } : {};
  fs.writeFileSync(tsconfig, JSON.stringify({ ...parent, compilerOptions: { jsx: 'react-jsxdev', jsxImportSource: JSX } }, null, 2) + '\n');

  const link = {
    name: 'launchxd-stage',
    setup(build) {
      build.onResolve({ filter: /^launchxd-film$/ }, () => ({ path: path.join(root, 'src', 'films.ts') }));
      build.onResolve({ filter: /^launchxd-jsx\// }, () => ({ path: path.join(STAGE, 'jsx-runtime.js') }));
      // the stage's own files sit outside the film: their packages come from the film too
      build.onResolve({ filter: /^[^./]/ }, async (a) => {
        if (a.pluginData === JSX || path.dirname(a.importer) !== STAGE) return undefined;
        const own = await build.resolve(a.path, { resolveDir: root, kind: a.kind, pluginData: JSX });
        if (!own.errors.length) return own;
        const nested = tools.resolve(a.path);
        return nested ? { path: nested } : own;
      });
    },
  };
  const ctx = await tools.esbuild.context({
    absWorkingDir: root,
    entryPoints: { stage: path.join(STAGE, 'entry.js') },
    outdir: path.join(work, 'stage'),
    write: false,
    bundle: true,
    keepNames: true, // two films may both have a Line; the bundler would call one Line2
    format: 'esm',
    target: 'es2022',
    sourcemap: false,
    logLevel: 'silent',
    tsconfig,
    define: { 'process.env.NODE_ENV': '"development"' },
    loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file', '.otf': 'file', '.png': 'file', '.jpg': 'file', '.jpeg': 'file', '.webp': 'file', '.svg': 'file', '.mp4': 'file', '.mp3': 'file', '.wav': 'file' },
    plugins: [link],
  });

  let files = new Map();
  return {
    /** Rebuilds. A failed build keeps the last good files. */
    async build() {
      try {
        const r = await ctx.rebuild();
        files = new Map(r.outputFiles.map((f) => [path.basename(f.path), Buffer.from(f.contents)]));
        return { ok: true };
      } catch (e) {
        const errors = (e.errors ?? []).slice(0, 5).map((x) => ({ text: x.text, file: x.location?.file, line: x.location?.line }));
        return { ok: false, errors: errors.length ? errors : [{ text: String(e.message ?? e) }] };
      }
    },
    file: (name) => files.get(name),
    dispose: () => ctx.dispose(),
  };
}
