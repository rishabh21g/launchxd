import { IconCheck, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { post } from './api';
import type { Ask as Asked } from './types';

/** What the agent asks while it works: a question with choices, or a yes to something it wants to do. */
export function Ask({ edit, ask }: { edit: string; ask: Asked }) {
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const send = async (body: object) => {
    setBusy(true);
    await post('edits/answer', { id: edit, ask: ask.id, ...body });
    setBusy(false);
  };
  if (!ask.questions) return (
      <div className="mt-2.5 rounded-md bg-muted p-2.5">
        <p className="font-medium">{ask.tool === 'ExitPlanMode' ? 'Go ahead with this plan?' : `Allow ${ask.tool.replace(/^mcp__/, '').replaceAll('_', ' ')}?`}</p>
        {ask.about && ask.about !== ask.detail && <p className="mt-1 text-muted-foreground">{ask.about}</p>}
        <pre className="mt-1.5 max-h-60 overflow-auto overscroll-contain font-mono text-xs whitespace-pre-wrap text-muted-foreground select-text">{ask.detail}</pre>
        <div className="mt-2.5 flex gap-1.5">
          <Button size="sm" disabled={busy} onClick={() => send({ allow: true })}>
            <IconCheck /> Allow
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => send({ allow: false })}>
            <IconX /> No
          </Button>
        </div>
      </div>
    );
  const said = (q: string) => [...(picked[q] ?? []), ...(own[q]?.trim() ? [own[q].trim()] : [])].join(', ');
  return (
    <div className="mt-2.5 flex flex-col gap-3 rounded-md bg-muted p-2.5">
      {ask.questions.map((q) => (
        <fieldset key={q.question}>
          <legend className="font-medium select-text">{q.question}</legend>
          <div className="mt-1.5 flex flex-col gap-1">
            {q.options.map((o) => {
              const on = picked[q.question]?.includes(o.label) ?? false;
              const pick = () => {
                const now = picked[q.question] ?? [];
                setPicked({ ...picked, [q.question]: q.multiSelect ? (on ? now.filter((x) => x !== o.label) : [...now, o.label]) : [o.label] });
                if (!q.multiSelect) setOwn({ ...own, [q.question]: '' });
              };
              return (
                <button key={o.label} type="button" aria-pressed={on} onClick={pick} className={`rounded-md border px-2.5 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring ${on ? 'border-primary bg-primary/10' : 'hover:bg-accent'}`}>
                  {o.label}
                  {o.description && <span className="block text-xs text-muted-foreground">{o.description}</span>}
                </button>
              );
            })}
            <Input
              aria-label="Another answer"
              placeholder="Another answer"
              value={own[q.question] ?? ''}
              onKeyDown={(e) => e.stopPropagation()}
              onChange={(e) => {
                setOwn({ ...own, [q.question]: e.target.value });
                if (!q.multiSelect && e.target.value) setPicked({ ...picked, [q.question]: [] });
              }}
            />
          </div>
        </fieldset>
      ))}
      <Button size="sm" className="self-start" disabled={busy || ask.questions.some((q) => !said(q.question))} onClick={() => send({ answers: Object.fromEntries(ask.questions!.map((q) => [q.question, said(q.question)])) })}>
        <IconCheck /> Answer
      </Button>
    </div>
  );
}
