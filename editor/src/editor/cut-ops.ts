// What cutting by hand does to the list of parts a video film plays. Pure: a list goes in, a new one comes out, and the
// order of the list is the order in the film. Frames are the film's, seconds are the source video's.
import { placeCut, type Segment, type Word } from '../../../skills/launchxd/kit/src/kit/footage-time';

export type Range = { from: number; to: number };
type Clock = { fps: number; seconds: number };

const NEAR = 0.002; // seconds this close are one moment: times are kept to the millisecond
const ms = (n: number) => Math.round(n * 1000) / 1000;
const speedOf = (s: Segment) => s.speed ?? 1;
const make = (from: number, to: number, speed = 1): Segment => (speed === 1 ? { from: ms(from), to: ms(to) } : { from: ms(from), to: ms(to), speed });
/** A frame, and what rounding to milliseconds can take off it. */
const least = (speed: number, fps: number) => speed / fps + 0.001;

/** Only parts that get a frame of their own, so that part i of the list is part i of the film. */
export function tidy(cut: readonly Segment[], fps: number): Segment[] {
  const placed = placeCut(cut, fps);
  if (placed.length === cut.length) return [...cut];
  let k = 0;
  const left = cut.filter((s) => {
    const p = placed[k];
    const is = p && p.from === s.from && p.to === s.to && p.speed === speedOf(s);
    if (is) k++;
    return is;
  });
  // what is dropped moves what follows a little, and with it the frames they round to
  return tidy(left, fps);
}

/** The part a film frame is in; past the end it is the last one. */
export const partAt = (cut: readonly Segment[], frame: number, fps: number) => {
  const placed = placeCut(cut, fps);
  const i = placed.findIndex((p) => frame < p.end);
  return i < 0 ? placed.length - 1 : i;
};

/** The source second a frame shows inside its part. */
const secondIn = (cut: readonly Segment[], i: number, frame: number, fps: number) => {
  const p = placeCut(cut, fps)[i];
  return Math.min(p.to, Math.max(p.from, p.from + ((frame - p.start) / fps) * p.speed));
};

/** Cuts the part at a frame in two. The same list comes back when the frame is where a part starts already. */
export function split(cut: Segment[], frame: number, fps: number): Segment[] {
  const i = partAt(cut, frame, fps);
  const p = placeCut(cut, fps)[i];
  if (!p || frame <= p.start || frame >= p.end) return cut;
  const at = secondIn(cut, i, frame, fps);
  const next = [...cut.slice(0, i), make(p.from, at, p.speed), make(at, p.to, p.speed), ...cut.slice(i + 1)];
  return placeCut(next, fps).length === next.length ? next : cut; // a frame from an edge, one side can be too short to play
}

/**
 * Moves one edge of a part to a source second. It brings back what was cut there, up to the part beside it when that is
 * the same stretch of video: pulling an edge should never play something twice.
 */
export function trim(cut: Segment[], i: number, edge: 'from' | 'to', second: number, { fps, seconds }: Clock): Segment[] {
  const s = cut[i];
  if (!s) return cut;
  const min = least(speedOf(s), fps);
  const [before, after] = [cut[i - 1], cut[i + 1]];
  const low = before && before.to <= s.from + NEAR ? before.to : 0;
  const high = after && after.from >= s.to - NEAR ? after.from : seconds;
  const next = edge === 'from' ? make(Math.max(low, Math.min(s.to - min, second)), s.to, speedOf(s)) : make(s.from, Math.min(high, Math.max(s.from + min, second)), speedOf(s));
  return next.from === s.from && next.to === s.to ? cut : cut.with(i, next);
}

/** Cuts away the part's beginning (`from`) or its end (`to`) at the playhead. */
export function trimToFrame(cut: Segment[], edge: 'from' | 'to', frame: number, clock: Clock): Segment[] {
  const i = partAt(cut, frame, clock.fps);
  const p = placeCut(cut, clock.fps)[i];
  if (!p || (edge === 'from' ? frame <= p.start : frame >= p.end)) return cut;
  return trim(cut, i, edge, secondIn(cut, i, frame, clock.fps), clock);
}

/** Takes a stretch of the film out, from one frame up to another. */
export function removeFrames(cut: Segment[], from: number, to: number, fps: number): Segment[] {
  const placed = placeCut(cut, fps);
  return tidy(
    cut.flatMap((s, i) => {
      const p = placed[i];
      if (!p || to <= p.start || from >= p.end) return [s];
      return [...(from > p.start ? [make(s.from, secondIn(cut, i, from, fps), speedOf(s))] : []), ...(to < p.end ? [make(secondIn(cut, i, to, fps), s.to, speedOf(s))] : [])];
    }),
    fps,
  );
}

/** Takes stretches of the source out, wherever they play. */
export function removeSource(cut: Segment[], ranges: readonly Range[], fps: number): Segment[] {
  const out = [...ranges].sort((a, b) => a.from - b.from);
  return tidy(
    cut.flatMap((s) => {
      let from = s.from;
      const left: Segment[] = [];
      for (const r of out) {
        if (r.to <= from || r.from >= s.to) continue;
        if (r.from > from) left.push(make(from, r.from, speedOf(s)));
        from = r.to;
      }
      if (from === s.from) return [s];
      return from < s.to ? [...left, make(from, s.to, speedOf(s))] : left;
    }),
    fps,
  );
}

/** Brings a stretch of the source back, next to what it was said beside. What still plays is not doubled. */
export function restoreSource(cut: Segment[], { from, to }: Range, fps: number): Segment[] {
  let gaps: Range[] = [{ from, to }];
  for (const s of cut) gaps = gaps.flatMap((g) => (s.to <= g.from || s.from >= g.to ? [g] : [...(s.from > g.from ? [{ from: g.from, to: s.from }] : []), ...(s.to < g.to ? [{ from: s.to, to: g.to }] : [])]));
  const next = [...cut];
  for (const g of gaps) {
    if (g.to - g.from < NEAR) continue;
    // after the part that ends nearest before it, or else in front of the one that starts nearest after it
    let i = -1;
    next.forEach((s, k) => s.to <= g.from + NEAR && (i < 0 || s.to > next[i].to) && (i = k));
    let k = -1;
    if (i < 0) next.forEach((s, n) => s.from >= g.to - NEAR && (k < 0 || s.from < next[k].from) && (k = n));
    const place = i >= 0 ? i + 1 : Math.max(0, k);
    const [before, after] = [i >= 0 ? next[i] : undefined, next[place]];
    const joins = before && g.from - before.to < NEAR;
    const runsOn = after && Math.abs(after.from - g.to) < NEAR && (!joins || speedOf(after) === speedOf(before));
    const speed = joins ? speedOf(before) : runsOn ? speedOf(after) : 1;
    const whole = make(joins ? before.from : g.from, runsOn ? after.to : g.to, speed);
    next.splice(joins ? place - 1 : place, (joins ? 1 : 0) + (runsOn ? 1 : 0), whole);
  }
  return tidy(next, fps);
}

/** Puts part `i` in the gap before part `gap`, counted in the list as it is now. */
export function move(cut: Segment[], i: number, gap: number): Segment[] {
  if (!cut[i] || gap === i || gap === i + 1) return cut;
  const rest = cut.toSpliced(i, 1);
  return rest.toSpliced(gap > i ? gap - 1 : gap, 0, cut[i]);
}

/** Every place where the film jumps or a part begins, and its two ends. */
export const edges = (cut: readonly Segment[], fps: number) => [0, ...placeCut(cut, fps).map((p) => p.end)];

/** Where the playhead goes when the cut changes: it stays on its moment, or on the first one after it that still plays. */
export function carry(old: readonly Segment[], next: readonly Segment[], frame: number, fps: number) {
  const [was, now] = [placeCut(old, fps), placeCut(next, fps)];
  const p = was.find((x) => frame < x.end);
  if (!p) return Math.max(0, (now.at(-1)?.end ?? 1) - 1);
  const second = p.from + ((frame - p.start) / fps) * p.speed;
  const near = (a: number, b: number) => (Math.abs(a - frame) <= Math.abs(b - frame) ? a : b);
  // half a frame of give: a split lands between two milliseconds
  const same = now.filter((x) => second >= x.from - 0.5 / fps && second < x.to).map((x) => Math.min(x.end - 1, Math.max(x.start, Math.round(x.start + ((second - x.from) / x.speed) * fps))));
  if (same.length) return same.reduce(near);
  // it was cut out: go to what follows it in the film
  for (const later of was.slice(was.indexOf(p) + 1)) {
    const hit = now.find((x) => later.from < x.to && later.to > x.from);
    if (hit) return hit.start;
  }
  const after = now.find((x) => x.from >= second);
  return after ? after.start : Math.max(0, (now.at(-1)?.end ?? 1) - 1);
}

/** Whether any of this stretch still plays: a word counts when its middle does, as in the captions. */
export const plays = (cut: readonly Segment[], { from, to }: Range) => cut.some((s) => (from + to) / 2 >= s.from && (from + to) / 2 < s.to);

export type Found = Range & { kind: 'pause' | 'filler'; text: string; /** it runs into the word beside it: cutting it may clip that one */ tight: boolean };
export type Habits = { pause: number; breath: number; fillers: readonly string[] };

const bare = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, '');

/** Pauses and filler words that still play, in the order of the video, each with exactly what would be cut. */
export function findCuts(cut: readonly Segment[], words: readonly Word[], silences: readonly Range[], { pause, breath, fillers }: Habits): Found[] {
  const drop = new Set(fillers.map(bare));
  const pauses = silences
    .filter((s) => s.to - s.from >= pause && s.to - s.from > 2 * breath + 0.05)
    // the breath is for the words beside it: at the very start there is nobody to breathe before
    .map((s) => ({ from: ms(s.from === 0 ? 0 : s.from + breath), to: ms(s.to - breath), kind: 'pause' as const, text: '', tight: false }));
  const said = words.flatMap((w, i) => {
    if (!drop.has(bare(w.text))) return [];
    const near = (a?: number, b?: number) => a !== undefined && b !== undefined && b - a < 0.02;
    return [{ from: w.from, to: w.to, kind: 'filler' as const, text: w.text, tight: near(words[i - 1]?.to, w.from) && near(w.to, words[i + 1]?.from) }];
  });
  return [...pauses, ...said].filter((f) => plays(cut, f)).sort((a, b) => a.from - b.from);
}
