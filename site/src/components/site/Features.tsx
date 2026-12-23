import { Card, CardDescription, CardTitle } from '@/components/wensity/card';
import type { Show } from '@/demo/script';
import { Window } from './Window';

const CARDS: { show: Show; title: string; text: string; label: string; ground: string }[] = [
  { show: 'scenes', title: 'See every scene land', text: 'Up to four agents draw scenes at once. The timeline fills as each one finishes.', label: 'The making panel, with four scenes lighting up one by one', ground: 'waves' },
  { show: 'library', title: 'Place a motion piece', text: 'Preview any of 192 pieces from the library, then click where it goes.', label: 'The library panel, playing one motion piece after another', ground: 'words' },
  { show: 'taste', title: 'It learns your taste', text: 'The editor suggests rules from the edits you keep and undo, and uses only the ones you approve.', label: 'The taste panel: a rule is suggested from kept edits and approved', ground: 'rings' },
];

export function Features() {
  return (
    <ul className="grid gap-4 lg:grid-cols-3">
      {CARDS.map((c) => (
        <li key={c.show}>
          <Card className="h-full">
            <div className="relative overflow-hidden px-8 pt-8">
              <img src={`/grounds/${c.ground}.webp`} alt="" className="absolute inset-0 size-full object-cover" />
              <div className="dark relative bg-transparent"><Window show={c.show} label={c.label} wide={{ w: 400, h: 430 }} className="border-b-0" /></div>
            </div>
            <div className="space-y-3 p-6">
              <CardTitle className="font-heading text-2xl font-medium tracking-[-0.03em]">{c.title}</CardTitle>
              <CardDescription className="text-base text-pretty">{c.text}</CardDescription>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
