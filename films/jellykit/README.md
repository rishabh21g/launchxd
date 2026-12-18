# Jellykit: "Drop anything"

A 30-second launch trailer for [jellykit.site](https://jellykit.site), made with LaunchXd Studio by five agents working in parallel: one per act and one for the score. A lead agent wrote the contract and ran the review. It is an independent showcase, not a Jellykit production.

**One visual rule: everything is a jelly tile.** Jellykit's logo is four coloured tiles. In the film, every file, tool and result is a glossy piece of jelly that squashes when it lands and wobbles back. Files drop into the universal drop and get compressed, merged, cleaned and signed. One tile divides into exactly 552 tools, which sort into the 13 categories and pour into a browser. A file that tries to upload bounces off the window's edge like a membrane. The film ends as millions of tiny browsers rush into the four logo tiles on the drop at 26.000 s.

- `TREATMENT.md` is the contract: the beat grid, layout, the job of each section, the handoffs and the accuracy rules.
- `brand/BRAND.md` has the colours, type and logo geometry, measured from the site on 2026-12-18.
- `src/common.py` holds the shared layers: the jelly tile (`tile`, `wobble`, `squash`), the logo, the browser window, the headline and the ground.
- The section modules are `src/open.py` (0–8 s), `src/wall.py` (8–16 s), `src/local.py` (16–26 s) and `src/endcard.py` (26–30 s).
- `src/mix.py` builds the score edit, the synthesized effects and the master mux (see `audio/MUSIC.md` and `audio/CUES.md`).

## Rebuild

```sh
uv venv -p 3.12 .venv && uv pip install --python .venv/bin/python numpy scipy skia-python uharfbuzz opencv-python-headless
mkdir -p assets/music && curl -L https://assets.mixkit.co/music/942/942.mp3 -o assets/music/be-happy-942.mp3
.venv/bin/python src/film.py --render out/picture.mp4 --samples 4 --threads 8
.venv/bin/python src/mix.py out/picture.mp4 out/Jellykit.mp4
```

## Credits and limits

- **Music:** "Be Happy" by Michael Ramir C. ([Mixkit Stock Music Free License](https://mixkit.co/license/#musicFree)), edited. The file is not redistributed here, and it must not be registered with Content ID. The sound effects were synthesized for the film.
- **Fonts:** Inter and JetBrains Mono, both under the SIL OFL (`assets/fonts`). **Icons:** Lucide 0.460.0, ISC licence (`assets/icons`).
- **The Jellykit mark** is drawn from the geometry and colours of the site's own SVG. It is Jellykit's trademark.
- **The interface is a reconstruction** in the site's visual language, not a screen capture. The photo, PDFs, CSV, people (`.example` domains) and signature are invented. Numbers come from the site: 552 tools, the category counts, 4,000,000+ users, and the 4.2 MB → 980 KB and 12.4 MB → 3.2 MB examples.
- **Review:** the tempo check flagged one accidental lull (12.3–13.9 s), which was refilled with tools working in place. The remaining quiet windows are the intentional result holds and the end card. Nobody has listened to the mix yet.
