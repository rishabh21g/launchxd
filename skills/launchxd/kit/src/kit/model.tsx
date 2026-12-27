// A 3D model from a file (GLB or glTF, in public/models), lit and drawn by the kit's one shared renderer (gl.tsx).
//
//   const camera = useModel('models/camera/camera.gltf');       // null until it is there; the render waits for it
//   if (!camera) return null;
//   <ModelView id="camera" model={camera} state={{ yaw: mix(p, -40, 20), dist: 5 }} />
//
// Everything is posed from `state`, never from a clock. A model's own animation is posed the same way: `clip` at `time`.
import React, { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile, useVideoConfig } from 'remotion';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { clone as cloneRigged } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { GLView, orbitCamera, softStudio } from './gl';

export type Model = { file: string; scene: THREE.Group; clips: THREE.AnimationClip[] };

const url = (file: string) => (/^(https?:|blob:|data:|\/)/.test(file) ? file : staticFile(file));

/** One load a file, however many views and sheet cells ask for it. One that failed can be asked for again. */
const once = <T,>(load: (file: string) => Promise<T>) => {
  const going = new Map<string, Promise<T>>();
  const ready = new Map<string, T>();
  return {
    ready,
    get: (file: string) => {
      const now = going.get(file);
      if (now) return now;
      const next = load(file).then(
        (v) => (ready.set(file, v), v),
        (e) => {
          going.delete(file);
          throw e;
        },
      );
      going.set(file, next);
      return next;
    },
  };
};

const why = (file: string, e: unknown) => {
  const text = e instanceof Error ? e.message : String(e);
  if (/DRACO/i.test(text)) return `${file} is compressed with Draco, which the kit does not read. Export it again without Draco (Meshopt is fine).`;
  if (/KTX2|basis/i.test(text)) return `${file} has KTX2 textures, which the kit does not read. Export it again with JPG, PNG or WebP textures.`;
  return `The 3D file ${file} could not be read: ${text}. It belongs in public/, with its textures and .bin beside it as it came.`;
};

const models = once(async (file: string): Promise<Model> => {
  // a texture that is missing only warns, and the model would be drawn grey: count it as a fault
  const missing: string[] = [];
  const manager = new THREE.LoadingManager();
  manager.onError = (u) => missing.push(u.split('/').at(-1) ?? u);
  let got: GLTF;
  try {
    got = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).loadAsync(url(file));
  } catch (e) {
    throw new Error(why(file, e));
  }
  if (missing.length) throw new Error(why(file, `${[...new Set(missing)].join(', ')} is missing`));
  return { file, scene: got.scene, clips: got.animations };
});
const lights = once(async (file: string) => {
  try {
    const t = await new HDRLoader().loadAsync(url(file));
    t.mapping = THREE.EquirectangularReflectionMapping;
    return t;
  } catch (e) {
    throw new Error(why(file, e));
  }
});

function useLoaded<T>(store: ReturnType<typeof once<T>>, file: string | null): T | null {
  const [, again] = useState(0);
  const have = file === null ? null : (store.ready.get(file) ?? null);
  // taken on the first draw, or the frame could be shot before the file is asked for
  const [first] = useState(() => (file !== null && !have ? delayRender(`3D file ${file}`, { timeoutInMilliseconds: 120_000 }) : null));
  // effects run after the scene is drawn, so letting go here means the frame has the model on it
  useEffect(() => {
    const release = () => first !== null && continueRender(first);
    if (file === null || have) return void release();
    let on = true;
    const handle = delayRender(`3D file ${file}`, { timeoutInMilliseconds: 120_000 });
    release();
    store.get(file).then(
      () => on && again((n) => n + 1),
      (e) => on && cancelRender(e),
    );
    return () => {
      on = false;
      continueRender(handle);
    };
  }, [file, store, have, first]);
  return have;
}

/** A model in public/ (`models/lamp/lamp.glb`). Null while it loads: draw nothing then. A file that cannot be read stops the render and says why. */
export const useModel = (file: string) => useLoaded(models, file);
/** A light from a photographed room (`.hdr`, in public/), for `ModelView`'s `hdr`. Null while it loads, and for null. */
export const useHdr = (file: string | null) => useLoaded(lights, file);

/**
 * A copy of the model centred on the floor or on its middle, with its longest side `size` units. A copy, because one file
 * can stand in several scenes. `floor: true` puts its lowest point at y 0.
 */
export function fitModel(model: Model, { size = 2, floor = false }: { size?: number; floor?: boolean } = {}) {
  const inner = cloneRigged(model.scene);
  // its own materials, so a piece that fades one does not fade it in every scene
  inner.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
  });
  inner.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  if (box.isEmpty()) throw new Error(`${model.file} has no shape in it to show.`);
  const [middle, sides] = [box.getCenter(new THREE.Vector3()), box.getSize(new THREE.Vector3())];
  const k = size / Math.max(sides.x, sides.y, sides.z);
  const group = new THREE.Group();
  inner.position.sub(floor ? new THREE.Vector3(middle.x, box.min.y, middle.z) : middle);
  const scaled = new THREE.Group();
  scaled.scale.setScalar(k);
  scaled.add(inner);
  group.add(scaled);
  return { group, inner, size: sides.multiplyScalar(k) };
}

/** The named parts of a model, for labels and for taking it apart: print them once with `console.log(partNames(model))`. */
export const partNames = (model: Model) => {
  const out: string[] = [];
  model.scene.traverse((o) => void (o.name && out.push(o.name)));
  return out;
};

/** The middle of a named part and its box, in the fitted model's units: the spot for a label. */
export function partBox(model: Model, name: string, size = 2) {
  const { group } = fitModel(model, { size });
  group.updateMatrixWorld(true);
  const part = group.getObjectByName(name);
  if (!part) throw new Error(`${model.file} has no part "${name}". It has: ${partNames(model).slice(0, 30).join(', ') || 'no named parts'}.`);
  const box = new THREE.Box3().setFromObject(part);
  const c = box.getCenter(new THREE.Vector3());
  return { box, middle: [c.x, c.y, c.z] as [number, number, number] };
}

export type ModelPose = {
  /** Degrees. The model turns; the camera has `camYaw` and `pitch`. */
  yaw?: number;
  tilt?: number;
  roll?: number;
  x?: number;
  y?: number;
  z?: number;
  scale?: number;
  camYaw?: number;
  pitch?: number;
  dist?: number;
  /** What the camera looks at. */
  lookX?: number;
  lookY?: number;
  /** A free camera, in place of the orbit: where it stands and what it looks at. */
  eye?: readonly [number, number, number];
  look?: readonly [number, number, number];
  /** Seconds into the model's own animation `clip`. */
  time?: number;
  /** Light: the room's and the key's strength, and the way the key comes from in degrees (0 is from the lens). */
  room?: number;
  key?: number;
  keyYaw?: number;
  keyPitch?: number;
};

export type ModelWorld = { scene: THREE.Scene; group: THREE.Group; inner: THREE.Object3D; size: THREE.Vector3; key: THREE.DirectionalLight; mixer: THREE.AnimationMixer | null; shadow: (x: number, z: number, size?: number, opacity?: number) => void; rest: Map<THREE.Object3D, THREE.Vector3> };

const rad = THREE.MathUtils.degToRad;
export const POSE = { yaw: 0, tilt: 0, roll: 0, x: 0, y: 0, z: 0, scale: 1, camYaw: 0, pitch: 12, dist: 5, lookX: 0, lookY: 0, time: 0, room: 0.6, key: 1.6, keyYaw: -37, keyPitch: 50 } satisfies Required<Omit<ModelPose, 'eye' | 'look'>>;

/** The camera of a pose: the same one for the scene and for words pinned over it (with `glPoint`). */
export const poseCamera = (pose: ModelPose, aspect: number, fov = 32) => {
  const p = { ...POSE, ...pose };
  if (pose.eye) {
    const cam = new THREE.PerspectiveCamera(fov, aspect, 0.02, 200);
    cam.position.set(...pose.eye);
    cam.lookAt(...(pose.look ?? [0, 0, 0]));
    cam.updateMatrixWorld();
    return cam;
  }
  return orbitCamera({ yaw: p.camYaw, pitch: p.pitch, dist: p.dist, tx: p.lookX, ty: p.lookY }, aspect, fov);
};
/** Where a spot on the model is in the scene, for a pose. The spot is in the fitted model's units, from its middle. */
export const poseMatrix = (pose: ModelPose) => {
  const p = { ...POSE, ...pose };
  return new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(p.tilt), rad(p.yaw), rad(p.roll), 'YXZ')), new THREE.Vector3(p.scale, p.scale, p.scale));
};
export const poseSpot = (pose: ModelPose, [x, y, z]: readonly [number, number, number]): [number, number, number] => {
  const v = new THREE.Vector3(x, y, z).applyMatrix4(poseMatrix(pose));
  return [v.x, v.y, v.z];
};

/**
 * The spot of the model that is seen at a place of the frame (0..1 across and down) in a pose, and the way its surface looks
 * there: point at a thing in a still, and have where it is. Null where the ground is seen.
 */
export function spotSeen(model: Model, pose: ModelPose, [x, y]: readonly [number, number], { aspect = 16 / 9, size = 2, fov = 32 } = {}) {
  const { group } = fitModel(model, { size });
  const placed = poseMatrix(pose);
  placed.decompose(group.position, group.quaternion, group.scale);
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(2 * x - 1, 1 - 2 * y), poseCamera(pose, aspect, fov));
  const hit = ray.intersectObject(group, true)[0];
  if (!hit) return null;
  const spot = hit.point.applyMatrix4(placed.clone().invert());
  const out = (hit.face?.normal ?? new THREE.Vector3(0, 0, 1)).clone().transformDirection(hit.object.matrixWorld).transformDirection(placed.clone().invert());
  return { spot: [spot.x, spot.y, spot.z] as [number, number, number], facing: [out.x, out.y, out.z] as [number, number, number] };
}

export type ModelViewProps = {
  /** One id for each different look of a model in a film: its scene is built once and kept. */
  id: string;
  model: Model;
  state: ModelPose;
  /** Its longest side, in units. The default camera stands 5 away. */
  size?: number;
  fov?: number;
  /** A room's light from useHdr, in place of the soft studio. */
  hdr?: THREE.Texture | null;
  /** The contact shadow under it; 0 for none (a thing that floats, or lies over a video). */
  shadow?: number;
  /** The colour of the ground, which the shadow takes. */
  tint?: string;
  toneMapping?: 'aces' | 'neutral' | 'none';
  /** The name of one of the model's own animations; `state.time` poses it. */
  clip?: string;
  /** Changes the scene once: a colour, a material, a part hidden. Give a new `id` when it changes. */
  prepare?: (w: ModelWorld) => void;
  /** Poses more than `state` can, from `extra` (plain numbers): parts moved, a light added in `prepare`. */
  pose?: (w: ModelWorld, extra: Record<string, number>) => void;
  extra?: Record<string, number>;
  width?: number;
  height?: number;
  ss?: number;
  style?: React.CSSProperties;
};

const TONES = { aces: THREE.ACESFilmicToneMapping, neutral: THREE.NeutralToneMapping, none: THREE.NoToneMapping };

/** A model in soft light, posed by `state`. Its ground is whatever lies under it on the page. */
export const ModelView: React.FC<ModelViewProps> = ({ id, model, state, size = 2, fov = 32, hdr = null, shadow = 0.5, tint = '#000000', toneMapping = 'neutral', clip, prepare, pose, extra = {}, width, height, ss = 1.25, style }) => {
  const frame = useVideoConfig();
  const [w, h] = [width ?? frame.width, height ?? frame.height];
  const build = (r: THREE.WebGLRenderer): ModelWorld => {
    const scene = new THREE.Scene();
    const fitted = fitModel(model, { size });
    const studio = softStudio(r, scene, { key: 0, floorY: -fitted.size.y / 2, tint, shadowOpacity: shadow });
    if (hdr) {
      const pm = new THREE.PMREMGenerator(r);
      scene.environment = pm.fromEquirectangular(hdr).texture;
      pm.dispose();
    }
    const key = new THREE.DirectionalLight(0xffffff, POSE.key);
    scene.add(key, fitted.group);
    let mixer: THREE.AnimationMixer | null = null;
    if (clip) {
      const found = THREE.AnimationClip.findByName(model.clips, clip);
      if (!found) throw new Error(`${model.file} has no animation "${clip}". It has: ${model.clips.map((c) => c.name).join(', ') || 'none'}.`);
      mixer = new THREE.AnimationMixer(fitted.inner);
      mixer.clipAction(found).play();
    }
    const foot = 1.6 * Math.max(fitted.size.x, fitted.size.z);
    const place = studio.shadow(0, 0, foot, shadow);
    const rest = new Map<THREE.Object3D, THREE.Vector3>();
    fitted.inner.traverse((o) => rest.set(o, o.position.clone()));
    const world: ModelWorld = { scene, ...fitted, key, mixer, rest, shadow: (x, z, s = foot, o = shadow) => place(x, z, s, o) };
    prepare?.(world);
    return world;
  };
  const draw = (world: ModelWorld, s: { pose: ModelPose; extra: Record<string, number>; tone: number; fov: number }, r: THREE.WebGLRenderer, pw: number, ph: number) => {
    const p = { ...POSE, ...s.pose };
    // the renderer is shared: another view may have left its own
    r.toneMapping = s.tone as THREE.ToneMapping;
    r.toneMappingExposure = 1;
    poseMatrix(p).decompose(world.group.position, world.group.quaternion, world.group.scale);
    world.scene.environmentIntensity = p.room;
    world.key.intensity = p.key;
    world.key.position.set(8 * Math.sin(rad(p.keyYaw)) * Math.cos(rad(p.keyPitch)), 8 * Math.sin(rad(p.keyPitch)), 8 * Math.cos(rad(p.keyYaw)) * Math.cos(rad(p.keyPitch)));
    world.mixer?.setTime(p.time);
    // the shadow lets go of a thing that rises
    const up = Math.max(0, p.y) / Math.max(0.001, world.size.y);
    world.shadow(p.x, p.z, undefined, shadow * Math.max(0, 1 - 2 * up));
    pose?.(world, s.extra);
    r.render(world.scene, poseCamera(p, pw / ph, s.fov));
  };
  // rounded, so that a frame is drawn again only when something moved enough to see
  const tidy = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(5) : v]));
  return <GLView id={`${id}:${model.file}`} build={build} draw={draw} state={{ pose: tidy(state) as ModelPose, extra: tidy(extra) as Record<string, number>, tone: TONES[toneMapping], fov }} width={w} height={h} ss={ss} style={style} />;
};
