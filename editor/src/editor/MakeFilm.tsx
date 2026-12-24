import { IconArrowUp, IconClock, IconDeviceMobile, IconDeviceTv, IconLink, IconMovie, IconPhotoPlus, IconSquare, IconUpload, IconWorld, type Icon } from '@tabler/icons-react';
import { useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { Textarea } from '@/components/wensity/text-area';
import { canMake, switchAgent } from './AgentPicker';
import { post, upload } from './api';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import type { StartServer } from './types';
import { useFileDrop } from './useFileDrop';

type Held = { id: string; name: string };
const LENGTHS = [
  { value: 'auto', label: 'Best length' },
  ...['15', '30', '45', '60'].map((s) => ({ value: s, label: `${s} seconds` })),
].map((o) => ({ ...o, leading: <IconClock /> }));
const SHAPES: { value: string; label: string; icon: Icon }[] = [
  { value: 'wide', label: 'Wide', icon: IconDeviceTv },
  { value: 'vertical', label: 'Vertical', icon: IconDeviceMobile },
  { value: 'square', label: 'Square', icon: IconSquare },
];
const IDEAS = [
  { label: 'Launch', text: 'A launch film. Open on the problem, show the product solving it in one connected example, and end on the name.' },
  { label: 'New feature', text: 'A short film about one new feature: ' },
  { label: 'Update', text: 'A product update film covering what changed this month: ' },
];

const isLink = (v: string) => !v.trim() || /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:]\S*)?$/i.test(v.trim());

function LinkField({ icon: At, label, hint, value, onChange }: { icon: Icon; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const [left, setLeft] = useState(false);
  return (
    <Input label={label} leftIcon={<At />} type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder={hint} value={value} clearable onClear={() => onChange('')} error={left && !isLink(value) ? 'This is not a link' : undefined} onBlur={() => setLeft(true)} onChange={(e) => onChange(e.target.value)} />
  );
}

/** A film from a brief, and whatever helps it. */
export function MakeFilm({ server, active }: { server: StartServer; active: boolean }) {
  const [prompt, setPrompt] = useState('');
  const [product, setProduct] = useState('');
  const [reference, setReference] = useState('');
  const [images, setImages] = useState<Held[]>([]);
  const [clip, setClip] = useState<Held | null>(null);
  const [shape, setShape] = useState('wide');
  const [length, setLength] = useState('auto');
  const [busy, setBusy] = useState(false);
  const makes = canMake(server);
  const [adding, setAdding] = useState(0);
  const why = server.problem
    ? null // said above the form
    : !server.skills
      ? 'Install the agents first.'
      : adding
        ? 'Your files are still being added.'
        : !prompt.trim() && !product.trim()
          ? 'Say what the film is about, or give the product’s link.'
          : !isLink(product) || !isLink(reference)
            ? 'One of the links is not right.'
            : null;
  const [asked, setAsked] = useState(false);

  const add = async (files: File[]) => {
    for (const f of files) {
      const kind = f.type.startsWith('video/') || /\.(mkv|mov|m4v)$/i.test(f.name) ? 'clip' : 'image';
      setAdding((n) => n + 1);
      const held = await upload(f, kind);
      setAdding((n) => n - 1);
      if (!held) continue;
      if (kind === 'clip') setClip(held);
      else setImages((all) => [...all, held].slice(0, 12));
    }
  };
  const over = useFileDrop(active, (files) => void add(files));
  const create = async () => {
    setAsked(true);
    if (why || busy || server.problem || !makes) return;
    setBusy(true);
    const ok = await post('start/create', { prompt, product, reference, shape, length, name: server.name, images: images.map((i) => i.id), clip: clip?.id });
    if (ok) {
      // the server has taken the files
      setImages([]);
      setClip(null);
    }
    setBusy(false);
  };
  const maker = server.agents?.find((a) => a.makes);

  return (
    <>
      {!makes && (
        <Alert
          className="mt-6"
          title={`${server.agent} can edit videos and films, but it cannot make one from a brief yet`}
          action={
            maker && (
              <Button size="sm" variant="secondary" onClick={() => switchAgent(maker.id)}>
                Switch to {maker.name}
              </Button>
            )
          }
        />
      )}
      <section
        data-surface="overlay"
        aria-label="New film"
        className={`relative mt-6 rounded-2xl border ${over ? 'ring-2 ring-primary' : ''}`}
      >
        <BorderBeam size={140} duration={10} colorFrom="var(--flare)" colorTo="var(--paper)" />
        <Textarea
          autoFocus
          variant="ghost"
          autoResize
          minRows={3}
          maxRows={10}
          maxLength={8000}
          value={prompt}
          aria-label="Brief"
          placeholder="Describe the film: what the product does, who it is for, the one thing people should remember"
          textareaClassName="border-0 bg-transparent px-5 pt-5 text-base leading-7 hover:bg-transparent focus:ring-0 focus:ring-offset-0"
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void create();
          }}
        />
        {!prompt && (
          <div className="flex gap-1.5 px-4 pb-3">
            {IDEAS.map((i) => (
              <Button key={i.label} size="sm" variant="outline" onClick={() => setPrompt(i.text)}>
                {i.label}
              </Button>
            ))}
          </div>
        )}
        {(images.length > 0 || adding > 0) && (
          <div className="flex flex-wrap gap-1.5 px-4 pb-3">
            {images.map((i) => (
              <Chip key={i.id} icon={IconPhotoPlus} name={i.name} onRemove={() => setImages((all) => all.filter((x) => x.id !== i.id))} />
            ))}
            {adding > 0 && <span className="py-1 text-xs text-muted-foreground">Adding</span>}
          </div>
        )}
        <div className="grid items-start gap-3 border-t p-4 sm:grid-cols-2">
          <LinkField icon={IconWorld} label="Product" hint="yourproduct.com" value={product} onChange={setProduct} />
          <LinkField icon={IconLink} label="Reference" hint={clip ? 'Its link, if you have it' : 'YouTube, X, LinkedIn or Instagram'} value={reference} onChange={setReference} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t p-3">
          <FileButton size="sm" variant="ghost" accept="image/*" multiple onFiles={add}>
            <IconPhotoPlus /> Pictures
          </FileButton>
          {clip ? (
            <Chip icon={IconMovie} name={clip.name} onRemove={() => setClip(null)} />
          ) : (
            <FileButton size="sm" variant="ghost" title="Use a clip of your own as the reference" accept="video/*,.mkv" onFiles={(f) => add(f.slice(0, 1))}>
              <IconUpload /> Reference clip
            </FileButton>
          )}
          <Tabs variant="segmented" size="sm" value={shape} onValueChange={setShape} className="ml-auto">
            <TabsList aria-label="Shape">
              {SHAPES.map((s) => (
                <TabsTrigger key={s.value} value={s.value}>
                  <s.icon /> {s.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Select aria-label="Length" selectSize="sm" fullWidth={false} options={LENGTHS} value={length} onValueChange={setLength} />
          <Button disabled={Boolean(server.problem) || !server.skills || !makes} loading={busy} onClick={create}>
            {!busy && <IconArrowUp />} Create film
          </Button>
        </div>
      </section>
      {asked && why && (
        <p role="alert" className="mt-3 text-center text-sm text-destructive">
          {why}
        </p>
      )}
      {makes && (
        <p className="mx-auto mt-4 max-w-xl text-center text-xs leading-5 text-muted-foreground">
          Creating a film uses your {server.agent} account. It writes in {server.name ? 'a new folder,' : 'a new folder in'} <span className="font-mono text-foreground/80 select-text">{server.name ? `${server.cwd}/${server.name}` : server.cwd}</span>, runs LaunchXd’s own scripts, and reads the links you give.
        </p>
      )}
    </>
  );
}
