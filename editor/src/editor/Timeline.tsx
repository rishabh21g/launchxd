import { IconArrowBackUp, IconArrowForwardUp, IconArrowsHorizontal, IconChevronDown, IconChevronUp, IconCut, IconEye, IconEyeOff, IconTrash, IconZoomIn, IconZoomOut } from '@tabler/icons-react';
import { memo, type PointerEvent, type RefObject, useCallback, useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { placeCut, type Segment } from '../../../skills/launchxd/kit/src/kit/footage-time';
import { Button } from '@/components/wensity/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/wensity/tooltip';
import { move, trim } from './cut-ops';
import { clipsHeight, nudgeLayer, packRows, places, type Rows, rowsIn } from './layer-ops';
import { type Draft, EDGE, LayerRows, NARROWEST, type Renaming, SNAP, useEscape } from './LayerRows';
import { draw, type Drawn, type Ink, RULER, type Shift, type View } from './timeline-draw';
import type { Strip } from './types';
import type { Cutting } from './useCut';
import type { Layering } from './useLayers';
import type { Stage } from './useStage';

const MOST = 400; // px a second
const FOOT = 6; // px under the lane
const PAUSE = 400; // ms after the last nudge that make them one change
const PAGE = 0.1; // of the window that is kept when the view follows the playhead

const long = (seconds: number) => {
  const s = Math.round(seconds);
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};

/** The colours of globals.css, as a canvas can use them. */
function readInk(at: HTMLElement): Ink {
  const probe = at.appendChild(document.createElement('i'));
  const of = (css: string) => {
    probe.style.color = css;
    return getComputedStyle(probe).color;
  };
  const ink: Ink = { line: of('var(--border-strong)'), faint: of('var(--border)'), text: of('var(--muted-foreground)'), clip: of('var(--secondary)'), wave: of('var(--primitive-text-secondary)'), accent: of('var(--primary)'), mark: of('color-mix(in srgb, var(--primary) 28%, transparent)') };
  probe.remove();
  return ink;
}

/** The pictures and the loudness, once they are made. */
function useStrip(strip: Strip | null) {
  const [got, setGot] = useState<{ sheets: (HTMLImageElement | null)[]; wave: Uint8Array | null }>({ sheets: [], wave: null });
  const id = strip?.clip;
  useEffect(() => {
    setGot({ sheets: [], wave: null });
    if (!strip) return;
    let gone = false;
    const v = `?v=${encodeURIComponent(strip.clip)}`;
    strip.files.forEach((f, i) => {
      const img = new Image();
      img.onload = () => !gone && setGot((g) => ({ ...g, sheets: Object.assign([...g.sheets], { [i]: img }) }));
      img.src = `/work/footage/${f}${v}`;
    });
    if (strip.sound) void fetch(`/work/footage/wave.bin${v}`).then(async (r) => r.ok && new Uint8Array(await r.arrayBuffer())).then((wave) => !gone && wave && setGot((g) => ({ ...g, wave })), () => {});
    return () => void (gone = true);
  }, [id]);
  return got;
}

const Canvas = memo(function Canvas({ view, ink, ...d }: Drawn & { view: View; ink: Ink | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const g = el?.getContext('2d');
    if (!el || !g || !ink || !view.width || !view.height) return;
    const k = devicePixelRatio || 1;
    const [w, h] = [Math.round(view.width * k), Math.round(view.height * k)];
    if (el.width !== w || el.height !== h) [el.width, el.height] = [w, h];
    g.setTransform(k, 0, 0, k, 0, 0);
    draw(g, view, d, ink);
  });
  return <canvas ref={ref} className="pointer-events-none sticky left-0 block" style={{ width: view.width, height: view.height }} aria-hidden />;
});

type Drag = { kind: 'scrub' | 'click' | 'from' | 'to' | 'move'; i: number; x: number; /** the cut it began on */ on: Segment[]; cut: Segment[]; gap: number | null; label: string; /** where the playhead was: it follows the edge, which must not stick to it */ head: number };
/** What the editor's keys do here. */
export type Zoom = {
  by: (k: number) => void;
  fit: () => void;
  /** opens the picked layer's name */
  rename: () => void;
  /** moves the picked layer by frames; nudges that follow each other are one step to undo */
  nudge: (frames: number) => void;
  /** saves a nudge now, before anything else is done */
  settle: () => void;
};

/** The person's video as it plays: click to go there, pull an edge to trim, drag a clip to move it. */
export function Timeline({ cutting, layering, stage, zoom, open, onOpen }: { cutting: Cutting; layering: Layering; stage: Stage; zoom: RefObject<Zoom | null>; open: boolean; onOpen: (open: boolean) => void }) {
  const { segments, fps, seconds, total, part, range, marks, said, strip, locked } = cutting;
  const box = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [left, setLeft] = useState(0);
  const [scale, setScale] = useState<number | null>(null); // px a second; null shows it all
  const [dragged, setDrag] = useState<Drag | null>(null);
  // an agent can change the cut under it: what was held is then another part, or none
  const drag = dragged && (dragged.kind === 'scrub' || dragged.on === segments) ? dragged : null;
  const [ink, setInk] = useState<Ink | null>(null);
  const [cursor, setCursor] = useState('default');
  const { sheets, wave } = useStrip(strip);
  const { list, picked } = layering;
  const [draft, setDraft] = useState<Draft | null>(null);
  const names = useRef<Renaming>(null);
  const live = useRef(stage);
  live.current = stage;

  const lasts = total / fps;
  const fit = width && lasts ? (width - 24) / lasts : 1;
  const pps = Math.max(Math.min(fit, MOST), Math.min(MOST, scale ?? 0));
  const placed = useMemo(() => placeCut(segments, fps), [segments, fps]);
  const wide = lasts * pps + 24;

  // ---------------------------------------------------------------- layers
  const found = useMemo(() => (layering.ready ? list.map((layer) => ({ layer, spans: places(segments, layer, fps) })) : []), [layering.ready, list, segments, fps]);
  const cutOut = found.filter((f) => !f.spans.length).map((f) => f.layer);
  const packed = useRef<Rows>(new Map());
  const least = Math.ceil((NARROWEST / pps) * fps); // frames the narrowest block covers
  // rows are given out for what is saved: while something is dragged, nothing changes its row
  const rows = useMemo(() => (packed.current = packRows(found.map(({ layer, spans }) => ({ id: layer.id, spans: spans.map((s) => ({ start: s.start, end: Math.max(s.end, s.start + least) })) })), packed.current)), [found, least]);
  const clips = clipsHeight(height, rowsIn(rows));
  const view = useMemo(() => ({ width, height: clips, left, pps }), [width, clips, left, pps]);

  const held = useRef<Draft | null>(null); // two keys can come before the page is drawn again
  const timer = useRef(0);
  const put = useCallback((next: Draft | null) => {
    held.current = next;
    setDraft(next);
  }, []);
  const settle = useEffectEvent(() => {
    clearTimeout(timer.current);
    const d = held.current;
    if (!d) return;
    put(null);
    const was = list.find((l) => l.id === d.id);
    if (was && (was.from !== d.from || was.to !== d.to)) layering.change({ do: 'set', id: d.id, values: { from: d.from, to: d.to } });
  });
  const nudge = useEffectEvent((frames: number) => {
    if (!picked || !segments.length || held.current?.label) return;
    if (layering.locked) return void toast(layering.locked);
    if (held.current && held.current.id !== picked.id) settle();
    put({ id: picked.id, ...nudgeLayer(held.current ?? picked, segments, frames, { fps, seconds }) });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => settle(), PAUSE);
  });
  const save = useCallback(() => settle(), []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setInk(readInk(el));
    const eye = new ResizeObserver(() => setSize({ width: el.clientWidth, height: Math.max(0, el.clientHeight - FOOT) }));
    eye.observe(el); // what is inside its scrollbars
    return () => eye.disconnect();
  }, [open]);

  /** Zooms with one point staying where it is: the pointer, or the playhead when it can be seen. */
  const zoomBy = useEffectEvent((k: number, at?: number) => {
    const el = box.current;
    if (!el) return;
    const head = (stage.frame / fps) * pps - el.scrollLeft;
    const x = at ?? (head >= 0 && head <= width ? head : width / 2);
    const next = Math.max(fit, Math.min(MOST, pps * k));
    const second = (el.scrollLeft + x) / pps;
    setScale(next <= fit * 1.001 ? null : next);
    aim.current = second * next - x;
  });
  const aim = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (aim.current === null || !box.current) return;
    box.current.scrollLeft = aim.current;
    setLeft(box.current.scrollLeft);
    aim.current = null;
  }, [pps]);
  useImperativeHandle(zoom, () => ({ by: (k) => zoomBy(k), fit: () => setScale(null), rename: () => names.current?.rename(), nudge: (n) => nudge(n), settle: () => void (!held.current?.label && settle()) }), []); // a key does not end a drag

  // a wheel turns sideways here, but over rows that do not all fit it goes through them; with ⌘ or Ctrl, or a pinch, it zooms. React's own wheel listener could not stop the page's zoom
  const overRows = useEffectEvent((y: number) => rows.size > 0 && y - box.current!.getBoundingClientRect().top >= clips);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const by = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-Math.sign(by) * Math.min(Math.abs(by), 30) / 100), e.clientX - el.getBoundingClientRect().left);
      else if (overRows(e.clientY) && el.scrollHeight > el.clientHeight && Math.abs(by) > Math.abs(e.deltaX)) el.scrollTop += by;
      else el.scrollLeft += Math.abs(e.deltaX) > Math.abs(by) ? e.deltaX : by;
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [open]);

  // the view follows the playhead a page at a time, and leaves it alone while something is dragged
  useEffect(() => {
    const el = box.current;
    if (!el || drag || draft?.label || scale === null) return;
    const x = (stage.frame / fps) * pps;
    if (x < el.scrollLeft || x > el.scrollLeft + width - 8) el.scrollLeft = Math.max(0, x - width * PAGE);
  }, [stage.frame]);

  // ---------------------------------------------------------------- pointing
  const spot = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const x = e.clientX - r.left + box.current!.scrollLeft;
    const frame = Math.max(0, Math.min(total - 1, Math.round((x / pps) * fps)));
    const i = placed.findIndex((p) => (x / pps) * fps < p.end);
    const p = placed[i];
    const below = rows.size > 0 && e.clientY - r.top >= clips;
    let kind: Drag['kind'] = e.clientY - r.top < RULER || below || !p ? 'scrub' : 'click';
    if (p && kind === 'click' && !locked) {
      const [a, b] = [(p.start / fps) * pps, (p.end / fps) * pps];
      const hold = Math.min(EDGE, (b - a) / 4);
      if (x - a < hold) kind = 'from';
      else if (b - x < hold) kind = 'to';
    }
    return { x, frame, i, kind, below };
  };
  /** Pulls a second onto the edge of a word, a pause or the playhead when it is near one. */
  const snap = (second: number, { i, head: at }: Drag, speed: number, free: boolean) => {
    if (free) return second;
    const near = (SNAP / pps) * speed;
    const head = placed[i] && at > placed[i].start && at < placed[i].end ? [placed[i].from + ((at - placed[i].start) / fps) * speed] : [];
    let best = second;
    let off = near;
    const look = (t: number) => {
      if (Math.abs(t - second) < off) [best, off] = [t, Math.abs(t - second)];
    };
    head.forEach(look);
    for (const list of [said.words, said.silences]) for (const w of list) (look(w.from), look(w.to));
    return best;
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !total) return;
    e.preventDefault(); // keys go on being shortcuts
    (document.activeElement as HTMLElement | null)?.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    settle();
    const s = spot(e);
    stage.pause();
    setDrag({ kind: s.kind, i: s.i, x: s.x, on: segments, cut: segments, gap: null, label: '', head: stage.frame });
    if (s.below) layering.pick(null);
    if (s.kind === 'scrub') stage.seek(s.frame);
    else cutting.pick(s.i);
  };
  const moved = (e: PointerEvent<HTMLDivElement>) => {
    const s = spot(e);
    if (!drag) return setCursor(s.kind === 'from' || s.kind === 'to' ? 'ew-resize' : 'default');
    if (drag.kind === 'scrub') return stage.seek(s.frame);
    const p = placed[drag.i];
    if (!p) return;
    if (drag.kind === 'from' || drag.kind === 'to') {
      const second = snap(p[drag.kind] + ((s.x - drag.x) / pps) * p.speed, drag, p.speed, e.altKey);
      const cut = trim(segments, drag.i, drag.kind, second, { fps, seconds });
      const is = cut[drag.i];
      const by = (is.to - is.from - (p.to - p.from)) / p.speed;
      setDrag({ ...drag, cut, label: `${by >= 0 ? '+' : '−'}${Math.abs(by).toFixed(2)} s` });
      // the picture at the edge, while it is still in the film as it is now
      const at = p.start + ((is[drag.kind] - p.from) / p.speed) * fps - (drag.kind === 'to' ? 1 : 0);
      if (at >= p.start && at < p.end) stage.seek(at);
      return;
    }
    if (drag.kind === 'click' && (Math.abs(s.x - drag.x) < 6 || locked || placed.length < 2)) return;
    const gap = placed.findIndex((q) => (s.x / pps) * fps < (q.start + q.end) / 2);
    setDrag({ ...drag, kind: 'move', gap: gap < 0 ? placed.length : gap });
  };
  const up = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag) return;
    setDrag(null);
    if (drag.kind === 'click') stage.seek(spot(e).frame);
    if (drag.kind === 'from' || drag.kind === 'to') cutting.put(drag.cut, drag.i);
    if (drag.kind === 'move' && drag.gap !== null) cutting.put(move(segments, drag.i, drag.gap), drag.gap > drag.i ? drag.gap - 1 : drag.gap);
  };

  useEscape(drag !== null && drag.kind !== 'scrub', () => {
    if (drag?.kind === 'from' || drag?.kind === 'to') stage.seek(drag.head);
    setDrag(null);
  });

  const lengthOf = (s: Segment) => (s.to - s.from) / (s.speed ?? 1);
  const shift: Shift = drag?.kind === 'from' ? { at: drag.i, gap: (lengthOf(segments[drag.i]) - lengthOf(drag.cut[drag.i])) * pps } : null;
  const mark = (f: number | null) => f !== null && <span className="pointer-events-none absolute w-px bg-primary/70" style={{ left: (f / fps) * pps, top: RULER, bottom: 0 }} />;

  const tag = draft?.label ?? (drag?.label ? { text: drag.label, frame: placed[drag.i][drag.kind === 'from' ? 'start' : 'end'] } : null);

  // a press must not leave the focus on the button: Space would press it again instead of playing
  const tool = { size: 'sm' as const, variant: 'ghost' as const, className: 'w-8 px-0', onMouseDown: (e: React.MouseEvent) => e.preventDefault() };
  const still = Boolean(locked) || !cutting.ready;
  return (
    <section aria-label="Timeline" className="@container flex h-full min-h-0 flex-col border-t">
      <div className="flex h-10 shrink-0 items-center gap-0.5 px-2">
        {open && cutting.ready && (
          <>
            <Button {...tool} className="px-2.5" title="Split at the playhead (S)" disabled={still} onClick={cutting.split}><IconCut /> Split</Button>
            <Button {...tool} aria-label="Delete" title={picked ? 'Delete the layer (Delete)' : 'Delete the clip or the marked stretch (Delete)'} disabled={still || (part === null && !range && !picked)} onClick={() => (picked ? layering.change({ do: 'remove', id: picked.id }) : cutting.remove())}><IconTrash /></Button>
            <Button {...tool} aria-label="Undo" title="Undo (⌘Z)" disabled={still || !cutting.canUndo} onClick={() => (settle(), cutting.undo())}><IconArrowBackUp /></Button>
            <Button {...tool} aria-label="Redo" title="Redo (⇧⌘Z)" disabled={still || !cutting.canRedo} onClick={() => (settle(), cutting.redo())}><IconArrowForwardUp /></Button>
            {picked && <Button {...tool} aria-label={picked.hidden ? 'Show the layer' : 'Hide the layer'} title={picked.hidden ? 'Show the layer (H)' : 'Hide the layer (H)'} disabled={still} onClick={() => layering.change({ do: 'set', id: picked.id, values: { hidden: picked.hidden ? null : true } })}>{picked.hidden ? <IconEye /> : <IconEyeOff />}</Button>}
          </>
        )}
        {/* how long it is goes when there is no room for it; why nothing can be cut stays */}
        <p className={`truncate px-2 text-xs text-muted-foreground tabular-nums ${cutting.why || locked ? '' : 'hidden @xl:block'}`}>
          {cutting.why ?? locked ?? `${long(lasts)} of ${long(seconds)}, ${segments.length} ${segments.length === 1 ? 'clip' : 'clips'}`}
        </p>
        {open && cutOut.length > 0 && (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* there is no block to click, so this picks them one after another */}
              <Button {...tool} className="shrink-0 px-2 tabular-nums" onClick={() => layering.pick(cutOut[(cutOut.findIndex((l) => l.id === picked?.id) + 1) % cutOut.length].id)}>{cutOut.length} cut out</Button>
            </TooltipTrigger>
            <TooltipContent>{`${cutOut.length === 1 ? 'Layer' : 'Layers'} on a part that was cut: ${cutOut.slice(0, 5).map((l) => l.name).join(', ')}${cutOut.length > 5 ? '…' : ''}`}</TooltipContent>
          </Tooltip>
        )}
        <span className="ml-auto" />
        {open && cutting.ready && (
          <>
            <Button {...tool} aria-label="Zoom out" title="Zoom out (-)" disabled={scale === null} onClick={() => zoomBy(1 / 1.6)}><IconZoomOut /></Button>
            <Button {...tool} aria-label="Zoom in" title="Zoom in (+)" disabled={pps >= MOST} onClick={() => zoomBy(1.6)}><IconZoomIn /></Button>
            <Button {...tool} aria-label="Show all" title="Show all (⇧Z)" disabled={scale === null} onClick={() => setScale(null)}><IconArrowsHorizontal /></Button>
          </>
        )}
        {cutting.ready && <Button {...tool} aria-label={open ? 'Hide the timeline' : 'Show the timeline'} title={open ? 'Hide the timeline' : 'Show the timeline'} aria-expanded={open} onClick={() => onOpen(!open)}>{open ? <IconChevronDown /> : <IconChevronUp />}</Button>}
      </div>
      {open && cutting.ready && (
        <div className="min-h-0 flex-1 px-3 pb-2">
          <div
            ref={box}
            className={`relative isolate h-full touch-none overflow-x-auto [scrollbar-width:thin] ${rows.size ? 'overflow-y-auto' : 'overflow-y-hidden'}`}
            style={{ paddingBottom: FOOT, scrollPaddingTop: rows.size ? clips : undefined, cursor: drag?.kind === 'move' ? 'grabbing' : drag?.kind === 'from' || drag?.kind === 'to' ? 'ew-resize' : cursor }}
            onScroll={(e) => setLeft(e.currentTarget.scrollLeft)}
            onPointerDown={down}
            onPointerMove={moved}
            onPointerUp={up}
            onPointerCancel={() => setDrag(null)}
          >
            <div className="relative min-h-full" style={{ width: wide }}>
              {/* the clips stay in view while the rows scroll under them */}
              <div className={`sticky top-0 z-10 ${rows.size ? 'bg-primitive-surface-elevated' : ''}`} style={{ height: clips }}>
                <Canvas view={view} ink={ink} cut={drag?.cut ?? segments} fps={fps} part={part} shift={shift} strip={strip} sheets={sheets} wave={wave} range={range} />
                {!range && mark(marks.from ?? marks.to)}
                {drag?.kind === 'move' && drag.gap !== null && <span className="pointer-events-none absolute w-0.5 rounded-full bg-primary" style={{ left: ((placed[drag.gap]?.start ?? total) / fps) * pps - 1, top: RULER, bottom: 0 }} />}
                <span className="pointer-events-none absolute top-0 bottom-0 w-px bg-primary" style={{ left: (stage.frame / fps) * pps }}>
                  <span className="absolute -left-[4px] top-0 h-2.5 w-[9px] rounded-b-full rounded-t-[2px] bg-primary" />
                </span>
                {tag && <span className="pointer-events-none absolute rounded-md bg-popover px-1.5 py-0.5 font-mono text-[10px] tabular-nums shadow" style={{ left: Math.max(left, Math.min(left + width - 70, (tag.frame / fps) * pps)), top: 0 }}>{tag.text}</span>}
              </div>
              {rows.size > 0 && (
                <div className="relative">
                  <LayerRows ref={names} list={list} locked={layering.locked} pick={layering.pick} change={layering.change} picked={picked?.id ?? null} rows={rows} cut={drag?.cut ?? segments} shift={shift} fps={fps} seconds={seconds} pps={pps} said={said} box={box} stage={live} draft={draft} onDraft={put} onSettle={save} />
                  <span className="pointer-events-none absolute top-0 bottom-0 z-[3] w-px bg-primary/70" style={{ left: (stage.frame / fps) * pps }} />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
