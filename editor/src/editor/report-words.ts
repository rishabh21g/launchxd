// What a finished edit's report says, in words (types.ts, Report). Only what was measured: no praise and no score.
import type { Compare, Report } from './types';

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** One line for each thing that was checked. */
export function checks({ built, types: { fresh, old } }: Pick<Report, 'built' | 'types'>): { ok: boolean; say: string }[] {
  const before = old ? `, ${old} from before` : '';
  return [
    { ok: built, say: built ? 'The film builds' : 'The film does not build' },
    { ok: !fresh, say: `${fresh ? many(fresh, 'new type error') : old ? 'No new type errors' : 'No type errors'}${before}` },
  ];
}

/** The rows of a comparison by how they came out, the furthest off first. */
export function sorted(rows: Compare['rows']) {
  const of = (verdict: Compare['rows'][number]['verdict']) => rows.filter((r) => r.verdict === verdict);
  const [close, near, off] = [of('close'), of('near'), of('off')];
  return { close, apart: [...off, ...near], tally: `${close.length} close, ${near.length} near, ${off.length} off` };
}

export const copies = (n: number) => `${many(n, 'frame looks', 'frames look')} the same as the reference. ${n === 1 ? 'It has' : 'They have'} to go.`;
/** How many changes by hand were written after the edit they waited for. */
export const written = (kept: number) => `${kept ? kept : 'None'} of your changes ${kept === 1 ? 'was' : 'were'} written after this edit`;
/** How many wait for the edit that is running. */
export const waits = (n: number) => `${many(n, 'change waits', 'changes wait')} for this edit`;
