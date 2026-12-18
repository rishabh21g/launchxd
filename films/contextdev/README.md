# Context.dev: "Every endpoint"

A 20-second ramp-up film for [context.dev](https://context.dev), made with LaunchXd Studio by four agents working in parallel: one for each act and one for the score. A lead agent wrote the contract and ran the review. It is an independent showcase, not a Context.dev production.

All 52 operations in Context.dev's OpenAPI spec appear on screen in order, each given less time than the last: 4 beats, then 2, 1, ½, ¼ and ⅛. Every result forms out of the site's dot field and dissolves back into it. The film then collapses into the mark on the drop at 16.000 s.

- `TREATMENT.md` is the contract: the beat grid, layout, the job of each section and the accuracy rules.
- `brand/BRAND.md` has the colours, type and mark, measured from the site on 2026-12-18.
- `src/common.py` holds the shared layers: the dot field, hero box, mark, headline, route chip and the 52-operation schedule.
- The section modules are `src/open.py` (0–6 s), `src/build.py` (6–12 s), `src/rush.py` (12–16 s) and `src/endcard.py` (16–20 s), with `src/finale.py` as a helper.
- `src/mix.py` builds the score edit, the synthesized effects, the op ticks and the master mux (see `audio/MUSIC.md` and `audio/CUES.md`).

## Rebuild

```sh
uv venv -p 3.12 .venv && uv pip install --python .venv/bin/python numpy scipy skia-python uharfbuzz opencv-python-headless
mkdir -p assets/music && curl -L https://assets.mixkit.co/music/836/836.mp3 -o assets/music/lets-move-836.mp3
.venv/bin/python src/film.py --render out/picture.mp4 --samples 4 --threads 8
.venv/bin/python src/mix.py out/picture.mp4 out/ContextDev.mp4
```

## Credits and limits

- **Music:** "Let's Move" by Michael Ramir C. ([Mixkit Stock Music Free License](https://mixkit.co/license/#musicFree)), edited. The file is not redistributed here. The sound effects were synthesized for the film.
- **Fonts:** Rethink Sans, Doto and JetBrains Mono, all under the SIL OFL (`assets/fonts`).
- **The Context.dev mark** is drawn from the path data in the site's own SVG, unaltered. It is Context.dev's trademark.
- **The interface is a reconstruction** in the site's visual language. The people, companies, news, papers and searches are invented under `.example` domains. The Scrape result is example.com's live text, and the Brand result is context.dev itself.
