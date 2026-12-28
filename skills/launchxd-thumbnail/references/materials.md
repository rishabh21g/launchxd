# Materials

What the film already has comes first. Take from here only what the idea needs and the film lacks. Everything goes into `public/` with its licence record (`launchxd-assets`).

| Need | Take | Mind |
| --- | --- | --- |
| A product's mark | `public/logos`, then `scripts/logos.mjs`; drawn with `BrandTile` | unaltered, only for a product that the video covers, never as if it endorsed the video |
| A product's screen | rebuild one part from its own type, greys and icons, as the film's scenes do | no invented result shown as proof |
| Small icons | `Icon` (Lucide) from the kit | one line weight |
| An object | the film's `public/icons`; [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) (MIT); a CC0 model through `scripts/models.mjs` and `ModelView` | Fluent's 3D pictures are 256 px: beside the hero, never the hero |
| A device | `Phone`, `Laptop` and `Window` from the kit; the frames of [Magic UI](https://github.com/magicuidesign/magicui) (MIT) | only if the device matters |
| A photograph | the film's footage, then `scripts/assets.mjs` | see [looks.md](looks.md) for the grade |
| Paper, tape, card | [ambientCG](https://ambientcg.com) (CC0) | only if the film has a paper look |
| A hand-drawn mark | the kit's pen marks, inside a `Scene` | one, on the thing that matters |

Leave out OpenMoji (share-alike) and BRIA's background model (not free for commercial use).

## Type, when the video has none of its own

A film's own family always wins, then the font of the product it is about. Only a video without either gets one chosen for its subject. All of these are open fonts on Google Fonts:

| The video is | Headline | Beside it |
| --- | --- | --- |
| a tutorial, loud | Anton | Inter |
| a product launch | Bricolage Grotesque | Geist |
| a founder's story | Instrument Serif | Inter |
| about money, a warning | Archivo Black | Geist Mono |
| a documentary | Newsreader | Inter |
| for developers, retro | Silkscreen | Geist Mono |

`ThumbWords` stops with an error when its font is not loaded, so a wrong typeface cannot slip through.

## If someone wants to go on in Canva or Photoshop

Give them the finished picture, the cutout and the empty room as separate files. Rebuilding it in Canva or Adobe through a connector needs their account and uploads their pictures: offer it only when they ask, and upload nothing without a yes.
