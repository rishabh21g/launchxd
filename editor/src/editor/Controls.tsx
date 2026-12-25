import type { Film, Selection, Styles } from './types';

export type ControlsProps = {
  film: Film | null;
  selection: Selection | null;
  /** how the person's own video looks; null for a film made by agents */
  styles: Styles | null;
  /** why nothing can be changed by hand now */
  locked: string | null;
  /** asks the agent for something, as if it was typed in the chat */
  onAsk: (request: string) => Promise<boolean>;
};

/** What can be seen and set by hand: the thing that is selected, or the whole film. */
export function Controls({ film }: ControlsProps) {
  if (!film) return null;
  return <p className="p-4 text-sm text-muted-foreground tabular-nums">{film.width} × {film.height}, {film.fps} fps</p>;
}
