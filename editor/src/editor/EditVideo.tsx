import { IconBrush, IconLink, IconMovie, IconPalette, IconPlus, IconSparkles, IconUpload, IconVideoPlus, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { BorderBeam } from '@/components/magicui/border-beam';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Textarea } from '@/components/wensity/text-area';
import { post, send, upload } from './api';
import { BrandSelect, useBrandChoice } from './BrandSelect';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import { isLink, LinkField } from './LinkField';
import { Progress } from './Progress';
import type { StartServer } from './types';
import { shortPath } from './short-path';
import { useFileDrop } from './useFileDrop';

const TYPES = /\.(mp4|mov|webm|m4v|mkv)$/i;
const MOST = 4e9;
const IDEAS = [
  { label: 'Cut the pauses', text: 'Cut the pauses.' },
  { label: 'Add captions', text: 'Add captions.' },
  { label: 'Add a title', text: 'Add a title at the start that says ' },
  { label: 'Make it shorter', text: 'Make it shorter.' },
];
const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** `id` arrives when the whole file has. */
type Video = { name: string; size: number; sent: number; id: string | null };

/** The person's own video, and the first thing to change in it. */
export function EditVideo({ server, active }: { server: StartServer; active: boolean }) {
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('none');
  const [brand, setBrand] = useBrandChoice(server.brands);
  const [theme, setTheme] = useState('none');
  const themes = server.brands.brands.find((b) => b.id === brand)?.themes ?? [];
  const themed = style === 'none' && themes.some((t) => t.id === theme) ? theme : 'none'; // a saved style says how it all looks
  const [reference, setReference] = useState('');
  const [clip, setClip] = useState<{ id: string; name: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<'open' | 'whole' | null>(null);
  const [asked, setAsked] = useState(false);
  const sending = useRef<AbortController | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => sending.current?.abort(), []);

  const why = !video ? 'Add your video first.' : !video.id ? 'Your video is still being added.' : !server.skills ? 'Install the agents first.' : adding ? 'Your reference is still being added.' : !isLink(reference) ? 'The reference is not a link.' : null;

  const remove = () => {
    sending.current?.abort();
    sending.current = null;
    setVideo(null);
    setAsked(false);
    box.current?.focus(); // the button pressed goes, so the focus needs somewhere to be
  };
  const add = async (files: File[]) => {
    if (busy) return;
    const file = files.find((f) => TYPES.test(f.name));
    if (!file) return setError('That is not a video this can open. Use MP4, MOV, WebM, M4V or MKV.');
    if (file.size > MOST) return setError(`That video is ${size(file.size)}. The most is ${size(MOST)}.`);
    remove(); // a new one takes the place of the last
    setError(null);
    setAsked(false);
    const mine = new AbortController();
    sending.current = mine;
    setVideo({ name: file.name, size: file.size, sent: 0, id: null });
    try {
      const { id } = await send(file, 'video', { signal: mine.signal, onProgress: (sent) => !mine.signal.aborted && setVideo((v) => v && { ...v, sent }) });
      if (!mine.signal.aborted) setVideo((v) => v && { ...v, id });
    } catch (e) {
      if (mine.signal.aborted) return;
      setVideo(null);
      setError((e as Error).message);
    }
  };
  const over = useFileDrop(active, (files) => void add(files), () => box.current);
  const addClip = async ([file]: File[]) => {
    setAdding(true);
    const held = await upload(file, 'clip');
    setAdding(false);
    if (held) setClip(held);
  };
  /** `whole`: the agents do the edit from start to finish. Without it the video opens, and only what is written is done. */
  const open = async (whole: boolean) => {
    setAsked(true);
    if (why || busy || (whole && server.problem)) return;
    setBusy(whole ? 'whole' : 'open');
    const ok = await post('start/video', { video: video!.id, prompt: prompt.trim() || undefined, name: server.name || undefined, style: style === 'none' ? undefined : style, brand, theme: themed === 'none' ? undefined : themed, whole, reference: reference.trim() || undefined, clip: clip?.id });
    if (ok) {
      // the server has taken the file
      setVideo(null);
      setPrompt('');
      setReference('');
      setClip(null);
      setAsked(false);
    }
    setBusy(null);
  };
  const part = video ? Math.min(1, video.sent / Math.max(1, video.size)) : 0;

  return (
    <>
      <section data-surface="glass" aria-label="Your video" className={`relative mt-2 rounded-2xl border ${over ? 'ring-2 ring-primary' : ''}`}>
        <BorderBeam size={140} duration={10} colorFrom="var(--flare)" colorTo="var(--paper)" />
        <div className="p-5">
          {video ? (
            <div data-surface="field" className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <IconMovie className="size-5 shrink-0 text-primary" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium" title={video.name}>
                  {video.name}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{video.id ? size(video.size) : part === 1 ? 'Almost there' : `${size(video.sent)} of ${size(video.size)}`}</p>
                {!video.id && <Progress label={`Adding ${video.name}`} value={part * 100} className="mt-2" />}
              </div>
              {video.id ? (
                <Button size="icon" variant="ghost" disabled={Boolean(busy)} aria-label={`Remove ${video.name}`} title="Remove" onClick={remove}>
                  <IconX />
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={remove}>
                  Cancel
                </Button>
              )}
            </div>
          ) : (
            <FileButton variant="outline" className="h-44 w-full border-dashed whitespace-normal" accept="video/*,.mkv" onFiles={add}>
              <span className="flex flex-col items-center gap-2">
                <IconVideoPlus className="size-8! text-primary" aria-hidden />
                <span className="text-base">{over ? 'Let go to add it' : 'Drop or paste your video, or choose one'}</span>
                <span className="text-xs font-normal text-muted-foreground">MP4, MOV, WebM, M4V or MKV, up to 4 GB</span>
              </span>
            </FileButton>
          )}
          {error && (
            <p role="alert" className="mt-3 text-center text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="border-t">
          <Textarea
            ref={box}
            variant="ghost"
            autoResize
            minRows={2}
            maxRows={8}
            maxLength={4000}
            value={prompt}
            aria-label="Paste the post's caption, or say who it is for and what you want. You can leave this empty."
            placeholder="Paste the post's caption, or say who it is for and what you want. You can leave this empty"
            textareaClassName="border-0 bg-transparent px-5 pt-4 text-lg leading-7 hover:bg-transparent focus:ring-0 focus:ring-offset-0"
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void open(!server.problem);
            }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 px-5 pt-1 pb-5">
          {IDEAS.filter((i) => !prompt.includes(i.text.trim())).map((i) => (
            <Button
              key={i.label}
              size="sm"
              variant="outline"
              onClick={() => {
                setPrompt((p) => (p.trim() ? `${p.trimEnd()} ${i.text}` : i.text));
                box.current?.focus();
              }}
            >
              <IconPlus /> {i.label}
            </Button>
          ))}
        </div>
        <div className={`grid items-start gap-3 px-5 pb-5 ${themes.length ? 'sm:grid-cols-[11rem_11rem_1fr]' : server.brands.brands.length ? 'sm:grid-cols-[14rem_1fr]' : ''}`}>
          <BrandSelect brands={server.brands} value={brand} onChange={setBrand} />
          {themes.length > 0 && <Select label="Theme" leadingIcon={<IconBrush />} disabled={style !== 'none'} options={[{ value: 'none', label: 'Brand colours' }, ...themes.map((t) => ({ value: t.id, label: t.name }))]} value={themed} onValueChange={setTheme} />}
          <LinkField icon={IconLink} label="Reference" hint={clip ? 'Its link, if you have it' : 'A post to take the feel of: YouTube, X, LinkedIn or Instagram'} value={reference} onChange={setReference} />
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t py-3 pr-3 pl-2.5">
          {clip ? (
            <Chip icon={IconMovie} name={clip.name} onRemove={() => setClip(null)} />
          ) : (
            <FileButton size="sm" variant="ghost" title="Use a clip of your own as the reference" accept="video/*,.mkv" disabled={adding} onFiles={addClip}>
              <IconUpload /> {adding ? 'Adding' : 'Reference clip'}
            </FileButton>
          )}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {server.styles.length > 0 && (
              <Select
                aria-label="Style"
                selectSize="sm"
                fullWidth={false}
                leadingIcon={<IconPalette />}
                options={[{ value: 'none', label: 'No style' }, ...server.styles.map((s) => ({ value: s.id, label: s.name }))]}
                value={style}
                onValueChange={setStyle}
              />
            )}
            <Button variant="secondary" loading={busy === 'open'} disabled={!server.skills || Boolean(busy)} onClick={() => open(false)}>
              Open in the editor
            </Button>
            <Button title="Cuts it, then adds captions, titles, zooms, music and sound" loading={busy === 'whole'} disabled={!server.skills || Boolean(busy) || Boolean(server.problem)} onClick={() => open(true)}>
              {busy !== 'whole' && <IconSparkles />} Edit it for me
            </Button>
          </div>
        </div>
      </section>
      {asked && why && !error && (
        <p role="alert" className="mt-3 px-5 text-sm text-destructive">
          {why}
        </p>
      )}
      <p className="mt-3 truncate px-5 text-xs leading-5 text-muted-foreground" title={server.name ? `${server.cwd}/${server.name}` : server.cwd}>
        {server.problem ? `Changes wait until ${server.agent} is ready.` : `Changes use your ${server.agent} account.`} Your file stays as it is. The work goes in <span className="font-mono text-foreground/80 select-text">{shortPath(server)}</span>
      </p>
    </>
  );
}
