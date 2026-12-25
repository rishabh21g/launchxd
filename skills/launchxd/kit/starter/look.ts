// How this film looks: colours, grade, captions, titles, zoom, music level and cutting habits. The editor reads and
// writes these values, so keep them plain: no names, no sums.
import type { Look } from '../../kit';

export const LOOK: Look = {
  colors: { brand: '#ffffff', accent: '#ff5b2e' },
  grade: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 },
  captions: { show: false, font: 'inter', size: 58, weight: 620, color: '#ffffff', highlight: null, y: null },
  titles: { font: 'inter', size: 112, weight: 560, color: '#ffffff', place: 'center' },
  zoom: { scale: 1.35, into: 0.7, out: 0.7 },
  music: { volume: 0.12 },
  cutting: { pause: 0.6, breath: 0.15, fillers: ['um', 'uh', 'er', 'erm', 'hmm'] },
};
