import { IconBooks, IconHeart, IconPlus, IconWand } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useDefaultLayout } from 'react-resizable-panels';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { post, useServer } from './editor/api';
import { Composer } from './editor/Composer';
import { Edits } from './editor/Edits';
import { MakeCard } from './editor/MakeCard';
import { Library } from './editor/Library';
import { Start } from './editor/Start';
import { Scenes } from './editor/Scenes';
import { TastePanel } from './editor/TastePanel';
import { Transport } from './editor/Transport';
import type { Edit, FilmServer, Scene, Selection } from './editor/types';
import { useStage } from './editor/useStage';
import { Viewer } from './editor/Viewer';

export function App() {
  const server = useServer();
  if (!server) return <p className="grid h-dvh place-items-center text-sm text-muted-foreground">Connecting</p>;
  // a new folder is a new page: nothing of the last film carries over
  return server.mode === 'start' ? <Start server={server} /> : <Editor key={server.root} server={server} />;
}

const NONE: Scene[] = [];

function Editor({ server }: { server: FilmServer }) {
  const [picked, setPicked] = useState<string | null>(null);
  const stage = useStage(server.stage, server.build.id, picked ?? server.film, server.make?.status === 'running');
  const [piece, setPiece] = useState<string | null>(null);
  const [tab, setTab] = useState('edits');
  // an iframe swallows a pointer that crosses it, so the film lets go of it while the divider is held
  const [resizing, setResizing] = useState(false);
  // the split is remembered in this browser
  const layout = useDefaultLayout({ id: 'launchxd-windows', storage: localStorage });
  const { film } = stage;

  const { make } = server;
  const making = make && make.status !== 'done' ? make : null;
  const scenes = make?.board.scenes ?? NONE;
  const [follow, setFollow] = useState(true);
  const [now, setNow] = useState(Date.now);
  const running = make?.status === 'running';
  useEffect(() => {
    if (!running) return;
    const tick = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(tick);
  }, [running]);

  // Follow the work: when a new picture is up, play the scene that changed last. Never while the person is busy with
  // something they selected.
  const seen = useRef(Math.max(0, ...scenes.map((s) => s.at)));
  const shownAt = useRef(0);
  const showLatest = useEffectEvent(() => {
    const last = scenes.filter((s) => s.drawn).sort((a, b) => b.at - a.at)[0];
    // the list can hear of a scene before its picture is up; wait for the picture
    if (!last || last.at <= seen.current || last.at > shownAt.current) return;
    seen.current = last.at;
    if (follow && running && !stage.selection) stage.playFrom(last.from, last.to);
  });
  const latest = Math.max(0, ...scenes.map((s) => (s.drawn ? s.at : 0)));
  useEffect(() => {
    shownAt.current = Date.now();
  }, [stage.shown?.key]);
  useEffect(() => showLatest(), [stage.shown?.key, latest]);

  const onKey = useEffectEvent((key: string, shift: boolean) => {
    if (key === ' ') stage.toggle();
    if (key === 'ArrowLeft') stage.seek(stage.frame - (shift ? 10 : 1));
    if (key === 'ArrowRight') stage.seek(stage.frame + (shift ? 10 : 1));
    if (key === 'Home') stage.seek(0);
    if (key === 'End') stage.seek(Infinity);
    if (key === 'Escape') stage.clear();
    if (key.toLowerCase() === 'm') stage.mute();
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // a focused control keeps its own keys; Space on a button presses the button
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('button,input,textarea,[role=tab],[role=listbox],[role=combobox]')) return;
      if ([' ', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) e.preventDefault();
      onKey(e.key, e.shiftKey);
    };
    addEventListener('keydown', down);
    return () => removeEventListener('keydown', down);
  }, []);
  useEffect(() => {
    if (!resizing) return;
    const end = () => setResizing(false);
    addEventListener('pointerup', end, true);
    addEventListener('pointercancel', end, true);
    return () => {
      removeEventListener('pointerup', end, true);
      removeEventListener('pointercancel', end, true);
    };
  }, [resizing]);
  useEffect(() => {
    if (stage.key) onKey(stage.key.key, stage.key.shift);
  }, [stage.key]);


  const send = async (request: string, selection: Selection | null) => {
    if (!film) return false;
    const ok = await post('edits', { request, film: film.film, frame: selection?.frame ?? stage.frame, fps: film.fps, selection, piece });
    if (ok) {
      stage.clear();
      setPiece(null);
      setTab('edits');
    }
    return Boolean(ok);
  };
  const goTo = (e: Edit) => {
    if (e.film !== film?.film) setPicked(e.film);
    else stage.seek(e.frame);
  };
  const waiting = server.edits.filter((e) => e.status === 'ready').length;

  const count = (n: number) => n > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">{n}</span>;

  return (
    <div className="flex h-dvh flex-col gap-2 bg-stage p-2 select-none">
      <header className="flex h-9 shrink-0 items-center gap-3 px-2 text-sm">
        <img src="/mark.svg" alt="" className="size-5" />
        <h1 className="font-heading text-[15px] font-semibold tracking-[-0.03em]">LaunchXd</h1>
        <span className="truncate text-muted-foreground">{server.project}</span>
        {film && film.films.length > 1 && <Select aria-label="Film" selectSize="sm" fullWidth={false} options={film.films.map((f) => ({ value: f, label: f }))} value={film.film} onValueChange={setPicked} />}
        <Button size="sm" variant="ghost" onClick={() => post('start/new')}>
          <IconPlus /> New film
        </Button>
        <span className={`ml-auto flex items-center gap-1.5 text-xs ${server.online ? 'text-muted-foreground' : 'text-destructive'}`}>
          <i className={`size-1.5 rounded-full ${server.online && !server.problem ? 'bg-primitive-success' : 'bg-destructive'}`} />
          {!server.online ? 'Not connected' : server.problem ? `${server.agent} is not ready` : server.agent}
        </span>
      </header>
      <ResizablePanelGroup orientation="horizontal" className={`min-h-0 flex-1 ${resizing ? '[&_iframe]:pointer-events-none' : ''}`} defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged}>
        <ResizablePanel id="film" minSize="420px">
        <main data-surface="panel" className="flex h-full min-w-0 flex-col rounded-xl border">
          <Viewer stage={stage} build={server.build} making={making} piece={piece} onDropPiece={() => setPiece(null)} onSend={send} />
          {scenes.length > 0 && film && film.film === 'main' && !making?.blank && (
            <Scenes scenes={scenes} duration={film.duration} frame={stage.frame} now={now} making={making?.status === 'running'} onOpen={(s) => (setFollow(false), stage.playFrom(s.from, s.to))} />
          )}
          <Transport stage={stage} />
        </main>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize the windows" onPointerDown={() => setResizing(true)} />
        <ResizablePanel id="side" defaultSize="352px" minSize="300px" maxSize="50%" groupResizeBehavior="preserve-pixel-size">
        <aside data-surface="panel" className="h-full overflow-hidden rounded-xl border">
          <Tabs variant="underline" value={tab} onValueChange={setTab} className="flex h-full min-h-0 flex-col">
            <TabsList className="shrink-0 px-2 pt-1">
              <TabsTrigger value="edits"><IconWand /> Edits {count(waiting)}</TabsTrigger>
              <TabsTrigger value="library"><IconBooks /> Library</TabsTrigger>
              <TabsTrigger value="taste"><IconHeart /> Taste {count(server.taste.suggestions.length)}</TabsTrigger>
            </TabsList>
            <TabsContent value="edits" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              {making && <MakeCard make={making} follow={follow} onFollow={setFollow} />}
              {(server.edits.length > 0 || !making) && <Edits edits={server.edits} onSeek={goTo} />}
              {make?.status === 'done' && <MakeCard make={make} />}
            </TabsContent>
            <TabsContent value="library" className="mt-0 min-h-0 flex-1">
              <Library pieces={server.pieces} skills={server.skills} root={server.root} build={server.build.id} stage={server.stage} chosen={piece} onUse={(p) => setPiece(piece === p ? null : p)} />
            </TabsContent>
            <TabsContent value="taste" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              <TastePanel taste={server.taste} edits={server.edits} />
            </TabsContent>
            {tab !== 'taste' && (
              <div className="shrink-0 border-t p-2.5">
                <Composer piece={piece} onDropPiece={() => setPiece(null)} placeholder={piece ? 'Click where it goes, or say it here' : 'Change this moment, or the film'} onSend={(t) => send(t, null)} />
              </div>
            )}
          </Tabs>
        </aside>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
