// Titles, zooms and graphics over the video, a later one on top. Times are SOURCE seconds. The editor shows them on its
// timeline and writes this list too, so keep it plain: one layer a line, no names, no sums, and never change an id.
// What is left out follows look.ts:
//   { id: 'price', name: 'Price', kind: 'title', from: 4.2, to: 7, text: 'Now $9' },
//   { id: 'push', name: 'Push in', kind: 'zoom', from: 4.2, to: 7, x: 0.5, y: 0.4 },
import type { Layer } from '../../kit';
import type { GRAPHICS } from './graphics';

export const LAYERS: Layer<keyof typeof GRAPHICS>[] = [];
