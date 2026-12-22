// Pointer (ui, emphasis): a pointer that looks right: arcing, decelerating travel, a lifting shadow, a squash press
// and a soft ring. It changes shape with what is under it (`zones`), as a real cursor does.
// Numbers: arcs with bow 0.14 (at most 120 px) on cubic-bezier(0.3, 0.05, 0.12, 1); press 3 f to 0.84, back over 7 f;
// ring 20 f.
// Caution: the target must answer the press; keep it 56-80 px tall; name every target it visits in `zones`. On a phone
// or tablet use `touch` (a soft contact dot), never a mouse cursor.
// Catalogue: ../catalog/ui.ts; props and recipe: references/library-ui.md.
import React from 'react';
import { at, clamp, ease, type Ease, mix } from '../../motion';
import { mixColor } from '../../type';
import { CursorGlyph, cursorKind, cursorSwap, type CursorDrag, type CursorKind, type CursorZone } from '../../cursor';
import { bez, useUiFrame } from './_shared';

export type PointerKey = { f: number; x: number; y: number; curve?: Ease; /** The arc of the move arriving here (default the pointer's `bow`; 0 = straight, for a drag along a track). */ bow?: number };

/** Default travel: leaves briskly, decelerates long onto the target (the pointer "aims"). */
const aim: Ease = bez(0.3, 0.05, 0.12, 1);

/** Where the pointer is on a frame: an arc between keys (bowed to one side, never a straight line), and its speed. */
export const pointerAt = (frame: number, keys: PointerKey[], bow = 0.14) => {
  if (frame <= keys[0].f) return { x: keys[0].x, y: keys[0].y, vx: 0, vy: 0 };
  const pos = (fr: number) => {
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (fr <= b.f) {
        const p = (b.curve ?? aim)(clamp((fr - a.f) / Math.max(1, b.f - a.f)));
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const k = Math.sin(p * Math.PI) * Math.min(120, len * (b.bow ?? bow));
        return { x: mix(p, a.x, b.x) + (dy / len) * k, y: mix(p, a.y, b.y) - (dx / len) * k };
      }
    }
    const l = keys[keys.length - 1];
    return { x: l.x, y: l.y };
  };
  const a = pos(frame);
  const b = pos(frame - 1);
  return { ...a, vx: a.x - b.x, vy: a.y - b.y };
};

/** The press of a pointer at `c`: 0..1, in over 3 frames, springing back over 6. */
export const pressOf = (frame: number, clicks: number[]) => {
  let p = 0;
  for (const c of clicks) p = Math.max(p, at(frame, c - 3, 3, ease.out) - at(frame, c, 7, bez(0.3, 1.5, 0.5, 1)));
  return p;
};

/**
 * A pointer that looks right: a macOS-proportioned arrow (tip, straight left edge, notch, tail) in near-black with a
 * white outline a tenth of its height, a two-layer shadow that drifts away while it travels (it is lifted) and closes
 * when it lands, a lean of a few degrees into its travel, a 2 px idle drift at rest, a squash press (0.84) that springs
 * back, and a soft ring that blooms from the tip on each click. `size` is its height in px.
 */
export const Pointer: React.FC<{
  keys: PointerKey[];
  clicks?: number[];
  size?: number;
  /** The frame it appears (default: its first key). */
  start?: number;
  /** The common name for `start`. */
  at?: number;
  /** Frame it starts to leave: it slides down-right on an ease-in and fades, gone after `exitDur` frames. */
  exitAt?: number;
  /** Frames the exit takes (default 14): end it before the next scene arrives, or set `exitAt` that much earlier. */
  exitDur?: number;
  color?: string;
  outline?: string;
  ring?: string | false;
  /** What it passes over: boxes with their cursor (`hand` for anything clickable, `text`, `resize-x`, `grab` ...). */
  zones?: CursorZone[];
  /** Presses that are held: the shape stays through the drag, `grab` closes to `grabbing`. */
  drags?: CursorDrag[];
  /** The shape outside every zone (default the arrow). */
  kind?: CursorKind;
  /** The same as `kind="hand"`. Never on a phone screen: use `touch`. */
  hand?: boolean;
  /**
   * A finger on a touch screen: a soft round contact dot (`size` across), translucent so the label under it still reads,
   * centred on the point. It shows faintly while it travels (the finger above the glass), settles as it lands, darkens
   * and shrinks as it presses, and the ring blooms from it. Use it on a phone or tablet; the arrow for a desktop app.
   */
  touch?: boolean;
  bow?: number;
}> = ({ keys, clicks = [], size = 64, start: startIn, at: atIn, exitAt, color = '#111216', outline = '#FFFFFF', ring = '#8FB0FF', zones, drags, hand = false, kind = hand ? 'hand' : 'arrow', touch = false, bow = 0.14, exitDur = 14 }) => {
  const start = startIn ?? atIn ?? keys[0].f;
  const frame = useUiFrame();
  if (frame < start) return null;
  if (exitAt !== undefined && frame > exitAt + exitDur) return null;
  const k = pointerAt(frame, keys, bow);
  if (touch) return <TouchDot frame={frame} k={k} clicks={clicks} size={size} start={start} exitAt={exitAt} exitDur={exitDur} color={color} outline={outline} ring={ring} />;
  const v = Math.hypot(k.vx, k.vy);
  const rest = clamp(1 - v / 3);
  const x = k.x + Math.sin(frame / 13) * 1.6 * rest;
  const y = k.y + Math.cos(frame / 17) * 1.2 * rest;
  const kindAt = (fr: number) => cursorKind(fr, (q) => pointerAt(q, keys, bow), zones, drags, kind);
  const shape = kindAt(frame);
  // only the arrow and the hand lean: a tilted resize arrow or I-beam points the wrong way
  const lean = shape === 'arrow' || shape === 'hand' ? clamp(k.vx / 40, -1, 1) * 7 : 0;
  const press = pressOf(frame, clicks);
  const appear = at(frame, start, 6, ease.out);
  const out = exitAt !== undefined ? at(frame, exitAt, Math.max(1, exitDur), ease.in) : 0;
  const lift = Math.min(1, v / 25);
  const s = size / 24;
  const rings = ring
    ? clicks
        .filter((c) => frame >= c && frame < c + 22)
        .map((c) => {
          const q = at(frame, c, 20, ease.out);
          const r = mix(q, size * 0.25, size * 1.5);
          return (
            <div
              key={c}
              style={{
                position: 'absolute',
                left: k.x - r,
                top: k.y - r,
                width: r * 2,
                height: r * 2,
                borderRadius: r,
                border: `${mix(q, size * 0.14, size * 0.03)}px solid ${ring}`,
                opacity: (1 - q) * 0.55,
                filter: `blur(${mix(q, 1, 5)}px)`,
                pointerEvents: 'none',
              }}
            />
          );
        })
    : null;
  return (
    <>
      {rings}
      <div
        style={{
          position: 'absolute',
          left: x + out * 520,
          top: y + out * 380,
          width: 0,
          height: 0,
          transformOrigin: '0 0',
          transform: `rotate(${lean}deg) scale(${mix(appear, 0.7, 1) * (1 - press * 0.16) * cursorSwap(frame, kindAt)})`,
          opacity: appear * (1 - out),
          filter: `drop-shadow(0 ${mix(lift, 1.5, 7) * s * 0.5}px ${mix(lift, 1.5, 4) * s * 0.5}px rgba(0,0,0,${mix(lift, 0.28, 0.16)})) drop-shadow(0 ${mix(lift, 4, 14) * s * 0.5}px ${mix(lift, 6, 14) * s * 0.5}px rgba(0,0,0,${mix(lift, 0.16, 0.1)}))`,
          zIndex: 200,
          pointerEvents: 'none',
        }}
      >
        <CursorGlyph kind={shape} size={size} color={color} outline={outline} />
      </div>
    </>
  );
};

/** The touch form: a soft contact dot that lands, presses and lifts (see `touch`). */
const TouchDot: React.FC<{
  frame: number;
  k: { x: number; y: number; vx: number; vy: number };
  clicks: number[];
  size: number;
  start: number;
  exitAt?: number;
  exitDur: number;
  color: string;
  outline: string;
  ring: string | false;
}> = ({ frame, k, clicks, size, start, exitAt, exitDur, color, outline, ring }) => {
  const v = Math.hypot(k.vx, k.vy);
  // above the glass while it travels, on it at rest: faint and a little larger in flight
  const air = Math.min(1, v / 18);
  const press = pressOf(frame, clicks);
  const appear = at(frame, start, 6, ease.out);
  // the finger lifts off: it grows a little and fades, where it is
  const out = exitAt !== undefined ? at(frame, exitAt, Math.max(1, exitDur), ease.out) : 0;
  const d = size * (1 + air * 0.12 + out * 0.15) * (1 - press * 0.14) * mix(appear, 1.2, 1);
  const o = appear * (1 - out) * mix(air, 1, 0.45);
  const rings = ring
    ? clicks
        .filter((c) => frame >= c && frame < c + 22)
        .map((c) => {
          const q = at(frame, c, 20, ease.out);
          const r = mix(q, size * 0.5, size * 1.3);
          return <div key={c} style={{ position: 'absolute', left: k.x - r, top: k.y - r, width: r * 2, height: r * 2, borderRadius: r, border: `${mix(q, size * 0.08, size * 0.02)}px solid ${ring}`, opacity: (1 - q) * 0.6, pointerEvents: 'none' }} />;
        })
    : null;
  return (
    <>
      {rings}
      <div
        style={{
          position: 'absolute',
          left: k.x - d / 2,
          top: k.y - d / 2,
          width: d,
          height: d,
          borderRadius: d,
          opacity: o,
          zIndex: 200,
          pointerEvents: 'none',
        }}
      >
        {/* the contact: a translucent disc, deeper while pressed, with a soft shadow under it */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: d, background: mixColor(color, '#FFFFFF', 0.25), opacity: mix(press, 0.3, 0.46), boxShadow: `0 ${size * 0.05}px ${size * 0.22}px rgba(0,0,0,${0.5 * (1 - air)})` }} />
        {/* a fine light rim, so it reads on a dark screen too */}
        <div style={{ position: 'absolute', inset: 0, borderRadius: d, boxShadow: `inset 0 0 0 ${Math.max(1.5, size * 0.03)}px ${outline}`, opacity: 0.85 }} />
      </div>
    </>
  );
};
