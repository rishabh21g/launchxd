import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** This close to the end still counts as being there. */
const NEAR = 24;

/** Keeps a conversation at its newest message as it grows, until the person scrolls up to read. */
export function useFollow() {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const last = useRef(0);
  const [away, setAway] = useState(false);

  const follow = (on: boolean) => {
    following.current = on;
    setAway(!on);
  };
  // a layout effect, so it opens at the end rather than jumping there
  useLayoutEffect(() => {
    const box = scroller.current!;
    const toEnd = () => {
      if (following.current) box.scrollTop = box.scrollHeight;
    };
    toEnd();
    // the box that is typed into grows too, and takes its room from here
    const sizes = new ResizeObserver(toEnd);
    sizes.observe(box);
    sizes.observe(content.current!);
    return () => sizes.disconnect();
  }, []);

  const onScroll = () => {
    const box = scroller.current!;
    const near = box.scrollHeight - box.clientHeight - box.scrollTop < NEAR;
    // only going up lets go: on the way down, and while a step is added, it is still following
    if (near) follow(true);
    else if (box.scrollTop < last.current) follow(false);
    last.current = box.scrollTop;
  };
  const toNewest = useCallback(() => {
    follow(true);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: still ? 'auto' : 'smooth' });
  }, []);

  return { scroller, content, away, onScroll, toNewest };
}
