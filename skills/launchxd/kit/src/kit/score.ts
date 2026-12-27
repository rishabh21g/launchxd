// One timeline for a film or a scene: named steps placed after, over or beside each other, read as numbers. It holds no
// clock and moves nothing by itself, so the same steps can drive type, interface, a 3D scene and the sound cues, and a frame
// always looks the same.
//
//   const S = score()
//     .step('lid', { dur: 24 })                                  // from frame 0
//     .step('lens', { dur: 18, at: '-6' })                       // 6 frames before the last step ends
//     .step('name', { dur: 14, at: 'lens+4' })                   // 4 frames after `lens` starts
//     .step('parts', { dur: 16, count: 5, each: 3, at: 'lens>' }) // five in a row, once `lens` has ended
//     .label('hold', '+12');
//
//   S.p('lid', frame)          0..1, eased
//   S.p('parts', frame, i)     one of the row
//   S.start('lens')            for a sound cue: { at: S.start('lens'), ...sfx.tap }
//   S.length                   for the film's duration
import { at as progress, ease, stagger, type Ease } from './motion';

/**
 * Where a step starts. A number is a frame. '+6' and '-6' count from the end of the step before; '<' is that step's start
 * ('<+4'). A name is the start of a step or a label ('lens', 'lens+4'), and 'lens>' its end ('lens>-2').
 */
export type When = number | string;

export type StepOptions = {
  /** Frames one item takes. */
  dur: number;
  at?: When;
  curve?: Ease;
  /** How many items move one after the other. */
  count?: number;
  /** Frames between the first two; a function gives each its own delay. Default: the kit's `stagger`, which tightens. */
  each?: number | ((i: number) => number);
};
type Step = { start: number; end: number; dur: number; curve: Ease; delay: (i: number) => number; count: number };

export type Score<Names extends string = never> = {
  step<N extends string>(name: N, o: StepOptions): Score<Names | N>;
  /** Names a moment without moving anything. It does not change what '+6' counts from. */
  label<N extends string>(name: N, at?: When): Score<Names | N>;
  /** 0..1 of a step, or of its item `i`. */
  p(name: Names, frame: number, i?: number): number;
  start(name: Names, i?: number): number;
  end(name: Names, i?: number): number;
  /** The frame on which the last step has ended. */
  readonly length: number;
};

export function score(from = 0): Score {
  const steps = new Map<string, Step>();
  let last: Step = { start: from, end: from, dur: 0, curve: ease.linear, delay: () => 0, count: 1 };
  let length = from;

  const find = (name: string) => {
    const s = steps.get(name);
    if (!s) throw new Error(`The timeline has no step "${name}". It has: ${[...steps.keys()].join(', ') || 'none yet'}.`);
    return s;
  };
  const place = (when: When): number => {
    if (typeof when === 'number') return when;
    const m = /^\s*([A-Za-z_][\w]*)?\s*([<>])?\s*([+-]\s*\d+(?:\.\d+)?)?\s*$/.exec(when);
    if (!m || !when.trim()) throw new Error(`"${when}" does not say when. Use a frame, '+6', '-6', '<', 'name', 'name+4' or 'name>'.`);
    const [, name, edge, by] = m;
    const s = name ? find(name) : last;
    // a name alone is where it starts; nothing but a distance counts from the end of the step before
    const base = edge === '<' || (name && edge !== '>') ? s.start : s.end;
    return base + (by ? Number(by.replace(/\s+/g, '')) : 0);
  };
  const add = (name: string, s: Step) => {
    if (!/^[A-Za-z_]\w*$/.test(name)) throw new Error(`A step's name is letters, digits and _, starting with a letter: "${name}".`);
    if (steps.has(name)) throw new Error(`The timeline has a step "${name}" already.`);
    if (![s.start, s.end].every(Number.isFinite) || s.end < s.start) throw new Error(`The step "${name}" has no usable length.`);
    steps.set(name, s);
    length = Math.max(length, s.end);
  };
  const item = (s: Step, i: number) => s.start + s.delay(Math.min(Math.max(0, i), s.count - 1));

  const api = {
    step(name: string, { dur, at = '+0', curve = ease.out, count = 1, each = 3 }: StepOptions) {
      const start = place(at);
      const delay = typeof each === 'function' ? each : (i: number) => stagger(i, each);
      const ends = Array.from({ length: Math.max(1, count) }, (_, i) => start + delay(i) + dur);
      const s = { start, end: Math.max(...ends), dur, curve, delay, count: Math.max(1, count) };
      add(name, s);
      last = s;
      return api;
    },
    label(name: string, at: When = '+0') {
      const start = place(at);
      add(name, { ...last, start, end: start, dur: 0, delay: () => 0, count: 1 });
      return api;
    },
    p: (name: string, frame: number, i = 0) => {
      const s = find(name);
      return progress(frame, item(s, i), s.dur, s.curve);
    },
    start: (name: string, i = 0) => item(find(name), i),
    end: (name: string, i?: number) => {
      const s = find(name);
      return i === undefined ? s.end : item(s, i) + s.dur;
    },
    get length() {
      return length;
    },
  };
  return api as unknown as Score;
}
