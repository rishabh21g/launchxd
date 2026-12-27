import type { Look } from './types';

/** Grades to start from, as values of the look: each is one step to undo, and the sliders go on from there. */
export const GRADES: { value: string; label: string; grade: Look['grade'] }[] = [
  { value: 'natural', label: 'Natural', grade: { brightness: 1, contrast: 1, saturation: 1, warmth: 0 } },
  { value: 'clean', label: 'Clean', grade: { brightness: 1.03, contrast: 1.05, saturation: 1.04, warmth: 0 } },
  { value: 'warm', label: 'Warm', grade: { brightness: 1.01, contrast: 1.03, saturation: 1.04, warmth: 0.3 } },
  { value: 'cool', label: 'Cool', grade: { brightness: 1, contrast: 1.05, saturation: 0.97, warmth: -0.25 } },
  { value: 'punchy', label: 'Punchy', grade: { brightness: 1.02, contrast: 1.14, saturation: 1.16, warmth: 0.05 } },
  { value: 'soft', label: 'Soft', grade: { brightness: 1.05, contrast: 0.9, saturation: 0.93, warmth: 0.08 } },
  { value: 'mono', label: 'Mono', grade: { brightness: 1.02, contrast: 1.1, saturation: 0, warmth: 0 } },
];

/** The preset these values are, or null when they are the person's own. */
export const gradeOf = (values: Look['grade']) => GRADES.find(({ grade }) => (Object.keys(grade) as (keyof Look['grade'])[]).every((k) => Math.abs(grade[k] - values[k]) < 0.0005))?.value ?? null;
