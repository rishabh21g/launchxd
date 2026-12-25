import { IconBulb, IconCheck, IconListCheck, IconMovie, IconPlus, IconStack2, IconX, IconSparkles, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Textarea } from '@/components/wensity/text-area';
import { post } from './api';
import { StylesSection } from './Styles';
import type { Edit, Rule, Scope, Styles, Suggestion, Taste } from './types';

const SCOPES: { value: Scope; label: string; leading: React.ReactNode }[] = [
  { value: 'all', label: 'All films', leading: <IconStack2 /> },
  { value: 'film', label: 'This film', leading: <IconMovie /> },
];
const ScopePicker = ({ value, onChange }: { value: Scope; onChange: (s: Scope) => void }) => (
  <Select aria-label="Where this rule applies" selectSize="sm" fullWidth={false} options={SCOPES} value={value} onValueChange={(v) => onChange(v as Scope)} />
);
const Words = ({ value, onChange, label, onBlur, placeholder }: { value: string; onChange: (v: string) => void; label: string; onBlur?: () => void; placeholder?: string }) => (
  <Textarea autoResize minRows={1} maxRows={6} textareaSize="sm" maxLength={240} value={value} aria-label={label} placeholder={placeholder} textareaClassName="px-3 py-1.25" style={{ minHeight: 32 }} onChange={(e) => onChange(e.target.value)} onBlur={onBlur} onKeyDown={(e) => e.stopPropagation()} />
);

function SuggestionItem({ s, edits }: { s: Suggestion; edits: Edit[] }) {
  const [text, setText] = useState(s.text);
  const [scope, setScope] = useState<Scope>('all');
  const from = edits.filter((e) => s.because.includes(e.id));
  return (
    <li data-surface="panel" className="rounded-lg border p-3">
      <Words label="Suggested rule" value={text} onChange={setText} />
      {from.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">From: {from.map((e) => `“${e.request.slice(0, 60)}” (${e.status})`).join(', ')}</p>}
      <div className="mt-2.5 flex items-center gap-1.5">
        <Button size="sm" disabled={!text.trim()} onClick={() => post('taste/approve', { id: s.id, text, scope })}>
          <IconCheck /> Use this
        </Button>
        <ScopePicker value={scope} onChange={setScope} />
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => post('taste/dismiss', { id: s.id })}>
          <IconX /> Dismiss
        </Button>
      </div>
    </li>
  );
}

function RuleItem({ rule }: { rule: Rule }) {
  const [text, setText] = useState(rule.text);
  const save = async () => {
    if (text.trim() === rule.text) return;
    if (!(await post('taste/update', { id: rule.id, text }))) setText(rule.text);
  };
  return (
    <li data-surface="panel" className="rounded-lg border p-3">
      <Words label="Rule" value={text} onChange={setText} onBlur={save} />
      <div className="mt-2 flex items-center justify-between">
        <ScopePicker value={rule.scope} onChange={(scope) => post('taste/update', { id: rule.id, scope })} />
        <Button size="sm" className="w-8 px-0" variant="ghost" aria-label="Delete rule" onClick={() => post('taste/remove', { id: rule.id })}>
          <IconTrash />
        </Button>
      </div>
    </li>
  );
}

export function TastePanel({ taste, edits, styles }: { taste: Taste; edits: Edit[]; styles: Styles | null }) {
  const [text, setText] = useState('');
  const [scope, setScope] = useState<Scope>('all');
  const suggest = async () => {
    const r = await post('taste/suggest');
    if (r && r.found === 0) toast('No clear pattern yet. Keep or undo a few more edits.');
  };
  const heading = 'flex items-center gap-2 px-4 pt-4 pb-2 text-sm font-medium [&_svg]:size-4 [&_svg]:text-muted-foreground';
  return (
    <div>
      {styles && <StylesSection styles={styles} />}
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <p className="text-xs text-muted-foreground">{taste.decided ? `Learned from ${taste.decided} kept or undone ${taste.decided === 1 ? 'edit' : 'edits'}` : 'Keep or undo edits to teach your taste'}</p>
        <Button size="sm" variant="secondary" className="ml-auto" loading={taste.suggesting} disabled={!taste.decided} onClick={suggest}>
          {!taste.suggesting && <IconSparkles />} Suggest rules
        </Button>
      </div>
      {taste.suggestions.length > 0 && (
        <section>
          <h2 className={heading}><IconBulb aria-hidden /> Suggested</h2>
          <ul className="flex flex-col gap-2 px-4">
            {taste.suggestions.map((s) => (
              <SuggestionItem key={s.id} s={s} edits={edits} />
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className={heading}><IconListCheck aria-hidden /> Used in every edit</h2>
        <ul className="flex flex-col gap-2 px-4">
          {taste.rules.map((r) => (
            <RuleItem key={r.id} rule={r} />
          ))}
        </ul>
        <div className="px-4 pt-2 pb-4">
          <Words label="New rule" placeholder="Add a rule, such as “no bouncy motion”" value={text} onChange={setText} />
          <div className="mt-2 flex items-center justify-between">
            <ScopePicker value={scope} onChange={setScope} />
            <Button size="sm" variant="secondary" disabled={!text.trim()} onClick={async () => (await post('taste/add', { text, scope })) && setText('')}>
              <IconPlus /> Add
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
