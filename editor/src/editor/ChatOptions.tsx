import { Select } from '@/components/wensity/select';
import { post } from './api';
import type { Menu, Options } from './types';

const MODES = [
  { value: 'auto', label: 'Auto' },
  { value: 'acceptEdits', label: 'Accept edits' },
  { value: 'manual', label: 'Ask first' },
  { value: 'plan', label: 'Plan' },
];
const EFFORT: Record<string, string> = { default: 'Default effort', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

/** Which model answers, how hard it thinks and what it asks about: the choices a terminal has. */
export function ChatOptions({ options: o, menu }: { options: Options; menu: Menu | null }) {
  const set = (patch: Partial<Options>) => void post('agent/options', patch);
  const models = (menu?.models ?? []).map((m) => ({ value: m.id, label: m.name.replace(' (recommended)', '') }));
  // one typed with /model may not be on the list
  if (!models.some((m) => m.value === o.model)) models.unshift({ value: o.model, label: o.model === 'default' ? 'Default' : o.model });
  const efforts = menu?.models.find((m) => m.id === o.model)?.efforts ?? ['low', 'medium', 'high', 'xhigh', 'max'];
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      <Select aria-label="Mode" variant="pill" selectSize="sm" fullWidth={false} options={MODES} value={o.mode} onValueChange={(mode) => set({ mode })} />
      <Select aria-label="Model" variant="pill" selectSize="sm" fullWidth={false} options={models} value={o.model} onValueChange={(model) => set({ model })} />
      {efforts.length > 0 && <Select aria-label="Effort" variant="pill" selectSize="sm" fullWidth={false} options={['default', ...efforts].map((e) => ({ value: e, label: EFFORT[e] ?? e }))} value={o.effort} onValueChange={(effort) => set({ effort })} />}
    </div>
  );
}
