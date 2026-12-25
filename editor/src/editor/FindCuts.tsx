import { IconChevronDown, IconChevronUp, IconCut, IconPlayerPlayFilled } from '@tabler/icons-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { Slider } from '@/components/wensity/slider';
import { findCuts, type Found, type Habits } from './cut-ops';
import { stamp } from './transcript-ops';
import type { Cutting } from './useCut';
import type { Stage } from './useStage';
import { frameOf } from './useWords';

/** A pause is known by its middle, which stays where it is when the breath changes. */
const keyOf = (f: Found) => (f.kind === 'pause' ? `pause ${((f.from + f.to) / 2).toFixed(1)}` : `filler ${f.from}`);
const lasts = (list: readonly Found[]) => list.reduce((n, f) => n + f.to - f.from, 0);
const long = (seconds: number) => (seconds < 60 ? `${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s` : stamp(seconds));
const count = (n: number, what: string) => (n ? `${n} ${what}${n === 1 ? '' : 's'}` : '');
const still = (e: React.MouseEvent) => e.preventDefault(); // the focus stays off it, so Space goes on playing

/** Between commas only: a filler of two words must not cut each of them everywhere. */
const readFillers = (text: string) => [...new Set(text.split(',').map((t) => t.trim().toLowerCase()).filter((t) => /[\p{L}\p{N}]/u.test(t)))];

function Fillers({ value, onChange }: { value: readonly string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  useEffect(() => {
    // they changed elsewhere, not by what is typed here
    if (readFillers(text).join() !== value.join()) setText(value.join(', '));
  }, [value]);
  return (
    <Input
      inputSize="sm"
      aria-label="Filler words, with commas between"
      placeholder="um, uh"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(readFillers(e.target.value));
      }}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
    />
  );
}

type RowProps = { id: string; time: string; what: string; length: string; tight: boolean; on: boolean; onTick: (id: string) => void; onHear: (id: string) => void };
const Row = memo(function Row({ id, time, what, length, tight, on, onTick, onHear }: RowProps) {
  return (
    <li className="flex items-center gap-1 pr-2 pl-4 [contain-intrinsic-size:auto_2rem] [content-visibility:auto]">
      <label className="flex h-8 min-w-0 flex-1 items-center gap-2.5" onMouseDown={still}>
        <input type="checkbox" className="size-3.5 shrink-0 accent-primary" checked={on} onChange={() => onTick(id)} />
        <span className="w-12 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">{time}</span>
        <span className="truncate">{what}</span>
        {tight && <span className="truncate text-xs text-muted-foreground">may clip the next word</span>}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{length}</span>
      </label>
      <Button size="sm" variant="ghost" className="w-7 px-0" aria-label={`Play ${what} at ${time}`} title="Play from just before it" onMouseDown={still} onClick={() => onHear(id)}>
        <IconPlayerPlayFilled />
      </Button>
    </li>
  );
});

type Props = { cutting: Cutting; stage: Stage; habits: Habits; onHabits: (h: Habits) => void; /** something was cut with these settings */ onUsed: (kinds: string[]) => void };
/** Every pause and filler word that still plays, to look through and cut at once. */
export function FindCuts({ cutting, stage, habits, onHabits, onUsed }: Props) {
  const { said, segments, fps, seconds, locked } = cutting;
  const [open, setOpen] = useState(false);
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set()); // those the person ticked or unticked
  const found = useMemo(() => findCuts(segments, said.words, said.silences, habits), [segments, said, habits]);
  const rows = useMemo(
    () => (open ? found.map((f) => ({ id: keyOf(f), tight: f.tight, time: stamp(frameOf(segments, f.from, { seconds, fps }) / fps), what: f.kind === 'pause' ? 'Pause' : f.text.trim(), length: `${(f.to - f.from).toFixed(2)} s` })) : []),
    [open, found, segments, seconds, fps],
  );
  const isOn = (f: { tight: boolean }, id: string) => flipped.has(id) === f.tight;
  const chosen = found.filter((f) => isOn(f, keyOf(f)));

  const now = useRef({ found, segments, seconds, fps });
  now.current = { found, segments, seconds, fps };
  const tick = useCallback((id: string) => setFlipped((was) => {
    const next = new Set(was);
    if (!next.delete(id)) next.add(id);
    return next;
  }), []);
  const hear = useCallback((id: string) => {
    const n = now.current;
    const f = n.found.find((x) => keyOf(x) === id);
    if (f) stage.playFrom(Math.max(0, frameOf(n.segments, f.from, n) - n.fps), Infinity);
  }, [stage.playFrom]);
  const tickAll = (on: boolean) => setFlipped(new Set(found.filter((f) => f.tight === on).map(keyOf)));

  const cutChosen = async () => {
    const kinds = [...new Set(chosen.map((f) => f.kind))];
    if (await cutting.removeWords(chosen)) onUsed(kinds);
  };

  const pauses = found.filter((f) => f.kind === 'pause').length;
  const sum = found.length ? [count(pauses, 'pause'), count(found.length - pauses, 'filler'), long(lasts(found))].filter(Boolean).join(', ') : 'No pauses or fillers';
  const label = 'flex items-center justify-between text-xs text-muted-foreground';
  return (
    <section aria-label="Find cuts" className="flex max-h-[65%] shrink-0 flex-col border-b text-sm">
      <div className="flex shrink-0 items-center gap-3 px-4 py-2">
        <p className="min-w-0 truncate text-xs text-muted-foreground tabular-nums">{sum}</p>
        <Button size="sm" variant="secondary" className="ml-auto" aria-expanded={open} onMouseDown={still} onClick={() => setOpen(!open)}>
          Find cuts {open ? <IconChevronUp /> : <IconChevronDown />}
        </Button>
      </div>
      {open && (
        <>
          <div className="flex shrink-0 flex-col gap-2 px-4 pb-3">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className={label}>Shortest pause <span className="tabular-nums">{habits.pause.toFixed(1)} s</span></p>
                <Slider label="Shortest pause to cut, in seconds" size="sm" tone="neutral" min={0.2} max={3} step={0.1} showValue={false} value={habits.pause} onValueChange={(pause) => onHabits({ ...habits, pause })} />
              </div>
              <div>
                <p className={label}>Breath to leave <span className="tabular-nums">{habits.breath.toFixed(2)} s</span></p>
                <Slider label="Breath to leave on each side, in seconds" size="sm" tone="neutral" min={0} max={0.5} step={0.05} showValue={false} value={habits.breath} onValueChange={(breath) => onHabits({ ...habits, breath })} />
              </div>
            </div>
            {said.words.length > 0 && (
              <div className="flex items-center gap-3">
                <span className="shrink-0 text-xs text-muted-foreground">Fillers</span>
                <Fillers value={habits.fillers} onChange={(fillers) => onHabits({ ...habits, fillers })} />
              </div>
            )}
          </div>
          {found.length > 0 && (
            <>
              <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t py-1">
                {rows.map((r) => (
                  <Row key={r.id} {...r} on={isOn(r, r.id)} onTick={tick} onHear={hear} />
                ))}
              </ul>
              <div className="flex shrink-0 items-center gap-2.5 border-t px-4 py-2">
                <label className="flex min-w-0 items-center gap-2.5 text-xs text-muted-foreground tabular-nums" onMouseDown={still}>
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    className="size-3.5 shrink-0 accent-primary"
                    checked={chosen.length === found.length}
                    ref={(el) => {
                      if (el) el.indeterminate = chosen.length > 0 && chosen.length < found.length;
                    }}
                    onChange={(e) => tickAll(e.target.checked)}
                  />
                  <span className="truncate" title={locked ?? undefined}>{locked ?? `${chosen.length} of ${found.length}, ${long(lasts(chosen))}`}</span>
                </label>
                <Button size="sm" className="ml-auto" disabled={Boolean(locked) || !chosen.length} onMouseDown={still} onClick={cutChosen}>
                  <IconCut /> Cut selected
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
