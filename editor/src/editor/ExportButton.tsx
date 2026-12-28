import { IconFolder, IconFolderOpen, IconLoader2, IconMovie, IconPhoto, IconPlayerStopFilled, IconUpload } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/wensity/button';
import { Dialog, DialogScrollBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/wensity/dialog';
import { Input } from '@/components/wensity/input';
import { Select } from '@/components/wensity/select';
import { Switch } from '@/components/wensity/switch';
import { post } from './api';
import { ended, longer, since, videos } from './export-words';
import { Exporting } from './Exporting';
import { ExportShapes } from './ExportShapes';
import { rowsFor, type ShapeRow, ticked } from './shapes';
import type { Choices, Film, FilmServer, Fits, ShapeId } from './types';

/** What a message in the chat already said about the export. */
export type Asked = ({ folder: string | null; name: string | null; shapes?: ShapeId[] } & Partial<Choices>) | null;
export const videoName = (project: string, film: string) => (film === 'main' ? project : `${project}-${film}`);

type Props = { asked: Asked; server: FilmServer; film: Film | null; /** where the film is now: that picture is shown in each shape */ frame: number; blocked: boolean; /** an edit is running: the choices can be made, and it can start after it */ editing: boolean; open: boolean; onOpen: (open: boolean) => void; /** opens the thumbnails instead */ onThumbnails: () => void };

const LARGER = [{ value: '1440p', label: '1440p', short: 1440 }, { value: '4k', label: '4K', short: 2160 }];
const QUALITY = [
  { value: 'high', label: 'High' },
  { value: 'best', label: 'Best', description: 'largest file' },
  { value: 'small', label: 'Smaller file' },
];

/** Asks what the video is like and where it goes, then renders it. It goes on when the window is closed. */
export function ExportButton({ server, film, frame, blocked, editing, open, onOpen, onThumbnails, asked }: Props) {
  const { job, folder: usual, choices: last, speeds, browse } = server.export;
  const { all, last: lastShapes, fits: lastFits } = server.export.shapes;
  const running = job?.status === 'running';
  const [folder, setFolder] = useState(usual);
  const [name, setName] = useState('');
  const [choices, setChoices] = useState(last);
  const choose = (patch: object) => setChoices((c) => ({ ...c, ...patch }));
  const rows = film ? rowsFor(all, film) : [];
  const [on, setOn] = useState<ShapeRow['id'][]>(['film']);
  const [fits, setFits] = useState<Fits>({});
  const [shown, setShown] = useState<ShapeRow['id']>('film');
  const [still, setStill] = useState(0);
  const fills = Boolean(server.footage && film?.film === 'main');
  const others = on.filter((id): id is ShapeId => id !== 'film');
  const howOf = (id: ShapeId) => (fills ? (fits[id] ?? { how: 'fill' as const, focus: 0.5 }) : { how: 'backdrop' as const, focus: 0.5 });
  // each shape that is filled is drawn by itself; the others share one drawing
  const drawings = others.filter((id) => howOf(id).how === 'fill').length + (on.includes('film') || others.some((id) => howOf(id).how === 'backdrop') ? 1 : 0);
  // a camera has blurred the person's own video already, and took only so many pictures of it: more of them move only what is on top
  const blurs = !fills;
  const short = film ? Math.min(film.width, film.height) : 1080;
  const sizes = [{ value: 'film', label: `${short}p` }, ...LARGER.filter((s) => s.short > short)];
  const own = film?.fps ?? 30;
  // as the master does it: whole multiples of the film's own rate, so one that gives no more than its own is left out
  const at = (aim: number) => Math.max(own, own * Math.floor(aim / own));
  const twice = longer(at(120), at(60));
  const rates = [
    ...[120, 60].filter((aim) => at(aim) > own).map((aim) => ({ value: String(aim), label: `${at(aim)} fps`, description: aim === 120 ? twice : undefined })),
    { value: 'film', label: `${own} fps` },
  ];
  const speed = [
    { value: 'auto', label: 'Automatic', description: 'fits this computer' },
    { value: 'fastest', label: 'Fastest', description: speeds && speeds.fastest === speeds.auto ? 'same as Automatic here' : 'uses more of it' },
    { value: 'cool', label: 'Keep it cool', description: 'slower and quieter' },
  ];
  // one that this film does not have is as good as its own
  const has = (all: { value: string }[], v: string) => (all.some((a) => a.value === v) ? v : 'film');
  const rate = has(rates, choices.fps);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  const openedAt = useRef(0);
  // each time it opens, it starts from the last folder and this film's name
  useEffect(() => {
    if (!open || !film) return;
    openedAt.current = performance.now();
    setFolder(asked?.folder ?? usual);
    setName(asked?.name ?? videoName(server.project, film.film));
    const { folder: _, name: __, shapes, ...said } = asked ?? {};
    const start = ticked(rows, all, shapes ?? lastShapes, film);
    setOn(start.length ? start : ['film']);
    setShown(start.find((id) => id !== 'film') ?? 'film');
    setFits(lastFits);
    setStill(frame);
    setChoices({ ...last, ...said });
  }, [open, film?.film]);

  const was = useRef(running);
  useEffect(() => {
    const end = was.current && job && !running ? ended(job.status, job.files.filter((f) => f.file).length, job.files.length) : null;
    if (end && job?.file) {
      (end.good ? toast.success : toast.warning)(end.text, { description: end.good ? job.file : job.error?.slice(-300), duration: 15_000, action: { label: 'Show file', onClick: () => void post('export/reveal') }, cancel: { label: 'Thumbnail', onClick: onThumbnails } });
      if (job.status === 'done') onOpen(false);
    } else if (end) toast.error(end.text, { description: job?.error?.slice(-300), duration: 15_000 });
    was.current = running;
  }, [job?.status]);

  const start = async () => {
    // the Enter that sent “export the video” from the chat is not an answer to where it should go
    if (busy || running || !on.length || blocked || editing || performance.now() - openedAt.current < 500) return;
    setBusy(true);
    await post('export/start', { film: film?.film, width: film?.width, height: film?.height, folder, name, ...choices, shapes: on.map((id) => (id === 'film' ? { id } : { id, ...howOf(id) })) });
    setBusy(false);
  };
  const pick = async () => {
    if (busy) return; // the button is not disabled for it, or it would lose the focus
    setBusy(true);
    const r = await post('export/browse', { folder });
    if (r && typeof r.folder === 'string') setFolder(r.folder);
    setBusy(false);
  };

  return (
    <>
      <Button size="sm" disabled={!film || (blocked && !running)} variant={running ? 'secondary' : 'default'} title={blocked && !running ? 'The film is not ready to export yet' : 'Export the video (E)'} onClick={() => onOpen(true)}>
        {running ? <><IconLoader2 className="animate-spin motion-reduce:animate-none" /> <span className="tabular-nums">Exporting {job.progress ? `${Math.floor(job.progress.percent)}%` : since(job.at)}</span></> : <><IconUpload /> Export</>}
      </Button>
      <Dialog open={open && Boolean(film)} onOpenChange={onOpen}>
        <DialogContent variant="scrollable">
          <DialogHeader>
            <DialogTitle>{running ? job.files.length > 1 ? 'Exporting your videos' : 'Exporting your video' : 'Export the video'}</DialogTitle>
            <DialogDescription>{running ? 'You can close this and keep looking around. Edits wait until it is done.' : blocked ? 'The film is not ready to export yet.' : editing ? 'It can start when the edit that is running is done.' : 'A long film can take many minutes, and 4K or 120 fps much longer.'}</DialogDescription>
          </DialogHeader>
          <form
            className="flex min-h-0 flex-1 flex-col"
            onSubmit={(e) => {
              e.preventDefault();
              void start();
            }}
          >
            {running ? (
              <DialogScrollBody>
                <Exporting job={job} all={all} />
              </DialogScrollBody>
            ) : (
              <DialogScrollBody className="flex flex-col gap-4">
                <div className="flex items-end gap-2">
                  <Input label="Folder" containerClassName="flex-1" leftIcon={<IconFolder />} autoComplete="off" spellCheck={false} value={folder} onChange={(e) => setFolder(e.target.value)} />
                  {browse && (
                    <Button type="button" variant="secondary" aria-disabled={busy} onClick={pick}>
                      <IconFolderOpen /> Browse
                    </Button>
                  )}
                </div>
                <Input label="Name" leftIcon={<IconMovie />} rightIcon={<span className="text-xs">.mp4</span>} autoComplete="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
                {film && <ExportShapes rows={rows} film={film} fills={fills} on={on} onChange={setOn} fits={fits} onFit={(id, fit) => setFits((f) => ({ ...f, [id]: fit }))} shown={shown} onShow={setShown} stage={server.stage} build={server.build.id} frame={still} />}
                {drawings > 1 && <p className="text-xs text-muted-foreground">Each shape that is filled is drawn by itself, so this takes up to {drawings} times as long as one.</p>}
                <div className="grid grid-cols-2 gap-x-2 gap-y-4">
                  <Select label="Size" options={sizes} value={has(sizes, choices.size)} onValueChange={(size) => choose({ size })} />
                  <Select label="Frame rate" contentClassName="min-w-[18rem]" options={rates} value={rate} onValueChange={(fps) => choose({ fps })} />
                  <Select label="Quality" options={QUALITY} value={choices.quality} onValueChange={(quality) => choose({ quality })} />
                  <Select label="Speed" hint="Never changes how the video looks" contentClassName="min-w-[18rem]" options={speed} value={choices.speed} onValueChange={(speed) => choose({ speed })} />
                </div>
                {rate === '120' && (
                  <p className="text-xs text-muted-foreground">
                    {at(120)} fps takes {twice}. Most sites play 60 at most, and QuickTime may show it in slow motion.{!blurs && ' Only titles and zooms get smoother.'}
                  </p>
                )}
                {blurs && <Switch label="Motion blur" switchSize="sm" checked={choices.blur} onCheckedChange={(blur) => choose({ blur })} />}
              </DialogScrollBody>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onThumbnails}>
                <IconPhoto /> Thumbnails
              </Button>
              {running ? (
                <Button type="button" variant="secondary" onClick={() => post('export/stop')}>
                  <IconPlayerStopFilled /> Stop
                </Button>
              ) : (
                <Button type="submit" loading={busy} disabled={blocked || editing || !on.length || !folder.trim() || !name.trim()}>
                  {!busy && <IconUpload />} Export{on.length > 1 && ` ${videos(on.length)}`}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
