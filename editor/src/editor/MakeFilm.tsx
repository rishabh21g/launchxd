import { IconArrowUp, IconClock, IconCube, IconDeviceMobile, IconDeviceTv, IconLink, IconMovie, IconPhotoPlus, IconSquare, IconUpload, IconWorld, type Icon } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { Textarea } from '@/components/wensity/text-area';
import { canMake, switchAgent } from './AgentPicker';
import { post } from './api';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import { isLink, LinkField } from './LinkField';
import { BrandSelect, useBrandChoice } from './BrandSelect';
import type { Draft, StartServer } from './types';
import { shortPath } from './short-path';
import { useAttachments } from './useAttachments';
import { useFileDrop } from './useFileDrop';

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

/** A film from a brief, and whatever helps it. */
export function MakeFilm({ server, active, draft }: { server: StartServer; active: boolean; draft: Draft | null }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [prompt, setPrompt] = useState('');
  const [product, setProduct] = useState('');
  const [reference, setReference] = useState('');
  const held = useAttachments(12);
  const { images, models, clip, adding, add } = held;
  const [shape, setShape] = useState('wide');
  const [length, setLength] = useState('auto');
  const [brand, setBrand] = useBrandChoice(server.brands);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!draft) return;
    setPrompt(draft.prompt);
    setShape(draft.shape);
    setBrand(draft.brand);
    box.current?.focus();
  }, [draft]);
  // the brand's own site is read when no other is given
  const site = server.brands.brands.find((b) => b.id === brand)?.website?.replace(/^https?:\/\/(www\.)?|\/$/g, '');
  const makes = canMake(server);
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

  const over = useFileDrop(active, (files) => void add(files), () => box.current);
  const create = async () => {
    setAsked(true);
    if (why || busy || server.problem || !makes) return;
    setBusy(true);
    const ok = await post('start/create', { prompt, product, reference, shape, length, brand, name: server.name, ...held.ids() });
    if (ok) held.clear(); // the server has taken the files
    setBusy(false);
  };
  const maker = server.agents?.find((a) => a.makes);

  return (
    <>
      {!makes && (
        <Alert
          className="mt-2 mb-6"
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
        data-surface="glass"
        aria-label="New film"
        className={`relative mt-2 rounded-2xl border ${over ? 'ring-2 ring-primary' : ''}`}
      >
        <BorderBeam size={140} duration={10} colorFrom="var(--flare)" colorTo="var(--paper)" />
        <Textarea
          ref={box}
          autoFocus
          variant="ghost"
          autoResize
          minRows={2}
          maxRows={10}
          maxLength={8000}
          value={prompt}
          aria-label="Brief"
          placeholder="Describe the film: what the product does, who it is for, the one thing people should remember"
          textareaClassName="border-0 bg-transparent px-5 pt-5 text-lg leading-7 hover:bg-transparent focus:ring-0 focus:ring-offset-0"
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void create();
          }}
        />
        {!prompt && (
          <div className="flex gap-1.5 px-5 pt-1 pb-5">
            {IDEAS.map((i) => (
              <Button key={i.label} size="sm" variant="outline" onClick={() => setPrompt(i.text)}>
                {i.label}
              </Button>
            ))}
          </div>
        )}
        {(images.length > 0 || models.length > 0 || adding) && (
          <div className="flex flex-wrap gap-1.5 px-5 pb-5">
            {images.map((i) => (
              <Chip key={i.id} icon={IconPhotoPlus} name={i.name} onRemove={() => held.dropImage(i.id)} />
            ))}
            {models.map((m) => (
              <Chip key={m.id} icon={IconCube} name={m.name} onRemove={() => held.dropModel(m.id)} />
            ))}
            {adding && <span className="py-1 text-xs text-muted-foreground">Adding</span>}
          </div>
        )}
        <div className={`grid items-start gap-3 px-5 pb-5 ${server.brands.brands.length ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
          <BrandSelect brands={server.brands} value={brand} onChange={setBrand} />
          <LinkField icon={IconWorld} label="Product" hint={site ?? 'yourproduct.com'} value={product} onChange={setProduct} />
          <LinkField icon={IconLink} label="Reference" hint={clip ? 'Its link, if you have it' : 'YouTube, X, LinkedIn or Instagram'} value={reference} onChange={setReference} />
        </div>
        {draft?.video && !reference && !clip && (
          <div className="px-5 pb-5">
            <Button size="sm" variant="ghost" title="Takes its pace and look, never its material" onClick={() => setReference(draft.video!)}>
              <IconLink /> Use the video behind this idea as the reference
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t py-3 pr-3 pl-2.5">
          <FileButton size="sm" variant="ghost" accept="image/*" multiple onFiles={add}>
            <IconPhotoPlus /> Pictures
          </FileButton>
          <FileButton size="sm" variant="ghost" title="Your product as a GLB file" accept=".glb" multiple onFiles={add}>
            <IconCube /> 3D model
          </FileButton>
          {clip ? (
            <Chip icon={IconMovie} name={clip.name} onRemove={held.dropClip} />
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
        <p role="alert" className="mt-3 px-5 text-sm text-destructive">
          {why}
        </p>
      )}
      {makes && (
        <p className="mt-3 truncate px-5 text-xs leading-5 text-muted-foreground" title={server.name ? `${server.cwd}/${server.name}` : server.cwd}>
          Your {server.agent} account runs LaunchXd’s scripts, reads the links you give and writes in <span className="font-mono text-foreground/80 select-text">{shortPath(server)}</span>
        </p>
      )}
    </>
  );
}
