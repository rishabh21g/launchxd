// Puts the kit's master render, and its check of web addresses, into the package: the kit's files are the only source, and npm packs just this folder.
import fs from 'node:fs';
const from = new URL('../skills/launchxd/kit/scripts/', import.meta.url);
const to = new URL('./editor/dist/render/', import.meta.url);
fs.mkdirSync(to, { recursive: true });
for (const f of ['master.mjs', 'master.tsx', 'safe.mjs']) fs.copyFileSync(new URL(f, from), new URL(f, to));
