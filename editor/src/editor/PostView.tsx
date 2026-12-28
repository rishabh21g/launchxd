import { IconCopy, IconDeviceFloppy, IconExternalLink, IconPencil, IconTrash } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogScrollBody, DialogTitle } from '@/components/wensity/dialog';
import { Input } from '@/components/wensity/input';
import { Textarea } from '@/components/wensity/text-area';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post } from './api';
import { IconAction } from './IconAction';
import { pictureUrl, PLACES } from './Posts';
import type { Brand, Post, Posts } from './types';

const LONGEST = { x: 280, linkedin: 3000 };

/** One finished post: its slides, its text, and what can be done with it. The person posts it themselves. */
export function PostView({ brand, item, posts, canMake, onClose }: { brand: Brand; item: Post; posts: Posts; canMake: boolean; onClose: () => void }) {
  const [caption, setCaption] = useState(item.caption);
  const [request, setRequest] = useState('');
  const [doing, setDoing] = useState<string | null>(null);
  const place = PLACES[item.place];
  const changing = posts.running?.id === item.id ? posts.running : null;
  // a change can bring another text; what they are typing is never taken away for the same one
  const given = useRef(item.caption);
  useEffect(() => {
    if (item.caption !== given.current) setCaption(item.caption);
    given.current = item.caption;
  }, [item.caption]);
  const me = { brand: brand.id, id: item.id };
  const run = async (what: string, work: () => Promise<unknown>) => {
    if (doing) return;
    setDoing(what);
    await work();
    setDoing(null);
  };
  const keep = async () => {
    if (changing || caption.trim() === item.caption) return true;
    return Boolean(await post('posts/caption', { ...me, caption }));
  };
  const copy = () => navigator.clipboard.writeText(caption).then(() => true, () => false);
  const close = async () => {
    if (await keep()) onClose();
  };
  const save = () => run('save', async () => {
    if (!(await keep())) return;
    const r = await post('posts/save', me);
    if (r) toast.success('Your post is saved.', { description: (r.files as string[])[0], duration: 12_000 });
  });
  const handOver = () => run('open', async () => {
    const copied = await copy(); // first: a page may only copy right after a press
    if (!(await keep())) return;
    const r = await post('posts/save', me);
    if (!r) return;
    window.open(String(r.composer), '_blank', 'noopener');
    toast.success(copied ? 'The text is copied and the files are saved.' : 'The files are saved. Copy the text from here.', { description: item.pdf ? 'On LinkedIn, press +, then Document, and paste the text.' : 'Add the pictures there, then paste the text.', duration: 15_000 });
  });
  const change = () => run('change', async () => {
    if ((await keep()) && (await post('posts/change', { ...me, request }))) setRequest('');
  });
  const remove = () => run('remove', async () => {
    if (await post('posts/remove', me)) {
      toast('Removed from your posts.');
      onClose();
    }
  });

  return (
    <Dialog open onOpenChange={(o) => !o && void close()}>
      <DialogContent variant="scrollable" className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{item.about}</DialogTitle>
          <DialogDescription>
            {place.label}, {item.slides.length === 1 ? '1 image' : `${item.slides.length} ${item.pdf ? 'slides' : 'images'}`}
          </DialogDescription>
        </DialogHeader>
        <DialogScrollBody>
          <div className="grid gap-5">
            <ul aria-label="Slides" tabIndex={0} className="flex snap-x gap-3 overflow-x-auto overscroll-contain pb-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">
              {item.slides.map((s, i) => (
                <li key={s} className="shrink-0 snap-start">
                  <img src={pictureUrl(brand.id, item.id, s, item.at)} alt={`Slide ${i + 1} of ${item.slides.length}`} style={{ aspectRatio: item.width / item.height }} className="h-80 max-w-full rounded-lg border bg-muted object-contain" />
                </li>
              ))}
            </ul>
            {item.gaps.length > 0 && <Alert variant="warning" title="Check before you post" description={<ul className="list-disc pl-4">{item.gaps.map((g) => <li key={g}>{g}</li>)}</ul>} />}
            <div className="grid gap-1">
              <div className="flex h-8 items-center gap-2">
                <h3 className="flex-1 text-sm font-medium">Text to post with it</h3>
                <span className={`text-xs tabular-nums ${caption.length > LONGEST[item.place] ? 'text-destructive' : 'text-muted-foreground'}`}>
                  {caption.length} / {LONGEST[item.place]}
                </span>
                <IconAction label="Copy the text" onClick={() => copy().then((ok) => (ok ? toast.success('Copied.') : toast.error('It could not be copied.')))}><IconCopy /></IconAction>
              </div>
              <Textarea aria-label="Text to post with it" autoResize resize="none" minRows={4} maxRows={14} maxLength={5000} disabled={Boolean(changing)} value={caption} onChange={(e) => setCaption(e.target.value)} />
            </div>
            {changing ? (
              <p role="status" className="text-sm"><TextShimmer text={changing.activity} /></p>
            ) : (
              <form
                className="flex items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void change();
                }}
              >
                <div className="min-w-0 flex-1">
                  <Input aria-label="What should change?" placeholder="What should change?" maxLength={2000} value={request} onChange={(e) => setRequest(e.target.value)} />
                </div>
                <Button type="submit" variant="secondary" loading={doing === 'change'} disabled={!canMake || posts.busy || !request.trim()}>
                  {doing !== 'change' && <IconPencil />} Change
                </Button>
              </form>
            )}
          </div>
        </DialogScrollBody>
        <DialogFooter>
          <Button variant="ghost" className="mr-auto" disabled={posts.busy} loading={doing === 'remove'} onClick={remove}>
            {doing !== 'remove' && <IconTrash />} Remove
          </Button>
          <Button variant="secondary" disabled={Boolean(changing)} loading={doing === 'save'} onClick={save}>
            {doing !== 'save' && <IconDeviceFloppy />} Save
          </Button>
          <Button disabled={Boolean(changing)} loading={doing === 'open'} title="Saves the files, copies the text and opens the site. You post it." onClick={handOver}>
            {doing !== 'open' && <IconExternalLink />} Open {place.label}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
