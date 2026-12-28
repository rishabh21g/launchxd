import { IconArrowBackUp, IconBrandChrome, IconCheck, IconPlayerStopFilled } from '@tabler/icons-react';
import { useState } from 'react';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/wensity/collapsible';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/wensity/popover';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post } from './api';
import { Ask } from './Ask';
import { Checked, Yours } from './Checked';
import { ChromeAsk } from './ChromeAsk';
import { IconAction } from './IconAction';
import { STATUS } from './icons';
import { Said } from './Said';
import type { Edit } from './types';

/** How the change is going. Only what wants something from the person stands out. */
function State({ edit: e }: { edit: Edit }) {
  if (e.status === 'working' || e.status === 'checking') {
    if (e.ask) return <span className="text-xs font-medium text-primary">Waiting for you</span>;
    // a screen reader hears the answer, not every step on the way
    return <span aria-live="off" className="min-w-0 wrap-anywhere"><TextShimmer text={e.step ?? 'Working…'} className="text-xs" /></span>;
  }
  const { label, icon: At, tone } = STATUS[e.status];
  if (tone === 'brand' || tone === 'danger') return <Badge variant={tone} size="sm" leftIcon={<At aria-hidden />}>{label}</Badge>;
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <At className="size-3.5" aria-hidden /> {label}
    </span>
  );
}

/** How many lines were changed, and in which files when it is opened. */
function Changed({ files }: { files: Edit['files'] }) {
  const sum = (key: 'added' | 'removed') => files.reduce((n, f) => n + f[key], 0);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost" className="h-6 px-1.5" aria-label={`${sum('added')} lines added, ${sum('removed')} removed. Show the files`}>
          <span className="font-mono tabular-nums">+{sum('added')} −{sum('removed')}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent width="md" align="start">
        <ul aria-label="Changed files" className="flex max-h-60 flex-col gap-1.5 overflow-y-auto overscroll-contain font-mono text-xs">
          {files.map((f) => (
            <li key={f.path} className="flex gap-3">
              <span className="min-w-0 flex-1 wrap-anywhere select-text">{f.path}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">+{f.added} −{f.removed}</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const Steps = ({ log }: { log: string[] }) => (
  <Collapsible>
    <CollapsibleTrigger className="w-fit">
      <span className="text-xs font-normal text-muted-foreground">{log.length} steps</span>
    </CollapsibleTrigger>
    <CollapsibleContent>
      <ol className="flex max-h-40 flex-col gap-1 overflow-y-auto overscroll-contain border-l pl-3 text-xs text-muted-foreground select-text">
        {log.map((l, i) => (
          <li key={i} className="wrap-anywhere">{l}</li>
        ))}
      </ol>
    </CollapsibleContent>
  </Collapsible>
);

/** What the agent did or said, and what the person can do about it. */
export function Answer({ edit: e, quiet }: { edit: Edit; quiet: boolean }) {
  const [busy, setBusy] = useState(false);
  const act = async (what: string) => {
    setBusy(true);
    await post(`edits/${what}`, { id: e.id });
    setBusy(false);
  };
  const live = e.status === 'working' || e.status === 'checking';
  const canStop = live || e.status === 'queued';
  const canUndo = e.files.length > 0 && ['ready', 'kept', 'failed', 'stopped'].includes(e.status);
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-h-6 items-center gap-1.5">
        <State edit={e} />
        {canUndo && <Changed files={e.files} />}
        {e.status === 'kept' && canUndo && (
          <span className="ml-auto">
            <IconAction label="Undo this change" disabled={busy} onClick={() => act('undo')}><IconArrowBackUp /></IconAction>
          </span>
        )}
      </div>
      {e.summary && !live && e.status !== 'failed' && <p className={`leading-relaxed wrap-anywhere whitespace-pre-wrap select-text ${quiet ? 'text-muted-foreground' : ''}`}><Said text={e.summary} /></p>}
      {e.error && <p className="max-h-32 overflow-auto overscroll-contain text-xs wrap-anywhere whitespace-pre-wrap text-destructive select-text">{e.error}</p>}
      {e.report && (e.status === 'ready' || e.status === 'kept') && <Checked edit={e.id} report={e.report} quiet={quiet} />}
      {e.yours && <Yours yours={e.yours} />}
      {live && e.said && !e.ask && <p className="leading-relaxed wrap-anywhere whitespace-pre-wrap select-text"><Said text={e.said} /></p>}
      {e.plan && !e.ask && (
        <Collapsible>
          <CollapsibleTrigger className="w-fit">
            <span className="text-xs font-normal text-muted-foreground">The plan</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="max-h-80 overflow-y-auto overscroll-contain border-l pl-3 text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground select-text"><Said text={e.plan} /></div>
          </CollapsibleContent>
        </Collapsible>
      )}
      {live && e.ask && <Ask key={e.ask.id} edit={e.id} ask={e.ask} />}
      {(e.log?.length ?? 0) > 1 && <Steps log={e.log!} />}
      {e.status === 'asking' && e.host && (
        <>
          <ChromeAsk host={e.host} />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" disabled={busy} onClick={() => act('chrome')}>
              <IconBrandChrome /> Open in my Chrome
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('stop')}>
              Not now
            </Button>
          </div>
        </>
      )}
      {(canStop || (canUndo && e.status !== 'kept')) && (
        <div className="flex items-center gap-1.5">
          {e.status === 'ready' && (
            <Button size="sm" disabled={busy} onClick={() => act('keep')}>
              <IconCheck /> Keep
            </Button>
          )}
          {canUndo && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act('undo')}>
              <IconArrowBackUp /> Undo
            </Button>
          )}
          {canStop && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => act('stop')}>
              <IconPlayerStopFilled /> Stop
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
