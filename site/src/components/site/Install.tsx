import { ASK, COMMAND, NEEDS } from '@/lib/content';
import { CopyCommand } from './CopyCommand';

export function Install() {
  return (
    <div className="grid gap-px border bg-border lg:grid-cols-[3fr_2fr]">
      <div className="flex min-w-0 flex-col bg-background p-6 sm:p-8">
        <CopyCommand command={COMMAND} className="self-start" />
        <p className="mt-5 max-w-[52ch] text-pretty text-muted-foreground">Installs the five agents if they are missing, for Claude Code, Codex, Cursor and others. Then it opens the editor in your browser.</p>
        <div className="mt-10 grid gap-8 border-t pt-8 sm:grid-cols-2 lg:mt-auto">
          <div>
            <h3 className="font-medium">Use the editor</h3>
            <p className="mt-2 text-sm text-pretty text-muted-foreground">Describe a film on the start screen. Run the command in a film’s folder to open that film.</p>
          </div>
          <div>
            <h3 className="font-medium">Or ask your own agent</h3>
            <CopyCommand command={ASK} variant="secondary" size="md" what="agent" className="mt-3 h-auto max-w-full py-2 text-left whitespace-normal" />
          </div>
        </div>
      </div>
      <div className="bg-background p-6 sm:p-8">
        <h3 className="label-mono text-muted-foreground">You need</h3>
        <ul className="mt-6 divide-y">
          {NEEDS.map((n) => (
            <li key={n.name} className="py-3 first:pt-0"><p className="font-medium">{n.name}</p><p className="text-sm text-muted-foreground">{n.why}</p></li>
          ))}
        </ul>
      </div>
    </div>
  );
}
