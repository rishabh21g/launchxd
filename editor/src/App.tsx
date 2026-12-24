import { IconBooks, IconFileText, IconHeart, IconKeyboard, IconPlus, IconWand } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useDefaultLayout } from 'react-resizable-panels';
import { toast } from 'sonner';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { AgentPicker } from './editor/AgentPicker';
import { post, useServer } from './editor/api';
import { ChatOptions } from './editor/ChatOptions';
import { Composer } from './editor/Composer';
import { Edits } from './editor/Edits';
import { type Asked, ExportButton, videoName } from './editor/ExportButton';
import { MakeCard } from './editor/MakeCard';
import { Library } from './editor/Library';
import { Start } from './editor/Start';
import { Scenes } from './editor/Scenes';
import { control, Shortcuts, TABS } from './editor/Shortcuts';
import { Timeline, type Zoom } from './editor/Timeline';
import { TastePanel } from './editor/TastePanel';
import { Transcript } from './editor/Transcript';
import { Transport } from './editor/Transport';
import type { Files } from './editor/useAttachments';
import type { Edit, FilmServer, Scene, Selection } from './editor/types';
import { useCut } from './editor/useCut';
import { useHabits } from './editor/useHabits';
import { useStage } from './editor/useStage';
import { useWords } from './editor/useWords';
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
  const [wanted, setTab] = useState('edits');
  const [exporting, setExporting] = useState(false);
  const [asked, setAsked] = useState<Asked>(null);
  const [help, setHelp] = useState(false);
  // an iframe swallows a pointer that crosses it, so the film lets go of it while the divider is held
  const [resizing, setResizing] = useState(false);
  // the split is remembered in this browser
  const layout = useDefaultLayout({ id: 'launchxd-windows', storage: localStorage });
  const { film } = stage;
  const zoom = useRef<Zoom>(null);

  const { make } = server;
  const making = make && make.status !== 'done' ? make : null;
  const scenes = make?.board.scenes ?? NONE;
  const busy = server.edits.some((e) => e.status === 'working' || e.status === 'checking');
  const locked = make?.status === 'running' ? 'Cutting waits until your video is ready.' : busy ? 'Cutting waits for the edit that is running.' : server.export.job?.status === 'running' ? 'Cutting waits for the export.' : null;
  const video = film?.film === 'main' && server.cut !== null;
  const cutting = useCut(video ? server.cut : null, stage, locked);
  const picking = useWords(cutting);
  const [lane, setLane] = useState(() => localStorage.getItem('launchxd-timeline') !== 'closed');
  const showLane = (open: boolean) => {
    localStorage.setItem('launchxd-timeline', open ? 'open' : 'closed');
    setLane(open);
  };
  const cutHabits = useHabits(server.styles?.habits);
  // only the person's own video has a transcript
  const tab = wanted === 'transcript' && !video ? 'edits' : wanted;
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

  /** The keys that cut. Says whether the key was one of them. */
  const cutKey = (key: string, shift: boolean) => {
    const remove = tab === 'transcript' && picking.run ? picking.remove : cutting.remove;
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
    if (key === ' ') stage.toggle();
    if (key === 'ArrowLeft') stage.seek(stage.frame - (shift ? 10 : 1));
    if (key === 'ArrowRight') stage.seek(stage.frame + (shift ? 10 : 1));
    if (key === 'Home') stage.seek(0);
    if (key === 'End') stage.seek(Infinity);
    if (key === 'Escape') {
      stage.clear();
      cutting.clear();
      picking.pick(null);
    }
    if (cutting.ready && cutKey(key, shift)) return;
    const k = key.toLowerCase();
    if (k === 'm') stage.mute();
    if (k === 'e') setExporting(true);
    if (k === '?') setHelp(true);
    if (TABS[k] && (TABS[k] !== 'transcript' || video)) setTab(TABS[k]);
    if (k === '/') {
      // at once, or what is typed next is taken for shortcuts; Taste has no box, so its tab changes first
      if (tab === 'taste') flushSync(() => setTab('edits'));
      document.getElementById('change')?.focus();
    }
    const ready = server.edits.findLast((x) => x.status === 'ready');
    if (ready && k === 'k') void post('edits/keep', { id: ready.id });
    if (ready && k === 'undo') void post('edits/undo', { id: ready.id });
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const undo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
      if (e.altKey || ((e.metaKey || e.ctrlKey) && !undo) || control(e.target as HTMLElement, e.key)) return;
      if (e.key.startsWith('Arrow') && /Up|Down/.test(e.key) && !cuts()) return; // they scroll, where there is nothing to cut
      if (undo || [' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', '/'].includes(e.key)) e.preventDefault();
      if (undo && e.repeat) return;
      onKey(undo ? (e.shiftKey ? 'redo' : 'undo') : e.key, e.shiftKey);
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


  const send = async (request: string, selection: Selection | null, files?: Files) => {
    if (!film) return false;
    const ok = await post('edits', { request, film: film.film, frame: selection?.frame ?? stage.frame, fps: film.fps, selection, piece, ...files });
    if (ok && ok.said) {
      toast(String(ok.said));
      return true;
    }
    if (ok && ok.export) {
      // asked for the video in words: with a folder it starts at once, without one the window asks
      const { folder, name } = ok.export as { folder: string | null; name: string | null };
      const said = { folder, name: name ?? videoName(server.project, film.film) };
      if (folder && !making && (await post('export/start', { film: film.film, ...said }))) return true;
      setAsked(said);
      setExporting(true);
      return true;
    }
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

  // four names do not fit a narrow panel: there only the open tab shows its own
  const name = (value: string, label: string) => <span className={video && value !== tab ? '@max-md:sr-only' : undefined}>{label}</span>;

  return (
    <div className="flex h-dvh flex-col gap-2 bg-stage p-2 select-none">
      <header className="flex h-9 shrink-0 items-center gap-3 px-2 text-sm">
        <img src="/mark.svg" alt="" className="size-5" />
        <h1 className="font-heading text-[15px] font-semibold tracking-[-0.03em]">LaunchXd</h1>
        <span className="truncate text-muted-foreground">{server.project}</span>
        {film && film.films.length > 1 && <Select aria-label="Film" selectSize="sm" fullWidth={false} options={film.films.map((f) => ({ value: f, label: f }))} value={film.film} onValueChange={setPicked} />}
        <Button size="sm" variant="ghost" onClick={() => post('start/new')}>
          <IconPlus /> New
        </Button>
        <AgentPicker server={server} />
        <Button size="sm" variant="ghost" className="w-7 px-0" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setHelp(true)}>
          <IconKeyboard />
        </Button>
        <ExportButton server={server} film={film?.film ?? null} blocked={Boolean(making) || !server.build.ok} open={exporting} onOpen={(o) => (setAsked(null), setExporting(o))} asked={asked} />
      </header>
      <Shortcuts open={help} onOpen={setHelp} />
      <ResizablePanelGroup orientation="horizontal" className={`min-h-0 flex-1 ${resizing ? '[&_iframe]:pointer-events-none' : ''}`} defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged}>
        <ResizablePanel id="film" minSize="420px">
        <main data-surface="panel" className="flex h-full min-w-0 flex-col rounded-xl border">
          <Viewer stage={stage} build={server.build} making={making} piece={piece} onDropPiece={() => setPiece(null)} onSend={send} />
          {scenes.length > 0 && film && film.film === 'main' && !making?.blank && (
            <Scenes scenes={scenes} duration={film.duration} frame={stage.frame} now={now} making={making?.status === 'running'} onOpen={(s) => (setFollow(false), stage.playFrom(s.from, s.to))} />
          )}
          {video && <Timeline cutting={cutting} stage={stage} zoom={zoom} open={lane} onOpen={showLane} />}
          <Transport stage={stage} total={cutting.ready && cutting.whole && lane ? cutting.total : undefined} />
        </main>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize the windows" onPointerDown={() => setResizing(true)} />
        <ResizablePanel id="side" defaultSize="352px" minSize="300px" maxSize="50%" groupResizeBehavior="preserve-pixel-size">
        <aside data-surface="panel" className="h-full overflow-hidden rounded-xl border">
          <Tabs variant="underline" value={tab} onValueChange={setTab} className="flex h-full min-h-0 flex-col">
            <div className="@container shrink-0">
              <TabsList className="w-full px-2 pt-1">
                <TabsTrigger value="edits" title="Edits (1)"><IconWand /> {name('edits', 'Edits')} {count(waiting)}</TabsTrigger>
                <TabsTrigger value="library" title="Library (2)"><IconBooks /> {name('library', 'Library')}</TabsTrigger>
                <TabsTrigger value="taste" title="Taste (3)"><IconHeart /> {name('taste', 'Taste')} {count(server.taste.suggestions.length + (video ? (server.styles?.suggestions.length ?? 0) : 0))}</TabsTrigger>
                {video && <TabsTrigger value="transcript" title="Transcript (4)"><IconFileText /> {name('transcript', 'Transcript')}</TabsTrigger>}
              </TabsList>
            </div>
            <TabsContent value="edits" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              {making && <MakeCard make={making} follow={follow} onFollow={setFollow} />}
              {(server.edits.length > 0 || !making) && <Edits edits={server.edits} onSeek={goTo} footage={server.footage} onAsk={(t) => send(t, null)} />}
              {make?.status === 'done' && <MakeCard make={make} />}
            </TabsContent>
            <TabsContent value="library" className="mt-0 min-h-0 flex-1">
              <Library pieces={server.pieces} skills={server.skills} root={server.root} build={server.build.id} stage={server.stage} chosen={piece} onUse={(p) => setPiece(piece === p ? null : p)} />
            </TabsContent>
            <TabsContent value="taste" className="mt-0 min-h-0 flex-1 overflow-y-auto">
              <TastePanel taste={server.taste} edits={server.edits} styles={video ? server.styles : null} />
            </TabsContent>
            {video && (
              <TabsContent value="transcript" className="mt-0 min-h-0 flex-1">
                <Transcript cutting={cutting} picking={picking} stage={stage} habits={cutHabits.habits} onHabits={cutHabits.change} onUsed={cutHabits.used} />
              </TabsContent>
            )}
            {tab !== 'taste' && (
              <div className="shrink-0 border-t p-2.5">
                <Composer id="change" piece={piece} onDropPiece={() => setPiece(null)} placeholder={piece ? 'Click where it goes, or say it here' : server.footage ? 'Say a change, like “cut the pauses”' : server.full ? 'Ask, say a change, or type / for skills' : 'Say a change, or “export”'} takesDrops={!stage.selection} commands={server.menu?.commands} onSend={(t, files) => send(t, null, files)} />
                {server.full && server.options && <ChatOptions options={server.options} menu={server.menu ?? null} />}
              </div>
            )}
          </Tabs>
        </aside>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
