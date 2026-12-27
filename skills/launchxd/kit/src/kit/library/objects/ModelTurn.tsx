// ModelTurn (a 3D model, enter / build / idle): a model turns from one side to its best one, settles long and keeps turning
// very slowly, so it never stands dead.
// Numbers (set by eye for this kit, a start and not a rule): 48 f from -70 to -24 degrees, the lens closing from 6.4 to 5.2
// units, then 2 degrees a second.
// Caution: choose `to` so the side that explains the product faces the lens. One model a shot; software GL is slow.
// Catalogue: ../catalog/object.ts; props and recipe: references/library-objects.md.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { ease, logScale, mix, type Ease } from '../../motion';
import { ModelView, type Model, type ModelPose, type ModelViewProps } from '../../model';
import { score } from '../../score';

export const ModelTurn: React.FC<{
  model: Model;
  at?: number;
  /** Frames of the turn. */
  dur?: number;
  /** The first and the best side: any part of a pose. What `to` leaves out it takes from `from`. */
  from?: ModelPose;
  to?: ModelPose;
  curve?: Ease;
  /** Degrees a second it goes on turning; 0 to hold still. */
  drift?: number;
  id?: string;
  /** Light, size, shadow and material: everything ModelView takes. */
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state'>>;
}> = ({ model, at = 0, dur = 48, from = { yaw: -70, dist: 6.4 }, to = { yaw: -24, dist: 5.2 }, curve = ease.out, drift = 2, id = 'model-turn', view }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (f < at) return null;
  const p = score().step('turn', { at, dur, curve }).p('turn', f);
  const pose = betweenPoses(from, to, p);
  return (
    <AbsoluteFill>
      <ModelView id={id} model={model} {...view} state={{ ...pose, yaw: (pose.yaw ?? 0) + (drift * (f - at)) / fps }} />
    </AbsoluteFill>
  );
};

/** A pose between two: angles and places in a straight line, the distance by a constant ratio, as a zoom looks even. */
export const betweenPoses = (from: ModelPose, to: ModelPose, p: number): ModelPose => {
  const out: Record<string, unknown> = { ...from, ...to };
  for (const k of Object.keys(to) as Array<keyof ModelPose>) {
    const [a, b] = [from[k], to[k]];
    if (typeof a === 'number' && typeof b === 'number') out[k] = k === 'dist' && a > 0 && b > 0 ? logScale(a, b, p) : mix(p, a, b);
  }
  return out as ModelPose;
};
