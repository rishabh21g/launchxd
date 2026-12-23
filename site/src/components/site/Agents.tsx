import { IconArrowUpRight } from '@tabler/icons-react';
import { AGENTS, LINKS } from '@/lib/content';
import { CopyCommand } from './CopyCommand';
import { LinkButton } from './LinkButton';

export function Agents() {
  return (
    <ul className="grid gap-px border bg-border sm:grid-cols-2 lg:grid-cols-6">
      {AGENTS.map((a, i) => (
        <li key={a.name} className={`flex flex-col bg-background p-6 sm:p-8 ${i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'} ${i === 4 ? 'sm:max-lg:col-span-2' : ''}`}>
          <div className="flex items-center justify-between">
            <span className="label-mono text-muted-foreground">0{i + 1}</span>
            <LinkButton href={`${LINKS.repo}/tree/main/skills/${a.skill}`} variant="ghost" size="icon" aria-label={`${a.name} on GitHub`}><IconArrowUpRight /></LinkButton>
          </div>
          <h3 className="mt-10 font-heading text-3xl font-medium tracking-[-0.035em]">{a.name}</h3>
          <p className="mt-3 mb-6 max-w-[44ch] text-pretty text-muted-foreground">{a.text}</p>
          <CopyCommand command={a.call} variant="secondary" size="md" className="mt-auto self-start" what="agent" />
        </li>
      ))}
    </ul>
  );
}
