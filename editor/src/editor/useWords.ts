import { useEffect, useMemo, useState } from 'react';
import { filmFrame, type Segment } from '../../../skills/launchxd/kit/src/kit/footage-time';
import { carry, plays } from './cut-ops';
import { cutRange, type Run, sentences } from './transcript-ops';
import type { Cutting } from './useCut';

/** The film frame a second of the source plays on, or where the film goes on when that second was cut. */
export const frameOf = (segments: readonly Segment[], second: number, { seconds, fps }: { seconds: number; fps: number }) =>
  // up to a whole frame: half a frame early still shows the word before
  Math.ceil((filmFrame(segments, second, fps) ?? carry([{ from: 0, to: seconds }], segments, second * fps, fps)) - 1e-6);

/** The transcript and the words picked in it. It lives beside the cut, so that the Delete key can ask what is picked. */
export function useWords(cutting: Cutting) {
  const { said, segments, part, marks, locked } = cutting;
  const { words } = said;
  const [picked, setPicked] = useState<Run | null>(null);
  const run = picked && picked.to < words.length ? picked : null;
  const lines = useMemo(() => sentences(words), [words]);
  /** For each sentence, a 1 for every word that no longer plays: as text, so a sentence that did not change is not drawn again. */
  const cut = useMemo(
    () =>
      lines.map(({ from, to }) => {
        const near = segments.filter((s) => s.to > words[from].from && s.from < words[to].to);
        return words.slice(from, to + 1).map((w) => (plays(near, w) ? '0' : '1')).join('');
      }),
    [lines, segments],
  );
  const all = useMemo(() => cut.join(''), [cut]);

  useEffect(() => setPicked(null), [words]);
  // one thing is picked at a time, or nobody can tell what Delete takes
  useEffect(() => {
    if (part !== null) setPicked(null);
  }, [part]);
  useEffect(() => {
    if (marks.from !== null || marks.to !== null) setPicked(null);
  }, [marks]);

  const chosen = run ? all.slice(run.from, run.to + 1) : '';
  return {
    lines,
    cut,
    run,
    canCut: chosen.includes('0'),
    canRestore: chosen.includes('1'),
    pick: (r: Run | null) => {
      if (r) cutting.pick(null);
      setPicked(r);
    },
    remove: () => {
      if (!run || !chosen.includes('0')) return;
      cutting.removeWords([cutRange(words, run, (i) => all[i] === '1')]);
      if (!locked) setPicked(null);
    },
    restore: () => {
      if (!run) return;
      cutting.restoreWords({ from: words[run.from].from, to: words[run.to].to });
      if (!locked) setPicked(null);
    },
  };
}
export type Picking = ReturnType<typeof useWords>;
