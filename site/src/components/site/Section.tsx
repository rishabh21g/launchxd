import type { ReactNode } from 'react';
import { BlurFade } from '@/components/magicui/blur-fade';
import { cn } from '@/lib/utils';

export const WRAP = 'mx-auto w-full max-w-[1360px] px-4 sm:px-8';

type Props = { id?: string; ground?: 'dark' | 'on-tint' | 'on-flare'; label: string; title: string; text?: ReactNode; children?: ReactNode; /** heading beside the content */ split?: boolean };
export function Section({ id, ground, label, title, text, children, split }: Props) {
  return (
    <section id={id} aria-labelledby={id && `${id}-title`} className={cn('py-20 sm:py-28', ground)}>
      <div className={cn(WRAP, split && 'lg:grid lg:grid-cols-[2fr_3fr] lg:gap-16')}>
        <BlurFade inView>
          <p className="label-mono text-muted-foreground">{label}</p>
          <h2 id={id && `${id}-title`} className="mt-4 max-w-[18ch] font-heading text-[2.25rem] leading-[1.04] font-medium tracking-[-0.04em] text-balance sm:text-[3.5rem]">{title}</h2>
          {text && <p className="mt-5 max-w-[56ch] text-base text-pretty text-muted-foreground sm:text-lg">{text}</p>}
        </BlurFade>
        <div className={cn('mt-10 sm:mt-14', split && 'lg:mt-0')}>{children}</div>
      </div>
    </section>
  );
}
