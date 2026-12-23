import { IconCheck, IconPencil } from '@tabler/icons-react';
import type { Scene } from './types';

const FRESH = 20_000;

/** The film's scenes to scale: solid once drawn, lit while one has just changed. Pressing one goes to it. */
export function Scenes({ scenes, duration, frame, now, making, onOpen }: { scenes: Scene[]; duration: number; frame: number; now: number; making: boolean; onOpen: (s: Scene) => void }) {
  return (
    <ol className="flex h-11 shrink-0 gap-1 border-t px-3 py-1.5" aria-label="Scenes">
      {scenes.map((s) => {
        const here = frame >= s.from && frame <= s.to;
        const fresh = making && s.drawn && now - s.at < FRESH;
        const At = s.drawn ? IconCheck : IconPencil;
        return (
          <li key={s.name + s.from} className="min-w-6" style={{ flexGrow: (s.to - s.from + 1) / duration, flexBasis: 0 }}>
            <button
              type="button"
              title={`${s.name}: ${s.drawn ? 'drawn' : 'being drawn'}`}
              aria-current={here || undefined}
              onClick={() => onOpen(s)}
              className={`flex size-full items-center gap-1.5 overflow-hidden rounded-md border px-2 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring ${fresh ? 'border-primary bg-primary/25 text-foreground' : s.drawn ? 'bg-secondary text-foreground hover:bg-accent' : 'animate-pulse border-dashed text-muted-foreground motion-reduce:animate-none'} ${here ? 'ring-1 ring-foreground/40' : ''}`}
            >
              {making && <At className="size-3 shrink-0" aria-hidden />}
              <span className="truncate">{s.name}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
