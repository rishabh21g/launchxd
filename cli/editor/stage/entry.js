// The stage: the film in Remotion's Player, driven by the editor page around it through postMessage.
import { Player } from '@remotion/player';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { FILMS } from 'launchxd-film';
import { chainOf, inArea, layerOf, parentOf, pick, seenBox, textOf, wholeOf } from './select.js';
import { createMeter } from './weight.js';

const h = React.createElement;
const params = new URLSearchParams(location.search);
const ids = Object.keys(FILMS);
const id = ids.includes(params.get('film')) ? params.get('film') : ids[0];
const film = FILMS[id];
const size = { width: film.width ?? 1920, height: film.height ?? 1080 };
const root = document.getElementById('stage');
// the page is on another origin, so that a film's code cannot reach the editor's controls
const page = params.get('page') ?? location.origin;
const send = (type, data = {}) => parent.postMessage({ from: 'launchxd-stage', build: params.get('build'), type, ...data }, page);

let player = null;
let selected = null;
let hovered = null;
let watched = null; // the id of the layer that is picked in the page
let failed = false;
const fail = (e) => {
  failed = true;
  send('error', { message: String(e?.message ?? e).slice(0, 600) });
};
addEventListener('error', () => (failed = true)); // index.html tells the page
addEventListener('unhandledrejection', (e) => {
  // the browser refuses sound before the first click; that is not the film's fault
  if (e.reason?.name !== 'NotAllowedError' && e.reason?.name !== 'AbortError') send('warning', { message: String(e.reason?.message ?? e.reason).slice(0, 300) });
});

/** A layer is the element that carries its id. It fills the frame, so its box is that of what is seen in it. */
const isLayer = (node) => layerOf(node) === node;
const boxOf = (node) => {
  if (isLayer(node)) return seenBox(node);
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};
const toFilm = (b) => {
  const k = size.width / innerWidth;
  return { x: Math.round(b.x * k), y: Math.round(b.y * k), w: Math.round(b.w * k), h: Math.round(b.h * k) };
};
const describe = (node, box) => ({ kind: 'element', box, filmBox: toFilm(box), text: textOf(node), name: label(node), chain: isLayer(node) ? [] : chainOf(node).slice(0, 12), layer: layerOf(node)?.dataset.layer, frame: player.getCurrentFrame() });
/** `click` tells the page that the person did it: only then does the layer that is picked change with it. */
const choose = (node, click = false) => {
  const box = node && boxOf(node);
  selected = box ? node : null;
  send('select', { selection: box ? describe(node, box) : null, click });
};
const layerNode = (id) => root.querySelector(`[data-layer="${CSS.escape(id)}"]`);
/** Tells the page where the picked layer is, once this frame is drawn. */
const watch = () =>
  watched !== null &&
  !player.isPlaying() &&
  requestAnimationFrame(() => {
    if (watched === null) return;
    const node = layerNode(watched);
    const box = node && boxOf(node);
    send('layer', { id: watched, box, filmBox: box && toFilm(box) });
  });
const track = () => selected && requestAnimationFrame(() => send('track', { box: selected?.isConnected ? boxOf(selected) : null }));

// ---------------------------------------------------------------- pointing
let down = null;
addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !player) return;
  down = { x: e.clientX, y: e.clientY };
  document.documentElement.setPointerCapture?.(e.pointerId);
  player.pause();
});
addEventListener('pointermove', (e) => {
  if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) {
    send('area', { box: areaTo(e) });
    return;
  }
  if (!player || player.isPlaying()) return;
  const n = target(e);
  if (n === hovered) return;
  hovered = n;
  send('hover', { box: n ? boxOf(n) : null, name: n ? label(n) : null, layer: n ? layerOf(n)?.dataset.layer : undefined });
});
addEventListener('pointerup', (e) => {
  if (!down) return;
  const start = down;
  const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8;
  const box = areaTo(e);
  down = null;
  if (moved && (box.w < 8 || box.h < 8)) return send('area', { box: null });
  send('hover', { box: null });
  if (moved) {
    selected = null;
    const nodes = inArea(root, box);
    send('select', { click: true, selection: { kind: 'area', box, filmBox: toFilm(box), frame: player.getCurrentFrame(), text: '', name: 'Area', chain: [], inside: nodes.map((n) => ({ text: textOf(n).slice(0, 80), chain: chainOf(n).slice(0, 4) })) } });
    return;
  }
  const n = target(e);
  // clicking what is already selected steps out to what holds it
  const again = selected && n && !isLayer(n) && (n === selected || selected.contains(n));
  choose(again ? parentOf(root, selected) ?? n : n, true);
});
addEventListener('pointercancel', () => (down = null));
document.documentElement.addEventListener('pointerleave', () => {
  hovered = null;
  send('hover', { box: null });
});
/** What a click means: the layer or the whole thing the film wrote there, or with Alt the exact part under the pointer. */
const target = (e) => {
  const n = pick(root, e.clientX, e.clientY);
  return n && !e.altKey ? layerOf(n) ?? wholeOf(root, n) : n;
};
const areaTo = (e) => {
  const x = Math.max(0, Math.min(down.x, e.clientX));
  const y = Math.max(0, Math.min(down.y, e.clientY));
  return { x, y, w: Math.min(innerWidth, Math.max(down.x, e.clientX)) - x, h: Math.min(innerHeight, Math.max(down.y, e.clientY)) - y };
};
const label = (node) => {
  if (isLayer(node)) return textOf(node).slice(0, 32) || node.dataset.layer;
  const b = node.getBoundingClientRect();
  if (b.width >= innerWidth - 2 && b.height >= innerHeight - 2) return 'Whole frame';
  const chain = chainOf(node);
  const first = chain.find((c) => c.file.startsWith('src/films/')) ?? chain[0];
  return first ? (first.host ? textOf(node).slice(0, 32) || first.name : first.name) : null;
};

// the page owns the shortcuts, so keys pressed after a click on the film still reach it
addEventListener('keydown', (e) => {
  const undo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
  if (e.altKey || ((e.metaKey || e.ctrlKey) && !undo)) return;
  if (undo || [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Escape', 'Home', 'End', '/'].includes(e.key)) e.preventDefault();
  // held, only the keys that move or zoom go on, as in useShortcuts.ts
  if (e.repeat && (undo || !/^(Arrow\w+|[,.<>+=-])$/.test(e.key))) return;
  send('key', { key: undo ? (e.shiftKey ? 'redo' : 'undo') : e.key, shift: e.shiftKey });
});

// ---------------------------------------------------------------- the page's orders
addEventListener('message', (e) => {
  if (e.origin !== page || e.data?.to !== 'launchxd-stage' || !player) return;
  const m = e.data;
  if (m.type === 'seek') player.seekTo(Math.max(0, Math.min(film.duration - 1, m.frame)));
  if (m.type === 'play') player.play();
  if (m.type === 'pause') player.pause();
  if (m.type === 'mute') m.muted ? player.mute() : player.unmute();
  if (m.type === 'clear') choose(null);
  // after a rebuild: find the same thing again, on the same spot
  if (m.type === 'pick' && m.layer) requestAnimationFrame(() => choose(layerNode(m.layer))); // it may have moved
  else if (m.type === 'pick') {
    const n = pick(root, m.x * innerWidth, m.y * innerHeight);
    if (n && !layerOf(n)) choose(wholeOf(root, n));
  }
  if (m.type === 'layer') {
    watched = m.id;
    watch();
  }
  if (m.type === 'parent' && selected) choose(parentOf(root, selected) ?? selected);
});

const Fallback = ({ error }) => {
  React.useEffect(() => fail(error), [error]);
  return null;
};
const App = () => {
  const ref = React.useRef(null);
  React.useEffect(() => {
    player = ref.current;
    window.launchxdPlayer = player;
    const weigh = createMeter(root, (heavy) => send('weight', { heavy }), () => !player.isPlaying());
    weigh();
    player.addEventListener('frameupdate', (e) => {
      send('frame', { frame: e.detail.frame });
      track();
      watch();
      weigh();
    });
    player.addEventListener('play', () => send('playing', { playing: true }));
    player.addEventListener('pause', () => {
      send('playing', { playing: false });
      watch();
      weigh();
    });
    player.addEventListener('ended', () => send('playing', { playing: false }));
    document.fonts.ready.then(() => requestAnimationFrame(() => !failed && send('ready', { film: id, films: ids, duration: film.duration, fps: film.fps, ...size })));
  }, []);
  return h(Player, {
    ref,
    component: film.component,
    durationInFrames: film.duration,
    fps: film.fps,
    compositionWidth: size.width,
    compositionHeight: size.height,
    initialFrame: Math.max(0, Math.min(film.duration - 1, Number(params.get('frame')) || 0)),
    // films layer many short sounds; the Player's shared tags stop at 5. The first click allows sound anyway.
    numberOfSharedAudioTags: 0,
    initiallyMuted: params.get('muted') === '1',
    style: { width: '100%', height: '100%' },
    errorFallback: (p) => h(Fallback, p),
  });
};
addEventListener('resize', () => {
  track();
  if (player) watch();
});

/** A library piece on its own, looping: the page's Library shows pieces with it. No pointing, no sound. */
const Preview = () => {
  const [clip, setClip] = React.useState(() => ({ film: id, from: Number(params.get('from')), to: Number(params.get('to')) }));
  React.useEffect(() => {
    const on = (e) => e.origin === page && e.data?.type === 'clip' && FILMS[e.data.film] && setClip(e.data);
    addEventListener('message', on);
    send('preview-ready');
    return () => removeEventListener('message', on);
  }, []);
  const f = FILMS[clip.film];
  return h(Player, {
    key: `${clip.film}-${clip.from}`,
    component: f.component,
    durationInFrames: f.duration,
    fps: f.fps,
    compositionWidth: f.width ?? 1920,
    compositionHeight: f.height ?? 1080,
    initialFrame: clip.from,
    inFrame: clip.from,
    outFrame: Math.min(f.duration - 1, clip.to),
    loop: true,
    autoPlay: true,
    initiallyMuted: true,
    numberOfSharedAudioTags: 0,
    style: { width: '100%', height: '100%', pointerEvents: 'none' },
    errorFallback: () => null,
  });
};

/**
 * One picture of the film in the frame of another shape, as the export makes it: `fill` lays the film out in that frame,
 * else the whole picture lies on a soft copy of itself. The page sends the shape, the frame and the focus.
 */
const Still = () => {
  const [m, setM] = React.useState(null);
  React.useEffect(() => {
    const on = (e) => e.origin === page && e.data?.type === 'still' && setM(e.data);
    addEventListener('message', on);
    send('still-ready');
    return () => removeEventListener('message', on);
  }, []);
  if (!m) return null;
  const at = Math.max(0, Math.min(film.duration - 1, m.frame));
  const picture = (frame, style) => h('div', { style: { position: 'absolute', ...style } }, h(Player, {
    key: `${at}-${frame.width}x${frame.height}`,
    component: film.component, durationInFrames: film.duration, fps: film.fps, compositionWidth: frame.width, compositionHeight: frame.height,
    initialFrame: at, initiallyMuted: true, numberOfSharedAudioTags: 0, style: { width: '100%', height: '100%', pointerEvents: 'none' }, errorFallback: () => null,
  }));
  if (m.fill) {
    // the same as in the export: see master.tsx
    const cover = Math.max(m.width / size.width, m.height / size.height);
    const [wide, high] = [(size.width * cover) / m.width, (size.height * cover) / m.height];
    const css = `:root{--film-wide:${wide};--film-high:${high};--film-left:${m.focus * (wide - 1) * 100}%;--film-top:${m.focus * (high - 1) * 100}%}
img[style*="object-fit: cover"],video[style*="object-fit: cover"]{object-position:${m.focus * 100}% ${m.focus * 100}%}`;
    return h(React.Fragment, null, h('style', null, css), picture(m, { inset: 0 }));
  }
  // the parts of the frame the film takes, whole inside it and covering it, in percent
  const place = (pickSide) => {
    const k = pickSide(m.width / size.width, m.height / size.height);
    const [w, t] = [(100 * size.width * k) / m.width, (100 * size.height * k) / m.height];
    return { width: `${w}%`, height: `${t}%`, left: `${(100 - w) / 2}%`, top: `${(100 - t) / 2}%` };
  };
  const own = Math.abs((m.width * size.height) / (m.height * size.width) - 1) < 0.01;
  return h(React.Fragment, null, !own && picture(size, { ...place(Math.max), filter: 'blur(5vmin) brightness(0.82)' }), picture(size, place(Math.min)));
};
createRoot(root).render(h(params.has('still') ? Still : params.has('preview') ? Preview : App));
