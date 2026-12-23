'use client';

import { useEffect, useRef, useState } from 'react';
import { still } from '@/demo/clock';
import { Fernway } from '@/demo/Fernway';
import { DURATION, FINISHED, FPS, SIZE } from '@/demo/film';
import { PLAYED } from '@/demo/script';
import pieces from '@/demo/pieces.json';

/** The page the real editor plays a film in. It answers the same messages as cli/editor/stage/entry.js. */
export function Stage() {
  const [q, setQ] = useState<URLSearchParams | null>(null);
  useEffect(() => setQ(new URLSearchParams(location.search)), []);
  if (!q) return null;
  return q.has('preview') ? <Preview from={Number(q.get('from'))} film={q.get('film') ?? ''} /> : <Film id={q.get('build') ?? ''} first={Number(q.get('frame')) || 0} />;
}

const boxOf = (n: Element) => {
  const r = n.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

function Film({ id, first }: { id: string; first: number }) {
  const build = parseInt(id) || FINISHED;
  const [frame, setFrame] = useState(first);
  const [k, setK] = useState(0);
  const at = useRef(first);
  useEffect(() => {
    const send = (type: string, data: object = {}) => parent.postMessage({ from: 'launchxd-stage', build: id, type, ...data }, location.origin);
    let timer: ReturnType<typeof setInterval> | undefined;
    let held = false;
    const put = (f: number) => {
      at.current = Math.max(0, Math.min(DURATION - 1, f));
      setFrame(at.current);
      send('frame', { frame: at.current });
    };
    const pause = () => {
      clearInterval(timer);
      timer = undefined;
      send('playing', { playing: false });
    };
    const play = () => {
      if (timer) return;
      // with reduced motion a scene is shown, not played: go to where it has settled
      if (still()) return put(at.current + 100);
      send('playing', { playing: true });
      timer = setInterval(() => !held && (at.current >= DURATION - 1 ? pause() : put(at.current + 1)), 1000 / FPS);
    };
    const pick = (x: number, y: number) => {
      const n = document.elementsFromPoint(x * innerWidth, y * innerHeight).map((e) => e.closest<HTMLElement>('[data-name]')).find(Boolean);
      if (!n) return;
      const box = boxOf(n);
      const s = SIZE.width / innerWidth;
      const [file, line] = n.dataset.file!.split(':');
      const filmBox = { x: Math.round(box.x * s), y: Math.round(box.y * s), w: Math.round(box.w * s), h: Math.round(box.h * s) };
      send('select', { selection: { kind: 'element', box, filmBox, text: n.textContent ?? '', name: n.dataset.name, chain: [{ name: n.dataset.name, file: `src/films/main/scenes/${file}`, line: Number(line), column: 1, host: false }], frame: at.current } });
    };
    const listen = (e: MessageEvent) => {
      if (e.origin === location.origin && e.data?.demo) held = e.data.demo === 'pause';
      if (e.origin !== location.origin || e.data?.to !== 'launchxd-stage') return;
      const m = e.data;
      if (m.type === 'seek') put(m.frame);
      if (m.type === 'play') play();
      if (m.type === 'pause') pause();
      if (m.type === 'pick') pick(m.x, m.y);
      if (m.type === 'clear') send('select', { selection: null });
    };
    const size = () => setK(innerWidth / SIZE.width);
    size();
    addEventListener('resize', size);
    addEventListener('message', listen);
    void document.fonts.ready.then(() => {
      send('ready', { film: 'main', films: ['main'], duration: DURATION, fps: FPS, ...SIZE });
      // the finished film opens on the scene the demo is about
      if (build === FINISHED) setTimeout(() => put(330), 60);
    });
    return () => {
      clearInterval(timer);
      removeEventListener('resize', size);
      removeEventListener('message', listen);
    };
  }, [id, build]);
  return (
    <div className="fixed inset-0 overflow-hidden bg-stage font-sans">
      {k > 0 && (
        <div style={{ ...SIZE, transform: `scale(${k})`, transformOrigin: '0 0', position: 'absolute' }}>
          <Fernway frame={frame} build={build} />
        </div>
      )}
    </div>
  );
}

function Preview({ from, film }: { from: number; film: string }) {
  const [clip, setClip] = useState({ from, film });
  useEffect(() => {
    const listen = (e: MessageEvent) => e.origin === location.origin && e.data?.type === 'clip' && setClip(e.data);
    addEventListener('message', listen);
    parent.postMessage({ from: 'launchxd-stage', type: 'preview-ready' }, location.origin);
    return () => removeEventListener('message', listen);
  }, []);
  const piece = pieces.find((p) => p.film === clip.film && p.from === clip.from);
  if (!piece || !PLAYED.includes(piece.name)) return null;
  // a small animated picture, rendered from the kit
  return <img key={piece.name} src={`/library/${piece.name}.webp`} alt="" className="fixed inset-0 size-full object-cover" />;
}
