---
name: launchxd-color
description: Colour correct and grade a video, or decide that it needs none - measure exposure, contrast, clipping, colour casts, skin and shots that do not match, fix what is wrong, then lay a restrained look over it (natural, clean, warm, cool, punchy, soft, mono, or the person's own LUT). Works on any ordinary video file and on films made with the LaunchXd kit, and always writes a new file. Use when footage looks dark, flat, grey, too yellow, too blue or green, when shots from different cameras should match, when a video should feel warmer, cooler or more cinematic, or when a LUT has to be applied.
license: MIT
compatibility: Python 3.10+, NumPy and FFmpeg 6+. Works offline.
---

# LaunchXd Colour

Correct first, then a look, and **leave good footage alone**. Most video from a good camera or phone needs nothing, and a dark or golden picture is often what somebody lit on purpose. "No grade needed" is a finished job.

**The scripts measure; you look.** A number can say that a wall leans yellow. It cannot say whether that is a bad lamp or a sunset. Open the before and after picture every time, and judge the face first.

Below, `<C>` is this skill's `scripts` folder. Check once: `ffmpeg -version` and `python3 -c "import numpy"`. If NumPy is missing, install it in the film's own `.venv`, never into the system.

## 1. Measure

```sh
python <C>/measure.py film.mp4
```

`LOOK` lines are places to look at, not orders. Then look at frames from the start, the middle, the end and every place it names. Decide in one sentence what is wrong, or that nothing is. [grading.md](references/grading.md) says how to read the numbers.

## 2. Choose the way

| The film | How |
| --- | --- |
| A kit film of someone's own video (`src/films/main/look.ts`) | `LOOK.grade`: `brightness`, `contrast`, `saturation` (1 is unchanged) and `warmth` (-1 to 1). The sliders, undo and saved styles go on working. **Start here, and nearly always end here.** |
| The same, but it needs what those four cannot do: a green cast, one shot that does not match, a LUT | Bake the correction to a new file beside the clip, then set `LOOK.grade` back to neutral |
| Any other video | Bake to a new file |

Titles, captions and product screens keep their own colours. Never grade a film that is all interface or motion graphics.

## 3. Try it on stills

```sh
python <C>/grade.py film.mp4 --set exposure=0.3 --set temperature=-0.2 --look clean --stills 2,9.5,31 --out work/grade.png
```

Before is on the left, after on the right. Take a frame from every kind of light in the film. If you cannot tell at a glance which side is better, use no grade.

## 4. Bake it

```sh
python <C>/grade.py --recipe grade.json --plan
python <C>/grade.py --recipe grade.json
```

```json
{
  "video": "film.mp4",
  "out": "out/film-graded.mp4",
  "correct": { "exposure": 0.25, "tint": 0.1 },
  "look": "clean",
  "shots": [{ "from": 12.4, "to": 18.0, "temperature": -0.15 }]
}
```

A shot's values are added to `correct`, and the look goes over both. The script keeps the size, frames, frame rate and sound, checks that it did, and refuses to replace a file. Always bake from the original, never from a graded copy.

**For a kit film** write to `public/footage/clip-graded.mp4` and change only `src` in `SOURCE` (`src/films/main/cut.ts`) to `'footage/clip-graded.mp4'`. Times, words and layers stay right, and an undo brings the original back. Choose another name for a second try. Never touch `clip.mp4` or `footage/`.

## 5. Hand over

Say what was wrong, what you changed and what you left alone, in plain words. Ask for one look on a phone, where most people will watch it. Without a terminal, set `LOOK.grade` from the pictures in `footage/` and say that nothing was measured.
