import { IconDeviceFloppy, IconEye, IconInfoCircle, IconPalette, IconPhotoPlus, IconTrash, IconTypography, IconTelescope, IconUpload, IconWorld, type Icon } from '@tabler/icons-react';
import { type ReactNode, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/wensity/button';
import { ColorPicker } from '@/components/wensity/color-picker';
import { Input } from '@/components/wensity/input';
import { Select } from '@/components/wensity/select';
import { Textarea } from '@/components/wensity/text-area';
import { post, upload } from './api';
import { Chip } from './Chip';
import { FileButton } from './FileButton';
import { isLink, LinkField } from './LinkField';
import { fileOf, SiteDesign } from './SiteDesign';
import type { Brand, BrandColors, KitFont, Visual } from './types';

const FONTS: { value: KitFont; label: string }[] = [
  { value: 'inter', label: 'Inter' },
  { value: 'geist', label: 'Geist' },
  { value: 'serif', label: 'Newsreader' },
  { value: 'mono', label: 'Geist Mono' },
  { value: 'hand', label: 'Caveat' },
];
const COLORS: { key: keyof BrandColors; label: string }[] = [
  { key: 'brand', label: 'Brand' },
  { key: 'accent', label: 'Accent' },
  { key: 'ground', label: 'Background' },
  { key: 'ink', label: 'Text' },
];
const VISUALS: { value: Visual; label: string }[] = [
  { value: 'product', label: 'Real product' },
  { value: 'type', label: 'Moving type' },
  { value: 'three', label: '3D' },
  { value: 'footage', label: 'Footage' },
  { value: 'drawn', label: 'Illustration' },
];
const PACES = [
  { value: 'any', label: 'Any pace' },
  { value: 'calm', label: 'Calm' },
  { value: 'steady', label: 'Steady' },
  { value: 'fast', label: 'Fast' },
];
const MOOD = 6;

/** A file of the brand (`id` is its name) or one just added (`id` is the upload's). */
type Held = { id: string; name: string };
type Form = Pick<Brand, 'name' | 'about' | 'audience' | 'colors' | 'visuals' | 'pace' | 'notes'> & { website: string; kit: Record<'heading' | 'body', KitFont>; files: Record<'heading' | 'body' | 'logo', Held | null>; mood: Held[] };
const held = (name: string | null): Held | null => (name ? { id: name, name } : null);
const formOf = (b: Brand | null): Form => ({
  name: b?.name ?? '',
  website: b?.website ?? '',
  about: b?.about ?? '',
  audience: b?.audience ?? '',
  colors: b?.colors ?? { brand: null, accent: null, ground: null, ink: null },
  kit: { heading: b?.fonts.heading.kit ?? 'inter', body: b?.fonts.body.kit ?? 'inter' },
  files: { heading: held(b?.fonts.heading.file ?? null), body: held(b?.fonts.body.file ?? null), logo: held(b?.logo ?? null) },
  visuals: b?.visuals ?? [],
  pace: b?.pace ?? null,
  notes: b?.notes ?? '',
  mood: b?.mood.map((m) => ({ id: m, name: m })) ?? [],
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The form with what is new in the brand, and with what the person typed since it was saved left as it is. */
const merged = (form: Form, was: Form, next: Form): Form => {
  const one = <T extends object>(f: T, w: T, n: T) => Object.fromEntries(Object.keys(f).map((k) => [k, same(f[k as keyof T], w[k as keyof T]) ? n[k as keyof T] : f[k as keyof T]])) as T;
  return { ...one(form, was, next), colors: one(form.colors, was.colors, next.colors), kit: one(form.kit, was.kit, next.kit), files: one(form.files, was.files, next.files) };
};

const Part = ({ icon: At, title, children }: { icon: Icon; title: string; children: ReactNode }) => (
  <section aria-label={title} className="grid gap-4 border-b p-5">
    <h3 className="flex items-center gap-2 text-sm font-medium">
      <At className="size-4 text-muted-foreground" aria-hidden /> {title}
    </h3>
    {children}
  </section>
);

/** How a brand looks and speaks. Films made for it start from this. */
export function BrandKit({ brand, canResearch, onSaved, onCancel }: { brand: Brand | null; canResearch: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState(() => formOf(brand));
  const [saved, setSaved] = useState(() => JSON.stringify(formOf(brand)));
  const [busy, setBusy] = useState<'save' | 'research' | null>(null);
  const [adding, setAdding] = useState(0);
  const [sure, setSure] = useState(false);
  // a research fills in the brand while this is open
  const news = JSON.stringify(formOf(brand));
  useEffect(() => {
    if (!brand || news === saved) return;
    setForm((f) => merged(f, JSON.parse(saved), JSON.parse(news)));
    setSaved(news);
  }, [news]);
  const siteFonts = [...new Set([brand?.design?.type.heading?.font, brand?.design?.type.text?.font])].filter((f): f is string => Boolean(f) && !FONTS.some((k) => f!.startsWith(k.label)));
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const setFile = (which: keyof Form['files'], file: Held | null) => setForm((f) => ({ ...f, files: { ...f.files, [which]: file } }));

  const add = async (files: File[], kind: 'image' | 'font', put: (h: Held) => void) => {
    setAdding((n) => n + files.length);
    for (const f of files) {
      const got = await upload(f, kind);
      setAdding((n) => n - 1);
      if (got) put(got);
    }
  };
  /** A new brand is begun from its website alone; what was typed already is saved first, and stays as it is. */
  const research = async () => {
    setBusy('research');
    const id = form.name.trim() ? await save() : null;
    const ok = (id || !form.name.trim()) && (await post('research/start', id ? { id } : { website: form.website }));
    setBusy(null);
    if (ok) onSaved();
  };
  const save = async () => {
    setBusy('save');
    const { kit, files, mood, ...words } = form;
    const face = (k: 'heading' | 'body') => ({ kit: kit[k], file: files[k]?.id ?? null });
    const done = await post('brand/save', { ...words, id: brand?.id, fonts: { heading: face('heading'), body: face('body') }, logo: files.logo?.id ?? null, mood: mood.map((m) => m.id) });
    setBusy(null);
    if (!done) return null;
    toast.success(`${form.name.trim()} is saved. New films can use it.`);
    // an upload is known by the name it was kept under from here
    const now = formOf(done.brand as Brand);
    setForm(now);
    setSaved(JSON.stringify(now));
    return (done.brand as Brand).id;
  };
  const changed = JSON.stringify(form) !== saved;
  const picture = (h: Held) => brand && [brand.logo, ...brand.mood, ...(brand.design?.logos.map((l) => l.file) ?? [])].includes(h.id) && fileOf(brand.id, h.id);
  const shown = (file: Held, onRemove: () => void) => {
    const src = picture(file);
    return (
      <span key={file.id} className="flex items-center gap-2">
        {src && <img src={src} alt="" className="size-10 rounded-md border object-contain p-1" style={file.id === form.files.logo?.id ? { backgroundColor: form.colors.ground || undefined } : undefined} />}
        <Chip icon={IconPhotoPlus} name={file.name} onRemove={onRemove} />
      </span>
    );
  };

  return (
    <div>
      <Part icon={IconInfoCircle} title="About">
        <div className="grid items-start gap-3 sm:grid-cols-2">
          <Input label="Name" maxLength={60} autoComplete="off" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          <LinkField icon={IconWorld} label="Website" hint="yourproduct.com" value={form.website} onChange={(website) => set({ website })} />
        </div>
        {!brand && (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" loading={busy === 'research'} disabled={!canResearch || Boolean(busy) || !form.website.trim() || !isLink(form.website)} onClick={research}>
              {busy !== 'research' && <IconTelescope />} Research my brand
            </Button>
            <p className="min-w-0 flex-1 text-xs text-muted-foreground">Give your website, and this fills itself in: design, customers, competitors and ideas. A few minutes, on your agent’s plan.</p>
          </div>
        )}
        <Textarea label="What it does" minRows={2} maxRows={6} autoResize resize="none" maxLength={600} value={form.about} onChange={(e) => set({ about: e.target.value })} />
        <Input label="Who it is for" maxLength={240} autoComplete="off" value={form.audience} onChange={(e) => set({ audience: e.target.value })} />
      </Part>

      <Part icon={IconPalette} title="Colours and logo">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {COLORS.map(({ key, label }) => {
            const hex = form.colors[key];
            return (
              <div key={key} className="grid gap-1.5">
                <span className="text-xs text-muted-foreground">{label}</span>
                <ColorPicker value={hex ?? '#888888'} onChange={(v) => set({ colors: { ...form.colors, [key]: v } })}>
                  <Button variant="secondary" className="justify-start" aria-label={`${label}, ${hex ?? 'none'}`}>
                    <span className={`size-4 rounded-sm border ${hex ? '' : 'border-dashed'}`} style={{ backgroundColor: hex ?? undefined }} />
                    <span className="tabular-nums">{hex?.toUpperCase() ?? 'None'}</span>
                  </Button>
                </ColorPicker>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {form.files.logo ? (
            shown(form.files.logo, () => setFile('logo', null))
          ) : (
            <FileButton size="sm" variant="secondary" accept="image/*" onFiles={(f) => add(f.slice(0, 1), 'image', (h) => setFile('logo', h))}>
              <IconUpload /> Logo
            </FileButton>
          )}
        </div>
      </Part>

      {brand?.design && (
        <Part icon={IconWorld} title="From your site">
          <SiteDesign brand={brand} design={brand.design} logo={form.files.logo?.id ?? null} onLogo={(file) => setFile('logo', { id: file, name: file })} />
        </Part>
      )}

      <Part icon={IconTypography} title="Fonts">
        <div className="grid items-start gap-3 sm:grid-cols-2">
          {(['heading', 'body'] as const).map((k) => (
            <div key={k} className="grid gap-2">
              <Select label={k === 'heading' ? 'Headings' : 'Text'} options={FONTS} value={form.kit[k]} onValueChange={(v) => set({ kit: { ...form.kit, [k]: v as KitFont } })} />
              <div>
                {form.files[k] ? (
                  <Chip icon={IconTypography} name={form.files[k].name} onRemove={() => setFile(k, null)} />
                ) : (
                  <FileButton size="sm" variant="ghost" accept=".woff2,.woff,.ttf,.otf" onFiles={(f) => add(f.slice(0, 1), 'font', (h) => setFile(k, h))}>
                    <IconUpload /> Use your own font
                  </FileButton>
                )}
              </div>
            </div>
          ))}
        </div>
        {siteFonts.length > 0 && <p className="text-xs text-muted-foreground">Your website uses {siteFonts.join(', ')}. Add the font file to use the same one.</p>}
        {(form.files.heading || form.files.body) && <p className="text-xs text-muted-foreground">Captions on your own videos use the font chosen in the list.</p>}
      </Part>

      <Part icon={IconEye} title="How it shows things">
        <div className="flex flex-wrap items-center gap-1.5">
          {VISUALS.map((v) => {
            const on = form.visuals.includes(v.value);
            return (
              <Button key={v.value} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} onClick={() => set({ visuals: on ? form.visuals.filter((x) => x !== v.value) : [...form.visuals, v.value] })}>
                {v.label}
              </Button>
            );
          })}
          <Select aria-label="Pace" selectSize="sm" fullWidth={false} containerClassName="ml-auto" options={PACES} value={form.pace ?? 'any'} onValueChange={(v) => set({ pace: v === 'any' ? null : (v as Brand['pace']) })} />
        </div>
        <Textarea label="Notes" placeholder="Tone, things you always do, things to avoid" minRows={2} maxRows={8} autoResize resize="none" maxLength={1200} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        <div className="flex flex-wrap items-center gap-2">
          {form.mood.map((m) => shown(m, () => set({ mood: form.mood.filter((x) => x.id !== m.id) })))}
          {form.mood.length < MOOD && (
            <FileButton size="sm" variant="secondary" accept="image/*" multiple title="Pictures with the feel you like. They never appear in a film" onFiles={(f) => add(f.slice(0, MOOD - form.mood.length), 'image', (h) => setForm((now) => ({ ...now, mood: [...now.mood, h] })))}>
              <IconPhotoPlus /> Mood pictures
            </FileButton>
          )}
        </div>
      </Part>

      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        {brand &&
          (sure ? (
            <>
              <Button size="sm" variant="destructive" onClick={() => post('brand/remove', { id: brand.id })}>
                Delete brand
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSure(false)}>
                Keep it
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setSure(true)}>
              <IconTrash /> Delete
            </Button>
          ))}
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button className="ml-auto" loading={busy === 'save'} disabled={!form.name.trim() || !changed || !isLink(form.website) || Boolean(busy) || adding > 0} onClick={async () => (await save()) && onSaved()}>
          {busy !== 'save' && <IconDeviceFloppy />} Save brand
        </Button>
      </div>
    </div>
  );
}
