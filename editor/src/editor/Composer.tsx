import { IconArrowUp, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Textarea } from '@/components/wensity/text-area';

type Props = {
  id?: string;
  placeholder: string;
  autoFocus?: boolean;
  /** a library piece to use in this change */
  piece: string | null;
  onDropPiece: () => void;
  onSend: (text: string) => Promise<boolean>;
  onEscape?: () => void;
};

/** The box a change is typed into. Enter sends; Shift+Enter makes a new line. A chosen piece can go without words. */
export function Composer({ id, placeholder, autoFocus, piece, onDropPiece, onSend, onEscape }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const ready = Boolean(text.trim() || piece) && !sending;
  const send = async () => {
    if (!ready) return;
    setSending(true);
    if (await onSend(text.trim())) setText('');
    setSending(false);
  };
  return (
    <div data-surface="field" className="rounded-lg border p-1.5">
      {piece && (
        <span className="mb-1 ml-1 inline-flex items-center gap-1 rounded-md bg-primary/15 py-0.5 pr-0.5 pl-2 text-xs font-medium text-primary">
          {piece}
          <button type="button" aria-label={`Do not use ${piece}`} className="rounded p-0.5 outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring" onClick={onDropPiece}>
            <IconX className="size-3" />
          </button>
        </span>
      )}
      <div className="flex items-end gap-1.5">
        <Textarea
          id={id}
          autoFocus={autoFocus}
          variant="ghost"
          autoResize
          minRows={1}
          maxRows={6}
          value={text}
          placeholder={placeholder}
          aria-label={placeholder}
          textareaClassName="px-2 py-1.5 focus:ring-0 focus:ring-offset-0 border-0 hover:bg-transparent"
          style={{ minHeight: 36 }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.currentTarget.blur();
              onEscape?.();
            }
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button size="icon" aria-label="Send" disabled={!ready} onClick={send}>
          <IconArrowUp />
        </Button>
      </div>
    </div>
  );
}
