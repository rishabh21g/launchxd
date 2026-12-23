// Takes one edit out of a file that has moved on since, when nothing later touched the same lines.

/** Pairs of equal lines between a and b, in order (longest common subsequence), as a map from a's index to b's. */
function match(a, b) {
  const map = new Map();
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) map.set(s, s++);
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) {
    e++;
    map.set(a.length - e, b.length - e);
  }
  const n = a.length - s - e;
  const m = b.length - s - e;
  if (n * m > 16e6) return null;
  const w = m + 1;
  const t = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[s + i] === b[s + j]) map.set(s + i++, s + j++);
    else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
    else j++;
  }
  return map;
}

/** The runs where a and b differ: a[a0, a1) became b[b0, b1). */
function hunks(a, b, map) {
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (map.get(i) === j) {
      i++;
      j++;
      continue;
    }
    const [a0, b0] = [i, j];
    while (i < a.length && !map.has(i)) i++;
    j = i < a.length ? map.get(i) : b.length;
    out.push({ a0, a1: i, b0, b1: j });
  }
  return out;
}

/**
 * `now` without the change from `before` to `after`; null when a later change touched the same or the next lines.
 */
export function unpatch(before, after, now) {
  if (now === after) return before;
  const [B, A, N] = [before, after, now].map((t) => t.split('\n'));
  const undo = match(A, B);
  const later = match(A, N);
  if (!undo || !later) return null;
  const out = [...N];
  for (const { a0, a1, b0, b1 } of hunks(A, B, undo).reverse()) {
    // the lines to replace, and one either side, must still be there and still be together
    const from = Math.max(0, a0 - 1);
    const to = Math.min(A.length, a1 + 1);
    const start = later.get(from);
    for (let i = from; i < to; i++) if (later.get(i) !== start + (i - from)) return null;
    out.splice(start + (a0 - from), a1 - a0, ...B.slice(b0, b1));
  }
  return out.join('\n');
}
