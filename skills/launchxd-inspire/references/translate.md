# Carrying the style over

Same grammar, new sentence. A viewer who knows the reference should feel the family resemblance in the first two seconds, and should never see a frame, a sound or a line they've seen before.

## Borrow, adapt, never

| Borrow freely | Adapt to the user | Never take |
| --- | --- | --- |
| Frame shape, length, pace and the shape of the flow | The beat jobs, filled with the user's story | Frames, footage, screenshots or illustrations from the post |
| Palette roles and how they're used | The accent, if it's the reference's brand colour and the user has their own (ask) | Their logo, name, wordmark, mascot or characters |
| Type feel: class, weight, case, size, placement | The family: an open look-alike, unless the user licenses the original | Their exact lines, slogans or caption text |
| Motion grammar, easing, transitions and the signature device | The objects that move: the user's product, UI and data | Their music recording, voice, or a sound-alike of a famous track |
| The shape of the sound: tempo, drops, cut-on-beat density | A track with that tempo and energy from an allowed source | Anything that would make people think the reference's maker made it |

When the reference belongs to the user (their own earlier post or brand), they can reuse their own material. Confirm that it's theirs.

Don't make the user's film pass as the reference brand's. Keeping the reference's colours is fine. Keeping its colours, type and layout *together with* their product category and a similar name or mark is trade dress, so change at least one of those.

## Map the flow

Make a table in `BEATS.md`: the reference's beats on the left, the user's beats on the right.

| # | Reference: job, share of the film | Ours: what fills it | Our time |
| --- | --- | --- | --- |
| 1 | hook, 0–8% | the product's result, shown first | 0.0–2.0 |
| 2 | tension, 8–25% | the old way, three quick frustrations | 2.0–6.0 |

- Keep the number of beats, their order and each one's share of the running time. Scale to the user's length when it differs, and keep the median shot length (`style.json` → `pace`).
- Keep where the signature device fires, for example "on the reveal" or "on every number".
- If the user's story has a beat the reference lacks, borrow the closest beat's treatment. Don't invent a new visual language for it.
- Rewrite the words from scratch in the reference's copy voice: the same words per screen and tone, with new content.

Show the user a short style card before building: the palette, the type pick, three reference frames beside three sketches or stills of ours, and the beat map. Skip this only when they asked you to go straight through.

## Make each layer

- **Palette.** `style.py export style.json --out theme/` writes `theme.css`, `theme.ts` (Remotion and React), `talking-head.json` (merge its `theme` and `size` into `edit.json`) and a swatch card. Use the roles the way the reference does. If the accent only touches the key word there, only touch the key word here.
- **Type.** Name the open look-alike in `style.json` → `type.lookalike`. Typical pairs: Helvetica or Neue Haas → Inter or Inter Tight. Circular → Manrope or Figtree. SF Pro → Inter. Gilroy or Gotham → Montserrat or Outfit. Druk or other condensed display faces → Anton or Bebas Neue (only if the reference really is condensed). GT America → Geist. Mono → JetBrains Mono or Geist Mono. Get it with LaunchXd Assets: `python <A>/fetch.py font "Inter Tight"`. Match the ink height (cap height as a share of the frame) and the tracking, not the point size.
- **Layout.** Use the margins from `style.json` → `layout.margins_pct`. Put the detail where the reference puts it (`centre`), and leave as much empty space.
- **Motion.** Write the easing as a curve and a duration, and use it everywhere. A film reads as one style mostly because its easing stays the same.
- **Sound.** Pick music by tempo (±5%) and energy from LaunchXd Assets or Studio's listening tools, never the reference's track. If the reference cuts on beats (`cuts_on_onset` ≥ 0.5), cut on yours. Match the loudness and stay under −1 dBTP.

## Choose the engine

| The reference is mostly… | Build with |
| --- | --- |
| Motion graphics, kinetic type, animated UI, product film | **LaunchXd Studio** (any renderer), or the **LaunchXd Remotion kit** if the project is React or Remotion |
| A person talking to camera with cards and cutaways | **LaunchXd Talking Head**, with `theme/talking-head.json` merged into `edit.json` |
| A carousel or a still | The same renderer, writing stills at the reference's size. Or a film in the carousel's look, if the user wants motion. |

Read that skill's SKILL.md before building. This skill decides *what it should look like*. The other skill makes it.

## Check it against the reference

```sh
python <I>/match.py study/<ref>/dna.json out/film.mp4 --out work/match
```

- **✗ frame or length.** Fix it before anything else. The platform shape is part of the style.
- **✗ colour.** Find where the off colour comes from with `colorscript.png` from `dna.py` run on your film. Usually it's a stray UI screenshot or an ungraded photo.
- **✗ pace.** Either the median shot is too long (add changes inside a beat) or the first change is late (open in action).
- **✗ copied frames.** Replace that material with the user's own or something you make. This is never a judgement call.
- **~ near** is often right. Fix only what you can see side by side at normal speed in `side-by-side.jpg`.

Then watch the reference and the film one after the other, at speed, then muted. Do they look like the same series? Does ours say something the reference never said? Both answers should be yes.

## Hand it over

Deliver the film first. Then the project with `STYLE.md`, `style.json`, `theme/`, `BEATS.md` and the credits. In the notes, write "Style inspired by <link>". Keep `refs/` and `study/` frames private. They're gitignored for that reason.
