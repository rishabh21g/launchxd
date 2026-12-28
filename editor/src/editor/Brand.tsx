import { IconBulb, IconPalette, IconPhoto, IconPlus, IconUsers, IconUsersGroup } from '@tabler/icons-react';
import { useState } from 'react';
import { Alert } from '@/components/wensity/alert';
import { Button } from '@/components/wensity/button';
import { Select } from '@/components/wensity/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import { post } from './api';
import { Audience } from './Audience';
import { BrandKit } from './BrandKit';
import { Competitors } from './Competitors';
import { Ideas } from './Ideas';
import { Posts } from './Posts';
import { Research } from './Research';
import type { Draft, Idea, StartServer } from './types';

/** The person's brands: how each looks, whom it competes with, and what it could post next. */
export function BrandTab({ server, onMake }: { server: StartServer; onMake: (draft: Omit<Draft, 'n'>) => void }) {
  const { brands, active, watch, research, posts, pro, problem } = server.brands;
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState('kit');
  /** the idea the next post starts from, and whose it is */
  const [idea, setIdea] = useState<{ brand: string; idea: Idea } | null>(null);
  const brand = adding ? null : (brands.find((b) => b.id === active) ?? null);

  if (problem) return <Alert role="alert" variant="error" title="Your brands could not be read" description={problem} />;
  return (
    <section data-surface="glass" aria-label="Your brand" className="rounded-2xl border">
      <Tabs variant="segmented" size="sm" value={brand ? view : 'kit'} onValueChange={setView}>
        <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3">
          {brands.length > 0 && !adding && <Select aria-label="Brand in use" selectSize="sm" fullWidth={false} options={brands.map((b) => ({ value: b.id, label: b.name }))} value={active} onValueChange={(id) => post('brand/use', { id })} />}
          {brands.length > 0 && !adding && (
            <Button size="sm" variant="ghost" onClick={() => setAdding(true)}>
              <IconPlus /> New brand
            </Button>
          )}
          {!brand && <h2 className="flex h-8 items-center text-sm font-medium">New brand</h2>}
          {brand && (
            <TabsList aria-label="Parts of the brand" className="ml-auto">
              <TabsTrigger value="kit">
                <IconPalette /> Kit
              </TabsTrigger>
              <TabsTrigger value="audience">
                <IconUsersGroup /> Audience
              </TabsTrigger>
              <TabsTrigger value="competitors">
                <IconUsers /> Competitors
              </TabsTrigger>
              <TabsTrigger value="ideas">
                <IconBulb /> Ideas
              </TabsTrigger>
              <TabsTrigger value="posts">
                <IconPhoto /> Posts
              </TabsTrigger>
            </TabsList>
          )}
        </div>
        {brand && <Research key={brand.id} brand={brand} research={research} canResearch={!server.problem} />}
        {/* a brand has a form of its own: nothing typed for one ends up in another */}
        <TabsContent value="kit" keepMounted tabIndex={-1} className="m-0">
          <BrandKit key={brand?.id ?? 'new'} brand={brand} canResearch={!server.problem && !research?.busy} onSaved={() => setAdding(false)} onCancel={adding ? () => setAdding(false) : undefined} />
        </TabsContent>
        {brand && (
          <>
            <TabsContent value="audience" tabIndex={-1} className="m-0">
              <Audience key={brand.id} brand={brand} />
            </TabsContent>
            <TabsContent value="competitors" tabIndex={-1} className="m-0">
              <Competitors key={brand.id} brand={brand} watch={watch} research={research} />
            </TabsContent>
            <TabsContent value="ideas" tabIndex={-1} className="m-0">
              <Ideas brand={brand} watch={watch} pro={pro} onCompetitors={() => setView('competitors')} onMake={onMake} onPost={(i) => {
                setIdea({ brand: brand.id, idea: i });
                setView('posts');
              }} />
            </TabsContent>
            <TabsContent value="posts" tabIndex={-1} className="m-0">
              {posts && <Posts key={brand.id} brand={brand} posts={posts} canMake={!server.problem && server.skills} idea={idea?.brand === brand.id ? idea.idea : null} onIdea={(i) => setIdea(i && { brand: brand.id, idea: i })} />}
            </TabsContent>
          </>
        )}
      </Tabs>
    </section>
  );
}
