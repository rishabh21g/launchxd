// Whether the film's page still answers. It runs in its own process, so it can hang or die while the editor goes on. Pure: the caller keeps the time.

export const EVERY = 2000; // ms between two questions
const MISSES = 5; // questions in a row without an answer, about 10 s

/** `sent` numbers the questions, `missed` counts those since the last answer, and `at` is when the last one went out. */
export type Pulse = { sent: number; missed: number; at: number | null };
export const NEW: Pulse = { sent: 0, missed: 0, at: null };

/** Asks once more. After a gap (the Mac slept, or the timer was slowed) what went unanswered before it says nothing. */
export function asked(p: Pulse, now: number): Pulse {
  const steady = p.at !== null && now >= p.at && now - p.at < EVERY * 2;
  return { sent: p.sent + 1, missed: steady ? p.missed + 1 : 1, at: now };
}
export const answered = (p: Pulse): Pulse => ({ ...p, missed: 0 });
/** The last question has had its time too, at the same steady pace. */
export const isStuck = (p: Pulse, now: number) => p.missed >= MISSES && p.at !== null && now - p.at >= EVERY / 2 && now - p.at < EVERY * 2;
