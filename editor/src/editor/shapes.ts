// The shapes a film can be exported in, for the window. Which there are comes from the server (cli/editor/shapes.mjs).
import type { FilmShape, ShapeId } from './types';

type Size = { width: number; height: number };
/** A row of the window. `film` is the film's own shape, whichever that is. */
export type ShapeRow = { id: 'film' | ShapeId; label: string; sites: string; size: Size };

const even = (n: number) => Math.round(n / 2) * 2;
const same = (film: Size, [w, h]: [number, number]) => Math.abs((film.width * h) / (film.height * w) - 1) < 0.01;

/** Every shape for this film, its own in the place of the one it is like, or first when it is like none. */
export function rowsFor(all: FilmShape[], film: Size): ShapeRow[] {
  const rows = all.map(({ id, label, sites, ratio }): ShapeRow => {
    if (same(film, ratio)) return { id: 'film', label, sites, size: film };
    const k = Math.min(film.width, film.height) / Math.min(...ratio);
    return { id, label, sites, size: { width: even(ratio[0] * k), height: even(ratio[1] * k) } };
  });
  return rows.some((r) => r.id === 'film') ? rows : [{ id: 'film', label: 'As it is', sites: `${film.width} × ${film.height}`, size: film }, ...rows];
}
/** Which rows to tick for shapes that were named or used before. */
export const ticked = (rows: ShapeRow[], all: FilmShape[], ids: string[], film: Size): ShapeRow['id'][] => {
  const own = all.find((s) => same(film, s.ratio))?.id;
  return rows.map((r) => r.id).filter((id) => ids.includes(id) || (id === 'film' && own !== undefined && ids.includes(own)));
};
/** Filling a shape cuts the sides of the film off, or its top and bottom. */
export const cutsSides = (film: Size, to: Size) => film.width / film.height > to.width / to.height;
