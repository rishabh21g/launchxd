// How the transcript is read: its sentences, the word at a second, and what goes with a run of words. Pure.
import type { Word } from '../../../skills/launchxd/kit/src/kit/footage-time';
import type { Range } from './cut-ops';

/** Words by their place in the transcript, both ends included. */
export type Run = { from: number; to: number };

const END = /[.!?…]["'”’)]*$/;
const GAP = 1; // seconds of quiet that end a sentence nobody wrote a full stop for
const MOST = 40;
const HOLD = 0.25; // a word stays lit over the small gap after it, so the light does not blink

export function sentences(words: readonly Word[]): Run[] {
  const out: Run[] = [];
  let from = 0;
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (next && !END.test(w.text.trim()) && next.from - w.to <= GAP && i - from + 1 < MOST) return;
    out.push({ from, to: i });
    from = i + 1;
  });
  return out;
}

/** The word said at a second of the source, or -1 in a pause. */
export function wordAt(words: readonly Word[], second: number) {
  let [low, high] = [0, words.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (words[mid].from <= second) low = mid + 1;
    else high = mid;
  }
  return low && second < words[low - 1].to + HOLD ? low - 1 : -1;
}

/** What to cut for a run of words. The pause between it and a word that is cut already goes too: nobody is left to need it. */
export function cutRange(words: readonly Word[], { from, to }: Run, gone: (i: number) => boolean): Range {
  return {
    from: from > 0 && gone(from - 1) ? Math.min(words[from - 1].to, words[from].from) : words[from].from,
    to: to < words.length - 1 && gone(to + 1) ? Math.max(words[to + 1].from, words[to].to) : words[to].to,
  };
}

/** 1:05, or 1:02:05 in a long one. */
export const stamp = (seconds: number) => {
  const s = Math.floor(seconds);
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};
