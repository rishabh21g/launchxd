import { useEffect, useRef, useState } from 'react';
import { post } from './api';
import type { Habits } from './cut-ops';

const NONE: Habits = { pause: 0.6, breath: 0.15, fillers: ['um', 'uh', 'er', 'erm', 'hmm'] };

/** How this film is cut. A slider moves at once and is saved when it rests; what the server says then takes its place. */
export function useHabits(saved: Habits | undefined) {
  const [mine, setMine] = useState<Habits | null>(null);
  const waits = useRef<{ timer: number; habits: Habits } | null>(null);
  const known = JSON.stringify(saved);
  useEffect(() => {
    if (!waits.current) setMine(null);
  }, [known]);

  const save = async () => {
    const w = waits.current;
    if (!w) return;
    clearTimeout(w.timer);
    waits.current = null;
    await post('cut/habits', { habits: w.habits });
  };
  useEffect(() => () => void save(), []);
  return {
    habits: mine ?? saved ?? NONE,
    change: (habits: Habits) => {
      setMine(habits);
      clearTimeout(waits.current?.timer);
      waits.current = { habits, timer: window.setTimeout(() => void save(), 400) };
    },
    /** Something was cut with them: that is a choice the styles can learn from. */
    used: async (kinds: string[]) => {
      await save();
      await post('cut/used', { kinds });
    },
  };
}
