import { IconAlertTriangle, IconBrandInstagram, IconBrandLinkedin, IconBrandX, IconBrandYoutube, IconCheck, IconPencil, IconPlus, IconTrash, IconUsers, IconWorld, type Icon } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { EmptyState } from '@/components/wensity/empty-state';
import { Input } from '@/components/wensity/input';
import { Switch } from '@/components/wensity/switch';
import { post } from './api';
import { isLink, LinkField } from './LinkField';
import { Sources } from './Source';
import type { Brand, Channel, Competitor, Research, Watch } from './types';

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

/** Those the research found. None is watched before the person adds it. */
function Suggested({ brand, found }: { brand: Brand; found: Research['suggested'] }) {
  const [adding, setAdding] = useState<string | null>(null);
  const add = async (c: Research['suggested'][number]) => {
    setAdding(c.name);
    await post('competitor/save', { brand: brand.id, name: c.name, links: c.links });
    setAdding(null);
  };
  return (
    <section aria-label="Suggested competitors" className="border-b p-5">
      <h3 className="text-sm font-medium">Found for you</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {found.map((c) => (
          <li key={c.name} data-surface="panel" className="flex min-w-0 flex-col gap-2 rounded-lg border p-4">
            <div className="flex items-center gap-2">
              <h4 className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</h4>
              {CHANNELS.map(({ id, label, icon: At }) => {
                const link = c.links[id];
                return (
                  link && (
                    <a key={id} href={link} target="_blank" rel="noreferrer" aria-label={`${c.name}, ${label}`} title={label} className="text-muted-foreground hover:text-foreground">
                      <At className="size-4" aria-hidden />
                    </a>
                  )
                );
              })}
            </div>
            <p className="text-sm leading-6 text-muted-foreground select-text">{c.why}</p>
            <div>
              <Sources sources={c.sources} />
            </div>
            <div className="mt-auto flex gap-1 pt-2">
              <Button size="sm" loading={adding === c.name} disabled={Boolean(adding)} onClick={() => add(c)}>
                {adding !== c.name && <IconPlus />} Add
              </Button>
              <Button size="sm" variant="ghost" onClick={() => post('research/dismiss', { id: brand.id, site: c.links.site })}>
                Not a competitor
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const count = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

/** How the brand and the others post: what was counted, and what the agent makes of it. */
function Posting({ posting }: { posting: NonNullable<Research['posting']> }) {
  return (
    <section aria-label="How you all post" className="grid gap-4 border-t p-5">
      <h3 className="text-sm font-medium">How you all post</h3>
      <ul className="grid gap-2 text-xs">
        {posting.sources.map((s) => {
          const channel = CHANNELS.find((c) => c.id === s.channel)!;
          const At = channel.icon;
          return (
            <li key={`${s.name} ${s.url}`} className="flex items-start gap-2">
              <At className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-label={channel.label} />
              <a href={s.url} target="_blank" rel="noreferrer" className="w-32 shrink-0 truncate underline-offset-4 hover:underline">
                {s.own ? `${s.name} (you)` : s.name}
              </a>
              <span className="min-w-0 text-muted-foreground tabular-nums select-text">
                {s.problem ?? (s.posts ? [s.perWeek !== null && (s.perWeek < 1 ? 'less than one a week' : `about ${s.perWeek} a week`), s.usualViews !== null && `usually ${count.format(s.usualViews)} views`, s.last && `last on ${new Date(s.last).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`].filter(Boolean).join(', ') || `${s.posts} posts read` : 'No posts found')}
                {s.best.map((b) => (
                  <a key={b.url} href={b.url} target="_blank" rel="noreferrer" className="block truncate underline-offset-4 hover:text-foreground hover:underline">
                    Did well: {b.title} ({count.format(b.views ?? 0)})
                  </a>
                ))}
              </span>
            </li>
          );
        })}
      </ul>
      {posting.others.map((o) => (
        <div key={o.name} className="text-sm leading-6">
          <h4 className="font-medium">{o.name}</h4>
          <p className="text-muted-foreground select-text">
            {o.how} {o.works}
          </p>
        </div>
      ))}
      {posting.gaps.length > 0 && (
        <div className="text-sm leading-6">
          <h4 className="font-medium">Where there is room</h4>
          <ul className="grid list-disc gap-1 pl-4 text-muted-foreground select-text">
            {posting.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Whom the brand competes with, and what the last look found at each. */
export function Competitors({ brand, watch, research }: { brand: Brand; watch: Watch | null; research: Research | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const done = () => setOpen(null);
  const found = research?.suggested ?? [];
  if (!brand.competitors.length && !open && !found.length && !research?.posting)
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
      {found.length > 0 && <Suggested brand={brand} found={found} />}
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
      {research?.posting && <Posting posting={research.posting} />}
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
