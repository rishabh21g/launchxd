// Where a layer is in the film, and where a new one goes. Pure. A layer is kept in seconds of the source video; a person
// sees seconds of the film, so what is shown and typed goes through the cut here.
import { filmSpans, type Segment, sourceSecond } from '../../../skills/launchxd/kit/src/kit/footage-time';
import type { Layer } from './types';

const LASTS = 3; // seconds of the film a new layer is there for
const SHORTEST = 0.1; // as in cli/editor/layers.mjs
const SETTLES = 0.8; // seconds until a title has come in: Title in kit/footage.tsx
const ms = (n: number) => Math.round(n * 1000) / 1000;
type Stretch = { from: number; to: number };

/** The first stretch a layer shows for, in seconds of the film. Null when all of it is cut out. */
export function filmTimes(cut: readonly Segment[], { from, to }: Stretch, fps: number) {
  const [span] = filmSpans(cut, from, to, fps);
  return span ? { start: span.start / fps, end: span.end / fps } : null;
}

/** The start or the end put at a second of the film, in source seconds. Null when nothing would be left between them. */
export function putEdge(cut: readonly Segment[], layer: Stretch, edge: 'from' | 'to', second: number, fps: number): number | null {
  // an end belongs to the part before a cut, a start to the part after it
  const at = ms(sourceSecond(cut, Math.max(0, second * fps - (edge === 'to' ? 1e-6 : 0)), fps));
  const { from, to } = edge === 'from' ? { from: at, to: layer.to } : { from: layer.from, to: at };
  return to - from < SHORTEST - 1e-9 ? null : at;
}

/** The frame that shows a layer: this one when it is in already, else the first one after it has come in. */
export function showFrame(cut: readonly Segment[], { from, to }: Stretch, frame: number, fps: number): number | null {
  const spans = filmSpans(cut, from, to, fps).map((s) => ({ ...s, ready: Math.ceil(s.start + Math.min(SETTLES * fps, (s.end - s.start) / 2)) }));
  if (!spans.length) return null;
  if (spans.some((s) => frame >= s.ready && frame < s.end)) return frame;
  return (spans.find((s) => frame >= s.start && frame < s.end) ?? spans[0]).ready;
}

/** The source second that is `lasts` seconds of playing away from another one, and what is missing when the video ends first. */
function away(cut: readonly Segment[], second: number, lasts: number, by: 1 | -1) {
  let left = lasts;
  let at = second;
  for (const { from, to, speed = 1 } of [...cut].sort((a, b) => (a.from - b.from) * by)) {
    const [near, far] = by > 0 ? [Math.max(second, from), to] : [Math.min(second, to), from];
    const plays = ((far - near) * by) / speed;
    if (plays <= 0) continue;
    if (plays >= left) return { at: near + left * speed * by, left: 0 };
    left -= plays;
    at = far;
  }
  return { at, left };
}

/** A title or a zoom at the playhead, for about three seconds of the film, with an id no other layer has. */
export function newLayer(kind: 'title' | 'zoom', list: readonly Layer[], cut: readonly Segment[], frame: number, fps: number): Layer {
  const second = sourceSecond(cut, frame, fps);
  const end = away(cut, second, LASTS, 1);
  const from = ms(end.left ? away(cut, second, end.left, -1).at : second);
  const word = kind === 'title' ? 'Title' : 'Zoom';
  let name = word;
  for (let n = 2; list.some((l) => l.name === name); n++) name = `${word} ${n}`;
  let id: string;
  // not a count: an id that was removed must not come back for another layer
  do id = `${kind}-${Math.random().toString(36).slice(2, 7)}`;
  while (list.some((l) => l.id === id));
  const base = { id, name, from, to: ms(end.at) };
  return kind === 'title' ? { ...base, kind, text: 'Title' } : { ...base, kind };
}
