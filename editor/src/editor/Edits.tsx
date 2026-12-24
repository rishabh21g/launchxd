import { IconArrowBackUp, IconBrandChrome, IconCheck, IconMovie, IconPhoto, IconPointer, IconPlayerStopFilled, IconScissors } from '@tabler/icons-react';
import { useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post } from './api';
import { Ask } from './Ask';
import { ChromeAsk } from './ChromeAsk';
import { SelectionIcon, STATUS } from './icons';
import { Said } from './Said';
import { clock } from './Transport';
import type { Edit } from './types';

function EditItem({ edit: e, onSeek }: { edit: Edit; onSeek: (e: Edit) => void }) {
  const [busy, setBusy] = useState(false);
  const act = async (what: string) => {
    setBusy(true);
    await post(`edits/${what}`, { id: e.id });
    setBusy(false);
  };
  const live = e.status === 'working' || e.status === 'checking';
  const rest = e.status === 'working' || e.status === 'checking' ? null : STATUS[e.status];
  const canUndo = e.files.length > 0 && ['ready', 'kept', 'failed', 'stopped'].includes(e.status);
  const added = e.files.reduce((n, f) => n + f.added, 0);
  const removed = e.files.reduce((n, f) => n + f.removed, 0);
  return (
    <li data-surface="panel" className="relative rounded-lg border p-3 text-sm">
      {live && <BorderBeam size={60} duration={5} colorFrom="var(--flare)" colorTo="var(--paper)" />}
      <p className="wrap-anywhere select-text">{e.request}</p>
      {(e.images?.length || e.clip) && (
        <ul aria-label="Added files" className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {[...(e.images ?? []), ...(e.clip ? [e.clip] : [])].map((f) => (
            <li key={f} className="flex min-w-0 items-center gap-1">
              {f === e.clip ? <IconMovie className="size-3.5 shrink-0" aria-hidden /> : <IconPhoto className="size-3.5 shrink-0" aria-hidden />}
              <span className="truncate">{f.split('/').at(-1)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
        <button type="button" className="rounded font-mono tabular-nums outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onSeek(e)} aria-label={`Go to ${clock(e.frame, e.fps)}`}>
          {clock(e.frame, e.fps)}
        </button>
        {e.selection?.name && (
          <span className="flex min-w-0 items-center gap-1">
            <SelectionIcon selection={e.selection} className="size-3.5 shrink-0" />
            <span className="truncate">{e.selection.name}</span>
          </span>
        )}
        {e.piece && <span className="truncate text-primary">{e.piece}</span>}
        {rest ? (
          <Badge variant={rest.tone} size="sm" className="ml-auto" leftIcon={<rest.icon />}>
            {rest.label}
          </Badge>
        ) : (
          <span className="ml-auto min-w-0 truncate">
            {e.ask ? <span className="text-primary">Waiting for you</span> : <TextShimmer text={e.step ?? 'Working'} />}
          </span>
        )}
      </div>
      {e.summary && !live && e.status !== 'failed' && <p className="mt-2 wrap-anywhere whitespace-pre-wrap text-muted-foreground select-text"><Said text={e.summary} /></p>}
      {e.error && <p className="mt-2 max-h-32 overflow-auto text-xs whitespace-pre-wrap text-destructive select-text">{e.error}</p>}
      {live && e.ask && <Ask key={e.ask.id} edit={e.id} ask={e.ask} />}
      {(e.log?.length ?? 0) > 1 && (
        <details className="mt-2 text-xs text-muted-foreground">
          <summary className="w-fit cursor-pointer rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">{e.log!.length} steps</summary>
          <ol className="mt-1.5 flex max-h-40 flex-col gap-1 overflow-auto select-text">
            {e.log!.map((l, i) => (
              <li key={i} className="wrap-anywhere">{l}</li>
            ))}
          </ol>
        </details>
      )}
      {e.status === 'asking' && e.host && (
        <>
          <ChromeAsk host={e.host} />
          <div className="mt-2.5 flex items-center gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => act('chrome')}>
              <IconBrandChrome /> Open in my Chrome
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('stop')}>
              Not now
            </Button>
          </div>
        </>
      )}
      {(live || e.status === 'queued' || canUndo) && (
        <div className="mt-2.5 flex items-center gap-1.5">
          {e.status === 'ready' && (
            <Button size="sm" disabled={busy} onClick={() => act('keep')}>
              <IconCheck /> Keep
            </Button>
          )}
          {canUndo && (
            <Button size="sm" variant={e.status === 'kept' ? 'ghost' : 'secondary'} disabled={busy} onClick={() => act('undo')}>
              <IconArrowBackUp /> Undo
            </Button>
          )}
          {(live || e.status === 'queued') && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act('stop')}>
              <IconPlayerStopFilled /> Stop
            </Button>
          )}
          {canUndo && (
            <span className="ml-auto font-mono text-xs text-muted-foreground" title={e.files.map((f) => f.path).join('\n')}>
              +{added} −{removed}
            </span>
          )}
        </div>
      )}
    </li>
  );
}

const VIDEO_IDEAS = ['Cut the pauses', 'Add captions', 'Make it shorter'];

type Props = { edits: Edit[]; onSeek: (e: Edit) => void; /** the open film is the person's own video */ footage?: boolean; onAsk: (request: string) => Promise<boolean> };
export function Edits({ edits, onSeek, footage, onAsk }: Props) {
  const [asking, setAsking] = useState(false);
  const ask = async (request: string) => {
    setAsking(true);
    await onAsk(request);
    setAsking(false);
  };
  if (!edits.length) return (
      <div className="flex flex-col items-center gap-3 px-8 py-12 text-center text-sm text-muted-foreground">
        {footage ? <IconScissors className="size-6" aria-hidden /> : <IconPointer className="size-6" aria-hidden />}
        <p>{footage ? 'Say what should change, or start with one of these.' : 'Click anything in the film, or drag a box round it, and say what should change.'}</p>
        {footage && (
          <div className="flex flex-wrap justify-center gap-1.5">
            {VIDEO_IDEAS.map((i) => (
              <Button key={i} size="sm" variant="outline" disabled={asking} onClick={() => ask(i)}>
                {i}
              </Button>
            ))}
          </div>
        )}
      </div>
    );
  return (
    <ul className="flex flex-col gap-2 p-3">
      {edits.toReversed().map((e) => (
        <EditItem key={e.id} edit={e} onSeek={onSeek} />
      ))}
    </ul>
  );
}
