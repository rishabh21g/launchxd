// Posts for X and LinkedIn: pictures in src/posts/index.tsx, rendered by scripts/posts.mjs. They are not films, so src/films.ts does not know them.
import type React from 'react';

/** The shapes a post can have. `portrait` takes the most room in a feed on a phone. */
export const POST_SHAPES = {
  portrait: { width: 1080, height: 1350 },
  square: { width: 1080, height: 1080 },
  wide: { width: 1600, height: 900 },
} as const;
export type PostShape = keyof typeof POST_SHAPES;

/** What a slide is drawn with. `page` counts from 1. */
export type SlideProps = { width: number; height: number; page: number; pages: number };
export type Slide = React.ComponentType<SlideProps>;
/**
 * One post. `about` is one short sentence the person reads in the list. On LinkedIn, two slides or more become one PDF; on X
 * a post has up to four pictures. `gaps`: what only the person can fill in, each as one question.
 */
export type Post = { about: string; place: 'linkedin' | 'x'; shape: PostShape; slides: Slide[]; caption: string; gaps?: string[] };
export type Posts = Record<string, Post>;
/** A look the brand's posts could have, shown as the cover of a first post. The person picks one, once. */
export type PostStyles = Record<string, { name: string; about: string; cover: Slide }>;
