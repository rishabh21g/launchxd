import { IconBadgeCc, IconCheck, IconDeviceFloppy, IconPalette, IconPencil, IconTrash, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { post } from './api';
import type { Look, Style, Styles } from './types';

/** What a style does, in the few words that tell it from another. */
function about({ grade, zoom, cutting }: Look) {
  const graded = grade.brightness !== 1 || grade.contrast !== 1 || grade.saturation !== 1 || grade.warmth !== 0;
  return [graded && 'graded', `${zoom.scale}× zoom`, `cuts pauses over ${cutting.pause} s`].filter(Boolean).join(', ');
}

/** The colours and a line of captions as the style has them. The picture behind them is dark, as most footage is. */
const Sample = ({ look: { colors, captions } }: { look: Look }) => (
  <div data-surface="well" className="flex h-12 items-center gap-1.5 rounded-md border px-3">
    {[colors.brand, colors.accent].map((c, i) => (
      <span key={i} title={c} className="size-4 rounded-full border" style={{ backgroundColor: c }} />
    ))}
    {captions.show ? (
      <span className="ml-auto truncate" style={{ color: captions.color, fontWeight: captions.weight, fontSize: Math.max(11, Math.min(20, captions.size / 4)) }}>
        Say it <span style={{ color: captions.highlight ?? undefined }}>like this</span>
      </span>
    ) : (
      <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><IconBadgeCc className="size-3.5" aria-hidden /> No captions</span>
    )}
  </div>
);

function StyleItem({ style, used }: { style: Style; used: boolean }) {
  const [name, setName] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const rename = async () => {
    const to = name?.trim();
    if (!to || to === style.name || (await post('style/rename', { id: style.id, name: to }))) setName(null);
  };
  return (
    <li data-surface="panel" className="rounded-lg border p-3">
      {name === null ? (
        <p className="flex items-center gap-2 text-sm font-medium"><span className="truncate">{style.name}</span>{used && <Badge size="sm" variant="neutral" className="ml-auto">In use</Badge>}</p>
      ) : (
        <Input inputSize="sm" aria-label="Name of the style" autoFocus maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => (e.stopPropagation(), e.key === 'Enter' && void rename(), e.key === 'Escape' && setName(null))} />
      )}
      <p className="mt-0.5 mb-2 text-xs text-muted-foreground">{about(style.look)}</p>
      <Sample look={style.look} />
      <div className="mt-2.5 flex items-center gap-1">
        {sure ? (
          <>
            <Button size="sm" variant="destructive" onClick={() => post('style/remove', { id: style.id })}>Delete style</Button>
            <Button size="sm" variant="ghost" onClick={() => setSure(false)}>Cancel</Button>
          </>
        ) : (
          <>
            <Button size="sm" variant="secondary" disabled={used} onClick={async () => (await post('style/use', { id: style.id })) && toast(`Using “${style.name}”. You can undo it in Edits.`)}><IconCheck /> Use</Button>
            <Button size="sm" variant="ghost" className="ml-auto w-8 px-0" aria-label={`Rename ${style.name}`} title="Rename" onClick={() => setName(style.name)}><IconPencil /></Button>
            <Button size="sm" variant="ghost" className="w-8 px-0" aria-label={`Delete ${style.name}`} title="Delete" onClick={() => setSure(true)}><IconTrash /></Button>
          </>
        )}
      </div>
    </li>
  );
}

function Offer({ id, say, styles }: { id: string; say: string; styles: Style[] }) {
  // it goes into the newest style, or starts one
  const to = styles.toSorted((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''))[0]?.name ?? 'My style';
  return (
    <li data-surface="panel" className="rounded-lg border p-3 text-sm">
      <p>{say}</p>
      <div className="mt-2.5 flex items-center gap-1.5">
        <Button size="sm" onClick={() => post('style/approve', { id, style: to })}><IconCheck /> Add to “{to}”</Button>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => post('style/dismiss', { id })}><IconX /> Dismiss</Button>
      </div>
    </li>
  );
}

/** Looks kept from the person's own videos: their colours, captions, zooms and way of cutting, for the next one. */
export function StylesSection({ styles: { styles, suggestions, look, habits, wired, problem } }: { styles: Styles }) {
  const [name, setName] = useState('');
  const now = JSON.stringify({ ...look, cutting: habits });
  const save = async () => {
    if (name.trim() && (await post('style/save', { name }))) setName('');
  };
  return (
    <section aria-label="Styles" className="border-b pb-3">
      <h2 className="flex items-center gap-2 px-4 pt-4 pb-2 text-sm font-medium"><IconPalette className="size-4 text-muted-foreground" aria-hidden /> Styles</h2>
      {problem && <p className="px-4 py-1 text-xs text-destructive select-text">{problem}</p>}
      <ul className="flex flex-col gap-2 px-4">
        {suggestions.map((s) => <Offer key={s.id} {...s} styles={styles} />)}
        {styles.map((s) => <StyleItem key={s.id} style={s} used={wired && JSON.stringify(s.look) === now} />)}
      </ul>
      {!problem && (
        <div className="flex items-center gap-2 px-4 pt-2">
          <Input inputSize="sm" fullWidth aria-label="Name for this film’s style" placeholder={wired ? 'Name this film’s style' : 'Use a style here before saving one'} disabled={!wired} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => (e.stopPropagation(), e.key === 'Enter' && void save())} />
          <Button size="sm" variant="secondary" disabled={!wired || !name.trim()} onClick={save}><IconDeviceFloppy /> Save</Button>
        </div>
      )}
    </section>
  );
}
