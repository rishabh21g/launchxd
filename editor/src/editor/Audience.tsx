import { IconCheck, IconPencil, IconPlus, IconTrash, IconUsersGroup } from '@tabler/icons-react';
import { type ReactNode, useState } from 'react';
import { Button } from '@/components/wensity/button';
import { EmptyState } from '@/components/wensity/empty-state';
import { Input } from '@/components/wensity/input';
import { Textarea } from '@/components/wensity/text-area';
import { post } from './api';
import { Sources } from './Source';
import type { Brand, Claim, Customer, Profile } from './types';

const CLAIMS = [
  { part: 'problem', title: 'The problem' },
  { part: 'solution', title: 'How you solve it' },
  { part: 'positioning', title: 'Where you stand' },
  { part: 'voice', title: 'How you speak' },
  { part: 'posting', title: 'How you post now' },
] as const;
const rows = (t: string) => t.split('\n').map((l) => l.trim()).filter(Boolean);
const NOBODY: Customer = { role: '', company: '', pains: [], triggers: [], words: [], sources: [] };

const Edit = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <Button size="sm" variant="ghost" className="w-8 px-0" aria-label={`Edit ${label}`} title="Edit" onClick={onClick}>
    <IconPencil />
  </Button>
);
const Done = ({ disabled = false, onSave, onCancel, children }: { disabled?: boolean; onSave: () => void; onCancel: () => void; children?: ReactNode }) => (
  <div className="flex items-center justify-end gap-2">
    {children}
    <Button size="sm" variant="ghost" onClick={onCancel}>
      Cancel
    </Button>
    <Button size="sm" disabled={disabled} onClick={onSave}>
      <IconCheck /> Save
    </Button>
  </div>
);

/** One part in words, with where it comes from. */
function Part({ title, claim, own, onSave }: { title: string; claim: Claim | null; own: boolean; onSave: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <section aria-label={title} className="grid content-start gap-2 p-5">
      <div className="flex h-8 items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">{title}</h3>
        {text === null && <Edit label={title.toLowerCase()} onClick={() => setText(claim?.text ?? '')} />}
      </div>
      {text !== null ? (
        <>
          <Textarea aria-label={title} autoFocus autoResize resize="none" minRows={3} maxRows={12} maxLength={700} value={text} onChange={(e) => setText(e.target.value)} />
          <Done onCancel={() => setText(null)} onSave={async () => (await onSave(text)) && setText(null)} />
        </>
      ) : claim ? (
        <>
          <p className="text-sm leading-6 whitespace-pre-line text-muted-foreground select-text">{claim.text}</p>
          <div>
            <Sources sources={claim.sources} own={own} />
          </div>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">Not known yet.</p>
      )}
    </section>
  );
}

function CustomerForm({ customer, onSave, onCancel, onRemove }: { customer: Customer; onSave: (c: Customer) => void; onCancel: () => void; onRemove?: () => void }) {
  const [c, setC] = useState({ role: customer.role, company: customer.company, pains: customer.pains.join('\n'), triggers: customer.triggers.join('\n'), words: customer.words.join('\n') });
  const set = (patch: Partial<typeof c>) => setC((x) => ({ ...x, ...patch }));
  return (
    <div className="grid gap-3">
      <div className="grid items-start gap-3 sm:grid-cols-2">
        <Input label="Who" autoFocus maxLength={120} autoComplete="off" value={c.role} onChange={(e) => set({ role: e.target.value })} />
        <Input label="Where they work" maxLength={200} autoComplete="off" value={c.company} onChange={(e) => set({ company: e.target.value })} />
      </div>
      <Textarea label="What they struggle with, one on each line" autoResize resize="none" minRows={2} maxRows={6} value={c.pains} onChange={(e) => set({ pains: e.target.value })} />
      <Textarea label="What makes them look for this" autoResize resize="none" minRows={2} maxRows={6} value={c.triggers} onChange={(e) => set({ triggers: e.target.value })} />
      <Textarea label="Words they use" autoResize resize="none" minRows={2} maxRows={6} value={c.words} onChange={(e) => set({ words: e.target.value })} />
      <Done disabled={!c.role.trim()} onCancel={onCancel} onSave={() => onSave({ ...customer, role: c.role, company: c.company, pains: rows(c.pains), triggers: rows(c.triggers), words: rows(c.words), sources: [] })}>
        {onRemove && (
          <Button size="sm" variant="ghost" className="mr-auto" onClick={onRemove}>
            <IconTrash /> Remove
          </Button>
        )}
      </Done>
    </div>
  );
}

const List = ({ title, items }: { title: string; items: string[] }) =>
  items.length > 0 && (
    <div className="text-sm">
      <h4 className="text-xs text-foreground/80">{title}</h4>
      <ul className="mt-1 grid list-disc gap-1 pl-4 leading-5 text-muted-foreground select-text">
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );

/** Whom the brand is for and how it speaks. All of it can be changed, and what was changed stays through a new research. */
export function Audience({ brand }: { brand: Brand }) {
  const p: Profile = brand.profile ?? { problem: null, solution: null, positioning: null, voice: null, posting: null, features: [], customers: [] };
  const [open, setOpen] = useState<number | 'new' | null>(null);
  const [features, setFeatures] = useState<string | null>(null);
  const own = (part: keyof Profile) => brand.edited.includes(`profile.${part}`);
  const save = async (part: keyof Profile, value: unknown) => Boolean(await post('brand/profile', { id: brand.id, part, value }));
  const saveCustomers = async (customers: Customer[]) => (await save('customers', customers)) && setOpen(null);
  return (
    <div>
      <section aria-label="Customers" className="grid gap-3 border-b p-5">
        <div className="flex h-8 items-center gap-2">
          <h3 className="flex-1 text-sm font-medium">Your ideal customers</h3>
          {open === null && p.customers.length < 4 && (
            <Button size="sm" variant="ghost" onClick={() => setOpen('new')}>
              <IconPlus /> Add
            </Button>
          )}
        </div>
        {!p.customers.length && open === null && <EmptyState className="py-6" icon={<IconUsersGroup className="size-8 text-muted-foreground" aria-hidden />} title="Whom do you sell to?" description="Research your brand, or add them yourself." />}
        <ul className="grid items-start gap-3 sm:grid-cols-2">
          {p.customers.map((c, i) => (
            <li key={`${c.role} ${i}`} data-surface="panel" className={`grid min-w-0 gap-3 rounded-lg border p-4 ${open === i ? 'sm:col-span-2' : ''}`}>
              {open === i ? (
                <CustomerForm customer={c} onCancel={() => setOpen(null)} onSave={(next) => saveCustomers(p.customers.map((x, k) => (k === i ? next : x)))} onRemove={() => saveCustomers(p.customers.filter((_, k) => k !== i))} />
              ) : (
                <>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-medium">{c.role}</h4>
                      {c.company && <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{c.company}</p>}
                    </div>
                    <Edit label={c.role} onClick={() => setOpen(i)} />
                  </div>
                  <List title="Struggles with" items={c.pains} />
                  <List title="Looks for this when" items={c.triggers} />
                  <List title="Says" items={c.words} />
                  <div>
                    <Sources sources={c.sources} own={own('customers')} />
                  </div>
                </>
              )}
            </li>
          ))}
          {open === 'new' && (
            <li data-surface="panel" className="rounded-lg border p-4 sm:col-span-2">
              <CustomerForm customer={NOBODY} onCancel={() => setOpen(null)} onSave={(c) => saveCustomers([...p.customers, c])} />
            </li>
          )}
        </ul>
      </section>
      <div className="grid sm:grid-cols-2">
        {CLAIMS.map(({ part, title }) => (
          <Part key={part} title={title} claim={p[part]} own={own(part)} onSave={(text) => save(part, { text, sources: [] })} />
        ))}
        <section aria-label="What it does" className="grid content-start gap-2 p-5">
          <div className="flex h-8 items-center gap-2">
            <h3 className="flex-1 text-sm font-medium">What people can do with it</h3>
            {features === null && <Edit label="what people can do with it" onClick={() => setFeatures(p.features.map((f) => f.text).join('\n'))} />}
          </div>
          {features !== null ? (
            <>
              <Textarea aria-label="What people can do with it, one on each line" autoFocus autoResize resize="none" minRows={3} maxRows={12} value={features} onChange={(e) => setFeatures(e.target.value)} />
              <Done onCancel={() => setFeatures(null)} onSave={async () => (await save('features', rows(features).map((text) => p.features.find((f) => f.text === text) ?? { text, sources: [] }))) && setFeatures(null)} />
            </>
          ) : p.features.length ? (
            <ul className="grid gap-2.5 text-sm leading-5 text-muted-foreground">
              {p.features.map((f) => (
                <li key={f.text} className="grid gap-1 select-text">
                  {f.text}
                  <span>
                    <Sources sources={f.sources} own={own('features')} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Not known yet.</p>
          )}
        </section>
      </div>
    </div>
  );
}
