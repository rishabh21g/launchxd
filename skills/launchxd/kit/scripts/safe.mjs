// What the scripts that download and write are allowed to touch. An agent runs them, and an agent can be misled by a
// page it reads: a script must not become a way to overwrite files elsewhere or to reach machines on this network.
import { lookup } from 'node:dns/promises';
import fs from 'node:fs';
import { BlockList, isIP } from 'node:net';
import path from 'node:path';

const PRIVATE = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) PRIVATE.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) PRIVATE.addSubnet(net, bits, 'ipv6');

/** The IPv4 inside an address of an IPv6-only network (NAT64, 64:ff9b::/96), which stands for just that machine. */
function translated(address) {
  const last = /^64:ff9b::(?:([0-9a-f]{1,4}):)?([0-9a-f]{1,4})$/i.exec(address);
  if (!last) return /^64:ff9b::(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1];
  const [hi, lo] = [parseInt(last[1] ?? '0', 16), parseInt(last[2], 16)];
  return [hi >> 8, hi & 255, lo >> 8, lo & 255].join('.');
}

/** Is this address on the public internet? IPv4 written inside IPv6 is read as the IPv4 it is. */
export function isPublic(address) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)?.[1] ?? translated(address);
  const ip = v4 ?? address;
  const kind = isIP(ip);
  return kind !== 0 && !/^::ffff:/i.test(ip) && !PRIVATE.check(ip, kind === 4 ? 'ipv4' : 'ipv6');
}

export async function mustBePublic(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error(`only web links can be fetched, not ${u.protocol}`);
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const found = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!found.length || !found.every((a) => isPublic(a.address))) throw new Error(`${u.hostname} is not on the public internet`);
}

/** fetch() for public addresses only. Every redirect is checked too. */
export async function fetchPublic(url, init = {}) {
  let at = String(url);
  for (let hop = 0; hop < 10; hop++) {
    await mustBePublic(at);
    const res = await fetch(at, { ...init, redirect: 'manual' });
    const next = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!next || init.redirect === 'manual') return res;
    await res.body?.cancel();
    at = new URL(next, at).href;
  }
  throw new Error(`too many redirects from ${url}`);
}

/** A file's name from the command line: letters, digits, - and _, so it can only ever name a file in its folder. */
export function plainName(name, what = 'a name') {
  if (!/^[A-Za-z0-9][\w-]{0,79}$/.test(String(name))) throw new Error(`${what} can hold letters, digits, - and _ only: ${String(name).slice(0, 60)}`);
  return String(name);
}

/** Is `file` in `base`, once links in the part that exists are followed? */
export function isInside(base, file) {
  const root = fs.realpathSync(base);
  let at = path.resolve(base, file);
  const rest = [];
  while (!fs.existsSync(at) && path.dirname(at) !== at) {
    rest.unshift(path.basename(at));
    at = path.dirname(at);
  }
  const real = path.join(fs.realpathSync(at), ...rest);
  return real === root || real.startsWith(root + path.sep);
}

/**
 * The LaunchXd editor sets LAUNCHXD_FILM for the agent it starts: then every path given to a script has to be in that
 * film. Someone running a script by hand may write where they like.
 */
export function guardArgs(args = process.argv.slice(2), film = process.env.LAUNCHXD_FILM) {
  if (!film) return;
  for (const arg of args) {
    const value = arg.replace(/^--[\w-]+=/, '');
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) continue;
    const isPath = /^(?:[/\\~]|[a-z]:[\\/])/i.test(value) || /(?:^|[\\/])\.\.(?:[\\/]|$)/.test(value);
    if (isPath && (value.startsWith('~') || !isInside(film, value))) {
      console.error(`${value}: outside this film's folder`);
      process.exit(64);
    }
  }
}
