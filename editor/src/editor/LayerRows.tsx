import { IconEyeOff, type Icon, IconPhoto, IconTypography, IconZoomScan } from '@tabler/icons-react';
import { type KeyboardEvent, memo, type PointerEvent, type RefObject, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { placeCut, type Segment } from '../../../skills/launchxd/kit/src/kit/footage-time';
import { moveLayer, type Place, places, type Pull, ROW, type Rows, rowsIn, snapPoints, type Time, trimLayer } from './layer-ops';
import type { Shift } from './timeline-draw';
import type { Layer } from './types';
import type { Said } from './useCut';
import type { Layering } from './useLayers';
import type { Stage } from './useStage';

export const LAYER_KINDS: Record<Layer['kind'], { label: string; icon: Icon }> = {
  title: { label: 'Title', icon: IconTypography },
  zoom: { label: 'Zoom', icon: IconZoomScan },
  graphic: { label: 'Graphic', icon: IconPhoto },
};
export const EDGE = 8; // px of a block's end that take hold of its edge
export const SNAP = 6;
/** A block is never narrower: its icon still shows, and there is something to click. */
export const NARROWEST = 18;
const STILL = 3; // px a press can wander and still be a click
const FIELD = 140; // px to type a name in

/** Times that show before they are saved. The label is there while a pointer holds the layer. */
export type Draft = Time & { id: string; label?: { frame: number; text: string } };
export type Renaming = { rename: () => void };
type Hold = { id: string; pointer: number; kind: 'move' | 'from' | 'to'; x: number; layer: Layer; place: Place; at: number; pull: Pull; head: number; live: boolean };

/** Lets go of what is dragged on Escape, before the key clears what is picked. */
export function useEscape(held: boolean, drop: () => void) {
  const letGo = useEffectEvent(drop);
  useEffect(() => {
    if (!held) return;
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      letGo();
    };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [held]);
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;
/** What a block is called, with the times the ruler shows. */
function nameOf(layer: Layer, [first, ...more]: Place[], fps: number) {
  const time = (frame: number) => Number((frame / fps).toFixed(1));
  const other = more.length ? `, and in ${more.length} more ${more.length === 1 ? 'place' : 'places'}` : '';
  return `${LAYER_KINDS[layer.kind].label}, ${layer.name}, ${time(first.start)} to ${time(first.end)} seconds${other}${layer.hidden ? ', hidden' : ''}`;
}

type Props = Pick<Layering, 'list' | 'locked' | 'pick' | 'change'> & {
  picked: string | null;
  rows: Rows;
  cut: Segment[];
  shift: Shift;
  fps: number;
  seconds: number;
  pps: number;
  said: Said;
  /** the scroller, and the stage as it is now: read when something is pressed, so playing does not draw the rows again */
  box: RefObject<HTMLDivElement | null>;
  stage: RefObject<Stage>;
  draft: Draft | null;
  onDraft: (draft: Draft | null) => void;
  /** saves the draft */
  onSettle: () => void;
  ref: RefObject<Renaming | null>;
};

/** Titles, zooms and graphics as blocks under the clips: click to pick, drag to move, pull an edge to trim. */
export const LayerRows = memo(function LayerRows({ list, locked, pick, change, picked, rows, cut, shift, fps, seconds, pps, said, box, stage, draft, onDraft, onSettle, ref }: Props) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [hold, setHold] = useState<Hold | null>(null);
  const [naming, setNaming] = useState<{ id: string; at: number; /** the focus goes back to the block when it came from there */ back: boolean } | null>(null);
  const typing = useRef(false); // Enter and Escape take the focus away too, and a name is only saved once
  const px = (frame: number) => (frame / fps) * pps;

  const drawn = useMemo(() => {
    const opens = shift ? (placeCut(cut, fps)[shift.at]?.start ?? Infinity) : Infinity;
    return list.flatMap((l) => {
      const row = rows.get(l.id)?.row;
      const layer = draft?.id === l.id ? { ...l, from: draft.from, to: draft.to } : l;
      const all = places(cut, layer, fps);
      return row === undefined || !all.length ? [] : [{ layer, row, all, push: all.map((p) => (shift && p.start >= opens ? shift.gap : 0)) }];
    });
  }, [list, rows, cut, shift, fps, draft]);

  // picked in the film or by a key, its row can be out of sight
  const row = picked === null ? undefined : rows.get(picked)?.row;
  useEffect(() => {
    const el = box.current;
    if (!el || row === undefined) return;
    const room = el.clientHeight - (parseFloat(el.style.scrollPaddingTop) || 0);
    if (row * ROW < el.scrollTop) el.scrollTop = row * ROW;
    else if ((row + 1) * ROW > el.scrollTop + room) el.scrollTop = (row + 1) * ROW - room;
  }, [picked, row]);

  /** Picks a layer. The playhead only moves when the layer is not in the picture where it stands. */
  const show = (layer: Layer, all: Place[], place: Place) => {
    pick(layer.id);
    const { frame, seek } = stage.current;
    if (!all.some((p) => frame >= p.start && frame < p.end)) seek(Math.ceil(place.start - 1e-6));
  };

  // ---------------------------------------------------------------- dragging
  const xOf = (e: PointerEvent) => e.clientX - box.current!.getBoundingClientRect().left + box.current!.scrollLeft;
  const drop = () => {
    if (hold?.live && hold.kind !== 'move') stage.current.seek(hold.head);
    setHold(null);
    onDraft(null);
  };
  useEscape(hold !== null, drop);
  const down = (e: PointerEvent<HTMLButtonElement>, layer: Layer, place: Place, at: number) => {
    e.stopPropagation(); // the clips are not pressed
    if (e.button !== 0) return;
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur(); // keys go on being shortcuts
    onSettle();
    e.currentTarget.setPointerCapture(e.pointerId);
    pick(layer.id);
    stage.current.pause();
    const edge = (e.target as HTMLElement).dataset.edge as 'from' | 'to' | undefined;
    const head = stage.current.frame;
    const points = locked ? [] : snapPoints(cut, fps, head, said.words, said.silences, list.filter((l) => l.id !== layer.id));
    setHold({ id: layer.id, pointer: e.pointerId, kind: edge ?? 'move', x: xOf(e), layer, place, at, pull: { points, near: SNAP / pps }, head, live: false });
  };
  const moved = (e: PointerEvent<HTMLDivElement>) => {
    if (!hold || e.pointerId !== hold.pointer || locked) return;
    const { layer, place, kind } = hold;
    const by = ((xOf(e) - hold.x) / pps) * fps;
    if (!hold.live) {
      if (Math.abs(xOf(e) - hold.x) < STILL) return;
      // the block that was pressed can go while its layer is dragged over a cut; the rows stay
      e.currentTarget.setPointerCapture(e.pointerId);
      setHold({ ...hold, live: true });
    }
    const pull = e.altKey ? undefined : hold.pull;
    if (kind === 'move') {
      const grab = Math.max(place.start, Math.min(place.end - 0.01, (hold.x / pps) * fps));
      const next = moveLayer(layer, cut, grab, grab + by, { fps, seconds }, pull);
      const now = places(cut, next, fps);
      const first = now[Math.min(hold.at, now.length - 1)];
      return onDraft({ id: layer.id, ...next, label: { frame: first?.start ?? place.start, text: clock((first?.start ?? place.start) / fps) } });
    }
    const next = trimLayer(layer, cut, place, kind, by, { fps, seconds }, pull);
    const now = places(cut, next, fps);
    const edge = now.find((p) => (kind === 'from' ? p.starts : p.ends)) ?? place;
    const longer = next.to - next.from - (layer.to - layer.from);
    onDraft({ id: layer.id, ...next, label: { frame: kind === 'from' ? edge.start : edge.end, text: `${longer >= 0 ? '+' : '−'}${Math.abs(longer).toFixed(2)} s` } });
    // the picture at the edge, as the clips show it
    stage.current.seek(kind === 'from' ? Math.ceil(edge.start - 1e-6) : Math.ceil(edge.end - 1e-6) - 1);
  };
  const up = (e: PointerEvent) => {
    if (!hold || e.pointerId !== hold.pointer) return;
    setHold(null);
    if (hold.live) onSettle();
    else show(hold.layer, places(cut, hold.layer, fps), hold.place);
  };

  // ---------------------------------------------------------------- names
  const rename = (id: string, back: boolean) => {
    const one = drawn.find((d) => d.layer.id === id);
    if (!one) return;
    if (locked) return void toast(locked);
    // a long block can begin far to the left of what is in view
    const [a, b] = [px(one.all[0].start), px(one.all[0].end)];
    typing.current = true;
    setNaming({ id, at: Math.max(a, Math.min(box.current?.scrollLeft ?? 0, b - FIELD)), back });
  };
  useImperativeHandle(ref, () => ({ rename: () => void (picked && rename(picked, false)) }));
  const named = (layer: Layer, name: string | null, byKey: boolean) => {
    if (!typing.current) return;
    typing.current = false;
    setNaming(null);
    if (byKey && naming?.back) buttons.current.get(layer.id)?.focus();
    if (name && name !== layer.name) change({ do: 'set', id: layer.id, values: { name } });
  };

  const pressed = (e: KeyboardEvent, layer: Layer) => {
    if (e.key !== 'Enter' || e.repeat) return;
    e.preventDefault(); // or the button is pressed as well
    pick(layer.id);
    rename(layer.id, true);
  };

  const cursor = !hold?.live ? undefined : hold.kind === 'move' ? 'grabbing' : 'ew-resize';
  return (
    <div role="group" aria-label="Layers" className="relative" style={{ height: rowsIn(rows) * ROW, cursor }} onPointerMove={moved} onPointerUp={up} onPointerCancel={drop}>
      {drawn.map(({ layer, row, all, push }) => {
        const { icon: Kind } = LAYER_KINDS[layer.kind];
        const on = layer.id === picked;
        const name = nameOf(layer, all, fps);
        const look = layer.hidden
          ? `border-dashed text-muted-foreground hover:bg-accent ${on ? 'border-primary bg-primary/10' : 'border-border-strong bg-primitive-surface-elevated'}`
          : on
            ? 'border-primary bg-[color-mix(in_srgb,var(--primary)_24%,var(--card))] text-foreground'
            : 'border-border-strong bg-secondary text-primitive-text-secondary hover:bg-accent hover:text-foreground';
        return all.map((p, i) => {
          const width = Math.max(NARROWEST, px(p.end - p.start) - 1);
          const reach = Math.min(EDGE, width / 4);
          return (
            <button
              key={`${layer.id} ${i}`}
              ref={i ? undefined : (el) => void (el ? buttons.current.set(layer.id, el) : buttons.current.delete(layer.id))}
              type="button"
              // one stop for the keyboard, however often it plays
              tabIndex={i ? -1 : undefined}
              aria-hidden={i ? true : undefined}
              aria-label={name}
              aria-pressed={on}
              title={name}
              className={`absolute flex touch-none items-center overflow-clip rounded-[5px] border text-[11px] leading-none outline-none transition-[background-color,border-color,color] duration-100 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${on ? 'z-[1]' : ''} ${look}`}
              style={{ left: px(p.start) + push[i], top: row * ROW, width, height: ROW - 2, cursor: cursor ?? 'default' }}
              onPointerDown={(e) => down(e, layer, p, i)}
              onMouseDown={(e) => e.preventDefault()}
              // a pointer has done its work by now: this is the keyboard, or a screen reader
              onClick={(e) => e.detail === 0 && show(layer, all, p)}
              onDoubleClick={() => rename(layer.id, false)}
              onKeyDown={(e) => pressed(e, layer)}
              // Delete takes what is picked, so what the keyboard is on has to be it
              onFocus={(e) => e.currentTarget.matches(':focus-visible') && pick(layer.id)}
            >
              <span className="pointer-events-none sticky left-0 flex min-w-0 items-center gap-1 px-[3px]">
                {layer.hidden ? <IconEyeOff className="size-3 shrink-0" aria-hidden /> : <Kind className="size-3 shrink-0" aria-hidden />}
                {width > 34 && <span className="truncate py-0.5">{layer.name}</span>}
              </span>
              {!locked && p.starts && <span data-edge="from" className="absolute inset-y-0 left-0 cursor-ew-resize" style={{ width: reach }} />}
              {!locked && p.ends && <span data-edge="to" className="absolute inset-y-0 right-0 cursor-ew-resize" style={{ width: reach }} />}
            </button>
          );
        }).concat(
          naming?.id === layer.id
            ? [
                <input
                  key={`${layer.id} name`}
                  aria-label={`Name of ${layer.name}`}
                  autoFocus
                  autoComplete="off"
                  maxLength={60}
                  defaultValue={layer.name}
                  className="absolute z-[2] rounded-[5px] border border-primary bg-popover px-1.5 text-[11px] text-foreground outline-none select-text focus-visible:ring-2 focus-visible:ring-ring"
                  style={{ left: naming.at, top: row * ROW, width: FIELD, height: ROW - 2 }}
                  onFocus={(e) => e.currentTarget.select()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || e.repeat) return;
                    if (e.key === 'Enter') named(layer, e.currentTarget.value.trim(), true);
                    if (e.key === 'Escape') named(layer, null, true);
                  }}
                  onBlur={(e) => named(layer, e.currentTarget.value.trim(), false)}
                />,
              ]
            : [],
        );
      })}
    </div>
  );
});
