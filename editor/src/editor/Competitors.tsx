import { IconAlertTriangle, IconBrandInstagram, IconBrandLinkedin, IconBrandX, IconBrandYoutube, IconCheck, IconPencil, IconPlus, IconTrash, IconUsers, IconWorld, type Icon } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { EmptyState } from '@/components/wensity/empty-state';
import { Input } from '@/components/wensity/input';
import { Switch } from '@/components/wensity/switch';
import { post } from './api';
import { isLink, LinkField } from './LinkField';
import type { Brand, Channel, Competitor, Watch } from './types';

export const CHANNELS: { id: Channel; label: string; hint: string; icon: Icon; own?: boolean }[] = [
  { id: 'site', label: 'Website or blog', hint: 'competitor.com/blog', icon: IconWorld },
  { id: 'youtube', label: 'YouTube', hint: 'youtube.com/@competitor', icon: IconBrandYoutube },
  { id: 'x', label: 'X', hint: 'x.com/competitor', icon: IconBrandX, own: true },
  { id: 'linkedin', label: 'LinkedIn', hint: 'linkedin.com/company/competitor', icon: IconBrandLinkedin, own: true },
  { id: 'instagram', label: 'Instagram', hint: 'instagram.com/competitor', icon: IconBrandInstagram, own: true },
];
const EMPTY: Record<Channel, string> = { site: '', youtube: '', x: '', linkedin: '', instagram: '' };

function Form({ brand, competitor, onDone }: { brand: string; competitor?: Competitor; onDone: () => void }) {
  const [name, setName] = useState(competitor?.name ?? '');
  const [links, setLinks] = useState(() => (Object.fromEntries(CHANNELS.map((c) => [c.id, competitor?.links[c.id] ?? ''])) as typeof EMPTY));
  const [busy, setBusy] = useState(false);
  const typed = Object.values(links);
  const save = async () => {
    setBusy(true);
    const ok = await post('competitor/save', { brand, id: competitor?.id, name, links });
    setBusy(false);
    if (ok) onDone();
  };
  return (
    <div className="grid gap-3 p-5">
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Input label="Name" autoFocus maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
        {CHANNELS.map((c) => (
          <LinkField key={c.id} icon={c.icon} label={c.label} hint={c.hint} value={links[c.id]} onChange={(v) => setLinks((l) => ({ ...l, [c.id]: v }))} />
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button size="sm" loading={busy} disabled={!name.trim() || !typed.some((l) => l.trim()) || !typed.every(isLink)} onClick={save}>
          {!busy && <IconCheck />} Save competitor
        </Button>
      </div>
    </div>
  );
}

function Row({ brand, competitor, watch, onEdit }: { brand: Brand; competitor: Competitor; watch: Watch | null; onEdit: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex items-start gap-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{competitor.name}</p>
        <ul className="mt-2 grid gap-1.5 text-xs text-muted-foreground">
          {CHANNELS.flatMap(({ id, label, icon: At, own }) => {
            const link = competitor.links[id];
            if (!link) return [];
            const s = watch?.sources.find((x) => x.competitor === competitor.id && x.channel === id);
            const says = own && !brand.social ? 'Off' : !s ? 'Not looked at yet' : (s.problem ?? `${s.found} found, ${s.fresh} new`);
            return [
              <li key={id} className="flex items-start gap-2">
                <At className="mt-px size-3.5 shrink-0" aria-hidden />
                <a href={link} target="_blank" rel="noreferrer" className="shrink-0 text-foreground/80 underline-offset-4 hover:underline">
                  {label}
                </a>
                {s?.problem && !(own && !brand.social) && <IconAlertTriangle className="mt-px size-3.5 shrink-0 text-destructive" aria-label="Could not be read" />}
                <span className="min-w-0 select-text">{says}</span>
              </li>,
            ];
          })}
        </ul>
      </div>
      {sure ? (
        <span className="flex gap-1">
          <Button size="sm" variant="destructive" onClick={() => post('competitor/remove', { brand: brand.id, id: competitor.id })}>
            Remove
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSure(false)}>
            Cancel
          </Button>
        </span>
      ) : (
        <span className="flex gap-1">
          <Button size="sm" variant="ghost" className="w-8 px-0" aria-label={`Edit ${competitor.name}`} title="Edit" onClick={onEdit}>
            <IconPencil />
          </Button>
          <Button size="sm" variant="ghost" className="w-8 px-0" aria-label={`Remove ${competitor.name}`} title="Remove" onClick={() => setSure(true)}>
            <IconTrash />
          </Button>
        </span>
      )}
    </div>
  );
}

/** Whom the brand competes with, and what the last look found at each. */
export function Competitors({ brand, watch }: { brand: Brand; watch: Watch | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const done = () => setOpen(null);
  if (!brand.competitors.length && !open)
    return (
      <EmptyState
        icon={<IconUsers className="size-8 text-muted-foreground" aria-hidden />}
        title="Who do you compete with?"
        description="Add them, and see what they post and what you could answer."
        action={
          <Button size="sm" onClick={() => setOpen('new')}>
            <IconPlus /> Add a competitor
          </Button>
        }
      />
    );
  return (
    <div>
      <ul className="divide-y">
        {brand.competitors.map((c) => (
          <li key={c.id}>{open === c.id ? <Form brand={brand.id} competitor={c} onDone={done} /> : <Row brand={brand} competitor={c} watch={watch} onEdit={() => setOpen(c.id)} />}</li>
        ))}
        {open === 'new' && (
          <li>
            <Form brand={brand.id} onDone={done} />
          </li>
        )}
      </ul>
      {open !== 'new' && (
        <div className="border-t px-5 py-3">
          <Button size="sm" variant="secondary" onClick={() => setOpen('new')}>
            <IconPlus /> Add a competitor
          </Button>
        </div>
      )}
      <div className="grid gap-4 border-t p-5">
        <Switch label="Look once a day" description="When LaunchXd opens. New posts use a little of your agent’s plan." checked={brand.daily} onCheckedChange={(daily) => post('brand/watching', { id: brand.id, daily })} />
        <Switch
          label="Look at X, LinkedIn and Instagram in my Chrome"
          description="Opens tabs in your own Chrome, signed in as you, and only reads. Needs Claude Code and its Chrome extension. These sites restrict automated reading and could limit your account."
          checked={brand.social}
          onCheckedChange={(social) => post('brand/watching', { id: brand.id, social })}
        />
      </div>
    </div>
  );
}
