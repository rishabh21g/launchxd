import { IconArrowUp, IconCheck, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { Button } from '@/components/wensity/button';
import { Input } from '@/components/wensity/input';
import { post } from './api';
import { Said } from './Said';
import type { Ask as Asked } from './types';

/** A yes or no to something it wants to do, or to its plan. A no can say what to do instead. */
function Permission({ ask, busy, onAnswer }: { ask: Asked; busy: boolean; onAnswer: (body: object) => Promise<void> }) {
  const [why, setWhy] = useState('');
  const plan = ask.tool === 'ExitPlanMode';
  const no = () => onAnswer({ allow: false, why: why.trim() });
  const always = ask.always && (ask.always.edits ? 'Yes to every edit' : 'Always allow');
  return (
    <div className="mt-2.5 rounded-md bg-muted p-2.5">
      <p className="font-medium">{plan ? 'Go ahead with this plan?' : `Allow ${ask.tool.replace(/^mcp__/, '').replaceAll('_', ' ')}?`}</p>
      {ask.about && ask.about !== ask.detail && <p className="mt-1 text-muted-foreground">{ask.about}</p>}
      {plan ? (
        <div className="mt-1.5 max-h-96 overflow-auto overscroll-contain leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted-foreground select-text"><Said text={ask.detail} /></div>
      ) : (
        <pre className="mt-1.5 max-h-60 overflow-auto overscroll-contain font-mono text-xs whitespace-pre-wrap text-muted-foreground select-text">{ask.detail}</pre>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button size="sm" disabled={busy} title={plan ? 'It goes on in Auto and does not ask at each step' : undefined} onClick={() => onAnswer({ allow: true, ...(plan ? { mode: 'auto' } : {}) })}>
          <IconCheck /> {plan ? 'Go ahead' : 'Allow'}
        </Button>
        {plan && (
          <Button size="sm" variant="secondary" disabled={busy} title="It asks before each edit and command" onClick={() => onAnswer({ allow: true, mode: 'manual' })}>
            Ask at each step
          </Button>
        )}
        {always && (
          <Button size="sm" variant="secondary" disabled={busy} title={ask.always!.rules.length ? `Does not ask again in this film for ${ask.always!.rules.join(', ')}` : 'Does not ask about edits from here on'} onClick={() => onAnswer({ allow: true, always: true })}>
            {always}
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy} onClick={no}>
          <IconX /> No
        </Button>
      </div>
      {ask.always && ask.always.rules.length > 0 && <p className="mt-1.5 text-xs wrap-anywhere text-muted-foreground">Always allow: <code className="font-mono">{ask.always.rules.join(', ')}</code></p>}
      <div className="mt-2 flex items-center gap-1.5">
        <Input
          aria-label={plan ? 'What to change in the plan' : 'What to do instead'}
          placeholder={plan ? 'Or say what to change in the plan' : 'Or say what to do instead'}
          containerClassName="flex-1"
          value={why}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && why.trim() && !busy) void no();
          }}
          onChange={(e) => setWhy(e.target.value)}
        />
        <Button size="sm" variant="secondary" className="w-8 px-0" aria-label="Send" disabled={busy || !why.trim()} onClick={no}>
          <IconArrowUp />
        </Button>
      </div>
    </div>
  );
}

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
  if (!ask.questions) return <Permission ask={ask} busy={busy} onAnswer={send} />;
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
