import { ChatOptions } from './ChatOptions';
import { Composer } from './Composer';
import { Edits } from './Edits';
import { MakeCard } from './MakeCard';
import type { Edit, FilmServer, Make, Selection } from './types';
import type { Files } from './useAttachments';
import type { Stage } from './useStage';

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

/** The conversation about the film, and the box a change is typed into. */
export function Chat({ server, making, follow, onFollow, stage, piece, onDropPiece, onSend, onSeek }: ChatProps) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        {making && <MakeCard make={making} follow={follow} onFollow={onFollow} />}
        {(server.edits.length > 0 || !making) && <Edits edits={server.edits} onSeek={onSeek} footage={server.footage} onAsk={(t) => onSend(t, null)} />}
        {server.make?.status === 'done' && <MakeCard make={server.make} />}
      </div>
      <div className="shrink-0 border-t p-2.5">
        <Composer id="change" piece={piece} onDropPiece={onDropPiece} placeholder={piece ? 'Click where it goes, or say it here' : server.footage ? 'Say a change, like “cut the pauses”' : server.full ? 'Ask, say a change, or type / for skills' : 'Say a change, or “export”'} takesDrops={!stage.selection} commands={server.menu?.commands} onSend={(t, files) => onSend(t, stage.selection, files)} />
        {server.full && server.options && <ChatOptions options={server.options} menu={server.menu ?? null} />}
      </div>
    </div>
  );
}
