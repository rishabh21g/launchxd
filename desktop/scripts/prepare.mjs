// Puts what the app carries into stage/<arch>/: Node with npm, and the cli folder as npm would publish it.
//   node scripts/prepare.mjs [arm64|x64]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CLI = path.join(ROOT, '..', 'cli');
const CACHE = path.join(ROOT, '.cache');

// From https://nodejs.org/dist/<version>/SHASUMS256.txt. A new version needs both sums.
const NODE = 'v24.24.0';
const SUMS = {
  arm64: 'a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14',
  x64: '584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272',
};

async function nodeArchive(arch) {
  const name = `node-${NODE}-darwin-${arch}`;
  const file = path.join(CACHE, `${name}.tar.gz`);
  const good = () => fs.existsSync(file) && createHash('sha256').update(fs.readFileSync(file)).digest('hex') === SUMS[arch];
  if (!good()) {
    console.log(`Downloading ${name}`);
    const r = await fetch(`https://nodejs.org/dist/${NODE}/${name}.tar.gz`);
    if (!r.ok) throw new Error(`nodejs.org answered ${r.status}.`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    if (!good()) {
      fs.rmSync(file);
      throw new Error(`${name}.tar.gz is not the file nodejs.org published. Nothing was unpacked.`);
    }
  }
  return { name, file };
}

const arch = process.argv[2] ?? process.arch;
if (!SUMS[arch]) throw new Error(`No Node for ${arch}.`);
const STAGE = path.join(ROOT, 'stage', arch);
const { name, file } = await nodeArchive(arch);

for (const f of ['index.html', 'render/master.mjs']) {
  if (!fs.existsSync(path.join(CLI, 'editor', 'dist', f))) throw new Error('The editor is not built. Run: npm --prefix ../cli run build');
}
fs.rmSync(STAGE, { recursive: true, force: true });
const node = path.join(STAGE, 'node');
fs.mkdirSync(node, { recursive: true });
// no headers, manuals or corepack: only what runs
execFileSync('/usr/bin/tar', ['-xzf', file, '-C', node, '--strip-components', '1', ...['LICENSE', 'bin/node', 'bin/npm', 'bin/npx', 'lib/node_modules/npm'].map((p) => `${name}/${p}`)]);

// the same list npm publishes
const { files } = JSON.parse(fs.readFileSync(path.join(CLI, 'package.json'), 'utf8'));
for (const f of ['package.json', ...files]) fs.cpSync(path.join(CLI, f), path.join(STAGE, 'cli', f), { recursive: true });
for (const f of ['serve.mjs', 'check.mjs']) fs.copyFileSync(path.join(ROOT, 'resources', f), path.join(STAGE, f));
console.log(`Ready for ${arch}: Node ${NODE} and launchxd ${JSON.parse(fs.readFileSync(path.join(CLI, 'package.json'), 'utf8')).version}`);
