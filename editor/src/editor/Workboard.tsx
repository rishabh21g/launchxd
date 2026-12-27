import { IconFileText, IconMusic, IconPhoto } from '@tabler/icons-react';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import type { Board, Make } from './types';

export const workUrl = (f: { file: string; at: number }) => `/work/${f.file.split('/').map(encodeURIComponent).join('/')}?v=${f.at}`;

/** Markdown read as plain lines: the notes are for the agents, and people only want to follow along. */
export const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.replace(/^[#>\-*\s|]+|[|\s]+$/g, '').replace(/\*\*|`/g, '').replace(/\s*\|\s*/g, '  ·  '))
    .filter((l) => l && !/^[-:\s·]+$/.test(l));

/** The work itself, before there is a film to look at. */
export function Workboard({ make, board }: { make: Make; board: Board }) {
  const [lead, ...rest] = board.pictures;
  const note = board.notes[0];
  const empty = !lead && !note && !board.music;
  return (
    <div className="absolute inset-0 z-10 flex flex-col gap-3 overflow-hidden rounded-sm bg-stage p-5">
      <div className="flex shrink-0 items-center gap-3">
        <img src="/mark.svg" alt="" className="size-6" />
        <TextShimmer text={make.activity ?? 'Getting started'} className="font-heading text-lg font-medium tracking-[-0.02em]" />
      </div>
      {empty ? (
        <p className="grid flex-1 place-items-center text-sm text-muted-foreground">{make.kind === 'video' ? 'Your video appears here once it is read' : 'Your film appears here as it is made'}</p>
      ) : (
        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[3fr_2fr]">
          <div className="flex min-h-0 flex-col gap-3">
            {lead && (
              <figure key={lead.file + lead.at} data-surface="panel" className="flex min-h-0 flex-1 animate-in flex-col overflow-hidden rounded-lg border duration-500 fade-in-0 zoom-in-98 motion-reduce:animate-none">
                <img src={workUrl(lead)} alt={lead.label} className="min-h-0 flex-1 object-contain" />
                <figcaption className="flex items-center gap-1.5 border-t px-3 py-2 text-xs text-muted-foreground">
                  <IconPhoto className="size-3.5" aria-hidden /> {lead.label}
                </figcaption>
              </figure>
            )}
            {rest.length > 0 && (
              <ul className="flex h-20 shrink-0 gap-2">
                {rest.slice(0, 5).map((p) => (
                  <li key={p.file + p.at} data-surface="panel" className="min-w-0 flex-1 overflow-hidden rounded-lg border">
                    <img src={workUrl(p)} alt={p.label} title={p.label} className="size-full object-cover" />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex min-h-0 flex-col gap-3">
            {note && (
              <section data-surface="panel" className="flex min-h-0 flex-1 flex-col rounded-lg border">
                <h2 className="flex items-center gap-1.5 border-b px-3 py-2 text-xs text-muted-foreground">
                  <IconFileText className="size-3.5" aria-hidden /> {note.label}
                </h2>
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 text-sm leading-6 select-text">
                  {lines(note.text).map((l, i) => (
                    <p key={i} className={i ? 'text-muted-foreground' : 'font-medium'}>
                      {l}
                    </p>
                  ))}
                </div>
              </section>
            )}
            {board.music && (
              <section data-surface="panel" className="shrink-0 rounded-lg border p-3">
                <h2 className="flex items-center gap-1.5 pb-2 text-xs text-muted-foreground">
                  <IconMusic className="size-3.5" aria-hidden /> Music it picked
                </h2>
                <audio key={board.music.at} controls preload="none" src={workUrl(board.music)} className="h-8 w-full" />
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
