import { Badge } from '@/components/wensity/badge';
import { SelectionIcon } from './icons';
import { clock } from './Transport';
import type { Stage } from './useStage';

/** What the next change is about: the thing that is selected, and the time in the film. */
export function About({ stage }: { stage: Stage }) {
  const { film, selection: sel } = stage;
  return (
    <div className="mb-1.5 flex h-6 items-center gap-2 px-1 text-xs text-muted-foreground">
      {sel && (
        <Badge size="sm" radius="sm" className="min-w-0 shrink" leftIcon={<SelectionIcon selection={sel} />} onRemove={stage.clear} removeLabel="Clear selection">
          {sel.name ?? (sel.kind === 'area' ? 'Area' : 'Part of the film')}
        </Badge>
      )}
      {film && (
        <span className="shrink-0">
          at <span className="font-mono tabular-nums">{clock(sel?.frame ?? stage.frame, film.fps)}</span>
        </span>
      )}
    </div>
  );
}
