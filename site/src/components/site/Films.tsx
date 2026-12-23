import { IconArrowUpRight, IconBrandX } from '@tabler/icons-react';
import { clipOf, FILMS, type Film } from '@/lib/content';
import { cn } from '@/lib/utils';
import { Clip } from './Clip';
import { Section } from './Section';

function Tile({ film, large }: { film: Film; large?: boolean }) {
  const onX = film.href.includes('x.com');
  return (
    <li className={cn('bg-background', large && 'col-span-2')}>
      <a href={film.href} className="group block outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset" aria-label={`${film.name}, ${film.seconds} seconds. ${onX ? 'Watch on X' : 'Watch the film'}`}>
        <div className="aspect-video overflow-hidden"><Clip {...clipOf(film)} label={film.name} /></div>
        <div className="flex items-baseline gap-2 p-3 sm:p-4">
          <span className="font-medium">{film.name}</span>
          {film.note && <span className="truncate text-sm text-muted-foreground max-sm:hidden">{film.note}</span>}
          <span className="label-mono ml-auto flex shrink-0 items-center gap-2 text-muted-foreground group-hover:text-foreground [&_svg]:size-4">{film.seconds} s {onX ? <IconBrandX aria-hidden /> : <IconArrowUpRight aria-hidden />}</span>
        </div>
      </a>
    </li>
  );
}

export function Films() {
  return (
    <Section id="films" ground="dark" label="Films" title="Made with LaunchXd" text="Every one is a real film. Open it to watch the whole thing with sound.">
      <ul className="grid grid-cols-2 gap-px border bg-border lg:grid-cols-4">
        {FILMS.map((f, i) => <Tile key={f.slug} film={f} large={i < 2} />)}
      </ul>
    </Section>
  );
}
