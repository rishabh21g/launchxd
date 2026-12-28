import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import type { Answer } from './ahead';
import type { Brands, Build, Cut, Edit, Export, FilmServer, Held, Layers, Make, Menu, Options, Problem, StartServer, Styles, Taste } from './types';

type Data = Record<string, unknown>;
async function ask(path: string, body: object): Promise<{ data: Data } | { error: string; lost?: boolean }> {
  try {
    const r = await fetch(`/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json();
    return r.ok ? { data } : { error: data.error };
  } catch {
    return { error: 'The editor is not running. Start it again from the terminal.', lost: true };
  }
}

/** Posts to the local server. A failure shows as a toast and returns false. */
export async function post(path: string, body: object = {}): Promise<Data | false> {
  const r = await ask(path, body);
  if ('data' in r) return r.data;
  toast.error(r.error);
  return false;
}

/** Posts a change by hand, for the version it made. Whoever made the change says what becomes of a refusal. */
export async function change(path: string, body: object): Promise<Answer> {
  const r = await ask(path, body);
  return 'data' in r ? { rev: String(r.data.rev) } : r;
}

const saves = new Set<Promise<unknown>>();
/** Notes a change by hand that is still on its way, so an undo can wait for it. */
export function saving<T>(work: Promise<T>): Promise<T> {
  saves.add(work);
  void work.finally(() => saves.delete(work));
  return work;
}
/** When every change made so far is with the server. */
export const saved = () => Promise.allSettled([...saves]);

type Sending = { onProgress?: (sent: number) => void; signal?: AbortSignal };

/** Hands a file to the local server, saying how much has gone. Rejects with words for the person. */
export function send(file: File, kind: 'image' | 'model' | 'clip' | 'video' | 'font', { onProgress, signal }: Sending = {}) {
  return new Promise<{ id: string; name: string }>((resolve, reject) => {
    const x = new XMLHttpRequest(); // fetch cannot tell how much of a body has gone
    const lost = () => reject(new Error('That file could not be added. Is the editor still running?'));
    x.open('POST', `/api/start/upload?${new URLSearchParams({ name: file.name, kind })}`);
    x.setRequestHeader('content-type', 'application/octet-stream');
    x.upload.onprogress = (e) => onProgress?.(e.loaded);
    x.onerror = lost;
    x.onload = () => {
      try {
        const data = JSON.parse(x.responseText);
        if (x.status === 200) resolve(data);
        else reject(new Error(data.error));
      } catch {
        lost();
      }
    };
    signal?.addEventListener('abort', () => x.abort());
    x.send(file);
  });
}

/** The same, with a failure shown as a toast. Returns null then. */
export async function upload(file: File, kind: 'image' | 'model' | 'clip' | 'font') {
  try {
    return await send(file, kind);
  } catch (e) {
    toast.error((e as Error).message);
    return null;
  }
}

export type Server = FilmServer | StartServer;

/** The server's state, kept live. Null until the first message. */
export function useServer() {
  const [state, setState] = useState<Server | null>(null);
  useEffect(() => {
    const es = new EventSource('/api/events');
    const on = (type: string, fn: (data: never) => void) => es.addEventListener(type, (e) => fn(JSON.parse((e as MessageEvent).data) as never));
    const merge = (patch: object) => setState((s) => s && ({ ...s, ...patch } as Server));
    // each version is drawn before the next is read: what waits for one must not miss it (ahead.ts)
    const version = (patch: object) => flushSync(() => merge(patch));
    on('hello', (d: Server) => setState({ ...d, online: true }));
    on('build', (build: Build) => merge({ build }));
    on('edits', (edits: Edit[]) => merge({ edits }));
    on('styles', (styles: Styles | null) => version({ styles }));
    on('cut', (cut: Cut | null) => version({ cut }));
    on('layers', (layers: Layers | null) => version({ layers }));
    on('held', (held: Held) => merge({ held }));
    on('taste', (taste: Taste) => merge({ taste }));
    on('plan', (plan: string | null) => merge({ plan }));
    on('brands', (brands: Brands) => merge({ brands }));
    on('make', (make: Make) => merge({ make }));
    on('problem', (problem: Problem | null) => merge({ problem }));
    on('menu', (menu: Menu) => merge({ menu }));
    on('options', (options: Options) => merge({ options }));
    on('export', (d: Export) => merge({ export: d }));
    on('notice', (d: { message: string }) => toast(d.message));
    es.onerror = () => merge({ online: false });
    return () => es.close();
  }, []);
  return state;
}
