import { IconCornerLeftUp, IconFocusCentered, IconX } from '@tabler/icons-react';
import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Button } from '@/components/wensity/button';
import { Composer } from './Composer';
import { LAYERS, SelectionIcon } from './icons';
import type { Files } from './useAttachments';
import type { Box, Build, Layer, Make, Selection } from './types';
import type { Layering } from './useLayers';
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
  if (s.of && !s.chain.length) return LAYERS[s.of].label;
  const c = s.chain.find((x) => x.file.startsWith('src/films/')) ?? s.chain[0];
  return c ? `${c.file.split('/').slice(-2).join('/')}:${c.line}` : `${s.filmBox.w} × ${s.filmBox.h}`;
}

const LIGHTER = 'Lay out a large wall or world small and scale it up, and draw only what is on screen at each frame. Keep the look, the timing and the words the same.';
const stuckRequest = (stage: Stage) => `The film's page stopped answering near frame ${stage.frame}, so it cannot be shown. Find what blocks it there, such as an endless loop or far too much drawn in one frame, and fix it. ${LIGHTER}`;
const heavyRequest = (h: NonNullable<Stage['heavy']>) => {
  const where = [h.name, h.file && `${h.file}${h.line ? `:${h.line}` : ''}`].filter(Boolean).join(', ');
  return `The scene at frame ${h.frame}${where ? ` (${where})` : ''} needs about ${Math.round(h.mb)} MB of graphics memory and the browser gives a page about ${Math.round(h.limit)} MB, so parts of the picture stay empty. Make it lighter. ${LIGHTER}`;
};

type ProblemProps = { build: Build; stage: Stage; locked: boolean; onAsk: (request: string) => Promise<boolean> };

/** What is wrong with the film, over its picture. A film that hangs comes first, then one that is broken, then one that is only heavy. */
function Problem({ build, stage, locked, onAsk }: ProblemProps) {
  const [closed, setClosed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { crash, stuck, heavy, shown } = stage;
  const ask = async (request: string) => {
    setAsking(true);
    const sent = await onAsk(request);
    setAsking(false);
    return sent;
  };
  const last = shown ? ' This is the last working picture.' : '';
  if (build.ok && stuck) {
    return (
      <div role="alert" data-surface="overlay" className="absolute inset-x-3 top-3 z-20 rounded-lg border p-3 text-sm">
        <p className="font-medium text-destructive">{stuck === 'loading' ? 'The film did not load.' : 'The film stopped answering.'}{last}</p>
        <p className="mt-1 text-xs text-muted-foreground">Something in it may be too much for the browser. Your work is safe.</p>
        <div className="mt-2.5 flex gap-2">
          <Button size="sm" onClick={stage.reload}>Load it again</Button>
          {/* a request says which film it is about, and that is known only once one has loaded */}
          {stage.film && <Button size="sm" variant="secondary" loading={asking} disabled={locked} onClick={() => ask(stuckRequest(stage))}>Ask for a fix</Button>}
        </div>
      </div>
    );
  }
  if (!build.ok || crash) {
    const lines = build.ok ? [crash!] : build.errors.map((e) => `${e.file ? `${e.file}${e.line ? `:${e.line}` : ''}  ` : ''}${e.text}`);
    return (
      <div role="alert" data-surface="overlay" className="absolute inset-x-3 top-3 z-20 rounded-lg border p-3 text-sm">
        <p className="font-medium text-destructive">{build.ok ? 'The film stopped with an error.' : 'The film does not build.'}{last}</p>
        <pre className="mt-1.5 max-h-28 overflow-auto overscroll-contain font-mono text-xs whitespace-pre-wrap select-text text-muted-foreground">{lines.join('\n')}</pre>
      </div>
    );
  }
  // closed for this scene until the film changes; while it plays, a notice that comes and goes is only in the way
  const about = heavy && `${build.id} ${heavy.file ?? ''}:${heavy.line ?? ''} ${heavy.name ?? ''}`;
  if (!heavy || closed === about || stage.playing) return null;
  return (
    <div role="status" data-surface="overlay" className="absolute inset-x-3 top-3 z-20 flex items-center gap-2 rounded-lg border py-1.5 pr-1.5 pl-3 text-xs">
      <p className="min-w-0 flex-1 text-muted-foreground">This scene is heavy to draw, so parts of it may be missing here.</p>
      <Button size="sm" variant="secondary" loading={asking} disabled={locked} onClick={async () => (await ask(heavyRequest(heavy))) && setClosed(about)}>Make it lighter</Button>
      <Button size="sm" variant="ghost" className="w-8 px-0" title="Close" aria-label="Close" onClick={() => setClosed(about)}>
        <IconX />
      </Button>
    </div>
  );
}

/** The point a zoom goes to, over the picture it goes into. It is saved once, where it is let go. */
function ZoomPoint({ zoom, w, h, locked, onMove }: { zoom: Extract<Layer, { kind: 'zoom' }>; w: number; h: number; locked: boolean; onMove: (to: { x: number; y: number }) => void }) {
  const [drag, setDrag] = useState<{ x: number; y: number; from: { x: number; y: number }; to: { x: number; y: number } | null } | null>(null);
  const kept = { x: zoom.x ?? 0.5, y: zoom.y ?? 0.5 };
  const at = drag?.to ?? kept;
  const part = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
  const move = (e: PointerEvent) => drag && setDrag({ ...drag, to: { x: part(drag.from.x + (e.clientX - drag.x) / w), y: part(drag.from.y + (e.clientY - drag.y) / h) } });
  const drop = () => {
    setDrag(null);
    if (drag?.to && !locked && (drag.to.x !== kept.x || drag.to.y !== kept.y)) onMove(drag.to);
  };
  return (
    <span className="absolute z-10 -translate-1/2" style={{ left: at.x * w, top: at.y * h }}>
      {/* the keyboard has the two sliders in the controls */}
      <Button
        size="sm"
        variant="secondary"
        className={`w-8 touch-none px-0 ${drag ? 'cursor-grabbing' : 'cursor-grab'}`}
        tabIndex={-1}
        disabled={locked}
        aria-label="The point this zoom goes to"
        title="Drag to where the zoom goes"
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag({ x: e.clientX, y: e.clientY, from: kept, to: null });
        }}
        onPointerMove={move}
        onPointerUp={drop}
        onPointerCancel={() => setDrag(null)}
      >
        <IconFocusCentered />
      </Button>
    </span>
  );
}

export function Viewer({ stage, layering, build, making, locked, piece, onDropPiece, onSend }: { stage: Stage; layering: Layering; build: Build; making: Make | null; /** something else is changing the film */ locked: boolean; piece: string | null; onDropPiece: () => void; onSend: (text: string, s: Selection | null, files?: Files) => Promise<boolean> }) {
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
  const { hover, unhover, area } = stage;
  useEffect(unhover, [w, h, unhover]);
  const { picked } = layering;
  const prompt = useRef<HTMLDivElement>(null);
  // each click in the film takes the focus there. The box to type in may be open already, so it is not only focused when it appears
  useEffect(() => prompt.current?.querySelector('textarea')?.focus(), [stage.click]);
  // a layer that was picked beside the film is only shown; what was clicked in it also gets the box to type in
  const beside = stage.selection?.kind === 'layer' ? stage.selection : null;
  const sel = beside ? null : stage.selection;
  // an element is followed by the stage; a drawn area is only numbers, so it is scaled with the picture here
  const k = stage.film ? w / stage.film.width : 1;
  const box = sel && (sel.kind === 'area' ? { x: sel.filmBox.x * k, y: sel.filmBox.y * k, w: sel.filmBox.w * k, h: sel.filmBox.h * k } : sel.box);

  return (
    <div className="min-h-0 min-w-0 flex-1 p-5">
      <div ref={room} className="relative grid size-full place-items-center">
        <div className="relative" style={{ width: w, height: h }}>
          {/* the one that loads is see-through and not hidden: the browser draws no frames for a hidden iframe in another process, and it says it is ready once it has drawn one */}
          {stage.slots.map((s) => (
            <iframe key={s.key} ref={stage.ref(s.key)} title="Film" src={s.src} allow="autoplay" inert={s.key !== stage.shown?.key} className={`absolute inset-0 size-full rounded-sm border-0 ${s.key === stage.shown?.key ? '' : 'pointer-events-none opacity-0'}`} />
          ))}
          {!stage.shown && !stage.crash && !stage.stuck && build.ok && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading the film</p>}
          {making?.blank && <Workboard make={making} board={making.board} />}
          <Problem build={build} stage={stage} locked={locked} onAsk={(t) => onSend(t, null)} />
          {hover && !stage.playing && !area && <Brackets box={hover.box} label={hover.name} />}
          {area && <div className="pointer-events-none absolute border border-dashed border-primary bg-primary/10" style={{ left: area.x, top: area.y, width: area.w, height: area.h }} />}
          {beside && beside.box.w > 0 && !stage.playing && <Brackets box={beside.box} strong />}
          {picked?.kind === 'zoom' && !stage.playing && stage.shown && (
            <ZoomPoint key={picked.id} zoom={picked} w={w} h={h} locked={Boolean(layering.locked)} onMove={(values) => layering.change({ do: 'set', id: picked.id, values })} />
          )}
          {sel && box && (
            <>
              <Brackets box={box} strong />
              <div ref={prompt} data-surface="overlay" className="absolute z-10 rounded-xl border p-2" style={{ width: PROMPT_W, ...placeFor(box, w, h) }}>
                <BorderBeam size={70} duration={7} colorFrom="var(--flare)" colorTo="var(--paper)" />
                <div className="flex h-8 items-center gap-2 pb-1.5 pl-1.5 text-xs">
                  <SelectionIcon selection={sel} className="size-4 shrink-0 text-primary" />
                  <span className="truncate font-medium">{sel.name}</span>
                  <span className="truncate font-mono text-muted-foreground">{sourceLabel(sel)}</span>
                  <span className="ml-auto flex">
                    {sel.kind === 'element' && !sel.layer && (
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
