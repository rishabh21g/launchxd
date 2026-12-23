import type { FilmServer, StartServer } from '@/live/editor/types';

type Server = FilmServer | StartServer;
type Answer = (body: Record<string, unknown>) => unknown;

let state: Server | null = null;
const listeners = new Set<() => void>();
const answers = new Map<string, Answer>();

export const current = () => state;
export const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
export const show = (next: Server) => {
  state = next;
  listeners.forEach((fn) => fn());
};
export const patch = (part: Partial<FilmServer>) => show({ ...(state as FilmServer), ...part });

/** What the editor's server would say to a request. Anything the script does not expect is quietly accepted. */
export const on = (path: string, fn: Answer) => void answers.set(path, fn);
export const answer = async (path: string, body: Record<string, unknown>) => {
  await answers.get(path)?.(body);
  return {};
};
