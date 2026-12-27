// LightReveal (a 3D model, enter): a thing stands in the dark; one light travels round it and finds its edge, then its form,
// and last the room comes up a little.
// Numbers (set by eye for this kit): 60 f; the light from 150 degrees (behind) to -38; the room from 0.01 to 0.28 over the last
// half.
// Caution: it needs a dark ground and a shape with an edge worth finding. A dark model needs more `bright`.
// Catalogue: ../catalog/object.ts; props and recipe: references/library-objects.md.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { ease, mix, type Ease } from '../../motion';
import { ModelView, type Model, type ModelPose, type ModelViewProps } from '../../model';
import { score } from '../../score';

export const LightReveal: React.FC<{
  model: Model;
  at?: number;
  dur?: number;
  /** Degrees round the model the light goes: 0 is from the lens, 180 from behind. */
  sweep?: [number, number];
  /** How strong the light and the room get. */
  bright?: number;
  room?: number;
  pose?: ModelPose;
  /** Degrees a second the model turns all the while. */
  drift?: number;
  curve?: Ease;
  ground?: string;
  id?: string;
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state'>>;
}> = ({ model, at = 0, dur = 60, sweep = [150, -38], bright = 2.4, room = 0.28, pose = { yaw: -26, dist: 5.2 }, drift = 3, curve = ease.glide, ground = '#08090C', id = 'light-reveal', view }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const S = score()
    .step('light', { at, dur, curve })
    .step('up', { at: '<', dur: dur * 0.35 })
    .step('room', { at: at + dur * 0.5, dur: dur * 0.6, curve: ease.inOut });
  return (
    <AbsoluteFill style={{ background: ground }}>
      <ModelView
        id={id}
        model={model}
        shadow={0.35}
        {...view}
        state={{ keyPitch: 28, ...pose, yaw: (pose.yaw ?? 0) + (drift * (f - at)) / fps, keyYaw: mix(S.p('light', f), ...sweep), key: bright * S.p('up', f), room: mix(S.p('room', f), 0.01, room) }}
      />
    </AbsoluteFill>
  );
};
