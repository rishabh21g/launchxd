// The look of a film made from a person's own video, as plain values in one place: src/films/main/look.ts. The editor
// reads and writes that file, so a look can be saved as a style and used again on the next video.
import { fonts } from './fonts';

export type LookFont = keyof typeof fonts;

/** Colours are hex. Sizes are px on a 1080p frame; times are seconds. */
export type Look = {
  colors: { brand: string; accent: string };
  /** 1 leaves the picture as it is; warmth runs from -1 (cool) over 0 to 1 (warm). */
  grade: { brightness: number; contrast: number; saturation: number; warmth: number };
  /** `highlight` colours the word being said; `y` is the height of the line, 0..1. null leaves either to the kit. */
  captions: { show: boolean; font: LookFont; size: number; weight: number; color: string; highlight: string | null; y: number | null };
  titles: { font: LookFont; size: number; weight: number; color: string; place: 'center' | 'top' | 'bottom' | 'left' | 'top-left' | 'bottom-left' };
  zoom: { scale: number; into: number; out: number };
  music: { volume: number };
  /** Pauses longer than `pause` are cut, `breath` is left on each side, and `fillers` are the words to take out. */
  cutting: { pause: number; breath: number; fillers: string[] };
};

const num = (n: number) => String(Math.round(n * 1000) / 1000);

/** The grade as a CSS filter for <Footage>; '' when it changes nothing, so an ungraded picture is left untouched. */
export function gradeFilter({ brightness, contrast, saturation, warmth }: Look['grade']): string {
  const tint = Math.min(1, Math.abs(warmth)) * 0.3;
  // a tint takes that much of the picture's own colour away: give it back first
  const colour = saturation / (1 - tint);
  return [
    brightness !== 1 && `brightness(${num(brightness)})`,
    contrast !== 1 && `contrast(${num(contrast)})`,
    colour !== 1 && `saturate(${num(colour)})`,
    // cool is the same tint on the negative: CSS has no cool filter, and turning the hue would turn faces blue
    tint > 0 && (warmth > 0 ? `sepia(${num(tint)})` : `invert(1) sepia(${num(tint)}) invert(1)`),
  ]
    .filter(Boolean)
    .join(' ');
}

/** The font family for a name in LOOK. */
export const fontOf = (name: LookFont): string => fonts[name] ?? fonts.inter;
