import { IconArrowUp, IconMovie, IconPaperclip, IconPhoto, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Textarea } from '@/components/wensity/text-area';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import { useAttachments, type Files } from './useAttachments';
import { useFileDrop } from './useFileDrop';

type Props = {
  id?: string;
  placeholder: string;
  autoFocus?: boolean;
  /** a library piece to use in this change */
  piece: string | null;
  onDropPiece: () => void;
  onSend: (text: string, files: Files) => Promise<boolean>;
  /** files dropped anywhere in the window come to this box */
  takesDrops?: boolean;
  onEscape?: () => void;
};

/** The box a change is typed into. Enter sends; Shift+Enter makes a new line. A chosen piece can go without words. */
export function Composer({ id, placeholder, autoFocus, piece, onDropPiece, onSend, takesDrops = false, onEscape }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const files = useAttachments(6);
  const over = useFileDrop(takesDrops, (f) => void files.add(f));
  const ready = Boolean(text.trim() || piece) && !sending && !files.adding;
  const send = async () => {
    if (!ready) return;
    setSending(true);
    if (await onSend(text.trim(), files.ids())) {
      setText('');
      files.clear();
    }
    setSending(false);
  };
  return (
    <div data-surface="field" className={`rounded-lg border p-1.5 ${over ? 'ring-2 ring-primary' : ''}`}>
      {piece && (
        <span className="mb-1 ml-1 inline-flex items-center gap-1 rounded-md bg-primary/15 py-0.5 pr-0.5 pl-2 text-xs font-medium text-primary">
          {piece}
          <button type="button" aria-label={`Do not use ${piece}`} className="rounded p-0.5 outline-none hover:bg-primary/20 focus-visible:ring-2 focus-visible:ring-ring" onClick={onDropPiece}>
            <IconX className="size-3" />
          </button>
        </span>
      )}
      {(files.images.length > 0 || files.clip || files.adding) && (
        <div className="mb-1 flex flex-wrap gap-1.5 px-1">
          {files.images.map((i) => (
            <Chip key={i.id} icon={IconPhoto} name={i.name} onRemove={() => files.dropImage(i.id)} />
          ))}
          {files.clip && <Chip icon={IconMovie} name={files.clip.name} onRemove={files.dropClip} />}
          {files.adding && <span className="py-1 text-xs text-muted-foreground">Adding</span>}
        </div>
      )}
      <div className="flex items-end gap-1.5">
        <FileButton size="icon" variant="ghost" title="Add pictures or a reference clip" aria-label="Add pictures or a reference clip" accept="image/*,video/*,.mkv" multiple onFiles={(f) => void files.add(f)}>
          <IconPaperclip />
        </FileButton>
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
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files];
            if (!pasted.length) return; // words are pasted as usual
            e.preventDefault();
            void files.add(pasted);
          }}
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
