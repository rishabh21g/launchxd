# Reading a reference

A style is a set of decisions that repeat. Your job is to name them precisely enough that someone else could make a new film that sits next to the reference and looks like it belongs to the same series, without one frame of it.

## Watch before you measure

1. **At speed with sound, once.** Don't take notes. Afterwards, write the one line: what it feels like and what you remember.
2. **Muted at phone width.** What can you still follow? On X and LinkedIn this is how most people will see your film.
3. **Then the numbers.** Open `DNA.md`, `sheet.jpg`, `opening.jpg`, `palette.png` and `colorscript.png`. Find the shots the numbers point at, and check them against what you felt.
4. **Then frame by frame where it matters.** Look at the hook, the biggest transition and the end. If LaunchXd Studio is installed, its `study.py --every 2 --span A B` lays out every other frame of a passage, and `--pair` shows a join before and after.

## What `dna.py` measures, and what it gets wrong

| Measure | Use it for | Watch out for |
| --- | --- | --- |
| Shots, median length, changes per 10 s | The rhythm of the edit | Dissolves, long wipes and continuous camera moves count as motion, not cuts. A full-frame graphic change counts as a cut, and for pace it should. |
| First change | How fast the hook moves | A change at 0.1 s may be a title card flashing past. Check `opening.jpg`. |
| Longest still hold | How long it lets you rest | Text on screen during a hold is usually the point of the hold. |
| Palette roles | Ground, ink, accent and a second accent | On footage, skin and walls dominate, so pick the roles from the brand moments. Small accents are found separately, so an orange word on black still shows up. `derived` means the role wasn't really in the post. |
| Look | Mode, brightness, contrast, colourfulness, warmth | They're averages over the whole film. A film that flips from dark to light reads as mid. |
| Layout | Empty space, where the detail sits, margins, thirds | Detail means edges, so text and UI count heavily and a soft background counts for little. |
| Sound | Loudness, tempo, onsets, cuts on an onset | Tempo can come out at half or double. A voice-only film has no useful tempo. |
| Words | Words a minute from the platform's subtitles | Auto captions misspell names. It's the pace that matters, not the text. |

## The layers to write down

Write them in `STYLE.md`, made by `style.py init` from [the template](../assets/style-template.md). Give exact values where you can.

1. **Format.** Shape, rate, length, and sound on or off. Do captions belong to the design, or are they the platform's?
2. **Flow.** The beat map: one row per beat (a job), not per shot. Several shots can serve one beat. Name the jobs: hook, tension, reveal, proof, turn, payoff, ask, sign-off. Note how long each beat runs as a share of the film. That share is what you carry over, more than the seconds.
3. **Colour.** The roles, and *how they are used*. Does the accent sit only on the key word? Does the ground flip at the reveal? Is footage graded toward the palette?
4. **Type.** Family (by eye: geometric or grotesque sans, serif, mono, rounded, condensed), weight, case, tracking, ink height as a share of the frame height, lines per screen, words per line, alignment, position. How words arrive (cut on, slide, mask, per word, per letter) and leave.
5. **Layout.** Margins, grid, where the subject sits, how much empty space there is, safe zones.
6. **Motion.** Easing (snappy expo-out, soft sine, springy overshoot), typical speed, camera, entrances and exits. Every kind of transition, with a count.
7. **The signature device.** The one move you'd recognise it by: a word that becomes the next shot's object, a hard flip to white on every number, a zoom through the UI. Name it in one sentence. It's what makes your film read as "in that style".
8. **Texture.** Grain, blur, glow, shadows, corner radius, strokes, the kind of photography, 2D or 3D, UI chrome.
9. **Sound.** Genre and energy of the music, where it drops and where it stops, the effects palette, the voice (who, pace, how close to the mic), and whether cuts sit on beats.
10. **Copy voice.** Words per screen, tone, punctuation, numbers, emoji, and what the post's caption does.

## Sorting what to carry over

Fill **Keep, change, never** at the bottom of `STYLE.md`:

- **Keep** is the grammar: format, flow shape, pace, palette roles, type feel, layout, motion grammar, the signature device and the shape of the sound.
- **Change** is everything specific to the user: product, words, footage, screens, mark, music recording and voice.
- **Never** is the reference's material: frames, footage, music, voice, logo, name, characters, mascots, exact lines and any custom illustration.

Then fill `style.json` with the values a renderer needs (`style.py check` lists what's still empty), and export the theme.

## When there are several references

Study each one into its own folder. Write down what they share. That's the style. Where they disagree, ask the user which one wins, or take the clearest example of each layer and say where each layer came from. Never average two palettes into mud. Pick one ground and one accent.
