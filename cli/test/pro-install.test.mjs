// npx launchxd pro: only who signed in and has a plan gets the app, and the sign-in is kept for this person alone.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { keepAccount, readAccount, thisComputer } from '../editor/account.mjs';
import { installApp } from '../editor/app.mjs';
import { getPro } from '../editor/pro-install.mjs';

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'launchxd-')));
const mac = { platform: 'darwin', arch: 'arm64', macos: '15.2' };
const computer = { id: 'c'.repeat(64), name: 'Test Mac' };
const onMac = { skip: process.platform !== 'darwin' && 'only a Mac can make and check an app' };
let server, url, home, asked, on, browsed, said, zip;

before(async () => {
  server = http.createServer((req, res) => {
    let text = '';
    req.on('data', (c) => (text += c)).on('end', () => {
      const body = text ? JSON.parse(text) : null;
      asked.push({ at: req.url, token: req.headers.authorization ?? null, body });
      const say = (status, b) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(b));
      if (req.url === '/api/auth/device/code') return say(200, { device_code: 'dev', user_code: 'ABCD2345', verification_uri_complete: `${url}/device?user_code=ABCD2345`, interval: 5, expires_in: 60 });
      if (req.url === '/api/auth/device/token') return say(...(on.answers.shift() ?? [400, { error: 'authorization_pending' }]));
      if (req.url === '/file') return res.end(zip);
      if (req.headers.authorization !== `Bearer ${on.token}`) return say(401, { error: 'signed_out', message: 'Sign in first.' });
      if (req.url === '/api/pass') {
        if (on.pass) return say(...on.pass);
        if (!on.known && !body.add) return say(409, { error: 'removed', message: 'Removed.' });
        on.known = true;
        return say(200, { pass: 'signed', plan: 'monthly' });
      }
      return say(200, { release: { version: '3.0.0', macos: '13.0', arm64: zip && { sha256: createHash('sha256').update(zip).digest('hex'), size: zip.length } }, url: `${url}/file` });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.close();
  fs.rmSync(temp, { recursive: true, force: true });
});
beforeEach(() => {
  [asked, browsed, said, zip] = [[], [], [], null];
  on = { token: 'tok', known: false, pass: null, answers: [[400, { error: 'authorization_pending' }], [200, { access_token: 'tok' }]] };
  home = path.join(fs.mkdtempSync(path.join(temp, 'home-')), '.launchxd');
});
const get = (o = {}) => getPro({ url, home, mac, computer, say: (s) => said.push(s), browse: async (l) => browsed.push(l), pause: async () => {}, install: async ({ product, release, link }) => ({ app: product.name, did: 'installed', release, link }), ...o });

test('before it is on sale, nothing is asked of anybody', async () => {
  await assert.rejects(get({ url: '' }), /not on sale yet/);
  await assert.rejects(get({ mac: { ...mac, platform: 'linux' } }), /for Macs/);
  assert.deepEqual(asked, []);
});
test('it signs in with a code, takes a place for this computer, and is given the app', async () => {
  const r = await get();
  assert.deepEqual([r.app, r.did, r.version, r.link], ['LaunchXd Pro', 'installed', '3.0.0', `${url}/file`]);
  assert.match(said[0], /ABCD2345/);
  assert.deepEqual(browsed, [`${url}/device?user_code=ABCD2345`]);
  assert.deepEqual(asked.find((a) => a.at === '/api/pass').body, { computer, add: true });
  assert.deepEqual(readAccount(home, url), { token: 'tok', pass: 'signed' });
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(home, 'account.json')).mode & 0o777, 0o600);
  // the file itself is asked for without the token
  assert.ok(!asked.some((a) => a.at === '/file' && a.token));
});
test('the next time it does not ask again', async () => {
  await get();
  [asked, browsed] = [[], []];
  await get();
  assert.deepEqual([asked.map((a) => a.at), browsed], [['/api/pass', '/api/download?arch=arm64'], []]);
});
test('signed out or removed, it signs in again', async () => {
  await get();
  Object.assign(on, { known: false, answers: [[200, { access_token: 'tok' }]] });
  await get();
  assert.equal(browsed.length, 2);
  Object.assign(on, { token: 'new', answers: [[200, { access_token: 'new' }]] });
  await get();
  assert.equal(readAccount(home, url).token, 'new');
});
test('without a plan, or with both places taken, nothing is downloaded', async () => {
  on.pass = [402, { error: 'no_plan', message: 'You have no plan yet.' }];
  await assert.rejects(get(), /You have no plan yet\. Choose one at .*\/account/);
  assert.equal(browsed.at(-1), `${url}/account`);
  on.pass = [409, { error: 'full', message: 'Your plan is in use on 2 computers: A and B.' }];
  await assert.rejects(get(), /A and B/);
  assert.ok(!asked.some((a) => a.at.startsWith('/api/download')));
});
test('a no, and a code that is too old, end it', async () => {
  on.answers = [[400, { error: 'access_denied' }]];
  await assert.rejects(get(), /said no/);
  on.answers = [];
  await assert.rejects(get(), /too old/);
  assert.equal(readAccount(home, url), null);
});
test("another server is not sent this one's token", () => {
  keepAccount(home, url, { token: 'tok' });
  assert.equal(readAccount(home, 'https://other.example'), null);
});
test('this computer is told apart by a hash, not by its number', onMac, async () => {
  const { id, name } = await thisComputer();
  assert.match(id, /^[0-9a-f]{64}$/);
  assert.ok(name);
  assert.ok(!execFileSync('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], { encoding: 'utf8' }).includes(id));
});
test('the app is checked and put beside the free one', onMac, async () => {
  const dir = fs.mkdtempSync(path.join(temp, 'made-'));
  const at = path.join(dir, 'LaunchXd Pro.app');
  fs.mkdirSync(path.join(at, 'Contents/MacOS'), { recursive: true });
  fs.copyFileSync('/usr/bin/true', path.join(at, 'Contents/MacOS/LaunchXd'));
  fs.writeFileSync(path.join(at, 'Contents/Info.plist'), '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>CFBundleIdentifier</key><string>io.github.rishabh21g.launchxd-pro</string><key>CFBundleExecutable</key><string>LaunchXd</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>3.0.0</string></dict></plist>');
  execFileSync('/usr/bin/codesign', ['--force', '--sign', '-', at], { stdio: 'ignore' });
  execFileSync('/usr/bin/ditto', ['-c', '-k', '--keepParent', at, path.join(dir, 'a.zip')]);
  zip = fs.readFileSync(path.join(dir, 'a.zip'));
  const folder = fs.mkdtempSync(path.join(temp, 'apps-'));
  fs.mkdirSync(path.join(folder, 'LaunchXd.app'));
  const install = (o) => installApp({ ...o, folders: [folder], running: async () => false });
  assert.deepEqual([(await get({ install })).did, (await get({ install })).did], ['installed', 'kept']);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['LaunchXd Pro.app', 'LaunchXd.app']);
});
