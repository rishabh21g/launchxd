"use client";

import * as React from "react";
import { NumberField } from "@base-ui/react/number-field";
import { IconMinus, IconPlus, IconTrash } from "@tabler/icons-react";
import { cn } from "@/lib/utils";

export type NumberInputSize = "sm" | "md" | "lg";
export type NumberInputVariant = "default" | "cart";
export type NumberInputLayout = "split" | "trailing";

type ChangeReason = NumberField.Root.ChangeEventDetails["reason"];

export interface NumberInputProps {
  /** Controlled value. `null` means the field is empty. */
  value?: number | null;
  /** Uncontrolled starting value. */
  defaultValue?: number;
  onValueChange?: (value: number | null, reason: ChangeReason) => void;
  /** Fires on blur after typing, and on pointer release after a press or hold. */
  onValueCommitted?: (value: number | null) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Step while Shift is held. */
  largeStep?: number;
  /** Step while Alt is held. */
  smallStep?: number;
  /** Intl.NumberFormat options: currency, percent, units, fraction digits. */
  format?: Intl.NumberFormatOptions;
  locale?: Intl.LocalesArgument;
  /** `cart` swaps minus for a remove button once the value sits at `min`. */
  variant?: NumberInputVariant;
  /** Called when the remove button is pressed in the cart variant. */
  onRemove?: () => void;
  /** `split` puts minus and plus either side, `trailing` groups both on the right. */
  layout?: NumberInputLayout;
  size?: NumberInputSize;
  /** Rolls each digit up or down as the value changes. */
  rolling?: boolean;
  /** Steps with the mouse wheel while the field is focused and hovered. */
  wheelStep?: boolean;
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  fullWidth?: boolean;
  incrementLabel?: string;
  decrementLabel?: string;
  removeLabel?: string;
  "aria-label"?: string;
  className?: string;
  inputClassName?: string;
}

const FIELD_HEIGHT: Record<NumberInputSize, string> = {
  sm: "h-[var(--primitive-control-height-sm)]",
  md: "h-[var(--primitive-control-height-md)]",
  lg: "h-[var(--primitive-control-height-lg)]",
};

// Buttons sit 3px inside the field so the field rim frames them.
const BUTTON_SIZE: Record<NumberInputSize, string> = {
  sm: "size-[calc(var(--primitive-control-height-sm)-6px)]",
  md: "size-[calc(var(--primitive-control-height-md)-6px)]",
  lg: "size-[calc(var(--primitive-control-height-lg)-6px)]",
};

const ICON_SIZE: Record<NumberInputSize, number> = { sm: 13, md: 14, lg: 16 };

const TEXT_SIZE: Record<NumberInputSize, string> = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-[15px]",
};

const fieldClass = cn(
  "group/number relative isolate inline-flex items-center gap-[3px] p-[3px]",
  // Recess and depth come from data-surface="well".
  "rounded-[var(--primitive-radius-control)]",
  "transition-[box-shadow] duration-[var(--primitive-motion-fast)] ease-[var(--primitive-ease)]",
  "motion-reduce:transition-none",
);

const fieldFocus = cn(
  "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-[var(--primitive-ring)]",
  "has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-[var(--background)]",
);

const fieldError = cn(
  "[--surface-rim:var(--primitive-destructive-border)]",
  "has-[input:focus-visible]:ring-2 has-[input:focus-visible]:ring-[color-mix(in_srgb,var(--primitive-destructive)_45%,transparent)]",
  "has-[input:focus-visible]:ring-offset-2 has-[input:focus-visible]:ring-offset-[var(--background)]",
);

const buttonClass = cn(
  "relative grid shrink-0 place-items-center overflow-hidden select-none touch-manipulation",
  // Carved: face, rim, catchlight and press recess come from data-surface="control".
  "rounded-[calc(var(--primitive-radius-control)-3px)]",
  "text-[var(--muted-foreground)]",
  "transition-[color,background-color,box-shadow,opacity,translate] duration-[var(--primitive-motion-moderate)] ease-[var(--primitive-ease)]",
  "hover:text-[var(--foreground)]",
  "active:translate-y-px active:[transition-duration:var(--primitive-motion-fast)]",
  "motion-reduce:transition-none motion-reduce:active:translate-y-0",
  "outline-none focus-visible:ring-2 focus-visible:ring-[var(--primitive-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]",
  "disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-[var(--muted-foreground)]",
);

const removeClass = cn(
  buttonClass,
  "hover:text-[var(--primitive-destructive)] focus-visible:text-[var(--primitive-destructive)]",
);

// Cart icon swap: CSS transitions, so a fast toggle retargets mid-way.
const swapIconClass = cn(
  "grid place-items-center",
  "transition-[opacity,scale,rotate] duration-[var(--primitive-motion-moderate)] ease-[var(--primitive-ease)]",
  "motion-reduce:transition-none",
);
const swapIconIn = "opacity-100 scale-100 rotate-0";
const swapIconOut = "opacity-0 scale-[0.6]";
const swapIconOutRotated = "opacity-0 scale-[0.6] -rotate-[24deg]";

function formatValue(
  value: number | null,
  locale: Intl.LocalesArgument | undefined,
  format: Intl.NumberFormatOptions | undefined,
) {
  if (value == null || Number.isNaN(value)) return "";
  try {
    return new Intl.NumberFormat(locale, format).format(value);
  } catch {
    return String(value);
  }
}

const ROLL_STYLES = `
.wensity-number-input-num{display:inline-flex;height:1.15em;margin-block:calc((1lh - 1.15em)/2);vertical-align:top;font-variant-numeric:tabular-nums}
.wensity-number-input-cell{display:block;height:1.15em;line-height:1.15em;white-space:pre}
.wensity-number-input-slot{display:block;overflow-x:clip;overflow-y:visible}
.wensity-number-input-enter{animation:wensity-number-input-enter 320ms cubic-bezier(.22,1,.36,1) both}
.wensity-number-input-leave{max-width:0;opacity:0;animation:wensity-number-input-leave 320ms cubic-bezier(.22,1,.36,1) both}
@keyframes wensity-number-input-enter{from{max-width:0;opacity:0}to{max-width:1em;opacity:1}}
@keyframes wensity-number-input-leave{from{max-width:1em;opacity:1}to{max-width:0;opacity:0}}
.wensity-number-input-window{position:relative;display:block;height:1.45em;margin-block:-.15em;padding-top:.15em;overflow:clip;-webkit-mask-image:linear-gradient(to bottom,transparent,#000 .15em,#000 calc(100% - .15em),transparent);mask-image:linear-gradient(to bottom,transparent,#000 .15em,#000 calc(100% - .15em),transparent)}
.wensity-number-input-wheel-cell{position:absolute;left:0;top:.15em;width:100%;text-align:center;will-change:transform}
@media (prefers-reduced-motion:reduce){.wensity-number-input-enter,.wensity-number-input-leave{animation:none}}
`;

/* ────────────────────────────────────────────────────────────────────────── */
/*  Rolling number                                                            */
/* ────────────────────────────────────────────────────────────────────────── */

const ROLL_DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
/** Distance between two digits on a wheel, in em. The CSS uses the same value. */
const ROLL_LINE = 1.15;
/** How long a column that left stays mounted. The CSS uses the same value. */
const ROLL_EXIT_MS = 320;

const useRollLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

interface RollColumn {
  key: string;
  char: string;
  digit: boolean;
  /** Left to right position. Digits count from the last digit, so 9 to 10 adds a column on the left. */
  order: number;
  entering: boolean;
  leaving: boolean;
}

function isRollDigit(char: string) {
  return char >= "0" && char <= "9";
}

/** The signed distance to a digit going the short way round the wheel. */
function rollShortWay(n: number) {
  const m = ((n % 10) + 10) % 10;
  return m > 5 ? m - 10 : m;
}

function rollReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function parseRollColumns(text: string): RollColumn[] {
  const chars = Array.from(text);
  const first = chars.findIndex(isRollDigit);
  let last = -1;
  chars.forEach((char, i) => {
    if (isRollDigit(char)) last = i;
  });
  const seen = new Map<string, number>();
  return chars.map((char, i) => {
    const base = { char, entering: false, leaving: false };
    // A symbol before or after the digits keeps its identity, so "$" slides
    // along as digits come and go instead of fading out and back in.
    if (first < 0 || i < first || i > last) {
      const zone = first < 0 || i < first ? "p" : "x";
      const n = seen.get(zone + char) ?? 0;
      seen.set(zone + char, n + 1);
      return {
        ...base,
        key: `${zone}${char}${n}`,
        digit: false,
        order: zone === "p" ? -1000 + i : 1000 + i,
      };
    }
    const place = last - i;
    return isRollDigit(char)
      ? { ...base, key: `d${place}`, digit: true, order: -place }
      : { ...base, key: `m${place}${char}`, digit: false, order: -place };
  });
}

/** The characters on screen, including the ones on their way out. */
function useRollColumns(text: string): RollColumn[] {
  const [prev, setPrev] = React.useState(text);
  const [cols, setCols] = React.useState(() => parseRollColumns(text));

  if (prev !== text) {
    setPrev(text);
    const next = parseRollColumns(text);
    const nextKeys = new Set(next.map((c) => c.key));
    const live = new Set(cols.filter((c) => !c.leaving).map((c) => c.key));
    setCols(
      [
        ...next.map((c) => ({ ...c, entering: !live.has(c.key) })),
        ...cols
          .filter((c) => !nextKeys.has(c.key))
          .map((c) => ({ ...c, entering: false, leaving: true })),
      ].sort((a, b) => a.order - b.order || Number(a.leaving) - Number(b.leaving))
    );
  }

  React.useEffect(() => {
    if (!cols.some((c) => c.leaving)) return;
    const timer = window.setTimeout(
      () => setCols((list) => list.filter((c) => !c.leaving)),
      ROLL_EXIT_MS
    );
    return () => window.clearTimeout(timer);
  }, [cols]);

  return cols;
}

/**
 * One digit as a wheel. It turns the short way (9 to 1 is two steps forward,
 * never eight back) on a critically damped spring, so it cannot overshoot and
 * a new target mid-turn bends the motion instead of restarting it.
 */
function RollingDigit({ digit }: { digit: number }) {
  const [initial] = React.useState(digit);
  const cells = React.useRef<(HTMLSpanElement | null)[]>([]);
  const wheel = React.useRef({ pos: initial, vel: 0, target: initial, frame: 0, last: 0 });

  useRollLayoutEffect(() => {
    const m = wheel.current;
    const paint = () => {
      cells.current.forEach((cell, d) => {
        if (!cell) return;
        const off = rollShortWay(d - m.pos);
        const near = Math.abs(off) < 1.3;
        cell.style.visibility = near ? "visible" : "hidden";
        if (near) cell.style.transform = `translateY(${(off * ROLL_LINE).toFixed(4)}em)`;
      });
    };
    m.target += rollShortWay(digit - m.target);
    if (rollReducedMotion()) {
      m.pos = m.target;
      m.vel = 0;
      paint();
      return;
    }
    if (m.frame || m.pos === m.target) return;
    const stiffness = 230;
    const damping = 2 * Math.sqrt(stiffness);
    m.last = performance.now();
    const step = (now: number) => {
      // Small fixed steps keep the spring stable after a dropped frame.
      let dt = Math.min(0.05, (now - m.last) / 1000);
      m.last = now;
      while (dt > 0) {
        const h = Math.min(dt, 0.004);
        m.vel += (stiffness * (m.target - m.pos) - damping * m.vel) * h;
        m.pos += m.vel * h;
        dt -= h;
      }
      if (Math.abs(m.target - m.pos) < 0.002 && Math.abs(m.vel) < 0.02) {
        m.pos = m.target;
        m.vel = 0;
        m.frame = 0;
        paint();
        return;
      }
      paint();
      m.frame = requestAnimationFrame(step);
    };
    m.frame = requestAnimationFrame(step);
  }, [digit]);

  React.useEffect(() => {
    const m = wheel.current;
    return () => {
      cancelAnimationFrame(m.frame);
      m.frame = 0;
    };
  }, []);

  return (
    <span className="wensity-number-input-window">
      {/* Holds the width. Digits are tabular, so any one of them will do. */}
      <span className="wensity-number-input-cell" style={{ visibility: "hidden" }}>
        0
      </span>
      {ROLL_DIGITS.map((d, i) => {
        const off = rollShortWay(i - initial);
        return (
          <span
            key={d}
            ref={(el) => {
              cells.current[i] = el;
            }}
            className="wensity-number-input-cell wensity-number-input-wheel-cell"
            // Set here too, so the server HTML and the first paint are already right.
            style={{
              transform: `translateY(${(off * ROLL_LINE).toFixed(4)}em)`,
              visibility: Math.abs(off) < 1.3 ? "visible" : "hidden",
            }}
          >
            {d}
          </span>
        );
      })}
    </span>
  );
}

/**
 * A number whose digits roll to their new value. Digits are keyed by place
 * from the last one, and symbols around them keep their identity, so a column
 * that arrives or leaves makes its neighbours slide instead of pop.
 */
function RollingNumber({ text, className }: { text: string; className?: string }) {
  const cols = useRollColumns(text);
  return (
    <span aria-hidden className={className ? `wensity-number-input-num ${className}` : "wensity-number-input-num"}>
      {cols.map((col) => (
        <span
          key={col.key}
          className={
            "wensity-number-input-slot" +
            (col.entering ? " wensity-number-input-enter" : "") +
            (col.leaving ? " wensity-number-input-leave" : "")
          }
        >
          {col.digit ? (
            <RollingDigit digit={Number(col.char)} />
          ) : (
            <span className="wensity-number-input-cell">{col.char}</span>
          )}
        </span>
      ))}
    </span>
  );
}

/* ─── <NumberInput> ────────────────────────────────────────── */

export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  (
    {
      value: valueProp,
      defaultValue,
      onValueChange,
      onValueCommitted,
      min: minProp,
      max,
      step = 1,
      largeStep,
      smallStep,
      format,
      locale,
      variant = "default",
      onRemove,
      layout = "split",
      size = "md",
      rolling = true,
      wheelStep = true,
      label,
      hint,
      error,
      placeholder,
      disabled,
      readOnly,
      required,
      name,
      id,
      fullWidth = false,
      incrementLabel = "Increase",
      decrementLabel = "Decrease",
      removeLabel = "Remove",
      "aria-label": ariaLabel,
      className,
      inputClassName,
    },
    ref,
  ) => {
    const reactId = React.useId();
    const inputId = id ?? `wensity-number-${reactId}`;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

    // A cart line never goes below one unless told otherwise.
    const min = minProp ?? (variant === "cart" ? 1 : undefined);

    const isControlled = valueProp !== undefined;
    const [inner, setInner] = React.useState<number | null>(defaultValue ?? null);
    const current = isControlled ? (valueProp ?? null) : inner;

    // While the user types, show the real input text. Stepping hands the
    // display back to the rolling digits.
    const [editing, setEditing] = React.useState(false);

    const handleChange = React.useCallback(
      (next: number | null, details: NumberField.Root.ChangeEventDetails) => {
        const reason = details.reason;
        setEditing(
          reason === "input-change" || reason === "input-clear" || reason === "input-paste",
        );
        if (!isControlled) setInner(next);
        onValueChange?.(next, reason);
      },
      [isControlled, onValueChange],
    );

    const formatted = formatValue(current, locale, format);
    const showRoll = rolling && !editing && formatted !== "";

    // Size the field to the widest value it can hold, so it never jumps.
    const widest = Math.max(
      3,
      // Without a max there is no widest value, so leave room to grow.
      formatted.length + (max == null ? 2 : 0),
      max != null && Number.isFinite(max) ? formatValue(max, locale, format).length : 0,
      min != null && Number.isFinite(min) ? formatValue(min, locale, format).length : 0,
      placeholder?.length ?? 0,
    );

    const atMin = current != null && min != null && current <= min;
    const showRemove = variant === "cart" && atMin && !disabled && !readOnly;
    const iconSize = ICON_SIZE[size];

    const minusButton = (
      <NumberField.Decrement
        data-surface="control"
        data-slot="number-input-decrement"
        aria-label={decrementLabel}
        aria-hidden={showRemove ? true : undefined}
        className={cn(
          buttonClass,
          BUTTON_SIZE[size],
          // Under the remove button its face stays solid, so the swap only
          // ever changes the icon, never dims the button.
          showRemove && "opacity-100!",
        )}
      >
        <span className={cn(swapIconClass, showRemove ? swapIconOut : swapIconIn)}>
          <IconMinus size={iconSize} stroke={2} aria-hidden="true" />
        </span>
      </NumberField.Decrement>
    );

    // Cart: both buttons stay mounted in one slot and the remove button fades
    // in on top at the minimum. A held minus stops at the minimum and never
    // deletes, because the release lands on a different element.
    const decrement =
      variant === "cart" ? (
        <span className="grid shrink-0 [&>*]:[grid-area:1/1]">
          {minusButton}
          <button
            type="button"
            data-surface="control"
            data-slot="number-input-remove"
            aria-label={removeLabel}
            aria-hidden={showRemove ? undefined : true}
            tabIndex={showRemove ? 0 : -1}
            onClick={showRemove ? onRemove : undefined}
            className={cn(
              removeClass,
              BUTTON_SIZE[size],
              "transition-[color,background-color,box-shadow,opacity,translate]",
              showRemove ? "opacity-100" : "pointer-events-none opacity-0",
            )}
          >
            <span className={cn(swapIconClass, showRemove ? swapIconIn : swapIconOutRotated)}>
              <IconTrash size={iconSize} stroke={1.75} aria-hidden="true" />
            </span>
          </button>
        </span>
      ) : (
        minusButton
      );

    const increment = (
      <NumberField.Increment
        data-surface="control"
        data-slot="number-input-increment"
        aria-label={incrementLabel}
        className={cn(buttonClass, BUTTON_SIZE[size])}
      >
        <IconPlus size={iconSize} stroke={2} aria-hidden="true" />
      </NumberField.Increment>
    );

    const trailing = layout === "trailing";

    return (
      <div
        data-wensity-primitive=""
        className={cn("flex flex-col gap-2", fullWidth ? "w-full" : "w-fit", className)}
      >
        {label ? (
          <label
            htmlFor={inputId}
            className="text-[13px] font-medium leading-none tracking-[-0.01em] text-[var(--foreground)]"
          >
            {label}
          </label>
        ) : null}

        <NumberField.Root
          id={inputId}
          value={current}
          onValueChange={handleChange}
          onValueCommitted={(next) => {
            setEditing(false);
            onValueCommitted?.(next);
          }}
          min={min}
          max={max}
          step={step}
          largeStep={largeStep}
          smallStep={smallStep}
          format={format}
          locale={locale}
          allowWheelScrub={wheelStep}
          disabled={disabled}
          readOnly={readOnly}
          required={required}
          name={name}
          className={fullWidth ? "w-full" : "w-fit"}
        >
          <NumberField.Group
            // A recessed track with the carved buttons raised inside it, like a
            // segmented control: one lit edge per layer, never two.
            data-surface="well"
            data-slot="number-input"
            data-variant={variant}
            className={cn(
              fieldClass,
              FIELD_HEIGHT[size],
              fullWidth && "flex w-full",
              !disabled && !readOnly && (error ? fieldError : fieldFocus),
              disabled && "cursor-not-allowed opacity-45",
              readOnly && "[--surface-face:var(--muted)]",
            )}
          >
            {trailing ? null : decrement}

            <div
              className={cn(
                "relative flex h-full min-w-0 items-center",
                fullWidth && "flex-1",
                TEXT_SIZE[size],
              )}
            >
              <NumberField.Input
                ref={ref}
                placeholder={placeholder}
                aria-label={label ? undefined : ariaLabel}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy}
                style={fullWidth ? undefined : { width: `calc(${widest}ch + 1rem)` }}
                className={cn(
                  "h-full min-w-0 border-0 bg-transparent px-2 font-medium tabular-nums outline-none",
                  trailing ? "text-left pl-2.5" : "text-center",
                  fullWidth && "w-full",
                  "text-[var(--foreground)] caret-[var(--foreground)]",
                  // 16px on touch screens: iOS zooms into any field set smaller.
                  "pointer-coarse:text-base",
                  "placeholder:font-normal placeholder:text-[var(--primitive-text-placeholder)]",
                  "selection:bg-[color-mix(in_srgb,var(--foreground)_18%,transparent)]",
                  "disabled:cursor-not-allowed read-only:text-[var(--muted-foreground)]",
                  showRoll && "text-transparent",
                  inputClassName,
                )}
              />
              {showRoll ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-0 flex items-center px-2 font-medium tabular-nums whitespace-nowrap",
                    trailing ? "justify-start pl-2.5" : "justify-center",
                    "pointer-coarse:text-base",
                    readOnly ? "text-[var(--muted-foreground)]" : "text-[var(--foreground)]",
                  )}
                >
                  <style>{ROLL_STYLES}</style>
                  <RollingNumber text={formatted} />
                </span>
              ) : null}
            </div>

            {trailing ? (
              <>
                {decrement}
                {increment}
              </>
            ) : (
              increment
            )}
          </NumberField.Group>
        </NumberField.Root>

        {error ? (
          <p id={errorId} className="text-[12px] leading-[1.45] text-[var(--primitive-destructive)]">
            {error}
          </p>
        ) : hint ? (
          <p id={hintId} className="text-[12px] leading-[1.45] text-[var(--primitive-text-secondary)]">
            {hint}
          </p>
        ) : null}
      </div>
    );
  },
);

NumberInput.displayName = "NumberInput";
