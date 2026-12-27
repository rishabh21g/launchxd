# Grading

## Read the numbers

All run from 0 (black) to 1 (white), as the screen gets them. They leave out areas of pure black.

| Number | Usual | When it is off |
| --- | --- | --- |
| black | 0 to 0.08 | higher looks like haze, or is log footage |
| middle | 0.25 to 0.6 | low is dark only if the film was not meant to be |
| white | 0.8 to 1 | low looks dull. 1 over a large area is burnt, and stays so |
| cast, warm | within 0.06 | a lamp or a wrong white balance, or a golden hour worth keeping |
| cast, magenta | within 0.035 | below it is green, nearly always a cheap lamp and nearly always worth fixing |

"Too little grey to tell" means that there is nothing neutral in the picture. Judge the skin and the teeth instead.

## Order

1. **The camera's own LUT**, only for log footage. Ask which profile it was filmed in; never guess. A LUT for another camera makes the wrong colours look intended.
2. **Exposure**, until the face sits well. Do not lift a picture whose windows are burnt already.
3. **White balance**, on something known to be white or grey.
4. **Match shots** of the same place to the best one. Do not match a day to a night, or a screen recording to a face.
5. **Contrast**, a little.
6. **The look**, last and least.

## The values

| | Unchanged | A nudge | Too much for most films |
| --- | --- | --- | --- |
| `exposure` (stops) | 0 | 0.2 | 0.8 |
| `temperature` | 0 | 0.15 | 0.5 |
| `tint` (minus is green, plus magenta) | 0 | 0.1 | 0.4 |
| `contrast` | 1 | 1.06 | 1.25 |
| `blacks`, `whites` | 0 | 0.02 | 0.08 |
| `saturation` | 1 | 1.06 | 1.3 |
| `vibrance` (pale colours first, so skin is safer) | 0 | 0.15 | 0.6 |
| `shadows`, `highlights` ([r, g, b]) | none | 0.01 | 0.05 |
| `lut`, `lut_strength` | none, 1 | 0.4 | 1 for a creative LUT |

## Faces

Skin of every tone lies near the same hue; what differs is how light it is. So bring back a hue that is wrong, and never make a person lighter or darker than they are. That is not a correction. If a look makes the skin orange, green or grey, the look is wrong, not the skin.

## Leave alone

- Low light that was lit that way: a black studio, a concert, a night street.
- Colour that is the subject: a product, a logo, food, art. Its real colour wins over any look.
- Screen recordings and interface. White has to stay white.
- A strong grade that is in the picture already. A second one over it breaks the colours into bands.

A LUT is somebody's work. Use the person's own or one with a licence that allows it, and write down where it came from.
