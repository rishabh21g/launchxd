import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { change as send, saving } from './api';
import { createAhead, type Rev, type Way } from './ahead';

type Hand<T> = Pick<Way<T>, 'fits' | 'replaces'> & {
  /** the route a change goes to, and what it is given beside the version */
  path: string;
  body: (change: T) => object;
  onRefused?: () => void;
};

/** Changes that show at once and are saved behind it: `mine` are those that the server's state, of version `rev`, does not have yet. */
export function useAhead<T>(rev: Rev, hand: Hand<T>) {
  const [mine, setMine] = useState<T[]>([]);
  const now = useRef(hand);
  now.current = hand;
  const [ahead] = useState(() =>
    createAhead<T>(rev, {
      send: (base, c) => send(now.current.path, { base, ...now.current.body(c) }),
      show: (next) => setMine((was) => (was.length || next.length ? next : was)),
      refuse: (error) => {
        now.current.onRefused?.();
        toast.error(error);
      },
      fits: (c) => now.current.fits?.(c) ?? true,
      replaces: (last, next) => now.current.replaces?.(last, next) ?? false,
    }),
  );
  // before the page is painted, or a change that has just arrived would show twice
  useLayoutEffect(() => ahead.hear(rev), [rev]);
  const add = useCallback((c: T) => saving(ahead.add(c)), []);
  return { mine, add };
}
