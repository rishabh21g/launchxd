import { IconBriefcase } from '@tabler/icons-react';
import { useState } from 'react';
import { Select } from '@/components/wensity/select';
import type { Brands } from './types';

const NONE = 'none';

/** The brand a new film is for: the one in use, until another is chosen here. Null is none. */
export function useBrandChoice({ brands, active }: Brands) {
  const [chosen, choose] = useState<string | null>(null);
  const there = chosen === NONE || brands.some((b) => b.id === chosen);
  const id = there ? chosen : active;
  return [id === NONE ? null : id, (v: string | null) => choose(v ?? NONE)] as const;
}

export const BrandSelect = ({ brands: { brands }, value, onChange }: { brands: Brands; value: string | null; onChange: (id: string | null) => void }) =>
  brands.length > 0 && (
    <Select
      label="Brand"
      leadingIcon={<IconBriefcase />}
      options={[{ value: NONE, label: 'No brand' }, ...brands.map((b) => ({ value: b.id, label: b.name }))]}
      value={value ?? NONE}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
    />
  );
