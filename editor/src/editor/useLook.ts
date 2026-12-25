import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { post, saving } from './api';
import type { Look, Styles } from './types';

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

/** Setting the film's look by hand. A value shows at once and is saved behind it, one after another. */
export function useLook({ look, rev }: Styles, locked: string | null) {
  const [mine, setMine] = useState<Values>({}); // what the server does not show yet
  const waiting = useRef<Values[]>([]); // each is one step to undo
  const busy = useRef(false);
  const base = useRef<string | null>(null); // the last answer, until the new styles are here
  const older = useRef(new Set<string | null>()); // versions that were saved over: news of one of them comes too late
  const now = useRef({ rev, locked });
  now.current = { rev, locked };

  /** The server has caught up, or something else changed the look: from here on it is right. */
  const settle = useCallback(() => {
    if (busy.current || older.current.has(now.current.rev)) return;
    base.current = null;
    older.current.clear();
    setMine({});
  }, []);
  useEffect(settle, [rev]);

  const flush = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    for (let values; (values = waiting.current.shift()); ) {
      const from = base.current ?? now.current.rev;
      const r = await post('look/set', { base: from, values });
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

  const set = useCallback(
    (values: Values) => {
      if (now.current.locked) return void toast(now.current.locked);
      // a newer value of the same thing takes the place of one that has not gone yet
      const last = waiting.current.at(-1);
      if (last && Object.keys(last).join() === Object.keys(values).join()) waiting.current.pop();
      waiting.current.push(values);
      setMine((was) => ({ ...was, ...values }));
      void saving(flush());
    },
    [flush],
  );
  return { valueOf: (path: Path): Value => mine[path] ?? (path in mine ? null : valueAt(look, path)), set };
}
