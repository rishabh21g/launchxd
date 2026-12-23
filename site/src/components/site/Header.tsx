import { IconBrandGithub } from '@tabler/icons-react';
import { COMMAND, LINKS } from '@/lib/content';
import { CopyCommand } from './CopyCommand';
import { LinkButton } from './LinkButton';
import { PauseMotion } from './motion';
import { WRAP } from './Section';

const NAV = [['Films', '#films'], ['How it works', '#how'], ['Agents', '#agents'], ['Install', '#install'], ['Questions', '#faq']];

export function Header() {
  return (
    <header className="sticky top-0 z-50 border-b bg-background">
      <div className={`${WRAP} flex h-14 items-center gap-1`}>
        <a href="#top" className="mr-6 shrink-0">
          <img src="/lockup-light.svg" alt="LaunchXd" className="h-6 w-auto" />
        </a>
        <nav aria-label="Page" className="hidden items-center gap-1 lg:flex">
          {NAV.map(([label, href]) => (
            <LinkButton key={href} href={href} variant="ghost" size="sm">{label}</LinkButton>
          ))}
        </nav>
        <span className="flex-1" />
        <PauseMotion />
        <LinkButton href={LINKS.repo} variant="ghost" size="icon" className="max-sm:hidden" aria-label="LaunchXd on GitHub"><IconBrandGithub /></LinkButton>
        <CopyCommand command={COMMAND} label="Copy command" size="md" className="ml-2" />
      </div>
    </header>
  );
}
