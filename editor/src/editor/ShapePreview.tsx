import { useEffect, useRef, useState } from 'react';

const WIDE = 176;
const HIGH = 168;

type Props = { stage: string; build: number; film: string; frame: number; size: { width: number; height: number }; fill: boolean; focus: number };
/** One picture of the film in another shape, drawn as the export will draw it. */
export function ShapePreview({ stage, build, film, frame, size, fill, focus }: Props) {
  const page = useRef<HTMLIFrameElement>(null);
  const [src] = useState(() => `${stage}/stage/?still=1&film=${encodeURIComponent(film)}&page=${encodeURIComponent(location.origin)}`);
  const { width, height } = size;
  useEffect(() => {
    const show = () => page.current?.contentWindow?.postMessage({ type: 'still', width, height, fill, focus, frame }, stage);
    show();
    const ready = (e: MessageEvent) => e.source === page.current?.contentWindow && e.data?.type === 'still-ready' && show();
    addEventListener('message', ready);
    return () => removeEventListener('message', ready);
  }, [stage, build, width, height, fill, focus, frame]);
  const k = Math.min(WIDE / width, HIGH / height);
  return (
    <div className="flex items-center justify-center" style={{ height: HIGH }}>
      <iframe key={build} ref={page} src={src} title="How it will look in this shape" tabIndex={-1} className="pointer-events-none rounded-md bg-stage" style={{ width: Math.round(width * k), height: Math.round(height * k) }} />
    </div>
  );
}
