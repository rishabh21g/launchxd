import { IconPointer, IconScissors, IconSparkles } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { EmptyState } from '@/components/wensity/empty-state';
import { Answer } from './Answer';
import { Request } from './Request';
import type { Edit } from './types';

const DECIDED = ['kept', 'undone', 'answered'];

/** Every change that was asked for and what came of it, oldest first. */
export const Edits = ({ edits, onSeek }: { edits: Edit[]; onSeek: (e: Edit) => void }) => (
  <ul className="flex flex-col gap-6 text-sm">
    {edits.map((e, i) => {
      // the newest one stays bright: its answer has only just been given
      const quiet = DECIDED.includes(e.status) && i < edits.length - 1;
      return (
        <li key={e.id} className="flex flex-col gap-2.5">
          <Request edit={e} quiet={quiet} onSeek={onSeek} />
          <Answer edit={e} quiet={quiet} />
        </li>
      );
    })}
  </ul>
);

const VIDEO_IDEAS = ['Cut the pauses', 'Add captions', 'Make it shorter'];

/** Before the first change. `footage` is when the open film is the person's own video. */
export function NoEdits({ footage, onAsk }: { footage?: boolean; onAsk: (request: string) => Promise<boolean> }) {
  const [asking, setAsking] = useState(false);
  const ask = async (request: string) => {
    setAsking(true);
    await onAsk(request);
    setAsking(false);
  };
  const At = footage ? IconScissors : IconPointer;
  return (
    <EmptyState
      className="my-auto"
      icon={<At className="size-6 text-muted-foreground" aria-hidden />}
      title={footage ? 'What should change?' : 'Click anything in the film to change it'}
      action={
        footage && (
          <>
            <Button size="sm" title="Cuts it, then adds captions, titles, zooms, music and sound" disabled={asking} onClick={() => ask('/full-edit')}>
              <IconSparkles /> Edit it all for me
            </Button>
            {VIDEO_IDEAS.map((i) => (
              <Button key={i} size="sm" variant="outline" disabled={asking} onClick={() => ask(i)}>
                {i}
              </Button>
            ))}
          </>
        )
      }
    />
  );
}
