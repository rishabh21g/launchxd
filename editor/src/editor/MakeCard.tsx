import { IconAlertTriangle, IconBrandChrome, IconCircle, IconCircleCheckFilled, IconCircleDotted, IconEye, IconEyeOff, IconPlayerPlayFilled, IconPlayerStopFilled, IconRefresh, IconUpload } from '@tabler/icons-react';
import { useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Button } from '@/components/wensity/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/wensity/collapsible';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post, upload } from './api';
import { ChromeAsk } from './ChromeAsk';
import { FileButton } from './FileButton';
import { Said } from './Said';
import type { Make } from './types';

const TITLE: Record<Make['status'], string> = { running: 'Making your film', stopped: 'Stopped', failed: 'It needs you', done: 'Your film is ready' };
const VIDEO_TITLE: typeof TITLE = { ...TITLE, running: 'Getting your video ready', done: 'Your video is ready' };

/** How the film is coming along, and what to do when it stops. */
type Props = { make: Make; onRestart?: () => void; follow?: boolean; onFollow?: (on: boolean) => void; /** a message in the chat rather than a card */ plain?: boolean };
export function MakeCard({ make, onRestart, follow, onFollow, plain }: Props) {
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body?: object) => {
    setBusy(true);
    await post(path, body);
    setBusy(false);
  };
  const useClip = async ([file]: File[]) => {
    setBusy(true);
    const held = await upload(file, 'clip');
    if (held) await post('make/continue', { clip: held.id });
    setBusy(false);
  };
  const { scenes } = make.board;
  const drawn = scenes.filter((s) => s.drawn).length;
  const title = (make.kind === 'video' ? VIDEO_TITLE : TITLE)[make.status];
  // the summary can open with the words of the title
  const summary = make.summary?.startsWith(`${title}. `) ? make.summary.slice(title.length + 2) : make.summary;
  const resting = make.status === 'stopped' || make.status === 'failed';
  return (
    <section data-surface={plain ? undefined : 'panel'} className={`relative text-sm ${plain ? '' : 'm-3 rounded-lg border p-4'}`} aria-live="polite">
      {!plain && make.status === 'running' && <BorderBeam size={70} duration={6} colorFrom="var(--flare)" colorTo="var(--paper)" />}
      <h2 className={`flex items-center gap-2 font-medium ${plain ? '' : 'font-heading text-base tracking-[-0.02em]'}`}>{plain && make.status === 'done' && <IconCircleCheckFilled className="size-4 shrink-0 text-primitive-success" aria-hidden />} {title}</h2>
      {make.status === 'done' ? (
        <p className="mt-1.5 leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground select-text"><Said text={summary} /></p>
      ) : (
        <ol className="mt-3 flex flex-col gap-2.5">
          {make.steps.map((s) => {
            const failed = make.status === 'failed' && make.failedAt === s.id;
            const At = failed ? IconAlertTriangle : s.state === 'done' ? IconCircleCheckFilled : s.state === 'now' ? IconCircleDotted : IconCircle;
            return (
              <li key={s.id} className="flex gap-2.5">
                <At aria-hidden className={`mt-0.5 size-4 shrink-0 ${failed ? 'text-destructive' : s.state === 'done' ? 'text-primitive-success' : s.state === 'now' ? 'animate-spin text-primary motion-reduce:animate-none' : 'text-muted-foreground'}`} />
                <div className="min-w-0">
                  <p className={s.state === 'next' && !failed ? 'text-muted-foreground' : ''}>{s.label}</p>
                  {s.state === 'now' && make.activity && <TextShimmer text={make.activity} className="text-xs" />}
                  {s.id === 'build' && s.state === 'now' && scenes.length > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {drawn} of {scenes.length} scenes drawn
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {make.chrome && <ChromeAsk host={make.chrome} />}
      {make.error && !make.chrome && <p className="mt-3 max-h-40 overflow-auto overscroll-contain text-xs wrap-anywhere whitespace-pre-wrap text-destructive select-text">{make.error}</p>}
      {make.status === 'running' && make.log.length > 1 && (
        <Collapsible className="mt-3">
          <CollapsibleTrigger className="w-fit">
            <span className="text-xs font-normal text-muted-foreground">What it has done</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
          <ol className="space-y-1 border-l pl-3 text-xs text-muted-foreground">
            {make.log.map((l) => (
              <li key={l.at} className="flex gap-3">
                <time className="shrink-0 font-mono tabular-nums">{new Date(l.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
                <span className="wrap-anywhere">{l.text}</span>
              </li>
            ))}
          </ol>
          </CollapsibleContent>
        </Collapsible>
      )}
      {make.status === 'running' && (
        <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => act('make/stop')}>
          <IconPlayerStopFilled /> Stop
        </Button>
        {onFollow && scenes.length > 0 && (
          <Button size="sm" variant="ghost" aria-pressed={follow} onClick={() => onFollow(!follow)}>
            {follow ? <IconEye /> : <IconEyeOff />} {follow ? 'Showing each new scene' : 'Show each new scene'}
          </Button>
        )}
        </div>
      )}
      {resting && (
        <div className="mt-4 flex flex-wrap gap-2">
          {make.chrome ? (
            <Button size="sm" disabled={busy} onClick={() => act('make/continue', { chrome: true })}>
              <IconBrandChrome /> Open in my Chrome
            </Button>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => act('make/continue')}>
              <IconPlayerPlayFilled /> {make.failedAt ? 'Try again' : 'Continue'}
            </Button>
          )}
          {make.failedAt === 'pages' && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('make/continue', { without: true })}>
              Continue without it
            </Button>
          )}
          {make.failedAt === 'reference' && (
            <>
              <FileButton size="sm" variant="secondary" accept="video/*" disabled={busy} onFiles={useClip}>
                <IconUpload /> Choose the video
              </FileButton>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => act('make/continue', { without: true })}>
                Continue without it
              </Button>
            </>
          )}
          {onRestart && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onRestart}>
              <IconRefresh /> Start over
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
