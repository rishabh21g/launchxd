import { useEffect } from 'react';
import type { Selection } from './types';
import type { Layering } from './useLayers';
import type { Stage } from './useStage';

const NOWHERE = { x: 0, y: 0, w: 0, h: 0 };

/**
 * Keeps what is selected in the film and the layer that is picked one thing. Gives back the stage as the rest of the
 * editor should see it: a selection carries its layer, and clearing it lets go of the layer too.
 */
export function useLayerLink(film: Stage, { ready, why, list, picked, pick }: Layering): Stage {
  const id = picked?.id ?? null;
  useEffect(() => {
    if (film.click) pick(film.click.layer);
  }, [film.click]);
  useEffect(() => {
    film.watch(id);
    // picked somewhere else: what was selected in the film is not it
    if (film.selection && (film.selection.layer ?? null) !== id) film.clear();
  }, [id]);

  const nameOf = <T extends { name: string | null; layer?: string }>(thing: T) => {
    const layer = list.find((l) => l.id === thing.layer);
    if (layer) return { ...thing, name: layer.name, of: layer.kind };
    return ready || why ? thing : { ...thing, layer: undefined }; // a film without a list means something else by it
  };
  const beside: Selection | null = picked && {
    kind: 'layer', box: film.outline?.box ?? NOWHERE, filmBox: film.outline?.filmBox ?? NOWHERE, text: picked.kind === 'title' ? picked.text : '',
    name: picked.name, chain: [], frame: film.frame, layer: picked.id, of: picked.kind,
  };
  return {
    ...film,
    selection: film.selection ? nameOf(film.selection) : beside,
    hover: film.hover && nameOf(film.hover),
    clear: () => {
      pick(null);
      film.clear();
    },
  };
}
