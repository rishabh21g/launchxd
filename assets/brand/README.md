# The LaunchXd mark

A viewfinder: four corner brackets framing a play wedge.

- **The brackets** are the frame a film is made in. They are ink.
- **The play wedge** is the film starting. It is flare.

## Files

| File | Use |
|---|---|
| `mark-light.svg`, `mark-dark.svg` | the mark, for light and dark grounds |
| `lockup-light.svg`, `lockup-dark.svg` | mark and name; the name is outlined, no font needed |
| `lockup-light.png`, `lockup-dark.png` | the same, transparent, 193 px high |
| `mark-16.png`, `mark-32.png` | favicon sizes |
| `mark-512.png`, `mark-512-dark.png` | transparent, for light and dark grounds |
| `avatar.png` | 400 x 400, the dark mark on an ink square, safe to crop round |
| `x-header.png` | 1500 x 500 |

## Drawing

On a 100-unit box, which is a 16 px grid of 6.25-unit cells, so the favicon stays sharp:

- **Brackets.** Four L-shaped corners, 6.25 units in from each edge. Each bracket is 12.5 units thick
  (2 px at 16 px) with arms 31.25 units long (5 px), so the top-left one runs from (6.25, 6.25) to
  (37.5, 37.5). The outer corner is rounded by 4 units, the arm ends by 2, the inner corner by 1.5.
  The other three are mirror images.
- **Play wedge.** A triangle with points at (36.14, 29.69), (72.71, 50) and (36.14, 70.31), each
  corner rounded by 4.5 units. It sits slightly right of centre so it looks centred.

| Colour | Hex |
|---|---|
| Ink (the brackets) | `#0D1012` |
| Paper (the brackets on dark grounds) | `#FCFDFE` |
| Flare (the play wedge) | `#FF5B2E` |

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

Keep the play wedge flare. Draw the brackets in ink on light grounds and in paper on dark ones. Leave
clear space of at least one bracket's thickness around the mark. Do not rotate the mark, point the
wedge anywhere but right, or move the wedge outside the frame.
