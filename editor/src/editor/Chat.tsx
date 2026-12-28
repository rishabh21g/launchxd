import { IconArrowDown } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { About } from './About';
import { post } from './api';
import { ChatOptions, nextMode } from './ChatOptions';
import { Composer } from './Composer';
import { Edits, NoEdits } from './Edits';
import { MakeCard } from './MakeCard';
import type { Edit, FilmServer, Make, Selection } from './types';
import type { Files } from './useAttachments';
import { useFollow } from './useFollow';
import type { Stage } from './useStage';
import { Waiting } from './Waiting';

const FULL_EDIT = { name: 'full-edit', about: 'Edits your whole video: cut, captions, titles, zooms, music and sound', hint: 'what you want, a reference link' };
const PLAN = { name: 'plan', about: 'Shows you a plan before anything is changed', hint: 'what should change' };
/** What the editor can always do goes first, then what the agent's own terminal has. */
const commandsOf = ({ footage, full, skills, menu }: FilmServer) => {
  const own = [...(footage ? [FULL_EDIT] : []), ...(full ? [PLAN] : []), ...skills.filter((s) => s.installed).map((s) => ({ name: s.name, about: s.about, hint: '' }))];
  return [...own, ...(menu?.commands ?? []).filter((c) => !own.some((o) => o.name === c.name))];
};

export type ChatProps = {
  server: FilmServer;
  /** the film while it is being made, or null */
  making: Make | null;
  follow: boolean;
  onFollow: (on: boolean) => void;
  stage: Stage;
  /** a library piece to use in the next change */
  piece: string | null;
  onDropPiece: () => void;
  onSend: (request: string, selection: Selection | null, files?: Files) => Promise<boolean>;
  onSeek: (e: Edit) => void;
};

/** The conversation about the film, oldest first, and the box a change is typed into. */
export function Chat({ server, making, follow, onFollow, stage, piece, onDropPiece, onSend, onSeek }: ChatProps) {
  const { scroller, content, away, onScroll, toNewest } = useFollow();
  const { edits, footage, full, options, menu } = server;
  const live = edits.find((e) => e.status === 'working' || e.status === 'checking');
  const send = async (request: string, selection: Selection | null, files?: Files) => {
    const sent = await onSend(request, selection, files);
    // who sends something wants to see it, also when they were reading further up
    if (sent) toNewest();
    return sent;
  };
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <div ref={scroller} onScroll={onScroll} className="h-full overflow-x-hidden overflow-y-auto overscroll-contain">
          <div ref={content} role="log" aria-label="Conversation" className="flex min-h-full flex-col justify-end gap-6 p-4">
            {server.make?.status === 'done' && <MakeCard make={server.make} plain />}
            {edits.length > 0 && <Edits edits={edits} onSeek={onSeek} />}
            {!edits.length && !making && <NoEdits footage={footage} onAsk={(t) => send(t, null)} />}
            {making && <MakeCard make={making} follow={follow} onFollow={onFollow} plain />}
          </div>
        </div>
        {away && (
          <div className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center">
            <Button size="sm" variant="secondary" className="pointer-events-auto" onClick={toNewest}>
              <IconArrowDown aria-hidden /> Newest
            </Button>
          </div>
        )}
      </div>
      <div className="shrink-0 px-3 pt-2 pb-3">
        <Waiting count={server.held?.count ?? 0} />
        {live?.unasked && ['manual', 'plan'].includes(options?.mode ?? '') && <p className="mb-1.5 text-xs text-muted-foreground">This full edit goes on without asking. The mode counts from your next message.</p>}
        <About stage={stage} />
        <Composer
          id="change"
          tall
          controls={full && options && <ChatOptions options={options} menu={menu ?? null} />}
          piece={piece}
          onDropPiece={onDropPiece}
          placeholder={piece ? 'Click where it goes, or say it' : full ? 'Say a change, or / for skills' : 'Say a change, or / for agents'}
          takesDrops={!stage.selection || stage.selection.kind === 'layer'}
          commands={commandsOf(server)}
          sent={edits.map((e) => e.typed ?? e.request)}
          onMode={full && options ? () => void post('agent/options', { mode: nextMode(options.mode) }) : undefined}
          onStop={live && (() => void post('edits/stop', { id: live.id }))}
          onSend={(t, files) => send(t, stage.selection, files)}
        />
      </div>
    </div>
  );
}
