import { IconLink, IconRotate2, IconX } from '@tabler/icons-react';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/wensity/button';
import { ColorPicker } from '@/components/wensity/color-picker';
import { Input } from '@/components/wensity/input';
import { NumberInput } from '@/components/wensity/number-input';
import { Select, type SelectOption } from '@/components/wensity/select';
import { Slider } from '@/components/wensity/slider';
import { Switch } from '@/components/wensity/switch';
import { Textarea } from '@/components/wensity/text-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/wensity/tooltip';
import { IconAction } from './IconAction';
import type { Path, Value } from './useLook';

/** One value and how it is set: of the look, or of a layer. `clear` names the button that leaves it to the kit, for a value that can be null. */
export type Field<P extends string = Path> = { path: P; label: string; clear?: string } & (
  | { kind: 'switch' }
  | { kind: 'colour'; /** where picking starts when there is none */ start?: string }
  | { kind: 'choice'; options: SelectOption[] }
  /** A number that is typed. `digits` are those after the point, none when left out. */
  | { kind: 'size'; min?: number; max?: number; step?: number; digits?: number }
  /** `lines` lets it have more than one, `needed` keeps the old words when it is left empty. */
  | { kind: 'text'; most: number; lines?: boolean; needed?: boolean }
  /** In whole units, `per` of them to 1: Shift and an arrow key move a slider by ten. `auto` is where it stands when null. */
  | { kind: 'slider'; min: number; max: number; step?: number; per: number; show: (value: number) => string; auto?: number }
);

const unit = 'w-11 shrink-0 text-right text-xs text-muted-foreground tabular-nums';

/** The quiet mark of a value that is the look's. */
const Follows = () => (
  <Tooltip>
    <TooltipTrigger asChild>
      <span role="img" aria-label="Follows the look" className="text-muted-foreground [&_svg]:size-3.5"><IconLink aria-hidden /></span>
    </TooltipTrigger>
    <TooltipContent>Follows the look</TooltipContent>
  </Tooltip>
);

type Props<P extends string> = {
  field: Field<P>;
  value: Value;
  disabled: boolean;
  onSet: (path: P, value: Value) => void;
  /** Only for a value that can follow the look: 'look' while it does, else what gives it back. */
  follows?: 'look' | (() => void);
};
/** One row: the name on the left, the control on the right. While it is dragged only the control moves. */
export function LookField<P extends string>({ field: f, value, disabled, onSet, follows }: Props<P>) {
  const id = useId();
  const cell = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Value | undefined>();
  const drafted = useRef<Value | undefined>(undefined); // the same, for a second event before the page is drawn again
  const picking = useRef(false);
  const shown = draft === undefined ? value : draft;

  const move = (v: Value | undefined) => {
    drafted.current = v;
    setDraft(v);
  };
  // a drag that is cut off, as by an export, never ends, and must not come back after it
  useEffect(() => {
    if (disabled) move(undefined);
  }, [disabled]);
  const send = (v: Value | undefined) => {
    move(undefined);
    if (v !== undefined && v !== value) onSet(f.path, v);
  };
  const refocus = () => cell.current?.querySelector<HTMLElement>('button, input')?.focus(); // for a button that goes away
  const clear = () => {
    send(null);
    refocus();
  };

  const control = () => {
    switch (f.kind) {
      case 'switch':
        // it is no real button, so the editor would take Space for play
        return <Switch id={id} switchSize="sm" fullWidth={false} containerClassName="ml-auto" checked={shown === true} disabled={disabled} onCheckedChange={send} onKeyDown={(e) => [' ', 'Enter'].includes(e.key) && e.stopPropagation()} />;
      case 'choice':
        return <Select id={id} selectSize="sm" options={f.options} value={String(shown)} disabled={disabled} onValueChange={send} />;
      case 'size':
        return (
          <>
            {/* Enter is done with typing, as leaving the field is. A press on + or - puts the cursor in the field, and the next shortcut would be typed there */}
            <div className="min-w-0 flex-1" onClick={(e) => (e.target as Element).closest('button') && (document.activeElement as HTMLElement | null)?.blur()} onKeyDown={(e) => e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.blur()}>
              <NumberInput id={id} size="sm" fullWidth wheelStep={false} format={{ maximumFractionDigits: f.digits ?? 0 }} min={f.min} max={f.max} step={f.step} value={shown as number | null} disabled={disabled} onValueChange={(v) => move(v)} onValueCommitted={(v) => send(v ?? undefined)} />
            </div>
          </>
        );
      case 'text': {
        const text = {
          id,
          value: String(shown ?? ''),
          disabled,
          maxLength: f.most,
          autoComplete: 'off',
          onChange: (e: { target: { value: string } }) => move(e.target.value),
          onBlur: () => send(f.needed && !String(drafted.current ?? '').trim() ? undefined : drafted.current),
        };
        const done = (e: KeyboardEvent<HTMLElement>) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') move(undefined);
          // in a box with lines Enter is a new line
          if (e.key === 'Escape' || (e.key === 'Enter' && (!f.lines || e.metaKey || e.ctrlKey))) e.currentTarget.blur();
        };
        return f.lines ? <Textarea {...text} textareaSize="sm" resize="none" autoResize minRows={2} maxRows={6} onKeyDown={done} /> : <Input {...text} inputSize="sm" onKeyDown={done} />;
      }
      case 'slider':
        return (
          <>
            <Slider label={f.label} size="sm" tone="neutral" showValue={false} min={f.min} max={f.max} step={f.step} value={shown === null ? f.auto : Math.round(Number(shown) * f.per)} disabled={disabled} onValueChange={(v) => move(v / f.per)} onValueCommit={(v) => send(v / f.per)} />
            {f.clear && value !== null && <IconAction label={f.clear} disabled={disabled} onClick={clear}><IconX /></IconAction>}
            <span className={unit}>{shown === null ? 'Auto' : f.show(Number(shown))}</span>
          </>
        );
      case 'colour': {
        const hex = shown === null ? null : String(shown);
        return (
          <>
            {/* sent when the picker closes; a hex that was typed can come just after that */}
            <ColorPicker
              align="end"
              value={hex ?? f.start}
              alpha={typeof value === 'string' && value.length > 7}
              disabled={disabled}
              onOpenChange={(open) => {
                picking.current = open;
                if (!open) send(drafted.current);
              }}
              onChange={(v) => (picking.current ? move(v) : send(v))}
            >
              <Button size="sm" variant="secondary" className="min-w-0 flex-1 justify-start" disabled={disabled} aria-label={`${f.label}, ${hex ?? 'none'}`}>
                <span className={`size-4 rounded-sm border ${hex ? '' : 'border-dashed'}`} style={{ backgroundColor: hex ?? undefined }} />
                <span className="tabular-nums">{hex?.toUpperCase() ?? 'None'}</span>
              </Button>
            </ColorPicker>
            {f.clear && value !== null && <IconAction label={f.clear} disabled={disabled} onClick={clear}><IconX /></IconAction>}
          </>
        );
      }
    }
  };

  const tall = f.kind === 'text' && f.lines;
  const name = `truncate text-xs text-muted-foreground ${tall ? 'self-start pt-3' : ''}`;
  return (
    <div className={`grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 ${tall ? 'py-1' : 'h-10'}`}>
      {f.kind === 'slider' || f.kind === 'colour' ? <span className={name}>{f.label}</span> : <label htmlFor={id} className={name}>{f.label}</label>}
      <div ref={cell} className="flex min-w-0 items-center gap-3">
        {control()}
        {follows && (
          // one place for both, so that nothing moves when it is set
          <span className="-ml-2 grid w-8 shrink-0 place-items-center">
            {follows === 'look' ? <Follows /> : <IconAction label="Follow the look again" disabled={disabled} onClick={() => (move(undefined), follows(), refocus())}><IconRotate2 /></IconAction>}
          </span>
        )}
      </div>
    </div>
  );
}
