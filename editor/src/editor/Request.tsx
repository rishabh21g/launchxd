import { IconCube, IconLink, IconMovie, IconPhoto } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { SelectionIcon } from './icons';
import { clock } from './Transport';
import type { Edit } from './types';

/** What the person asked for, with what they pointed at and added. */
export function Request({ edit: e, quiet, onSeek }: { edit: Edit; quiet: boolean; onSeek: (e: Edit) => void }) {
  const files = [...(e.images ?? []).map((path) => ({ path, icon: IconPhoto })), ...(e.models ?? []).map((path) => ({ path, icon: IconCube })), ...(e.clip ? [{ path: e.clip, icon: IconMovie }] : []), ...(e.link ? [{ path: e.link.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#]+$/, ''), icon: IconLink, whole: true }] : [])];
  return (
    <div className="ml-8 flex flex-col gap-1 self-end rounded-xl bg-muted px-3 py-2">
      {e.request && <p className={`wrap-anywhere whitespace-pre-wrap select-text ${quiet ? 'text-muted-foreground' : ''}`}>{e.request}</p>}
      {files.length > 0 && (
        <ul aria-label="Added files" className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {files.map((f) => (
            <li key={f.path} className="flex max-w-full min-w-0 items-center gap-1">
              <f.icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{'whole' in f ? f.path : f.path.split('/').at(-1)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
        <Button size="sm" variant="ghost" className="-ml-1.5 h-6 px-1.5" aria-label={`Go to ${clock(e.frame, e.fps)}`} onClick={() => onSeek(e)}>
          <span className="font-mono tabular-nums">{clock(e.frame, e.fps)}</span>
        </Button>
        {e.selection?.name && (
          <span className="flex min-w-0 items-center gap-1">
            <SelectionIcon selection={e.selection} className="size-3.5 shrink-0" />
            <span className="truncate">{e.selection.name}</span>
          </span>
        )}
        {e.piece && <span className={`truncate ${quiet ? '' : 'text-primary'}`}>{e.piece}</span>}
      </div>
    </div>
  );
}
