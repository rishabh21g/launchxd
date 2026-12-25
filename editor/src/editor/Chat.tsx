import { IconArrowDown } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { About } from './About';
import { ChatOptions } from './ChatOptions';
import { Composer } from './Composer';
import { Edits, NoEdits } from './Edits';
import { MakeCard } from './MakeCard';
import type { Edit, FilmServer, Make, Selection } from './types';
import type { Files } from './useAttachments';
import { useFollow } from './useFollow';
import type { Stage } from './useStage';
import { Waiting } from './Waiting';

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
        <About stage={stage} />
        <Composer
          id="change"
          tall
          controls={full && options && <ChatOptions options={options} menu={menu ?? null} />}
          piece={piece}
          onDropPiece={onDropPiece}
          placeholder={piece ? 'Click where it goes, or say it' : full ? 'Say a change, or / for skills' : 'Say a change, or “export”'}
          takesDrops={!stage.selection || stage.selection.kind === 'layer'}
          commands={menu?.commands}
          onSend={(t, files) => send(t, stage.selection, files)}
        />
      </div>
    </div>
  );
}
