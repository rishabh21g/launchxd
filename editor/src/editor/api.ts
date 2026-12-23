import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Build, Edit, Export, FilmServer, Make, Problem, StartServer, Taste } from './types';

/** Posts to the local server. A failure shows as a toast and returns false. */
export async function post(path: string, body: object = {}): Promise<Record<string, unknown> | false> {
  try {
    const r = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json();
    if (r.ok) return data;
    toast.error(data.error);
  } catch {
    toast.error('The editor is not running. Start it again from the terminal.');
  }
  return false;
}

/** Hands a file to the local server. Returns its id, or null after saying what went wrong. */
export async function upload(file: File, kind: 'image' | 'clip'): Promise<{ id: string; name: string } | null> {
  try {
    const r = await fetch(`/api/start/upload?${new URLSearchParams({ name: file.name, kind })}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: file });
    const data = await r.json();
    if (r.ok) return data;
    toast.error(data.error);
  } catch {
    toast.error('That file could not be added.');
  }
  return null;
}

export type Server = FilmServer | StartServer;

/** The server's state, kept live. Null until the first message. */
export function useServer() {
  const [state, setState] = useState<Server | null>(null);
  useEffect(() => {
    const es = new EventSource('/api/events');
    const on = (type: string, fn: (data: never) => void) => es.addEventListener(type, (e) => fn(JSON.parse((e as MessageEvent).data) as never));
    const merge = (patch: object) => setState((s) => s && ({ ...s, ...patch } as Server));
    on('hello', (d: Server) => setState({ ...d, online: true }));
    on('build', (build: Build) => merge({ build }));
    on('edits', (edits: Edit[]) => merge({ edits }));
    on('taste', (taste: Taste) => merge({ taste }));
    on('make', (make: Make) => merge({ make }));
    on('problem', (problem: Problem | null) => merge({ problem }));
    on('export', (d: Export) => merge({ export: d }));
    on('notice', (d: { message: string }) => toast(d.message));
    es.onerror = () => merge({ online: false });
    return () => es.close();
  }, []);
  return state;
}
