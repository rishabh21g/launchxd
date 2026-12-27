// Two models built in code, so the 3D pieces can be seen without a download: a desk speaker in named parts, and a phone or
// laptop with a named screen. They are stand-ins. A film shows the real product's own file (useModel).
import * as THREE from 'three';
import { glRoundedBox } from '../../gl';
import type { Model } from '../../model';

const paint = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4, ...o });
const part = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, [x, y, z]: [number, number, number]) => {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.position.set(x, y, z);
  return m;
};
const facing = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);

/** A desk speaker: `shell`, `board`, `magnet`, `cone`, `ring`, `grille`, back to front. */
export const speakerModel = (color = '#D9DEE7', accent = '#2F6BFF'): Model => {
  const scene = new THREE.Group();
  const holes = new THREE.Group();
  holes.name = 'grille';
  holes.position.set(0, 0, 0.35);
  const bar = glRoundedBox(1.32, 0.034, 0.05, 0.016, 3);
  for (let i = -8; i <= 8; i++) {
    const m = new THREE.Mesh(bar, paint('#8D97A8', { roughness: 0.6 }));
    const y = i * 0.078;
    m.position.set(0, y, 0);
    m.scale.x = Math.sqrt(Math.max(0.02, 1 - (y / 0.67) ** 2));
    holes.add(m);
  }
  scene.add(
    part('shell', glRoundedBox(1.8, 1.8, 0.8, 0.26, 8), paint(color), [0, 0, -0.1]),
    part('board', glRoundedBox(1.0, 1.0, 0.05, 0.05, 3), paint('#1D5C4B', { roughness: 0.7 }), [0, 0, 0.02]),
    part('magnet', facing(new THREE.CylinderGeometry(0.36, 0.36, 0.14, 56)), paint('#3B404A', { metalness: 0.6, roughness: 0.35 }), [0, 0, 0.13]),
    part('cone', facing(new THREE.CylinderGeometry(0.64, 0.26, 0.16, 72, 1, false)), paint('#20242C', { roughness: 0.85, clearcoat: 0 }), [0, 0, 0.235]),
    part('ring', new THREE.TorusGeometry(0.71, 0.045, 20, 96), paint(accent, { roughness: 0.35 }), [0, 0, 0.32]),
    holes,
  );
  return { file: 'speaker (built in code)', scene, clips: [] };
};

/** A plate with round corners and a small bevel, standing on its edge: `r` is the corner as the lens sees it. */
const plate = (w: number, h: number, d: number, r: number) => {
  const b = Math.min(0.018, d / 3);
  const [x, y, q] = [w / 2 - b, h / 2 - b, r - b];
  const s = new THREE.Shape();
  s.moveTo(-x + q, -y).lineTo(x - q, -y).absarc(x - q, -y + q, q, -Math.PI / 2, 0, false).lineTo(x, y - q).absarc(x - q, y - q, q, 0, Math.PI / 2, false).lineTo(-x + q, y).absarc(-x + q, y - q, q, Math.PI / 2, Math.PI, false).lineTo(-x, -y + q).absarc(-x + q, -y + q, q, Math.PI, Math.PI * 1.5, false);
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 20 }).translate(0, 0, -(d - 2 * b) / 2);
};

export type DeviceKind = 'phone' | 'laptop';
/** Width and height of each stand-in's screen, in its own units. */
export const DEVICE_SCREEN: Record<DeviceKind, [number, number]> = { phone: [0.92, 1.92], laptop: [2.5, 1.56] };
const glass = (w: number, h: number, r: number) => {
  const [x, y] = [w / 2, h / 2];
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y).lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ShapeGeometry(s, 12);
};
/** A device with a flat part named `screen`. */
export const deviceModel = (kind: DeviceKind = 'phone', color = '#2A2E36'): Model => {
  const scene = new THREE.Group();
  const [w, h] = DEVICE_SCREEN[kind];
  const body = paint(color, { metalness: 0.35, roughness: 0.42 });
  const lid = new THREE.Group();
  const [edge, deep] = kind === 'phone' ? [0.035, 0.09] : [0.05, 0.05];
  lid.add(part('body', plate(w + 2 * edge, h + 2 * edge, deep, kind === 'phone' ? 0.14 : 0.07), body, [0, 0, 0]), part('screen', glass(w, h, kind === 'phone' ? 0.105 : 0.02), new THREE.MeshBasicMaterial({ color: '#0B0D11' }), [0, 0, deep / 2 + 0.002]));
  if (kind === 'laptop') {
    lid.position.set(0, h / 2 + 0.05, 0);
    lid.rotation.x = -0.18;
    lid.position.z = -0.16;
    scene.add(part('base', glRoundedBox(w + 2 * edge, 0.07, 1.7, 0.03, 4), body, [0, -0.02, 0.84]), part('keys', glRoundedBox(w * 0.86, 0.012, 0.72, 0.006, 2), paint('#15181D', { roughness: 0.8 }), [0, 0.02, 0.6]), part('pad', glRoundedBox(w * 0.36, 0.012, 0.5, 0.006, 2), paint(color, { roughness: 0.3 }), [0, 0.02, 1.32]));
  }
  scene.add(lid);
  return { file: `${kind} (built in code)`, scene, clips: [] };
};

/** A hall to fly through: two rows of pillars of different heights, and the speaker on a plinth at the far end. */
export const hallModel = (color = '#AEB8C8', accent = '#2F6BFF'): Model => {
  const scene = new THREE.Group();
  const stone = paint(color, { roughness: 0.8, clearcoat: 0 });
  scene.add(part('floor', glRoundedBox(9, 0.1, 24, 0.04, 2), stone, [0, -0.05, 0]));
  for (let i = 0; i < 7; i++) {
    for (const side of [-1, 1]) {
      const h = 1.6 + ((i * 7 + (side > 0 ? 3 : 0)) % 5) * 0.45;
      scene.add(part(`pillar${i}${side > 0 ? 'r' : 'l'}`, glRoundedBox(0.8, h, 0.8, 0.08, 3), stone, [side * (1.9 + (i % 2) * 0.5), h / 2, 9 - i * 2.8]));
    }
  }
  const speaker = speakerModel('#EEF1F6', accent).scene;
  speaker.position.set(0, 1.75, -9.4);
  scene.add(part('plinth', glRoundedBox(2.4, 0.8, 1.6, 0.06, 3), stone, [0, 0.4, -9.4]), speaker);
  return { file: 'hall (built in code)', scene, clips: [] };
};
