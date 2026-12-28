---
name: launchxd-thumbnail
description: Design thumbnails and cover images for a finished video - three different ideas in the video's own shape (16:9, 9:16, 1:1 or 4:5), then the chosen one laid out again for every other size. Finds the frames that could carry one, builds the picture from the real footage, the real product and real type, and checks that it reads at phone size. Works on films made with the LaunchXd kit and on any video file. Use when a video is about to be exported or published, when it needs a YouTube thumbnail, a Reel or Shorts cover, or a social preview, or when an existing thumbnail is weak.
license: MIT
compatibility: Node 20+, a LaunchXd film project (Remotion), Python 3.10+ with NumPy, and FFmpeg 6+. Cutting a person out uses rembg through uv, and downloads a 224 MB model once.
---

# LaunchXd Thumbnail

A thumbnail makes one promise that the video keeps. It is seen for half a second at the width of two thumbs, beside twenty others. One idea, one subject, and at most five words.

Below, `<T>` is this skill's `scripts` folder. Run everything from the film's folder.

## 1. Know the promise

Watch the video, or read what there is: `BRIEF.md`, `src/films/main/EDIT.md`, `words.json`, `footage/NOTES.md`. Write one sentence: *someone who wants ___ clicks, and gets ___*. If the video does not deliver it, it is the wrong promise. Take names, numbers and claims only from the video or from the person.

## 2. Find the material

```sh
python <T>/pick.py out/main.mp4 --out work/frames.png          # any video file: a sheet, each cell stamped with its second
python <T>/pick.py public/footage/clip.mp4 --take 12.4 --out public/thumbs/face.png
```

Take frames from the **original footage**, not from an export with captions burnt in. Open the sheet, then take three or four candidates at full size. Look for open eyes, a hand that does something, a face that means it. Blurred is out, however good the moment. If no frame is good enough, build from type and the real product: a film's hero picture is often a component that you can import.

A better lens leaves the room behind a person a little soft, and lets words run behind a head. For that, part the two:

```sh
python <T>/cut.py public/thumbs/face.png --out public/thumbs/face-cut.png    # and face-cut-room.png, the room without them
```

The first time it downloads a free model of 224 MB: tell the person before you run it. `--model portrait` is better at hair and takes 972 MB, so ask first. Never repair an edge by hand with drawn shapes: take another frame or the other model. The cutout goes back into its own room (`Shot`) or onto the film's own ground (`Person`), never into a place where they were not.

Pictures are the person's own, or come with a licence record (`launchxd-assets`). A face stays as it is: no other expression, no other body, nobody added who was not there. A softer or darker room, the film's drawn ground and a grade of the whole picture are fine.

## 3. Three ideas, not three versions

Read [looks.md](references/looks.md) and write down the film's own design first: its type, its colours, its ground, and the two or three scenes one would remember. Then read [thumbnails.md](references/thumbnails.md): write the title, five ideas, and keep three with different ways in. **Each has one real thing from the video that makes its argument**, a window, a cover, a tool, an object, in the film's own type and colours. The three differ in at least three of these: the object, how it is built, the ground, how large the person is or whether there is one, the words' place.

Write them in `src/thumbs/index.tsx`. A scene of the film can be used as it is, stopped at a frame:

```tsx
import type React from 'react';
import { AbsoluteFill } from 'remotion';
import { fontOf, Person, Scene, ThumbWords, type ThumbProps, type Thumbs } from '../kit';
import { GRAPHICS } from '../films/main/graphics';
import { LOOK } from '../films/main/look';

const { Orders } = GRAPHICS; // the film's own scene of an order list

/** The order list filling up, and the founder in front of it. */
const Queue: React.FC<ThumbProps> = ({ width, height }) => {
  const size = { width, height };
  const tall = height >= width;
  return (
    <AbsoluteFill style={{ background: '#ffffff' }}>
      <Scene {...size} frame={90} focus={[0.3, 0.05]} at={tall ? [0.1, 0.06 + (0.34 * width) / height] : [0.15, 0.28]} zoom={tall ? 2.4 : 1.6}>
        <Orders frame={90} length={120} />
      </Scene>
      <ThumbWords {...size} lines={tall ? ['no more', '*queue*'] : ['no more *queue*']} x={0.05} y={0.045} size={tall ? 0.16 : 0.2} font={fontOf(LOOK.titles.font)} weight={760} tracking={-0.045} accent={LOOK.colors.accent} />
      <Person {...size} src="thumbs/face-cut.png" source={[1920, 1080]} face={[0.55, 0.45]} at={tall ? [0.66, 0.74] : [0.8, 0.56]} zoom={tall ? 1.9 : 1.16} />
    </AbsoluteFill>
  );
};

export const THUMBS = { queue: { idea: 'The order list, and the person who emptied it', component: Queue } } satisfies Thumbs;
```

- An id is short, with letters, numbers and hyphens. `idea` is what the person reads when they choose: plain words, not a design term.
- Type and colours come from `look.ts` and the brand's files, never from habit. A video without a project has them too: read them off its frames.
- They are stills: no `useCurrentFrame` in your own code. `Scene` stops a film's scene or a piece of the motion library at its `frame`.
- Never add them to `src/films.ts`.

## 4. Render and look

```sh
npx tsc --noEmit
node scripts/thumbs.mjs make                                    # all of them, in the film's own shape
python <T>/check.py out/thumbnails/*.jpg --sheet work/small.png # as small as people see them
```

An older film may lack the script. Copy what is missing, and only that, from the `launchxd` skill's `kit` folder: `cp -n "<kit>/scripts/thumbs.mjs" "<kit>/scripts/thumbs.tsx" scripts/` and `cp -n "<kit>/src/kit/thumb.ts" "<kit>/src/kit/thumb-parts.tsx" src/kit/`, then import from `'../kit/thumb'` and `'../kit/thumb-parts'`. For a video with no project, start one first: `node <kit>/scripts/new-film.mjs <folder>`.

Open every picture large, then the small sheet. Read [the checks](references/thumbnails.md#check). Give `--text x,y,width,height` for the words to have their contrast measured. Fix each `CHANGE`, look at each `LOOK`, and render again.

## 5. Let them choose, then the sizes

Show the three with one sentence each: the idea, and whom it is for. Say which one you would take and why. Do not make other sizes before they chose.

```sh
node scripts/thumbs.mjs make --only face --shapes 9x16,1x1,4x5
```

[sizes.md](references/sizes.md) has what each site covers and crops. Another shape is another layout: move the subject and the words, never squeeze or simply crop. In a tall one the head reaches higher, so the words become one line above it. Open every size: a head over a word is the usual fault, and `check.py` finds it only with `--text`. Without a choice, as in a job that runs alone, deliver the three and stop.

The files are in `out/thumbnails/`. In the LaunchXd editor they appear under Export, Thumbnails, where they can be picked and saved.
