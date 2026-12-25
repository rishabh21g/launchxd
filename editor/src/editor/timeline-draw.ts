// Draws the visible part of the timeline: an hour of video is hundreds of thousands of pixels wide, and only a window of
// it is ever seen. The ruler's steps and drawing only what shows follow OpenCut Classic (MIT, see cli/editor/NOTICE.md).
import { placeCut, type Segment } from '../../../skills/launchxd/kit/src/kit/footage-time';
import type { Strip } from './types';

export const RULER = 20;
const TOP = RULER + 2;
/** The pictures and the loudness share what is left under the ruler. */
const rows = (height: number) => {
  const room = Math.max(30, height - TOP - 4);
  const pictures = Math.round(room * 0.57);
  return { pictures, wave: room - pictures };
};
const STEPS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200, 1800, 3600];
const LABEL = 72; // px a time needs

export type Ink = Record<'line' | 'faint' | 'text' | 'clip' | 'wave' | 'accent' | 'mark', string>;
export type View = { width: number; height: number; left: number; pps: number };
/** While an edge is pulled, `gap` px open up in front of part `at`: what comes after stays where it is until let go. */
export type Shift = { at: number; gap: number } | null;
export type Drawn = { cut: readonly Segment[]; fps: number; part: number | null; shift: Shift; strip: Strip | null; sheets: (HTMLImageElement | null)[]; wave: Uint8Array | null; range: { from: number; to: number } | null };

const time = (s: number, step: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = (s % 60).toFixed(step < 1 ? 1 : 0).padStart(step < 1 ? 4 : 2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

function ruler(g: CanvasRenderingContext2D, { width, left, pps }: View, ink: Ink) {
  const step = STEPS.find((s) => s * pps >= LABEL) ?? 3600;
  const small = step / 5;
  g.font = '10px "Geist Mono Variable", ui-monospace, monospace';
  g.textBaseline = 'middle';
  for (let k = Math.floor(left / pps / small); k * small * pps < left + width; k++) {
    const x = Math.round(k * small * pps - left) + 0.5;
    const big = k % 5 === 0;
    g.fillStyle = big ? ink.line : ink.faint;
    g.fillRect(x, big ? RULER - 8 : RULER - 4, 1, big ? 8 : 4);
    if (big) {
      g.fillStyle = ink.text;
      g.fillText(time(k * small, step), x + 4, RULER / 2 - 2);
    }
  }
}

export function draw(g: CanvasRenderingContext2D, view: View, d: Drawn, ink: Ink) {
  const { width, height, left, pps } = view;
  const { pictures, wave } = rows(height);
  g.clearRect(0, 0, width, height);
  ruler(g, view, ink);
  placeCut(d.cut, d.fps).forEach((p, i) => {
    const push = d.shift && i >= d.shift.at ? d.shift.gap : 0;
    const x = (p.start / d.fps) * pps - left + push;
    const w = ((p.end - p.start) / d.fps) * pps;
    if (x > width || x + w < 0) return;
    const inset = w > 6 ? 1 : 0;
    const box = new Path2D();
    box.roundRect(x + inset, TOP, Math.max(1, w - 2 * inset), pictures + wave, Math.min(5, w / 3));
    g.save();
    g.clip(box);
    g.fillStyle = ink.clip;
    g.fillRect(x, TOP, w, pictures + wave);
    const [from, to] = [Math.max(0, x), Math.min(width, x + w)];
    const second = (at: number) => p.from + ((at - x) / pps) * p.speed;
    if (d.strip) {
      const { cell, every, cols, rows: lines, count } = d.strip;
      const tile = (pictures * cell[0]) / cell[1];
      // tiles sit on the video, not on the clip: pulling an edge uncovers them instead of sliding them
      const each = (tile / pps) * p.speed;
      for (let k = Math.floor(second(from) / each); k * each < second(to); k++) {
        const n = Math.max(0, Math.min(count - 1, Math.round((k * each) / every)));
        const sheet = d.sheets[Math.floor(n / (cols * lines))];
        const on = n % (cols * lines);
        if (sheet) g.drawImage(sheet, (on % cols) * cell[0], Math.floor(on / cols) * cell[1], cell[0], cell[1], x + ((k * each - p.from) / p.speed) * pps, TOP, tile + 0.5, pictures);
      }
    }
    if (d.wave && d.strip) {
      const middle = TOP + pictures + wave / 2;
      g.fillStyle = ink.wave;
      // bars stand on the page's own grid, so they do not shimmer while it scrolls
      for (let at = Math.floor((from + left) / 3) * 3 - left; at < to; at += 3) {
        const [a, b] = [Math.max(0, Math.floor(second(at) * d.strip.rate)), Math.ceil(second(at + 3) * d.strip.rate)];
        let loud = 0;
        for (let n = a; n < Math.max(a + 1, b); n++) loud = Math.max(loud, d.wave[n] ?? 0);
        const h = Math.max(1, (loud / 255) * (wave - 6));
        g.fillRect(at, middle - h / 2, 2, h);
      }
    }
    g.restore();
    if (p.speed !== 1 && w > 34) {
      g.fillStyle = ink.clip;
      g.fillRect(x + 4, TOP + 3, 26, 13);
      g.fillStyle = ink.text;
      g.fillText(`${Number(p.speed.toFixed(2))}×`, x + 7, TOP + 10);
    }
    g.lineWidth = i === d.part ? 2 : 1;
    g.strokeStyle = i === d.part ? ink.accent : ink.line;
    g.stroke(box);
  });
  if (d.range) {
    const x = (d.range.from / d.fps) * pps - left;
    g.fillStyle = ink.mark;
    g.fillRect(x, TOP, ((d.range.to - d.range.from) / d.fps) * pps, pictures + wave);
  }
}
