// Changes by hand that the server's state does not show yet. Pure: what is sent and what is drawn is given to it, so it
// runs without a page (cli/test/ahead.test.mjs).

/** The version of what the server has. */
export type Rev = string | null | undefined;
/** `lost` is when the server was not there to refuse it. */
export type Answer = { rev: string } | { error: string; lost?: boolean };
export type Way<T> = {
  /** hands one change to the server, made on this version */
  send: (base: Rev, change: T) => Promise<Answer>;
  /** draws these over the server's state, oldest first */
  show: (changes: T[]) => void;
  refuse: (error: string) => void;
  /** whether a change can still be made now that something else, such as an agent, has changed the same file */
  fits?: (change: T) => boolean;
  /** whether a change takes the place of the one before it, when that one has not gone yet */
  replaces?: (last: T, next: T) => boolean;
  /** how long news of a newer version may take after a change was refused, in ms */
  patience?: number;
};

const TRIES = 3;
const CHANGED = 'Something else changed this just now. This is how it is; do it again if you still want it.';

/**
 * Sends changes one after another, and has each drawn until the server's state has it. News of a version comes on
 * another line than the answer to a change: before it, after it, or after the answers to later ones. It does come in
 * order, so news of the version that a change made says that all up to that change are in, and news of any other version
 * is from after all of them.
 */
export function createAhead<T>(first: Rev, { send, show, refuse, fits = () => true, replaces = () => false, patience = 600 }: Way<T>) {
  let now = first; // the newest version there was news of
  let saved: { rev: string; change: T }[] = []; // answered, and no news of it yet
  let flying: T[] = []; // the one that was sent
  let waiting: T[] = [];
  let sending = false;
  let early: Rev[] = []; // news that came before the answer: it may be of the version that the answer names
  let other = false; // something else made a version that what waits was not made on
  let work: Promise<boolean> | null = null;
  let wake = () => {};

  const version = (): Rev => saved.at(-1)?.rev ?? now;
  const draw = () => show([...saved.map((s) => s.change), ...flying, ...waiting]);
  const take = (rev: Rev) => {
    const i = saved.findIndex((s) => s.rev === rev);
    if (i < 0) other = true;
    saved = i < 0 ? [] : saved.slice(i + 1);
  };
  const landed = () => {
    sending = false;
    early.forEach(take);
    early = [];
  };
  /** Whether something else made a newer version than this one. The refusal can be here before the news of it. */
  const newer = async (base: Rev) => {
    const end = Date.now() + patience;
    while (version() === base && Date.now() < end) {
      let timer;
      await new Promise<void>((resolve) => {
        wake = resolve;
        timer = setTimeout(resolve, end - Date.now());
      });
      clearTimeout(timer);
    }
    return version() !== base;
  };

  const fail = (error: string) => {
    flying = [];
    waiting = []; // they were made on top of it
    work = null;
    refuse(error);
    draw();
    return false;
  };

  const flush = async () => {
    other = false;
    for (let tries = 0; waiting.length; ) {
      const change = waiting.shift()!;
      // the server would take it on the newest version, and it was not made on that one
      if (other && !fits(change)) return fail(CHANGED);
      other = false;
      flying = [change];
      const base = version();
      sending = true;
      const r = await send(base, change);
      if ('rev' in r) {
        // the same version again: it changed nothing, and there will be no news of it
        if (r.rev !== base) saved.push({ rev: r.rev, change });
        flying = [];
        landed();
        draw();
        tries = 0;
        continue;
      }
      landed();
      if (!r.lost && ++tries < TRIES && (await newer(base)) && fits(change)) {
        waiting.unshift(change);
        continue;
      }
      return fail(r.error);
    }
    work = null;
    return true;
  };

  return {
    /** Resolves to whether it was saved, and all that came after it meanwhile. */
    add(change: T): Promise<boolean> {
      const last = waiting.at(-1);
      if (last !== undefined && replaces(last, change)) waiting.pop();
      waiting.push(change);
      draw();
      return (work ??= flush());
    },
    /** The server's state is this version now. */
    hear(rev: Rev) {
      if (rev === now) return;
      now = rev;
      if (sending) early.push(rev);
      else if (saved.length) {
        take(rev);
        draw();
      }
      wake();
    },
  };
}
