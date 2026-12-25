// What master.mjs renders: the film at 60 pictures a second (or up to 120), though it is written for fewer. The film keeps its own clock
// (its frame numbers, its fps) and is asked for the moments between its frames, so no timing in it changes.
import React from 'react';
import { Composition, getInputProps, Internals, registerRoot, Sequence, useCurrentFrame } from 'remotion';
import { FILMS } from '../src/films';

type Props = { film?: string; range?: [number, number]; /** runs of pictures to draw, first and last */ runs?: [number, number][]; samples?: number; /** pictures a second to come as near to as the film can, from below */ aim?: number; /** the film's own frame rate instead */ own?: boolean };
const { film: id = 'main', range, runs, samples = 1, aim = 60, own } = getInputProps() as Props;
const film = FILMS[id];
if (!film) throw new Error(`no film named ${id} in src/films.ts`);

/** Pictures per film frame: 30 fps gives 60, 24 gives 48, 60 stays. Aiming for 120: 30 and 24 give 120, 25 gives 100. */
const times = own ? 1 : Math.max(1, Math.floor(aim / film.fps));
/** How much of a picture's time the shutter is open: half, as on a film camera. */
const SHUTTER = 0.5;
const [first, last] = range ?? [0, film.duration - 1];
const pictures = (runs ?? [[0, (last - first + 1) * times - 1]]).flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i));

const I = Internals as any;
const Master: React.FC = () => {
  const n = useCurrentFrame();
  const at = first + (pictures[Math.floor(n / samples)] + (SHUTTER * (n % samples)) / samples) / times;
  const timeline = React.useContext(I.TimelineContext) as any;
  const manager = React.useContext(I.CompositionManager) as any;
  const video = I.useVideo();
  const clock = React.useMemo(() => ({ ...timeline, frame: { ...timeline.frame, [video.id]: at } }), [timeline, video.id, at]);
  // one frame longer than the film, or Remotion stops the clock at the last whole frame; the Sequence gives the true length
  const rated = React.useMemo(() => ({ ...manager, currentCompositionMetadata: { ...manager.currentCompositionMetadata, fps: film.fps, durationInFrames: film.duration + 1, width: video.width, height: video.height } }), [manager, video.width, video.height]);
  const Film = film.component;
  return (
    <I.CompositionManager.Provider value={rated}>
      <I.VideoProvider>
        <I.TimelineContext.Provider value={clock}>
          <I.AbsoluteTimeContext.Provider value={clock}>
            <Sequence layout="none" durationInFrames={film.duration}>
              <Film />
            </Sequence>
          </I.AbsoluteTimeContext.Provider>
        </I.TimelineContext.Provider>
      </I.VideoProvider>
    </I.CompositionManager.Provider>
  );
};

const size = { width: film.width ?? 1920, height: film.height ?? 1080 };
registerRoot(() => (
  <>
    <Composition id="Master" component={Master} durationInFrames={pictures.length * samples} fps={film.fps * times} {...size} />
    <Composition id="Sound" component={film.component} durationInFrames={film.duration} fps={film.fps} {...size} />
  </>
));
