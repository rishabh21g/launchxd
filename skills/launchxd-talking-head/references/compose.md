# edit.json for compose.py

All times are seconds on the **cut timeline**, the one `cut.py` prints and `cut.json` stores. Paths are relative to `edit.json`. Fractions such as `x`, `y` and `face` run from 0 to 1 across the frame. Sizes are pixels at 1080p and scale with the output.

```json
{
  "cut": "work/cut.json",
  "size": [1920, 1080],
  "fps": 30,
  "font": "assets/fonts/inter/Inter[opsz,wght].ttf",
  "theme": {"accent": "#2563EB", "ground": "#0C0C0E", "ink": "#FFFFFF", "pattern": "dots"},
  "angles": {
    "A": {"path": "footage/front.mp4", "face": [0.57, 0.36]},
    "B": {"path": "footage/side.mp4", "offset": 1.734, "face": [0.45, 0.34]}
  },
  "shots": [
    {"at": 0, "angle": "A", "push": 0.03},
    {"at": 10.7, "angle": "B"},
    {"at": 13.9, "angle": "A", "zoom": 1.18}
  ],
  "captions": {"size": 46, "y": 0.86, "max": 4, "weight": 500, "off": [[40, 45]]},
  "layers": [
    {"type": "name", "at": 0.2, "until": 2.6, "text": "Sam Rivera", "role": "Founder, Acme"},
    {"type": "inset", "at": 1.8, "until": 4.5, "title": "Acme", "out": "cut"},
    {"type": "counter", "at": 4.6, "until": 6.7, "to": 9000000, "prefix": "$", "word": "million", "label": "Seed round"},
    {"type": "chips", "at": 6.7, "until": 10.6, "title": "Led by", "items": [
      {"text": "Northwind Ventures", "logo": "assets/logos/northwind.svg"},
      {"text": "Orbit Fund", "say": "orbit"}]},
    {"type": "cutaway", "kind": "media", "at": 10.6, "until": 11.9, "media": "assets/shots/site.png", "frame": "card", "in": "whip"},
    {"type": "words", "at": 11.9, "until": 13.9, "text": "Building an agent\nwas the easy part", "accent": ["hard"]},
    {"type": "cutaway", "kind": "list", "at": 21.4, "until": 26.5, "items": [
      {"text": "Websites", "image": "assets/shots/sites.png"}, {"text": "Docs"}, {"text": "Research papers", "say": "research"}]},
    {"type": "freeze", "at": 26.5, "until": 27.4},
    {"type": "cutaway", "kind": "custom", "at": 31.4, "until": 35.5, "scene": "src/hub.py:scene", "in": "whip"},
    {"type": "end", "at": 43.5, "until": 45.5, "mark": "assets/brand/mark.svg", "text": "Acme"}
  ],
  "audio": {"music": "assets/music/bed.mp3", "music_db": -18, "sfx": [{"at": 6.1, "file": "assets/sfx/tick.wav", "db": -16}]}
}
```

## Top level

| Field | Default | Meaning |
|---|---|---|
| `cut` | required | `cut.json` from `cut.py`. Its words time every caption and card. |
| `size` | `[1920, 1080]` | Output size. `[1080, 1920]` makes a vertical film from horizontal footage, cropped around `face`. |
| `fps` | the footage's | Output rate. Keep the footage's rate. |
| `font` | Inter in `assets/fonts`, else a system sans | A variable font file, or `{"400": "Regular.ttf", "500": "Medium.ttf"}`. |
| `theme` | dark ground, blue accent | `ink`, `dim`, `accent`, `ground`, `card`, `pattern` (`dots`, `grid`, `none`), `shadow` (0–1, behind words over footage). |
| `face` | `[0.5, 0.4]` | Default face position for every angle. Read it off `--stills 1 --grid`. |
| `angles` | `A` = the cut's source | Footage per camera: `path`, `face`, `offset` (seconds this camera runs ahead of `A`, from `sync.py`). A still image works as an angle. |
| `shots` | one shot of `A` | Hard cuts between angles and framings. Each lasts until the next one. |
| `captions` | on | `size`, `y`, `max` words per phrase, `weight`, `strip` trailing punctuation, `off` as `[[from, to], …]`. `false` turns captions off. |
| `layers` | none | What animates. See below. Later layers draw on top. |
| `audio` | voice only | See below. |

## Shots

`{"at": 13.9, "angle": "A", "zoom": 1.18, "push": 0.03, "face": [0.6, 0.35], "frame": "center"}`

- `zoom` is a punch-in about the face. The face keeps its place in the frame, or it's centred with `"frame": "center"`.
- `push` is a slow zoom over the shot's length (0.02–0.05).
- `face` overrides the angle's face position for this shot.

## Layers

Every layer has `type`, `at` and `until` (or `dur`). Words that must land on speech find their time in the transcript automatically. `say` names the spoken word when the on-screen text differs, and `at` on an item sets the time by hand.

**Over the speaker:**

| type | Fields | Notes |
|---|---|---|
| `name` | `text`, `role`, `side` (`auto`, `left`, `right`), `y`, `size` (54), `role_size` (30), `weight` | Appears at once, word by word. `auto` puts it on the open side of the face. |
| `words` | `text` (`\n` for a second line), `side`, `x`, `y`, `size` (62), `weight` (500), `accent` (words in the accent colour), `per_line` (3), `stagger`, `times` | Each word lands when it is spoken. Hides captions. |
| `chips` | `items` [`text`, `logo`, `say`, `at`], `title`, `layout` (`column` or `row`), `side`, `x`, `y`, `height` (72), `dark` | Glass pills, one per named company. |
| `counter` | `to`, `from` (0), `prefix`, `suffix`, `decimals`, `word` or `land` (when it lands), `x`, `y`, `size` (92), `plate` (true), `label` | Fixed-width digits that roll to the spoken number. |
| `logo` | `image` (SVG or PNG), `text`, `side`, `x`, `y`, `height` (84), `size` | A mark and name beside the head. |
| `image` | `image`, `rect` [x, y, w, h], `radius`, `focus` | A picture card beside the speaker. |

**Whole frame** (only one at a time, in the order `end`, `cutaway`, `freeze`, `inset`):

| type | Fields | Notes |
|---|---|---|
| `inset` | `title`, `size` (0.56 of height), `aspect` (1.2), `x`, `y`, `radius`, `in_dur`, `out_dur`, `out` (`expand` or `cut`) | The speaker shrinks onto the brand ground. Overlays still draw on top. Put a `counter` inside it for a headline number. |
| `freeze` | `color`, `dark`, `light` | Holds the frame at `at`, tints it and pushes in 5%. |
| `cutaway` | `kind` (`title`, `list`, `media`, `custom`), `in` and `out` (`cut`, `whip`, `fade`, `flash`), `captions` (false), `speaker` {`x`, `y`, `h`, `aspect`, `radius`, `delay`}, `overlays` | Replaces the speaker while the voice continues. |
| `end` | `mark`, `text`, `sub`, `height` (120), `size` (72), `fade`, `ground` (true) | The mark on the brand ground. Make `until` 1.5–2.5 s after the last word. |

Cutaway kinds:

- `title`: `text` (`\n` for lines), `size` (76), `accent`, `sub`, `y`. Each word appears as it is spoken.
- `list`: `items` [`text`, `image`, `say`, `at`, `accent`, `aspect`], `layout` (`row` or `column`), `title`, `size` (46), `image_h` (0.36), `spacing`. Items share the space left by a `speaker` card.
- `media`: `media` (image or video), `frame` (`full` or `card`), `from` (start inside a clip), `push` (0.05), `focus`, `label`, `size`, `radius`.
- `custom` (runs Python: the file must be in the edit's own folder, and `compose.py` needs `--run-scenes`; read a scene you did not write before you pass it): `scene` = `"src/file.py:function"`, `data` (anything). The function receives `(canvas, t, ctx)`, with `t` in seconds from the cutaway's start, and draws the whole frame with skia-python.

`ctx` gives you `W`, `H`, `s` (scale from 1080p), `dur`, `theme`, `type`, `images`, `data` and:

- `ctx.ground(c)`: the brand ground.
- `ctx.when("websites docs")`: local times at which those words are spoken.
- `ctx.words(c, text, x, y, size, weight, align)`: a line whose words land on speech.
- `ctx.text(c, text, x, y, size, weight, alpha=…, color=…, align=…)`: plain text with the theme's shadow.
- `ctx.speaker(c, rect, radius)`: the person inside your scene.
- `ctx.image(path, height)`: a cached `skia.Image` (SVG or bitmap).
- `ctx.expo_out`, `ctx.ease_io`, `ctx.ramp(t, a, d)`, `ctx.clamp`, `ctx.skia`, `ctx.np`.

```python
# src/hub.py: the mark in the middle, outputs arrive on their words
def scene(c, t, ctx):
    ctx.ground(c)
    sk, s = ctx.skia, ctx.s
    mark = ctx.image("assets/brand/mark.svg", int(140 * s))
    c.drawImage(mark, ctx.W / 2 - mark.width() / 2, ctx.H / 2 - mark.height() / 2)
    for label, at, (dx, dy) in zip(["HTML", "JSON", "Images"], ctx.when("scrape search context"),
                                   [(-420, -180), (420, -180), (0, 260)]):
        p = ctx.expo_out(ctx.ramp(t, at, 0.4))
        if p > 0:
            ctx.text(c, label, ctx.W / 2 + dx * s, ctx.H / 2 + dy * s, 44, 500, alpha=p, align=0.5)
```

**Transitions** can also be their own layers: `{"type": "whip", "at": 13.9, "dur": 0.27, "dir": "left"}`, plus `fade` and `flash`. A whip at a shot change gives an energetic angle switch.

## Audio

| Field | Default | Meaning |
|---|---|---|
| `voice` | the cut's source | A separate, synced voice file laid on the cut timeline (a lavalier recording, or a voice-only film). |
| `voice_chain` | high-pass plus gentle compression | An FFmpeg filter chain for the voice, or `""` for none. |
| `music` | none | The bed, looped if short. `music_from` starts it inside the track. |
| `music_db` | −17 | The bed's gain before ducking. |
| `duck`, `duck_ratio` | true, 6 | The voice pushes the bed down. |
| `music_fade` | 1.6 | The fade at the end, in seconds. |
| `sfx` | none | `[{"at": 6.1, "file": "…", "db": -14}]` |
| `lufs`, `true_peak` | −14, −1.0 | Two-pass loudness normalisation of the final mix. |

## Command line

```sh
python compose.py edit.json --plan                  # no render: the timeline and its checks
python compose.py edit.json --stills 2,7.5 --grid   # PNGs in work/stills (or --out folder)
python compose.py edit.json --out proof.mp4 --from 10 --to 18 --scale 0.5 --no-audio
python compose.py edit.json --out film.mp4 --workers 6 --crf 16
```

A render runs in parallel workers, each decoding its own span of footage. On a laptop expect 2–4 s of compute per second of 1080p30 film. Proofs at `--scale 0.5` run about four times faster.
