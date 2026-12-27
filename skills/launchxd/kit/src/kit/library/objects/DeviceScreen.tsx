// DeviceScreen (a device, enter / build): a phone or a laptop turns toward the lens while its screen shows live interface: real
// type and controls, pinned to the four corners of the glass on every frame, so they stay sharp and can move.
// Numbers (set by eye for this kit): 40 f from 48 to 14 degrees; the lens closes from 6 to 4.6 units.
// Caution: the interface is drawn flat and then laid on the glass, so nothing can pass in front of the screen. Keep its last
// side within about 25 degrees when words on it must be read.
// Catalogue: ../catalog/object.ts; props and recipe: references/library-objects.md.
import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { glPoint } from '../../gl';
import { ease, type Ease } from '../../motion';
import { fitModel, ModelView, partNames, poseCamera, poseSpot, type Model, type ModelPose, type ModelViewProps } from '../../model';
import { quadMatrix } from '../../quad';
import { score } from '../../score';
import { DEVICE_SCREEN, deviceModel, type DeviceKind } from './_model';
import { betweenPoses } from './ModelTurn';

type Corner = [number, number, number];
/** The corners of a flat part, from its own shape: top left, top right, bottom right, bottom left as it is seen upright. */
const cornersOf = (model: Model, name: string, size: number): [Corner, Corner, Corner, Corner] => {
  const { group } = fitModel(model, { size });
  group.updateMatrixWorld(true);
  const o = group.getObjectByName(name) as THREE.Mesh | undefined;
  if (!o?.isMesh) throw new Error(`${model.file} has no flat part "${name}" for the screen. It has: ${partNames(model).slice(0, 30).join(', ') || 'no named parts'}.`);
  o.geometry.computeBoundingBox();
  const b = o.geometry.boundingBox as THREE.Box3;
  const s = b.getSize(new THREE.Vector3());
  // the flat side is the one it has the least of; the face is on the side its surface looks to
  const axes = (['x', 'y', 'z'] as const).slice().sort((p, q) => s[p] - s[q]);
  const mid = b.getCenter(new THREE.Vector3());
  const points = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([u, v]) => {
    const p = mid.clone();
    const [across, up] = axes[0] === 'z' ? (['x', 'y'] as const) : axes[0] === 'y' ? (['x', 'z'] as const) : (['z', 'y'] as const);
    p[across] += (u * s[across]) / 2;
    p[up] += ((axes[0] === 'y' ? -v : v) * s[up]) / 2;
    p.applyMatrix4(o.matrixWorld);
    return [p.x, p.y, p.z] as Corner;
  });
  return points as [Corner, Corner, Corner, Corner];
};

export const DeviceScreen: React.FC<{
  /** What is on the screen, laid out for `screen` px. */
  children: React.ReactNode;
  /** The layout size of the interface. Default: 390 px wide on a phone, 1280 on a laptop. */
  screen?: [number, number];
  /** The real device's file, with the name of its flat screen part in `part`; else a plain stand-in of this kind. */
  model?: Model;
  part?: string;
  device?: DeviceKind;
  color?: string;
  at?: number;
  dur?: number;
  from?: ModelPose;
  to?: ModelPose;
  curve?: Ease;
  drift?: number;
  /** Rounds the corners of the interface, in its own px. */
  radius?: number;
  size?: number;
  id?: string;
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state' | 'size' | 'width' | 'height'>>;
}> = ({ children, model, part = 'screen', device = 'phone', color, screen, at = 0, dur = 40, from = { yaw: 48, pitch: 8, dist: 6 }, to = { yaw: 14, pitch: 6, dist: 4.6 }, curve = ease.out, drift = -1.5, radius = device === 'phone' ? 44 : 10, size = 2, id = 'device', view }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const shown = useMemo(() => model ?? deviceModel(device, color), [model, device, color]);
  const corners = useMemo(() => cornersOf(shown, part, size), [shown, part, size]);
  const [w, h] = screen ?? (device === 'phone' ? [390, Math.round((390 * DEVICE_SCREEN.phone[1]) / DEVICE_SCREEN.phone[0])] : [1280, Math.round((1280 * DEVICE_SCREEN.laptop[1]) / DEVICE_SCREEN.laptop[0])]);
  if (f < at) return null;
  const p = score().step('turn', { at, dur, curve }).p('turn', f);
  const between = betweenPoses(from, to, p);
  const pose = { ...between, yaw: (between.yaw ?? 0) + (drift * (f - at)) / fps };
  const camera = poseCamera(pose, W / H, view?.fov);
  const [a, b, c, d] = corners.map((q) => glPoint(camera, poseSpot(pose, q), W, H));
  const matrix = quadMatrix(w, h, [a, b, c, d]);
  return (
    <AbsoluteFill>
      <ModelView id={`${id}-${device}`} model={shown} size={size} {...view} state={pose} />
      {matrix && (
        <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, transformOrigin: '0 0', transform: matrix, overflow: 'hidden', borderRadius: radius }}>{children}</div>
      )}
    </AbsoluteFill>
  );
};
