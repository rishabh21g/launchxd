// The one file here that is not the editor's own: it reads a script (src/demo/script.ts) instead of the local server.
import { useSyncExternalStore } from 'react';
import { answer, current, subscribe } from '@/demo/store';
import type { FilmServer, StartServer } from './types';

export type Server = FilmServer | StartServer;
export const post = (path: string, body: object = {}): Promise<Record<string, unknown> | false> => answer(path, body as Record<string, unknown>);
export const upload = async (_file: File, _kind: 'image' | 'clip'): Promise<{ id: string; name: string } | null> => null;
export const useServer = (): Server | null => useSyncExternalStore(subscribe, current, () => null);
