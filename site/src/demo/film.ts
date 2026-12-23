// The made-up film in the demos: a launch film for Fernway, the made-up invoice app of docs/index.html.
export const FPS = 30;
export const SIZE = { width: 1920, height: 1080 };
export const SCENES = [
  { name: 'Late again', from: 0, to: 104 },
  { name: 'The calendar', from: 105, to: 224 },
  { name: 'Sent on time', from: 225, to: 344 },
  { name: 'Fernway', from: 345, to: 449 },
];
export const DURATION = 450;

/** Agents work at the same time, so scenes do not arrive in order. */
export const ORDER = [2, 0, 3, 1];
/** Builds 1 to 5: the film being made, one more scene each time. 10: finished. 11: after the edit. */
export const FINISHED = 10;
export const EDITED = 11;
export const drawnAt = (build: number) => (build >= FINISHED ? ORDER : ORDER.slice(0, Math.max(0, build - 1)));
