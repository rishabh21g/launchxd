'use client';

import { useEffect, useRef, useState } from 'react';
import type { Show } from '@/demo/script';
import { cn } from '@/lib/utils';
import { useOnScreen } from './motion';

type Size = { w: number; h: number; /** the part that is shown, from the left */ show?: number };
type Props = { show: Show; label: string; wide: Size; narrow?: Size; onDone?: () => void; className?: string };

/** The real editor, running a script (src/demo) in a frame of its own so it cannot take this page's keys or focus. */
export function Window({ show, label, wide, narrow = wide, onDone, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const { seen, on } = useOnScreen(box);
  const [width, setWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const size = width > 0 && width < 640 ? narrow : wide;
  const shown = size.show ?? size.w;
  const scale = width / shown;

  useEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== frame.current?.contentWindow) return;
      if (e.data?.demo === 'ready') setReady(true);
      if (e.data?.demo === 'done') onDone?.();
    };
    addEventListener('message', listen);
    return () => removeEventListener('message', listen);
  }, [onDone]);
  useEffect(() => {
    if (ready) frame.current?.contentWindow?.postMessage({ demo: on ? 'run' : 'pause' }, location.origin);
  }, [ready, on]);

  return (
    <div ref={box} role="img" aria-label={label} className={cn('relative overflow-hidden border border-border bg-stage', className)} style={{ aspectRatio: `${shown} / ${size.h}` }}>
      {seen && width > 0 && (
        <iframe
          ref={frame}
          src={`/demo?show=${show}`}
          title={label}
          inert
          tabIndex={-1}
          className={cn('absolute top-0 left-0 origin-top-left border-0 transition-opacity duration-300', ready ? 'opacity-100' : 'opacity-0')}
          style={{ width: size.w, height: size.h, transform: `scale(${scale})` }}
        />
      )}
    </div>
  );
}
