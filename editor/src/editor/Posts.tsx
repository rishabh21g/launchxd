import { IconBrandLinkedin, IconBrandX, IconBulb, IconCheck, IconPalette, IconPhoto, IconPlayerStopFilled, IconRefresh, IconSparkles, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Alert } from '@/components/wensity/alert';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { EmptyState } from '@/components/wensity/empty-state';
import { Select } from '@/components/wensity/select';
import { Textarea } from '@/components/wensity/text-area';
import { TextShimmer } from '@/components/wensity/text-shimmer';
import { post } from './api';
import { PostView } from './PostView';
import type { Brand, Idea, Post, Posts as Made } from './types';

/** What can be made, as cli/editor/posts.mjs knows it. */
const FORMATS = [
  { value: 'carousel', label: 'LinkedIn carousel' },
  { value: 'linkedin', label: 'LinkedIn image' },
  { value: 'x', label: 'X image' },
  { value: 'set', label: 'X, up to 4 images' },
];
const DOING = { styles: 'Designing three styles', make: 'Making your post', change: 'Changing your post' };
export const pictureUrl = (brand: string, id: string, name: string, at: number) => `/api/posts/file?${new URLSearchParams({ brand, post: id, name, at: String(at) })}`;
export const PLACES = { linkedin: { label: 'LinkedIn', icon: IconBrandLinkedin }, x: { label: 'X', icon: IconBrandX } };

/** The styles to choose from: every post after this follows the one that is picked. */
function StylePicker({ brand, posts, onPicked, onCancel }: { brand: Brand; posts: Made; onPicked: () => void; onCancel?: () => void }) {
  const [doing, setDoing] = useState<string | null>(null);
  const pick = async (style: string) => {
    setDoing(style);
    if (await post('posts/pick', { brand: brand.id, style })) onPicked();
    setDoing(null);
  };
  return (
    <section aria-label="Post styles" className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex-1 text-sm font-medium">Choose your post style</h3>
        <Button size="sm" variant="ghost" disabled={posts.busy} onClick={() => post('posts/styles', { brand: brand.id })}>
          <IconRefresh /> Show others
        </Button>
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <ul className="grid gap-4 sm:grid-cols-3">
        {posts.styles.map((s) => (
          <li key={s.id} className="flex min-w-0 flex-col gap-3">
            <img src={pictureUrl(brand.id, 'styles', s.file, s.at)} alt={`A first post in the style ${s.name}`} className="aspect-[4/5] w-full rounded-lg border bg-muted object-contain" />
            <div className="flex-1">
              <h4 className="text-sm font-medium">{s.name}</h4>
              <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{s.about}</p>
            </div>
            <Button size="sm" variant="secondary" loading={doing === s.id} disabled={posts.busy || doing !== null} onClick={() => pick(s.id)}>
              {doing !== s.id && <IconCheck />} {s.id === posts.style ? 'Keep this style' : 'Use this style'}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const PostCard = ({ brand, item, onOpen }: { brand: Brand; item: Post; onOpen: () => void }) => {
  const Place = PLACES[item.place].icon;
  return (
    <li className="min-w-0">
      <button type="button" onClick={onOpen} className="flex w-full flex-col gap-2 rounded-lg border p-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
        <img src={pictureUrl(brand.id, item.id, item.slides[0], item.at)} alt="" className="aspect-square w-full rounded-md bg-muted object-contain" />
        <span className="flex w-full items-start gap-2 text-xs">
          <Place className="mt-px size-3.5 shrink-0 text-muted-foreground" aria-label={PLACES[item.place].label} />
          <span className="min-w-0 flex-1">{item.about}</span>
          {item.slides.length > 1 && <Badge size="sm" variant="neutral">{item.slides.length}</Badge>}
        </span>
      </button>
    </li>
  );
};

/** Posts for X and LinkedIn in the brand's own style: the style first, then as many as they like. Nothing is posted from here. */
export function Posts({ brand, posts, canMake, idea, onIdea }: { brand: Brand; posts: Made; /** the agent can work now */ canMake: boolean; /** the post starts from this idea */ idea: Idea | null; onIdea: (idea: Idea | null) => void }) {
  const [about, setAbout] = useState('');
  const [format, setFormat] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const wanted = format ?? (idea?.place === 'X' ? 'x' : 'carousel');
  const shown = posts.items.find((i) => i.id === open) ?? null;
  const ask = async (path: string, body: object) => {
    setAsking(true);
    const done = await post(path, { brand: brand.id, ...body });
    setAsking(false);
    return Boolean(done);
  };
  const make = async () => {
    if (!(await ask('posts/make', { about, format: wanted, idea: idea?.id ?? null }))) return;
    setAbout('');
    onIdea(null);
  };
  const running = posts.running;

  return (
    <div className="grid gap-5 p-5">
      {running && (
        <div role="status" className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{DOING[running.kind]}</p>
            <TextShimmer text={running.activity} className="block truncate text-xs" />
          </div>
          <Button size="sm" variant="secondary" onClick={() => post('posts/stop')}>
            <IconPlayerStopFilled /> Stop
          </Button>
        </div>
      )}
      {!running && posts.unfinished && (
        <Alert
          variant={posts.problem ? 'error' : 'info'}
          title={posts.problem ? 'That did not work' : 'Stopped before it was finished'}
          description={posts.problem}
          action={
            <Button size="sm" variant="secondary" loading={asking} disabled={!canMake || posts.busy} onClick={() => ask('posts/again', {})}>
              {!asking && <IconRefresh />} {posts.problem ? 'Try again' : 'Continue'}
            </Button>
          }
        />
      )}
      {!posts.styles.length ? (
        !running && (
          <EmptyState
            icon={<IconPhoto className="size-8 text-muted-foreground" aria-hidden />}
            title="Posts that look like you made them"
            description="First, three styles made from your brand. Pick one, and every post follows it."
            action={
              <Button size="sm" loading={asking} disabled={!canMake || posts.busy} onClick={() => ask('posts/styles', {})}>
                {!asking && <IconSparkles />} Design 3 styles
              </Button>
            }
          />
        )
      ) : !posts.style || choosing ? (
        <StylePicker brand={brand} posts={posts} onPicked={() => setChoosing(false)} onCancel={posts.style ? () => setChoosing(false) : undefined} />
      ) : (
        <section aria-label="New post" className="grid gap-3">
          {idea && (
            <p className="flex items-center gap-2 text-sm">
              <IconBulb className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 truncate">{idea.title}</span>
              <Button size="sm" variant="ghost" className="w-8 px-0" aria-label="Without this idea" title="Without this idea" onClick={() => onIdea(null)}>
                <IconX />
              </Button>
            </p>
          )}
          <Textarea aria-label="What is the post about?" placeholder={idea ? 'Anything to add? (optional)' : 'What is the post about?'} autoResize resize="none" minRows={2} maxRows={8} maxLength={4000} value={about} onChange={(e) => setAbout(e.target.value)} />
          <div className="flex flex-wrap items-center gap-2">
            <Select aria-label="Format" selectSize="sm" fullWidth={false} options={FORMATS} value={wanted} onValueChange={setFormat} />
            <Button size="sm" variant="ghost" disabled={posts.busy} onClick={() => setChoosing(true)}>
              <IconPalette /> Change style
            </Button>
            <Button size="sm" className="ml-auto" loading={asking} disabled={!canMake || posts.busy || !(about.trim() || idea)} onClick={make}>
              {!asking && <IconSparkles />} Make post
            </Button>
          </div>
        </section>
      )}
      {posts.items.length > 0 && (
        <ul aria-label="Your posts" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {posts.items.map((i) => (
            <PostCard key={i.id} brand={brand} item={i} onOpen={() => setOpen(i.id)} />
          ))}
        </ul>
      )}
      {shown && <PostView key={shown.id} brand={brand} item={shown} posts={posts} canMake={canMake} onClose={() => setOpen(null)} />}
    </div>
  );
}
