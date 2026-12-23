// The hand in the demos: it moves a pointer, clicks and types into the real editor's own controls.
import { still, wait } from './clock';

type Spot = { x: number; y: number; down: boolean; shown: boolean };
let spot: Spot = { x: 0, y: 0, down: false, shown: false };
const listeners = new Set<() => void>();
const put = (part: Partial<Spot>) => {
  spot = { ...spot, ...part };
  listeners.forEach((fn) => fn());
};
export const hand = {
  get: () => spot,
  subscribe: (fn: () => void) => {
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },
  hide: () => put({ shown: false }),
};

/** Waits for something to be on the page. */
export async function find<T extends Element>(selector: string, words?: string): Promise<T> {
  for (;;) {
    const hit = [...document.querySelectorAll<T>(selector)].find((n) => !words || n.textContent?.trim().startsWith(words));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 60));
  }
}

export async function moveTo(x: number, y: number) {
  if (still()) return;
  put({ x, y, shown: true });
  await wait(700);
}
export async function press() {
  if (still()) return;
  put({ down: true });
  await wait(130);
  put({ down: false });
}
export async function click(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  await moveTo(r.left + r.width / 2, r.top + r.height / 2);
  await press();
  el.click();
}

/** Types into a field the way a person does, through React's own change events. */
export async function type(el: HTMLInputElement | HTMLTextAreaElement, words: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, 'value')!.set!;
  const put = (v: string) => {
    set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  if (still()) return put(words);
  for (let i = 1; i <= words.length; i++) {
    put(words.slice(0, i));
    await wait(words[i - 1] === ' ' ? 60 : 32);
  }
}
