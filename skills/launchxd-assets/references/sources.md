# Open sources by asset type

Every licence below was checked against the source's own terms. Terms can change, so read the item's own page again before a release. "Script" means `fetch.py` can fetch it directly. "By hand" means you download the file yourself and record it with `fetch.py get URL --license ... --page ...`, or with `get FILE_URL` when the source gives a direct link.

## Fonts

| Source | Licence | How |
| --- | --- | --- |
| [Google Fonts](https://fonts.google.com) | OFL 1.1, a few Apache 2.0 or UFL | Script: `font "Family Name"`. Downloads every TTF in the family, plus its licence text. |
| [Fontsource](https://fontsource.org) | Mostly OFL. Check each family. | By hand, or `npm install @fontsource/<family>` in a web project. |
| [The League of Moveable Type](https://www.theleagueofmoveabletype.com) | OFL | By hand. |

Ship the licence text with any font file you share. Fonts never need on-screen credit. Check the weight, character coverage and figures with the Studio's `lettering.py --specimen` before you build type on a face.

## Icons

| Set | Licence | `icon` set names | Browse |
| --- | --- | --- | --- |
| Lucide | ISC | `lucide` | https://lucide.dev/icons |
| Tabler Icons | MIT | `tabler`, `tabler-filled` | https://tabler.io/icons |
| Heroicons | MIT | `heroicons`, `heroicons-solid` | https://heroicons.com |
| Phosphor | MIT | `phosphor`, `phosphor-fill` | https://phosphoricons.com |
| Material Symbols | Apache 2.0 | By hand | https://fonts.google.com/icons |

Icon names are the set's own names (`arrow-right`, `magnifying-glass`). A name that doesn't exist is reported, along with the set's browse page.

## Brand marks

| Source | Licence of the file | How |
| --- | --- | --- |
| [SVG Logos](https://svglogos.dev) (gilbarbara/logos) | CC0 | Script: `logo <brand>`. Tries the `-icon` mark first, then the full logo. |
| [Simple Icons](https://simpleicons.org) | CC0 | Script fallback. One colour only. Use it as a last resort. |
| [svgl](https://svgl.app) | MIT | By hand. Has light and dark files. |
| The brand's press or brand page | Brand guidelines | By hand: `get URL --license brand-guidelines --page PRESS_PAGE --kind logo`. |

Compare the file with the brand's current site icon before you use it. Collections can keep a retired mark. Every mark is a trademark: use it only to name the product.

## Photos and art

| Source | Licence | How |
| --- | --- | --- |
| [Openverse](https://openverse.org) (Flickr, Wikimedia, museums, StockSnap ...) | CC0 or PDM by default. CC BY with `--allow-credit`. | Script: `search "..." --kind image [--large]`. |
| [Wikimedia Commons](https://commons.wikimedia.org) | Per file | Openverse indexes it. By hand for a specific file: read the licence on its file page. |
| [NASA Image and Video Library](https://images.nasa.gov) | Mostly public domain | By hand. Leave out NASA insignia, people's likenesses used as endorsement, and material credited to other parties. |
| [The Met](https://www.metmuseum.org/art/collection), [Art Institute of Chicago](https://www.artic.edu/collection) open access | CC0 | By hand. Only works marked open access. |
| [Unsplash](https://unsplash.com/license), [Pexels](https://www.pexels.com/license/), [Pixabay](https://pixabay.com/service/license-summary/) | Their own licences: free for commercial use, no credit required | By hand. You can't sell the picture unaltered or imply endorsement by the people or brands in it. |

## Textures, HDRIs and 3D

| Source | Licence | How |
| --- | --- | --- |
| [Poly Haven](https://polyhaven.com) | CC0 | Script: `search "..." --kind texture` or `--kind hdri`, then `get <n> --res 2k`. A texture downloads its colour, normal (GL), roughness, AO and displacement maps. A 3D model: `--kind model`, then `get <n> --res 1k` (glTF, its .bin and its textures). |
| [ambientCG](https://ambientcg.com) | CC0 | By hand. The downloads are zip archives: unzip each into its own folder. |
| [Kenney](https://kenney.nl/assets) | CC0 | By hand. Has UI, game art, 3D and sound packs as zip archives. |

## Sound effects

| Source | Licence | How |
| --- | --- | --- |
| [Freesound](https://freesound.org) via Openverse | Per sound. CC0 by default. | Script: `search "..." --kind audio` gets the MP3 preview. For the full-quality file, use a free account, download it by hand and record it with `get`. |
| [Kenney audio packs](https://kenney.nl/assets?q=audio) | CC0 | By hand. UI clicks, impacts and interface sounds. |
| [BigSoundBank](https://bigsoundbank.com/licenses.html) | Its own free licence. Credit the author from the recording page. | By hand, with `--credit`. |
| [Sonniss GDC bundles](https://sonniss.com/gameaudiogdc) | Royalty-free under their own terms. Not an open licence. | By hand. Read the bundle's licence and record it with `--license` only if it matches one the script accepts. Otherwise keep it out. |

## Music

| Source | Licence | How |
| --- | --- | --- |
| [Loyalty Freak Music](https://loyaltyfreakmusic.com) | CC0 | By hand. Some links lead to albums: find the named track. |
| [Scott Buckley](https://www.scottbuckley.com.au/library/using-this-music/) | CC BY 4.0 | By hand, with `--allow-credit --credit "'Title' by Scott Buckley – released under CC-BY 4.0. www.scottbuckley.com.au"`. |
| [Kevin MacLeod / incompetech](https://incompetech.com/music/royalty-free/licenses/) | CC BY 4.0 | By hand, with `--allow-credit` and the exact credit form incompetech gives. |
| [Musopen](https://musopen.org) / [Internet Archive Musopen set](https://archive.org/details/musopen-lossless-dvd) | Public domain recordings, checked per file | By hand. Verify the movement and the performers of the specific file. |
| [Free Music Archive](https://freemusicarchive.org), Openverse audio (Jamendo, ccMixter) | Per track | Script search covers part of it. Refuse NC, ND and SA tracks. |

The Studio's `references/catalog.json` already holds a shortlist of tracks with checked rights, and `sound.py` ranks them against the film. Start there, then come here for anything else.

## Never

- Don't use generated images or sounds offered as stock unless the brief asks for them. Read the source's AI label.
- Don't work around a login, key, paywall or bot check. Use a source that allows scripts, or ask the user to download the file.
- Don't use files from a search engine's image results, a video platform or a social post without their own licence page.
- Don't put private reference material in the film or in a public repository.
