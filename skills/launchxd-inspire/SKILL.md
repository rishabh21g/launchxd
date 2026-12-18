---
name: launchxd-inspire
description: Take a post from YouTube, X, LinkedIn or Instagram as inspiration and make a new film or carousel with the same flow and look - its pacing, beat structure, colours, type, layout, motion and sound - for the user's own product or story. Use when someone shares a link (or a downloaded clip) and asks for something "like this", "in this style", "with this vibe", or wants a reference's colours and aesthetic carried over. It downloads the post, measures its style, writes a style bible and theme files, then builds with LaunchXd Studio, Talking Head or the Remotion kit and checks the result against the reference.
license: MIT
compatibility: Python 3.10+, NumPy, FFmpeg 6+. Downloads use yt-dlp (on PATH, as a Python module, or through uvx or pipx). The fallback uses the standard library. Building the film uses whichever LaunchXd skill fits.
---

# LaunchXd Inspire

Someone shows you a post and says "make ours like this". **Carry over the grammar and never the material.** Keep the format, flow, pace, palette, type, layout, motion and the shape of the sound, so the new film looks like it belongs to the same series. Fill it with the user's product, words, footage, music and mark, so it never repeats a frame, a sound or a line.

Deliver the film, `STYLE.md`, `style.json`, the `theme/` files, `BEATS.md` and the credits. Below, `<I>` means this skill's `scripts` folder. Run everything from the film folder.

## 1. Get the post

```sh
python <I>/grab.py <link>                       # YouTube, X, LinkedIn, Instagram or any page with a video
python <I>/grab.py <link> --cookies chrome      # Instagram and some LinkedIn posts want a login
python <I>/grab.py ~/Downloads/clip.mp4 --link <link>   # the user saved it by hand
```

It saves the movie or pictures, the caption, subtitles and `source.json` into `refs/<platform>-<id>/`, which is gitignored. [platforms.md](references/platforms.md) covers what each platform allows, what to do when a download fails, and each platform's shape and safe zones. Never get around a paywall, a private account or DRM.

Several links means several references. Study each, then write down what they share ([reading.md](references/reading.md#when-there-are-several-references)).

## 2. Watch, then measure

Watch it once at speed with sound, then once muted at phone width. Write one line on what it feels like. Then:

```sh
python <I>/dna.py refs/<post> --out study/<post>
```

`DNA.md` has the format, the shot list, the pace (median shot, first change, changes per 10 s, longest hold), the palette with roles (ground, ink, dim, accent), the look, the layout (empty space, where the detail sits, margins) and the sound (loudness, tempo, cuts on beats). Look at `sheet.jpg`, `opening.jpg`, `palette.png` and `colorscript.png` until the numbers and your eye agree. [reading.md](references/reading.md) says what each measure is good for and where it misleads.

## 3. Write the style bible

```sh
python <I>/style.py init study/<post>/dna.json     # style.json + STYLE.md with the measured parts filled
python <I>/style.py check style.json               # contrast, and the fields you still need to read by eye
```

Fill in what only your eye can read: the type and its open look-alike, how words enter, the easing, every transition with a count, **the signature device** (the move you'd recognise it by), texture, music, copy voice and **the flow**, one row per beat with its job and its share of the film. Then fill **Keep, change, never**. [reading.md](references/reading.md) covers each layer.

## 4. Translate it to the user's story

Map the reference's beats onto the user's story in `BEATS.md`. Keep the number of beats, their order, each beat's share of the running time and where the signature device fires. Write fresh words in the reference's copy voice. Read [translate.md](references/translate.md) for the borrow, adapt and never table, look-alike fonts, and when the reference's accent should give way to the user's brand.

Unless the user said to go straight through, show them a short style card before building: the palette, the type, three reference frames beside three of ours, and the beat map.

```sh
python <I>/style.py export style.json --out theme/   # theme.css, theme.ts, talking-head.json, palette.png
```

## 5. Build with the right engine

- **Motion graphics, kinetic type, animated UI, a product film:** LaunchXd Studio, or the LaunchXd Remotion kit for React and Remotion projects. Import `theme/theme.ts`, or read `style.json`.
- **A person talking to camera:** LaunchXd Talking Head. Merge `theme/talking-head.json` into `edit.json`.
- **A carousel or a still:** the same renderers, writing frames at the reference's size, one per slide.

Read that skill's SKILL.md and follow it for the build, the sound and the review. Get fonts, icons, photos and music through LaunchXd Assets. Choose music by the reference's tempo (±5%) and energy, never its track. If those skills aren't installed, build with whatever renderer the project already uses, and keep the theme values.

## 6. Check it against the reference

```sh
python <I>/match.py study/<post>/dna.json out/film.mp4 --out work/match
```

Each row reads ✓ close, ~ near or ✗ off: frame, length, each palette role, colours not in the reference, mode and look, pace and its shape over time, empty space, where the detail sits, loudness, tempo and cuts on beats. It also searches the film for **near-copies of reference frames, which must always go**. Fix every ✗ you can see in `side-by-side.jpg`. A ~ is often right.

Then watch the two films one after the other, at speed and then muted. They should look like the same series, and ours should say something the reference never did. Check the facts, names and numbers in ours, then hand over as [translate.md](references/translate.md#hand-it-over) describes. Keep `refs/` and the `study/` frames private.
