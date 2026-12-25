import { IconCornerLeftUp, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Button } from '@/components/wensity/button';
import { Composer } from './Composer';
import { SelectionIcon } from './icons';
import type { Files } from './useAttachments';
import type { Box, Build, Make, Selection } from './types';
import { Workboard } from './Workboard';
import type { Stage } from './useStage';

const PROMPT_W = 380;
const PROMPT_H = 124;
const GAP = 14;

/** The mark's four brackets, drawn round something in the film. */
function Brackets({ box, strong, label }: { box: Box; strong?: boolean; label?: string | null }) {
  const pad = 5;
  const arm = Math.max(7, Math.min(20, Math.min(box.w, box.h) / 3));
  const color = strong ? 'border-primary' : 'border-primary/60';
  const corner = `absolute ${color} drop-shadow-[0_0_1px_var(--ink)]`;
  const size = { width: arm, height: arm };
  return (
    <div className="pointer-events-none absolute" style={{ left: box.x - pad, top: box.y - pad, width: box.w + pad * 2, height: box.h + pad * 2 }}>
      <i className={`${corner} top-0 left-0 rounded-tl-sm border-t-3 border-l-3`} style={size} />
      <i className={`${corner} top-0 right-0 rounded-tr-sm border-t-3 border-r-3`} style={size} />
      <i className={`${corner} bottom-0 left-0 rounded-bl-sm border-b-3 border-l-3`} style={size} />
      <i className={`${corner} right-0 bottom-0 rounded-br-sm border-r-3 border-b-3`} style={size} />
      {label && !strong && <span className="absolute -top-7 left-0 max-w-60 truncate rounded-md bg-popover px-1.5 py-0.5 text-xs whitespace-nowrap">{label}</span>}
    </div>
  );
}

/** Under the selection when it fits, else above it, else inside the picture's foot. */
function placeFor(box: Box, w: number, h: number) {
  const left = Math.max(8, Math.min(w - PROMPT_W - 8, box.x + box.w / 2 - PROMPT_W / 2));
  const below = box.y + box.h + GAP;
  if (below + PROMPT_H < h) return { left, top: below };
  if (box.y - GAP - PROMPT_H > 0) return { left, top: box.y - GAP - PROMPT_H };
  return { left, top: h - PROMPT_H - 8 };
}

function sourceLabel(s: Selection) {
  const c = s.chain.find((x) => x.file.startsWith('src/films/')) ?? s.chain[0];
  return c ? `${c.file.split('/').slice(-2).join('/')}:${c.line}` : `${s.filmBox.w} × ${s.filmBox.h}`;
}

function Problem({ build, crash }: { build: Build; crash: string | null }) {
  if (build.ok && !crash) return null;
  const lines = build.ok ? [crash!] : build.errors.map((e) => `${e.file ? `${e.file}${e.line ? `:${e.line}` : ''}  ` : ''}${e.text}`);
  return (
    <div role="alert" data-surface="overlay" className="absolute inset-x-3 top-3 z-20 rounded-lg border p-3 text-sm">
      <p className="font-medium text-destructive">{build.ok ? 'The film stopped with an error.' : 'The film does not build.'} This is the last working picture.</p>
      <pre className="mt-1.5 max-h-28 overflow-auto overscroll-contain font-mono text-xs whitespace-pre-wrap select-text text-muted-foreground">{lines.join('\n')}</pre>
    </div>
  );
}

export function Viewer({ stage, build, making, piece, onDropPiece, onSend }: { stage: Stage; build: Build; making: Make | null; piece: string | null; onDropPiece: () => void; onSend: (text: string, s: Selection, files: Files) => Promise<boolean> }) {
  const room = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSpace({ w: e.contentRect.width, h: e.contentRect.height }));
    o.observe(room.current!);
    return () => o.disconnect();
  }, []);
  const ratio = stage.film ? stage.film.width / stage.film.height : 16 / 9;
  const w = Math.floor(Math.min(space.w, space.h * ratio));
  const h = Math.floor(w / ratio);
  const { selection: sel, hover, area } = stage;
  // an element is followed by the stage; a drawn area is only numbers, so it is scaled with the picture here
  const k = stage.film ? w / stage.film.width : 1;
  const box = sel && (sel.kind === 'area' ? { x: sel.filmBox.x * k, y: sel.filmBox.y * k, w: sel.filmBox.w * k, h: sel.filmBox.h * k } : sel.box);

  return (
    <div className="min-h-0 min-w-0 flex-1 p-5">
      <div ref={room} className="relative grid size-full place-items-center">
        <div className="relative" style={{ width: w, height: h }}>
          {stage.slots.map((s) => (
            <iframe key={s.key} ref={stage.ref(s.key)} title="Film" src={s.src} allow="autoplay" className="absolute inset-0 size-full rounded-sm border-0" style={{ visibility: s.key === stage.shown?.key ? 'visible' : 'hidden' }} />
          ))}
          {!stage.shown && !stage.crash && build.ok && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading the film</p>}
          {making?.blank && <Workboard make={making} board={making.board} />}
          <Problem build={build} crash={stage.crash} />
          {hover && !stage.playing && !area && <Brackets box={hover.box} label={hover.name} />}
          {area && <div className="pointer-events-none absolute border border-dashed border-primary bg-primary/10" style={{ left: area.x, top: area.y, width: area.w, height: area.h }} />}
          {sel && box && (
            <>
              <Brackets box={box} strong />
              <div data-surface="overlay" className="absolute z-10 rounded-xl border p-2" style={{ width: PROMPT_W, ...placeFor(box, w, h) }}>
                <BorderBeam size={70} duration={7} colorFrom="var(--flare)" colorTo="var(--paper)" />
                <div className="flex h-8 items-center gap-2 pb-1.5 pl-1.5 text-xs">
                  <SelectionIcon selection={sel} className="size-4 shrink-0 text-primary" />
                  <span className="truncate font-medium">{sel.name}</span>
                  <span className="truncate font-mono text-muted-foreground">{sourceLabel(sel)}</span>
                  <span className="ml-auto flex">
                    {sel.kind === 'element' && (
                      <Button variant="ghost" size="sm" className="w-8 px-0" title="Select what holds this" aria-label="Select what holds this" onClick={stage.parent}>
                        <IconCornerLeftUp />
                      </Button>
                    )}
                    <Button variant="ghost" size="sm" className="w-8 px-0" title="Clear selection" aria-label="Clear selection" onClick={stage.clear}>
                      <IconX />
                    </Button>
                  </span>
                </div>
                <Composer autoFocus takesDrops piece={piece} onDropPiece={onDropPiece} placeholder="What should change?" onEscape={stage.clear} onSend={(t, files) => onSend(t, sel, files)} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
