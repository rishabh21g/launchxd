// The shapes a film can be exported in, and what people call them. The ids are those of the kit's thumbnails (src/kit/thumb.ts).
export const SHAPES = [
  { id: '16x9', label: '16:9', ratio: [16, 9], sites: 'YouTube, X, LinkedIn' },
  { id: '9x16', label: '9:16', ratio: [9, 16], sites: 'Reels, Shorts, TikTok' },
  { id: '1x1', label: '1:1', ratio: [1, 1], sites: 'X and LinkedIn feed' },
  { id: '4x5', label: '4:5', ratio: [4, 5], sites: 'Instagram and LinkedIn feed' },
];
/** The film's own shape, whichever it is. */
export const OWN = 'film';

const even = (n) => Math.round(n / 2) * 2;
/** A shape's size for a film: its shorter side is the film's shorter side. */
export function sizeOf(id, { width, height }) {
  const [w, h] = SHAPES.find((s) => s.id === id).ratio;
  const k = Math.min(width, height) / Math.min(w, h);
  return { width: even(w * k), height: even(h * k) };
}
/** Which of the shapes a film of this size has already, or null. */
export const shapeOfFilm = ({ width, height }) => SHAPES.find(({ ratio: [w, h] }) => Math.abs((width * h) / (height * w) - 1) < 0.01)?.id ?? null;

const NAMES = [
  [/^(9[:x]16|vertical|portrait|(youtube )?shorts?|(instagram )?(reels?|stories|story)|instagram|tiktok)$/, '9x16'],
  [/^(4[:x]5|instagram (feed|posts?)|linkedin feed)$/, '4x5'],
  [/^(1[:x]1|square|(x|twitter) feed)$/, '1x1'],
  [/^(16[:x]9|wide(screen)?|landscape|horizontal|youtube|x|twitter|linkedin)$/, '16x9'],
];
const ITEM = '(?:16[:x]9|9[:x]16|1[:x]1|4[:x]5|vertical|portrait|square|wide(?:screen)?|landscape|horizontal|youtube(?: shorts?)?|shorts?|instagram(?: (?:feed|posts?|reels?|stories|story))?|reels?|stories|tiktok|(?:linkedin|twitter|x)(?: feed)?)';
const SAID = new RegExp(`,? (?:in|for|at|and) (?:the )?(all(?: the)? (?:shapes|formats|ratios|aspect ratios|layouts)|${ITEM}(?:(?:, and |, | and | & )(?:in |for )?(?:the )?${ITEM})*)(?: (?:shapes?|formats?|(?:aspect )?ratios?|layouts?))?(?=[\\s,.!?]|$)`, 'gi');

/** Takes the shapes out of a request: "in 9:16 and 1:1", "for YouTube and Instagram". Gives { text, shapes }, null when none is named. */
export function saidShapes(text) {
  const found = new Set();
  const rest = text.replace(SAID, (_, list) => {
    if (/^all/i.test(list)) SHAPES.forEach((s) => found.add(s.id));
    else for (const [name] of list.toLowerCase().matchAll(new RegExp(ITEM, 'g'))) found.add(NAMES.find(([re]) => re.test(name))[1]);
    return '';
  });
  return { text: rest, shapes: found.size ? SHAPES.map((s) => s.id).filter((id) => found.has(id)) : null };
}
