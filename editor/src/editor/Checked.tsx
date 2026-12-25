import { IconAlertTriangle, IconArrowsDiff, IconCheck, IconEar, IconInfoCircle, IconPencil, IconPlayerStopFilled, type Icon } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/wensity/collapsible';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post } from './api';
import { VERDICTS } from './icons';
import { checks, copies, sorted, written } from './report-words';
import type { Compare, Edit, Report } from './types';

/** An icon and what it is about. The icon stays with the first line. */
const Line = ({ icon: At, children }: { icon: Icon; children: ReactNode }) => (
  <div className="flex min-w-0 gap-1.5">
    <At className="mt-px size-3.5 shrink-0" aria-hidden />
    <span className="min-w-0 wrap-anywhere select-text">{children}</span>
  </div>
);

const Rows = ({ rows, label }: { rows: Compare['rows']; label: string }) => (
  <ul aria-label={label} className="flex flex-col gap-2">
    {rows.map((r, i) => {
      const { label: verdict, icon: At } = VERDICTS[r.verdict];
      return (
        <li key={i} className="flex flex-col gap-0.5">
          <div className="flex items-start gap-1.5">
            <At className="mt-px size-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 wrap-anywhere text-foreground">{r.what}</span>
            <span className="shrink-0">{verdict}</span>
          </div>
          <dl className="grid grid-cols-2 gap-2 pl-5 tabular-nums select-text">
            {[['Reference', r.ref], ['Film', r.film]].map(([name, value]) => (
              <div key={name} className="min-w-0">
                <dt>{name}</dt>
                <dd className="wrap-anywhere text-foreground">{value}</dd>
              </div>
            ))}
          </dl>
        </li>
      );
    })}
  </ul>
);

/** How the film came out beside its reference: what is apart is in view, what is close can be opened. */
function Compared({ compare: { rows, copied }, quiet }: { compare: Compare; quiet: boolean }) {
  const { close, apart, tally } = sorted(rows);
  return (
    <>
      {copied > 0 && (quiet ? <Line icon={IconAlertTriangle}>{copies(copied)}</Line> : <Alert role="note" variant="warning" density="compact" description={copies(copied)} />)}
      <Line icon={IconArrowsDiff}>{tally}</Line>
      {!quiet && apart.length > 0 && <Rows rows={apart} label="Apart from the reference" />}
      {(quiet ? rows : close).length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="w-fit">
            <span className="text-xs font-normal text-muted-foreground">{quiet ? 'Show all' : `Show ${close.length} close`}</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <Rows rows={quiet ? [...apart, ...close] : close} label={quiet ? 'The film and the reference' : 'Close to the reference'} />
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}

/** Holds the film against its reference, when the person asks for it. */
function WithReference({ edit, compare, quiet }: { edit: string; compare?: Compare; quiet: boolean }) {
  const [busy, setBusy] = useState(false);
  const running = compare?.status === 'running';
  if (compare?.status === 'done') return <Compared compare={compare} quiet={quiet} />;
  if (quiet && !running) return null;
  const press = async () => {
    setBusy(true);
    await post('edits/compare', { id: edit, ...(running && { stop: true }) });
    setBusy(false);
  };
  return (
    <>
      {/* a screen reader hears how it came out, not every step on the way */}
      {running && <span aria-live="off" className="min-w-0 wrap-anywhere"><TextShimmer text={compare.step ?? 'Comparing…'} className="text-xs" /></span>}
      {compare?.status === 'failed' && <p className="max-h-32 overflow-auto overscroll-contain wrap-anywhere whitespace-pre-wrap text-destructive select-text">{compare.error ?? 'It could not be compared.'}</p>}
      {/* one button for both, so the focus stays on it */}
      <Button size="sm" variant="secondary" className="self-start" disabled={busy} onClick={press}>
        {running ? <><IconPlayerStopFilled /> Stop</> : <><IconArrowsDiff /> {compare?.status === 'failed' ? 'Try again' : 'Compare with the reference'}</>}
      </Button>
    </>
  );
}

/** What was checked when an edit was done, and what nobody measured. With nothing to say it is one quiet line. */
export function Checked({ edit, report, quiet }: { edit: string; report: Report; quiet: boolean }) {
  const { hear, reference, compare } = report;
  const found = checks(report);
  const plain = quiet || (found.every((c) => c.ok) && !hear.length);
  const all = found.every((c) => c.ok);
  return (
    <section aria-label="Checked" className="flex min-w-0 flex-col gap-2 text-xs text-muted-foreground">
      {plain ? (
        <Line icon={all ? IconCheck : IconAlertTriangle}>{found.map((c) => c.say).join('. ')}</Line>
      ) : (
        <div data-surface="panel" className="flex flex-col gap-1.5 rounded-lg border p-3">
          {found.map((c) => <Line key={c.say} icon={c.ok ? IconCheck : IconAlertTriangle}>{c.ok ? c.say : <span className="font-medium text-foreground">{c.say}</span>}</Line>)}
          {hear.length > 0 && (
            <Line icon={IconEar}>
              <span className="font-medium text-foreground">Listen for</span>
              <ul className="mt-0.5 flex flex-col gap-0.5">
                {hear.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            </Line>
          )}
        </div>
      )}
      {(reference || compare) && <WithReference edit={edit} compare={compare} quiet={quiet} />}
    </section>
  );
}

/** What became of the changes by hand that waited for this edit. */
export const Yours = ({ yours: { kept, notes } }: { yours: NonNullable<Edit['yours']> }) => (
  <section aria-label="Your changes" className="flex min-w-0 flex-col gap-1.5 text-xs text-muted-foreground">
    <Line icon={IconPencil}>{written(kept)}</Line>
    {notes.map((n, i) => <Line key={i} icon={IconInfoCircle}>{n}</Line>)}
  </section>
);
