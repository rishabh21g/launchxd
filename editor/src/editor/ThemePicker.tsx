import type { Theme } from './types';

/** The theme a look has now, or null once a value of it was changed. */
export const themeOf = (themes: Theme[], valueOf: (path: string) => unknown) => themes.find((t) => Object.entries(t.values).every(([path, v]) => valueOf(path) === v))?.id ?? null;

/** A brand's ready looks, each as a small picture of a title with a caption under it. */
export function ThemePicker({ themes, value, disabled = false, onPick }: { themes: Theme[]; value: string | null; disabled?: boolean; onPick?: (theme: Theme) => void }) {
  // without a use for a press they are only to be seen
  return (
    <div role="group" aria-label="Themes" className={`grid grid-cols-2 gap-2 ${onPick ? '' : 'sm:grid-cols-4'}`}>
      {themes.map((t) => {
        const v = t.values;
        const css = (path: string) => String(v[path] ?? v['captions.color']);
        return (
          <button
            key={t.id}
            type="button"
            disabled={disabled}
            aria-pressed={value === t.id}
            onClick={() => onPick?.(t)}
            className={`overflow-hidden rounded-md border text-left outline-none focus-visible:ring-2 focus-visible:ring-ring ${onPick ? 'disabled:opacity-50' : ''} ${value === t.id ? 'border-primary ring-1 ring-primary' : ''}`}
          >
            <span aria-hidden className="flex h-16 flex-col items-center justify-center gap-1 bg-neutral-800" style={{ filter: `brightness(${v['grade.brightness']}) contrast(${v['grade.contrast']})` }}>
              <span className="text-lg leading-none tracking-tight" style={{ color: css('titles.color'), fontWeight: Number(v['titles.weight']) }}>
                Title
              </span>
              <span className="text-xs leading-none" style={{ color: css('captions.color'), fontWeight: Number(v['captions.weight']) }}>
                your <span style={{ color: css('captions.highlight') }}>words</span>
              </span>
            </span>
            <span className="flex items-center gap-1.5 border-t px-2 py-1.5 text-xs">
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              {['colors.brand', 'colors.accent'].map((c) => (
                <span key={c} aria-hidden className="size-2.5 rounded-full border" style={{ backgroundColor: css(c) }} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
