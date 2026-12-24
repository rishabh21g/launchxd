import { IconArrowUp, IconMovie, IconPaperclip, IconPhoto, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Textarea } from '@/components/wensity/text-area';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import { useAttachments, type Files } from './useAttachments';
import type { Menu } from './types';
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
  /** what can be typed after a slash, skills included */
  commands?: Menu['commands'];
};

const MOST = 40;

/** The box a change is typed into. Enter sends; Shift+Enter makes a new line. A chosen piece can go without words. */
export function Composer({ id, placeholder, autoFocus, piece, onDropPiece, onSend, takesDrops = false, onEscape, commands = [] }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const files = useAttachments(6);
  const over = useFileDrop(takesDrops, (f) => void files.add(f));
  const ready = Boolean(text.trim() || piece) && !sending && !files.adding;
  const typed = /^\/([\w:-]*)$/.exec(text)?.[1].toLowerCase();
  const [at, setAt] = useState(0);
  const [shut, setShut] = useState(false);
  const found = typed === undefined || shut ? [] : [...commands.filter((c) => c.name.toLowerCase().startsWith(typed)), ...commands.filter((c) => !c.name.toLowerCase().startsWith(typed) && c.name.toLowerCase().includes(typed))].slice(0, MOST);
  const take = (name: string) => {
    setText(`/${name} `);
    if (id) document.getElementById(id)?.focus();
  };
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
      {found.length > 0 && (
        <ul role="listbox" aria-label="Commands and skills" className="mb-1 max-h-60 overflow-y-auto border-b pb-1 text-sm">
          {found.map((c, i) => (
            <li
              key={c.name}
              role="option"
              aria-selected={i === at}
              ref={i === at ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              className={`cursor-pointer rounded-md px-2 py-1 ${i === at ? 'bg-accent' : ''}`}
              onPointerMove={() => i !== at && setAt(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // the box keeps the focus
                take(c.name);
              }}
            >
              <span className="font-medium">/{c.name}</span> <span className="text-xs text-muted-foreground">{c.hint}</span>
              <span className="block truncate text-xs text-muted-foreground">{c.about}</span>
            </li>
          ))}
        </ul>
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
          onChange={(e) => {
            setText(e.target.value);
            setAt(0);
            setShut(false);
          }}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files];
            if (!pasted.length) return; // words are pasted as usual
            e.preventDefault();
            void files.add(pasted);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (found.length && !e.nativeEvent.isComposing) {
              const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
              const whole = found[at]?.name.toLowerCase() === typed;
              if (step) setAt((at + step + found.length) % found.length);
              else if (e.key === 'Escape') setShut(true);
              else if (found[at] && (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey && !whole))) take(found[at].name);
              if (step || e.key === 'Escape' || e.key === 'Tab' || (e.key === 'Enter' && !whole)) return e.preventDefault();
            }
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
