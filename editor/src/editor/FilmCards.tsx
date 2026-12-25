import { IconMovie } from '@tabler/icons-react';
import { useState } from 'react';
import { BlurFade } from '@/components/magicui/blur-fade';
import { Card, CardMedia } from '@/components/wensity/card';
import type { StartFilm } from './types';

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

/** The films already here, as pictures, scrolling inside their own panel. One plays while the pointer is on it. */
export const FilmCards = ({ films, disabled, onOpen }: { films: StartFilm[]; disabled: boolean; onOpen: (path: string) => void }) => (
  <section data-surface="glass" aria-label="Your films" className="max-h-full overflow-x-hidden overflow-y-auto overscroll-contain rounded-2xl border">
    <ul className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
      {films.map((f, i) => (
        <li key={f.path}>
          <BlurFade delay={Math.min(i, 6) * 0.05} offset={0}>
            <FilmCard film={f} disabled={disabled} onOpen={() => onOpen(f.path)} />
          </BlurFade>
        </li>
      ))}
    </ul>
  </section>
);
