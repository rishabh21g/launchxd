import type { Layer, LayerChange } from './types';

/** The list with these changes made to it, as the server makes them (cli/editor/layers.mjs). One for a layer that is gone does nothing. */
export const applyChanges = (layers: readonly Layer[], changes: readonly LayerChange[]): Layer[] =>
  changes.reduce<Layer[]>((all, c) => {
    if (c.do === 'add') return [...all, c.layer];
    if (c.do === 'remove') return all.filter((l) => l.id !== c.id);
    return all.map((l) => (l.id === c.id ? (Object.fromEntries(Object.entries({ ...l, ...c.values }).filter(([, v]) => v !== null)) as Layer) : l));
  }, [...layers]);
