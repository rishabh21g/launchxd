// `npx launchxd pro`: signs in, and puts LaunchXd Pro in Applications for who has a plan. The same command updates it.
// Nothing of Pro is in this package: the site's server says what the newest version is and where it can be had.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { askServer, homeOf, keepAccount, readAccount, signIn, thisComputer } from './account.mjs';
import { installApp, thisMac } from './app.mjs';

const PRO = { name: 'LaunchXd Pro', id: 'io.github.rishabh21g.launchxd-pro' };
const SERVER = JSON.parse(fs.readFileSync(new URL('./pro-server.json', import.meta.url), 'utf8')).url;
const open = (what) => new Promise((resolve) => execFile('/usr/bin/open', [what], (err) => resolve(!err)));

/** `url`, `home`, `mac`, `computer`, `install`, `browse` and `pause` replace the server and this Mac, in tests. */
export async function getPro({ url = SERVER, home = homeOf(), say = () => {}, mac, computer, install = installApp, browse = open, pause }) {
  if (!url) throw new Error('LaunchXd Pro is not on sale yet.');
  const { platform, arch } = mac ?? (await thisMac());
  if (platform !== 'darwin') throw new Error('LaunchXd Pro is for Macs.');
  const here = computer ?? (await thisComputer());

  const enter = async () => {
    const token = await signIn(
      url,
      ({ code, link }) => {
        say(`Your code: ${code}\nSay yes to it in your browser: ${link}`);
        void browse(link);
      },
      { pause },
    );
    keepAccount(home, url, { token });
    return token;
  };
  const askPass = (token, add) => askServer(url, 'POST', '/api/pass', { token, body: { computer: here, add } });

  let token = readAccount(home, url)?.token;
  let got = token ? await askPass(token, false) : null;
  // signed out meanwhile, or this computer was removed: both take signing in again
  if (!got || got.status === 401 || got.body.error === 'removed') {
    token = await enter();
    got = await askPass(token, true);
  }
  if (got.status === 402) {
    void browse(`${url}/account`);
    throw new Error(`${got.body.message} Choose one at ${url}/account, then run this again.`);
  }
  if (got.status !== 200) throw new Error(got.body.message ?? 'Your plan could not be checked. Try again in a minute.');
  keepAccount(home, url, { token, pass: got.body.pass });

  const { status, body } = await askServer(url, 'GET', `/api/download?arch=${arch}`, { token });
  if (status !== 200) throw new Error(body.message ?? 'The download could not be started. Try again in a minute.');
  return { ...(await install({ product: PRO, release: body.release, link: body.url, say, mac })), version: body.release.version };
}

export async function main(args) {
  try {
    const other = args.find((a) => a !== '--no-open');
    if (other) throw new Error(`${other} is not an option of launchxd pro. The only one is --no-open.`);
    const { app, did, version } = await getPro({ say: console.log });
    console.log(did === 'kept' ? `LaunchXd Pro is up to date: ${app}` : `LaunchXd Pro ${version} is ${did}: ${app}`);
    if (!args.includes('--no-open') && !(await open(app))) console.log('Open it from Applications.');
  } catch (e) {
    console.error(`launchxd: ${e.message}`);
    process.exitCode = 1;
  }
}
