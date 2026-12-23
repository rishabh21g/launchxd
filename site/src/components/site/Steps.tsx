'use client';

import { useCallback, useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/wensity/tabs';
import type { Show } from '@/demo/script';
import { Brackets } from './Brackets';
import { Window } from './Window';

type Step = { show: Show; title: string; text: string; label: string; ground: string; wide: { w: number; h: number }; narrow: { w: number; h: number; show?: number } };
const wide = { w: 1240, h: 720 };
const STEPS: Step[] = [
  { show: 'describe', title: 'Describe', text: 'Say what you are launching. Add your site, pictures or a film you admire if you have them.', label: 'The editor’s start screen, with a brief being typed for a made-up product', ground: 'sparks', wide, narrow: { w: 620, h: 620 } },
  { show: 'make', title: 'Watch it being made', text: 'The brief and the beats come first. Then each scene appears the moment its agent has drawn it.', label: 'The editor while a film is made: notes on a board, then scenes appearing one by one on the timeline', ground: 'rings', wide, narrow: { w: 980, h: 660, show: 620 } },
  { show: 'edit', title: 'Click and change', text: 'Click anything in the film, or draw a box round it, and say what should change. Keep the edit or undo it.', label: 'The editor with a headline selected; the request “Bring this in word by word” is made, played and kept', ground: 'mosaic', wide, narrow: { w: 980, h: 660, show: 620 } },
];

/** Three steps, one window. It moves on by itself until somebody chooses a step. */
export function Steps() {
  const [at, setAt] = useState<string>('describe');
  const [round, setRound] = useState(0);
  const [chosen, setChosen] = useState(false);
  const next = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (chosen) return setRound((r) => r + 1);
    setAt((a) => STEPS[(STEPS.findIndex((s) => s.show === a) + 1) % STEPS.length].show);
  }, [chosen]);
  return (
    <Tabs variant="underline" size="lg" value={at} onValueChange={(v) => (setChosen(true), setAt(v))}>
      <TabsList className="max-w-full overflow-x-auto scrollbar-hidden" aria-label="How it works">
        {STEPS.map((s, i) => <TabsTrigger key={s.show} value={s.show}><span className="label-mono max-sm:hidden">0{i + 1}</span> {s.title}</TabsTrigger>)}
      </TabsList>
      {STEPS.map((s) => (
        <TabsContent key={s.show} value={s.show} className="mt-6">
          <p className="min-h-12 max-w-[60ch] text-pretty text-muted-foreground sm:text-lg">{s.text}</p>
          <div className="relative mt-6 overflow-hidden px-3 py-8 sm:p-14 lg:px-24 lg:py-16">
            <img src={`/grounds/${s.ground}.webp`} alt="" className="absolute inset-0 size-full object-cover" />
            <div className="dark relative bg-transparent">
              <Brackets className="-inset-1.5 text-paper sm:-inset-3" />
              <Window key={round} show={s.show} label={s.label} wide={s.wide} narrow={s.narrow} onDone={next} />
            </div>
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
