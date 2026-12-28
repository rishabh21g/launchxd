// What thumbs.mjs renders: every thumbnail in src/thumbs, in every shape.
import React from 'react';
import { Composition, registerRoot, Still } from 'remotion';
import { FILMS } from '../src/films';
import { SHAPES, type Shape, type Thumbs } from '../src/kit/thumb';
import { THUMBS } from '../src/thumbs';

const all: Thumbs = THUMBS;
const film: { width?: number; height?: number; fps?: number } = FILMS.main ?? Object.values(FILMS)[0] ?? {};
/** Not drawn: how thumbs.mjs hears what there is, and which shape the film has. */
const facts = { width: film.width ?? 1920, height: film.height ?? 1080, ideas: Object.fromEntries(Object.entries(all).map(([id, t]) => [id, t.idea])) };

registerRoot(() => (
  <>
    <Still id="facts" component={() => null} width={16} height={16} defaultProps={facts} />
    {Object.entries(all).flatMap(([id, { component: Thumb }]) =>
      (Object.keys(SHAPES) as Shape[]).map((shape) => {
        const size = SHAPES[shape];
        // not a Still, which runs at 1 fps: a scene of the film counts its seconds in the film's own frames
        return <Composition key={`${id}-${shape}`} id={`${id}-${shape}`} component={() => <Thumb shape={shape} {...size} />} {...size} fps={film.fps ?? 30} durationInFrames={1} />;
      }),
    )}
  </>
));
