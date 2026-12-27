---
name: launchxd-thumbnail
description: Design thumbnails and cover images for a finished video - three different ideas in the video's own shape (16:9, 9:16, 1:1 or 4:5), then the chosen one laid out again for every other size. Finds the frames that could carry one, builds the picture from the real footage, the real product and real type, and checks that it reads at phone size. Works on films made with the LaunchXd kit and on any video file. Use when a video is about to be exported or published, when it needs a YouTube thumbnail, a Reel or Shorts cover, or a social preview, or when an existing thumbnail is weak.
license: MIT
compatibility: Node 20+, a LaunchXd film project (Remotion), Python 3.10+ with NumPy, and FFmpeg 6+.
---

# LaunchXd Thumbnail

A thumbnail makes one promise that the video keeps. It is seen for half a second at the width of two thumbs, beside twenty others. One idea, one subject, and at most four words.

Below, `<T>` is this skill's `scripts` folder. Run everything from the film's folder.

## 1. Know the promise

Watch the video, or read what there is: `BRIEF.md`, `src/films/main/EDIT.md`, `words.json`, `footage/NOTES.md`. Write one sentence: *someone who wants ___ clicks, and gets ___*. If the video does not deliver it, it is the wrong promise. Take names, numbers and claims only from the video or from the person.

## 2. Find the material

```sh
python <T>/pick.py out/main.mp4 --out work/frames.png          # any video file: a sheet, each cell stamped with its second
python <T>/pick.py public/footage/clip.mp4 --take 12.4 --out public/thumbs/face.png
```

Take frames from the **original footage**, not from an export with captions burnt in. Look for open eyes, a hand that does something, a face that means it. Blurred is out, however good the moment. If no frame is good enough, build from type and the real product: a film's hero picture is often a component that you can import.

Pictures are the person's own, or come with a licence record (`launchxd-assets`). A face stays as it is: no other expression, no other body, nobody added who was not there. Cutting a person out, a new background and light on the whole picture are fine.

## 3. Three ideas, not three versions

Read [thumbnails.md](references/thumbnails.md) and choose three different ways in. If two would be described in the same words, replace one.

Write them in `src/thumbs/index.tsx`:

```tsx
import type React from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { fonts, type ThumbProps, type Thumbs } from '../kit';

/** The face on the right, three words in the open space on the left. */
const Face: React.FC<ThumbProps> = ({ shape, width, height }) => {
  const tall = height > width;
  return (
    <AbsoluteFill style={{ background: '#0e1013' }}>
      <Img src={staticFile('thumbs/face.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: tall ? '70% 50%' : '50% 30%' }} />
      <div style={{ position: 'absolute', left: width * 0.05, top: tall ? height * 0.12 : height * 0.16, color: '#fff', fontFamily: fonts.inter, fontWeight: 760, fontSize: Math.min(width, height) * 0.2, lineHeight: 0.94, letterSpacing: '-0.04em' }}>
        We cut<br />the queue
      </div>
    </AbsoluteFill>
  );
};

export const THUMBS = { face: { idea: 'The founder, and the promise', component: Face } } satisfies Thumbs;
```

- An id is short, with letters, numbers and hyphens. `idea` is what the person reads when they choose: plain words, not a design term.
- Use the film's own colours, type and marks (`look.ts`, the brand's files). It should look like the first frame's sibling.
- They are stills: no `useCurrentFrame`. A piece of the motion library needs a frozen moment: wrap it in `<Freeze frame={n}>`.
- Never add them to `src/films.ts`.

## 4. Render and look

```sh
npx tsc --noEmit
node scripts/thumbs.mjs make                                    # all of them, in the film's own shape
python <T>/check.py out/thumbnails/*.jpg --sheet work/small.png # as small as people see them
```

An older film may lack the script. Copy what is missing, and only that, from the `launchxd` skill's `kit` folder: `cp -n "<kit>/scripts/thumbs.mjs" "<kit>/scripts/thumbs.tsx" scripts/` and `cp -n "<kit>/src/kit/thumb.ts" src/kit/`, then import the types from `'../kit/thumb'`. For a video with no project, start one first: `node <kit>/scripts/new-film.mjs <folder>`.

Open every picture large, then the small sheet. Read [the checks](references/thumbnails.md#check). Give `--text x,y,width,height` for the words to have their contrast measured. Fix each `CHANGE`, look at each `LOOK`, and render again.

## 5. Let them choose, then the sizes

Show the three with one sentence each: the idea, and whom it is for. Say which one you would take and why. Do not make other sizes before they chose.

```sh
node scripts/thumbs.mjs make --only face --shapes 9x16,1x1,4x5
```

[sizes.md](references/sizes.md) has what each site covers and crops. Another shape is another layout: move the subject and the words, never squeeze or simply crop. Without a choice, as in a job that runs alone, deliver the three and stop.

The files are in `out/thumbnails/`. In the LaunchXd editor they appear under Export, Thumbnails, where they can be picked and saved.
