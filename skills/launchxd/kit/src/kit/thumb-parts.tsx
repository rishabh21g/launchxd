// What a thumbnail is made of: one real picture, kept whole, and a few quiet words. Shot is the picture, ThumbWords the words.
// Nothing here draws a glow, an outline, a sticker edge or a new place round a person: light that was there looks true.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, Freeze, Img, Sequence, staticFile } from 'remotion';
import { fonts } from './fonts';

type Size = { width: number; height: number };
/** A photo's grade. 0 leaves a value alone; most pictures want 0.1 to 0.4. `warmth` runs from -1 to 1. */
export type PhotoGrade = { exposure?: number; contrast?: number; warmth?: number; saturation?: number; fade?: number };

const Grade: React.FC<{ id: string } & PhotoGrade> = ({ id, exposure = 0, contrast = 0, warmth = 0, saturation = 0, fade = 0 }) => {
  // an S curve round the middle, as in a photo editor: whites and blacks bend instead of clipping
  const table = (gain: number) =>
    Array.from({ length: 33 }, (_, i) => {
      const x = Math.min(1, (i / 32) ** (1 / (1 + exposure)) * gain);
      const s = x * x * (3 - 2 * x);
      return (fade * 0.12 + (1 - fade * 0.12) * (x + (s - x) * contrast)).toFixed(4);
    }).join(' ');
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }}>
      <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values={String(1 + saturation)} />
        <feComponentTransfer>
          <feFuncR type="table" tableValues={table(1 + warmth * 0.09)} />
          <feFuncG type="table" tableValues={table(1)} />
          <feFuncB type="table" tableValues={table(1 - warmth * 0.12)} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
};

/**
 * A real frame or photo, whole. `focus` is a point in the picture and `at` where it goes in the thumbnail, both [x, y] from
 * 0 to 1; `zoom` 1 just covers the thumbnail. The picture always reaches every edge, so `at` is kept to when it can be.
 *
 * With `cut` and `room` (cut.py writes both) what is behind the person goes a little out of focus, and `children` stand
 * between the two: words behind a head. The person stays where the camera saw them.
 * `dim` darkens what is behind them only, and `shade` lets one side fall off for the words.
 */
export const Shot: React.FC<Size & { src: string; source: [number, number]; focus?: [number, number]; at?: [number, number]; zoom?: number; flip?: boolean; grade?: PhotoGrade; cut?: string; room?: string; /** 0 to 1: about 0.25 looks like a better lens, more looks like a filter */ depth?: number; dim?: number; shade?: { from: 'left' | 'right' | 'top' | 'bottom'; color: string; to?: number; by?: number }; children?: React.ReactNode }> = ({ src, width, height, source: [sw, sh], focus = [0.5, 0.5], at = [0.5, 0.5], zoom = 1, flip = false, grade, cut, room, depth = 0.25, dim = 0, shade, children }) => {
  const id = `shot${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const scale = Math.max(width / sw, height / sh) * Math.max(1, zoom);
  const [w, h] = [sw * scale, sh * scale];
  const place = (a: number, f: number, box: number, size: number) => Math.min(0, Math.max(box - size, a * box - f * size));
  const pic: React.CSSProperties = { position: 'absolute', left: place(at[0], flip ? 1 - focus[0] : focus[0], width, w), top: place(at[1], focus[1], height, h), width: w, height: h, maxWidth: 'none', transform: flip ? 'scaleX(-1)' : undefined };
  const photo = grade ? `url(#${id})` : '';
  const layered = cut && room;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', background: '#000' }}>
      {grade && <Grade id={id} {...grade} />}
      {/* a blur fades out at the picture's own edge, so a blurred room is drawn a little larger than the frame */}
      <Img src={staticFile(layered ? room : src)} style={{ ...pic, transform: `${flip ? 'scaleX(-1) ' : ''}scale(${layered ? 1 + depth * 0.12 : 1})`, filter: `${photo} ${layered && depth ? `blur(${depth * 0.02 * Math.min(width, height)}px)` : ''} ${dim ? `brightness(${1 - dim})` : ''}`.trim() || undefined }} />
      {shade && <AbsoluteFill style={{ background: `linear-gradient(to ${{ left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[shade.from]}, ${shade.color}, ${shade.color} ${(shade.to ?? 0.6) * 35}%, transparent ${(shade.to ?? 0.6) * 100}%)`, opacity: shade.by ?? 1 }} />}
      {children}
      {layered && <Img src={staticFile(cut)} style={{ ...pic, filter: photo || undefined }} />}
    </AbsoluteFill>
  );
};

/**
 * A few quiet words, one string per line. `size` is the height of the letters' line, 0 to 1 of the short side. One family,
 * one weight, one colour; `*stars*` give one word the accent. No box, no outline, no shadow: when they cannot be read, the
 * picture behind them is wrong. `x`, `y` is where the block's corner (or its middle, by `align`) stands, 0 to 1.
 */
export const ThumbWords: React.FC<Size & { lines: string[]; x: number; y: number; size?: number; align?: 'left' | 'center' | 'right'; font?: string; weight?: number; color?: string; accent?: string; tracking?: number; leading?: number; /** the widest the block may be, 0 to 1 of the width: it gets smaller to fit */ most?: number }> = ({ lines, width, height, x, y, size = 0.17, align = 'left', font = fonts.serif, weight = 600, color = '#16130f', accent, tracking = -0.03, leading = 0.98, most = 0.9 }) => {
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const [wait] = useState(() => delayRender('Fitting the words'));
  useLayoutEffect(() => {
    void document.fonts
      .load(`${weight} 100px ${font}`, lines.join(' '))
      .then((faces) => {
        // the browser would quietly draw another typeface
        if (!faces.length) throw new Error(`The font "${font}" is not loaded. Import its package, or load its file as the film does.`);
        setFit(Math.min(1, (most * width) / Math.max(1, box.current?.offsetWidth ?? 1)));
        requestAnimationFrame(() => continueRender(wait));
      })
      .catch((error) => cancelRender(error));
    // measured once: a still has one state
  }, []);
  return (
    <div ref={box} style={{ position: 'absolute', left: x * width, top: y * height, width: 'max-content', transform: `translateX(${{ left: 0, center: -50, right: -100 }[align]}%)`, textAlign: align, fontFamily: font, fontWeight: weight, fontSize: size * Math.min(width, height) * (fit ?? 1), letterSpacing: `${tracking}em`, lineHeight: leading, color, whiteSpace: 'nowrap', fontKerning: 'normal', visibility: fit ? 'visible' : 'hidden' }}>
      {lines.map((l, i) => (
        <div key={i}>{l.split('*').map((t, j) => (j % 2 ? <span key={j} style={{ color: accent }}>{t}</span> : t))}</div>
      ))}
    </div>
  );
};

/**
 * A scene of the film itself, stopped at one of its frames and staged again: its windows, objects and type are already drawn
 * in the video's own look. The scene believes that it fills a film of `film` size. `at` is where the point `focus` of the
 * scene goes, both 0 to 1, and `zoom` 1 is as wide as the thumbnail: 1.4 to 2.5 makes a window readable on a phone.
 */
export const Scene: React.FC<Size & { frame: number; film?: [number, number]; focus?: [number, number]; at?: [number, number]; zoom?: number; turn?: number; children: React.ReactNode }> = ({ width, height, frame, film: [fw, fh] = [1920, 1080], focus = [0.5, 0.5], at = [0.5, 0.5], zoom = 1, turn = 0, children }) => {
  const s = (width / fw) * zoom;
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <div style={{ position: 'absolute', width: fw, height: fh, left: at[0] * width - focus[0] * fw, top: at[1] * height - focus[1] * fh, transformOrigin: `${focus[0] * 100}% ${focus[1] * 100}%`, transform: `scale(${s}) rotate(${turn}deg)` }}>
        <Sequence width={fw} height={fh}>
          <Freeze frame={frame}>{children}</Freeze>
        </Sequence>
      </div>
    </AbsoluteFill>
  );
};

/** Someone from the video, cut out with cut.py, in front of the film's own ground. `face` is the middle of their face in the frame, `at` where it goes, and `zoom` 1 draws the frame as wide as the thumbnail. They stand lower than asked when their cut edge would show at the foot. */
export const Person: React.FC<Size & { src: string; source: [number, number]; face: [number, number]; at: [number, number]; zoom?: number; grade?: PhotoGrade }> = ({ src, width, height, source: [sw, sh], face, at, zoom = 1, grade }) => {
  const id = `person${React.useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [w, h] = [width * zoom, (width * zoom * sh) / sw];
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      {grade && <Grade id={id} {...grade} />}
      <Img src={staticFile(src)} style={{ position: 'absolute', maxWidth: 'none', width: w, height: h, left: at[0] * width - face[0] * w, top: Math.max(height - h, at[1] * height - face[1] * h), filter: grade ? `url(#${id})` : undefined }} />
    </AbsoluteFill>
  );
};
