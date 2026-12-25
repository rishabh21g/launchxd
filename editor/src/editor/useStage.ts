import { useCallback, useEffect, useRef, useState } from 'react';
import type { Box, Film, Selection } from './types';

export type Slot = { key: string; src: string };
type Message = { from: string; build: string; type: string } & Record<string, unknown>;

/**
 * The film's iframe. A rebuild loads the new film behind the old one and swaps when it is ready, so the picture never
 * goes blank, and a film that crashes leaves the last good picture up.
 */
export function useStage(origin: string, build: number, wanted: string | null, quiet = false) {
  const [film, setFilm] = useState<Film | null>(null);
  const [shown, setShown] = useState<Slot | null>(null);
  const [loading, setLoading] = useState<Slot | null>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(quiet);
  const [hover, setHover] = useState<{ box: Box; name: string | null; layer?: string } | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [click, setClick] = useState<{ layer: string | null } | null>(null); // what the person clicked last in the film
  const [outline, setOutline] = useState<{ box: Box; filmBox: Box } | null>(null); // where the picked layer is, while it is on screen
  const watched = useRef<string | null>(null);
  const [area, setArea] = useState<Box | null>(null);
  const [crash, setCrash] = useState<string | null>(null);
  const [key, setKey] = useState<{ key: string; shift: boolean; n: number } | null>(null);
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  const until = useRef<number | null>(null);
  const held = useRef(false);
  const letGo = useRef(0);
  const now = useRef({ frame, muted, playing, selection, shown, loading, film });
  now.current = { frame, muted, playing, selection, shown, loading, film };

  const post = useCallback((type: string, data: object = {}, to = now.current.shown?.key) => {
    if (to) frames.current.get(to)?.contentWindow?.postMessage({ to: 'launchxd-stage', type, ...data }, origin);
  }, [origin]);

  useEffect(() => {
    if (!build) return;
    const n = now.current;
    const same = !n.film || !wanted || n.film.film === wanted;
    const q = new URLSearchParams({ frame: String(same ? n.frame : 0), muted: n.muted ? '1' : '0' });
    if (wanted) q.set('film', wanted);
    const id = `${build}-${wanted ?? ''}`;
    q.set('build', id);
    q.set('page', location.origin);
    setLoading({ key: id, src: `${origin}/stage/?${q}` });
  }, [origin, build, wanted]);

  useEffect(() => {
    const listen = (e: MessageEvent<Message>) => {
      if (e.origin !== origin || e.data?.from !== 'launchxd-stage') return;
      const m = e.data;
      const n = now.current;
      if (m.build === n.loading?.key) {
        if (m.type === 'error') setCrash(m.message as string);
        if (m.type !== 'ready') return;
        const next = m as unknown as Film;
        const sameFilm = n.film?.film === next.film;
        setFilm({ film: next.film, films: next.films, duration: next.duration, fps: next.fps, width: next.width, height: next.height });
        setShown(n.loading);
        setLoading(null);
        setCrash(null);
        setHover(null);
        held.current = false;
        post('layer', { id: watched.current }, n.loading!.key);
        if (!sameFilm) {
          setFrame(0);
          setPlaying(false);
          setSelection(null);
          return;
        }
        // where the playhead is now, not where it was when loading began
        post('seek', { frame: n.frame }, n.loading!.key);
        if (n.playing) post('play', {}, n.loading!.key);
        const s = n.selection;
        const el = frames.current.get(n.loading!.key);
        if (s?.kind === 'element' && el) post('pick', { x: (s.box.x + s.box.w / 2) / el.clientWidth, y: (s.box.y + s.box.h / 2) / el.clientHeight, layer: s.layer }, n.loading!.key);
        return;
      }
      if (m.build !== n.shown?.key) return;
      if (m.type === 'frame' && !held.current) {
        setFrame(m.frame as number);
        if (until.current !== null && (m.frame as number) >= until.current) {
          until.current = null;
          post('pause');
        }
      }
      if (m.type === 'playing') setPlaying(m.playing as boolean);
      if (m.type === 'hover') setHover(m.box ? { box: m.box as Box, name: m.name as string | null, layer: m.layer as string | undefined } : null);
      if (m.type === 'area') setArea(m.box as Box | null);
      if (m.type === 'select') {
        setArea(null);
        const s = m.selection as Selection | null;
        setSelection(s);
        if (m.click) setClick({ layer: s?.layer ?? null });
      }
      if (m.type === 'layer' && m.id === watched.current) setOutline(m.box ? { box: m.box as Box, filmBox: m.filmBox as Box } : null);
      if (m.type === 'track') setSelection((s) => s && (m.box ? { ...s, box: m.box as Box } : null));
      if (m.type === 'key') setKey((k) => ({ key: m.key as string, shift: m.shift as boolean, n: (k?.n ?? 0) + 1 }));
      if (m.type === 'error') setCrash(m.message as string);
    };
    addEventListener('message', listen);
    return () => removeEventListener('message', listen);
  }, [origin, post]);

  /** The film is about to be another one: the playhead waits at its place in that one, while the last picture stays up. */
  const hold = useCallback(
    (frame: number) => {
      held.current = true;
      setFrame(frame);
      // the other film may never come, as when it does not build
      clearTimeout(letGo.current);
      letGo.current = window.setTimeout(() => (held.current = false), 5000);
    },
    [],
  );
  const seek = useCallback(
    (to: number) => {
      held.current = false;
      const f = Math.max(0, Math.min((now.current.film?.duration ?? 1) - 1, Math.round(to)));
      setFrame(f);
      post('seek', { frame: f });
    },
    [post],
  );
  const toggle = useCallback(() => {
    until.current = null;
    held.current = false;
    if (!now.current.playing) {
      setHover(null);
      post('clear');
    }
    post(now.current.playing ? 'pause' : 'play');
  }, [post]);
  /** Plays one stretch and stops at its end: a scene that was just drawn. */
  const playFrom = useCallback(
    (from: number, to: number) => {
      until.current = to;
      held.current = false;
      post('seek', { frame: from });
      post('play');
    },
    [post],
  );
  const mute = useCallback(() => {
    const next = !now.current.muted;
    setMuted(next);
    post('mute', { muted: next });
  }, [post]);
  const clear = useCallback(() => {
    setSelection(null);
    post('clear');
  }, [post]);
  /** Follows a layer in the film, so that its box can be drawn. Null follows none. */
  const watch = useCallback((id: string | null) => {
    watched.current = id;
    setOutline(null);
    post('layer', { id });
  }, [post]);
  const ref = useCallback((id: string) => (el: HTMLIFrameElement | null) => {
    if (el) frames.current.set(id, el);
    else frames.current.delete(id);
  }, []);

  /** The outline is measured in the film's size on screen, so a new size ends it until the pointer moves. */
  const unhover = useCallback(() => setHover(null), []);
  return { film, slots: [shown, loading].filter((s): s is Slot => Boolean(s)), shown, frame, playing, muted, hover, unhover, selection, click, outline, area, crash, key, ref, seek, hold, playFrom, toggle, mute, clear, watch, pause: () => post('pause'), parent: () => post('parent') };
}
export type Stage = ReturnType<typeof useStage>;
