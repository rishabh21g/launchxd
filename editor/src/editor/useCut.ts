import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cutFrames, runOn, type Segment, type Word } from '../../../skills/launchxd/kit/src/kit/footage-time';
import { post, saved } from './api';
import { carry, edges, partAt, type Range, removeFrames, removeSource, restoreSource, split, tidy, trimToFrame } from './cut-ops';
import type { Cut } from './types';
import type { Stage } from './useStage';

export type Said = { words: Word[]; silences: Range[]; why: string | null };
const SILENT: Said = { words: [], silences: [], why: null };
const same = (a: readonly Segment[], b: readonly Segment[]) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Cutting the person's own video by hand. A change shows at once and is saved behind it, one after another, so each is
 * a step of its own to take back. `locked` says why nothing can be cut now, such as an edit that is running.
 */
export function useCut(cut: Cut | null, stage: Stage, locked: string | null) {
  const fps = cut?.source?.fps ?? 30;
  const seconds = cut?.source?.seconds ?? 0;
  const [local, setLocal] = useState<Segment[] | null>(null);
  const [part, setPart] = useState<number | null>(null);
  const [marks, setMarks] = useState<{ from: number | null; to: number | null }>({ from: null, to: null });
  const [said, setSaid] = useState<Said>(SILENT);
  const segments = useMemo(() => tidy(local ?? cut?.segments ?? [], fps), [local, cut?.segments, fps]);
  const total = segments.length ? cutFrames(segments, fps) : 0;
  const now = useRef({ segments, frame: stage.frame, locked, rev: cut?.rev, part, marks });
  now.current = { segments, frame: stage.frame, locked, rev: cut?.rev, part, marks };

  // ---- saving
  const waiting = useRef<Segment[][]>([]);
  const saving = useRef<Promise<boolean> | null>(null);
  const base = useRef<string | undefined>(undefined);
  const refused = useRef(false);
  const flush = useCallback(async () => {
    while (waiting.current.length) {
      const r = await post('cut/save', { base: base.current ?? now.current.rev, segments: waiting.current[0] });
      if (!r) {
        waiting.current = [];
        base.current = undefined;
        refused.current = true;
        setLocal(null);
        return false;
      }
      waiting.current.shift();
      base.current = r.rev as string;
    }
    if (now.current.rev === base.current) {
      base.current = undefined;
      setLocal(null);
    }
    return true;
  }, []);
  useEffect(() => {
    // the server has caught up, or something else changed the cut: from here on it is right
    if (saving.current) return;
    base.current = undefined;
    setLocal(null);
  }, [cut?.rev]);

  /** Resolves to whether it was saved. */
  const own = useRef<Segment[]>([]); // the list as it was last put here
  const put = useCallback(
    async (next: Segment[], pick: number | null = null) => {
      const n = now.current;
      if (n.locked) return toast(n.locked), false;
      if (next === n.segments || same(next, n.segments)) return false;
      if (!next.length) return toast('Something has to be left to play.'), false;
      own.current = tidy(next, fps);
      n.segments = next; // two keys can come before the page is drawn again
      waiting.current.push(next);
      setLocal(next);
      setPart(pick);
      setMarks({ from: null, to: null });
      return (saving.current ??= flush().finally(() => (saving.current = null)));
    },
    [flush, fps],
  );

  // the playhead stays on its moment, whoever changed the cut
  const shown = useRef<Segment[]>([]);
  useLayoutEffect(() => {
    const was = shown.current;
    shown.current = segments;
    if (!was.length || !segments.length || same(runOn(was), runOn(segments))) return;
    const to = carry(was, segments, now.current.frame, fps);
    if (refused.current) stage.seek(to);
    else stage.hold(to);
    refused.current = false;
  }, [segments]);
  const clear = useCallback(() => {
    setPart(null);
    setMarks((m) => (m.from === null && m.to === null ? m : { from: null, to: null }));
  }, []);
  // what is picked is known by its place: in a list that something else changed, that is another part
  useEffect(() => {
    if (!same(segments, own.current)) clear();
  }, [segments]);

  // ---- what is said
  const words = cut?.source ? cut.words : null;
  useEffect(() => {
    if (words === null) return setSaid(SILENT);
    let gone = false;
    void post('cut/words').then((r) => !gone && r && setSaid(r as unknown as Said));
    return () => void (gone = true);
  }, [words]);

  const back = useCallback(async (what: 'undo' | 'cut/redo') => {
    await saving.current;
    await saved(); // the look and the layers have the same way back
    await post(what);
  }, []);

  const range = marks.from !== null && marks.to !== null && marks.to !== marks.from ? { from: Math.min(marks.from, marks.to), to: Math.max(marks.from, marks.to) } : null;
  const remove = () => {
    const n = now.current;
    if (range) put(removeFrames(n.segments, range.from, range.to, fps));
    else if (n.part !== null) put(n.segments.toSpliced(n.part, 1));
    else toast('Click a clip first, or mark a stretch with I and O.');
  };

  return {
    ready: Boolean(cut?.source) && segments.length > 0,
    why: cut?.why ?? null,
    segments,
    fps,
    seconds,
    total,
    part,
    marks,
    range,
    said,
    strip: cut?.strip ?? null,
    locked,
    canUndo: Boolean(cut?.undo),
    canRedo: Boolean(cut?.redo) && !local,
    put,
    whole: cut?.whole ?? false,
    /** One thing is picked at a time, or nobody can tell what Delete takes. */
    pick: (i: number | null) => {
      clear();
      setPart(i);
    },
    split: () => {
      const n = now.current;
      const next = split(n.segments, n.frame, fps);
      put(next, partAt(next, n.frame, fps));
    },
    trimTo: (edge: 'from' | 'to') => {
      const n = now.current;
      put(trimToFrame(n.segments, edge, n.frame, { fps, seconds }), partAt(n.segments, n.frame, fps));
    },
    remove,
    removeWords: (ranges: Range[]) => put(removeSource(now.current.segments, ranges, fps)),
    restoreWords: (r: Range) => put(restoreSource(now.current.segments, r, fps)),
    mark: (end: 'from' | 'to') => {
      setPart(null);
      setMarks((m) => ({ ...m, [end]: now.current.frame }));
    },
    clear,
    /** To the cut before or after the playhead. */
    jump: (by: 1 | -1) => {
      const n = now.current;
      const all = edges(n.segments, fps);
      const to = by > 0 ? all.find((f) => f > n.frame) : all.findLast((f) => f < n.frame);
      if (to !== undefined) stage.seek(to);
    },
    undo: () => void back('undo'),
    redo: () => void back('cut/redo'),
  };
}
export type Cutting = ReturnType<typeof useCut>;
