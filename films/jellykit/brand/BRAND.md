# Jellykit brand notes (measured from https://jellykit.site, 2026-12-18)

Measured in Chrome from the computed styles and the inline logo SVG. No site screenshots or site files go into the film.

- **Ground:** `#161513` (body), sidebar `#121110`, card hairline white 6 % (`#2C2A26` on ink). Warm, not blue-black.
- **Type:** Inter Variable everywhere. Headings are Inter 800 at -0.04 em tracking, colour `#E6E2DA` (cream). The wordmark "JELLYKIT" is Inter 900, uppercase, -0.04 em at 17 px. Ranks ("01", "02") use a monospace (JetBrains Mono stands in).
- **Highlight:** the hero word "browser." sits on a mustard block `#D9C06A` with ink `#111111` and about 6.6 px radius at 61 px type. The "Buy me a coffee" button uses the same mustard.
- **Logo (exact SVG, viewBox 24):** outer rect x1 y1 22×22 rx3 `#111`. Four 8×8 rx1 tiles: TL `#FFD84D` (sun), TR `#4D6FFF` (blue), BL `#FF6B5E` (coral), BR `#B8F34A` (lime). `common.draw_logo` reproduces it exactly at rest.
- **Category tiles (sidebar icon squares, ink `#111` on pastel):** Images `#7F8FD0`, PDF `#D08F86`, Data `#A9C27F`, Developer `#A99FCB`, Text `#D9C06A`, Design `#C99AB0`, Career `#7FD8FF`, Files `#86BFA1`, Utilities `#CFA074`, Business `#B9A084`, Social `#C98CA6`, Security `#83B9BF`, Media `#B98EC4`.
- **Status pill:** a green "Local" pill (about `#8FD0AA`) in the top bar.
- **Icons:** Lucide-style line icons, stroke 2 (`assets/icons`, lucide-static 0.460.0, ISC).
- **Voice (site copy):** "Everything you need. Right in your browser." "Drop anything. We'll figure out what it is." "Nothing leaves this device." "552 free tools." "No sign-up, no install." "Runs in your browser." "4,000,000+ users."

## The film's own look (our addition, not the site's)
The site is flat. The film makes the logo's tiles **physical**: every tile is a piece of jelly (`common.tile`), with rounder corners (22 % radius), a soft top-left gloss, a deeper lower rim and a contact shadow. It squashes on landing and wobbles back (`common.wobble`, volume-preserving `squash`, bulging sides). That material and motion are the film's signature. The final logo comes to rest as **flat, exact brand art**.
