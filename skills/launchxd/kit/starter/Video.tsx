// The film: a person's own video, edited. What plays is in cut.ts (source seconds); what lies over it is here.
// Colours, grade, caption and title looks, zoom strength and music level are in look.ts: change them there.
// Read footage/NOTES.md and references/footage.md first. Every time is a SOURCE second: it stays on its moment when
// something else is cut. Compare frames with >= and <, never ===: the final is drawn between whole frames too.
import React from 'react';
import { AbsoluteFill } from 'remotion';
import { Captions, cutFrames, filmFps, fontOf, Footage, gradeFilter } from '../../kit';
import { CUT, SOURCE } from './cut';
import { LOOK } from './look';
// what is said, for the captions
import words from './words.json';

const FPS = filmFps(SOURCE.fps);
const { show, font, highlight, y, ...captions } = LOOK.captions;

export const Film: React.FC = () => (
  <AbsoluteFill>
    {/* ZOOMS wrap the footage: <Zoom cut={CUT} from={4.2} to={7} {...LOOK.zoom} x={0.5} y={0.4}> ... </Zoom> */}
    <Footage src={SOURCE.src} cut={CUT} volume={SOURCE.sound ? 1 : 0} style={{ filter: gradeFilter(LOOK.grade) }} />

    {/* TITLES and pictures over the video go here, the last one on top. Nothing yet: add what is asked for. */}

    {/* CAPTIONS: LOOK.captions.show turns them on */}
    {show && words.length > 0 && <Captions words={words} cut={CUT} {...captions} font={fontOf(font)} highlight={highlight ?? undefined} y={y ?? undefined} />}
  </AbsoluteFill>
);

export const duration = cutFrames(CUT, FPS);

// Every join, as the first frame after it: `frames.mjs joins` shows the frames round each. It reads plain arithmetic only.
export const JOINS: number[] = CUT.slice(1).map((_, i) => Math.round(CUT.slice(0, i + 1).reduce((s, c) => s + (c.to - c.from) / (c.speed ?? 1), 0) * (SOURCE.fps >= 50 ? 60 : 30)));
