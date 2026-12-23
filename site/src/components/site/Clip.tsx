'use client';

import { useEffect, useRef } from 'react';
import { cn } from '@/lib/utils';
import { useOnScreen, useReduced } from './motion';

type Props = { src: string; poster: string; label: string; muted?: boolean; className?: string };

/** A silent film that plays only while it is looked at. The poster stands in for it with reduced motion. */
export function Clip({ src, poster, label, muted = true, className }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  const { seen, on } = useOnScreen(ref);
  const reduced = useReduced();
  const play = on && reduced === false;
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (play) void v.play().catch(() => {});
    else v.pause();
  }, [play, seen]);
  return <video ref={ref} src={seen && reduced === false ? src : undefined} poster={poster} muted={muted} loop playsInline preload="none" aria-label={label} className={cn('block size-full object-cover', className)} />;
}
