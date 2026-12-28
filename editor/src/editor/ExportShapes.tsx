import { Slider } from '@/components/wensity/slider';
import { Tabs, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { ShapePreview } from './ShapePreview';
import { cutsSides, type ShapeRow } from './shapes';
import type { Film, Fits, ShapeId } from './types';

type Props = {
  rows: ShapeRow[];
  film: Film;
  /** the film is the person's own video: only that can fill another shape */
  fills: boolean;
  on: ShapeRow['id'][];
  onChange: (on: ShapeRow['id'][]) => void;
  fits: Fits;
  onFit: (id: ShapeId, fit: { how: 'fill' | 'backdrop'; focus: number }) => void;
  /** the shape that is shown */
  shown: ShapeRow['id'];
  onShow: (id: ShapeRow['id']) => void;
  stage: string;
  build: number;
  frame: number;
};

/** Which shapes to make, and how the film lies in the one that is shown. */
export function ExportShapes({ rows, film, fills, on, onChange, fits, onFit, shown, onShow, stage, build, frame }: Props) {
  const row = rows.find((r) => r.id === shown) ?? rows[0];
  const id = row.id;
  const fit = id === 'film' ? null : (fits[id] ?? { how: 'fill' as const, focus: 0.5 });
  const fill = fills && fit?.how === 'fill';
  const sides = cutsSides(film, row.size);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_11rem] gap-4">
      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-sm font-medium">Shapes</legend>
        <ul className="flex flex-col gap-0.5">
          {rows.map((r) => {
            const k = 18 / Math.max(r.size.width, r.size.height);
            return (
              <li key={r.id}>
                <label className={`-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 ${r.id === id ? 'bg-foreground/8' : 'hover:bg-foreground/5'}`}>
                  <input
                    type="checkbox"
                    className="size-3.5 shrink-0 accent-primary"
                    checked={on.includes(r.id)}
                    onFocus={() => onShow(r.id)}
                    onChange={(e) => {
                      onShow(r.id);
                      onChange(rows.map((x) => x.id).filter((x) => (x === r.id ? e.target.checked : on.includes(x))));
                    }}
                  />
                  <span aria-hidden className="flex size-5 shrink-0 items-center justify-center">
                    <i className="rounded-[2px] border-[1.5px] border-current opacity-70" style={{ width: r.size.width * k, height: r.size.height * k }} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm leading-5 tabular-nums">{r.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{r.sites}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </fieldset>
      <div className="flex min-w-0 flex-col gap-2">
        <ShapePreview stage={stage} build={build} film={film.film} frame={frame} size={row.size} fill={fill} focus={fit?.focus ?? 0.5} />
        {fills && fit && id !== 'film' && (
          <>
            <Tabs variant="segmented" size="sm" value={fit.how} onValueChange={(how) => onFit(id, { ...fit, how: how as 'fill' | 'backdrop' })}>
              <TabsList aria-label={`How the video lies in ${row.label}`}>
                <TabsTrigger value="fill">Fill</TabsTrigger>
                <TabsTrigger value="backdrop">Whole picture</TabsTrigger>
              </TabsList>
            </Tabs>
            {fill && <Slider label={sides ? 'What stays in, from left to right' : 'What stays in, from top to bottom'} size="sm" tone="neutral" min={0} max={1} step={0.01} showValue={false} value={fit.focus} onValueChange={(focus) => onFit(id, { ...fit, focus })} />}
          </>
        )}
      </div>
    </div>
  );
}
