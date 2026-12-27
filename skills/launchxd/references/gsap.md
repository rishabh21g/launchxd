# GSAP, only when a film asks for it

The kit does not need GSAP. [`score()`](kit.md#1b-one-timeline-scorets) places steps after, over and beside each other the way
a GSAP timeline does, and it also drives 3D and sound. Reach for GSAP only when the person asks for it by name, or brings
a GSAP timeline of their own.

**The licence comes first.** GSAP is free to use, but its [standard licence](https://gsap.com/standard-license/) does not
allow it in tools that let people build visual animations without code in competition with Webflow. LaunchXd has a visual
editor, so whether it may come with GSAP is a question for GSAP, and it is not answered yet. So it is never installed by
default and nothing in the kit imports it. Tell the person this in one sentence before you add it: it is their film and
their choice.

## Adding it to one film

A new film: `node <skill>/kit/scripts/new-film.mjs <folder> --gsap`. A film that exists: add `gsap` and `@remotion/gsap` to its
own `package.json`, the second at exactly the version of `remotion`.

```tsx
import { useGsapTimeline } from '@remotion/gsap';

const scope = useGsapTimeline<HTMLDivElement>(({ timeline, selector }) => {
  timeline.from(selector('.word'), { y: 60, opacity: 0, duration: 0.5, stagger: 0.08, ease: 'expo.out' })
    .to(selector('.rule'), { scaleX: 1, duration: 0.4 }, '-=0.2');
});
return <div ref={scope}>...</div>;
```

The hook makes the timeline, keeps it paused and sets it from the film's frame. GSAP counts in seconds, the film in frames.

## What it cannot do here

- **Page and SVG elements only.** A tween of a plain object or of a Three.js value does not follow the frame in a render.
  Drive 3D with `score()`.
- **No plugins** (SplitText, MorphSVG, ScrollTrigger and the others) through the hook. The kit's own type and turns cover most
  of what they are used for.
- **Never `play()`, `seek()`, callbacks, `gsap.ticker` or a timeline outside the hook.** A frame would then depend on when it
  was drawn.
- One element belongs to one system: never move it with GSAP and with the kit's functions at once.
- The editor's timeline does not show GSAP steps. Titles, zooms and graphics over a person's own video stay in `layers.ts`.
