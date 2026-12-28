import { IconBrandChrome } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { post } from './api';
import type { Menu, Options } from './types';

const MODES = [
  { value: 'auto', label: 'Auto' },
  { value: 'acceptEdits', label: 'Accept', description: 'every edit' },
  { value: 'manual', label: 'Ask first' },
  { value: 'plan', label: 'Plan' },
];
/** The mode after this one, as Shift+Tab goes through them in a terminal. */
export const nextMode = (mode: string) => MODES[(MODES.findIndex((m) => m.value === mode) + 1) % MODES.length].value;
const EFFORT: Record<string, string> = { default: 'Effort', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

// one quiet row in the narrowest chat: long names are cut, and the arrows go before the words do
const QUIET = { variant: 'filled', selectSize: 'sm', fullWidth: false, containerClassName: 'min-w-0', triggerClassName: 'max-w-full gap-1 px-1.5 @max-2xs:[&_svg]:hidden' } as const;

/** Which model answers, how hard it thinks and what it asks about: the choices a terminal has. */
export function ChatOptions({ options: o, menu }: { options: Options; menu: Menu | null }) {
  const set = (patch: Partial<Options>) => void post('agent/options', patch);
  const models = (menu?.models ?? []).map((m) => ({ value: m.id, label: m.name.replace(' (recommended)', '') }));
  // one typed with /model may not be on the list
  if (!models.some((m) => m.value === o.model)) models.unshift({ value: o.model, label: o.model === 'default' ? 'Default' : o.model });
  const efforts = menu?.models.find((m) => m.id === o.model)?.efforts ?? ['low', 'medium', 'high', 'xhigh', 'max'];
  return (
    <>
      <Select aria-label="Mode" {...QUIET} options={MODES} value={o.mode} onValueChange={(mode) => set({ mode })} />
      <Select aria-label="Model" {...QUIET} options={models} value={o.model} onValueChange={(model) => set({ model })} />
      {efforts.length > 0 && <Select aria-label="Effort" {...QUIET} options={['default', ...efforts].map((e) => ({ value: e, label: EFFORT[e] ?? e, description: e === 'default' ? 'as the model likes' : undefined }))} value={o.effort} onValueChange={(effort) => set({ effort })} />}
      {o.chrome && (
        <Button
          size="sm"
          variant={o.chrome === 'on' ? 'secondary' : 'ghost'}
          className="w-8 shrink-0 px-0"
          aria-label="Use my Chrome"
          aria-pressed={o.chrome === 'on'}
          title={o.chrome === 'on' ? 'The agent can use your Chrome, where you are signed in' : 'Let the agent use your Chrome'}
          onClick={() => set({ chrome: o.chrome === 'on' ? 'off' : 'on' })}
        >
          <IconBrandChrome className={o.chrome === 'on' ? 'text-primary' : ''} />
        </Button>
      )}
    </>
  );
}
