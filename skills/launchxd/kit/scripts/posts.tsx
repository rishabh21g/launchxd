// What posts.mjs renders: every slide of every post in src/posts, and the covers of the styles to choose from.
import React, { useEffect, useRef, useState } from 'react';
import { AbsoluteFill, Composition, continueRender, delayRender, registerRoot, Still } from 'remotion';
import { POST_SHAPES, type Posts, type PostStyles, type Slide } from '../src/kit/post';
import * as made from '../src/posts';

const { POSTS = {}, STYLES = {} } = made as { POSTS?: Posts; STYLES?: PostStyles };
/** Not drawn: how posts.mjs hears what there is. */
const facts = {
  posts: Object.fromEntries(Object.entries(POSTS).map(([id, { slides, ...p }]) => [id, { ...p, ...POST_SHAPES[p.shape], slides: slides.length }])),
  styles: Object.fromEntries(Object.entries(STYLES).map(([id, { name, about }]) => [id, { name, about }])),
};
/** Tells posts.mjs where the words are and how large, as the browser laid them out: a picture alone cannot say. */
const Measured: React.FC<{ width: number; height: number; children: React.ReactNode }> = ({ width, height, children }) => {
  const box = useRef<HTMLDivElement>(null);
  const [wait] = useState(() => delayRender('measuring the words'));
  useEffect(() => {
    void document.fonts.ready.then(() => {
      const words = [];
      const walk = document.createTreeWalker(box.current!, NodeFilter.SHOW_TEXT);
      const zero = box.current!.getBoundingClientRect();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.textContent!.replace(/\s+/g, ' ').trim();
        const at = n.parentElement!;
        if (!text || at.closest('style,title,defs')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        // a part of the product shown larger or smaller has larger or smaller words
        const html = at.closest<HTMLElement>('div,span,b,p,h1,h2,h3,pre,code,strong,em,li')!;
        const grown = at instanceof SVGElement || !html?.offsetWidth ? 1 : html.getBoundingClientRect().width / html.offsetWidth;
        words.push({ text: text.slice(0, 80), size: Math.round(parseFloat(getComputedStyle(at).fontSize) * grown), box: [(r.x - zero.x) / width, (r.y - zero.y) / height, r.width / width, r.height / height].map((v) => Math.round(v * 1e4) / 1e4) });
      }
      console.log(`LAUNCHXD_WORDS ${JSON.stringify(words)}`);
      continueRender(wait);
    });
  }, [wait, width, height]);
  return <AbsoluteFill ref={box}>{children}</AbsoluteFill>;
};
const picture = (id: string, One: Slide, size: { width: number; height: number }, page: number, pages: number) => (
  <Composition key={id} id={id} component={() => <Measured {...size}><One {...size} page={page} pages={pages} /></Measured>} {...size} fps={30} durationInFrames={1} />
);

registerRoot(() => (
  <>
    <Still id="facts" component={() => null} width={16} height={16} defaultProps={facts} />
    {Object.entries(POSTS).flatMap(([id, p]) => p.slides.map((s, i) => picture(`post-${id}-${i + 1}`, s, POST_SHAPES[p.shape], i + 1, p.slides.length)))}
    {Object.entries(STYLES).map(([id, s]) => picture(`style-${id}`, s.cover, POST_SHAPES.portrait, 1, 1))}
  </>
));
