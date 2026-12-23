'use client';

import { IconCheck, IconFileText, IconLink, IconVolume, IconVolumeOff } from '@tabler/icons-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { AnimatedBeam } from '@/components/magicui/animated-beam';
import { Button } from '@/components/wensity/button';
import { TRAILER } from '@/lib/content';
import { cn } from '@/lib/utils';
import { Brackets } from './Brackets';
import { Clip } from './Clip';
import { useOnScreen, useReduced } from './motion';

// four scenes of the trailer that plays at the end, in the order agents finish them
const SCENES = ['rings', 'mosaic', 'sparks', 'waves'];
const ORDER = [2, 0, 3, 1];
const LAST = 9;

/** Counts 0 to LAST and round again while it is on screen. */
function useStep(on: boolean, still: boolean) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!on || still) return;
    const id = setInterval(() => setStep((s) => (s + 1) % (LAST + 1)), 700);
    return () => clearInterval(id);
  }, [on, still]);
  return still ? LAST : step;
}

function Node({ at, label, icon, on, children, className }: { at?: RefObject<HTMLDivElement | null>; label: string; icon?: ReactNode; on: boolean; children?: ReactNode; className?: string }) {
  return (
    <div ref={at} data-on={on} className={cn('relative z-10 border border-foreground bg-paper p-3 text-ink transition-colors duration-500 data-[on=true]:bg-ink data-[on=true]:text-paper', className)}>
      <p className="label-mono flex items-center gap-2 [&_svg]:size-3.5">{icon}{label}</p>
      {children}
    </div>
  );
}

/** Brief and reference go in, four agents work at once, their scenes meet on one timeline, and the film plays. */
export function Flow() {
  const box = useRef<HTMLDivElement>(null);
  const [brief, reference, line, film] = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const agents = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)];
  const { on } = useOnScreen(box);
  const reduced = useReduced();
  const step = useStep(on, reduced === true);
  const [muted, setMuted] = useState(true);
  const done = (scene: number) => step >= 4 + ORDER.indexOf(scene);

  const beam = (from: RefObject<HTMLDivElement | null>, to: RefObject<HTMLDivElement | null>, key: string, delay: number) => (
    <AnimatedBeam key={`${key}${on}`} containerRef={box} fromRef={from} toRef={to} pathColor="var(--ink)" pathOpacity={0.45} pathWidth={1.5} gradientStartColor={on ? 'var(--paper)' : 'transparent'} gradientStopColor={on ? 'var(--paper)' : 'transparent'} duration={3} delay={delay} repeat={on ? Infinity : 0} repeatDelay={1} />
  );
  return (
    <div ref={box} className="relative grid gap-9 lg:grid-cols-[10.5rem_9rem_12rem_1fr] lg:items-center lg:gap-14">
      {[brief, reference].flatMap((from, i) => agents.map((to, k) => beam(from, to, `in${i}${k}`, 0)))}
      {agents.map((from, k) => beam(from, line, `out${k}`, 0.8))}
      {beam(line, film, 'film', 1.6)}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-1 lg:gap-6">
        <Node at={brief} label="Brief" icon={<IconFileText />} on={step === 1}>
          <p className="mt-2 text-sm leading-snug">Your product, in one sentence</p>
        </Node>
        <Node at={reference} label="Reference" icon={<IconLink />} on={step === 1}>
          <p className="mt-2 text-sm leading-snug">A film you admire, if you have one</p>
        </Node>
      </div>

      <div className="grid grid-cols-4 gap-2 lg:grid-cols-1 lg:gap-3">
        {agents.map((at, k) => (
          <Node key={k} at={at} label={`Agent ${k + 1}`} on={step >= 2 && step < 4 + ORDER.indexOf(k)} className="px-1.5 text-center whitespace-nowrap max-sm:[&_p]:justify-center max-sm:[&_p]:tracking-normal sm:px-3" />
        ))}
      </div>

      <div ref={line} className="relative z-10 border border-foreground bg-ink p-2 text-paper">
        <p className="label-mono mb-2">Timeline</p>
        <ol className="grid grid-cols-4 gap-1.5 lg:grid-cols-1">
          {SCENES.map((s, k) => (
            <li key={s} className="relative aspect-video overflow-hidden border border-paper/25 lg:aspect-[5/2]">
              <img src={`/grounds/${s}.webp`} alt="" className={cn('size-full object-cover transition-opacity duration-500', done(k) ? 'opacity-100' : 'opacity-0')} />
              <span className="label-mono absolute bottom-1 left-1 flex items-center gap-1 bg-ink px-1 [&_svg]:size-3">{done(k) && <IconCheck />}{k + 1}</span>
            </li>
          ))}
        </ol>
      </div>

      <div ref={film} className="relative z-10 m-2 lg:my-0">
        <Brackets className="-inset-3 text-ink" />
        <div className="relative border-8 border-ink bg-ink sm:border-10">
          <div className="aspect-video"><Clip {...TRAILER} muted={muted} label="The LaunchXd trailer" /></div>
          <div className="dark absolute right-2 bottom-2 bg-transparent">
            <Button variant="secondary" size="icon" aria-label={muted ? 'Play with sound' : 'Mute'} title={muted ? 'Play with sound' : 'Mute'} onClick={() => setMuted(!muted)}>{muted ? <IconVolumeOff /> : <IconVolume />}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
