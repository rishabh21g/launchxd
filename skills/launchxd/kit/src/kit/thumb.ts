// Thumbnails: stills in src/thumbs/index.tsx, rendered by scripts/thumbs.mjs. They are not films, so src/films.ts does not know them.
import type React from 'react';

/** The shapes a thumbnail can have, each at the size it is uploaded in. */
export const SHAPES = {
  '16x9': { width: 1920, height: 1080 },
  '9x16': { width: 1080, height: 1920 },
  '1x1': { width: 1080, height: 1080 },
  '4x5': { width: 1080, height: 1350 },
} as const;
export type Shape = keyof typeof SHAPES;

/** What a thumbnail is drawn with. Lay it out from these: another shape is another layout, not a crop. */
export type ThumbProps = { shape: Shape; width: number; height: number };
/** `idea` is one short sentence the person reads when they choose. */
export type Thumbs = Record<string, { idea: string; component: React.ComponentType<ThumbProps> }>;
