// What lies over a person's own video, as a plain list in one place: src/films/main/layers.ts. The editor shows each one
// on its timeline and writes the same list, so a title can be moved by hand and by an agent alike.
import React from 'react';
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from 'remotion';
import { Title, Zoom } from './footage';
import { filmSpans, type Segment } from './footage-time';
import { fontOf, type Look, type LookFont } from './look';

type Base = {
  /** Never changes and never comes twice: it is how the editor finds the layer again. */
  id: string;
  /** What the person calls it. */
  name: string;
  /** Source seconds, so a layer stays on its moment when something before it is cut. */
  from: number;
  to: number;
  hidden?: boolean;
};
/** Words over the video. What is left out follows LOOK.titles. */
export type TitleLayer = Base & { kind: 'title'; text: string; sub?: string; place?: Look['titles']['place']; size?: number; color?: string; font?: LookFont; weight?: number; shade?: number };
/** A push into the picture, to the point `x`, `y` (0..1 of the frame). What is left out follows LOOK.zoom. */
export type ZoomLayer = Base & { kind: 'zoom'; x?: number; y?: number; scale?: number; into?: number; out?: number };
/** A picture or a chart of the film's own: `use` is its name in graphics.tsx, `values` are the props it gets. */
export type GraphicLayer<Use extends string = string> = Base & { kind: 'graphic'; use: Use; values?: Record<string, string | number | boolean> };
/** `Layer<keyof typeof GRAPHICS>` lets the type check find a graphic that has no component. */
export type Layer<Use extends string = string> = TitleLayer | ZoomLayer | GraphicLayer<Use>;

/** What a graphic gets beside its values: the frames since it came, which can be fractional, and how many it stays. */
export type GraphicTime = { frame: number; length: number };
export type Graphics = Record<string, React.ComponentType<any>>;

const Graphic: React.FC<{ layer: GraphicLayer; cut: readonly Segment[]; graphics: Graphics }> = ({ layer, cut, graphics }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const span = filmSpans(cut, layer.from, layer.to, fps).find((s) => frame >= s.start && frame < s.end);
  if (!Object.prototype.hasOwnProperty.call(graphics, layer.use)) throw new Error(`The graphic "${layer.name}" is not in the film: graphics.tsx has no ${layer.use}.`);
  const Drawn = graphics[layer.use];
  if (!span) return null;
  const length = span.end - span.start;
  // its own clock, so pieces of the kit inside it count from its first frame too
  return (
    <Sequence from={span.start} durationInFrames={length} layout="none" name={layer.name}>
      <Drawn {...layer.values} frame={frame - span.start} length={length} />
    </Sequence>
  );
};

/**
 * Draws the list: zooms round the footage inside it, titles and graphics over it, a later one on top. Captions go after
 * it, so they stay readable. Each layer carries its id, which is how the editor knows what was clicked.
 */
export const Layers: React.FC<{ layers: readonly Layer[]; cut: readonly Segment[]; look: Look; graphics?: Graphics; children: React.ReactNode }> = ({ layers, cut, look, graphics = {}, children }) => {
  const shown = layers.filter((l) => !l.hidden);
  const zoomed = shown.reduce<React.ReactNode>((inside, l) => {
    if (l.kind !== 'zoom') return inside;
    const { from, to, x, y, scale = look.zoom.scale, into = look.zoom.into, out = look.zoom.out } = l;
    return <Zoom cut={cut} {...{ from, to, x, y, scale, into, out }}>{inside}</Zoom>;
  }, children);
  return (
    <>
      {zoomed}
      {shown.map((l) => {
        if (l.kind === 'zoom') return null;
        if (l.kind === 'graphic') return <AbsoluteFill key={l.id} data-layer={l.id}><Graphic layer={l} cut={cut} graphics={graphics} /></AbsoluteFill>;
        const { from, to, text, sub, shade, place = look.titles.place, size = look.titles.size, color = look.titles.color, weight = look.titles.weight, font = look.titles.font } = l;
        return <AbsoluteFill key={l.id} data-layer={l.id}><Title cut={cut} {...{ from, to, text, sub, shade, place, size, color, weight }} font={fontOf(font)} /></AbsoluteFill>;
      })}
    </>
  );
};
