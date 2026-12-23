import { IconArrowUp, IconClock, IconDeviceMobile, IconDeviceTv, IconDownload, IconFolder, IconLink, IconMovie, IconPhotoPlus, IconRefresh, IconSparkles, IconSquare, IconUpload, IconWorld, IconX, type Icon } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { Textarea } from '@/components/wensity/text-area';
import { post, upload } from './api';
import { FileButton } from './FileButton';
import { MakeCard } from './MakeCard';
import type { StartServer } from './types';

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
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

const isLink = (v: string) => !v.trim() || /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:]\S*)?$/i.test(v.trim());

function LinkField({ icon: At, label, hint, value, onChange }: { icon: Icon; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const [left, setLeft] = useState(false);
  return (
    <Input label={label} leftIcon={<At />} type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder={hint} value={value} clearable onClear={() => onChange('')} error={left && !isLink(value) ? 'This is not a link' : undefined} onBlur={() => setLeft(true)} onChange={(e) => onChange(e.target.value)} />
  );
}
const Chip = ({ icon: At, name, onRemove }: { icon: Icon; name: string; onRemove: () => void }) => (
  <span className="flex max-w-52 items-center gap-1.5 rounded-md bg-muted py-1 pr-1 pl-2 text-xs">
    <At className="size-3.5 shrink-0" aria-hidden />
    <span className="truncate">{name}</span>
    <button type="button" aria-label={`Remove ${name}`} className="rounded p-0.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" onClick={onRemove}>
      <IconX className="size-3" />
    </button>
  </span>
);

/** Where a film begins: a brief, and whatever helps it. Or a film already here. */
export function Start({ server }: { server: StartServer }) {
  const [prompt, setPrompt] = useState('');
  const [product, setProduct] = useState('');
  const [reference, setReference] = useState('');
  const [images, setImages] = useState<Held[]>([]);
  const [clip, setClip] = useState<Held | null>(null);
  const [shape, setShape] = useState('wide');
  const [length, setLength] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(0);
  const [over, setOver] = useState(false);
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
  const create = async () => {
    setAsked(true);
    if (why || busy || server.problem) return;
    setBusy(true);
    const ok = await post('start/create', { prompt, product, reference, shape, length, name: server.name, images: images.map((i) => i.id), clip: clip?.id });
    if (ok) {
      // the server has taken the files
      setImages([]);
      setClip(null);
    }
    setBusy(false);
  };
  const open = async (path: string) => {
    setBusy(true);
    await post('start/open', { path });
    setBusy(false);
  };
  const install = async (anyway = false) => {
    const done = await post('start/install', { anyway });
    if (done && done.ready) toast.success('The LaunchXd agents are ready.');
  };

  return (
    <div className="relative h-dvh overflow-y-auto bg-stage select-none">
      <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-0 h-2/3 bg-[radial-gradient(60%_80%_at_50%_120%,color-mix(in_srgb,var(--flare)_34%,transparent),transparent)]" />
      <header className="relative flex h-14 items-center gap-2.5 px-5 text-sm">
        <img src="/mark.svg" alt="" className="size-5" />
        <span className="font-heading text-base font-semibold tracking-[-0.03em]">LaunchXd</span>
        <span className={`ml-auto flex items-center gap-1.5 text-xs ${server.online ? 'text-muted-foreground' : 'text-destructive'}`}>
          <i className={`size-1.5 rounded-full ${server.online && !server.problem ? 'bg-primitive-success' : 'bg-destructive'}`} />
          {!server.online ? 'Not connected' : server.problem ? `${server.agent} is not ready` : server.agent}
        </span>
      </header>
      <main className="relative mx-auto flex w-full max-w-[54rem] flex-col px-5 pt-[9vh] pb-16">
        <h1 className="text-center font-heading text-5xl leading-[1.08] font-medium tracking-[-0.04em] text-balance sm:text-6xl">What are you launching?</h1>
        {server.make ? (
          <div className="mx-auto mt-10 w-full max-w-md">
            <MakeCard make={server.make} onRestart={() => post('start/new')} />
          </div>
        ) : (
          <>
            {server.name && (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                There is no film called <span className="font-medium text-foreground">{server.name}</span> here yet. This makes it.
              </p>
            )}
            {server.problem && (
              <Alert
                role="alert"
                variant="error"
                className="mt-10"
                title={server.problem.say}
                description={server.problem.command ? <code className="font-mono select-text">{server.problem.command}</code> : undefined}
                action={
                  <span className="flex items-center gap-2">
                    {server.problem.link && (
                      <a className="text-sm font-medium underline-offset-4 hover:underline" href={server.problem.link} target="_blank" rel="noreferrer">
                        Get it
                      </a>
                    )}
                    <Button size="sm" variant="secondary" onClick={() => post('agent/check')}>
                      <IconRefresh /> Check again
                    </Button>
                  </span>
                }
              />
            )}
            {!server.skills && server.blocked && (
              <Alert
                variant="warning"
                className="mt-10"
                title="skills.sh lists security findings for LaunchXd’s agents"
                description="Read them, then decide. The agents’ scripts run on this computer."
                action={
                  <span className="flex items-center gap-3">
                    <a className="text-sm font-medium underline-offset-4 hover:underline" href="https://skills.sh/rishabh21g/launchxd" target="_blank" rel="noreferrer">
                      Read findings
                    </a>
                    <Button size="sm" variant="secondary" loading={server.installing} onClick={() => install(true)}>
                      {!server.installing && <IconDownload />} Install anyway
                    </Button>
                  </span>
                }
              />
            )}
            {!server.skills && !server.blocked && (
              <Alert
                className="mt-10"
                icon={<IconSparkles />}
                title="Add LaunchXd’s agents to this folder"
                description="They direct, animate and score your film."
                action={
                  <Button size="sm" loading={server.installing} onClick={() => install()}>
                    {!server.installing && <IconDownload />} Install agents
                  </Button>
                }
              />
            )}
            <section
              data-surface="overlay"
              aria-label="New film"
              className={`relative mt-10 rounded-2xl border ${over ? 'ring-2 ring-primary' : ''}`}
              onDragOver={(e) => {
                if (!e.dataTransfer.types.includes('Files')) return;
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                void add([...e.dataTransfer.files]);
              }}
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
                <Button disabled={Boolean(server.problem) || !server.skills} loading={busy} onClick={create}>
                  {!busy && <IconArrowUp />} Create film
                </Button>
              </div>
            </section>
            {asked && why && (
              <p role="alert" className="mt-3 text-center text-sm text-destructive">
                {why}
              </p>
            )}
            <p className="mx-auto mt-4 max-w-xl text-center text-xs leading-5 text-muted-foreground">
              Creating a film uses your {server.agent} account. It writes in {server.name ? 'a new folder,' : 'a new folder in'} <span className="font-mono text-foreground/80 select-text">{server.name ? `${server.cwd}/${server.name}` : server.cwd}</span>, runs LaunchXd’s own scripts, and reads the links you give.
            </p>
            {server.films.length > 0 && (
              <section className="mt-14">
                <h2 className="font-heading text-lg font-medium tracking-[-0.02em]">Your films</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {server.films.map((f) => (
                    <li key={f.path}>
                      <button type="button" data-surface="control" disabled={busy} onClick={() => open(f.path)} className="flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                        <IconFolder className="size-4 shrink-0 text-primary" aria-hidden />
                        <span className="truncate font-medium">{f.name}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ago(f.at)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
