import { IconBookmark, IconBookmarkFilled, IconBulb, IconChevronDown, IconCopy, IconMovie, IconPhoto, IconRefresh, IconUsers, IconWorld, IconX } from '@tabler/icons-react';
import { toast } from 'sonner';
import { Alert } from '@/components/wensity/alert';
import { Badge } from '@/components/wensity/badge';
import { Button } from '@/components/wensity/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/wensity/collapsible';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/wensity/dropdown-menu';
import { EmptyState } from '@/components/wensity/empty-state';
import { post } from './api';
import { CHANNELS } from './Competitors';
import { IconAction } from './IconAction';
import type { Brand, Draft, Idea, Watch } from './types';

const when = (t: string) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function IdeaCard({ idea, onMake, onPost }: { idea: Idea; onMake: () => void; onPost: () => void }) {
  const saved = idea.status === 'saved';
  const film = <DropdownMenuItem key="film" onClick={onMake}><IconMovie className="size-4" aria-hidden /> Film</DropdownMenuItem>;
  const still = <DropdownMenuItem key="post" onClick={onPost}><IconPhoto className="size-4" aria-hidden /> Post</DropdownMenuItem>;
  return (
    <li data-surface="panel" className="flex min-w-0 flex-col rounded-lg border p-4">
      <div className="flex items-start gap-3">
        <h3 className="min-w-0 flex-1 text-sm font-medium text-pretty">{idea.title}</h3>
        {idea.place && (
          <Badge size="sm" variant="neutral">
            {idea.place}
          </Badge>
        )}
      </div>
      {idea.format && <p className="mt-0.5 text-xs text-muted-foreground">{idea.format}</p>}
      <p className="mt-1.5 text-sm leading-6 text-muted-foreground select-text">{idea.why}</p>
      {idea.hook && (
        <p className="mt-3 border-l-2 border-primary pl-3 text-sm leading-6 select-text">
          <span className="sr-only">Opens with: </span>
          {idea.hook}
        </p>
      )}
      {idea.caption && (
        <Collapsible className="mt-3">
          <CollapsibleTrigger>
            <span className="text-xs">Text to post with it</span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="flex items-start gap-1 pt-2">
              <p className="min-w-0 flex-1 text-sm leading-6 whitespace-pre-line text-muted-foreground select-text">{idea.caption}</p>
              <IconAction label="Copy the text" onClick={() => navigator.clipboard.writeText(idea.caption!).then(() => toast.success('Copied.'), () => toast.error('It could not be copied.'))}><IconCopy /></IconAction>
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      {idea.because.length > 0 && (
        <ul aria-label="What is behind it" className="mt-3 flex flex-col gap-1 text-xs">
          {idea.because.map((b, i) => {
            const At = CHANNELS.find((c) => c.id === b.channel)?.icon ?? IconWorld;
            return (
              <li key={i} className="min-w-0">
                <a href={b.url} target="_blank" rel="noreferrer" title={b.title} className="flex items-center gap-1.5 text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                  <At className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">
                    {b.by}: {b.title}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-auto flex items-center gap-1 pt-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm">
              Make this <IconChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">{idea.place === 'LinkedIn' || idea.place === 'X' ? [still, film] : [film, still]}</DropdownMenuContent>
        </DropdownMenu>
        <Button size="sm" variant="ghost" aria-pressed={saved} onClick={() => post(saved ? 'idea/unsave' : 'idea/save', { id: idea.id })}>
          {saved ? <IconBookmarkFilled /> : <IconBookmark />} {saved ? 'Saved' : 'Save'}
        </Button>
        <Button size="sm" variant="ghost" className="ml-auto w-8 px-0" aria-label={`Dismiss ${idea.title}`} title="Dismiss" onClick={() => post('idea/dismiss', { id: idea.id })}>
          <IconX />
        </Button>
      </div>
    </li>
  );
}

/** What the brand could post next, each idea with the posts it answers. */
export function Ideas({ brand, watch, pro, onCompetitors, onMake, onPost }: { brand: Brand; watch: Watch | null; pro: boolean; onCompetitors: () => void; onMake: (draft: Omit<Draft, 'n'>) => void; onPost: (idea: Idea) => void }) {
  const ideas = [...(watch?.ideas ?? [])].sort((a, b) => Number(b.status === 'saved') - Number(a.status === 'saved'));
  if (!brand.competitors.length && !ideas.length)
    return (
      <EmptyState
        icon={<IconBulb className="size-8 text-muted-foreground" aria-hidden />}
        title="No ideas yet"
        description="Research your brand, or add a competitor and see what they post."
        action={
          <Button size="sm" onClick={onCompetitors}>
            <IconUsers /> Add a competitor
          </Button>
        }
      />
    );
  return (
    <div className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="min-w-0 truncate text-xs text-muted-foreground">
          {watch?.running ?? (watch?.checkedAt ? `Last looked ${when(watch.checkedAt)}` : 'Not looked yet')}
        </p>
        <Badge size="sm" variant="neutral">
          Pro preview
        </Badge>
        <Button size="sm" variant="secondary" className="ml-auto" loading={Boolean(watch?.running)} disabled={!pro} onClick={() => post('watch/check')}>
          {!watch?.running && <IconRefresh />} Check now
        </Button>
      </div>
      {watch?.problem && <Alert variant="warning" title={watch.problem} />}
      {ideas.length > 0 ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {ideas.map((i) => (
            <IdeaCard key={i.id} idea={i} onPost={() => onPost(i)} onMake={() => onMake({ prompt: i.brief, shape: i.shape, brand: brand.id, video: i.because.find((b) => b.channel === 'youtube')?.url ?? null })} />
          ))}
        </ul>
      ) : (
        !watch?.running && <p className="py-6 text-center text-sm text-muted-foreground">Check now to see what your competitors posted and what you could answer.</p>
      )}
    </div>
  );
}
