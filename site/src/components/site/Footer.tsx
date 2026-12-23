import { IconBrandGithub, IconCup, IconHeart } from '@tabler/icons-react';
import { COMMAND, LINKS } from '@/lib/content';
import { CopyCommand } from './CopyCommand';
import { LinkButton } from './LinkButton';
import { WRAP } from './Section';

export function Closing() {
  return (
    <section className="on-flare relative overflow-hidden py-28 sm:py-40">
      <div className={`${WRAP} flex flex-col items-center text-center`}>
        <h2 className="font-heading text-[2.875rem] leading-none font-medium tracking-[-0.045em] text-balance sm:text-[5.25rem]">Make your launch film.</h2>
        <CopyCommand command={COMMAND} className="mt-10" />
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="dark py-12">
      <div className={`${WRAP} flex flex-col gap-8 sm:flex-row sm:items-center`}>
        <div>
          <img src="/lockup-dark.svg" alt="LaunchXd" className="h-6 w-auto" />
          <p className="mt-3 text-sm text-muted-foreground"><a href={LINKS.licence} className="underline-offset-4 hover:underline">MIT</a> © 2026 rishabh21g</p>
        </div>
        <nav aria-label="Project" className="-ml-3 flex flex-wrap gap-1 sm:ml-auto">
          <LinkButton href={LINKS.repo} variant="ghost" size="sm"><IconBrandGithub /> GitHub</LinkButton>
          <LinkButton href={LINKS.sponsor} variant="ghost" size="sm"><IconHeart /> Sponsor</LinkButton>
          <LinkButton href={LINKS.chai} variant="ghost" size="sm"><IconCup /> Buy me a chai</LinkButton>
        </nav>
      </div>
    </footer>
  );
}
