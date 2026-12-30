# The LaunchXd mark

Cue, the character on the website: a play wedge with eyes, inside the four corner brackets of a viewfinder.

- **The brackets** are the frame a film is made in, and Cue's hands. They are ink.
- **Cue** is the film starting. The body is flare, the eyes are dark.

## Files

| File | Use |
|---|---|
| `mark-light.svg`, `mark-dark.svg` | the mark, for light and dark grounds |
| `lockup-light.svg`, `lockup-dark.svg` | mark and name; the name is outlined, no font needed |
| `lockup-light.png`, `lockup-dark.png` | the same, transparent, 193 px high |
| `favicon.svg`, `mark-16.png`, `mark-32.png` | Cue without the brackets, for browser tabs |
| `mark-512.png`, `mark-512-dark.png` | transparent, for light and dark grounds |
| `avatar.png` | 400 x 400, the dark mark on an ink square, safe to crop round |
| `x-header.png` | 1500 x 500 |

## Drawing

On a 120-unit box, the same drawing as `src/components/cue/cue.tsx` on the website, at rest:

- **Brackets.** Four corners, drawn as a line 7 units thick with round ends. The top-left one runs from (8, 30) to
  (8, 8) to (30, 8), its corner rounded by 6 units. The other three are mirror images.
- **Body.** A triangle with points at (40, 37), (85, 60) and (40, 83), with an outline 24 units thick and round
  corners in the same flare.
- **Eyes.** Two upright ellipses, 9 units wide and 17 high, centred at (46, 58) and (64, 58).

The favicon leaves the brackets out: at 16 px they are under a pixel thick, and Cue alone fills the tab and
reads on light and dark ones. `editor/public/mark.svg` is a copy of `mark-dark.svg`, and
`editor/public/favicon.svg` of `favicon.svg`. The website keeps its own copies.

| Colour | Hex |
|---|---|
| Ink (the brackets) | `#0D1012` |
| Paper (the brackets on dark grounds) | `#FCFDFE` |
| Flare (the body) | `#FF5B2E` |
| Eyes | `#141414` |

Violet is no longer part of the mark.

## Wordmark

The name is "LaunchXd": "Launch" in Schibsted Grotesk Medium (500), tracked -0.035 em, and "Xd" in Source Serif 4
Italic, with capitals 1.06 times as high so both look the same size. Both fonts are under the SIL Open Font
License, and the name is outlined to paths. In a lockup the name's cap height is half the mark's height, the caps
are centred on the mark, and the name starts a quarter of the mark's width after the mark's box. The
lockup files carry 24 units of clear space on every side.

## Type

- **Headings:** Schibsted Grotesk Medium, tracked about -0.035 em.
- **The accent:** Source Serif 4 Italic at 1.04 times the size, on one word of a heading, two at most.
- **Reading text and controls:** Schibsted Grotesk.
- **Code, times and small labels:** Geist Mono.

## Use

Keep the body flare and the eyes dark. Draw the brackets in ink on light grounds and in paper on dark ones. Leave
clear space of at least one bracket's thickness around the mark. Do not rotate the mark, point Cue
anywhere but right, or move Cue outside the frame.
