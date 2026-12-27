import { IconAspectRatio, IconCheck, IconDeviceFloppy, IconPhoto, IconSparkles } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogScrollBody, DialogTitle } from '@/components/wensity/dialog';
import { EmptyState } from '@/components/wensity/empty-state';
import { callAgent } from './agents';
import { post } from './api';
import type { Film, FilmServer, Thumb } from './types';
import { workUrl } from './Workboard';

const SHAPES: Record<Thumb['shape'], string> = { '16x9': '16:9', '9x16': '9:16', '1x1': '1:1', '4x5': '4:5' };
type Listed = { items: Thumb[]; chosen: string | null };

type Props = { server: FilmServer; film: Film | null; /** why the agent cannot be asked now */ busy: string | null; open: boolean; onOpen: (open: boolean) => void; onAsk: (request: string) => Promise<boolean> };

/** The film's thumbnails: made by the agent, chosen and saved here. */
export function Thumbnails({ server, film, busy, open, onOpen, onAsk }: Props) {
  const [{ items, chosen }, setListed] = useState<Listed>({ items: [], chosen: null });
  const [doing, setDoing] = useState<string | null>(null);
  // new ones come with an edit, so the list is read again when one ends
  const ended = server.edits.filter((e) => e.status !== 'working' && e.status !== 'checking' && e.status !== 'queued').length;
  useEffect(() => {
    if (open) void post('thumbs/list').then((r) => r && setListed(r as Listed));
  }, [open, ended]);

  const ids = [...new Set(items.map((i) => i.id))];
  const sizes = (id: string) => items.filter((i) => i.id === id);
  const missing = chosen ? (Object.keys(SHAPES) as Thumb['shape'][]).filter((s) => !sizes(chosen).some((i) => i.shape === s)) : [];
  const run = async (what: string, work: () => Promise<unknown>) => {
    if (doing) return;
    setDoing(what);
    await work();
    setDoing(null);
  };
  // the agent answers in the chat: the window makes way for it
  const ask = (what: string, request: string) => run(what, async () => (await callAgent(server.skills, 'launchxd-thumbnail', request, onAsk)) && onOpen(false));
  const choose = (id: string) => run('choose', async () => {
    const r = await post('thumbs/choose', { id });
    if (r) setListed(r as Listed);
  });
  const save = () => run('save', async () => {
    const r = await post('thumbs/save', { id: chosen, folder: server.export.folder, name: `${server.project}-thumbnail` });
    if (r) toast.success((r.files as string[]).length > 1 ? 'Your thumbnails are saved.' : 'Your thumbnail is saved.', { description: (r.files as string[])[0], duration: 12_000 });
  });
  const why = busy ?? (server.full ? null : 'Making them needs an agent with a terminal, such as Claude Code.');

  return (
    <Dialog open={open && Boolean(film)} onOpenChange={onOpen}>
      <DialogContent variant="scrollable">
        <DialogHeader>
          <DialogTitle>Thumbnails</DialogTitle>
          <DialogDescription>{why ?? (ids.length ? 'Pick one, then make the other sizes or save it.' : 'Three different ideas, in the shape of your video.')}</DialogDescription>
        </DialogHeader>
        <DialogScrollBody>
          {ids.length ? (
            <ul aria-label="Thumbnails" className="grid grid-cols-2 gap-3">
              {ids.map((id) => {
                const [first, ...more] = sizes(id);
                return (
                  <li key={id}>
                    <button type="button" aria-pressed={id === chosen} onClick={() => choose(id)} className="flex w-full flex-col gap-2 rounded-lg border p-2 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary">
                      <img src={workUrl(first)} alt="" className="aspect-video w-full rounded-md bg-muted object-contain" />
                      <span className="flex w-full items-start gap-2">
                        <span className="min-w-0 flex-1">{first.idea || id}</span>
                        {id === chosen && <IconCheck className="size-4 shrink-0 text-primary" aria-hidden />}
                      </span>
                      <span className="flex flex-wrap gap-1">{[first, ...more].map((i) => <Badge key={i.shape} size="sm" variant="neutral">{SHAPES[i.shape]}</Badge>)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<IconPhoto />} title="No thumbnails yet" />
          )}
        </DialogScrollBody>
        <DialogFooter>
          <Button variant={ids.length ? 'secondary' : 'default'} disabled={Boolean(why)} loading={doing === 'make'} onClick={() => ask('make', `Make three thumbnails for the film "${film?.film}", each a different idea, in the film's own shape.${ids.length ? ' Keep the ones that are there, and give the new ones other names.' : ''}`)}>
            {doing !== 'make' && <IconSparkles />} Make 3 options
          </Button>
          {chosen && missing.length > 0 && (
            <Button variant="secondary" disabled={Boolean(why)} loading={doing === 'sizes'} onClick={() => ask('sizes', `Make the thumbnail "${chosen}" in the other sizes too: ${missing.map((s) => SHAPES[s]).join(', ')}. Lay it out again for each shape, and leave the others as they are.`)}>
              {doing !== 'sizes' && <IconAspectRatio />} Make other sizes
            </Button>
          )}
          {chosen && (
            <Button loading={doing === 'save'} title={`Saves it in ${server.export.folder}`} onClick={save}>
              {doing !== 'save' && <IconDeviceFloppy />} Save
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
