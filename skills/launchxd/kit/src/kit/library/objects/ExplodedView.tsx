// ExplodedView (a 3D model, build): the parts of a model leave each other along one line, one after the other, wait to be
// read, and close again in the order that shows how it goes together.
// Numbers (set by eye for this kit): each part 26 f, 4 f after the one before; open for 40 f; closing in 22 f a part.
// Caution: the file must have named parts (`partNames(model)` lists them). Show only parts that explain the point; the others
// stay together with the first.
// Catalogue: ../catalog/object.ts; props and recipe: references/library-objects.md.
import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { ease, type Ease } from '../../motion';
import { ModelView, partNames, type Model, type ModelPose, type ModelViewProps, type ModelWorld } from '../../model';
import { score } from '../../score';

/** Its steps, for sounds and labels: `open` and `close` are rows with an item a part. */
export const explodeScore = (parts: number, { at = 0, dur = 26, each = 4, hold = 40, closing = 22, close = true, curve = ease.out as Ease } = {}) => {
  const s = score().step('open', { at, dur, count: parts, each: (i) => i * each, curve }).label('read').step('close', { at: `open>+${hold}`, dur: closing, count: parts, each: (i) => i * each, curve: ease.inOut });
  return { ...s, close, length: close ? s.length : s.end('open') };
};

export const ExplodedView: React.FC<{
  model: Model;
  /** Their names, from the one that leaves first, and how far each goes, in units of the fitted model. */
  parts: ReadonlyArray<{ name: string; by: readonly [number, number, number] }>;
  at?: number;
  dur?: number;
  each?: number;
  hold?: number;
  closing?: number;
  /** False leaves it open. */
  close?: boolean;
  curve?: Ease;
  pose?: ModelPose;
  drift?: number;
  id?: string;
  view?: Partial<Omit<ModelViewProps, 'id' | 'model' | 'state' | 'pose' | 'extra'>>;
}> = ({ model, parts, at = 0, dur, each, hold, closing, close = true, curve, pose = { yaw: -52, pitch: 16, dist: 6.6 }, drift = 2, id = 'exploded', view }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const S = explodeScore(parts.length, { at, close, ...(dur === undefined ? {} : { dur }), ...(each === undefined ? {} : { each }), ...(hold === undefined ? {} : { hold }), ...(closing === undefined ? {} : { closing }), ...(curve ? { curve } : {}) });
  // the last to leave is the first to come home
  const out = (i: number) => S.p('open', f, i) * (close ? 1 - S.p('close', f, parts.length - 1 - i) : 1);
  const place = (w: ModelWorld, extra: Record<string, number>) => {
    parts.forEach(({ name, by }, i) => {
      const o = w.inner.getObjectByName(name);
      const home = o && w.rest.get(o);
      if (!o?.parent || !home) throw new Error(`${model.file} has no part "${name}". It has: ${partNames(model).slice(0, 30).join(', ') || 'no named parts'}.`);
      // `by` is in the fitted model's directions; the part sits in its parent's
      const toParent = new THREE.Matrix4().copy(w.group.matrixWorld).invert().multiply(o.parent.matrixWorld).invert();
      const zero = new THREE.Vector3().applyMatrix4(toParent);
      const p = extra[`p${i}`];
      o.position.copy(home).add(new THREE.Vector3(by[0] * p, by[1] * p, by[2] * p).applyMatrix4(toParent).sub(zero));
    });
  };
  return (
    <AbsoluteFill>
      <ModelView id={id} model={model} {...view} pose={place} extra={Object.fromEntries(parts.map((_, i) => [`p${i}`, out(i)]))} state={{ ...pose, yaw: (pose.yaw ?? 0) + (drift * (f - at)) / fps }} />
    </AbsoluteFill>
  );
};
