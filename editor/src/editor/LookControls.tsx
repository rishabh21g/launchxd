import { IconBadgeCc, IconColorSwatch, type Icon as IconType, IconMusic, IconRotate2, IconSunHigh } from '@tabler/icons-react';
import { useRef } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/wensity/collapsible';
import { IconAction } from './IconAction';
import { LAYERS } from './icons';
import { type Field, LookField } from './LookField';
import type { Film, Styles } from './types';
import { DEFAULTS, type Path, useLook, valueAt } from './useLook';

const numbers = (options: Intl.NumberFormatOptions) => {
  const { format } = new Intl.NumberFormat('en', options);
  return (v: number) => format(v);
};
export const percent = numbers({ style: 'percent' });
const signed = numbers({ style: 'percent', signDisplay: 'exceptZero' });
const seconds = numbers({ minimumFractionDigits: 1, maximumFractionDigits: 2 });
const times = numbers({ minimumFractionDigits: 2, maximumFractionDigits: 2 });

const choices = (names: Record<string, string>) => Object.entries(names).map(([value, label]) => ({ value, label }));
const FONTS = choices({ inter: 'Inter', geist: 'Geist', mono: 'Mono', serif: 'Serif', hand: 'Handwriting' });
const PLACES = choices({ center: 'Centre', top: 'Top', bottom: 'Bottom', left: 'Left', 'top-left': 'Top left', 'bottom-left': 'Bottom left' });

const font = (path: Path): Field => ({ path, label: 'Font', kind: 'choice', options: FONTS });
const weight = (path: Path): Field => ({ path, label: 'Weight', kind: 'slider', min: 100, max: 900, step: 10, per: 1, show: String });
const share = (path: Path, label: string, min: number, max: number, show = percent): Field => ({ path, label, kind: 'slider', min, max, per: 100, show });
const time = (path: Path, label: string): Field => ({ path, label, kind: 'slider', min: 0, max: 500, step: 5, per: 100, show: (v) => `${seconds(v)} s` });

/** What a title and a zoom take from the look. A layer can set the same for itself, with the same rows (LayerControls.tsx). */
export const TITLES: Field[] = [
  font('titles.font'),
  { path: 'titles.size', label: 'Size (px)', kind: 'size', min: 20, max: 400 },
  weight('titles.weight'),
  { path: 'titles.color', label: 'Colour', kind: 'colour' },
  { path: 'titles.place', label: 'Place', kind: 'choice', options: PLACES },
];
export const ZOOMS: Field[] = [{ path: 'zoom.scale', label: 'Strength', kind: 'slider', min: 100, max: 400, step: 5, per: 100, show: (v) => `${times(v)}×` }, time('zoom.into', 'In'), time('zoom.out', 'Out')];

/** Every value of the look. The ranges are those of CHECKS in cli/editor/styles.mjs, which refuses or trims the rest. */
const groups = (tall: boolean, accent: string): { title: string; icon: IconType; fields: Field[] }[] => [
  { title: 'Colours', icon: IconColorSwatch, fields: [{ path: 'colors.brand', label: 'Brand', kind: 'colour' }, { path: 'colors.accent', label: 'Accent', kind: 'colour' }] },
  {
    title: 'Captions',
    icon: IconBadgeCc,
    fields: [
      { path: 'captions.show', label: 'Show', kind: 'switch' },
      font('captions.font'),
      { path: 'captions.size', label: 'Size (px)', kind: 'size', min: 16, max: 200 },
      weight('captions.weight'),
      { path: 'captions.color', label: 'Colour', kind: 'colour' },
      { path: 'captions.highlight', label: 'Highlight', kind: 'colour', start: accent, clear: 'No highlight' },
      // where the kit puts them by itself: Captions in kit/footage.tsx
      { path: 'captions.y', label: 'From top', kind: 'slider', min: 5, max: 95, per: 100, show: percent, auto: tall ? 74 : 86, clear: 'Automatic height' },
    ],
  },
  { title: 'Titles', icon: LAYERS.title.icon, fields: TITLES },
  { title: 'Zoom', icon: LAYERS.zoom.icon, fields: ZOOMS },
  { title: 'Grade', icon: IconSunHigh, fields: [share('grade.brightness', 'Brightness', 20, 200), share('grade.contrast', 'Contrast', 20, 200), share('grade.saturation', 'Saturation', 0, 300), share('grade.warmth', 'Warmth', -100, 100, signed)] },
  { title: 'Music', icon: IconMusic, fields: [share('music.volume', 'Level', 0, 100)] },
];

const closed = new Set<string>(); // groups stay as they were left when another tab was open

/** A part of the panel that folds. `action` is a button beside its name, `onReset` the usual one. */
export function Group({ title, icon: Icon, onReset, action, children }: { title: string; icon: IconType; onReset?: (() => void) | null; action?: React.ReactNode; children: React.ReactNode }) {
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div className="border-b">
      <Collapsible defaultOpen={!closed.has(title)} onOpenChange={(open) => void (open ? closed.delete(title) : closed.add(title))}>
        <div className="relative flex h-11 items-center px-4">
          <h2 className="min-w-0 flex-1">
            <CollapsibleTrigger ref={trigger}><span className="flex items-center gap-2"><Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {title}</span></CollapsibleTrigger>
          </h2>
          {/* beside the arrow and over the row, so nothing moves when it comes */}
          <span className="absolute right-10 flex">
            {action}
            {onReset && (
              <IconAction label={`Reset ${title.toLowerCase()}`} onClick={() => (onReset(), trigger.current?.focus())}><IconRotate2 /></IconAction>
            )}
          </span>
        </div>
        <CollapsibleContent>
          <div role="group" aria-label={title} className="px-4 pb-4">{children}</div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

/** The film's look, one row for each value. How it is cut is set in the Transcript. */
export function LookControls({ styles, film, locked }: { styles: Styles; film: Film; locked: string | null }) {
  const { valueOf, set } = useLook(styles, locked);
  return groups(film.height > film.width, String(valueOf('colors.accent'))).map(({ title, icon, fields }) => {
    const shown = title === 'Captions' && !valueOf('captions.show') ? fields.slice(0, 1) : fields;
    // the switch is its own way back: a reset of the font must not take the captions away
    const changed = shown.filter((f) => f.kind !== 'switch' && valueOf(f.path) !== valueAt(DEFAULTS, f.path));
    return (
      <Group key={title} title={title} icon={icon} onReset={changed.length && !locked ? () => set(Object.fromEntries(changed.map((f) => [f.path, valueAt(DEFAULTS, f.path)]))) : null}>
        {shown.map((f) => (
          <LookField key={f.path} field={f} value={valueOf(f.path)} disabled={Boolean(locked)} onSet={(path, value) => set({ [path]: value })} />
        ))}
      </Group>
    );
  });
}
