import { IconArrowUp, IconCube, IconMovie, IconPaperclip, IconPhoto, IconPlayerStopFilled } from '@tabler/icons-react';
import { type ReactNode, useId, useRef, useState } from 'react';
import { Badge } from '@/components/wensity/badge';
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
  /** Shift+Tab, as in a terminal: the next mode */
  onMode?: () => void;
  /** something is running: an empty box can stop it */
  onStop?: () => void;
  /** what was sent before, oldest first: the up arrow brings it back into an empty box */
  sent?: string[];
  /** what can be typed after a slash, skills included */
  commands?: Menu['commands'];
  /** the words get a line of their own, with everything else in a row under them */
  tall?: boolean;
  /** choices shown in that row */
  controls?: ReactNode;
};

const MOST = 40;

/** The box a change is typed into. Enter sends; Shift+Enter makes a new line. A chosen piece can go without words. */
export function Composer({ id, placeholder, autoFocus, piece, onDropPiece, onSend, takesDrops = false, onEscape, onMode, onStop, sent = [], commands = [], tall = false, controls }: Props) {
  const list = useId();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const files = useAttachments(6);
  const over = useFileDrop(takesDrops, (f) => void files.add(f), () => (id ? (document.getElementById(id) as HTMLTextAreaElement | null) : null));
  const ready = Boolean(text.trim() || piece) && !sending && !files.adding;
  const typed = /^\/([\w:-]*)$/.exec(text)?.[1].toLowerCase();
  const [at, setAt] = useState(0);
  const [shut, setShut] = useState(false);
  const sentAt = useRef(0); // Stop takes the place of Send: the second click of a double click is not meant for it
  const [back, setBack] = useState(0); // how many messages back the up arrow has gone
  const found = typed === undefined || shut ? [] : [...commands.filter((c) => c.name.toLowerCase().startsWith(typed)), ...commands.filter((c) => !c.name.toLowerCase().startsWith(typed) && c.name.toLowerCase().includes(typed))].slice(0, MOST);
  const take = (name: string) => {
    setText(`/${name} `);
    if (id) document.getElementById(id)?.focus();
  };
  const send = async () => {
    if (!ready) return;
    setSending(true);
    if (await onSend(text.trim(), files.ids())) {
      sentAt.current = Date.now();
      setText('');
      setBack(0);
      files.clear();
    }
    setSending(false);
  };
  return (
    <div data-surface="field" className={`@container rounded-lg border p-1.5 ${over ? 'ring-2 ring-primary' : 'has-[textarea:focus-visible]:ring-1 has-[textarea:focus-visible]:ring-ring'}`}>
      {piece && (
        <Badge variant="brand" size="sm" radius="sm" className="mb-1 ml-1" onRemove={onDropPiece} removeLabel={`Do not use ${piece}`}>
          {piece}
        </Badge>
      )}
      {(files.images.length > 0 || files.models.length > 0 || files.clip || files.adding) && (
        <div className="mb-1 flex flex-wrap gap-1.5 px-1">
          {files.images.map((i) => (
            <Chip key={i.id} icon={IconPhoto} name={i.name} onRemove={() => files.dropImage(i.id)} />
          ))}
          {files.models.map((m) => (
            <Chip key={m.id} icon={IconCube} name={m.name} onRemove={() => files.dropModel(m.id)} />
          ))}
          {files.clip && <Chip icon={IconMovie} name={files.clip.name} onRemove={files.dropClip} />}
          {files.adding && <span className="py-1 text-xs text-muted-foreground">Adding…</span>}
        </div>
      )}
      {found.length > 0 && (
        <ul id={list} role="listbox" aria-label="Commands and skills" className="mb-1 max-h-60 overflow-y-auto overscroll-contain border-b pb-1 text-sm">
          {found.map((c, i) => (
            <li
              key={c.name}
              id={`${list}-${i}`}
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
      <div className={`flex items-end gap-1 ${tall ? 'flex-wrap' : ''}`}>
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
          autoComplete="off"
          aria-controls={found.length ? list : undefined}
          aria-activedescendant={found.length ? `${list}-${at}` : undefined}
          containerClassName={tall ? undefined : 'min-w-0 flex-1'}
          textareaClassName="px-2 py-1 focus:ring-0 focus:ring-offset-0 border-0 hover:bg-transparent"
          style={{ minHeight: 32 }}
          onChange={(e) => {
            setText(e.target.value);
            setBack(0);
            setAt(0);
            setShut(false);
          }}
          onPaste={(e) => {
            const pasted = [...e.clipboardData.files];
            const words = e.clipboardData.getData('text/plain').trim();
            if (!pasted.length || (words && !pasted.some((f) => f.name === words))) return; // words are pasted as usual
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
            if (e.key === 'Tab' && e.shiftKey && onMode) {
              e.preventDefault();
              return onMode();
            }
            const { selectionStart: from, selectionEnd: till } = e.currentTarget;
            const plain = !e.shiftKey && !e.altKey && !e.metaKey && !e.ctrlKey && !e.nativeEvent.isComposing && from === till && (from === 0 || from === text.length);
            const to = back + ((plain && { ArrowUp: 1, ArrowDown: -1 }[e.key]) || 0);
            // only while the box is empty, or holds what the arrow brought with the cursor at an end of it
            if (to !== back && to >= 0 && to <= sent.length && text === (back ? sent[sent.length - back] : '')) {
              e.preventDefault();
              setBack(to);
              setShut(true);
              return setText(to ? sent[sent.length - to] : '');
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
        <FileButton size="sm" variant="ghost" className="w-8 px-0" title="Add pictures, a 3D model or a reference clip" aria-label="Add pictures, a 3D model or a reference clip" accept="image/*,video/*,.mkv,.glb" multiple onFiles={(f) => void files.add(f)}>
          <IconPaperclip />
        </FileButton>
        {tall && <div className="flex min-w-0 flex-1 items-center gap-1.5">{controls}</div>}
        {onStop && !text.trim() && !piece ? (
          <Button size="sm" className="w-8 px-0" aria-label="Stop" title="Stop what is running" onClick={() => Date.now() - sentAt.current > 600 && onStop()}>
            <IconPlayerStopFilled />
          </Button>
        ) : (
          <Button size="sm" className="w-8 px-0" aria-label="Send" disabled={!ready} onClick={send}>
            <IconArrowUp />
          </Button>
        )}
      </div>
    </div>
  );
}
