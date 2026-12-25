// Charts, pictures and shapes over the video. A layer of kind 'graphic' in layers.ts names one of these in `use`; a name
// that is not here fails the type check. Each gets its layer's `values`, plus `frame` and `length` (GraphicTime).
import type { Graphics } from '../../kit';

export const GRAPHICS = {} satisfies Graphics;
