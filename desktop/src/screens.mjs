// Serves the app's own screens at launchxd://app/, from the package and nowhere else.
import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './limits.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
export const SCHEME = { scheme: 'launchxd', privileges: { standard: true, secure: true } };
// styles are also set on elements, by the component library
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export function serveScreens(dir) {
  return ({ url }) => {
    const u = new URL(url);
    const file = path.join(dir, u.pathname === '/' ? 'index.html' : path.normalize(decodeURIComponent(u.pathname)));
    const type = TYPES[path.extname(file)];
    if (`${u.protocol}//${u.host}` !== HOME || !file.startsWith(dir + path.sep) || !type || !fs.existsSync(file)) return new Response('Not found.', { status: 404 });
    return new Response(fs.readFileSync(file), { headers: { 'content-type': type, 'content-security-policy': CSP, 'x-content-type-options': 'nosniff' } });
  };
}
