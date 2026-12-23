import { IconFolder, IconFolderOpen, IconLoader2, IconMovie, IconPlayerStopFilled, IconUpload } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/wensity/button';
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/wensity/dialog';
import { Input } from '@/components/wensity/input';
import { post } from './api';
import type { FilmServer } from './types';

const since = (at: number) => {
  const s = Math.max(0, Math.floor((Date.now() - at) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** What a message in the chat already said about the export. */
export type Asked = { folder: string | null; name: string | null } | null;
export const videoName = (project: string, film: string) => (film === 'main' ? project : `${project}-${film}`);

type Props = { asked: Asked; server: FilmServer; film: string | null; blocked: boolean; open: boolean; onOpen: (open: boolean) => void };

/** Asks where the video goes, then renders it. It goes on when the window is closed. */
export function ExportButton({ server, film, blocked, open, onOpen, asked }: Props) {
  const { job, folder: usual, browse } = server.export;
  const running = job?.status === 'running';
  const [folder, setFolder] = useState(usual);
  const [name, setName] = useState('');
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
    setName(asked?.name ?? videoName(server.project, film));
  }, [open, film]);

  const was = useRef(running);
  useEffect(() => {
    if (was.current && job?.status === 'done') {
      toast.success('Your video is ready.', { description: job.file, duration: 15_000, action: { label: 'Show file', onClick: () => void post('export/reveal') } });
      onOpen(false);
    }
    if (was.current && job?.status === 'failed') toast.error('The video could not be exported.', { description: job.error?.slice(-300), duration: 15_000 });
    was.current = running;
  }, [job?.status]);

  const start = async () => {
    // the Enter that sent “export the video” from the chat is not an answer to where it should go
    if (busy || running || blocked || performance.now() - openedAt.current < 500) return;
    setBusy(true);
    await post('export/start', { film, folder, name });
    setBusy(false);
  };
  const pick = async () => {
    setBusy(true);
    const r = await post('export/browse', { folder });
    if (r && typeof r.folder === 'string') setFolder(r.folder);
    setBusy(false);
  };

  return (
    <>
      <Button size="sm" disabled={!film || (blocked && !running)} variant={running ? 'secondary' : 'default'} title={blocked && !running ? 'The film is not ready to export yet' : 'Export the video (E)'} onClick={() => onOpen(true)}>
        {running ? <><IconLoader2 className="animate-spin motion-reduce:animate-none" /> Exporting {since(job.at)}</> : <><IconUpload /> Export</>}
      </Button>
      <Dialog open={open && Boolean(film)} onOpenChange={onOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{running ? 'Exporting your video' : 'Where should the video go?'}</DialogTitle>
            <DialogDescription>{running ? 'You can close this and keep looking around. Edits wait until it is done.' : blocked ? 'The film is not ready to export yet.' : 'Smooth 60 fps with motion blur. A long film can take many minutes.'}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void start();
            }}
          >
            {!running && (
              <DialogBody className="flex flex-col gap-4">
                <div className="flex items-end gap-2">
                  <Input label="Folder" containerClassName="flex-1" leftIcon={<IconFolder />} autoComplete="off" spellCheck={false} value={folder} onChange={(e) => setFolder(e.target.value)} />
                  {browse && (
                    <Button type="button" variant="secondary" disabled={busy} onClick={pick}>
                      <IconFolderOpen /> Browse
                    </Button>
                  )}
                </div>
                <Input label="Name" leftIcon={<IconMovie />} rightIcon={<span className="text-xs">.mp4</span>} autoComplete="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
              </DialogBody>
            )}
            <DialogFooter>
              {running ? (
                <Button type="button" variant="secondary" onClick={() => post('export/stop')}>
                  <IconPlayerStopFilled /> Stop
                </Button>
              ) : (
                <Button type="submit" loading={busy} disabled={blocked || !folder.trim() || !name.trim()}>
                  {!busy && <IconUpload />} Export
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
