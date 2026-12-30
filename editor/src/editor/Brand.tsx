import { Alert } from '@/components/wensity/alert';
import { Select } from '@/components/wensity/select';
import { post } from './api';
import { BrandKit } from './BrandKit';
import { Research } from './Research';
import type { StartServer } from './types';

/** The person's brand: how it looks and speaks. Those saved by an earlier version, which kept more than one, can still be picked. */
export function BrandTab({ server }: { server: StartServer }) {
  const { brands, active, research, problem } = server.brands;
  const brand = brands.find((b) => b.id === active) ?? null;

  if (problem) return <Alert role="alert" variant="error" title="Your brand could not be read" description={problem} />;
  return (
    <section data-surface="glass" aria-label="Your brand" className="rounded-2xl border">
      <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
        {brands.length > 1 ? (
          <Select aria-label="Brand in use" selectSize="sm" fullWidth={false} options={brands.map((b) => ({ value: b.id, label: b.name }))} value={active} onValueChange={(id) => post('brand/use', { id })} />
        ) : (
          <h2 className="flex h-8 items-center text-sm font-medium">{brand?.name ?? 'New brand'}</h2>
        )}
      </div>
      {brand && <Research key={brand.id} brand={brand} research={research} canResearch={!server.problem} />}
      {/* a brand has a form of its own: nothing typed for one ends up in another */}
      <BrandKit key={brand?.id ?? 'new'} brand={brand} canResearch={!server.problem && !research?.busy} />
    </section>
  );
}
