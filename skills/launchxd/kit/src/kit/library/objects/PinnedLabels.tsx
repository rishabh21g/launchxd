// PinnedLabels (a 3D model, build): words with a fine line to a spot on a model. The line stays on its spot while the model
// turns, and the words stay level and still enough to read.
// Numbers (set by eye for this kit): a line draws in 12 f, its words follow 5 f later, labels 14 f apart; the text 34 px at
// 1080p.
// Caution: three or four at most, each said once. A label whose spot turns to the far side goes: keep the turn small.
// Catalogue: ../catalog/object.ts; props and recipe: references/library-objects.md.
import React, { useMemo } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { fonts } from '../../fonts';
import { glPoint } from '../../gl';
import { clamp, mix } from '../../motion';
import { ModelView, partBox, poseCamera, poseMatrix, poseSpot, spotSeen, type Model, type ModelPose, type ModelViewProps } from '../../model';
import { score } from '../../score';

export type PinnedLabel = {
  text: string;
  /**
   * `{ x, y }`: what is seen at this place of the frame (0..1) on the first frame, the easiest way: read it off a still.
   * Or the name of a part, or a spot in the fitted model's units from its middle.
   */
  on: { x: number; y: number } | string | readonly [number, number, number];
  /** Where the words stand: 0..1 of the frame. */
  x: number;
  y: number;
  /** The way the spot looks, so it can go when it turns away. Default: as its surface does, or to the front. */
  facing?: readonly [number, number, number];
};

export const PinnedLabels: React.FC<{
  model: Model;
  labels: readonly PinnedLabel[];
  at?: number;
  /** Frames between two labels. */
  each?: number;
  pose?: ModelPose;
  /** Degrees a second. */
  drift?: number;
  color?: string;
  line?: string;
  /** A thin edge round the line, so it is seen over a model of its own colour. */
  edge?: string;
  font?: string;
  fontSize?: number;
  weight?: number;
  size?: number;
  id?: string;
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state' | 'size' | 'width' | 'height'>>;
}> = ({ model, labels, at = 0, each = 14, pose = { yaw: -28, dist: 5.6 }, drift = 3, color = '#15171C', line = color, edge = 'rgba(255,255,255,0.8)', font = fonts.inter, fontSize = 34, weight = 500, size = 2, id = 'pinned', view }) => {
  const f = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const unit = Math.min(W, H) / 1080;
  const wanted = labels.map((l) => (JSON.stringify(l.on))).join('|');
  const spots = useMemo(
    () =>
      labels.map((l) => {
        if (typeof l.on === 'object' && 'x' in l.on) {
          const seen = spotSeen(model, pose, [l.on.x, l.on.y], { aspect: W / H, size, fov: view?.fov });
          if (!seen) throw new Error(`The label "${l.text}" points at the ground: nothing of the model is seen at ${l.on.x}, ${l.on.y} on its first frame.`);
          return seen;
        }
        if (typeof l.on !== 'string') return { spot: l.on, facing: null };
        // the near face of the part, not a point inside it
        const { box, middle } = partBox(model, l.on, size);
        return { spot: [middle[0], middle[1], box.max.z] as const, facing: null };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, wanted, size, W, H, view?.fov],
  );
  const S = score().step('line', { at, dur: 12, count: labels.length, each: (i) => i * each }).step('word', { at: '<+5', dur: 14, count: labels.length, each: (i) => i * each });
  const now = { ...pose, yaw: (pose.yaw ?? 0) + (drift * (f - at)) / fps };
  const camera = poseCamera(now, W / H, view?.fov);
  const turned = new THREE.Matrix3().getNormalMatrix(poseMatrix(now));
  return (
    <AbsoluteFill>
      <ModelView id={id} model={model} size={size} {...view} state={now} />
      {labels.map((l, i) => {
        const spot = poseSpot(now, spots[i].spot);
        const s = glPoint(camera, spot, W, H);
        const away = new THREE.Vector3(...(l.facing ?? spots[i].facing ?? [0, 0, 1])).applyMatrix3(turned).normalize().dot(camera.position.clone().sub(new THREE.Vector3(...spot)).normalize());
        const seen = s.behind ? 0 : clamp(away / 0.2);
        const [x, y] = [l.x * W, l.y * H];
        const p = S.p('line', f, i);
        const q = S.p('word', f, i);
        const left = x < s.x;
        return (
          <React.Fragment key={`${l.text}-${i}`}>
            <svg width={W} height={H} style={{ position: 'absolute', inset: 0, opacity: seen }}>
              <line x1={s.x} y1={s.y} x2={mix(p, s.x, x)} y2={mix(p, s.y, y)} stroke={edge} strokeWidth={5 * unit} strokeLinecap="round" />
              <line x1={s.x} y1={s.y} x2={mix(p, s.x, x)} y2={mix(p, s.y, y)} stroke={line} strokeWidth={2 * unit} />
              <circle cx={s.x} cy={s.y} r={6 * unit * p} fill={line} stroke={edge} strokeWidth={2 * unit * p} />
            </svg>
            <div style={{ position: 'absolute', left: x + (left ? -14 : 14) * unit, top: y, transform: `translate(${left ? '-100%' : '0'}, -50%) translateY(${(1 - q) * 10 * unit}px)`, opacity: q * seen, color, fontFamily: font, fontSize: fontSize * unit, fontWeight: weight, letterSpacing: '-0.015em', whiteSpace: 'nowrap' }}>{l.text}</div>
          </React.Fragment>
        );
      })}
    </AbsoluteFill>
  );
};
