// The mouse cursor's shapes and the rule that picks one, as an operating system does: a hand over anything that can be
// clicked, an I-beam over text, a double arrow on an edge or corner that resizes, an open hand over what can be dragged
// and a closed one while it is held. `Pointer` and `Cursor` both use it: give them `zones` and the shape follows.
// The Studio skill's scripts/cursor.py draws the same shapes; evals/test_cursor.py keeps the two alike.
import React from 'react';
import { mixColor } from './type';

export type CursorKind = 'arrow' | 'hand' | 'text' | 'resize-x' | 'resize-y' | 'resize-nwse' | 'resize-nesw' | 'move' | 'grab' | 'grabbing' | 'crosshair';

/** What lies under the cursor: a box (left, top, width, height, in the same px as the cursor's keys) and its cursor. */
export type CursorZone = {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: CursorKind;
  /** Frames the box is really on screen (default always). */
  from?: number;
  to?: number;
};

/** A press that is held. The shape under the press stays until `to`, even outside its box; `grab` closes. */
export type CursorDrag = { from: number; to: number; kind?: CursorKind };

/** Outlines in a 24 x 24 box; `hot` is the active point, which stays put when the shape changes. */
export const CURSOR_SHAPES: Record<CursorKind, { d: string; hot: [number, number] }> = {
  arrow: { d: 'M3.2 2 L3.2 19.1 L7.25 15.3 L10.1 21.6 L12.75 20.45 L9.95 14.25 L15.4 14.25 Z', hot: [3.2, 2] },
  hand: { d: 'M8.2 2.6 C8.2 1.6 10.2 1.6 10.2 2.6 L10.2 9.6 L10.4 9.6 L10.4 8.2 C10.4 7.2 12.3 7.2 12.3 8.2 L12.3 9.8 L12.5 9.8 L12.5 8.8 C12.5 7.8 14.4 7.8 14.4 8.8 L14.4 10.3 L14.6 10.3 L14.6 9.7 C14.6 8.7 16.4 8.7 16.4 9.7 L16.4 15.2 C16.4 18.6 14.6 21.2 11.6 21.2 L10.6 21.2 C8.6 21.2 7.5 20.2 6.4 18.6 L3.6 14.4 C3.1 13.6 4.2 12.5 5.1 13.2 L8.2 15.6 Z', hot: [9.2, 1.9] },
  text: { d: 'M8.4 2.4 C10.2 2.4 11.3 2.8 12 3.7 C12.7 2.8 13.8 2.4 15.6 2.4 L15.6 4.1 C13.7 4.1 12.9 4.7 12.9 6.2 L12.9 17.8 C12.9 19.3 13.7 19.9 15.6 19.9 L15.6 21.6 C13.8 21.6 12.7 21.2 12 20.3 C11.3 21.2 10.2 21.6 8.4 21.6 L8.4 19.9 C10.3 19.9 11.1 19.3 11.1 17.8 L11.1 6.2 C11.1 4.7 10.3 4.1 8.4 4.1 Z', hot: [12, 12] },
  'resize-x': { d: 'M2 12 L7 7 L7 10.8 L17 10.8 L17 7 L22 12 L17 17 L17 13.2 L7 13.2 L7 17 Z', hot: [12, 12] },
  'resize-y': { d: 'M12 2 L17 7 L13.2 7 L13.2 17 L17 17 L12 22 L7 17 L10.8 17 L10.8 7 L7 7 Z', hot: [12, 12] },
  'resize-nwse': { d: 'M4.93 4.93 L12 4.93 L9.31 7.62 L16.38 14.69 L19.07 12 L19.07 19.07 L12 19.07 L14.69 16.38 L7.62 9.31 L4.93 12 Z', hot: [12, 12] },
  'resize-nesw': { d: 'M4.93 19.07 L4.93 12 L7.62 14.69 L14.69 7.62 L12 4.93 L19.07 4.93 L19.07 12 L16.38 9.31 L9.31 16.38 L12 19.07 Z', hot: [12, 12] },
  move: { d: 'M12 1.8 L15.6 5.7 L13.2 5.7 L13.2 10.8 L18.3 10.8 L18.3 8.4 L22.2 12 L18.3 15.6 L18.3 13.2 L13.2 13.2 L13.2 18.3 L15.6 18.3 L12 22.2 L8.4 18.3 L10.8 18.3 L10.8 13.2 L5.7 13.2 L5.7 15.6 L1.8 12 L5.7 8.4 L5.7 10.8 L10.8 10.8 L10.8 5.7 L8.4 5.7 Z', hot: [12, 12] },
  grab: { d: 'M7.4 12.4 L7.4 5.9 C7.4 4.6 9.4 4.6 9.4 5.9 L9.4 10.6 L9.75 10.6 L9.75 4.3 C9.75 3 11.75 3 11.75 4.3 L11.75 10.4 L12.1 10.4 L12.1 4.9 C12.1 3.6 14.1 3.6 14.1 4.9 L14.1 10.8 L14.45 10.8 L14.45 7 C14.45 5.8 16.35 5.8 16.35 7 L16.35 14.8 C16.35 18.6 14.5 21.2 11.5 21.2 L10.8 21.2 C8.8 21.2 7.6 20.2 6.5 18.6 L3.7 14.4 C3.1 13.4 4.3 12.2 5.3 13 L7.4 14.7 Z', hot: [11, 12] },
  grabbing: { d: 'M6.6 12.9 L6.6 10.7 C6.6 9.2 8.8 9.2 8.95 10.4 L8.95 11.4 L9.25 11.4 L9.25 9.9 C9.25 8.5 11.45 8.5 11.45 9.9 L11.45 11.2 L11.75 11.2 L11.75 10 C11.75 8.7 13.95 8.7 13.95 10 L13.95 11.4 L14.25 11.4 L14.25 10.8 C14.25 9.6 16.35 9.6 16.35 10.9 L16.35 14.8 C16.35 18.6 14.5 21.2 11.5 21.2 L10.8 21.2 C8.8 21.2 7.6 20.2 6.5 18.6 L4.9 16.2 C3.9 14.6 4.8 13 6.6 12.9 Z', hot: [11, 12] },
  crosshair: { d: 'M11.3 2.6 L12.7 2.6 L12.7 11.3 L21.4 11.3 L21.4 12.7 L12.7 12.7 L12.7 21.4 L11.3 21.4 L11.3 12.7 L2.6 12.7 L2.6 11.3 L11.3 11.3 Z', hot: [12, 12] },
};

const inside = (z: CursorZone, f: number, p: { x: number; y: number }) =>
  f >= (z.from ?? -Infinity) && f <= (z.to ?? Infinity) && p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h;

/** The cursor on a frame. The last zone in the list wins, as the thing painted on top does; `base` is everywhere else. */
export const cursorKind = (frame: number, posAt: (f: number) => { x: number; y: number }, zones: CursorZone[] = [], drags: CursorDrag[] = [], base: CursorKind = 'arrow'): CursorKind => {
  const under = (f: number) => {
    const p = posAt(f);
    for (let i = zones.length - 1; i >= 0; i--) if (inside(zones[i], f, p)) return zones[i].kind;
    return base;
  };
  const held = drags.find((d) => frame >= d.from && frame < d.to);
  if (!held) return under(frame);
  const kind = held.kind ?? under(held.from);
  return kind === 'grab' ? 'grabbing' : kind;
};

/** The shape changes on one frame, as it really does; its size settles from 0.88 over the next three. */
export const cursorSwap = (frame: number, kindAt: (f: number) => CursorKind) => {
  for (let i = 0; i < 3; i++) if (kindAt(frame - i) !== kindAt(frame - i - 1)) return [0.88, 0.95, 0.985][i];
  return 1;
};

/** One cursor shape, its active point at the parent's top left corner. `size` is the side of its 24-unit box in px. */
export const CursorGlyph: React.FC<{ kind: CursorKind; size: number; color?: string; outline?: string }> = ({ kind, size, color = '#111216', outline = '#FFFFFF' }) => {
  const { d, hot } = CURSOR_SHAPES[kind];
  const id = `ptr${color.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ position: 'absolute', left: (-hot[0] * size) / 24, top: (-hot[1] * size) / 24, overflow: 'visible' }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={mixColor(color, '#FFFFFF', 0.16)} />
          <stop offset="1" stopColor={color} />
        </linearGradient>
      </defs>
      <path d={d} fill={`url(#${id})`} stroke={outline} strokeWidth={1.7} strokeLinejoin="round" paintOrder="stroke" />
    </svg>
  );
};
