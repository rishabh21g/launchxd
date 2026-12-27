---
name: launchxd-assets
description: Find and download open-licence assets for a film or motion project - fonts, icons, brand marks, photos, sound effects, music, textures, HDRIs and 3D models - from open-source and public-domain collections, and keep a licence record with credits. Use when a film needs a file it does not have yet, when the brief asks for real logos, a typeface, stock photos, footage, sound or music, or when the credits for downloaded material need to be written or checked.
license: MIT
---

# LaunchXd Assets

Every file a film shows or plays is code, the user's own material, or a download whose licence you have read and recorded. This skill gets the third kind safely: from open collections, under licences that let a finished film be published, with a record that travels with the project.

Prefer, in order: the user's own material, something built in code, then a download. A download earns its place only when it is the real thing (the product's actual logo, a real typeface, a recorded sound) or something code cannot credibly make.

## The script

`scripts/fetch.py` uses the Python standard library only. Run it from the film project, or pass `--project <film>`. Below, `<A>` means this skill's `scripts` folder.

```sh
python <A>/fetch.py font "Inter"                         # Google Fonts family + its licence file
python <A>/fetch.py icon lucide search arrow-right       # lucide, tabler, heroicons, phosphor (+ -filled / -solid / -fill)
python <A>/fetch.py logo figma slack linear              # real brand marks, full colour first
python <A>/fetch.py search "soft whoosh" --kind audio    # Openverse audio (Freesound, Jamendo, ...)
python <A>/fetch.py search "fog forest" --kind image --large
python <A>/fetch.py search "concrete" --kind texture     # Poly Haven, also --kind hdri and --kind model (glTF)
python <A>/fetch.py get 2,5                              # download results 2 and 5 of the last search
python <A>/fetch.py get 1 --res 4k                       # Poly Haven size (texture maps or HDRI)
python <A>/fetch.py get URL --license cc0 --page PAGE --kind music --title "..." --author "..."
python <A>/fetch.py credits                              # write CREDITS.md
python <A>/fetch.py check                                # files, hashes and licences still match?
```

Files land in `<film>/assets/<kind>/`. Each one gets an entry in `<film>/assets/sources.json` with its source page, author, licence, SHA-256 and, if owed, the exact credit line. Exit code 1 means something was not found. Exit code 2 means a refusal or an error, and the message says why.

## Licence rules

- **Taken as is:** CC0, public domain, OFL, Apache 2.0, MIT, ISC, UFL, and the Unsplash, Pexels and Pixabay licences.
- **Taken with a credit:** CC BY (any version), only with `--allow-credit`. The credit line goes into the record. Show it with the film.
- **Always refused:** share-alike, non-commercial, no-derivatives and unknown licences. A launch film is a commercial adaptation, so these can bind or block it.
- **Read the licence on the file's own page,** not on the collection's home page. One collection can mix licences, and a search index can be out of date. For `get URL`, state what that page says.
- **Logos are trademarks** whatever the licence of the file. Show a mark unaltered and only to name its product, never as an endorsement. If no open file exists, download the brand's own SVG from its press page with `--license brand-guidelines`. Never redraw a mark.
- **People and places:** a public-domain photo can still show a person, a private building or a logo. Avoid them unless the brief needs them.

## How to choose

1. **Look before you download.** `search` prints each result's page. Open the page, check the picture or listen to the sound, and confirm the licence. Then `get` the few you will use. Don't download a whole page of results.
2. **Pick a quality that fits the film.** Use 1920 px or wider for a full-frame still. Openverse audio from Freesound is an MP3 preview. For a sound you feature, download the full file from Freesound with a free account, then record it with `get URL`.
3. **Match the set.** Use one icon family per film, at one stroke weight. Use one sans family for the words unless the brand has its own. Give sounds from different sources a common level and tail before mixing.
4. **Keep downloads out of git.** Media stays in the film project. This repository's CI rejects any committed audio or video.

See [sources.md](references/sources.md) for every collection by asset type: what it holds, its licence, how to fetch from it, and the cases this script does not cover (Kenney packs, ambientCG, Fontsource, music libraries).

## Hand-off

Before delivery, run `check`, then `credits`. Put every "Credit owed" line in the end card or the video description, as the source asks. Name any file you couldn't fetch, and explain what you used instead.

With LaunchXd Studio, register music and sound in its library too (`sound.py add ... --credit --terms --source`). Copy those values from `sources.json`. With the LaunchXd Remotion kit, its own `logos.mjs`, `assets.mjs` and `sfx.mjs` already fetch and record into the kit's layout, so prefer those there.
