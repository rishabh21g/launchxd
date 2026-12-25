import { IconMovie } from '@tabler/icons-react';
import { useState } from 'react';
import { BlurFade } from '@/components/magicui/blur-fade';
import { Button } from '@/components/wensity/button';
import { Card, CardMedia } from '@/components/wensity/card';
import type { StartFilm } from './types';

const FIRST = 6;
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 864e5);
  return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const from = (what: 'picture' | 'video', f: StartFilm) => `/api/film/${what}?path=${encodeURIComponent(f.path)}&at=${Math.round(f.at)}`;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function FilmCard({ film, disabled, onOpen }: { film: StartFilm; disabled: boolean; onOpen: () => void }) {
  const [shown, setShown] = useState(film.video);
  const [playing, setPlaying] = useState(false);
  return (
    <button type="button" disabled={disabled} title={film.name} onClick={onOpen} onPointerEnter={(e) => e.pointerType === 'mouse' && shown && !still() && setPlaying(true)} onPointerLeave={() => setPlaying(false)} className="block w-full rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <Card data-surface="glass" interactive>
        <CardMedia hoverZoom>
          {shown ? (
            <div className="relative size-full">
              <img src={from('picture', film)} alt="" loading="lazy" onError={() => setShown(false)} />
              {/* over the picture, which shows until it has loaded */}
              {playing && <video src={from('video', film)} muted loop autoPlay playsInline className="absolute inset-0" />}
            </div>
          ) : (
            <span className="grid size-full place-items-center text-muted-foreground"><IconMovie className="size-6" aria-hidden /></span>
          )}
        </CardMedia>
        <div className="flex items-center gap-3 px-3.5 py-3 text-sm">
          <span className="truncate font-medium">{film.title}</span>
          <span className="ml-auto shrink-0 text-xs text-muted-foreground">{ago(film.at)}</span>
        </div>
      </Card>
    </button>
  );
}

/** The films already here, as pictures. One plays while the pointer is on it. */
export function FilmCards({ films, disabled, onOpen }: { films: StartFilm[]; disabled: boolean; onOpen: (path: string) => void }) {
  const [all, setAll] = useState(false);
  const more = films.length > FIRST;
  return (
    <section aria-labelledby="films" className="mt-16">
      <div className="flex h-8 items-center justify-between">
        <h2 id="films" className="font-heading text-xl font-medium tracking-[-0.02em]">Your <em>films</em></h2>
        {more && <Button size="sm" variant="ghost" className="-mr-2.5" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${films.length}`}</Button>}
      </div>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(all ? films : films.slice(0, FIRST)).map((f, i) => (
          <li key={f.path}>
            <BlurFade delay={Math.min(i, FIRST) * 0.05} direction="up">
              <FilmCard film={f} disabled={disabled} onOpen={() => onOpen(f.path)} />
            </BlurFade>
          </li>
        ))}
      </ul>
    </section>
  );
}
