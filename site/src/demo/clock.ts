// Time in the demos. It stands still while the demo is off screen or paused, and is skipped with reduced motion.
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let running = typeof window !== 'undefined' && window.parent === window;
export const isRunning = () => running;
const TICK = 40;

export const setRunning = (on: boolean) => {
  running = on;
  document.documentElement.classList.toggle('motion-off', !on);
  for (const a of document.getAnimations()) on ? a.play() : a.pause();
  for (const f of document.querySelectorAll('iframe')) f.contentWindow?.postMessage({ demo: on ? 'run' : 'pause' }, location.origin);
};

export const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    // long enough for the editor to load what the last step changed
    if (still()) return void setTimeout(resolve, 200);
    let left = ms;
    const id = setInterval(() => {
      if (!running) return;
      left -= TICK;
      if (left > 0) return;
      clearInterval(id);
      resolve();
    }, TICK);
  });
