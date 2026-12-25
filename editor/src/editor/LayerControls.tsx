import { IconCut, IconEye, IconEyeOff, IconPlus, IconStack2, IconTrash, IconX } from '@tabler/icons-react';
import { type RefObject, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/wensity/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/wensity/dropdown-menu';
import { Input } from '@/components/wensity/input';
import { IconAction } from './IconAction';
import { LAYERS } from './icons';
import { filmTimes, newLayer, putEdge, showFrame } from './layer-place';
import { Group, percent, TITLES, ZOOMS } from './LookControls';
import { type Field, LookField } from './LookField';
import { clock } from './Transport';
import type { Layer, Look } from './types';
import type { Cutting } from './useCut';
import type { Layering } from './useLayers';
import { type Path, type Value, valueAt } from './useLook';
import type { Stage } from './useStage';

type Shared = { layering: Layering; cutting: Cutting; stage: Stage };
/** The id of a layer that was just added: its words are typed first. */
type Fresh = RefObject<string | null>;

const GRAPHIC = 'Add a graphic that shows ';
const TEXT: Field<string> = { path: 'text', label: 'Text', kind: 'text', lines: true, needed: true, most: 500 };
const SHADE: Field<string> = { path: 'shade', label: 'Shade', kind: 'slider', min: 0, max: 100, per: 100, show: percent };
const POINT: Field<string>[] = [{ path: 'x', label: 'From left', kind: 'slider', min: 0, max: 100, per: 100, show: percent }, { path: 'y', label: 'From top', kind: 'slider', min: 0, max: 100, per: 100, show: percent }];
const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const two = (n: number) => Math.round(n * 100) / 100;

/** The row of the look for one of its values, as a row of a layer. */
const own = (rows: Field[], key: string) => ({ ...rows.find((f) => f.path.endsWith(`.${key}`))!, path: key }) as Field<string>;
/** `barCount` as a person would write it. */
const spoken = (key: string) => {
  const words = key.replace(/_+/g, ' ').replace(/([a-z\d])([A-Z])/g, '$1 $2').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};
/** What a graphic was given has no list of settings: each value says itself how it is set. */
const fieldFor = (key: string, value: Value): Field<string> => {
  const row = { path: key, label: spoken(key) };
  if (typeof value === 'number') return { ...row, kind: 'size', digits: 10 };
  if (typeof value === 'boolean') return { ...row, kind: 'switch' };
  const text = String(value);
  return HEX.test(text) ? { ...row, kind: 'colour' } : { ...row, kind: 'text', most: 2000, lines: text.includes('\n') || text.length > 40 };
};

/** What one kind of layer can be given. A row with `look` shows that value of the look until it is set. */
function rowsOf(layer: Layer): { field: Field<string>; look?: Path; none?: Value }[] {
  if (layer.kind === 'graphic') return Object.entries(layer.values ?? {}).map(([k, v]) => ({ field: fieldFor(k, v) }));
  if (layer.kind === 'zoom') {
    const [scale, into, out] = (['scale', 'into', 'out'] as const).map((k) => ({ field: own(ZOOMS, k), look: `zoom.${k}` as Path }));
    return [scale, ...POINT.map((field) => ({ field, none: 0.5 })), into, out];
  }
  return [
    { field: TEXT },
    { field: { path: 'sub', label: 'Second line', kind: 'text', most: 500, lines: layer.sub?.includes('\n') }, none: '' },
    ...(['place', 'size', 'color', 'font', 'weight'] as const).map((k) => ({ field: own(TITLES, k), look: `titles.${k}` as Path })),
    { field: SHADE, none: 0 },
  ];
}

/** The layer that is picked: its name, when it is there and everything it can be given. */
export function LayerControls({ layer, look, layering, cutting, stage, fresh }: Shared & { layer: Layer; look: Omit<Look, 'cutting'>; fresh: Fresh }) {
  const { change, locked } = layering;
  const box = useRef<HTMLElement>(null);
  const { icon: Icon, label } = LAYERS[layer.kind];
  const still = Boolean(locked);
  const set = (values: Record<string, unknown>) => change({ do: 'set', id: layer.id, values });
  useEffect(() => {
    if (fresh.current !== layer.id) return;
    fresh.current = null;
    // the menu it came from is closing, and lets go of the focus first
    requestAnimationFrame(() => {
      const text = box.current?.querySelector('textarea');
      text?.focus();
      text?.select();
    });
  }, []);

  const { segments, fps } = cutting;
  const times = filmTimes(segments, layer, fps);
  const edge = (which: 'from' | 'to', second: number) => {
    const at = putEdge(segments, layer, which, second, fps);
    if (at === null) toast('A layer has to start before it ends.');
    else set({ [which]: at });
  };
  const own = (layer.kind === 'graphic' ? layer.values ?? {} : layer) as Record<string, Value | undefined>;
  const rename = (e: { currentTarget: HTMLInputElement }) => {
    const name = e.currentTarget.value.trim();
    if (name && name !== layer.name) set({ name });
    else e.currentTarget.value = layer.name;
  };

  return (
    <section ref={box} aria-label={`${label}: ${layer.name}`} className="border-b px-4 py-3">
      <h2 className="sr-only">{layer.name}</h2>
      <div className="mb-2 flex items-center">
        <Icon className="mr-2 size-4 shrink-0 text-primary" aria-label={label} />
        {/* a new name from elsewhere makes the field anew */}
        <Input
          key={layer.name}
          inputSize="sm"
          containerClassName="mr-1 min-w-0 flex-1"
          aria-label="Name"
          defaultValue={layer.name}
          maxLength={60}
          autoComplete="off"
          disabled={still}
          onBlur={rename}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape') e.currentTarget.value = layer.name;
            if (e.key === 'Escape' || e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <IconAction label={layer.hidden ? 'Show in the film' : 'Hide in the film'} disabled={still} onClick={() => set({ hidden: layer.hidden ? null : true })}>{layer.hidden ? <IconEyeOff /> : <IconEye />}</IconAction>
        <IconAction label={`Delete this ${label.toLowerCase()}`} disabled={still} onClick={() => change({ do: 'remove', id: layer.id })}><IconTrash /></IconAction>
        <IconAction label="Back to all layers" onClick={stage.clear}><IconX /></IconAction>
      </div>
      {times ? (
        <>
          <LookField field={{ path: 'from', label: 'Start (s)', kind: 'size', min: 0, step: 0.1, digits: 2 }} value={two(times.start)} disabled={still} onSet={(_, v) => edge('from', Number(v))} />
          <LookField field={{ path: 'to', label: 'End (s)', kind: 'size', min: 0, max: two(cutting.total / fps), step: 0.1, digits: 2 }} value={two(times.end)} disabled={still} onSet={(_, v) => edge('to', Number(v))} />
        </>
      ) : (
        <p className="flex h-10 items-center gap-2 text-xs text-muted-foreground"><IconCut className="size-4 shrink-0" aria-hidden /> Its part of the video is cut out.</p>
      )}
      {layer.kind === 'graphic' && (
        <p className="grid h-10 grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 text-xs text-muted-foreground"><span>Graphic</span> <span translate="no" className="truncate font-mono select-text">{layer.use}</span></p>
      )}
      {rowsOf(layer).map(({ field, look: path, none = null }) => {
        const mine = own[field.path];
        const value = mine ?? (path ? valueAt(look, path) : none);
        return (
          <LookField
            key={field.path}
            field={field}
            value={value}
            disabled={still}
            follows={path && (mine === undefined ? 'look' : () => set({ [field.path]: null }))}
            // no words at all is the same as no second line
            onSet={(key, v) => set(layer.kind === 'graphic' ? { values: { ...layer.values, [key]: v } } : { [key]: key === 'sub' && !String(v).trim() ? null : v })}
          />
        );
      })}
    </section>
  );
}

/** Every layer of the film in the order of the video, and a menu to add one at the playhead. */
export function LayerList({ layering, cutting, stage, fresh, onSay }: Shared & { fresh: Fresh; onSay: (start: string) => void }) {
  const { list, pick, change, locked } = layering;
  const { segments, fps } = cutting;
  const took = useRef(false); // whether what was chosen in the menu took the focus
  const show = (layer: Layer) => {
    const to = showFrame(segments, layer, stage.frame, fps);
    if (to !== null && to !== stage.frame) stage.seek(to);
  };
  const add = (kind: 'title' | 'zoom') => {
    const layer = newLayer(kind, list, segments, stage.frame, fps);
    took.current = kind === 'title';
    if (kind === 'title') fresh.current = layer.id;
    stage.pause();
    change({ do: 'add', layer });
    pick(layer.id);
    show(layer);
  };
  const ordered = [...list].sort((a, b) => a.from - b.from);
  return (
    <Group
      title="Layers"
      icon={IconStack2}
      action={
        <DropdownMenu onOpenChange={(open) => open && (took.current = false)}>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" disabled={Boolean(locked)}><IconPlus /> Add</Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" finalFocus={() => !took.current}>
            {(['title', 'zoom'] as const).map((kind) => {
              const { icon: Icon, label } = LAYERS[kind];
              return <DropdownMenuItem key={kind} onClick={() => add(kind)}><Icon className="size-4" aria-hidden /> {label}</DropdownMenuItem>;
            })}
            <DropdownMenuItem
              onClick={() => {
                took.current = true;
                requestAnimationFrame(() => onSay(GRAPHIC)); // once the menu has let go of the focus
              }}
            >
              <LAYERS.graphic.icon className="size-4" aria-hidden /> Graphic, in the chat
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      {!list.length && <p className="text-xs text-muted-foreground">No titles, zooms or graphics yet.</p>}
      <ul>
        {ordered.map((layer) => {
          const { icon: Icon, label } = LAYERS[layer.kind];
          const times = filmTimes(segments, layer, fps);
          const off = layer.hidden ? 'Hidden' : times ? null : 'Cut out';
          return (
            <li key={layer.id}>
              <Button size="sm" variant="ghost" className="-mx-3.5 w-[calc(100%+1.75rem)] justify-start *:min-w-0 *:flex-1" onClick={() => (pick(layer.id), show(layer))}>
                <Icon aria-label={label} />
                <span className={`min-w-0 flex-1 truncate text-left ${off ? 'text-muted-foreground' : ''}`}>{layer.name}</span>
                {off && <span className="flex text-muted-foreground" title={off}>{layer.hidden ? <IconEyeOff aria-label={off} /> : <IconCut aria-label={off} />}</span>}
                {times && <span className="font-mono text-muted-foreground tabular-nums">{clock(Math.round(times.start * fps), fps)}</span>}
              </Button>
            </li>
          );
        })}
      </ul>
    </Group>
  );
}
