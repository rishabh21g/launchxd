// What a layer takes to draw. The wall is the one that left holes in a real film: 63 full-size pictures, tilted, seen from afar.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LIMIT, rasterMB, weigh } from '../editor/stage/raster.mjs';

const mul = (a, b) => a.map((r) => b[0].map((_, c) => r.reduce((sum, v, k) => sum + v * b[k][c], 0)));
const I = () => [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => Number(r === c)));
const move = (x, y) => { const m = I(); m[0][3] = x; m[1][3] = y; return m; };
const scale = (k) => { const m = I(); m[0][0] = m[1][1] = k; return m; };
const turnX = (deg) => { const m = I(); const a = (deg * Math.PI) / 180; m[1][1] = m[2][2] = Math.cos(a); m[1][2] = -Math.sin(a); m[2][1] = Math.sin(a); return m; };
const turnZ = (deg) => { const m = I(); const a = (deg * Math.PI) / 180; m[0][0] = m[1][1] = Math.cos(a); m[0][1] = -Math.sin(a); m[1][0] = Math.sin(a); return m; };
const eye = (d) => { const m = I(); m[3][2] = -1 / d; return m; };

/** The wall in a player `w` wide. `part` is how large it is laid out, made up for by its scale. */
function wall({ tilt = 9, part = 1, w = 976, dpr = 2 } = {}) {
  const k = w / 1920;
  const all = [scale(k), move(960, 540), ...(tilt ? [eye(2400), turnX(tilt)] : []), turnZ(-4), scale(0.236 / part), move(-960, -540)].reduce(mul);
  const m = [0, 1, 3].flatMap((r) => [0, 1, 3].map((c) => all[r][c]));
  const [W, H] = [(9 * 1920 + 8 * 60) * part, (7 * 1080 + 6 * 60) * part];
  return rasterMB({ box: { x: 960 - W / 2, y: 540 - H / 2, w: W, h: H }, m, clip: { x: 0, y: 0, w, h: (w * 9) / 16 }, dpr });
}

test('a wall of full-size pictures that is tilted is too much, however small it looks', () => {
  const mb = wall();
  assert.ok(mb > 560 && mb < 680, `${mb} MB`);
  assert.deepEqual(weigh([{ mb: 20 }, { mb, node: 'wall' }]), { mb: Math.round(mb + 20), limit: LIMIT, culprit: { mb, node: 'wall' } });
  // the size of the player does not change it: the layer is drawn at its layout size
  assert.ok(Math.abs(wall({ w: 639 }) - mb) < 1);
});

test('the same picture is light when it is laid out small, or not tilted', () => {
  const small = wall({ part: 0.25 });
  assert.ok(small > 30 && small < 50, `${small} MB`);
  const flat = wall({ tilt: 0 });
  assert.ok(Math.abs(flat - (976 * 549 * 16) / 1e6) < 0.1, `${flat} MB`); // what is seen, and no more
  assert.equal(weigh([{ mb: small }, { mb: flat }]), null);
});

test('only what can be seen counts, and a layer that is enlarged counts at that size', () => {
  const m = [1, 0, 0, 0, 1, 0, 0, 0, 1.001];
  const clip = { x: 0, y: 0, w: 100, h: 100 };
  assert.equal(rasterMB({ box: { x: 500, y: 0, w: 50, h: 50 }, m, clip, dpr: 1 }), 0);
  const large = rasterMB({ box: { x: 0, y: 0, w: 10, h: 10 }, m: [5, 0, 0, 0, 5, 0, 0, 0, 1.001], clip, dpr: 1 });
  assert.ok(large > 0.0099 && large < 0.0101, `${large} MB`);
  assert.equal(rasterMB({ box: { x: 0, y: 0, w: 10, h: 10 }, m: [1, 0, 0, 0, 1, 0, 0, 0, -1], clip, dpr: 1 }), 0); // behind the eye
});

test('many layers add up', () => {
  assert.equal(weigh(Array.from({ length: 10 }, () => ({ mb: 60 })))?.mb, 600);
  assert.equal(weigh([]), null);
});
