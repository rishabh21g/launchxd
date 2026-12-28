import { IconAdjustmentsHorizontal, IconBooks, IconFileText, IconHeart, IconKeyboard, IconListDetails, IconLayoutSidebar, IconLayoutSidebarRight, IconPlus } from '@tabler/icons-react';
import { type RefObject, useEffect, useEffectEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { type PanelImperativeHandle, useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import { toast } from 'sonner';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { AgentPicker } from './AgentPicker';
import { post } from './api';
import { Chat } from './Chat';
import { Controls } from './Controls';
import { type Asked, ExportButton, videoName } from './ExportButton';
import { IconAction } from './IconAction';
import { Library } from './Library';
import { Scenes } from './Scenes';
import { Shortcuts } from './Shortcuts';
import { Plan } from './Plan';
import { TastePanel } from './TastePanel';
import { Timeline, type Zoom } from './Timeline';
import { Thumbnails } from './Thumbnails';
import { Transcript } from './Transcript';
import { Transport } from './Transport';
import type { Edit, FilmServer, Scene, Selection } from './types';
import type { Files } from './useAttachments';
import { useCut } from './useCut';
import { useHabits } from './useHabits';
import { useLayerLink } from './useLayerLink';
import { useLayers } from './useLayers';
import { useShortcuts } from './useShortcuts';
import { useStage } from './useStage';
import { useWords } from './useWords';
import { Viewer } from './Viewer';

const NONE: Scene[] = [];
/** Under this width the film, the chat and the controls do not fit beside each other. */
const NARROW = 1180;
/** What is left of the timeline when it is closed: its line of buttons. */
const LANE = 41;

const toggle = (panel: RefObject<PanelImperativeHandle | null>) => (panel.current?.isCollapsed() ? panel.current.expand() : panel.current?.collapse());

/** An open film: the chat on the left, the film and its time in the middle, what can be set by hand on the right. */
export function Editor({ server }: { server: FilmServer }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shownFilm = useStage(server.stage, server.build.id, picked ?? server.film, server.make?.status === 'running');
  const [piece, setPiece] = useState<string | null>(null);
  const [wanted, setTab] = useState('controls');
  const [exporting, setExporting] = useState(false);
  const [asked, setAsked] = useState<Asked>(null);
  const [thumbs, setThumbs] = useState(false);
  const [help, setHelp] = useState(false);
  // an iframe swallows a pointer that crosses it, so the film lets go of it while the divider is held
  const [resizing, setResizing] = useState(false);
  // the split is remembered in this browser
  const layout = useDefaultLayout({ id: 'launchxd-panels', storage: localStorage });
  const [chat, side] = [usePanelRef(), usePanelRef()];
  const [open, setOpen] = useState({ chat: true, side: true });
  const { film } = shownFilm;
  const zoom = useRef<Zoom>(null);

  const { make } = server;
  const making = make && make.status !== 'done' ? make : null;
  const scenes = make?.board.scenes ?? NONE;
  // what is changed by hand meanwhile is held by the server and written after it, so nothing is locked for it
  const editing = server.edits.some((e) => e.status === 'working' || e.status === 'checking');
  const locked = make?.status === 'running' ? 'Changes by hand wait until your video is ready.' : server.export.job?.status === 'running' ? 'Changes by hand wait for the export.' : null;
  const video = film?.film === 'main' && server.cut !== null;
  const layering = useLayers(video ? server.layers : null, locked);
  const stage = useLayerLink(shownFilm, layering);
  const cutting = useCut(video ? server.cut : null, stage, locked, editing ? (server.held?.count ?? 0) : null, server.edits.some((e) => e.status === 'ready'));
  // one thing is picked at a time, a clip or a layer, or nobody can tell what Delete takes
  useEffect(() => {
    if (layering.picked) cutting.clear();
  }, [layering.picked?.id]);
  useEffect(() => {
    if (cutting.part !== null) layering.pick(null);
  }, [cutting.part]);
  const picking = useWords(cutting);
  const [lane, setLane] = useState(true);
  const timeline = usePanelRef();
  const rows = useDefaultLayout({ id: 'launchxd-rows', panelIds: video ? ['picture', 'timeline'] : ['picture'], storage: localStorage });
  const cutHabits = useHabits(server.styles?.habits);
  // only the person's own video has a transcript
  const tab = (wanted === 'transcript' && !video) || (wanted === 'plan' && !server.plan) ? 'controls' : wanted;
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

  const openTab = (to: string) => {
    side.current?.expand();
    setTab(to);
  };
  /** To the chat's box, with a sentence begun when nothing is typed there yet. */
  const say = (start?: string) => {
    // at once, or what is typed next is taken for shortcuts
    flushSync(() => chat.current?.expand());
    const box = document.getElementById('change') as HTMLTextAreaElement | null;
    box?.focus();
    if (start && box && !box.value) document.execCommand('insertText', false, start); // as typed: the box hears of it, and it can be undone
  };
  useShortcuts({ server, stage, cutting, layering, picking, zoom, tab, video, onTab: openTab, onSay: () => say(), onExport: () => setExporting(true), onHelp: () => setHelp(true), onPanel: (which) => toggle(which === 'chat' ? chat : side) });
  useEffect(() => {
    if (innerWidth < NARROW) side.current?.collapse();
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

  const send = async (request: string, selection: Selection | null, files?: Files) => {
    if (!film) return false;
    // a layer stays picked while its values are set, and "export" is not about it
    const about = selection?.kind === 'layer' && /^\s*export\b/i.test(request) ? null : selection;
    const ok = await post('edits', { request, film: film.film, frame: about?.frame ?? stage.frame, fps: film.fps, selection: about, piece, ...files });
    if (ok && ok.said) {
      toast(String(ok.said));
      return true;
    }
    if (ok && ok.export) {
      // asked for the video in words: with a folder it starts at once, without one the window asks
      const { folder, name, ...choices } = ok.export as NonNullable<Asked>;
      const said = { ...choices, folder, name: name ?? videoName(server.project, film.film) };
      if (folder && !making && (await post('export/start', { film: film.film, width: film.width, height: film.height, ...said }))) return true;
      setAsked(said);
      setExporting(true);
      return true;
    }
    if (ok) {
      stage.clear();
      setPiece(null);
    }
    return Boolean(ok);
  };
  const goTo = (e: Edit) => {
    if (e.film !== film?.film) setPicked(e.film);
    else stage.seek(e.frame);
  };

  const count = (n: number) => n > 0 && <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground tabular-nums">{n}</span>;
  // four names do not fit a narrow panel: there only the open tab shows its own
  const name = (value: string, label: string) => <span className={value !== tab ? '@max-md:sr-only' : undefined}>{label}</span>;
  const held = (which: 'chat' | 'side') => ({ collapsible: true, collapsedSize: 0, onResize: (s: { inPixels: number }) => setOpen((o) => (o[which] === s.inPixels > 0 ? o : { ...o, [which]: s.inPixels > 0 })) });

  return (
    <div className="flex h-dvh flex-col gap-2 bg-stage p-2 select-none">
      <header className="flex h-9 shrink-0 items-center gap-2 px-1 text-sm">
        <IconAction label={open.chat ? 'Hide the chat' : 'Show the chat'} keys={['[']} pressed={open.chat} onClick={() => toggle(chat)}><IconLayoutSidebar /></IconAction>
        <img src="/mark.svg" alt="" className="ml-1 size-5" />
        <h1 className="sr-only">LaunchXd</h1>
        <span className="truncate font-heading text-[15px] font-semibold tracking-[-0.03em]">{server.project}</span>
        {film && film.films.length > 1 && <Select aria-label="Film" selectSize="sm" fullWidth={false} options={film.films.map((f) => ({ value: f, label: f }))} value={film.film} onValueChange={setPicked} />}
        <Button size="sm" variant="ghost" onClick={() => post('start/new')}>
          <IconPlus /> New
        </Button>
        <AgentPicker server={server} />
        <IconAction label="Keyboard shortcuts" keys={['?']} onClick={() => setHelp(true)}><IconKeyboard /></IconAction>
        <ExportButton server={server} film={film} frame={stage.frame} blocked={Boolean(making) || !server.build.ok} editing={editing} open={exporting} onOpen={(o) => (setAsked(null), setExporting(o))} onThumbnails={() => (setExporting(false), setThumbs(true))} asked={asked} />
        <IconAction label={open.side ? 'Hide the controls' : 'Show the controls'} keys={[']']} pressed={open.side} onClick={() => toggle(side)}><IconLayoutSidebarRight /></IconAction>
      </header>
      <Thumbnails server={server} film={film} busy={locked ?? (editing ? 'New ones can be made when the edit that is running is done.' : null)} open={thumbs} onOpen={setThumbs} onAsk={(t) => send(t, null)} />
      <Shortcuts open={help} onOpen={setHelp} />
      <ResizablePanelGroup orientation="horizontal" className={`min-h-0 flex-1 ${resizing ? '[&_iframe]:pointer-events-none' : ''}`} defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged}>
        <ResizablePanel id="chat" panelRef={chat} defaultSize="340px" minSize="280px" maxSize="40%" groupResizeBehavior="preserve-pixel-size" {...held('chat')}>
          <aside aria-label="Chat" data-surface="panel" className="h-full overflow-hidden rounded-xl border">
            <Chat server={server} making={making} follow={follow} onFollow={setFollow} stage={stage} piece={piece} onDropPiece={() => setPiece(null)} onSend={send} onSeek={goTo} />
          </aside>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize the chat" onPointerDown={() => setResizing(true)} />
        <ResizablePanel id="film" minSize="420px">
          <main data-surface="panel" className="flex h-full min-w-0 flex-col overflow-hidden rounded-xl border">
            <ResizablePanelGroup orientation="vertical" className="min-h-0 flex-1" defaultLayout={rows.defaultLayout} onLayoutChanged={rows.onLayoutChanged}>
              <ResizablePanel id="picture" minSize="160px" className="flex flex-col">
                <Viewer stage={stage} layering={layering} build={server.build} making={making} locked={editing || Boolean(locked)} piece={piece} onDropPiece={() => setPiece(null)} onSend={send} />
              </ResizablePanel>
              {video && (
                <>
                  <ResizableHandle aria-label="Resize the timeline" onPointerDown={() => setResizing(true)} />
                  <ResizablePanel id="timeline" panelRef={timeline} defaultSize="200px" minSize="144px" maxSize="60%" collapsible collapsedSize={`${LANE}px`} groupResizeBehavior="preserve-pixel-size" onResize={(s) => setLane(s.inPixels > LANE + 1)}>
                    <Timeline cutting={cutting} layering={layering} stage={stage} zoom={zoom} open={lane} onOpen={() => toggle(timeline)} />
                  </ResizablePanel>
                </>
              )}
            </ResizablePanelGroup>
            {scenes.length > 0 && film && film.film === 'main' && !making?.blank && (
              <Scenes scenes={scenes} duration={film.duration} frame={stage.frame} now={now} making={making?.status === 'running'} onOpen={(s) => (setFollow(false), stage.playFrom(s.from, s.to))} />
            )}
            <Transport stage={stage} total={cutting.ready && cutting.whole && lane ? cutting.total : undefined} />
          </main>
        </ResizablePanel>
        <ResizableHandle aria-label="Resize the controls" onPointerDown={() => setResizing(true)} />
        <ResizablePanel id="side" panelRef={side} defaultSize="320px" minSize="280px" maxSize="40%" groupResizeBehavior="preserve-pixel-size" {...held('side')}>
          <aside aria-label="Controls" data-surface="panel" className="h-full overflow-hidden rounded-xl border">
            <Tabs variant="underline" value={tab} onValueChange={setTab} className="flex h-full min-h-0 flex-col">
              <div className="@container shrink-0">
                <TabsList className="w-full px-2 pt-1">
                  <TabsTrigger value="controls" title="Controls (1)"><IconAdjustmentsHorizontal /> {name('controls', 'Controls')}</TabsTrigger>
                  <TabsTrigger value="library" title="Library (2)"><IconBooks /> {name('library', 'Library')}</TabsTrigger>
                  <TabsTrigger value="taste" title="Taste (3)"><IconHeart /> {name('taste', 'Taste')} {count(server.taste.suggestions.length + (video ? (server.styles?.suggestions.length ?? 0) : 0))}</TabsTrigger>
                  {video && <TabsTrigger value="transcript" title="Transcript (4)"><IconFileText /> {name('transcript', 'Transcript')}</TabsTrigger>}
                  {server.plan && <TabsTrigger value="plan" title="Plan (5)"><IconListDetails /> {name('plan', 'Plan')}</TabsTrigger>}
                </TabsList>
              </div>
              <TabsContent value="controls" className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <Controls film={film} layering={layering} cutting={cutting} stage={stage} onSay={say} styles={video ? server.styles : null} locked={locked} editing={editing} skills={server.skills} onAsk={(t) => send(t, null)} />
              </TabsContent>
              <TabsContent value="library" className="mt-0 min-h-0 flex-1">
                <Library pieces={server.pieces} skills={server.skills} root={server.root} build={server.build.id} stage={server.stage} chosen={piece} onUse={(p) => setPiece(piece === p ? null : p)} />
              </TabsContent>
              <TabsContent value="taste" className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <TastePanel taste={server.taste} edits={server.edits} styles={video ? server.styles : null} />
              </TabsContent>
              {server.plan && (
                <TabsContent value="plan" className="mt-0 min-h-0 flex-1">
                  <Plan text={server.plan} onSay={say} />
                </TabsContent>
              )}
              {video && (
                <TabsContent value="transcript" className="mt-0 min-h-0 flex-1">
                  <Transcript cutting={cutting} picking={picking} stage={stage} habits={cutHabits.habits} onHabits={cutHabits.change} onUsed={cutHabits.used} />
                </TabsContent>
              )}
            </Tabs>
          </aside>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
