import { IconArrowBackUp, IconCut } from '@tabler/icons-react';
import { memo, type PointerEvent, useCallback, useEffect, useMemo, useRef } from 'react';
import { sourceSecond, type Word } from '../../../skills/launchxd/kit/src/kit/footage-time';
import { Button } from '@/components/wensity/button';
import { cn } from '@/lib/utils';
import type { Habits } from './cut-ops';
import { FindCuts } from './FindCuts';
import { type Run, stamp, wordAt } from './transcript-ops';
import type { Cutting } from './useCut';
import type { Stage } from './useStage';
import { frameOf, type Picking } from './useWords';

const REST = 3000; // ms the list stays where the person scrolled it to

type WordsProps = { words: readonly Word[]; from: number; to: number; cut: string; /** the lit word, when it is in this sentence */ lit: number; /** the picked words in this sentence, or -1 */ a: number; b: number };
/** The words of one sentence. All it is given is plain, so only a sentence that changes is drawn again. */
const Words = memo(function Words({ words, from, to, cut, lit, a, b }: WordsProps) {
  return (
    <p className="min-w-0 flex-1 cursor-text leading-6 wrap-anywhere">
      {words.slice(from, to + 1).map((w, k) => {
        const i = from + k;
        return (
          <span key={i} data-w={i} className={cn('rounded-sm py-0.5', cut[k] === '1' && 'text-muted-foreground line-through', i === lit && 'bg-accent', i >= a && i <= b && 'rounded-none bg-primary/30')}>
            {w.text.trim()}{' '}
          </span>
        );
      })}
    </p>
  );
});

/** A cut moves the time of every sentence after it, but not their words. */
const Line = memo(function Line({ time, ...rest }: WordsProps & { time: string }) {
  return (
    <li className="flex gap-3 px-4 py-1.5 [contain-intrinsic-size:auto_3rem] [content-visibility:auto]">
      <button type="button" data-w={rest.from} aria-label={`Go to ${time}`} className="h-6 w-12 shrink-0 rounded text-left font-mono text-[11px] text-muted-foreground tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {time}
      </button>
      <Words {...rest} />
    </li>
  );
});

type ListProps = { words: readonly Word[]; lines: Run[]; cut: string[]; times: string[]; run: Run | null; lit: number };
const Lines = memo(function Lines({ words, lines, cut, times, run, lit }: ListProps) {
  return lines.map(({ from, to }, n) => {
    const has = run && run.from <= to && run.to >= from;
    return <Line key={from} words={words} from={from} to={to} time={times[n]} cut={cut[n]} lit={lit >= from && lit <= to ? lit : -1} a={has ? Math.max(from, run.from) : -1} b={has ? Math.min(to, run.to) : -1} />;
  });
});

/** The word under the pointer. The list holds the pointer while it is down, so the event itself cannot say. */
const under = (e: PointerEvent | React.MouseEvent) => {
  const at = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('span[data-w]');
  return at && e.currentTarget.contains(at) ? Number(at.dataset.w) : null;
};

type Props = { cutting: Cutting; picking: Picking; stage: Stage; habits: Habits; onHabits: (h: Habits) => void; onUsed: (kinds: string[]) => void };
/** The video as text: click a word to go there, drag over words to cut them. */
export function Transcript({ cutting, picking, stage, habits, onHabits, onUsed }: Props) {
  const { said, segments, fps, seconds, locked, ready } = cutting;
  const { words } = said;
  const { lines, cut, run } = picking;
  const box = useRef<HTMLDivElement>(null);
  const anchor = useRef<number | null>(null);
  const drag = useRef<{ from: number; moved: boolean } | null>(null);
  const hands = useRef(-REST);
  const lit = ready ? wordAt(words, sourceSecond(segments, stage.frame, fps)) : -1;

  // a sentence is timed by its first word that plays; one that is all cut, by where it would come
  const times = useMemo(
    () => (ready ? lines.map(({ from }, n) => stamp(frameOf(segments, words[from + Math.max(0, cut[n].indexOf('0'))].from, { seconds, fps }) / fps)) : []),
    [ready, lines, cut, segments, seconds, fps],
  );

  // the list follows what is said, and opens at the playhead; the person's own scrolling and picking come first
  const opened = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || lit < 0 || drag.current) return;
    if (opened.current && (!stage.playing || run || performance.now() - hands.current < REST)) return;
    const at = el.querySelector(`span[data-w="${lit}"]`)?.getBoundingClientRect();
    if (!at) return;
    const view = el.getBoundingClientRect();
    if (at.top < view.top + 8 || at.bottom > view.bottom - view.height / 4) {
      const smooth = opened.current && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollBy({ top: at.top - view.top - view.height / 3, behavior: smooth ? 'smooth' : 'instant' });
    }
    opened.current = true;
  }, [lit, stage.playing]);

  const goTo = useCallback((i: number) => stage.seek(frameOf(segments, words[i].from, { seconds, fps })), [segments, words, seconds, fps, stage.seek]);

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const i = under(e);
    if (i === null) return;
    e.preventDefault(); // keys go on being shortcuts
    (document.activeElement as HTMLElement | null)?.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!e.shiftKey || anchor.current === null || anchor.current >= words.length) anchor.current = i;
    const from = anchor.current;
    drag.current = { from, moved: e.shiftKey };
    picking.pick(e.shiftKey ? { from: Math.min(from, i), to: Math.max(from, i) } : null);
  };
  const moved = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const i = under(e);
    if (i === null || (i === d.from && !d.moved)) return;
    d.moved = true;
    const next = { from: Math.min(d.from, i), to: Math.max(d.from, i) };
    if (next.from !== run?.from || next.to !== run?.to) picking.pick(next);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) goTo(d.from);
  };
  const scrolled = () => (hands.current = performance.now());

  if (!ready) return <p className="px-8 py-12 text-center text-sm text-muted-foreground">{cutting.why ?? 'There is nothing to cut yet.'}</p>;
  // a press must not leave the focus on the button: Space would press it again instead of playing
  const tool = { size: 'sm' as const, disabled: Boolean(locked), onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const picked = run && run.to - run.from + 1;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <FindCuts cutting={cutting} stage={stage} habits={habits} onHabits={onHabits} onUsed={onUsed} />
      {words.length ? (
        <div
          ref={box}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2 text-sm"
          onWheel={scrolled}
          onTouchMove={scrolled}
          onPointerDownCapture={scrolled}
          onPointerDown={down}
          onPointerMove={moved}
          onPointerUp={up}
          onPointerCancel={() => (drag.current = null)}
          onDoubleClick={(e) => {
            const i = under(e);
            if (i !== null) picking.pick({ from: i, to: i });
          }}
          onMouseDown={(e) => e.target !== e.currentTarget && e.preventDefault()}
          onClick={(e) => {
            const at = (e.target as HTMLElement).closest<HTMLElement>('button[data-w]');
            if (at) goTo(Number(at.dataset.w));
          }}
        >
          <ol aria-label="What is said">
            <Lines words={words} lines={lines} cut={cut} times={times} run={run} lit={lit} />
          </ol>
        </div>
      ) : (
        <p className="px-8 py-12 text-center text-sm text-muted-foreground">There is no transcript{said.why ? `: ${said.why}` : ' of this video'}.</p>
      )}
      {run && (
        <div className="flex shrink-0 items-center gap-1.5 border-t px-3 py-2">
          <p className="mr-auto min-w-0 truncate text-xs text-muted-foreground tabular-nums" title={locked ?? undefined}>
            {locked ?? `${picked} ${picked === 1 ? 'word' : 'words'}, ${(words[run.to].to - words[run.from].from).toFixed(1)} s`}
          </p>
          {picking.canRestore && <Button {...tool} variant="secondary" onClick={picking.restore}><IconArrowBackUp /> Restore</Button>}
          {picking.canCut && <Button {...tool} title="Cut (Delete)" onClick={picking.remove}><IconCut /> Cut</Button>}
        </div>
      )}
    </div>
  );
}
