import { IconAlertTriangle, IconArrowBackUp, IconCircle, IconCircleCheckFilled, IconCircleDotted, IconPlayerStopFilled, IconRefresh, IconWorld } from '@tabler/icons-react';
import { useState } from 'react';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { Button } from '@/components/wensity/button';
import { post } from './api';
import { IconAction } from './IconAction';
import type { Brand, Research as Found } from './types';

const day = (t: string) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/** The reading of a brand's website: what it is doing, how each step went, and the buttons that start, stop and undo it. */
export function Research({ brand, research: r, canResearch }: { brand: Brand; research: Found | null; canResearch: boolean }) {
  const [asking, setAsking] = useState(false);
  const steps = r?.steps ?? [];
  const begun = steps.some((s) => s.state !== 'next');
  const whole = begun && steps.every((s) => s.state === 'done');
  const start = async () => {
    setAsking(true);
    await post('research/start', { id: brand.id });
    setAsking(false);
  };
  return (
    <section aria-label="Your website" className="border-b px-5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          {r?.running
            ? 'This takes a minute or two. You can go on with something else.'
            : whole
              ? `Website read ${r?.at ? day(r.at) : ''}`
              : begun
                ? 'Not finished. What was found is kept.'
                : brand.website
                  ? 'Reads your website for its colours, fonts, logo and pictures. A minute or two, on your agent’s plan.'
                  : 'Add your website below and save, and LaunchXd can fill in the rest.'}
        </p>
        {r?.undo && <IconAction label="Put back what was here before" onClick={() => post('research/undo', { id: brand.id })}><IconArrowBackUp /></IconAction>}
        {r?.running ? (
          <Button size="sm" variant="secondary" onClick={() => post('research/stop')}>
            <IconPlayerStopFilled /> Stop
          </Button>
        ) : (
          <Button size="sm" variant={whole ? 'secondary' : 'default'} loading={asking} disabled={!canResearch || !brand.website || Boolean(r?.busy)} onClick={start}>
            {!asking && (whole ? <IconRefresh /> : <IconWorld />)} {whole ? 'Read again' : begun ? 'Continue' : 'Read my website'}
          </Button>
        )}
      </div>
      {begun || r?.running ? (
        (!whole || steps.some((s) => s.note)) && (
          <ul className="mt-3 grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2">
            {steps.map((s) => {
              const At = s.state === 'failed' ? IconAlertTriangle : s.state === 'done' ? IconCircleCheckFilled : s.state === 'now' ? IconCircleDotted : IconCircle;
              return (
                <li key={s.id} className="flex min-w-0 items-start gap-2">
                  <At aria-hidden className={`mt-px size-3.5 shrink-0 ${s.state === 'failed' ? 'text-destructive' : s.state === 'done' ? 'text-primitive-success' : s.state === 'now' ? 'animate-spin text-primary motion-reduce:animate-none' : 'text-muted-foreground'}`} />
                  <span className="min-w-0">
                    <span className={s.state === 'next' ? 'text-muted-foreground' : ''}>{s.label}</span>
                    <span className="sr-only">{s.state === 'done' ? ', done' : s.state === 'failed' ? ', did not work' : s.state === 'now' ? ', going on' : ''}</span>
                    {s.note && s.note !== s.label && (s.state === 'now' ? <TextShimmer text={s.note} className="block truncate" /> : <span className="block text-muted-foreground select-text">{s.note}</span>)}
                  </span>
                </li>
              );
            })}
          </ul>
        )
      ) : null}
    </section>
  );
}
