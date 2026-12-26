// Writes cli/editor/app.json: what `npx launchxd app` installs, and what each download must be. The zips must be the ones uploaded.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'cli', 'package.json'), 'utf8'));
const about = (arch) => {
  const zip = fs.readFileSync(path.join(ROOT, 'release', `LaunchXd-${version}-${arch}.zip`));
  return { sha256: createHash('sha256').update(zip).digest('hex'), size: zip.length };
};
const info = path.join(ROOT, 'release', 'mac-arm64', 'LaunchXd.app', 'Contents', 'Info.plist');
const macos = execFileSync('/usr/bin/plutil', ['-extract', 'LSMinimumSystemVersion', 'raw', '-o', '-', info], { encoding: 'utf8' }).trim();
const release = { version, macos, arm64: about('arm64'), x64: about('x64') };
fs.writeFileSync(path.join(ROOT, '..', 'cli', 'editor', 'app.json'), `${JSON.stringify(release, null, 2)}\n`);
console.log(release);
