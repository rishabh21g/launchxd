import { useCallback, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { applyChanges } from './layer-ops';
import type { Layer, LayerChange, Layers } from './types';
import { useAhead } from './useAhead';

/**
 * Titles, zooms and graphics by hand. A change shows at once and is saved behind it, one after another: each call of
 * `change` is one step to undo. `locked` says why nothing can be changed now.
 */
export function useLayers(layers: Layers | null, locked: string | null) {
  const { mine, add } = useAhead<LayerChange[]>(layers?.rev, { path: 'layers/change', body: (changes) => ({ changes }) });
  const [picked, pick] = useState<string | null>(null);
  const now = useRef(locked);
  now.current = locked;
  const change = useCallback((...changes: LayerChange[]) => {
    if (now.current) return void toast(now.current);
    void add(changes);
  }, []);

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
