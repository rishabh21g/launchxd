// The person's own video, edited. A cut (a list of source stretches) says what plays and in which order; words, titles
// and zooms are placed in source seconds and follow it, so they stay on their moment when something before them is cut.
// Place them all in the film's own frames (not inside a Sequence that starts later), or they part from the picture.
import React from 'react';
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { captionLines, filmSpans, placeCut, runOn, type Segment, type Span, type Word } from './footage-time';
import { fonts } from './fonts';
import { at, ease, logScale } from './motion';

export * from './footage-time';

/** The nudge that keeps a time on its own source frame when 1/30ths do not add up exactly. */
const INSIDE = 0.0005;

/**
 * Plays the cut: picture and sound, segment after segment. `src` is a file under public/. The next segment is loaded a
 * second and a half early, so the preview runs through a join without a flash; a render takes exact frames. Only the
 * segments near the playhead are there at all: an hour of video can be cut in a thousand places.
 */
export const Footage: React.FC<{
  src: string;
  cut: readonly Segment[];
  /** Gain of the footage's own sound, 0..1: a number, or a function of the film's frame (a dip under a sound). */
  volume?: number | ((frame: number) => number);
  /** Of the picture: `objectFit: 'contain'`, a `filter` for a grade. It covers the frame by default. */
  style?: React.CSSProperties;
}> = ({ src, cut, volume = 1, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const file = /^(https?:|blob:|data:)/.test(src) ? src : staticFile(src);
  const early = Math.round(fps * 1.5);
  const placed = React.useMemo(() => placeCut(runOn(cut), fps).map((s, i) => ({ ...s, i })), [cut, fps]);
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {placed.filter((s) => frame >= s.start - early - 1 && frame < s.end + 1).map((s) => (
        <Sequence key={s.i} from={s.start} durationInFrames={s.end - s.start} premountFor={early} name={`${s.from.toFixed(1)}-${s.to.toFixed(1)} s`}>
          <OffthreadVideo
            src={file}
            trimBefore={(s.from + INSIDE) * fps}
            playbackRate={s.speed}
            volume={typeof volume === 'function' ? (f) => volume(s.start + f) : volume}
            style={{ width: '100%', height: '100%', objectFit: 'cover', ...style }}
          />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

/** Progress 0..1 of something that comes and goes within the spans, `inS` and `outS` seconds long at the ends. */
const presence = (frame: number, spans: readonly Span[], inF: number, outF: number, curveIn = ease.out, curveOut = ease.out) => {
  const s = spans.find((x) => frame >= x.start && frame < x.end);
  if (!s) return { p: 0, span: null };
  const half = (s.end - s.start) / 2;
  const a = at(frame, s.start, Math.min(inF, half), curveIn);
  const b = 1 - at(frame, s.end - Math.min(outF, half), Math.min(outF, half), curveOut);
  return { p: outF > 0 ? Math.min(a, b) : a, span: s };
};

/**
 * A point of the film's own frame (0..1) as a transform-origin. An export that lays the film out in another frame cuts
 * the picture's sides off, and says how in these variables; without them this is the point itself.
 */
const pointAt = (x: number, y: number) => {
  const side = (n: number, size: string, off: string) => `clamp(0%, ${n * 100}% * var(--film-${size}, 1) - var(--film-${off}, 0%), 100%)`;
  return `${side(x, 'wide', 'left')} ${side(y, 'high', 'top')}`;
};

/**
 * A push into the picture between two source seconds: it eases in over `into` seconds, holds, and eases back out over
 * the last `out` seconds. Wrap the footage; nest one in another for several. `x`, `y` (0..1 of the frame) is the point
 * the push goes to: it stays where it is, so an edge never shows. `out={0}` ends in a cut.
 */
export const Zoom: React.FC<{
  cut: readonly Segment[];
  from: number;
  to: number;
  scale?: number;
  x?: number;
  y?: number;
  into?: number;
  out?: number;
  children: React.ReactNode;
}> = ({ cut, from, to, scale = 1.35, x = 0.5, y = 0.5, into = 0.7, out = 0.7, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { p } = presence(frame, filmSpans(cut, from, to, fps), into * fps, out * fps, ease.glide, ease.glide);
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <AbsoluteFill style={{ transform: `scale(${logScale(1, scale, p)})`, transformOrigin: pointAt(x, y) }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Dark light behind white words: a tight edge for a white shirt, a wide one for a busy street. No box. */
const EDGE = '0 0 0.03em rgba(0,0,0,0.7), 0 0.03em 0.1em rgba(0,0,0,0.55), 0 0 0.6em rgba(0,0,0,0.5)';

/** What captions and titles share: sizes follow the frame's short side, the margin keeps clear of every edge. */
const useFrameSize = () => {
  const { width, height } = useVideoConfig();
  return { unit: Math.min(width, height) / 1080, tall: height > width, width, height };
};

type Look = {
  /** px on a 1080p frame; it follows the film's size. */
  size?: number;
  color?: string;
  font?: string;
  weight?: number;
  /** Anything else about the words: letterSpacing, textShadow, a background. */
  style?: React.CSSProperties;
};

/**
 * What is said, in short lines that follow the cut. White with a soft dark edge by default; `highlight` colours the word
 * being said. `y` is the height of the line's middle, 0..1 (0.86; 0.74 in a tall frame, clear of an app's buttons).
 */
export const Captions: React.FC<
  Look & {
    words: readonly Word[];
    cut: readonly Segment[];
    y?: number;
    /** Letters a line may hold (32; 20 in a tall frame). */
    maxChars?: number;
    highlight?: string;
  }
> = ({ words, cut, y, maxChars, highlight, size = 58, color = '#fff', font = fonts.inter, weight = 620, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { unit, tall } = useFrameSize();
  const chars = maxChars ?? (tall ? 20 : 32);
  const lines = React.useMemo(() => captionLines(words, cut, fps, { maxChars: chars }), [words, cut, fps, chars]);
  const line = lines.find((l) => frame >= l.start && frame < l.end);
  if (!line) return null;
  // the first line after a silence eases in; one that follows another replaces it on the word
  const follows = lines.some((l) => l !== line && Math.abs(l.end - line.start) < 1);
  const p = follows ? 1 : at(frame, line.start, 0.12 * fps);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: 'absolute',
          left: '8%',
          right: '8%',
          top: `${(y ?? (tall ? 0.74 : 0.86)) * 100}%`,
          transform: 'translateY(-50%)',
          textAlign: 'center',
          textWrap: 'balance',
          fontFamily: font,
          fontWeight: weight,
          fontSize: size * unit,
          lineHeight: 1.2,
          letterSpacing: '-0.012em',
          color,
          textShadow: EDGE,
          opacity: p,
          ...style,
        }}
      >
        {line.words.map((w, i) => (
          <React.Fragment key={i}>
            {i > 0 && ' '}
            <span style={highlight && frame >= w.start && frame < (line.words[i + 1]?.start ?? line.end) ? { color: highlight } : undefined}>{w.text}</span>
          </React.Fragment>
        ))}
      </div>
    </AbsoluteFill>
  );
};

const PLACES = {
  center: { alignItems: 'center', justifyContent: 'center', textAlign: 'center' },
  top: { alignItems: 'center', justifyContent: 'flex-start', textAlign: 'center' },
  bottom: { alignItems: 'center', justifyContent: 'flex-end', textAlign: 'center' },
  left: { alignItems: 'flex-start', justifyContent: 'center', textAlign: 'left' },
  'bottom-left': { alignItems: 'flex-start', justifyContent: 'flex-end', textAlign: 'left' },
  'top-left': { alignItems: 'flex-start', justifyContent: 'flex-start', textAlign: 'left' },
} as const;

/**
 * Words over the video between two source seconds. They rise in and leave quietly. `sub` is a smaller second line (a
 * name's role); a line break in `text` is kept. `shade` (0..1) dims the whole picture
 * while they are up.
 */
export const Title: React.FC<
  Look & {
    cut: readonly Segment[];
    from: number;
    to: number;
    text: string;
    sub?: string;
    place?: keyof typeof PLACES;
    shade?: number;
  }
> = ({ cut, from, to, text, sub, place = 'center', shade = 0, size = 112, color = '#fff', font = fonts.inter, weight = 560, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { unit, width, height } = useFrameSize();
  const { p, span } = presence(frame, filmSpans(cut, from, to, fps), 0.6 * fps, 0.3 * fps);
  if (!span) return null;
  const coming = 1 - at(frame, span.start, 0.8 * fps, ease.expoOut);
  const px = size * unit;
  const { textAlign, ...where } = PLACES[place];
  return (
    <AbsoluteFill style={{ ...where, padding: `${height * 0.09}px ${width * 0.08}px`, opacity: p, backgroundColor: shade > 0 ? `rgba(0,0,0,${shade})` : undefined }}>
      <div style={{ textAlign, transform: `translateY(${coming * 0.35 * px}px)` }}>
        <div style={{ whiteSpace: 'pre-line', textWrap: 'balance', fontFamily: font, fontWeight: weight, fontSize: px, lineHeight: 1.06, letterSpacing: '-0.025em', color, textShadow: EDGE, ...style }}>
          {text}
          {sub && <div style={{ fontSize: '0.42em', fontWeight: 480, lineHeight: 1.3, letterSpacing: '-0.01em', marginTop: '0.45em' }}>{sub}</div>}
        </div>
      </div>
    </AbsoluteFill>
  );
};
