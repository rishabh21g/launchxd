# Jellykit: "Drop anything" (30 s launch trailer, treatment)

**Independent showcase**, not a Jellykit production. Every visual is original and drawn in code: the jelly tiles, a reconstruction of the site's look, the exact logo geometry from the site's SVG, Lucide icons (ISC) and invented example files.
**Format:** 1920 × 1080, 60 fps, 30.000 s (1800 frames), H.264 Rec.709, AAC 48 kHz. There is no voice-over, so the film must read on mute.
**Brief (user):** "Create a 30 second launch trailer video for jellykit.site. It should have its own aesthetics, colours and theming. Fast and engaging."

**Human sentence:** Drop any file into Jellykit and 552 free tools edit it right in your browser. Nothing is uploaded: no sign-up, no install, and it even works offline.

## Visual rule: everything is a jelly tile
Jellykit's logo is four coloured tiles. In this film **every file, every tool and every result is a jelly tile** (`common.tile`). Tiles fall, land with a squash and wobble back (`common.wobble`), divide like cells, merge, pop, and bounce off the browser's edge as if it were a membrane. In the final drop they become the four tiles of the logo. The motion signature is **jelly physics**: anticipation, squash on contact, a damped wobble (≈3 Hz, gone in about 0.5 s), and volume-preserving stretch on fast moves (`stretch_for`). Use it on every landing, at different amplitudes. Never wobble the headline.

Material: warm ink ground (`background`), cream type, the logo's four bright colours for the *subject* tiles (files, the drop, the logo), and the site's muted category pastels for *tools*. Mustard (`MUSTARD`) is reserved for the highlight behind "browser." Nothing else glows. There are no gradients-as-decoration, devices, people, 3D or stock imagery.

## Beat grid and structure
120 BPM from f0: beat k = frame 30k, bar = 120 frames. **THE DROP is f1560 (26.000 s).**

| Frames | Module | Headline (`common.LINES`, drawn ONLY by `common.headline`) | What happens |
|---|---|---|---|
| 0–480 | `open.py` | "Drop anything." / "Compress it." / "Merge it." / "Clean it." / "Sign it." / 8 verb flashes | Files land in the universal drop; four quick, real tool demos; a run of half-beat verbs on one tile |
| 480–960 | `wall.py` | "552 free tools." / "All in your *browser.*" / "No sign-up. No install." | One tile divides into 552 tool tiles; they sort into the 13 categories; the wall pours into a browser window; a sign-up form and an installer pop |
| 960–1560 | `local.py` | "Your files never leave this device." / "Works offline, too." / "4,000,000+ people use it." | A file tries to leave and the window bounces it back; wifi off, the tool keeps working; the window becomes one of millions; everything rushes into the four logo tiles; the inhale |
| 1560–1800 | `endcard.py` | (none; the end card sets its own type) | The drop: the four tiles slam into the logo; JELLYKIT; "Everything you need. Right in your *browser.*"; jellykit.site; a still tail |

## Layout (fixed for the whole film)
- **Headline:** cap-height centre y=168, Inter 680 at 78 px, cream, centred. Drawn only by `common.headline(c, f)` (it also draws the 8 verb flashes f360–480). Never draw other large type over f0–1560. Keep everything moving out of y < 230 while a line is up, unless it passes behind the line for a few frames.
- **Stage:** `common.STAGE` = x 260–1660, y 260–960. Legible native UI scale inside it: body 20–28 px, mono 18–26 px, nothing under 16 px that must be read.
- **Draw order per frame:** `background` → your stage → `headline` → `finish` (vignette + grain).
- The camera is locked. Movement comes from the tiles, masks, light and the state changes that prove each claim.

## Sections, modules and handoffs
Each module in `src/` exposes `draw(c, f)` for its range and `SOUND_CUES = [(frame, cue, note), ...]` using the cue names below (an optional 4th element dict `{"db": offset, "pan": -1..1}`). Optional `CUTS` (integer hard-cut frames inside the section) and `FAST` (frame ranges that need 12 motion-blur samples). **Do not edit `common.py` or another section's module.** If you need a shared change, put the helper in your own module and report it.

### `src/open.py`, f0–480 (bars 1–4)
- **f0 is already moving.** A photo file tile (an *original* procedural photo inside the tile, e.g. a little sunset-over-hills picture with a `photo.jpg` mono label) is mid-fall above the drop, stretched by its speed. It lands on the **universal drop** at about f10–12 with a big squash (amp ≈ .28) and the drop jiggles. The drop is the site's "Drop anything" card turned into a big soft jelly well near `DROP_TILE`: a dashed rounded outline, a "+" tile, and the row of type chips **Image · PDF · CSV · JSON · ZIP · Text · Audio · Video · SVG · Font** (the site's list, `common.chip`). The **Image** chip lights as the photo lands ("We'll figure out what it is.", shown in the motion, not as text).
- f30: a **PDF** tile lands (chip PDF lights). f60: a **CSV** tile lands (chip CSV lights). f90: all three bob on the beat. Different amplitudes and contact points; land just after the beat frame (+1–2 f) so the sound leads slightly.
- **f120 "Compress it."** (Image Compressor): the photo tile is squeezed: a big, slow squash that leaves it smaller, while a mono size reading rolls **4.2 MB → 980 KB** (the site's own example). A thin bar shows how much smaller it is.
- **f180 "Merge it."** (Merge PDF): two PDF tiles ("3 pages", "5 pages") drift together and **jelly-merge** (a metaball bridge, gooey neck, then one tile with a wobble) into "8 pages".
- **f240 "Clean it."** (CSV Cleaner / Duplicate Row Finder): the CSV tile opens into a small table of 6–7 rows (invented names and `.example` emails). Two duplicate rows tint coral, wobble, **pop**, and the rows close up. A small "2 duplicates removed" chip.
- **f300 "Sign it."** (Sign PDF): a PDF page tile; a handwritten signature stroke draws along the signature line in about 0.5 s (`partial` on an invented, illegible scribble path), then a small check.
- **f360–480 verb flashes** (`common.VERBS`, 15 f each, the headline swaps in place): ONE centred tile that changes on every half beat. Each flash is one strong silhouette at a glance: **Convert** (a JPG label flips to PNG), **Resize** (the tile snaps smaller with corner handles), **Crop** (crop marks bite the corners), **Redact** (black bars slam over text lines), **Format** (`{"a":1}` springs into indented JSON), **Trim** (a waveform gets its ends snipped), **Protect** (a lock drops on and the tile wobbles), **Watermark** (a diagonal faint watermark sweeps across). Each change lands with a small squash.
- **Handoff f480:** at f479 the stage holds exactly ONE `SUN` tile at `common.OPEN_LAST` (cx 960, cy 620, size 200), icon `plus`, no label, `sq=0`, full alpha. Nothing else besides the background and headline.

### `src/wall.py`, f480–960 (bars 5–8)
- **f480–580 cell division:** the SUN tile divides like a cell (pinch in the middle, two daughters spring apart, each wobbles), 1→2→4→8… Each generation is faster, and the daughters shrink and take tool colours (the `CATS` pastels with their icons). By ~f570 there are **exactly 552 tiles** in a grid (24 columns × 23 rows works), with tiny icons. A mono counter can tick in the stage under the wall, matching the tile count exactly. The headline "552 free tools." is already up from f480.
- **f600–660 sort:** the wall regroups into the 13 categories as bands or columns (`fx.bands`-style motion: columns start a few frames apart and arrive within 16–30 frames). Category names and counts can appear small (Images 101, PDF 64, Data 38, Developer 134, Text 69, Design 45, Career 1, Files 17, Utilities 91, Business 32, Social 33, Security 36, Media 41: the site's numbers). Tools appear in several categories on the site, so don't claim these sum to 552.
- **f660–840 "All in your browser.":** the whole wall pours/shrinks into a browser window (`common.browser`) that forms around it. Inside, the wall becomes the site's quick-action grid as tiles (Photo Editor, Image Compressor, Image Converter, Merge PDF, Split PDF, Compress PDF, CSV Studio, JSON Formatter, Password Generator, Unit Converter, ZIP Creator, Word Counter). Real tool names only.
- **f840–958 "No sign-up. No install.":** at f840 a generic **Sign up** modal (email + password fields, all blank or `•••`) slides at the window and **pops** like a bubble on contact; at f900 an **installer** tile (a download icon, `Setup.dmg`, a progress bar) does the same. The window wobbles slightly each time.
- **Handoff f960:** at f959 the window rests at exactly `common.BROWSER` (`browser(c, BROWSER, wifi=1, local=1)`). Inside it, the content area shows **only `common.handoff_file(c)`**: one CORAL tile, size 150, icon `image`, label `photo.jpg`, at rest, centred in the content area (960, 641). The quick-action grid is gone (popped or cleared) by f950. LOCAL starts from exactly that state.

### `src/local.py`, f960–1560 (bars 9–13)
- **f960–1110 "Your files never leave this device.":** a cloud-upload icon floats outside the window (upper right). The photo tile inside starts toward it, hits the window's edge and the **frame stretches like a membrane** (`browser(..., bulge=...)`) and flings it back to the centre, where it lands with a wobble. A mono reading under the window: `Uploaded: 0 B`. The cloud dims and crosses out (`cloud-off`). This is the film's objection and its proof: give it room.
- **f1110–1230 "Works offline, too.":** the wifi glyph flips to `wifi-off` (`browser(wifi=0)`). The tool keeps working: e.g. a PDF tile compresses **12.4 MB → 3.2 MB** (the site's Compress PDF example) with a squash.
- **f1230–1410 "4,000,000+ people use it.":** the window shrinks to a tile, then that tile **divides into a field of thousands of tiny tiles** (each a browser, in the logo's four colours plus the pastels), filling the frame, sparkling with small landings. A mono counter can roll to `4,000,000+` (the site's figure; never more precise).
- **f1410–1530 the rush:** the whole field streams to the centre with stretch blur and collapses into **four big jelly tiles** in the logo's colours.
- **f1530–1560 inhale:** near stillness. The four tiles pull in ~4 % (anticipation), the field is gone.
- **Handoff f1560 (THE DROP):** at f1559 the stage shows only four jelly tiles at exactly the tile rects of `logo_rects(*LOGO_END)` (`LOGO_END` = 960, 452, 260), drawn as `draw_logo(c, *LOGO_END, outer_a=0, jelly=1)` or equivalently. No outer square yet. The headline is gone from f1410.

### `src/endcard.py`, f1560–1800 (bars 14–15)
- **f1560 the drop:** the outer `#111` square snaps in behind the tiles, the four tiles squash with staggered wobbles (2–3 f apart, TL→TR→BR→BL), and a short soft bloom. The jelly material eases to flat brand art (`jelly` 1→0) by ~f1620.
- ~f1580–1620: the mark slides left as **JELLYKIT** (`wordmark`) reveals beside it with a mask wipe. Lockup centred by its visible bounds.
- ~f1610: the line **"Everything you need. Right in your *browser.*"** (the site's hero) below, at ~48 px via `set_line(...)`, the mustard highlight growing under "browser.".
- ~f1650: **jellykit.site** small (TEXT_2, Inter 600, ~30 px) and optionally `552 free tools · no sign-up` in TEXT_3.
- From **f1700: completely still** to f1800. No drift, no sparkle, no grain motion beyond `finish`.

## Music and sound (`audio/`, owned by the score agent)
- A licensed, professionally produced, playful, bouncy track at 120 BPM (or stretched ≤ 3 % to it), with a grid from f0. It builds across bars 1–13, keeps energy through the wall, has **a gap f1530–1560**, **the drop exactly on f1560 (26.000 s)**, and a real ending that rings out cleanly by 30.0 s.
- Section `SOUND_CUES` names: `land` (a jelly tile lands: a soft wet thump with a little pitch bend), `wobble` (a quick rubbery boing tail), `squish` (compress, a long squeeze), `merge` (a gloopy join), `pop` (a bubble pop), `divide` (a cell splitting: a soft pluck), `tick` (a counter tick), `chip` (a chip lights: tiny tonal click), `whoosh`, `swipe` (small fast move), `snap` (a lock or card lands), `scribble` (a pen stroke), `bounce` (the membrane bounce: a stretched rubber twang), `riser`, `inhale`, `impact` (the drop), `bloom` (soft shimmer), `type` (one key). Give each cue at the frame its visual event peaks. The `verb` flashes each get a `chip` or `snap`.
- Mix to about −14 LUFS integrated, below −1 dBTP.

## Accuracy rules
- Facts that may appear: 552 free tools; runs in the browser; files never leave the device; no sign-up, no install, no watermark, free; works offline once loaded; 4,000,000+ users; the 13 category names and counts above; tool names from the site (Image Compressor, Merge PDF, Split PDF, Compress PDF, CSV Studio, CSV Cleaner, Duplicate Row Finder, Sign PDF, Protect PDF, Add Watermark, Image Converter, Image Resizer, Image Cropper, Text Redactor, JSON Formatter, Audio Trimmer, Photo Editor, Password Generator, Unit Converter, ZIP Creator, Word Counter); the site's examples 4.2 MB → 980 KB and 12.4 MB → 3.2 MB. Do not invent other numbers, features, customers or claims.
- Example content is invented (`photo.jpg`, `report.pdf`, `contacts.csv`, people at `.example` domains). No real people, no real third-party brands, no sponsor marks.
