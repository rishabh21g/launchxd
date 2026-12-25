import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { post, saving } from './api';
import { applyChanges } from './layer-ops';
import type { Layer, LayerChange, Layers } from './types';

/**
 * Titles, zooms and graphics by hand. A change shows at once and is saved behind it, one after another: each call of
 * `change` is one step to undo. `locked` says why nothing can be changed now.
 */
export function useLayers(layers: Layers | null, locked: string | null) {
  const [mine, setMine] = useState<LayerChange[][]>([]); // what the server does not show yet
  const [picked, pick] = useState<string | null>(null);
  const waiting = useRef<LayerChange[][]>([]);
  const busy = useRef(false);
  const base = useRef<string | null>(null); // the last answer, until the new list is here
  const older = useRef(new Set<string | undefined>()); // versions that were saved over: news of one of them comes too late
  const now = useRef({ rev: layers?.rev, locked });
  now.current = { rev: layers?.rev, locked };

  /** The server has caught up, or something else changed the list: from here on it is right. */
  const settle = useCallback(() => {
    if (busy.current || older.current.has(now.current.rev)) return;
    base.current = null;
    older.current.clear();
    setMine([]);
  }, []);
  useEffect(settle, [layers?.rev]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    for (let changes; (changes = waiting.current.shift()); ) {
      const from = base.current ?? now.current.rev;
      const r = await post('layers/change', { base: from, changes });
      if (!r) {
        waiting.current = [];
        older.current.clear();
        break;
      }
      base.current = r.rev as string;
      older.current.add(from);
      older.current.delete(base.current); // set back to what it was: that version is the newest again
    }
    busy.current = false;
    settle();
  }, [settle]);

  const change = useCallback(
    (...changes: LayerChange[]) => {
      if (now.current.locked) return void toast(now.current.locked);
      waiting.current.push(changes);
      setMine((was) => [...was, changes]);
      void saving(flush());
    },
    [flush],
  );

  const list = useMemo(() => mine.reduce<Layer[]>(applyChanges, layers?.layers ?? []), [layers, mine]);
  return {
    /** the film draws its layers from a list that can be changed here */
    ready: Boolean(layers && !layers.why),
    /** what keeps the list from being changed, if anything */
    why: layers?.why ?? null,
    list,
    locked,
    /** the layer that is picked: the same one on the timeline, in the film and in the controls */
    picked: list.find((l) => l.id === picked) ?? null,
    pick,
    change,
  };
}
export type Layering = ReturnType<typeof useLayers>;
