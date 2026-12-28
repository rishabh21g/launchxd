import { useCallback, useRef } from 'react';
import { toast } from 'sonner';
import type { Look, Styles } from './types';
import { useAhead } from './useAhead';

type Group = Exclude<keyof Look, 'cutting'>;
/** One value of the look, such as 'captions.size'. */
export type Path = { [G in Group]: `${G}.${keyof Look[G] & string}` }[Group];
export type Value = string | number | boolean | null;
export type Values = { [P in Path]?: Value };

export const valueAt = (look: Omit<Look, 'cutting'>, path: Path): Value => {
  const [group, key] = path.split('.');
  return (look as unknown as Record<string, Record<string, Value>>)[group][key];
};

/** What a film starts with: DEFAULT_LOOK in cli/editor/styles.mjs, which runs in Node and cannot be imported here. */
export const DEFAULTS: Omit<Look, 'cutting'> = {
  colors: { brand: '#ffffff', accent: '#ff5b2e' },
  grade: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 },
  captions: { show: false, font: 'inter', size: 58, weight: 620, color: '#ffffff', highlight: null, y: null },
  titles: { font: 'inter', size: 112, weight: 560, color: '#ffffff', place: 'center' },
  zoom: { scale: 1.35, into: 0.7, out: 0.7 },
  music: { volume: 0.12 },
};

/** `theme` says that these values came as one choice, so none of them is learned as a liking. */
type Change = { values: Values; theme?: true };

/** Setting the film's look by hand. A value shows at once and is saved behind it, one after another: each is one step to undo. */
export function useLook({ look, rev }: Styles, locked: string | null) {
  const { mine, add } = useAhead<Change>(rev, {
    path: 'look/set',
    body: (change) => change,
    // a newer value of the same thing
    replaces: (last, next) => Object.keys(last.values).join() === Object.keys(next.values).join(),
  });
  const now = useRef(locked);
  now.current = locked;
  const set = useCallback((values: Values, theme?: true) => {
    if (now.current) return void toast(now.current);
    void add({ values, theme });
  }, []);
  const own: Values = Object.assign({}, ...mine.map((c) => c.values));
  return { valueOf: (path: Path): Value => own[path] ?? (path in own ? null : valueAt(look, path)), set };
}
