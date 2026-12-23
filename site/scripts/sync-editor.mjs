// Copies the real editor's page into src/live, so the pictures on this site are the product itself.
// Run `npm run sync-editor` after the editor changes, then `npm run check`: the demo data is typed against the
// editor's own types, so anything it no longer matches shows up there.
// Only src/live/editor/api.ts is ours: it plays a script instead of talking to the editor's local server.
import fs from 'node:fs';
import path from 'node:path';

const from = path.resolve(import.meta.dirname, '../../editor/src');
const to = path.resolve(import.meta.dirname, '../src');
const OURS = new Set(['api.ts']);

const copy = (a, b) => {
  fs.mkdirSync(path.dirname(b), { recursive: true });
  fs.copyFileSync(a, b);
  console.log(path.relative(to, b));
};
copy(path.join(from, 'App.tsx'), path.join(to, 'live/App.tsx'));
for (const f of fs.readdirSync(path.join(from, 'editor'))) if (!OURS.has(f)) copy(path.join(from, 'editor', f), path.join(to, 'live/editor', f));
// the parts the editor is built with; this site uses the same ones
for (const dir of ['ui', 'wensity', 'magicui']) {
  for (const f of fs.readdirSync(path.join(from, 'components', dir))) copy(path.join(from, 'components', dir, f), path.join(to, 'components', dir, f));
}
