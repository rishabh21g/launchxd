// FlyThrough (a 3D scene, build / join): the lens travels a smooth path through a scene, past near things and to the one that
// matters, looking a little ahead of itself.
// Numbers (set by eye for this kit): 90 f over the whole path on an in-out, the look eased by the same curve; a 40 degree lens.
// Caution: give the path something close to pass, or it does not feel like travel; keep each stop outside every wall. Three to
// five stops. End where the next shot begins.
// Catalogue: ../catalog/camera.ts; props and recipe: references/library-camera.md.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import * as THREE from 'three';
import { ease, type Ease } from '../../motion';
import { ModelView, type Model, type ModelPose, type ModelViewProps } from '../../model';
import { score } from '../../score';

export type FlyStop = { eye: readonly [number, number, number]; look: readonly [number, number, number] };

/** Where the lens is and what it looks at, `p` (0..1) along the path: the speed is even between the stops. */
export const flyAt = (stops: readonly FlyStop[], p: number) => {
  if (stops.length < 2) throw new Error('FlyThrough needs two stops or more.');
  const curve = (key: 'eye' | 'look') => new THREE.CatmullRomCurve3(stops.map((s) => new THREE.Vector3(...s[key])), false, 'centripetal');
  const path = curve('eye');
  // both by the same share of the way, so the look belongs to the place
  const u = path.getUtoTmapping(Math.min(1, Math.max(0, p)), 0);
  const [e, l] = [path.getPoint(u), curve('look').getPoint(u)];
  return { eye: [e.x, e.y, e.z] as const, look: [l.x, l.y, l.z] as const };
};

export const FlyThrough: React.FC<{
  model: Model;
  /** In the fitted model's units (its longest side is `size`), from its middle. */
  stops: readonly FlyStop[];
  at?: number;
  dur?: number;
  curve?: Ease;
  size?: number;
  ground?: string;
  /** The strength of the room and the key, and where the key comes from. */
  light?: Pick<ModelPose, 'room' | 'key' | 'keyYaw' | 'keyPitch'>;
  id?: string;
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state' | 'size'>>;
}> = ({ model, stops, at = 0, dur = 90, curve = ease.inOut, size = 10, ground, light = { room: 0.4, key: 2, keyYaw: -62, keyPitch: 38 }, id = 'fly', view }) => {
  const f = useCurrentFrame();
  const p = score().step('fly', { at, dur, curve }).p('fly', f);
  return (
    <AbsoluteFill style={{ background: ground }}>
      <ModelView id={id} model={model} size={size} fov={40} shadow={0} {...view} state={{ ...light, ...flyAt(stops, p) }} />
    </AbsoluteFill>
  );
};
