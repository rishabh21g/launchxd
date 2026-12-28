import { IconDeviceFloppy, IconEye, IconInfoCircle, IconPalette, IconPhotoPlus, IconTrash, IconTypography, IconUpload, IconWand, IconWorld, type Icon } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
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
type Filled = Pick<Brand, 'name' | 'about' | 'audience' | 'colors' | 'visuals' | 'notes'> & { fonts: Record<'heading' | 'body', KitFont>; siteFonts: string[]; logo: Held | null };

const Part = ({ icon: At, title, children }: { icon: Icon; title: string; children: ReactNode }) => (
  <section aria-label={title} className="grid gap-4 border-b p-5">
    <h3 className="flex items-center gap-2 text-sm font-medium">
      <At className="size-4 text-muted-foreground" aria-hidden /> {title}
    </h3>
    {children}
  </section>
);

/** How a brand looks and speaks. Films made for it start from this. */
export function BrandKit({ brand, canFill, onSaved, onCancel }: { brand: Brand | null; canFill: boolean; onSaved: () => void; onCancel?: () => void }) {
  const [form, setForm] = useState(() => formOf(brand));
  const [saved, setSaved] = useState(() => JSON.stringify(formOf(brand)));
  const [busy, setBusy] = useState<'save' | 'fill' | null>(null);
  const [adding, setAdding] = useState(0);
  const [sure, setSure] = useState(false);
  const [siteFonts, setSiteFonts] = useState<string[]>([]);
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
  const fill = async () => {
    setBusy('fill');
    const got = (await post('brand/fill', { website: form.website })) as Filled | false;
    setBusy(null);
    if (!got) return;
    // what the site does not say leaves what is there
    setForm((f) => ({
      ...f,
      name: f.name || got.name,
      about: got.about || f.about,
      audience: got.audience || f.audience,
      notes: f.notes || got.notes,
      visuals: f.visuals.length ? f.visuals : got.visuals,
      colors: Object.fromEntries(COLORS.map(({ key }) => [key, got.colors[key] ?? f.colors[key]])) as BrandColors,
      kit: got.fonts,
      files: { ...f.files, logo: f.files.logo ?? got.logo },
    }));
    setSiteFonts(got.siteFonts);
    toast('Filled in from your website. Look it over, then save.');
  };
  const save = async () => {
    setBusy('save');
    const { kit, files, mood, ...words } = form;
    const face = (k: 'heading' | 'body') => ({ kit: kit[k], file: files[k]?.id ?? null });
    const done = await post('brand/save', { ...words, id: brand?.id, fonts: { heading: face('heading'), body: face('body') }, logo: files.logo?.id ?? null, mood: mood.map((m) => m.id) });
    setBusy(null);
    if (!done) return;
    toast.success(`${form.name.trim()} is saved. New films can use it.`);
    // an upload is known by the name it was kept under from here
    const now = formOf(done.brand as Brand);
    setForm(now);
    setSaved(JSON.stringify(now));
    onSaved();
  };
  const changed = JSON.stringify(form) !== saved;
  const picture = (h: Held) => brand && [brand.logo, ...brand.mood].includes(h.id) && `/api/brand/file?${new URLSearchParams({ brand: brand.id, name: h.id })}`;
  const shown = (file: Held, onRemove: () => void) => {
    const src = picture(file);
    return (
      <span key={file.id} className="flex items-center gap-2">
        {src && <img src={src} alt="" className="size-10 rounded-md border object-contain p-1" />}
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
        <div>
          <Button size="sm" variant="secondary" loading={busy === 'fill'} disabled={!canFill || Boolean(busy) || !form.website.trim() || !isLink(form.website)} onClick={fill}>
            {busy !== 'fill' && <IconWand />} Fill from my website
          </Button>
        </div>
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
        <Button className="ml-auto" loading={busy === 'save'} disabled={!form.name.trim() || !changed || !isLink(form.website) || Boolean(busy) || adding > 0} onClick={save}>
          {busy !== 'save' && <IconDeviceFloppy />} Save brand
        </Button>
      </div>
    </div>
  );
}
