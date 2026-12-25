// What the timeline does to the layers over a video. Pure: a layer goes in, its new times come out. Layers are kept in
// source seconds and shown in film frames, so all that crosses from one to the other goes through the cut, here.
import { filmSpans, type Placed, placeCut, type Segment, type Span } from '../../../skills/launchxd/kit/src/kit/footage-time';
import type { Layer, LayerChange } from './types';

export type Time = { from: number; to: number };
type Clock = { fps: number; seconds: number };
/** Moments an edge is drawn to when it is within `near` seconds of film. */
export type Pull = { points: readonly number[]; near: number };

const SHORTEST = 0.1; // seconds, as the server has it
const NEAR = 0.002; // seconds this close are one moment: times are kept to the millisecond
const TINY = 1e-6; // of a frame
const ms = (n: number) => Math.round(n * 1000) / 1000;
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

/**
 * The list with these changes made to it, as the server makes them (cli/editor/layers.mjs). One for a layer that is gone
 * does nothing, and one that is there already is not added again: the server's list can be here before its answer.
 */
export const applyChanges = (layers: readonly Layer[], changes: readonly LayerChange[]): Layer[] =>
  changes.reduce<Layer[]>((all, c) => {
    if (c.do === 'add') return [...all.filter((l) => l.id !== c.layer.id), c.layer];
    if (c.do === 'remove') return all.filter((l) => l.id !== c.id);
    return all.map((l) => (l.id === c.id ? (Object.fromEntries(Object.entries({ ...l, ...c.values }).filter(([, v]) => v !== null)) as Layer) : l));
  }, [...layers]);

/** The part a frame is in. Where two meet it is the second one, or the first for something that ends there. */
const partOf = (placed: readonly Placed[], frame: number, ending = false) => {
  const i = placed.findIndex((p) => (ending ? frame <= p.end + TINY : frame < p.end - TINY));
  return i < 0 ? placed.length - 1 : i;
};
const secondIn = (p: Placed, frame: number, fps: number) => (frame >= p.end - TINY ? p.to : clamp(p.from + ((frame - p.start) / fps) * p.speed, p.from, p.to));

/** A stretch of the film that shows a layer, with the source seconds it shows. */
export type Place = Span & Time & { /** the layer's own beginning or end is here, so it can be pulled here */ starts: boolean; ends: boolean };

/**
 * Where a layer plays. An edge that was cut out is where the layer comes in, or goes, instead: it has to be somewhere to
 * be pulled back. The ends in between belong to the cut.
 */
export function places(cut: readonly Segment[], { from, to }: Time, fps: number): Place[] {
  const placed = placeCut(cut, fps);
  const all = filmSpans(cut, from, to, fps).map((s) => ({ ...s, from: secondIn(placed[partOf(placed, s.start)], s.start, fps), to: secondIn(placed[partOf(placed, s.end, true)], s.end, fps) }));
  const [first, last] = [Math.min(...all.map((s) => s.from)), Math.max(...all.map((s) => s.to))];
  return all.map((s) => ({ ...s, starts: s.from <= first + NEAR, ends: s.to >= last - NEAR }));
}

/** The layer from another second on: as long as it was, and inside the video. */
const shifted = ({ from, to }: Time, at: number, seconds: number): Time => {
  const next = ms(clamp(at, 0, Math.max(0, seconds - (to - from))));
  return { from: next, to: ms(next + to - from) };
};

/** How far the nearest point is from any of these seconds, or 0 when none is near. */
const pulled = (seconds: number[], { points, near }: Pull, speed: number) => {
  let best = 0;
  let off = near * speed;
  for (const t of points) for (const s of seconds) if (Math.abs(t - s) < off) [best, off] = [t - s, Math.abs(t - s)];
  return best;
};

/** Every moment that still plays and is worth lining up with. */
export function snapPoints(cut: readonly Segment[], fps: number, head: number, ...lists: (readonly Time[])[]): number[] {
  const placed = placeCut(cut, fps);
  if (!placed.length) return [];
  const all = new Set([placed, ...lists].flatMap((list) => list.flatMap((t) => [t.from, t.to])));
  return [secondIn(placed[partOf(placed, head)], head, fps), ...[...all].filter((t) => placed.some((p) => t >= p.from - NEAR && t <= p.to + NEAR))];
}

/**
 * Moves a layer that is held at one film frame to another. The moment of it that was taken hold of stays under the
 * pointer, over cuts and at any speed, also when the layer begins in a part that was cut out.
 */
export function moveLayer(layer: Time, cut: readonly Segment[], grab: number, frame: number, { fps, seconds }: Clock, pull?: Pull): Time {
  const placed = placeCut(cut, fps);
  if (!placed.length) return { from: layer.from, to: layer.to };
  const at = placed[partOf(placed, frame)];
  const by = secondIn(at, Math.max(0, frame), fps) - secondIn(placed[partOf(placed, grab)], grab, fps);
  const next = shifted(layer, layer.from + by, seconds);
  if (!pull) return next;
  const near = shifted(next, next.from + pulled([next.from, next.to], pull, at.speed), seconds);
  return filmSpans(cut, near.from, near.to, fps).length ? near : next; // a short one is not drawn out of the film
}

/** Pulls the edge of a layer that shows at `place` by some frames. A frame of that place is always left to take hold of. */
export function trimLayer(layer: Time, cut: readonly Segment[], place: Place, edge: 'from' | 'to', by: number, { fps, seconds }: Clock, pull?: Pull): Time {
  const placed = placeCut(cut, fps);
  const ending = edge === 'to';
  let i = partOf(placed, ending ? place.end : place.start, ending);
  const frame = ending ? Math.max(place.start + 1, place.end + by) : Math.min(place.end - 1, place.start + by);
  // it goes on over a cut, but not into a part from the other side of it: there the end would come before the beginning
  while (ending && frame > placed[i].end && placed[i + 1]?.from >= placed[i].to - NEAR) i++;
  while (!ending && frame < placed[i].start && placed[i - 1]?.to <= placed[i].from + NEAR) i--;
  while (ending && frame <= placed[i].start && i > 0) i--;
  while (!ending && frame >= placed[i].end && i < placed.length - 1) i++;
  const p = placed[i];
  let second = secondIn(p, clamp(frame, p.start, p.end), fps);
  if (pull) second += pulled([second], pull, p.speed);
  const least = p.speed / fps;
  if (ending) return { from: layer.from, to: ms(Math.min(seconds, Math.max(second, place.from + least, layer.from + SHORTEST))) };
  return { from: ms(Math.max(0, Math.min(second, place.to - least, layer.to - SHORTEST))), to: layer.to };
}

/** Moves a layer by frames. One that would leave the film goes on into the next part that plays, or stays. */
export function nudgeLayer(layer: Time, cut: readonly Segment[], frames: number, { fps, seconds }: Clock): Time {
  const placed = placeCut(cut, fps);
  const first = filmSpans(cut, layer.from, layer.to, fps)[0];
  const speed = first ? placed[partOf(placed, first.start)].speed : 1;
  const next = shifted(layer, layer.from + (frames / fps) * speed, seconds);
  if (!placed.length || filmSpans(cut, next.from, next.to, fps).length) return next;
  const on = placed.filter((p) => (frames > 0 ? p.from >= next.to - NEAR : p.to <= next.from + NEAR)).sort((a, b) => (frames > 0 ? a.from - b.from : b.to - a.to))[0];
  if (!on) return { from: layer.from, to: layer.to };
  const step = on.speed / fps;
  return shifted(layer, frames > 0 ? on.from + step - (layer.to - layer.from) : on.to - step, seconds);
}

/** The row each layer is in, and where it was when it got it. */
export type Rows = ReadonlyMap<string, { row: number; spans: readonly Span[] }>;
export const rowsIn = (rows: Rows) => Math.max(0, ...[...rows.values()].map((r) => r.row + 1));

/**
 * Lays the layers out in rows where none covers another. A layer keeps its row, and one that did not move has the first
 * claim to it, so moving one leaves the others where they are. Only when fewer rows would do are all laid out again.
 */
export function packRows(blocks: readonly { id: string; spans: readonly Span[] }[], was: Rows = new Map()): Rows {
  const lay = (list: typeof blocks, keep: boolean) => {
    const taken: Span[][] = [];
    const out = new Map<string, { row: number; spans: readonly Span[] }>();
    for (const { id, spans } of list) {
      const free = (row: number) => !taken[row]?.some((t) => spans.some((s) => s.start < t.end - TINY && s.end > t.start + TINY));
      let row = keep ? (was.get(id)?.row ?? 0) : 0;
      if (!free(row)) for (row = 0; !free(row); ) row++;
      while (taken.length <= row) taken.push([]);
      taken[row].push(...spans);
      out.set(id, { row, spans });
    }
    return out;
  };
  const shown = blocks.filter((b) => b.spans.length);
  const fresh = lay(shown.toSorted((a, b) => a.spans[0].start - b.spans[0].start), false);
  const claim = ({ id, spans }: (typeof blocks)[number]) => {
    const old = was.get(id);
    if (!old) return 2;
    return old.spans.length === spans.length && old.spans.every((s, i) => s.start === spans[i].start && s.end === spans[i].end) ? 0 : 1;
  };
  const kept = lay(shown.toSorted((a, b) => claim(a) - claim(b)), true);
  return was.size && rowsIn(kept) <= rowsIn(fresh) ? kept : fresh;
}

export const ROW = 22; // px of a row of layers
const CLIPS = 56; // px the ruler and the clips need to be worth pulling at
/** The height of the ruler and the clips. The rows get what they need below them, and scroll when it is not there. */
export const clipsHeight = (height: number, rows: number) => (rows ? Math.max(CLIPS, Math.round(height * 0.4), height - rows * ROW) : height);
