'use client';

import { IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { createContext, type RefObject, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/wensity/button';

const Motion = createContext({ paused: false, toggle: () => {} });

const reducedQuery = '(prefers-reduced-motion: reduce)';
const watchReduced = (fn: () => void) => {
  const m = matchMedia(reducedQuery);
  m.addEventListener('change', fn);
  return () => m.removeEventListener('change', fn);
};
/** Null while the page is drawn on the server, where nobody knows yet. */
export const useReduced = () => useSyncExternalStore<boolean | null>(watchReduced, () => matchMedia(reducedQuery).matches, () => null);

export function MotionProvider({ children }: { children: React.ReactNode }) {
  const [paused, setPaused] = useState(false);
  return (
    <Motion value={{ paused, toggle: () => setPaused((p) => !p) }}>
      <div className={paused ? 'site motion-off' : 'site'}>{children}</div>
    </Motion>
  );
}

export function PauseMotion() {
  const { paused, toggle } = useContext(Motion);
  const label = paused ? 'Play motion' : 'Pause motion';
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={label} title={label}>
      {paused ? <IconPlayerPlay /> : <IconPlayerPause />}
    </Button>
  );
}

/** `seen`: it has been near the screen at least once. `on`: it is on screen now and motion is not paused. */
export function useOnScreen(ref: RefObject<HTMLElement | null>) {
  const { paused } = useContext(Motion);
  const [near, setNear] = useState({ seen: false, here: false });
  useEffect(() => {
    if (!ref.current) return;
    const close = new IntersectionObserver(([e]) => e.isIntersecting && setNear((n) => ({ ...n, seen: true })), { rootMargin: '400px' });
    const here = new IntersectionObserver(([e]) => setNear((n) => ({ ...n, here: e.isIntersecting })), { threshold: 0.15 });
    close.observe(ref.current);
    here.observe(ref.current);
    return () => {
      close.disconnect();
      here.disconnect();
    };
  }, [ref]);
  return { seen: near.seen, on: near.here && !paused };
}
