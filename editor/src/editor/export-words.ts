// What an export says about its progress and its time, in words. Never more exact than what is known.
import type { ExportProgress } from './types';

export const STEP: Record<ExportProgress['step'], string> = {
  prepare: 'Getting ready',
  draw: 'Drawing the pictures',
  blur: 'Adding motion blur',
  sound: 'Making the sound',
  join: 'Putting it together',
};

export const since = (at: number, now = Date.now()) => {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function timeLeft(progress: Pick<ExportProgress, 'left' | 'rough'> | null) {
  if (!progress || progress.left === null) return 'Working out the time left';
  if (progress.left < 60) return 'Less than a minute left';
  let m = Math.round(progress.left / 60);
  if (m >= 60) m = Math.round(m / 5) * 5; // nobody can tell hours to the minute
  const time = [m >= 60 && `${Math.floor(m / 60)} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(' ');
  return `${progress.rough ? 'Roughly' : 'About'} ${time} left`;
}

/** How much longer one frame rate takes than another: "about twice as long as 60". The time goes with the pictures. */
export function longer(fps: number, than: number) {
  const times = Math.round((fps / than) * 2) / 2;
  return `about ${times === 2 ? 'twice' : `${times} times`} as long as ${than}`;
}
