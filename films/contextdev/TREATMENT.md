# Context.dev: "Every endpoint" (20 s ramp-up, treatment)

**Independent showcase**, not a Context.dev production. Every visual is original: code-drawn UI in the site's language, the official mark drawn from the site's own SVG path data (unaltered geometry and colour), and invented example content.
**Format:** 1920 × 1080, 60 fps, 20.000 s (1200 frames), H.264 Rec.709, AAC 48 kHz. There is no voice-over, so the film must read on mute.
**Brief (user):** "context.dev — a 20 s film with original assets, showing each endpoint they provide, a ramp-up video, following the landing page's aesthetics and colour."

**Human sentence:** Context.dev is one API that gives AI agents the web: scrape, map, crawl, search, answer, brand, people, companies, news, papers, files, batches, monitors. All 52 endpoints, one key.

## Look (from context.dev, 2026-12-18; see brand/BRAND.md and brand/ref/*.png)
- Near-black page ground `#0C0C0D`. **Diagonal bands of dots** (hollow rings and filled dots, some bright `#2563EB`) drift across the edges; the centre is calm. `common.background(c, f, ENERGY(f))` draws this, so it is identical across sections.
- Brand blue `#2563EB`. Hero panel: `#1C2D55` rounded panel with a dotted ring, bright `#5182EF` inner border, ink field, tab strip **Search / Scrape / Answer / Map / Brand**, blue arrow button. `common.hero_box(...)`.
- Type: **Rethink Sans** (display + body; Medium 500 for headlines), **Doto** dot-matrix for data/numbers (the site's `--font-data`), JetBrains Mono for code (the site uses ui-monospace). Code colours: GitHub dark (`CODE_*` in common).
- White pill buttons with black text ("Start for free"). Calm, precise, engineered. No gradients-as-decoration, no 3D, no particles that aren't grid dots, no devices, no stock.

## Visual rule: the web is dots; Context.dev gives them structure
The dot field is the raw web. **Every endpoint's result is built from field dots**: dots lift off the grid (they live on the 16 px PITCH grid, `cell_xy` / `nearest_cell`), travel, and snap into the result's structure (Markdown lines, a URL tree, ranked links, JSON, a palette, a person card, a progress grid...), then the result resolves into crisp UI. When an endpoint finishes, its result **dissolves back into dots** that rejoin the bands, and the next result forms from them. Results never just fade or slide in: they condense from dots and return to dots.

## The ramp (the whole structure)
120 BPM, beat = 30 frames exactly, bar = 120 frames. One endpoint per slot; slots shrink every bar:

| Bar | Frames | Per endpoint | Endpoints (op #) | Headline (one place to read) |
|---|---|---|---|---|
| 1 | 0–120 | 4 beats | Scrape (1) | Scrape any page. |
| 2 | 120–240 | 2 beats | Map (2), Crawl (3) | Map it. / Crawl it. |
| 3 | 240–360 | 2 beats | Search (4), Answers (5) | Search it. / Ask it. |
| 4 | 360–480 | 2,1,1 beats | Brand (6), Brand autocomplete (7), Prefetch (8) | Know any brand. |
| 5 | 480–600 | 1 beat | Enrich person (9), Search people (10), Search companies (11), Search news (12) | People. / Companies. / News. |
| 6 | 600–720 | ½ beat | Scholar (13), Parse (14), Batch (15), Monitor (16), NAICS (17), SIC (18), Run monitor (19), Monitor changes (20) | Papers. Files. Batches. Monitors. (one word each, replacing) then none |
| 7 | 720–840 | ¼ beat | ops 21–36 stream | Every endpoint. |
| 8a | 840–900 | ⅛ beat | ops 37–52 stream | One API key. |
| 8b | 900–960 | — | collapse into the mark; inhale f930–960 | (none) |
| 9–10 | 960–1200 | — | **DROP f960**: logo lockup, line, CTA, still tail | end card |

`common.SCHEDULE` holds every op's start frame, method and path (all 52 from docs.context.dev/openapi.json). `common.LINES`/`CLAUSES` hold the headline timing. `common.route_chip` draws `NN/52 · METHOD · /v1/path` at bottom centre and flips on every op start: the counter speeding up **is** the ramp. `common.ENERGY(f)` (0→1 up to the drop) feeds the dot field density; use it for your own intensity too (speed, blur, brightness).

## Layout (fixed for the whole film)
- **Headline**: optical centre y=150, Rethink Sans Medium 64 px, white. Drawn only by `common.headline(c, f)`. Never draw other large type.
- **Stage**: `common.STAGE` = x 300–1620, y 250–900. Results live here. UI inside at legible native scale (body 20–28 px, mono 20–26 px).
- **Route chip**: centre y=958, drawn only by `common.route_chip(c, f)`. Visible f0–930 (rush fades it f930–940). Hidden in the end card.
- Draw order per frame: `background` → your stage → `headline` → `route_chip` → `finish` (vignette + grain).

## Sections, modules and handoffs
Each module in `src/` exposes `draw(c, f)` for its range and `SOUND_CUES = [(frame, cue, note), ...]` with cue names from the list below. Optional `CUTS` (integer hard-cut frames) and `FAST` (frame ranges needing 12 motion-blur samples). **Do not edit common.py or another section's module.** If you need a shared change, put the helper in your own module and report it.

### `src/open.py`, f0–360 (bars 1–3)
- **f0 is already moving.** The mark (`draw_mark`) is on screen and doing the site's own hover motion: the circle rolls right into the square's notch (roll 0→1, lift spring). On the landing the square then **opens into the hero box** (`hero_box`): a genuinely interesting intermediate frame (square stretches into the panel, the circle becomes the blue arrow button or the globe). Done by ~f34, when "Scrape any page." racks in.
- Scrape tab active. `example.com` types into the box (≈2 frames/char), the arrow button is pressed on a beat (k=2, f60 or k=3, f90), and the page appears **as dots** (a wireframe of the real example.com page: heading block, paragraph lines, link) that then resolve into **Markdown** in a code card: `# Example Domain` / `This domain is for use in illustrative examples in documents.` / `[More information...](https://www.iana.org/domains/example)` (example.com's real content; keep it exact) with `"formats": {"markdown": true}` visible somewhere small.
- f120 **Map** (GET /v1/web/urls): the Markdown dissolves to dots, which run along a tree: `example.com` → `/docs`, `/blog`, `/pricing`, `/docs/quickstart`, ... rows appear on the eighth notes. f180 **Crawl** (POST /v1/web/crawl): those URLs open into a fan of page cards, each condensing to Markdown.
- f240 **Search** (POST /v1/search): the hero box can return compact at the top of the stage with the **Search** tab (tabs are real; switching tab on the beat is good) and a query, ranked result rows condense from dots. f300 **Answers** (POST /v1/web/answers): the results compress into a JSON answer card: `"json_content": {...}` + `"sources": [...]` with the source rows docking as numbered citations.
- **Handoff f360:** your last result dissolves to dots by f358, streaming down-right into the bands. The stage is empty at f359 except for dots in flight that `build.py` continues: dots in flight at f356–360 should head toward the centre-left (~x 700, y 560) where Brand forms.

### `src/build.py`, f360–720 (bars 4–6)
- f360 **Brand** (POST /v1/brand) on `{"domain": "context.dev"}`: the result is Context.dev's own brand, which is self-referential and accurate. The mark (draw_mark) assembles from dots, then swatches `#2563EB` `#0C0C0D` `#FFFFFF`, "Rethink Sans" specimen, logo. f420 **Brand autocomplete** (GET /v1/brand/search, `query: "cont"`): a dropdown completing to Context.dev. f450 **Prefetch** (POST /v1/utility/prefetch): brand data warms (cells fill).
- f480–600, one per beat: **Enrich a person** (email → person card with match score, Doto numerals), **Search people** (three cards), **Search companies** (rows: name, location, employees, funding), **Search news** (dated headlines). Morph one into the next: carry the same card frame through the four.
- f600–720, half beats (15 frames each): **Scholar** (paper rows, year, "Full text"), **Parse** (a PDF/XLSX/PPTX file icon → Markdown), **Batch** (a 100,000-URL progress grid of dots filling; "up to 100,000 URLs" is a verified limit), **Create monitor** (a page with a watched region), **NAICS** and **SIC** (code chips), **Run monitor** (a scan line), **Monitor changes** (a red/green diff + `change.detected`). These are flashes: one strong silhouette each, readable at a glance, built from and returning to dots.
- **Handoff f720:** the last flash dissolves into dots that **line up into a column of route rows** (rush takes over the rows). At f719 leave dots arranged as horizontal dashes at the row positions rush will use: rows centred x=960, y = 300 + 46·n for n = 0..11, each about 640 px wide.

### `src/rush.py`, f720–960 (bars 7–8)
- f720–900: **every remaining endpoint streams.** A log of route rows (method pill + mono path, like the chip but at 24–26 px) scrolls upward through the stage, one row per op start (7.5 f, then 3.75 f), with the newest row bright and older rows dimming to dots. Accelerate into directional motion blur; at ⅛-beat speed the rows should read as a stream, not individually. Dot field energy is near max. The headline "Every endpoint." (f720) then "One API key." (f840) holds above it all and must stay readable: keep the stream out of y<230.
- f900–930: the stream **collapses**: rows shrink into dots that converge into a rounded square, the mark's square (`mark_square`).
- f930–960: **inhale**. Near-stillness, the square slightly anticipates (scales down ~4%), the field calms (dots pulled inward). The route chip fades out f930–940 (call `route_chip(c, f, a=...)`). Music gap here.
- **Handoff f960 (THE DROP):** at f959 the stage holds only the mark square + circle in the **resting** pose: `draw_mark(c, 960, 470, 150, roll=0, lift=0)`, blue. Nothing else besides background.

### `src/endcard.py`, f960–1200 (bars 9–10)
- **f960 drop:** the mark pops (scale overshoot 1.0→1.12→1.0, short white bloom), and the circle does the site's hover motion on the hit (roll into the notch, springy lift), then rolls back out over ~0.5 s and the mark slides left as **"Context.dev"** (`wordmark`, ~96 px Medium) sets beside it with a mask wipe. Lockup centred.
- ~f1000: line under it: **"Search & scrape infrastructure for AI products and agents"** (the site's hero headline, exact) at ~40 px, TEXT_2 or white.
- ~f1030: the white pill **"Start for free"** (`pill_button`) below, plus `context.dev` small (TEXT_3).
- From f1110: **completely still** (no drift, no sparkle) to f1200. The dot field calms to its quietest by then (ENERGY handles it; also cap motion).

## Music and sound (`audio/`, owned by the score agent)
- 120 BPM grid from f0. The score must **ramp**: sparse at bar 1, building bar by bar, a riser through bars 7–8, **a gap f930–960**, and **the drop exactly on f960 (16.000 s)**, then the track's payoff ringing out to a clean end by 20.0 s.
- **Op ticks**: one short tuned tick per SCHEDULE start (the mixer generates these from `common.SCHEDULE`, so sections don't list them), pitch rising with the counter. Ticks at ⅛ beat must still be distinct.
- Section SOUND_CUES names: `form` (dots condensing into a result), `dissolve` (result to dots), `type` (one key), `click` (button press), `whoosh` (fast move), `snap` (a card or row lands), `tab` (tab switch), `riser`, `inhale`, `impact` (the drop), `bloom` (soft shimmer), `pop` (small UI pop). Give each cue at the frame its visual event peaks.
- Mixed to about −14 LUFS integrated, below −1 dBTP.

## Accuracy rules
- Paths/methods only from `common.SCHEDULE` (docs.context.dev/openapi.json, 52 operations, read 2026-12-18). Base URL `https://api.context.dev/v1`.
- Facts that may appear: Crawl "up to 500 pages"; Batch "up to 100,000 URLs"; Search covers "web, news, papers, people, or companies"; Answers returns `json_content` and `sources`; Brand returns logos, colours, typography; Enrich returns a match score 0–100; Parse turns documents, presentations and spreadsheets into Markdown; Monitors fire `change.detected`. Do not invent other numbers, customers or claims.
- Example content: example.com (real, IANA), context.dev itself for Brand, and **invented** people, companies, news and papers under `.example` domains (e.g. `northwind.example`, "Ada Park"). No real people or real third-party companies, and no real API keys (`ctx_••••` style masks only).
