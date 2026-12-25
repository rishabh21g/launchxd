import { IconCheck, IconCopy, IconPlayerPlay, IconPlus, IconPuzzle, IconSearch, IconTerminal2, IconUsersGroup } from '@tabler/icons-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { KINDS, SKILL_ICONS } from './icons';
import type { Piece, Skill } from './types';

/** WeightLine reads as "Weight line". */
const words = (name: string) => name.replace(/([a-z])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);

/** The chosen piece, playing on a loop from its reel. One frame for all pieces: only the clip changes. */
function Preview({ piece, build, stage }: { piece: Piece; build: number; stage: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  // the first clip is in the address; later ones are sent to the page that is already open
  const [src] = useState(() => `${stage}/stage/?preview=1&film=${piece.film}&from=${piece.from}&to=${piece.to}&page=${encodeURIComponent(location.origin)}`);
  useEffect(() => {
    const clip = () => frame.current?.contentWindow?.postMessage({ type: 'clip', film: piece.film, from: piece.from, to: piece.to }, stage);
    clip();
    const ready = (e: MessageEvent) => e.source === frame.current?.contentWindow && e.data?.type === 'preview-ready' && clip();
    addEventListener('message', ready);
    return () => removeEventListener('message', ready);
  }, [piece, stage]);
  return <iframe key={build} ref={frame} src={src} title={`${words(piece.name)}, playing`} tabIndex={-1} className="pointer-events-none aspect-video w-full rounded-lg border bg-stage" />;
}

function Pieces({ pieces, chosen, onUse, build, stage }: { pieces: Piece[]; chosen: string | null; onUse: (name: string) => void; build: number; stage: string }) {
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(pieces[0]);
  const q = useDeferredValue(query.trim().toLowerCase());
  const kinds = useMemo(() => [{ value: 'all', label: `All ${pieces.length}` }, ...[...new Set(pieces.map((p) => p.category))].map((c) => {
    const At = KINDS[c]?.icon;
    return { value: c, label: KINDS[c]?.label ?? c, leading: At && <At /> };
  })], [pieces]);
  const found = useMemo(() => pieces.filter((p) => (kind === 'all' || p.category === kind) && q.split(/\s+/).every((w) => `${words(p.name)} ${p.name} ${p.use} ${p.looks} ${p.tags.join(" ")} ${KINDS[p.category]?.label}`.toLowerCase().includes(w))), [pieces, kind, q]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="px-4 pt-3">
        {open.film && <Preview piece={open} build={build} stage={stage} />}
        <div className="flex items-center gap-2 pt-2.5">
          <h2 className="truncate text-sm font-medium">{words(open.name)}</h2>
          <Button size="sm" className="ml-auto" variant={chosen === open.name ? 'secondary' : 'default'} onClick={() => onUse(open.name)}>
            {chosen === open.name ? <IconCheck /> : <IconPlus />} {chosen === open.name ? 'Added' : 'Use this'}
          </Button>
        </div>
        <p className="line-clamp-3 min-h-12 pt-1 text-xs text-muted-foreground first-letter:uppercase">{open.looks}</p>
      </div>
      <div className="flex items-center gap-2 px-4 py-3">
        <Input inputSize="sm" type="text" role="searchbox" aria-label="Search the library" placeholder="Search" leftIcon={<IconSearch />} value={query} clearable onClear={() => setQuery('')} onChange={(e) => setQuery(e.target.value)} containerClassName="min-w-0 flex-1" />
        <Select aria-label="Kind" selectSize="sm" fullWidth={false} options={kinds} value={kind} onValueChange={setKind} />
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        {found.map((p) => {
          const kind = KINDS[p.category];
          return (
            <li key={p.name}>
              <button type="button" aria-pressed={p.name === open.name} onClick={() => setOpen(p)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent">
                {kind && <kind.icon className={`size-4 shrink-0 ${p.name === open.name ? 'text-primary' : 'text-muted-foreground'}`} aria-hidden />}
                <span className="truncate">{words(p.name)}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{kind?.label ?? p.category}</span>
              </button>
            </li>
          );
        })}
        {!found.length && <li className="px-2 py-4 text-sm text-muted-foreground">Nothing matches. Try another word.</li>}
      </ul>
    </div>
  );
}

function Skills({ skills, root }: { skills: Skill[]; root: string }) {
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error('The browser did not allow copying.');
    }
  };
  return (
    <ul className="flex flex-col gap-2 px-4 py-3">
      {skills.map((s) => {
        const At = SKILL_ICONS[s.name] ?? IconPuzzle;
        return (
        <li key={s.name} data-surface="panel" className="rounded-lg border p-3 text-sm">
          <div className="flex items-center gap-2">
            <At className="size-4 text-primary" aria-hidden />
            <h2 className="font-medium">{s.title}</h2>
            {s.builtIn && s.installed && <Badge variant="success" size="sm" className="ml-auto" leftIcon={<IconCheck />}>On in every edit</Badge>}
          </div>
          <p className="pt-1 text-xs text-muted-foreground">{s.about}</p>
          {!s.installed ? (
            <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => copy('npx launchxd install', 'Copied. Run it in a terminal to install the agents.')}>
              <IconTerminal2 /> Copy install command
            </Button>
          ) : (
            s.ask && (
              <Button size="sm" variant="secondary" className="mt-2.5" onClick={() => copy(`${s.ask}\n\nFilm folder: ${root}`, 'Copied. Paste it to your agent; the film updates here as it works.')}>
                <IconCopy /> Copy prompt for your agent
              </Button>
            )
          )}
        </li>
        );
      })}
    </ul>
  );
}

export function Library({ pieces, skills, root, build, stage, chosen, onUse }: { stage: string; pieces: Piece[]; skills: Skill[]; root: string; build: number; chosen: string | null; onUse: (name: string) => void }) {
  const shown = pieces.filter((p) => p.from !== null);
  return (
    <Tabs variant="segmented" size="sm" defaultValue={shown.length ? 'pieces' : 'skills'} className="flex h-full min-h-0 flex-col">
      <TabsList className="mx-4 mt-3 self-start">
        <TabsTrigger value="pieces"><IconPlayerPlay /> Motion</TabsTrigger>
        <TabsTrigger value="skills"><IconUsersGroup /> Agents</TabsTrigger>
      </TabsList>
      <TabsContent value="pieces" className="mt-0 min-h-0 flex-1">
        {shown.length ? <Pieces pieces={shown} chosen={chosen} onUse={onUse} build={build} stage={stage} /> : <p className="p-4 text-sm text-muted-foreground">This film’s kit has no motion library. Films made with a newer kit do.</p>}
      </TabsContent>
      <TabsContent value="skills" className="mt-0 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <Skills skills={skills} root={root} />
      </TabsContent>
    </Tabs>
  );
}
