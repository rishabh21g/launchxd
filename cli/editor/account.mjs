// The person's LaunchXd account on this computer, as the site's server knows it: signing in with a code, and what it says about
// the plan. Kept in ~/.launchxd/account.json, where `npx launchxd pro` of the free app puts it too: this file is the same in both.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLIENT = 'launchxd';
const WAIT = 20_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (cmd, args) => new Promise((resolve) => execFile(cmd, args, (err, out) => resolve(err ? '' : String(out).trim())));

export const homeOf = () => process.env.LAUNCHXD_HOME || path.join(os.homedir(), '.launchxd');
export const fileOf = (home) => path.join(home, 'account.json');

/** What is kept for this server: { token, pass }, or null. Something of another server is not ours to send. */
export function readAccount(home, url) {
  try {
    const a = JSON.parse(fs.readFileSync(fileOf(home), 'utf8'));
    return a?.server === url && typeof a.token === 'string' ? { token: a.token, pass: typeof a.pass === 'string' ? a.pass : null } : null;
  } catch {
    return null;
  }
}
/** Only this person may read it: the token is as good as being signed in. */
export function keepAccount(home, url, { token, pass = null }) {
  fs.mkdirSync(home, { recursive: true });
  const next = `${fileOf(home)}.${process.pid}`;
  fs.writeFileSync(next, `${JSON.stringify({ version: 1, server: url, token, pass }, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(next, fileOf(home));
}

/** This computer: a name for the person, and a hash that tells it from their others and says nothing else about it. */
export async function thisComputer() {
  const uuid = (await run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])).match(/"IOPlatformUUID" = "([^"]+)"/)?.[1];
  if (!uuid) throw new Error('This Mac could not be told apart from others.');
  return { id: createHash('sha256').update(`launchxd:${uuid}`).digest('hex'), name: (await run('/usr/sbin/scutil', ['--get', 'ComputerName'])) || os.hostname() };
}

/** Asks the server: { status, body }. Throws in words when it was not reached. */
export async function askServer(url, method, at, { token, body } = {}) {
  let r;
  try {
    r = await fetch(url + at, {
      method,
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT),
    });
  } catch {
    throw new Error('LaunchXd could not be reached. Check your connection and try again.');
  }
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

/**
 * Signs in: `show({ code, link })` tells the person where to say yes. Gives the token once they did.
 * @param pause replaces the waiting, in tests
 */
export async function signIn(url, show, { pause = sleep } = {}) {
  const asked = await askServer(url, 'POST', '/api/auth/device/code', { body: { client_id: CLIENT } });
  const { device_code, user_code, verification_uri_complete, interval = 5, expires_in = 900 } = asked.body;
  if (asked.status !== 200 || !device_code) throw new Error(asked.status === 429 ? 'That was a lot of tries. Wait a minute, then try again.' : 'Signing in could not be started. Try again in a minute.');
  show({ code: user_code, link: verification_uri_complete });
  let wait = interval;
  for (let left = expires_in; left > 0; left -= wait) {
    await pause(wait * 1000);
    const { status, body } = await askServer(url, 'POST', '/api/auth/device/token', { body: { grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code, client_id: CLIENT } }).catch(() => ({ status: 0, body: {} })); // offline for a moment
    if (status === 200 && body.access_token) return body.access_token;
    if (body.error === 'access_denied') throw new Error('You said no to this code, so nothing was signed in.');
    if (body.error === 'expired_token' || body.error === 'invalid_grant') break;
    if (body.error === 'slow_down' || status === 429) wait += 5;
  }
  throw new Error('The code is too old. Run this again for a new one.');
}
