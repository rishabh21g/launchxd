import { COMMAND } from '@/lib/content';
import { CopyCommand } from './CopyCommand';
import { Flow } from './Flow';
import { WRAP } from './Section';
import { Support } from './Support';

export function Hero() {
  return (
    <section id="top" className="on-flare overflow-hidden pt-8 pb-16 sm:pt-10 sm:pb-24">
      <div className={WRAP}>
        <div className="mb-10 flex flex-wrap gap-2"><Support variant="default" size="sm" /></div>
        <div className="grid gap-8 lg:grid-cols-[1fr_26rem] lg:items-end">
          <h1 className="max-w-[14ch] font-heading text-[2.875rem] leading-[0.98] font-medium tracking-[-0.045em] text-balance sm:text-[5.25rem]">Launch films made by agents, changed by you</h1>
          <div>
            <p className="text-lg text-pretty">Describe your launch film and watch agents make it. Then click anything in it and say what should change.</p>
            <CopyCommand command={COMMAND} className="mt-6 w-full justify-between" />
            <p className="mt-4 text-sm text-pretty">Installs the five agents and opens the editor. Use it there, or ask your own agent.</p>
          </div>
        </div>
        <div className="mt-14 sm:mt-20"><Flow /></div>
      </div>
    </section>
  );
}
