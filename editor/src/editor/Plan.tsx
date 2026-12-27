import { IconPencil } from '@tabler/icons-react';
import { Button } from '@/components/wensity/button';
import { lines } from './Workboard';

/** The agent's notes in parts: a heading, and the lines under it. */
const parts = (text: string) => {
  const out: { title: string | null; body: string }[] = [{ title: null, body: '' }];
  for (const l of text.split('\n')) {
    const title = /^#{1,6}\s+(.+)$/.exec(l)?.[1].trim();
    if (title) out.push({ title, body: '' });
    else out[out.length - 1].body += `${l}\n`;
  }
  return out.map((p) => ({ title: p.title, lines: lines(p.body) })).filter((p) => p.title || p.lines.length);
};

/** Why the film is edited the way it is, in the agent's own notes. They are changed by saying so in the chat, and the edit with them. */
export function Plan({ text, onSay }: { text: string; onSay: (start: string) => void }) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-sm leading-6 select-text">
        {parts(text).map((p, i) => (
          <section key={i}>
            {p.title && <h2 className="font-medium">{p.title}</h2>}
            {p.lines.map((l, k) => (
              <p key={k} className="mt-1 wrap-anywhere text-muted-foreground">{l}</p>
            ))}
          </section>
        ))}
      </div>
      <div className="border-t p-3">
        <Button size="sm" variant="secondary" onClick={() => onSay('Change the plan, and the edit with it: ')}>
          <IconPencil /> Change the plan
        </Button>
      </div>
    </div>
  );
}
