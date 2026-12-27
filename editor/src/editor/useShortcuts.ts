import { type RefObject, useEffect, useEffectEvent } from 'react';
import { post } from './api';
import { control, covered, TABS } from './Shortcuts';
import type { Zoom } from './Timeline';
import type { FilmServer } from './types';
import type { Cutting } from './useCut';
import type { Layering } from './useLayers';
import type { Stage } from './useStage';
import type { Picking } from './useWords';

type Keys = {
  server: FilmServer;
  stage: Stage;
  cutting: Cutting;
  layering: Layering;
  picking: Picking;
  zoom: RefObject<Zoom | null>;
  /** the open tab on the right, and whether the film is the person's own video */
  tab: string;
  video: boolean;
  onTab: (tab: string) => void;
  /** to the chat's box, opening the chat when it is closed */
  onSay: () => void;
  onExport: () => void;
  onHelp: () => void;
  onPanel: (side: 'chat' | 'side') => void;
};

/** The keys that go on while they are held: the ones that move or zoom. Any other acts once for each press. */
const HELD = /^(Arrow\w+|[,.<>+=-])$/;

/** Every key of the editor, pressed on the page or on the film. Shortcuts.tsx lists them for the person. */
export function useShortcuts({ server, stage, cutting, layering, picking, zoom, tab, video, onTab, onSay, onExport, onHelp, onPanel }: Keys) {
  const layer = layering.picked;
  const { run } = picking;
  // one thing is picked at a time, wherever it was picked, or nobody can tell what Delete takes
  useEffect(() => {
    if (!layer) return;
    cutting.clear();
    picking.pick(null);
  }, [layer?.id]);
  useEffect(() => {
    if (cutting.part !== null || cutting.marks.from !== null || cutting.marks.to !== null || run) layering.pick(null);
  }, [cutting.part, cutting.marks, run]);
  /** The keys of the picked layer. Says whether the key was one of them. */
  const layerKey = (key: string, shift: boolean) => {
    if (!layer) return false;
    const remove = () => layering.change({ do: 'remove', id: layer.id });
    const nudge = (by: number) => () => zoom.current?.nudge(shift ? by * 10 : by);
    const does: Record<string, () => void> = {
      delete: remove,
      backspace: remove,
      h: () => layering.change({ do: 'set', id: layer.id, values: { hidden: layer.hidden ? null : true } }),
      enter: () => zoom.current?.rename(),
      ',': nudge(-1),
      '.': nudge(1),
      // what Shift makes of them
      '<': nudge(-1),
      '>': nudge(1),
    };
    const act = does[key.toLowerCase()];
    act?.();
    return Boolean(act);
  };
  /** The keys that cut. Says whether the key was one of them. */
  const cutKey = (key: string, shift: boolean) => {
    const remove = picking.run && tab === 'transcript' ? picking.remove : cutting.remove;
    const does: Record<string, () => void> = {
      s: cutting.split,
      q: () => cutting.trimTo('from'),
      w: () => cutting.trimTo('to'),
      i: () => cutting.mark('from'),
      o: () => cutting.mark('to'),
      delete: remove,
      backspace: remove,
      arrowup: () => cutting.jump(-1),
      arrowdown: () => cutting.jump(1),
      '+': () => zoom.current?.by(1.6),
      '=': () => zoom.current?.by(1.6),
      '-': () => zoom.current?.by(1 / 1.6),
      ...(shift ? { z: () => zoom.current?.fit() } : {}),
      undo: cutting.undo,
      redo: cutting.redo,
    };
    const act = does[key.toLowerCase()];
    act?.();
    return Boolean(act);
  };
  const cuts = useEffectEvent(() => cutting.ready);
  const onKey = useEffectEvent((key: string, shift: boolean) => {
    if (covered()) return;
    if (!/^[,.<>]$/.test(key)) zoom.current?.settle();
    if (key === ' ') stage.toggle();
    if (key === 'ArrowLeft') stage.seek(stage.frame - (shift ? 10 : 1));
    if (key === 'ArrowRight') stage.seek(stage.frame + (shift ? 10 : 1));
    if (key === 'Home') stage.seek(0);
    if (key === 'End') stage.seek(Infinity);
    if (key === 'Escape') {
      stage.clear();
      cutting.clear();
      picking.pick(null);
      layering.pick(null);
    }
    if (layerKey(key, shift)) return;
    if (cutting.ready && cutKey(key, shift)) return;
    const k = key.toLowerCase();
    if (k === 'm') stage.mute();
    if (k === 'e') onExport();
    if (k === '?') onHelp();
    if (k === '[') onPanel('chat');
    if (k === ']') onPanel('side');
    if (TABS[k] && (TABS[k] !== 'transcript' || video) && (TABS[k] !== 'plan' || server.plan)) onTab(TABS[k]);
    if (k === '/') onSay();
    const ready = server.edits.findLast((x) => x.status === 'ready');
    if (ready && k === 'k') void post('edits/keep', { id: ready.id });
    if (ready && k === 'undo') void post('edits/undo', { id: ready.id });
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const undo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
      if (e.altKey || ((e.metaKey || e.ctrlKey) && !undo) || covered() || control(e.target as HTMLElement, e.key)) return;
      if (e.key.startsWith('Arrow') && /Up|Down/.test(e.key) && !cuts()) return; // they scroll, where there is nothing to cut
      if (undo || [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', '/'].includes(e.key)) e.preventDefault();
      if (e.repeat && (undo || !HELD.test(e.key))) return;
      onKey(undo ? (e.shiftKey ? 'redo' : 'undo') : e.key, e.shiftKey);
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);
  useEffect(() => {
    if (stage.key) onKey(stage.key.key, stage.key.shift);
  }, [stage.key]);
}
