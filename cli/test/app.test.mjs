// npx launchxd app: what is downloaded is checked first, and an app that is there is never lost.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { installApp, older } from '../editor/app.mjs';

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
const mac = { platform: 'darwin', arch: 'arm64', macos: '15.2' };
const onMac = { skip: process.platform !== 'darwin' && 'only a Mac can make and check an app' };
let server, from, body, asked, folder, app;

const about = (zip, version = '2.0.0') => ({ version, macos: '13.0', arm64: { sha256: createHash('sha256').update(zip).digest('hex'), size: zip.length } });
const install = ({ release = about(body), ...o } = {}) => installApp({ release, mac, folders: [folder], from, running: async () => false, ...o });
/** A small signed app, in `dir`. */
const make = (dir, version, id = 'io.github.rishabh21g.launchxd') => {
  const at = path.join(dir, 'LaunchXd.app');
  fs.mkdirSync(path.join(at, 'Contents/MacOS'), { recursive: true });
  fs.copyFileSync('/usr/bin/true', path.join(at, 'Contents/MacOS/LaunchXd'));
  fs.writeFileSync(path.join(at, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>${id}</string><key>CFBundleExecutable</key><string>LaunchXd</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>${version}</string></dict></plist>`);
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', at], { stdio: 'ignore' });
  return at;
};
const zipped = (version, spoil = () => {}) => {
  const dir = fs.mkdtempSync(path.join(temp, 'made-'));
  const at = make(dir, version);
  spoil(at);
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', at, path.join(dir, 'app.zip')]);
  return fs.readFileSync(path.join(dir, 'app.zip'));
};
const version = () => execFileSync('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', path.join(app, 'Contents/Info.plist')], { encoding: 'utf8' }).trim();

before(async () => {
  server = http.createServer((req, res) => (asked.push(req.url), body ? res.end(body) : res.writeHead(404).end()));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  from = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(temp, { recursive: true, force: true });
});
beforeEach(() => {
  [asked, body] = [[], Buffer.from('not an app')];
  folder = fs.mkdtempSync(path.join(temp, 'apps-'));
  app = path.join(folder, 'LaunchXd.app');
});

test('versions are compared as numbers', () => {
  assert.deepEqual([older('0.9.0', '0.12.0'), older('0.12.0', '0.12.1'), older('13', '13.0'), older('15.2', '13.0'), older('1.0.0', '0.12.1')], [true, true, false, false, false]);
});
test('what cannot run it is told before anything is downloaded', async () => {
  await assert.rejects(install({ mac: { ...mac, platform: 'linux' } }), /for Macs/);
  await assert.rejects(install({ release: null }), /no Mac app/);
  await assert.rejects(install({ mac: { ...mac, arch: 'x64' } }), /no Mac app/);
  await assert.rejects(install({ mac: { ...mac, macos: '12.7.1' } }), /needs macOS 13\.0 or newer \(this is 12\.7\.1\)/);
  assert.deepEqual(asked, []);
});
test('a download that is not the published one leaves nothing behind', async () => {
  const release = about(body);
  for (const other of ['not an apq', 'not an', 'not an app and more']) {
    body = Buffer.from(other);
    await assert.rejects(install({ release }), /not the app that was published/, other);
  }
  body = null;
  await assert.rejects(install({ release }), /GitHub answered 404/);
  assert.deepEqual(fs.readdirSync(folder), []);
  assert.equal(asked[0], '/v2.0.0/LaunchXd-2.0.0-arm64.zip');
});
test('it is installed, then kept, and an older one is updated', onMac, async () => {
  body = zipped('2.0.0');
  assert.deepEqual(await install(), { app, did: 'installed' });
  assert.deepEqual(await install(), { app, did: 'kept' });
  assert.equal(asked.length, 1);
  body = zipped('2.1.0');
  assert.deepEqual(await install({ release: about(body, '2.1.0') }), { app, did: 'updated' });
  assert.equal(version(), '2.1.0');
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', app], { stdio: 'ignore' });
  assert.deepEqual(fs.readdirSync(folder), ['LaunchXd.app']);
});
test('an app that is there stays when the new one is spoiled, is open, or is another app', onMac, async () => {
  make(folder, '1.0.0');
  body = zipped('2.0.0', (at) => fs.appendFileSync(path.join(at, 'Contents/Info.plist'), ' '));
  await assert.rejects(install(), /did not unpack whole/);
  body = zipped('1.9.0');
  await assert.rejects(install(), /did not unpack whole/);
  body = zipped('2.0.0');
  await assert.rejects(install({ product: { name: 'LaunchXd', id: 'com.example.wanted' }, folders: [fs.mkdtempSync(path.join(temp, 'apps-'))] }), /did not unpack whole/);
  await assert.rejects(install({ running: async () => true }), /LaunchXd is open/);
  let looked = 0;
  await assert.rejects(install({ running: async () => looked++ > 0 }), /opened meanwhile/);
  assert.equal(version(), '1.0.0');
  fs.rmSync(app, { recursive: true });
  make(folder, '1.0.0', 'com.example.other');
  await assert.rejects(install(), /another app/);
  assert.deepEqual(fs.readdirSync(folder), ['LaunchXd.app']);
});
test('it goes where it is already, or where this person may write', { skip: (process.platform !== 'darwin' && onMac.skip) || (process.getuid() === 0 && 'root may write anywhere') }, async () => {
  const mine = path.join(temp, 'mine');
  body = zipped('2.0.0');
  fs.chmodSync(folder, 0o555);
  assert.equal((await install({ folders: [folder, mine] })).app, path.join(mine, 'LaunchXd.app'));
  fs.chmodSync(folder, 0o755);
  assert.equal((await install({ folders: [folder, mine] })).did, 'kept');
});
