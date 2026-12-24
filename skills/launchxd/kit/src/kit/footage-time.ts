// The clock of a video edited through a cut: source seconds on one side, film frames on the other. Pure arithmetic with
// no imports, so plain Node can test it. Film frames may be fractional (the final is drawn between whole frames too).

/** A piece of the source, in source seconds. The order of the list is the order in the film. */
export type Segment = {
  from: number;
  to: number;
  /** 2 plays it twice as fast; 1 when left out. */
  speed?: number;
};

/** One spoken word, in source seconds. */
export type Word = { text: string; from: number; to: number };

/** A stretch of the film, in frames: from `start` up to, not including, `end`. */
export type Span = { start: number; end: number };

/** A segment with its place in the film. */
export type Placed = Required<Segment> & Span;

/** A line of captions: its stretch of the film and its words, each with the frame it is said on. */
export type CaptionLine = Span & { words: (Span & { text: string })[] };

/** The film's fps for a source's fps: 60 for a source of 50 or more, else 30. */
export const filmFps = (sourceFps: number) => (sourceFps >= 50 ? 60 : 30);

/**
 * The cut laid out on whole frames. Each edge is rounded from the exact running time, never from the edge before it, so
 * segments meet with no gap and no overlap and a long list does not drift. A segment too short for a frame is left out.
 */
export const placeCut = (cut: readonly Segment[], fps: number): Placed[] => {
  const out: Placed[] = [];
  let seconds = 0;
  let start = 0;
  for (const { from, to, speed = 1 } of cut) {
    if (!(to > from) || !(speed > 0)) continue;
    seconds += (to - from) / speed;
    const end = Math.round(seconds * fps);
    if (end > start) out.push({ from, to, speed, start, end });
    start = end;
  }
  return out;
};

/** The cut with parts that simply run on into each other as one: split in two but not cut, the video plays straight through. */
export const runOn = (cut: readonly Segment[]): Segment[] => {
  const out: Segment[] = [];
  for (const s of cut) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.to - s.from) < 1e-6 && (last.speed ?? 1) === (s.speed ?? 1)) out[out.length - 1] = { ...last, to: s.to };
    else out.push(s);
  }
  return out;
};

/** The film's length in frames (at least 1: a film cannot be empty). */
export const cutFrames = (cut: readonly Segment[], fps: number): number => Math.max(1, placeCut(cut, fps).at(-1)?.end ?? 0);

const frameIn = (s: Placed, second: number, fps: number) => Math.min(s.end, s.start + ((second - s.from) / s.speed) * fps);

/**
 * The film frame a source second lands on (fractional), or null when it was cut out. A second that plays twice gives its
 * first place; the very end of a segment gives the frame after it.
 */
export const filmFrame = (cut: readonly Segment[], second: number, fps: number): number | null => {
  const placed = placeCut(cut, fps);
  const s = placed.find((p) => second >= p.from && second < p.to) ?? placed.find((p) => second === p.to);
  return s ? frameIn(s, second, fps) : null;
};

/** The source second a film frame shows. Before the film it is the first one, after it the last. */
export const sourceSecond = (cut: readonly Segment[], frame: number, fps: number): number => {
  const placed = placeCut(cut, fps);
  if (!placed.length) return 0;
  const s = placed.find((p) => frame < p.end) ?? placed[placed.length - 1];
  return Math.min(s.to, s.from + (Math.max(0, frame - s.start) / fps) * s.speed);
};

/**
 * Where the source between two seconds plays in the film. What was cut out of the middle closes up into one stretch;
 * a part moved elsewhere, or played again, is a stretch of its own. Empty when all of it was cut.
 */
export const filmSpans = (cut: readonly Segment[], from: number, to: number, fps: number): Span[] => {
  const out: Span[] = [];
  for (const s of placeCut(cut, fps)) {
    const a = Math.max(from, s.from);
    const b = Math.min(to, s.to);
    if (!(b > a)) continue;
    const start = frameIn(s, a, fps);
    const end = b === s.to ? s.end : frameIn(s, b, fps);
    const last = out[out.length - 1];
    if (last && start - last.end < 1e-6) last.end = end;
    else out.push({ start, end });
  }
  return out;
};

/** The words that are still heard, in film order. A word is heard where its middle is: half a word is no caption. */
const heard = (words: readonly Word[], cut: readonly Segment[], fps: number) =>
  placeCut(cut, fps).flatMap((s) =>
    words
      .filter((w) => w.text.trim() && (w.from + w.to) / 2 >= s.from && (w.from + w.to) / 2 < s.to)
      .map((w) => ({
        text: w.text.trim(),
        from: w.from,
        to: w.to,
        start: frameIn(s, Math.max(w.from, s.from), fps),
        end: w.to >= s.to ? s.end : frameIn(s, w.to, fps),
      })),
  );

const lengthOf = (words: readonly { text: string }[]) => words.reduce((n, w) => n + w.text.length + 1, -1);

/** Splits a phrase into lines of about the same length, so no line is left with one word. */
const balance = <T extends { text: string }>(phrase: T[], maxChars: number): T[][] => {
  const total = lengthOf(phrase);
  const lines: T[][] = [];
  let rest = phrase;
  for (let left = Math.ceil(total / maxChars); rest.length; left--) {
    const aim = lengthOf(rest) / Math.max(1, left);
    let n = 1;
    while (n < rest.length && lengthOf(rest.slice(0, n + 1)) <= maxChars) {
      if (left > 1 && Math.abs(lengthOf(rest.slice(0, n)) - aim) <= Math.abs(lengthOf(rest.slice(0, n + 1)) - aim)) break;
      n++;
    }
    lines.push(rest.slice(0, n));
    rest = rest.slice(n);
  }
  return lines;
};

/**
 * The captions of a cut: short lines that end with a sentence, at a pause, or where the film jumps to another part. A
 * line stays up `hold` seconds after its last word, or until the next one, so short pauses do not blink.
 */
export const captionLines = (words: readonly Word[], cut: readonly Segment[], fps: number, { maxChars = 32, pause = 0.7, hold = 0.4 } = {}): CaptionLine[] => {
  const phrases: ReturnType<typeof heard>[] = [];
  for (const w of heard(words, cut, fps)) {
    const phrase = phrases[phrases.length - 1];
    const last = phrase?.[phrase.length - 1];
    // a filler word cut out of a sentence leaves it one sentence; going back, or far ahead, is another part
    const goesOn = last && !/[.!?…]["'”’)]*$/.test(last.text) && w.start - last.end < pause * fps && w.from >= last.from && w.from - last.to < 4;
    if (goesOn) phrase.push(w);
    else phrases.push([w]);
  }
  const lines = phrases.flatMap((p) => balance(p, maxChars));
  const film = cutFrames(cut, fps);
  return lines.map((line, i) => {
    const next = lines[i + 1]?.[0].start ?? film;
    return {
      start: line[0].start,
      end: Math.min(next, line[line.length - 1].end + hold * fps),
      words: line.map(({ text, start, end }) => ({ text, start, end })),
    };
  });
};
