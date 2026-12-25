import type { Icon } from '@tabler/icons-react';
import { useState } from 'react';
import { Input } from '@/components/wensity/input';

export const isLink = (v: string) => !v.trim() || /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:]\S*)?$/i.test(v.trim());

/** A link typed by hand. Says when it is not one, once it was left. */
export function LinkField({ icon: At, label, hint, value, onChange }: { icon: Icon; label: string; hint: string; value: string; onChange: (v: string) => void }) {
  const [left, setLeft] = useState(false);
  return (
    <Input label={label} leftIcon={<At />} type="text" inputMode="url" autoComplete="off" spellCheck={false} placeholder={hint} value={value} clearable onClear={() => onChange('')} error={left && !isLink(value) ? 'This is not a link' : undefined} onBlur={() => setLeft(true)} onChange={(e) => onChange(e.target.value)} />
  );
}
