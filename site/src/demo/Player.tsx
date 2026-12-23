'use client';

import { IconPointerFilled } from '@tabler/icons-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { App } from '@/live/App';
import { useServer } from '@/live/editor/api';
import { Library } from '@/live/editor/Library';
import { MakeCard } from '@/live/editor/MakeCard';
import { Scenes } from '@/live/editor/Scenes';
import { TastePanel } from '@/live/editor/TastePanel';
import { setRunning } from './clock';
import { DURATION } from './film';
import { hand } from './hand';
import { play, SHOWS, type Show } from './script';

const none = () => {};

/** One panel of the editor on its own, for the small windows. */
function Panel({ name }: { name: Show }) {
  const server = useServer();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!server || server.mode !== 'film') return null;
  if (name === 'library') return server.pieces.length > 0 && <Library pieces={server.pieces} skills={[]} root="" build={1} stage={server.stage} chosen={null} onUse={none} />;
  if (name === 'taste') return <TastePanel taste={server.taste} edits={server.edits} />;
  const { make } = server;
  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">{make && <MakeCard make={make} follow onFollow={none} />}</div>
      {make && make.board.scenes.length > 0 && <Scenes scenes={make.board.scenes} duration={DURATION} frame={-1} now={now} making={make.status === 'running'} onOpen={none} />}
    </div>
  );
}

function Hand() {
  const s = useSyncExternalStore(hand.subscribe, hand.get, hand.get);
  return (
    <IconPointerFilled
      aria-hidden
      className="pointer-events-none fixed top-0 left-0 z-200 size-6 text-paper drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)] transition-[transform,opacity] duration-600 ease-out"
      style={{ transform: `translate(${s.x}px, ${s.y}px) scale(${s.down ? 0.8 : 1})`, opacity: s.shown ? 1 : 0 }}
    />
  );
}

/** The real editor with a script in place of its server. /demo?show=make */
export function Player() {
  const [name] = useState<Show>(() => {
    const want = new URLSearchParams(location.search).get('show') as Show;
    return SHOWS.includes(want) ? want : 'edit';
  });
  useEffect(() => {
    const listen = (e: MessageEvent) => e.origin === location.origin && e.source === parent && typeof e.data?.demo === 'string' && setRunning(e.data.demo === 'run');
    addEventListener('message', listen);
    if (window.parent !== window) window.parent.postMessage({ demo: 'ready', show: name }, location.origin);
    return () => removeEventListener('message', listen);
  }, [name]);
  useEffect(() => {
    // Strict Mode runs effects twice in development; a show starts once
    const id = setTimeout(() => void play(name), 0);
    return () => clearTimeout(id);
  }, [name]);
  const whole = name === 'describe' || name === 'make' || name === 'edit';
  return (
    <div className="dark editor fixed inset-0 overflow-hidden">
      {whole ? <App /> : <Panel name={name} />}
      <Hand />
    </div>
  );
}
