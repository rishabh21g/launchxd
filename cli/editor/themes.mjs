// Ready looks for a person's own video, worked out from a brand's colours and fonts. A theme sets the values named here
// and no other: how the video is cut, its zooms, its music and whether captions show stay the person's.
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hexOf = (c) => `#${c.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;
const light = (hex) => rgb(hex).map((n) => ((n /= 255) <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)).reduce((s, n, i) => s + n * [0.2126, 0.7152, 0.0722][i], 0);
/** How far two colours stand apart, from 1 to 21, as WCAG counts it. */
export const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};
const apart = (a, b) => Math.hypot(...rgb(a).map((n, i) => n - rgb(b)[i]));
const mix = (a, b, part) => hexOf(rgb(a).map((n, i) => n + (rgb(b)[i] - n) * part));
const grey = (c) => Math.max(...rgb(c)) - Math.min(...rgb(c)) < 24;
const solid = (c) => (c ? c.slice(0, 7) : null); // a see-through colour is taken as it is without that

// The kit puts a dark edge round captions and titles, as nobody knows what is behind them. So their words are always light.
const EDGE = '#1c1c1c';
export const READABLE = 7;
/** The colour, made just light enough to be read over any picture. */
const readable = (c) => {
  for (let part = 0; part < 1; part += 0.05) if (contrast(mix(c, '#ffffff', part), EDGE) >= READABLE) return mix(c, '#ffffff', part);
  return '#ffffff';
};

const NAMES = { brand: 'Brand', dark: 'Dark', light: 'Light', bold: 'Bold' };
const FLAT = { brightness: 1, contrast: 1, saturation: 1, warmth: 0 };

/** The themes of a brand as [{ id, name, values }], with `values` by path as the look is changed by hand. None without a colour. */
export function themesOf({ colors, fonts }) {
  const c = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, solid(v)]));
  const main = c.brand ?? c.accent;
  if (!main) return [];
  const second = c.accent ?? main;
  // the brand's own off-white, when it has one
  const paper = [c.ink, c.ground].find((x) => x && contrast(x, EDGE) >= 12) ?? '#ffffff';
  const theme = (id, { accent = second, caption, title, words = paper, said, head = paper, grade }) => {
    const lit = readable(said);
    return {
      id,
      name: NAMES[id],
      values: {
        'colors.brand': main,
        'colors.accent': accent,
        'captions.font': fonts.body.kit,
        'captions.size': caption[0],
        'captions.weight': caption[1],
        'captions.color': words,
        // a word nobody can tell from the rest needs no colour of its own
        'captions.highlight': grey(lit) || apart(lit, words) < 40 ? null : lit,
        'titles.font': fonts.heading.kit,
        'titles.size': title[0],
        'titles.weight': title[1],
        'titles.color': head,
        ...Object.fromEntries(Object.entries({ ...FLAT, ...grade }).map(([k, v]) => [`grade.${k}`, v])),
      },
    };
  };
  const all = [
    theme('brand', { caption: [58, 620], title: [112, 560], said: main }),
    theme('dark', { caption: [54, 560], title: [104, 500], said: second, grade: { brightness: 0.94, contrast: 1.07, saturation: 0.95 } }),
    theme('light', { caption: [56, 600], title: [108, 520], words: '#ffffff', said: mix(main, '#ffffff', 0.35), head: '#ffffff', grade: { brightness: 1.04, contrast: 0.97, saturation: 1.02, warmth: 0.05 } }),
    theme('bold', { caption: [72, 800], title: [148, 800], said: second, head: grey(main) ? paper : readable(main), grade: { contrast: 1.05, saturation: 1.08 } }),
  ];
  const seen = new Set();
  return all.filter((t) => !seen.has(JSON.stringify(t.values)) && seen.add(JSON.stringify(t.values)));
}
